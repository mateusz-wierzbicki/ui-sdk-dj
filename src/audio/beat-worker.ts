import { analyzeBeats } from "./beat-grid"

type Job = { id: number; mono: Float32Array; sampleRate: number }

self.onmessage = (event: MessageEvent<Job>) => {
  const { id, mono, sampleRate } = event.data
  let result = null
  try {
    result = analyzeBeats(mono, sampleRate)
  } catch {
    result = null
  }
  self.postMessage({ id, result })
}
