import { expect, test } from "vitest"
import {
  beatLoop,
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
  matchFactor,
  matchedRate,
  pitchToRate,
  rangeFor,
  syncOffset,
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

test("jog and key lock conversions", () => {
  expect(jogDegreesToSeconds(360)).toBeCloseTo(1.8)
  expect(positionToJogAngle(0.9)).toBeCloseTo(180)
  expect(keylockSemitones(1)).toBeCloseTo(0)
  expect(keylockSemitones(2)).toBeCloseTo(-12)
  expect(formatTime(83.45)).toBe("1:23.5")
})

test("sync offset lines beats and bars up across tempos", () => {
  const leader = { grid: { bpm: 128, offset: 0.2 }, position: 10.2, rate: 1 }
  const lagging = { grid: { bpm: 124, offset: 0.5 }, position: 3.6, rate: 128 / 124 }
  const fix = syncOffset(leader, lagging)
  const moved = { ...lagging, position: lagging.position + fix }
  expect(Math.abs(syncOffset(leader, moved))).toBeLessThan(1e-9)
  expect(Math.abs(fix)).toBeLessThanOrEqual((60 / 124) / 2 + 1e-9)

  const bars = syncOffset(leader, lagging, 4)
  const onBar = { ...lagging, position: lagging.position + bars }
  expect(Math.abs(syncOffset(leader, onBar, 4))).toBeLessThan(1e-9)
})

test("half-time decks lock on the slower beat", () => {
  const leader = { grid: { bpm: 140, offset: 0 }, position: 1.3, rate: 1 }
  const half = { grid: { bpm: 70, offset: 0 }, position: 0.2, rate: 1 }
  expect(matchedRate(half.grid, 140)).toBe(1)
  const moved = { ...half, position: half.position + syncOffset(leader, half) }
  expect(Math.abs(syncOffset(leader, moved))).toBeLessThan(1e-9)
})

test("sync picks same, half or double time by the smallest change", () => {
  expect(matchFactor({ bpm: 92, offset: 0 }, 140)).toBe(0.5)
  expect(matchFactor({ bpm: 124, offset: 0 }, 128)).toBe(1)
  expect(matchFactor({ bpm: 174, offset: 0 }, 86)).toBe(2)
  expect(matchedRate({ bpm: 92, offset: 0 }, 137.2, 0.5)).toBeCloseTo(0.7457, 3)
})

test("tempo range widens to fit a synced rate", () => {
  expect(rangeFor(1.04, 0.1)).toBe(0.1)
  expect(rangeFor(1.12, 0.1)).toBe(0.16)
  expect(rangeFor(0.7, 0.06)).toBe(0.5)
})
