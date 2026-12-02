import BeatWorker from "./beat-worker.ts?worker"
import { analyzeBeats, prepareForAnalysis, type BeatAnalysis } from "./beat-grid"
import type { BeatGrid } from "./dj-math"

const BINS_PER_SECOND = 100

type Waveform = {
  binsPerSecond: number
  peak: Float32Array
  low: Float32Array
  mid: Float32Array
  high: Float32Array
}

type TrackTags = { title: string; artist: string; artwork: string | null }

function tagsFromFilename(name: string): TrackTags {
  const base = name.replace(/\.[^.]+$/, "").replace(/_/g, " ").trim()
  const split = base.split(/\s+-\s+/)
  if (split.length >= 2) return { artist: split[0], title: split.slice(1).join(" - "), artwork: null }
  return { title: base, artist: "", artwork: null }
}

async function readTags(file: File): Promise<TrackTags> {
  const fallback = tagsFromFilename(file.name)
  try {
    const { parseBlob } = await import("music-metadata")
    const metadata = await parseBlob(file, { duration: false })
    const picture = metadata.common.picture?.[0]
    return {
      title: metadata.common.title?.trim() || fallback.title,
      artist: metadata.common.artist?.trim() || fallback.artist,
      artwork: picture ? URL.createObjectURL(new Blob([picture.data as BlobPart], { type: picture.format })) : null,
    }
  } catch {
    return fallback
  }
}

async function decode(context: BaseAudioContext, file: Blob) {
  const bytes = await file.arrayBuffer()
  return context.decodeAudioData(bytes)
}

let worker: Worker | null = null
let nextJob = 0
const jobs = new Map<number, (result: BeatAnalysis | null) => void>()

function analyzeOffThread(mono: Float32Array, sampleRate: number) {
  if (typeof Worker === "undefined") return Promise.resolve(analyzeBeats(mono, sampleRate))
  if (!worker) {
    worker = new BeatWorker()
    worker.onmessage = (event: MessageEvent<{ id: number; result: BeatAnalysis | null }>) => {
      jobs.get(event.data.id)?.(event.data.result)
      jobs.delete(event.data.id)
    }
  }
  const id = nextJob++
  const thread = worker
  return new Promise<BeatAnalysis | null>((resolve) => {
    jobs.set(id, resolve)
    thread.postMessage({ id, mono, sampleRate }, [mono.buffer])
  })
}

/** Tempo, first downbeat and confidence, worked out in a background thread. */
async function detectBeatGrid(buffer: AudioBuffer): Promise<BeatGrid | null> {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  const { mono, sampleRate } = prepareForAnalysis(channels, buffer.sampleRate)
  const result = await analyzeOffThread(mono, sampleRate)
  return result ? { bpm: result.bpm, offset: result.offset } : null
}

function onePole(cutoff: number, sampleRate: number) {
  return 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate)
}

/** Peak height per bin, plus how much of the bin's energy sits in the lows, mids and highs. */
function computeWaveform(buffer: AudioBuffer, binsPerSecond = BINS_PER_SECOND): Waveform {
  const left = buffer.getChannelData(0)
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : left
  const binSize = Math.max(1, Math.floor(buffer.sampleRate / binsPerSecond))
  const bins = Math.ceil(left.length / binSize)
  const peak = new Float32Array(bins)
  const low = new Float32Array(bins)
  const mid = new Float32Array(bins)
  const high = new Float32Array(bins)
  const lowCoefficient = onePole(220, buffer.sampleRate)
  const highCoefficient = onePole(2800, buffer.sampleRate)
  let lowState = 0
  let highState = 0
  let maxPeak = 0.0001

  for (let bin = 0; bin < bins; bin++) {
    const start = bin * binSize
    const end = Math.min(left.length, start + binSize)
    let binPeak = 0
    let lowSum = 0
    let midSum = 0
    let highSum = 0
    for (let i = start; i < end; i++) {
      const sample = (left[i] + right[i]) * 0.5
      lowState += (sample - lowState) * lowCoefficient
      highState += (sample - highState) * highCoefficient
      const lows = lowState
      const mids = highState - lowState
      const highs = sample - highState
      const magnitude = Math.abs(sample)
      if (magnitude > binPeak) binPeak = magnitude
      lowSum += lows * lows
      midSum += mids * mids
      highSum += highs * highs
    }
    const count = Math.max(1, end - start)
    peak[bin] = binPeak
    low[bin] = Math.sqrt(lowSum / count)
    mid[bin] = Math.sqrt(midSum / count) * 1.6
    high[bin] = Math.sqrt(highSum / count) * 3
    if (binPeak > maxPeak) maxPeak = binPeak
  }
  for (let bin = 0; bin < bins; bin++) peak[bin] /= maxPeak
  return { binsPerSecond: buffer.sampleRate / binSize, peak, low, mid, high }
}

export { BINS_PER_SECOND, computeWaveform, decode, detectBeatGrid, readTags, tagsFromFilename, type TrackTags, type Waveform }
