const SECONDS_PER_TURN = 1.8
const TEMPO_RANGES = [0.06, 0.1, 0.16, 0.5] as const

type TempoRange = (typeof TEMPO_RANGES)[number]

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function dbToGain(db: number) {
  return Math.pow(10, db / 20)
}

/** EQ knob 0–100 with 50 flat: a full kill at 0, +6 dB at 100. */
function eqGainDb(value: number) {
  if (value >= 50) return ((value - 50) / 50) * 6
  const t = (50 - value) / 50
  return -40 * t * t
}

type FilterSetting = { lowpass: number; highpass: number }

/** Filter knob 0–100 with 50 open: lowpass below, highpass above, a small dead zone in the middle. */
function filterCutoffs(value: number): FilterSetting {
  const open = { lowpass: 22000, highpass: 10 }
  if (value < 47) {
    const t = (47 - value) / 47
    return { ...open, lowpass: 22000 * Math.pow(90 / 22000, t) }
  }
  if (value > 53) {
    const t = (value - 53) / 47
    return { ...open, highpass: 20 * Math.pow(9000 / 20, t) }
  }
  return open
}

/** Crossfader 0–100: both decks stay at full level up to the middle, then fade out. */
function crossfaderGains(value: number) {
  const x = clamp(value / 100, 0, 1)
  return {
    left: x <= 0.5 ? 1 : Math.cos((x - 0.5) * Math.PI),
    right: x >= 0.5 ? 1 : Math.cos((0.5 - x) * Math.PI),
  }
}

/** How far a filter fade has pushed each side's highpass, 0 to 1. */
function filterFadeAmounts(value: number) {
  const x = clamp(value / 100, 0, 1)
  return { left: Math.max(0, (x - 0.5) * 2), right: Math.max(0, (0.5 - x) * 2) }
}

function channelFaderGain(value: number) {
  return Math.pow(clamp(value / 100, 0, 1), 1.6)
}

function masterGain(value: number) {
  return value <= 0 ? 0 : dbToGain((value - 100) * 0.4)
}

function pitchToRate(pitch: number, range: TempoRange) {
  return 1 + clamp(pitch, -1, 1) * range
}

function nextTempoRange(range: TempoRange): TempoRange {
  const index = TEMPO_RANGES.indexOf(range)
  return TEMPO_RANGES[(index + 1) % TEMPO_RANGES.length]
}

type BeatGrid = { bpm: number; offset: number }

function beatLength(grid: BeatGrid) {
  return 60 / grid.bpm
}

function beatPhase(grid: BeatGrid, position: number) {
  const beats = (position - grid.offset) / beatLength(grid)
  return beats - Math.floor(beats)
}

function snapToBeat(grid: BeatGrid | null, position: number, mode: "nearest" | "floor" = "nearest") {
  if (!grid) return position
  const length = beatLength(grid)
  const beats = (position - grid.offset) / length
  const snapped = mode === "floor" ? Math.floor(beats + 1e-6) : Math.round(beats)
  return Math.max(0, grid.offset + snapped * length)
}

type Loop = { start: number; end: number }

function beatLoop(grid: BeatGrid | null, position: number, beats: number): Loop {
  const length = grid ? beatLength(grid) * beats : (60 / 120) * beats
  const start = beats >= 1 ? snapToBeat(grid, position, "floor") : position
  return { start, end: start + length }
}

function halveLoop(loop: Loop): Loop {
  return { start: loop.start, end: loop.start + Math.max(0.01, (loop.end - loop.start) / 2) }
}

function doubleLoop(loop: Loop, duration: number): Loop {
  return { start: loop.start, end: Math.min(duration, loop.start + (loop.end - loop.start) * 2) }
}

type DeckClock = { grid: BeatGrid; position: number; rate: number }

/** Keeps the first downbeat between zero and one bar, so the same grid always looks the same. */
function normalizeGrid(grid: BeatGrid): BeatGrid {
  const bar = beatLength(grid) * 4
  return { bpm: grid.bpm, offset: ((grid.offset % bar) + bar) % bar }
}

/** A new tempo that leaves the beat nearest the playhead, and its place in the bar, where it was. */
function gridWithBpm(grid: BeatGrid, bpm: number, anchor: number): BeatGrid {
  const beats = Math.round((anchor - grid.offset) / beatLength(grid))
  const fixed = grid.offset + beats * beatLength(grid)
  const inBar = ((beats % 4) + 4) % 4
  return normalizeGrid({ bpm, offset: fixed - inBar * (60 / bpm) })
}

/** Tempo and downbeat from tap positions in track seconds; the first tap is beat one. */
function gridFromTaps(taps: number[]): BeatGrid | null {
  if (taps.length < 4) return null
  const n = taps.length
  const meanIndex = (n - 1) / 2
  const meanTap = taps.reduce((sum, tap) => sum + tap, 0) / n
  let covariance = 0
  let variance = 0
  taps.forEach((tap, index) => {
    covariance += (index - meanIndex) * (tap - meanTap)
    variance += (index - meanIndex) ** 2
  })
  const beat = covariance / variance
  if (!(beat > 60 / 220 && beat < 60 / 50)) return null
  return normalizeGrid({ bpm: Math.round((60 / beat) * 100) / 100, offset: meanTap - meanIndex * beat })
}

const TIME_FACTORS = [1, 0.5, 2] as const

/** Same, half or double time: whichever needs the smallest tempo change to match. */
function matchFactor(own: BeatGrid, targetBpm: number) {
  let best: number = TIME_FACTORS[0]
  for (const factor of TIME_FACTORS) {
    if (Math.abs(Math.log2((targetBpm * factor) / own.bpm)) < Math.abs(Math.log2((targetBpm * best) / own.bpm))) best = factor
  }
  return best
}

/** Tempo a deck must play at to match another, at a fixed same, half or double time factor. */
function matchedRate(own: BeatGrid, targetBpm: number, factor = matchFactor(own, targetBpm)) {
  return clamp((targetBpm * factor) / own.bpm, 0.5, 2)
}

/**
 * How far the follower's playhead must move, in its own track seconds, to put its beats (or,
 * with beats = 4, its bars) on the leader's. Works in playback time, so different track tempos
 * and half or double time line up too. The result is within half a unit either way.
 */
function syncOffset(leader: DeckClock, follower: DeckClock, beats = 1) {
  const leaderBeat = 60 / (leader.grid.bpm * leader.rate)
  const followerBeat = 60 / (follower.grid.bpm * follower.rate)
  const unit = Math.max(leaderBeat, followerBeat) * beats
  const phase = (clock: DeckClock) => {
    const elapsed = (clock.position - clock.grid.offset) / clock.rate
    const turns = elapsed / unit
    return turns - Math.floor(turns)
  }
  let delta = phase(leader) - phase(follower)
  if (delta > 0.5) delta -= 1
  if (delta < -0.5) delta += 1
  return delta * unit * follower.rate
}

/** Smallest tempo range that fits a playback rate, so a synced slider stays on its scale. */
function rangeFor(rate: number, current: TempoRange): TempoRange {
  const needed = Math.abs(rate - 1)
  if (needed <= current + 1e-9) return current
  return TEMPO_RANGES.find((range) => needed <= range + 1e-9) ?? TEMPO_RANGES[TEMPO_RANGES.length - 1]
}

function jogDegreesToSeconds(degrees: number) {
  return (degrees / 360) * SECONDS_PER_TURN
}

function positionToJogAngle(seconds: number) {
  const turns = seconds / SECONDS_PER_TURN
  return (turns - Math.floor(turns)) * 360
}

/** Pitch shift in semitones that cancels the pitch change a playback rate causes. */
function keylockSemitones(rate: number) {
  if (rate <= 0.05) return 0
  return -12 * Math.log2(rate)
}

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0
  const minutes = Math.floor(seconds / 60)
  const rest = seconds - minutes * 60
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`
}

export {
  TEMPO_RANGES,
  beatLength,
  beatLoop,
  beatPhase,
  channelFaderGain,
  clamp,
  crossfaderGains,
  dbToGain,
  doubleLoop,
  eqGainDb,
  filterCutoffs,
  filterFadeAmounts,
  formatTime,
  halveLoop,
  jogDegreesToSeconds,
  keylockSemitones,
  masterGain,
  nextTempoRange,
  gridFromTaps,
  gridWithBpm,
  matchFactor,
  normalizeGrid,
  matchedRate,
  pitchToRate,
  rangeFor,
  syncOffset,
  positionToJogAngle,
  snapToBeat,
  type BeatGrid,
  type DeckClock,
  type Loop,
  type TempoRange,
}
