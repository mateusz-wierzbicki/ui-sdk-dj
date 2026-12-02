type BeatAnalysis = {
  bpm: number
  /** Time of the first downbeat, in seconds, at or after zero. */
  offset: number
  /** How clearly the beats line up with the grid, roughly 1 (none) to 10+ (very clear). */
  confidence: number
}

type Envelope = { onset: Float32Array; low: Float32Array; fps: number }

const HOP = 64
const MIN_BPM = 70
const MAX_BPM = 180

function onePole(cutoff: number, sampleRate: number) {
  return 1 - Math.exp((-2 * Math.PI * cutoff) / sampleRate)
}

/** How much the level jumps at each moment, with the bass band weighted most, since kicks carry the beat. */
function onsetEnvelope(mono: Float32Array, sampleRate: number): Envelope {
  const frames = Math.floor(mono.length / HOP)
  const lowEnergy = new Float32Array(frames)
  const fullEnergy = new Float32Array(frames)
  const lowCoefficient = onePole(160, sampleRate)
  let low = 0
  for (let frame = 0; frame < frames; frame++) {
    let lowSum = 0
    let fullSum = 0
    const start = frame * HOP
    for (let i = start; i < start + HOP; i++) {
      const sample = mono[i]
      low += (sample - low) * lowCoefficient
      lowSum += low * low
      fullSum += sample * sample
    }
    lowEnergy[frame] = Math.log1p((lowSum / HOP) * 1e4)
    fullEnergy[frame] = Math.log1p((fullSum / HOP) * 1e4)
  }

  const flux = (energy: Float32Array) => {
    const out = new Float32Array(frames)
    let peak = 1e-9
    for (let frame = 1; frame < frames; frame++) {
      const rise = Math.max(0, energy[frame] - energy[frame - 1])
      out[frame] = rise
      if (rise > peak) peak = rise
    }
    for (let frame = 0; frame < frames; frame++) out[frame] /= peak
    return out
  }
  const lowFlux = flux(lowEnergy)
  const fullFlux = flux(fullEnergy)

  const fps = sampleRate / HOP
  const onset = new Float32Array(frames)
  const window = Math.max(1, Math.round(fps * 0.25))
  let running = 0
  const combined = new Float32Array(frames)
  for (let frame = 0; frame < frames; frame++) combined[frame] = 0.65 * lowFlux[frame] + 0.35 * fullFlux[frame]
  for (let frame = 0; frame < frames; frame++) {
    running += combined[frame]
    if (frame >= window) running -= combined[frame - window]
    const mean = running / Math.min(frame + 1, window)
    onset[frame] = Math.max(0, combined[frame] - mean)
  }
  return { onset, low: lowFlux, fps }
}

/** Folds the envelope onto one beat period: a sharp peak means the period fits the music. */
function fold(onset: Float32Array, period: number, bins: number) {
  const histogram = new Float32Array(bins)
  for (let frame = 0; frame < onset.length; frame++) {
    const value = onset[frame]
    if (value === 0) continue
    const phase = frame / period
    histogram[Math.floor((phase - Math.floor(phase)) * bins) % bins] += value
  }
  return histogram
}

function sharpness(histogram: Float32Array) {
  let sum = 0
  let best = 0
  const bins = histogram.length
  for (let bin = 0; bin < bins; bin++) {
    const smoothed = histogram[(bin + bins - 1) % bins] * 0.25 + histogram[bin] * 0.5 + histogram[(bin + 1) % bins] * 0.25
    sum += histogram[bin]
    if (smoothed > best) best = smoothed
  }
  return sum > 0 ? best / (sum / bins) : 0
}

function tempoPrior(bpm: number) {
  const octaves = Math.log2(bpm / 118)
  return Math.exp(-0.5 * (octaves / 0.75) ** 2)
}

/**
 * Tries every tempo in range against the whole song, then refines the best few. Folding is
 * cheap, and scanning everything avoids locking onto a related tempo like 4/5 or 2/3 of the beat.
 */
function bestTempo(onset: Float32Array, fps: number) {
  const scored: { bpm: number; score: number }[] = []
  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm += 0.1) {
    scored.push({ bpm, score: sharpness(fold(onset, (60 * fps) / bpm, 96)) * (0.85 + 0.15 * tempoPrior(bpm)) })
  }
  scored.sort((a, b) => b.score - a.score)
  let best = { bpm: scored[0].bpm, score: 0 }
  for (const candidate of scored.slice(0, 3)) {
    for (let bpm = candidate.bpm - 0.15; bpm <= candidate.bpm + 0.15; bpm += 0.005) {
      const score = sharpness(fold(onset, (60 * fps) / bpm, 96)) * (0.85 + 0.15 * tempoPrior(bpm))
      if (score > best.score) best = { bpm, score }
    }
  }
  return best
}

/** Where in the beat the hits land, interpolated between histogram bins. */
function beatPhase(onset: Float32Array, period: number) {
  const bins = 192
  const histogram = fold(onset, period, bins)
  const smoothed = new Float32Array(bins)
  for (let bin = 0; bin < bins; bin++) {
    smoothed[bin] = histogram[(bin + bins - 1) % bins] * 0.25 + histogram[bin] * 0.5 + histogram[(bin + 1) % bins] * 0.25
  }
  let peak = 0
  for (let bin = 1; bin < bins; bin++) if (smoothed[bin] > smoothed[peak]) peak = bin
  const before = smoothed[(peak + bins - 1) % bins]
  const after = smoothed[(peak + 1) % bins]
  const curve = before - 2 * smoothed[peak] + after
  const shift = curve !== 0 ? (0.5 * (before - after)) / curve : 0
  return (((peak + 0.5 + shift) / bins) % 1 + 1) % 1
}

/** Which beat of four is the downbeat: the one where the bass hits hardest on average. */
function downbeatIndex(low: Float32Array, fps: number, firstBeat: number, beat: number) {
  const sums = [0, 0, 0, 0]
  const counts = [0, 0, 0, 0]
  for (let n = 0; ; n++) {
    const frame = Math.round((firstBeat + n * beat) * fps)
    if (frame >= low.length) break
    let value = 0
    for (let f = Math.max(0, frame - 2); f <= Math.min(low.length - 1, frame + 2); f++) value = Math.max(value, low[f])
    sums[n % 4] += value
    counts[n % 4]++
  }
  let best = 0
  for (let k = 1; k < 4; k++) if (sums[k] / Math.max(1, counts[k]) > sums[best] / Math.max(1, counts[best]) * 1.04) best = k
  return best
}

/** Finds a constant tempo to 0.005 BPM, the first beat to a few milliseconds, and the bar's downbeat. */
function analyzeBeats(mono: Float32Array, sampleRate: number): BeatAnalysis | null {
  if (mono.length < sampleRate * 4) return null
  const { onset, low, fps } = onsetEnvelope(mono, sampleRate)
  const tempo = bestTempo(onset, fps)
  if (!tempo.score) return null
  const period = (60 * fps) / tempo.bpm
  const beat = 60 / tempo.bpm
  const firstBeat = (beatPhase(onset, period) * period) / fps
  const downbeat = firstBeat + downbeatIndex(low, fps, firstBeat, beat) * beat
  const bar = beat * 4
  const offset = ((downbeat % bar) + bar) % bar
  return { bpm: Math.round(tempo.bpm * 1000) / 1000, offset, confidence: tempo.score }
}

/** Mono at a lower rate is plenty for finding beats and keeps the work small. */
function prepareForAnalysis(channels: Float32Array[], sampleRate: number) {
  const factor = Math.max(1, Math.floor(sampleRate / 11025))
  const length = Math.floor(channels[0].length / factor)
  const mono = new Float32Array(length)
  for (let i = 0; i < length; i++) {
    let sum = 0
    for (let j = 0; j < factor; j++) {
      const index = i * factor + j
      for (const channel of channels) sum += channel[index]
    }
    mono[i] = sum / (factor * channels.length)
  }
  return { mono, sampleRate: sampleRate / factor }
}

export { analyzeBeats, prepareForAnalysis, type BeatAnalysis }
