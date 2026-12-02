import { expect, test } from "vitest"
import {
  beatLoop,
  beatPhase,
  crossfaderGains,
  eqGainDb,
  filterCutoffs,
  filterFadeAmounts,
  formatTime,
  halveLoop,
  doubleLoop,
  jogDegreesToSeconds,
  keylockSemitones,
  nextTempoRange,
  phaseCorrection,
  pitchToRate,
  positionToJogAngle,
  snapToBeat,
} from "./dj-math"

const grid = { bpm: 120, offset: 0.25 }

test("EQ is flat at center, kills at zero and boosts 6 dB at full", () => {
  expect(eqGainDb(50)).toBe(0)
  expect(eqGainDb(0)).toBe(-40)
  expect(eqGainDb(100)).toBe(6)
  expect(eqGainDb(25)).toBeCloseTo(-10)
})

test("filter is open in the dead zone and sweeps either way", () => {
  expect(filterCutoffs(50)).toEqual({ lowpass: 22000, highpass: 10 })
  expect(filterCutoffs(0).lowpass).toBeCloseTo(90)
  expect(filterCutoffs(100).highpass).toBeCloseTo(9000)
  expect(filterCutoffs(20).lowpass).toBeLessThan(filterCutoffs(40).lowpass)
})

test("crossfader keeps both decks full in the middle and cuts at the ends", () => {
  expect(crossfaderGains(50)).toEqual({ left: 1, right: 1 })
  expect(crossfaderGains(0).right).toBeCloseTo(0)
  expect(crossfaderGains(100).left).toBeCloseTo(0)
  expect(filterFadeAmounts(100)).toEqual({ left: 1, right: 0 })
})

test("tempo maps pitch through the range and ranges cycle", () => {
  expect(pitchToRate(0.5, 0.1)).toBeCloseTo(1.05)
  expect(pitchToRate(-2, 0.06)).toBeCloseTo(0.94)
  expect(nextTempoRange(0.1)).toBe(0.16)
  expect(nextTempoRange(0.5)).toBe(0.06)
})

test("beats snap to the grid and loops start on a beat", () => {
  expect(snapToBeat(grid, 1.4)).toBeCloseTo(1.25)
  expect(snapToBeat(grid, 1.6, "floor")).toBeCloseTo(1.25)
  expect(snapToBeat(null, 1.6)).toBe(1.6)
  const loop = beatLoop(grid, 1.6, 4)
  expect(loop.start).toBeCloseTo(1.25)
  expect(loop.end).toBeCloseTo(3.25)
  expect(beatLoop(grid, 1.6, 0.25).start).toBe(1.6)
  expect(halveLoop(loop).end).toBeCloseTo(2.25)
  expect(doubleLoop(loop, 3).end).toBe(3)
})

test("phase correction lines the beats up within half a beat", () => {
  expect(beatPhase(grid, 0.5)).toBeCloseTo(0.5)
  const other = { bpm: 120, offset: 0 }
  const correction = phaseCorrection(grid, 1.0, other, 2.1)
  expect(Math.abs(correction)).toBeLessThanOrEqual(0.25)
  expect(beatPhase(grid, 1.0 + correction)).toBeCloseTo(beatPhase(other, 2.1))
})

test("jog and key lock conversions", () => {
  expect(jogDegreesToSeconds(360)).toBeCloseTo(1.8)
  expect(positionToJogAngle(0.9)).toBeCloseTo(180)
  expect(keylockSemitones(1)).toBeCloseTo(0)
  expect(keylockSemitones(2)).toBeCloseTo(-12)
  expect(formatTime(83.45)).toBe("1:23.5")
})
