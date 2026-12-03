import { create } from "zustand"
import { computeWaveform, decode, detectBeatGrid, readTags, type Waveform } from "../audio/analysis"
import {
  beatLength,
  beatLoop,
  clamp,
  doubleLoop,
  halveLoop,
  jogDegreesToSeconds,
  gridFromTaps,
  gridWithBpm,
  matchFactor,
  matchedRate,
  nextTempoRange,
  normalizeGrid,
  pitchToRate,
  rangeFor,
  syncOffset,
  type BeatGrid,
  type TempoRange,
} from "../audio/dj-math"
import { getEngine } from "../audio/engine"
import { ECHO_BEATS, FX_TYPES, type FxType } from "../audio/fx"
import { SAMPLE_BANKS } from "../audio/samples"

type DeckIndex = 0 | 1
type PadMode = "hot-cue" | "auto-loop" | "manual-loop" | "sampler"

type LoadedTrack = {
  id: string
  title: string
  artist: string
  artwork: string | null
  duration: number
  grid: BeatGrid | null
  /** The analyzer's grid, kept so a manual edit can be undone. */
  autoGrid: BeatGrid | null
  analyzing: boolean
  waveform: Waveform
}

type LoopState = { active: boolean; start: number; end: number; beats: number | null; roll: boolean }

type DeckState = {
  track: LoadedTrack | null
  loading: string | null
  error: string | null
  playing: boolean
  previewing: boolean
  cuePoint: number
  hotCues: (number | null)[]
  hotCueBank: 0 | 1
  loop: LoopState
  loopIn: number | null
  padMode: PadMode
  rollMode: boolean
  samplerBank: 0 | 1
  samplesPlaying: boolean[]
  keylock: boolean
  sync: boolean
  tempoRange: TempoRange
  pitch: number
  rate: number
  fxTypes: FxType[]
  fxOn: boolean[]
  fxLevel: number
  fxBeats: number
  headphoneCue: boolean
  fader: number
}

type LibraryTrack = {
  id: string
  file: File
  title: string
  artist: string
  artwork: string | null
  duration: number | null
  bpm: number | null
}

type OutputDevice = { id: string; label: string }
type Panel = "library" | "fx" | "setup"

type DjState = {
  decks: [DeckState, DeckState]
  library: LibraryTrack[]
  selected: number
  filterFade: boolean
  headphoneDevice: string | null
  outputDevices: OutputDevice[]
  outputError: string | null
  samplerNames: string[][]
  panel: Panel
  shortcutsOpen: boolean
}

const NO_LOOP: LoopState = { active: false, start: 0, end: 0, beats: null, roll: false }
const DEFAULT_FX: FxType[][] = [
  ["Echo", "Reverb", "Flanger"],
  ["Echo", "Reverb", "Phaser"],
]
const AUTO_LOOP_BEATS = [1, 2, 4, 8]
const ROLL_BEATS = [0.125, 0.25, 0.5, 1]
const MOTOR_SECONDS = 0.004

function initialDeck(index: DeckIndex): DeckState {
  return {
    track: null,
    loading: null,
    error: null,
    playing: false,
    previewing: false,
    cuePoint: 0,
    hotCues: Array(8).fill(null),
    hotCueBank: 0,
    loop: NO_LOOP,
    loopIn: null,
    padMode: "hot-cue",
    rollMode: false,
    samplerBank: 0,
    samplesPlaying: [false, false, false, false],
    keylock: false,
    sync: false,
    tempoRange: 0.1,
    pitch: 0,
    rate: 1,
    fxTypes: DEFAULT_FX[index],
    fxOn: [false, false, false],
    fxLevel: 35,
    fxBeats: 2,
    headphoneCue: false,
    fader: 80,
  }
}

const useDj = create<DjState>(() => ({
  decks: [initialDeck(0), initialDeck(1)],
  library: [],
  selected: 0,
  filterFade: false,
  headphoneDevice: null,
  outputDevices: [],
  outputError: null,
  samplerNames: SAMPLE_BANKS.map((bank) => bank.map((sample) => sample.name)),
  panel: "library",
  shortcutsOpen: false,
}))

if (import.meta.env.DEV) Object.assign(window, { __djStore: useDj, __djGrid: () => ({ nudgeGrid, scaleGridBpm, setGridBpm }) })

const engine = () => getEngine(DEFAULT_FX)
const deckAudio = (deck: DeckIndex) => engine()?.decks[deck] ?? null
const getDeck = (deck: DeckIndex) => useDj.getState().decks[deck]
const other = (deck: DeckIndex): DeckIndex => (deck === 0 ? 1 : 0)

function updateDeck(deck: DeckIndex, patch: Partial<DeckState> | ((state: DeckState) => Partial<DeckState>)) {
  useDj.setState((state) => {
    const decks = [...state.decks] as [DeckState, DeckState]
    const current = decks[deck]
    decks[deck] = { ...current, ...(typeof patch === "function" ? patch(current) : patch) }
    return { decks }
  })
}

function position(deck: DeckIndex) {
  return deckAudio(deck)?.position() ?? 0
}

let reportsBound = false
function bindReports() {
  const audio = engine()
  if (!audio || reportsBound) return
  reportsBound = true
  audio.decks.forEach((deckNode, index) => {
    deckNode.onReport = (report) => {
      const deck = index as DeckIndex
      const state = getDeck(deck)
      if (report.ended && state.playing) updateDeck(deck, { playing: false, previewing: false })
    }
  })
}

/** Starts the audio context on the first press or key, as browsers require. */
function wakeAudio() {
  const audio = engine()
  if (!audio) return
  bindReports()
  audio.resume()
}

function newId() {
  return Math.random().toString(36).slice(2, 10)
}

function isAudioFile(file: File) {
  return file.type.startsWith("audio/") || /\.(mp3|wav|m4a|aac|ogg|oga|flac|aif|aiff)$/i.test(file.name)
}

async function addToLibrary(files: File[]) {
  const audioFiles = files.filter(isAudioFile)
  const added: LibraryTrack[] = []
  for (const file of audioFiles) {
    const tags = await readTags(file)
    added.push({ id: newId(), file, ...tags, duration: null, bpm: null })
  }
  if (added.length) useDj.setState((state) => ({ library: [...state.library, ...added] }))
  return added
}

function patchLibrary(id: string, patch: Partial<LibraryTrack>) {
  useDj.setState((state) => ({ library: state.library.map((track) => (track.id === id ? { ...track, ...patch } : track)) }))
}

async function loadTrack(deck: DeckIndex, libraryId: string) {
  const audio = engine()
  const entry = useDj.getState().library.find((track) => track.id === libraryId)
  if (!audio || !entry) return
  wakeAudio()
  updateDeck(deck, { loading: entry.title, error: null })
  try {
    await audio.ready
    const buffer = await decode(audio.context, entry.file)
    const waveform = computeWaveform(buffer)
    const node = audio.decks[deck]
    node.pause()
    node.setLoop(false)
    node.setSlip(false, false)
    node.setScratch(false)
    node.load(buffer)
    node.setTempo(1)
    node.setTrim(0)
    node.setMotor(MOTOR_SECONDS)
    updateDeck(deck, {
      track: {
        id: entry.id,
        title: entry.title,
        artist: entry.artist,
        artwork: entry.artwork,
        duration: buffer.duration,
        grid: null,
        autoGrid: null,
        analyzing: true,
        waveform,
      },
      loading: null,
      playing: false,
      previewing: false,
      cuePoint: 0,
      hotCues: Array(8).fill(null),
      loop: NO_LOOP,
      loopIn: null,
      sync: false,
      rate: pitchToRate(getDeck(deck).pitch, getDeck(deck).tempoRange),
    })
    applyRate(deck)
    patchLibrary(entry.id, { duration: buffer.duration })
    const grid = await detectBeatGrid(buffer)
    if (getDeck(deck).track?.id !== entry.id) return
    updateDeck(deck, (state) => ({
      track: state.track ? { ...state.track, grid, autoGrid: grid, analyzing: false } : null,
      cuePoint: state.cuePoint === 0 && grid ? grid.offset : state.cuePoint,
    }))
    if (grid) patchLibrary(entry.id, { bpm: grid.bpm })
    updateFxTempo(deck)
  } catch {
    updateDeck(deck, { loading: null, error: `Couldn't read ${entry.file.name}` })
  }
}

async function loadFiles(deck: DeckIndex, files: File[]) {
  const added = await addToLibrary(files)
  if (added[0]) await loadTrack(deck, added[0].id)
}

const STARTER_TRACKS: { deck: DeckIndex; path: string; name: string }[] = [
  { deck: 0, path: "tracks/behaviors-first.mp3", name: "Behaviors First.mp3" },
  { deck: 1, path: "tracks/own-every-line.mp3", name: "Own Every Line.mp3" },
]

let startersRequested = false

/** Puts the bundled tracks on the decks when the app opens, unless a deck already has something. */
async function loadStarterTracks() {
  if (startersRequested || !engine()) return
  startersRequested = true
  const files = await Promise.all(
    STARTER_TRACKS.map(async ({ path, name }) => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}${path}`)
        if (!response.ok) return null
        return new File([await response.blob()], name, { type: "audio/mpeg" })
      } catch {
        return null
      }
    }),
  )
  const loads: Promise<void>[] = []
  for (const [index, file] of files.entries()) {
    if (!file) continue
    const [entry] = await addToLibrary([file])
    const { deck } = STARTER_TRACKS[index]
    if (entry && !getDeck(deck).track && !getDeck(deck).loading) loads.push(loadTrack(deck, entry.id))
  }
  await Promise.all(loads)
}

function loadSelected(deck: DeckIndex) {
  const { library, selected } = useDj.getState()
  const entry = library[selected]
  if (entry) void loadTrack(deck, entry.id)
}

function browse(index: number) {
  const count = useDj.getState().library.length
  useDj.setState({ selected: clamp(Math.round(index), 0, Math.max(0, count - 1)) })
}

/* ---------- tempo and sync ---------- */

function effectiveBpm(deck: DeckIndex) {
  const state = getDeck(deck)
  return state.track?.grid ? state.track.grid.bpm * state.rate : null
}

const syncFactor: [number, number] = [1, 1]

function syncedRate(deck: DeckIndex) {
  const own = getDeck(deck).track?.grid
  const target = effectiveBpm(other(deck))
  return own && target ? matchedRate(own, target, syncFactor[deck]) : null
}

/** Shows a rate on a deck's tempo slider, widening the range if the slider can't reach it. */
function showRate(deck: DeckIndex, rate: number) {
  const tempoRange = rangeFor(rate, getDeck(deck).tempoRange)
  updateDeck(deck, { rate, tempoRange, pitch: clamp((rate - 1) / tempoRange, -1, 1) })
  deckAudio(deck)?.setTempo(rate)
  updateFxTempo(deck)
}

function applyRate(deck: DeckIndex) {
  const state = getDeck(deck)
  if (state.sync) {
    const rate = syncedRate(deck)
    if (rate) showRate(deck, rate)
  } else {
    const rate = pitchToRate(state.pitch, state.tempoRange)
    updateDeck(deck, { rate })
    deckAudio(deck)?.setTempo(rate)
    updateFxTempo(deck)
  }
  const follower = other(deck)
  if (getDeck(follower).sync && !state.sync) {
    const rate = syncedRate(follower)
    if (rate) showRate(follower, rate)
  }
}

/** On a synced deck the slider sets the shared tempo: the leader moves, and the synced deck follows it. */
function setPitch(deck: DeckIndex, pitch: number) {
  const state = getDeck(deck)
  const leader = other(deck)
  const own = state.track?.grid
  const leaderGrid = getDeck(leader).track?.grid
  if (state.sync && own && leaderGrid) {
    const bpm = own.bpm * pitchToRate(pitch, state.tempoRange)
    const current = effectiveBpm(leader) ?? leaderGrid.bpm
    const ratio = current / (own.bpm * state.rate)
    showRate(leader, (bpm * ratio) / leaderGrid.bpm)
    applyRate(leader)
    return
  }
  updateDeck(deck, { pitch })
  applyRate(deck)
}

function cycleTempoRange(deck: DeckIndex) {
  updateDeck(deck, (state) => ({ tempoRange: nextTempoRange(state.tempoRange) }))
  const state = getDeck(deck)
  if (state.sync) showRate(deck, state.rate)
  else applyRate(deck)
}

function clockOf(deck: DeckIndex) {
  const state = getDeck(deck)
  return state.track?.grid ? { grid: state.track.grid, position: position(deck), rate: state.rate } : null
}

/** Moves a synced deck onto the other deck's beats, or bars. */
function alignToLeader(deck: DeckIndex, beats: number) {
  const leader = clockOf(other(deck))
  const follower = clockOf(deck)
  if (!leader || !follower) return
  deckAudio(deck)?.seekBy(syncOffset(leader, follower, beats))
}

function pressSync(deck: DeckIndex, shift: boolean) {
  if (shift) {
    updateDeck(deck, { sync: false })
    deckAudio(deck)?.setTrim(0)
    return
  }
  if (!getDeck(deck).track?.grid || !getDeck(other(deck)).track?.grid) return
  updateDeck(other(deck), { sync: false })
  deckAudio(other(deck))?.setTrim(0)
  syncFactor[deck] = matchFactor(getDeck(deck).track!.grid!, effectiveBpm(other(deck))!)
  updateDeck(deck, { sync: true })
  applyRate(deck)
  if (getDeck(other(deck)).playing) alignToLeader(deck, getDeck(deck).playing ? 1 : 4)
  startPhaseLock()
}

/* ---------- beat grid editing ---------- */

const FALLBACK_GRID: BeatGrid = { bpm: 120, offset: 0 }

function editGrid(deck: DeckIndex, make: (grid: BeatGrid) => BeatGrid | null) {
  const track = getDeck(deck).track
  if (!track) return
  const made = make(track.grid ?? FALLBACK_GRID)
  if (!made || !(made.bpm >= 40 && made.bpm <= 250)) return
  const grid = normalizeGrid(made)
  updateDeck(deck, (state) => ({ track: state.track ? { ...state.track, grid } : null }))
  patchLibrary(track.id, { bpm: grid.bpm })
  // A new tempo can change whether the synced deck should run at the same, half or double time.
  const synced = ([deck, other(deck)] as DeckIndex[]).find((index) => getDeck(index).sync)
  if (synced !== undefined) {
    const own = getDeck(synced).track?.grid
    const leaderGrid = getDeck(other(synced)).track?.grid
    if (own && leaderGrid) syncFactor[synced] = matchFactor(own, leaderGrid.bpm * getDeck(other(synced)).rate)
  }
  lock.smoothed = null
  applyRate(deck)
}

function nudgeGrid(deck: DeckIndex, seconds: number) {
  editGrid(deck, (grid) => ({ ...grid, offset: grid.offset + seconds }))
}

function setDownbeatHere(deck: DeckIndex) {
  editGrid(deck, (grid) => ({ ...grid, offset: position(deck) }))
}

function setGridBpm(deck: DeckIndex, bpm: number) {
  editGrid(deck, (grid) => gridWithBpm(grid, Math.round(bpm * 1000) / 1000, position(deck)))
}

/** Half or double time keeps every downbeat where it was. */
function scaleGridBpm(deck: DeckIndex, factor: number) {
  editGrid(deck, (grid) => ({ bpm: grid.bpm * factor, offset: grid.offset }))
}

function resetGrid(deck: DeckIndex) {
  const auto = getDeck(deck).track?.autoGrid
  if (auto) editGrid(deck, () => auto)
}

const TAP_GAP_MS = 2000
const taps: [{ at: number; position: number }[], { at: number; position: number }[]] = [[], []]

/** Tap along: while playing, taps set tempo and beat one; while paused they set the tempo only. */
function tapTempo(deck: DeckIndex) {
  const state = getDeck(deck)
  if (!state.track) return
  const now = performance.now()
  const list = taps[deck]
  if (list.length && now - list[list.length - 1].at > TAP_GAP_MS) list.length = 0
  list.push({ at: now, position: position(deck) })
  if (list.length > 16) list.shift()
  if (list.length < 4) return
  if (state.playing) {
    editGrid(deck, () => gridFromTaps(list.map((tap) => tap.position)))
    return
  }
  const fromClock = gridFromTaps(list.map((tap) => tap.at / 1000))
  if (fromClock) editGrid(deck, (grid) => gridWithBpm(grid, fromClock.bpm / state.rate, position(deck)))
}

/* ---------- phase lock ---------- */

const LOCK_INTERVAL = 40
/** Errors under this are jitter in the position estimate, not drift: leave them alone. */
const DEADBAND_SECONDS = 0.003
/** Drift is trimmed out with a pitch change too small to hear. */
const CORRECTION_SECONDS = 1.5
const MAX_TRIM = 0.005
/** An error past this, held for SNAP_HOLD_MS, is jumped (with a crossfade) instead of trimmed. */
const SNAP_SECONDS = 0.012
const SNAP_HOLD_MS = 150
const SNAP_GAP_MS = 1000
const SMOOTHING = 0.25
const HANDS_OFF_MS = 1200

let lockTimer = 0
const touchedAt: [number, number] = [0, 0]
const lock = { smoothed: null as number | null, farSince: 0, lastSnap: 0 }

function handsOn(deck: DeckIndex) {
  touchedAt[deck] = performance.now()
  deckAudio(deck)?.setTrim(0)
  lock.smoothed = null
}

function releaseLock(audio: ReturnType<typeof deckAudio>) {
  audio?.setTrim(0)
  lock.smoothed = null
  lock.farSince = 0
}

/**
 * Keeps a synced deck on the beat. Tempo matching does most of the work; this only removes real
 * drift: tiny errors are ignored, small ones are trimmed out with a pitch change too small to hear,
 * and big ones (after a jump or a grid edit) are jumped once they've held for a moment.
 */
function lockPhase() {
  const follower = ([0, 1] as DeckIndex[]).find((deck) => getDeck(deck).sync)
  if (follower === undefined) {
    window.clearInterval(lockTimer)
    lockTimer = 0
    return
  }
  const audio = deckAudio(follower)
  const leaderState = getDeck(other(follower))
  const state = getDeck(follower)
  if (!audio || !state.playing || !leaderState.playing || state.loop.active || leaderState.loop.active) return releaseLock(audio)
  const now = performance.now()
  if (now - touchedAt[follower] < HANDS_OFF_MS || now - touchedAt[other(follower)] < HANDS_OFF_MS) return releaseLock(audio)
  const leader = clockOf(other(follower))
  const own = clockOf(follower)
  if (!leader || !own) return releaseLock(audio)
  // Only lock phase when the tempos really match, or every correction would fight the drift.
  const leaderBpm = leader.grid.bpm * leader.rate * syncFactor[follower]
  if (Math.abs(own.grid.bpm * own.rate - leaderBpm) / leaderBpm > 0.002) return releaseLock(audio)

  const offset = syncOffset(leader, own)
  if (Math.abs(offset) > SNAP_SECONDS) {
    lock.farSince ||= now
    if (now - lock.farSince >= SNAP_HOLD_MS && now - lock.lastSnap >= SNAP_GAP_MS) {
      releaseLock(audio)
      lock.lastSnap = now
      audio.seekBy(offset)
    }
    return
  }
  lock.farSince = 0
  lock.smoothed = lock.smoothed === null ? offset : lock.smoothed + (offset - lock.smoothed) * SMOOTHING
  const error = lock.smoothed
  audio.setTrim(Math.abs(error) < DEADBAND_SECONDS ? 0 : clamp(error / CORRECTION_SECONDS, -MAX_TRIM, MAX_TRIM))
}

function startPhaseLock() {
  if (!lockTimer) lockTimer = window.setInterval(lockPhase, LOCK_INTERVAL)
}

/* ---------- transport ---------- */

function play(deck: DeckIndex) {
  if (!getDeck(deck).track) return
  wakeAudio()
  if (getDeck(deck).sync && getDeck(other(deck)).playing) alignToLeader(deck, 4)
  deckAudio(deck)?.play()
  updateDeck(deck, { playing: true })
}

function pause(deck: DeckIndex, instant = false) {
  deckAudio(deck)?.pause(instant)
  updateDeck(deck, { playing: false })
}

function togglePlay(deck: DeckIndex) {
  const state = getDeck(deck)
  if (!state.track) return
  if (state.previewing) {
    updateDeck(deck, { previewing: false })
    return
  }
  if (state.playing) pause(deck)
  else play(deck)
}

function seekTo(deck: DeckIndex, seconds: number) {
  const audio = deckAudio(deck)
  if (!getDeck(deck).track || !audio) return
  wakeAudio()
  audio.seek(seconds)
}

function cueDown(deck: DeckIndex, shift: boolean) {
  const state = getDeck(deck)
  const audio = deckAudio(deck)
  if (!state.track || !audio) return
  wakeAudio()
  if (shift) {
    audio.seek(0)
    return
  }
  if (state.playing) {
    pause(deck, true)
    audio.seek(state.cuePoint)
    return
  }
  const now = position(deck)
  const cuePoint = Math.abs(now - state.cuePoint) > 0.02 ? now : state.cuePoint
  audio.seek(cuePoint)
  audio.play()
  updateDeck(deck, { cuePoint, playing: true, previewing: true })
}

function cueUp(deck: DeckIndex) {
  const state = getDeck(deck)
  if (!state.previewing) return
  pause(deck, true)
  deckAudio(deck)?.seek(state.cuePoint)
  updateDeck(deck, { previewing: false })
}

function setKeylock(deck: DeckIndex, on: boolean) {
  updateDeck(deck, { keylock: on })
  deckAudio(deck)?.setKeylock(on)
}

/* ---------- jog wheel ---------- */

const bendTimers: [number, number] = [0, 0]
const jogScratching: [boolean, boolean] = [false, false]

function jogTouch(deck: DeckIndex, touched: boolean) {
  const state = getDeck(deck)
  const audio = deckAudio(deck)
  if (!state.track || !audio) return
  wakeAudio()
  handsOn(deck)
  if (touched) {
    audio.setScratch(true)
    jogScratching[deck] = true
  } else if (jogScratching[deck]) {
    audio.setScratch(false)
    jogScratching[deck] = false
  }
}

function jogTurn(deck: DeckIndex, degrees: number, shift: boolean) {
  const state = getDeck(deck)
  const audio = deckAudio(deck)
  if (!state.track || !audio) return
  handsOn(deck)
  if (shift) {
    audio.seekBy((degrees / 360) * 10)
    return
  }
  if (jogScratching[deck]) {
    audio.scratchMove(jogDegreesToSeconds(degrees))
    return
  }
  if (state.playing) {
    audio.setBend(clamp(degrees * 0.01, -0.6, 0.6))
    window.clearTimeout(bendTimers[deck])
    bendTimers[deck] = window.setTimeout(() => audio.setBend(0), 90)
    return
  }
  audio.seekBy(jogDegreesToSeconds(degrees))
}

/* ---------- pads ---------- */

function setPadMode(deck: DeckIndex, mode: PadMode, shift: boolean) {
  const state = getDeck(deck)
  const patch: Partial<DeckState> = { padMode: mode }
  if (mode === "auto-loop") patch.rollMode = shift ? !state.rollMode : state.padMode === "auto-loop" ? state.rollMode : false
  if (shift && mode === "hot-cue") patch.hotCueBank = state.hotCueBank === 0 ? 1 : 0
  if (shift && mode === "sampler") patch.samplerBank = state.samplerBank === 0 ? 1 : 0
  updateDeck(deck, patch)
}

function setLoop(deck: DeckIndex, loop: LoopState) {
  updateDeck(deck, { loop })
  deckAudio(deck)?.setLoop(loop.active, loop.start, loop.end)
}

const sampleSources: (AudioBufferSourceNode | null)[][] = [
  [null, null, null, null],
  [null, null, null, null],
]

function padDown(deck: DeckIndex, pad: number, shift: boolean) {
  const state = getDeck(deck)
  const audio = deckAudio(deck)
  wakeAudio()

  if (state.padMode === "sampler") {
    const bank = state.samplerBank
    sampleSources[deck][pad]?.stop()
    sampleSources[deck][pad] = null
    if (shift) return
    const source = engine()?.playSample(bank, pad) ?? null
    sampleSources[deck][pad] = source
    updateDeck(deck, (current) => ({ samplesPlaying: current.samplesPlaying.map((on, index) => (index === pad ? true : on)) }))
    source?.addEventListener("ended", () => {
      if (sampleSources[deck][pad] !== source) return
      sampleSources[deck][pad] = null
      updateDeck(deck, (current) => ({ samplesPlaying: current.samplesPlaying.map((on, index) => (index === pad ? false : on)) }))
    })
    return
  }

  if (!state.track || !audio) return
  const now = position(deck)
  const grid = state.track.grid

  if (state.padMode === "hot-cue") {
    const index = state.hotCueBank * 4 + pad
    const cue = state.hotCues[index]
    if (shift) {
      updateDeck(deck, (current) => ({ hotCues: current.hotCues.map((value, i) => (i === index ? null : value)) }))
      return
    }
    if (cue === null) {
      updateDeck(deck, (current) => ({ hotCues: current.hotCues.map((value, i) => (i === index ? now : value)) }))
      return
    }
    audio.seek(cue)
    if (!state.playing) play(deck)
    return
  }

  if (state.padMode === "auto-loop") {
    if (state.rollMode) {
      const beats = ROLL_BEATS[pad]
      const loop = beatLoop(grid, now, beats)
      audio.setSlip(true)
      setLoop(deck, { ...loop, active: true, beats, roll: true })
      return
    }
    const beats = AUTO_LOOP_BEATS[pad]
    if (state.loop.active && state.loop.beats === beats) {
      setLoop(deck, { ...state.loop, active: false })
      return
    }
    setLoop(deck, { ...beatLoop(grid, now, beats), active: true, beats, roll: false })
    return
  }

  if (state.padMode === "manual-loop") {
    if (pad === 0) {
      updateDeck(deck, { loopIn: now })
      if (state.loop.active) setLoop(deck, { ...state.loop, active: false })
    } else if (pad === 1) {
      const start = state.loopIn ?? (state.loop.end > state.loop.start ? state.loop.start : null)
      if (start !== null && now > start + 0.02) setLoop(deck, { active: true, start, end: now, beats: null, roll: false })
    } else if (pad === 2) {
      if (state.loop.active) setLoop(deck, { ...state.loop, active: false })
      else if (state.loop.end > state.loop.start) {
        setLoop(deck, { ...state.loop, active: true })
        audio.seek(state.loop.start)
      }
    } else if (state.loop.end > state.loop.start) {
      const resized = shift ? doubleLoop(state.loop, state.track.duration) : halveLoop(state.loop)
      const beats = state.loop.beats ? state.loop.beats * (shift ? 2 : 0.5) : null
      setLoop(deck, { ...state.loop, ...resized, beats })
    }
  }
}

function padUp(deck: DeckIndex) {
  const state = getDeck(deck)
  if (state.padMode === "auto-loop" && state.loop.roll && state.loop.active) {
    setLoop(deck, { ...NO_LOOP })
    deckAudio(deck)?.setSlip(false)
  }
}

function setSamplerFile(bank: number, slot: number, file: File) {
  const audio = engine()
  if (!audio || !isAudioFile(file)) return
  void decode(audio.context, file).then((buffer) => {
    audio.setSample(bank, slot, buffer)
    useDj.setState((state) => ({
      samplerNames: state.samplerNames.map((names, b) => (b === bank ? names.map((name, s) => (s === slot ? file.name.replace(/\.[^.]+$/, "") : name)) : names)),
    }))
  })
}

/* ---------- effects ---------- */

function fxSeconds(deck: DeckIndex) {
  const state = getDeck(deck)
  const bpm = effectiveBpm(deck) ?? 120
  return ECHO_BEATS[state.fxBeats] * (60 / bpm)
}

function updateFxTempo(deck: DeckIndex) {
  deckAudio(deck)?.fx.setTempo(fxSeconds(deck))
}

function toggleFx(deck: DeckIndex, slot: number, shift: boolean) {
  const state = getDeck(deck)
  if (shift) {
    const next = FX_TYPES[(FX_TYPES.indexOf(state.fxTypes[slot]) + 1) % FX_TYPES.length]
    updateDeck(deck, { fxTypes: state.fxTypes.map((type, i) => (i === slot ? next : type)) })
    deckAudio(deck)?.fx.setSlot(slot, next, fxSeconds(deck))
    return
  }
  const on = !state.fxOn[slot]
  updateDeck(deck, { fxOn: state.fxOn.map((value, i) => (i === slot ? on : value)) })
  deckAudio(deck)?.fx.setOn(slot, on)
}

function setFxLevel(deck: DeckIndex, value: number) {
  updateDeck(deck, { fxLevel: value })
  deckAudio(deck)?.fx.setLevel(value)
}

function setFxBeats(deck: DeckIndex, index: number) {
  updateDeck(deck, { fxBeats: clamp(index, 0, ECHO_BEATS.length - 1) })
  updateFxTempo(deck)
}

/* ---------- mixer ---------- */

function setEq(deck: DeckIndex, band: "low" | "mid" | "high", value: number) {
  deckAudio(deck)?.setEq(band, value)
}

function setFilter(deck: DeckIndex, value: number) {
  deckAudio(deck)?.setFilter(value)
}

function setFader(deck: DeckIndex, value: number, shift: boolean) {
  const previous = getDeck(deck).fader
  updateDeck(deck, { fader: value })
  deckAudio(deck)?.setFader(value)
  if (!shift || !getDeck(deck).track) return
  if (previous <= 0.5 && value > 0.5 && !getDeck(deck).playing) play(deck)
  if (previous > 0.5 && value <= 0.5 && getDeck(deck).playing) {
    pause(deck, true)
    deckAudio(deck)?.seek(getDeck(deck).cuePoint)
  }
}

function setHeadphoneCue(deck: DeckIndex, on: boolean) {
  updateDeck(deck, { headphoneCue: on })
  deckAudio(deck)?.setCue(on)
}

function setCrossfader(value: number) {
  engine()?.setCrossfader(value)
}

function setFilterFade(on: boolean) {
  useDj.setState({ filterFade: on })
  engine()?.setFilterFade(on)
}

function setMaster(value: number) {
  engine()?.setMaster(value)
}

function setHeadphoneMix(value: number) {
  engine()?.setHeadphoneMix(value)
}

function setHeadphoneLevel(value: number) {
  engine()?.setHeadphoneLevel(value)
}

async function refreshOutputDevices(askForNames = false) {
  if (!navigator.mediaDevices?.enumerateDevices) {
    useDj.setState({ outputError: "This browser can't list audio outputs." })
    return
  }
  try {
    if (askForNames) {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      stream.getTracks().forEach((track) => track.stop())
    }
    const devices = await navigator.mediaDevices.enumerateDevices()
    const outputs = devices
      .filter((device) => device.kind === "audiooutput" && device.deviceId !== "default")
      .map((device, index) => ({ id: device.deviceId, label: device.label || `Output ${index + 1}` }))
    useDj.setState({ outputDevices: outputs, outputError: null })
  } catch {
    useDj.setState({ outputError: "Couldn't read the list of outputs." })
  }
}

async function setHeadphoneDevice(deviceId: string | null) {
  wakeAudio()
  try {
    await engine()?.setHeadphoneOutput(deviceId)
    useDj.setState({ headphoneDevice: deviceId, outputError: null })
  } catch (error) {
    useDj.setState({ outputError: error instanceof Error ? error.message : "Couldn't use that output." })
  }
}

const PANELS: Panel[] = ["library", "fx", "setup"]

function setPanel(panel: Panel) {
  useDj.setState({ panel })
}

function toggleFxPanel() {
  useDj.setState((state) => ({ panel: state.panel === "fx" ? "library" : "fx" }))
}

function cyclePanel() {
  useDj.setState((state) => ({ panel: PANELS[(PANELS.indexOf(state.panel) + 1) % PANELS.length] }))
}

function setShortcutsOpen(open: boolean) {
  useDj.setState({ shortcutsOpen: open })
}

function beatsLabel(index: number) {
  const beats = ECHO_BEATS[index]
  return beats >= 1 ? `${beats}` : `1/${Math.round(1 / beats)}`
}

export {
  AUTO_LOOP_BEATS,
  ROLL_BEATS,
  addToLibrary,
  beatLength,
  beatsLabel,
  browse,
  cueDown,
  cueUp,
  cycleTempoRange,
  effectiveBpm,
  getDeck,
  jogTouch,
  jogTurn,
  loadFiles,
  loadSelected,
  loadStarterTracks,
  loadTrack,
  padDown,
  padUp,
  position,
  pressSync,
  refreshOutputDevices,
  setCrossfader,
  setEq,
  setFader,
  setFilter,
  setFilterFade,
  setFxBeats,
  setFxLevel,
  setHeadphoneCue,
  setHeadphoneDevice,
  setHeadphoneLevel,
  setHeadphoneMix,
  setKeylock,
  setMaster,
  setPadMode,
  seekTo,
  setPitch,
  nudgeGrid,
  setDownbeatHere,
  setGridBpm,
  scaleGridBpm,
  resetGrid,
  tapTempo,
  setSamplerFile,
  toggleFx,
  cyclePanel,
  setPanel,
  setShortcutsOpen,
  toggleFxPanel,
  togglePlay,
  useDj,
  wakeAudio,
  type DeckIndex,
  type DeckState,
  type LibraryTrack,
  type LoadedTrack,
  type PadMode,
  type Panel,
}
