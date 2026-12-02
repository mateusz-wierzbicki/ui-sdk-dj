import { agent } from "../agent"
import { crossfader } from "../components/shortcuts"
import {
  getDeck,
  pause,
  padDown,
  padUp,
  play,
  position,
  pressSync,
  seekTo,
  setFxLevel,
  setPadMode,
  setPanel,
  toggleFx,
  useDj,
  type DeckIndex,
} from "../state/dj-store"

class Stopped extends Error {}

let controller: AbortController | null = null

function sleep(ms: number) {
  const signal = controller?.signal
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(new Stopped())
    const timer = window.setTimeout(resolve, Math.max(0, ms))
    signal?.addEventListener("abort", () => {
      window.clearTimeout(timer)
      reject(new Stopped())
    })
  })
}

function step(text: string) {
  if (controller?.signal.aborted) throw new Stopped()
  useDj.setState({ demo: { running: true, step: text } })
}

/** Turns a knob or fader through the agent bridge, so it moves on screen like any agent's change. */
async function set(ref: string, value: number) {
  await agent.act({ steps: [{ ref, action: "setValue", args: [Math.round(value)] }] })
}

/** Moves a control on the clock: the move lasts `ms` however long each change takes to apply. */
async function sweep(apply: (value: number) => void | Promise<unknown>, from: number, to: number, ms: number) {
  const start = performance.now()
  for (;;) {
    const progress = Math.min(1, (performance.now() - start) / ms)
    await apply(from + (to - from) * progress)
    if (progress >= 1) return
    await sleep(40)
  }
}

const ramp = (ref: string, from: number, to: number, ms: number) => sweep((value) => set(ref, value), from, to, ms)
const crossfade = (from: number, to: number, ms: number) =>
  sweep(
    (value) => {
      crossfader.setValue(value)
    },
    from,
    to,
    ms,
  )

function beatMs(deck: DeckIndex) {
  const state = getDeck(deck)
  return (60 / ((state.track?.grid?.bpm ?? 120) * state.rate)) * 1000
}

/** Waits for the next bar line on a deck's beat grid. Not for use while a loop holds the playhead. */
async function nextBar(deck: DeckIndex) {
  const state = getDeck(deck)
  const grid = state.track?.grid
  if (!grid) return sleep(beatMs(deck) * 4)
  const beat = 60 / grid.bpm
  const now = position(deck)
  const bars = (now - grid.offset) / (beat * 4)
  const target = grid.offset + (Math.floor(bars + 1e-3) + 1) * beat * 4
  const duration = state.track?.duration ?? 0
  if (target >= duration - 0.05) return sleep(beatMs(deck) * 4)
  await sleep(((target - now) / state.rate) * 1000 - 15)
  const giveUp = performance.now() + beatMs(deck) * 4
  while (position(deck) < target - 0.003 && getDeck(deck).playing && performance.now() < giveUp) {
    if (controller?.signal.aborted) throw new Stopped()
    await new Promise((resolve) => requestAnimationFrame(resolve))
  }
}

async function tapPad(deck: DeckIndex, pad: number) {
  padDown(deck, pad, false)
  await sleep(60)
  padUp(deck)
}

async function reset() {
  for (const deck of [0, 1] as DeckIndex[]) {
    pause(deck, true)
    seekTo(deck, getDeck(deck).track?.grid?.offset ?? 0)
    setPadMode(deck, "hot-cue", false)
    getDeck(deck).fxOn.forEach((on, slot) => on && toggleFx(deck, slot, false))
    if (getDeck(deck).sync) pressSync(deck, true)
  }
  for (const channel of [1, 2]) {
    for (const band of ["high", "mid", "low", "filter"]) await set(`Channel ${channel} ${band}`, 50)
    await set(`Channel ${channel} volume`, 80)
  }
  crossfader.setValue(0)
  setPanel("library")
}

/** A short routine on the two loaded tracks: filtered intro, beat-matched blend, bass swap, echo out, drop and loop build. */
async function routine() {
  const [a, b] = [0, 1] as DeckIndex[]
  step("Getting ready")
  await reset()
  await set("Channel 1 filter", 74)
  await set("Channel 2 low", 12)
  await sleep(500)

  step("Deck A in, filter opening")
  play(a)
  await ramp("Channel 1 filter", 74, 50, beatMs(a) * 8)

  step("One-beat loop for tension")
  setPadMode(a, "auto-loop", false)
  await nextBar(a)
  await tapPad(a, 0)
  await sleep(beatMs(a) * 4)
  await tapPad(a, 0)
  setPadMode(a, "hot-cue", false)

  step("Deck B synced to A")
  pressSync(b, false)
  await nextBar(a)
  await nextBar(a)

  step("Deck B in on the downbeat")
  await nextBar(a)
  play(b)
  await sleep(120)
  pressSync(b, false)

  step("Blending in, B bass cut")
  await crossfade(0, 50, beatMs(a) * 16)
  await nextBar(a)

  step("Bass swap")
  await Promise.all([set("Channel 1 low", 8), set("Channel 2 low", 50)])

  step("Deck A out on an echo")
  setPanel("fx")
  setFxLevel(a, 58)
  toggleFx(a, 0, false)
  await Promise.all([crossfade(50, 100, beatMs(b) * 8), ramp("Channel 1 filter", 50, 22, beatMs(b) * 8)])
  pause(a)

  step("Air horn on the bar")
  setPadMode(b, "sampler", false)
  await nextBar(b)
  await tapPad(b, 0)
  toggleFx(a, 0, false)
  setPanel("library")
  await set("Channel 1 filter", 50)
  await set("Channel 1 low", 50)
  setPadMode(b, "auto-loop", false)
  await nextBar(b)

  step("Loop build, high-pass rising")
  const bar = beatMs(b) * 4
  await tapPad(b, 1)
  const rise = ramp("Channel 2 filter", 50, 80, bar * 2)
  await sleep(bar)
  await tapPad(b, 0)
  await rise

  step("Echo out")
  setPanel("fx")
  setFxLevel(b, 70)
  toggleFx(b, 0, false)
  await sleep(beatMs(b) * 2)
  await tapPad(b, 0)
  pause(b)
  await ramp("Channel 2 filter", 80, 50, 1500)
  await sleep(4000)
  toggleFx(b, 0, false)
  setPadMode(b, "hot-cue", false)
  setPanel("library")
}

async function startDemoMix() {
  if (controller) return
  const ready = [0, 1].every((deck) => getDeck(deck as DeckIndex).track?.grid)
  if (!ready) return
  controller = new AbortController()
  try {
    await routine()
  } catch (error) {
    if (!(error instanceof Stopped)) throw error
  } finally {
    controller = null
    useDj.setState({ demo: { running: false, step: "" } })
  }
}

function stopDemoMix() {
  controller?.abort()
  for (const deck of [0, 1] as DeckIndex[]) {
    padUp(deck)
    pause(deck)
  }
}

export { startDemoMix, stopDemoMix }
