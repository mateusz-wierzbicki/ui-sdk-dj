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

/** The position change that lines this deck's beats up with the other deck's, within half a beat. */
function phaseCorrection(own: BeatGrid, ownPosition: number, other: BeatGrid, otherPosition: number) {
  let delta = beatPhase(other, otherPosition) - beatPhase(own, ownPosition)
  if (delta > 0.5) delta -= 1
  if (delta < -0.5) delta += 1
  return delta * beatLength(own)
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
  phaseCorrection,
  pitchToRate,
  positionToJogAngle,
  snapToBeat,
  type BeatGrid,
  type Loop,
  type TempoRange,
}
