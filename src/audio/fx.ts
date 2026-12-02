const FX_TYPES = ["Echo", "Reverb", "Flanger", "Phaser"] as const
const ECHO_BEATS = [0.125, 0.25, 0.5, 0.75, 1, 2] as const

type FxType = (typeof FX_TYPES)[number]

type Effect = { input: AudioNode; output: AudioNode; setTempo?: (seconds: number) => void; dispose: () => void }

function impulse(context: BaseAudioContext, seconds: number) {
  const length = Math.floor(context.sampleRate * seconds)
  const buffer = context.createBuffer(2, length, context.sampleRate)
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2)
  }
  return buffer
}

function createEcho(context: AudioContext): Effect {
  const delay = context.createDelay(4)
  const feedback = context.createGain()
  const tone = context.createBiquadFilter()
  tone.type = "lowpass"
  tone.frequency.value = 4500
  feedback.gain.value = 0.48
  delay.connect(tone).connect(feedback).connect(delay)
  return {
    input: delay,
    output: delay,
    setTempo: (seconds) => delay.delayTime.setTargetAtTime(Math.min(3.9, seconds), context.currentTime, 0.05),
    dispose: () => [delay, feedback, tone].forEach((node) => node.disconnect()),
  }
}

let sharedImpulse: AudioBuffer | null = null

function createReverb(context: AudioContext): Effect {
  const input = context.createBiquadFilter()
  input.type = "highpass"
  input.frequency.value = 180
  const convolver = context.createConvolver()
  sharedImpulse ??= impulse(context, 2.8)
  convolver.buffer = sharedImpulse
  const output = context.createGain()
  output.gain.value = 0.8
  input.connect(convolver).connect(output)
  return { input, output, dispose: () => [input, convolver, output].forEach((node) => node.disconnect()) }
}

function createFlanger(context: AudioContext): Effect {
  const input = context.createGain()
  const delay = context.createDelay(0.05)
  delay.delayTime.value = 0.004
  const feedback = context.createGain()
  feedback.gain.value = 0.6
  const lfo = context.createOscillator()
  lfo.frequency.value = 0.18
  const depth = context.createGain()
  depth.gain.value = 0.0028
  lfo.connect(depth).connect(delay.delayTime)
  lfo.start()
  input.connect(delay)
  delay.connect(feedback).connect(delay)
  return {
    input,
    output: delay,
    dispose: () => {
      lfo.stop()
      ;[input, delay, feedback, lfo, depth].forEach((node) => node.disconnect())
    },
  }
}

function createPhaser(context: AudioContext): Effect {
  const input = context.createGain()
  const stages = Array.from({ length: 4 }, () => {
    const stage = context.createBiquadFilter()
    stage.type = "allpass"
    stage.frequency.value = 900
    stage.Q.value = 0.7
    return stage
  })
  const lfo = context.createOscillator()
  lfo.frequency.value = 0.35
  const depth = context.createGain()
  depth.gain.value = 650
  lfo.connect(depth)
  stages.forEach((stage) => depth.connect(stage.frequency))
  lfo.start()
  let node: AudioNode = input
  for (const stage of stages) node = node.connect(stage)
  return {
    input,
    output: stages[stages.length - 1],
    dispose: () => {
      lfo.stop()
      ;[input, lfo, depth, ...stages].forEach((item) => item.disconnect())
    },
  }
}

const builders: Record<FxType, (context: AudioContext) => Effect> = {
  Echo: createEcho,
  Reverb: createReverb,
  Flanger: createFlanger,
  Phaser: createPhaser,
}

const TAIL_SECONDS = 6

/** An effect only exists while it's on, plus long enough for its tail to ring out. */
class FxSlot {
  readonly send: GainNode
  private effect: Effect | null = null
  private type: FxType
  private seconds = 0.5
  private on = false
  private level = 0
  private teardown = 0
  private context: AudioContext
  private input: AudioNode
  private output: AudioNode

  constructor(context: AudioContext, input: AudioNode, output: AudioNode, type: FxType) {
    this.context = context
    this.input = input
    this.output = output
    this.type = type
    this.send = context.createGain()
    this.send.gain.value = 0
  }

  private build() {
    if (this.effect) return
    const effect = builders[this.type](this.context)
    effect.setTempo?.(this.seconds)
    this.input.connect(this.send)
    this.send.connect(effect.input)
    effect.output.connect(this.output)
    this.effect = effect
  }

  private dispose() {
    if (!this.effect) return
    this.input.disconnect(this.send)
    this.send.disconnect()
    this.effect.dispose()
    this.effect = null
  }

  setType(type: FxType, seconds: number) {
    this.type = type
    this.seconds = seconds
    if (!this.effect) return
    this.dispose()
    this.build()
  }

  setOn(on: boolean) {
    this.on = on
    window.clearTimeout(this.teardown)
    if (on) this.build()
    else this.teardown = window.setTimeout(() => this.dispose(), TAIL_SECONDS * 1000)
    this.apply()
  }

  setLevel(level: number) {
    this.level = level
    this.apply()
  }

  setTempo(seconds: number) {
    this.seconds = seconds
    this.effect?.setTempo?.(seconds)
  }

  private apply() {
    this.send.gain.setTargetAtTime(this.on ? this.level : 0, this.context.currentTime, 0.02)
  }
}

/** Three effect slots in parallel sends; the dry signal always passes, so echo and reverb tails ring out. */
class FxUnit {
  readonly input: GainNode
  readonly output: GainNode
  private slots: FxSlot[]

  constructor(context: AudioContext, types: FxType[]) {
    this.input = context.createGain()
    this.output = context.createGain()
    this.input.connect(this.output)
    this.slots = types.map((type) => new FxSlot(context, this.input, this.output, type))
  }

  setSlot(index: number, type: FxType, seconds: number) {
    this.slots[index]?.setType(type, seconds)
  }

  setOn(index: number, on: boolean) {
    this.slots[index]?.setOn(on)
  }

  setLevel(value: number) {
    const level = Math.pow(Math.min(1, Math.max(0, value / 100)), 1.3)
    this.slots.forEach((slot) => slot.setLevel(level))
  }

  setTempo(seconds: number) {
    this.slots.forEach((slot) => slot.setTempo(seconds))
  }
}

export { ECHO_BEATS, FX_TYPES, FxUnit, impulse, type FxType }
