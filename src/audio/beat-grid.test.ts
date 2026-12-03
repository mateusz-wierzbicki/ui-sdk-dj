import { expect, test } from "vitest"
import { analyzeBeats, prepareForAnalysis } from "./beat-grid"

const RATE = 11025

type Hit = { time: number; gain: number; kind: "kick" | "snare" | "hat" | "openhat" | "bass" }

function render(hits: Hit[], seconds: number, RATE = 11025) {
  const out = new Float32Array(Math.floor(seconds * RATE))
  let seed = 3
  const noise = () => {
    seed = (seed * 16807) % 2147483647
    return (seed / 2147483647) * 2 - 1
  }
  for (const hit of hits) {
    const start = Math.round(hit.time * RATE)
    const length = Math.round((hit.kind === "kick" || hit.kind === "bass" ? 0.25 : 0.12) * RATE)
    for (let i = 0; i < length && start + i < out.length; i++) {
      const t = i / RATE
      const value =
        hit.kind === "kick"
          ? Math.sin(2 * Math.PI * (50 * t + 60 * (1 - Math.exp(-t * 30)) / 30)) * Math.exp(-t * 12)
          : hit.kind === "snare"
            ? noise() * Math.exp(-t * 25) * 0.6
            : hit.kind === "openhat"
              ? noise() * Math.exp(-t * 18) * 0.25
              : hit.kind === "bass"
                ? Math.sin(2 * Math.PI * 55 * t) * Math.min(1, t / 0.02) * Math.exp(-t * 4)
                : noise() * Math.exp(-t * 70) * 0.25
      out[start + i] += value * hit.gain
    }
  }
  for (let i = 0; i < out.length; i++) out[i] += noise() * 0.01
  return out
}

function grid(bpm: number, first: number, seconds: number, pattern: (beat: number, time: number) => Hit[]) {
  const beat = 60 / bpm
  const hits: Hit[] = []
  for (let n = 0; first + n * beat < seconds; n++) hits.push(...pattern(n, first + n * beat))
  return hits
}

function phaseError(found: { bpm: number; offset: number }, bpm: number, downbeat: number) {
  const bar = (60 / bpm) * 4
  let difference = (found.offset - downbeat) % bar
  if (difference > bar / 2) difference -= bar
  if (difference < -bar / 2) difference += bar
  return Math.abs(difference)
}

test("finds an off-grid tempo, the beat and the downbeat in four-on-the-floor", () => {
  const bpm = 126.35
  const hits = grid(bpm, 0.37, 60, (n, time) => [
    { time, gain: n % 4 === 0 ? 1 : 0.7, kind: "kick" },
    { time: time + 30 / bpm, gain: 1, kind: "hat" },
    ...(n % 4 === 0 ? [{ time, gain: 0.8, kind: "snare" as const }] : []),
  ])
  const found = analyzeBeats(render(hits, 60), RATE)!
  expect(found.beats).toBeNull()
  expect(Math.abs(found.bpm - bpm)).toBeLessThan(0.005)
  expect(phaseError(found, bpm, 0.37)).toBeLessThan(0.003)
})

test("finds a hip-hop tempo with kicks off the beat and snares on two and four", () => {
  const bpm = 93.33
  const beat = 60 / bpm
  const hits = grid(bpm, 0.5, 60, (n, time) => {
    const inBar = n % 4
    const list: Hit[] = [{ time, gain: 1, kind: "hat" }, { time: time + beat / 2, gain: 0.6, kind: "hat" }]
    if (inBar === 0) list.push({ time, gain: 1, kind: "kick" })
    if (inBar === 1) list.push({ time: time + beat / 2, gain: 0.8, kind: "kick" }, { time, gain: 1, kind: "snare" })
    if (inBar === 2) list.push({ time, gain: 0.9, kind: "kick" })
    if (inBar === 3) list.push({ time, gain: 1, kind: "snare" })
    return list
  })
  const found = analyzeBeats(render(hits, 60), RATE)!
  expect(Math.abs(found.bpm - bpm)).toBeLessThan(0.005)
  const beatError = Math.min(...[0, 1, 2, 3].map((k) => phaseError(found, bpm, 0.5 + k * beat)))
  expect(beatError).toBeLessThan(0.003)
})

test("handles a quiet intro before the beat starts", () => {
  const bpm = 140
  const hits = grid(bpm, 6.2, 50, (n, time) => [{ time, gain: n % 4 === 0 ? 1 : 0.75, kind: "kick" }])
  const found = analyzeBeats(render(hits, 50), RATE)!
  expect(Math.abs(found.bpm - bpm)).toBeLessThan(0.005)
  expect(phaseError(found, bpm, 6.2)).toBeLessThan(0.003)
})

test("doesn't settle on a related tempo when the bar accent is strong", () => {
  const bpm = 124.8
  const hits = grid(bpm, 1.1, 45, (n, time) => [
    { time, gain: n % 4 === 0 ? 0.9 : 0.55, kind: "kick" },
    { time: time + 30 / bpm, gain: 0.7, kind: "hat" },
  ])
  const found = analyzeBeats(render(hits, 45), RATE)!
  expect(Math.abs(found.bpm - bpm)).toBeLessThan(0.005)
  expect(phaseError(found, bpm, 1.1)).toBeLessThan(0.003)
})

function beatsWithin(found: number[], truth: number[], tolerance: number) {
  const inside = truth.filter((time) => time > 1 && time < truth[truth.length - 1] - 1)
  const matched = inside.filter((time) => found.some((beat) => Math.abs(beat - time) < tolerance))
  return matched.length / inside.length
}

test("follows a tempo change instead of forcing one grid", () => {
  const truth: number[] = []
  for (let time = 0.4; time < 24; time += 60 / 124) truth.push(time)
  for (let time = truth[truth.length - 1] + 60 / 130; time < 48; time += 60 / 130) truth.push(time)
  const hits: Hit[] = truth.flatMap((time, n) => [
    { time, gain: n % 4 === 0 ? 1 : 0.7, kind: "kick" as const },
    { time: time + 0.2, gain: 0.6, kind: "hat" as const },
  ])
  const found = analyzeBeats(render(hits, 48), RATE)!
  expect(found.beats).not.toBeNull()
  expect(beatsWithin(found.beats!, truth, 0.015)).toBeGreaterThan(0.95)
  // The single grid the console uses follows the longer section exactly.
  const first = Math.abs(found.bpm - 124) < 0.15
  expect(first || Math.abs(found.bpm - 130) < 0.15).toBe(true)
  const part = truth.filter((time) => (first ? time < 23 : time > 25))
  const beat = 60 / found.bpm
  const grid = part.map((time) => found.offset + Math.round((time - found.offset) / beat) * beat)
  expect(beatsWithin(grid, part, 0.012)).toBeGreaterThan(0.95)
})

test("follows a beat that shifts between sections", () => {
  const beat = 60 / 120
  const truth: number[] = []
  for (let time = 0.3; time < 20; time += beat) truth.push(time)
  for (let time = truth[truth.length - 1] + beat * 1.5; time < 40; time += beat) truth.push(time)
  const hits: Hit[] = truth.map((time, n) => ({ time, gain: n % 4 === 0 ? 1 : 0.7, kind: "kick" as const }))
  const found = analyzeBeats(render(hits, 40), RATE)!
  expect(found.beats).not.toBeNull()
  expect(beatsWithin(found.beats!, truth, 0.015)).toBeGreaterThan(0.95)
})

test("keeps the grid on the kicks when the offbeats carry the bassline and loud hats", () => {
  const bpm = 112
  const hits = grid(bpm, 0.015, 60, (_, time) => [
    { time, gain: 1, kind: "kick" },
    { time: time + 30 / bpm, gain: 0.8, kind: "bass" },
    { time: time + 30 / bpm, gain: 1.6, kind: "openhat" },
  ])
  const found = analyzeBeats(render(hits, 60), RATE)!
  expect(Math.abs(found.bpm - bpm)).toBeLessThan(0.005)
  expect(phaseError(found, bpm, 0.015)).toBeLessThan(0.003)
})

test("starts the bar on the song's first kick when every beat sounds alike", () => {
  const bpm = 120
  const hits = grid(bpm, 0.8, 40, (_, time) => [{ time, gain: 1, kind: "kick" }, { time: time + 0.25, gain: 0.6, kind: "hat" }])
  const found = analyzeBeats(render(hits, 40), RATE)!
  expect(phaseError(found, bpm, 0.8)).toBeLessThan(0.003)
})

test("finds the same grid whatever rate the browser decoded at", () => {
  const bpm = 112
  const hits = grid(bpm, 0.015, 40, (n, time) => [
    { time, gain: n % 4 === 0 ? 1 : 0.8, kind: "kick" },
    { time: time + 30 / bpm, gain: 1.5, kind: "openhat" },
  ])
  const at = (rate: number) => {
    const prepared = prepareForAnalysis([render(hits, 40, rate)], rate)
    return analyzeBeats(prepared.mono, prepared.sampleRate)!
  }
  const [a, b] = [at(44100), at(48000)]
  expect(Math.abs(a.bpm - b.bpm)).toBeLessThan(0.005)
  expect(Math.abs(a.offset - b.offset)).toBeLessThan(0.001)
  expect(phaseError(b, bpm, 0.015)).toBeLessThan(0.003)
})

test("returns nothing for audio too short to judge", () => {
  expect(analyzeBeats(new Float32Array(RATE), RATE)).toBeNull()
})
