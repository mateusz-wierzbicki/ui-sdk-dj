import processorUrl from "./deck-processor.ts?worker&url"
import { DeckAudio } from "./deck-audio"
import { crossfaderGains, filterFadeAmounts, masterGain } from "./dj-math"
import { SAMPLE_BANKS, renderSample } from "./samples"
import type { FxType } from "./fx"

type SinkAudio = HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> }

class AudioEngine {
  readonly context: AudioContext
  readonly decks: [DeckAudio, DeckAudio]
  readonly ready: Promise<void>
  private masterSum: GainNode
  private masterLevel: GainNode
  private limiter: DynamicsCompressorNode
  private meter: AnalyserNode
  private meterData = new Float32Array(2048)
  private cueBus: GainNode
  private headphoneCue: GainNode
  private headphoneMaster: GainNode
  private headphoneLevel: GainNode
  private headphoneOut: MediaStreamAudioDestinationNode
  private headphoneAudio: SinkAudio | null = null
  private samplerBus: GainNode
  private sampleBuffers: AudioBuffer[][]
  private crossfader = 50
  private filterFade = false

  constructor(fxTypes: FxType[][]) {
    this.context = new AudioContext({ latencyHint: "interactive" })
    const gain = (value = 1) => {
      const node = this.context.createGain()
      node.gain.value = value
      return node
    }
    this.masterSum = gain(1)
    this.masterLevel = gain(masterGain(72))
    this.limiter = this.context.createDynamicsCompressor()
    this.limiter.threshold.value = -2
    this.limiter.knee.value = 2
    this.limiter.ratio.value = 20
    this.limiter.attack.value = 0.002
    this.limiter.release.value = 0.12
    this.masterSum.connect(this.masterLevel).connect(this.limiter).connect(this.context.destination)
    this.meter = this.context.createAnalyser()
    this.meter.fftSize = 2048
    this.limiter.connect(this.meter)

    this.samplerBus = gain(0.8)
    this.samplerBus.connect(this.masterSum)

    this.cueBus = gain(1)
    this.headphoneCue = gain(Math.SQRT1_2)
    this.headphoneMaster = gain(Math.SQRT1_2)
    this.headphoneLevel = gain(0.36)
    this.headphoneOut = this.context.createMediaStreamDestination()
    this.cueBus.connect(this.headphoneCue).connect(this.headphoneLevel)
    this.masterLevel.connect(this.headphoneMaster).connect(this.headphoneLevel)
    this.headphoneLevel.connect(this.headphoneOut)

    this.decks = [
      new DeckAudio(this.context, this.masterSum, this.cueBus, fxTypes[0]),
      new DeckAudio(this.context, this.masterSum, this.cueBus, fxTypes[1]),
    ]
    this.sampleBuffers = SAMPLE_BANKS.map((bank) => bank.map((definition) => renderSample(this.context, definition)))
    this.ready = this.context.audioWorklet.addModule(processorUrl).then(() => Promise.all(this.decks.map((deck) => deck.init()))).then(() => undefined)
  }

  /** RMS level of the master output right now, 0 to 1. */
  masterRms() {
    this.meter.getFloatTimeDomainData(this.meterData)
    let sum = 0
    for (const sample of this.meterData) sum += sample * sample
    return Math.sqrt(sum / this.meterData.length)
  }

  resume() {
    const activated = navigator.userActivation?.hasBeenActive ?? true
    if (this.context.state === "suspended" && activated) void this.context.resume()
  }

  setCrossfader(value: number) {
    this.crossfader = value
    this.applyCrossfader()
  }

  setFilterFade(on: boolean) {
    this.filterFade = on
    this.applyCrossfader()
  }

  private applyCrossfader() {
    const gains = crossfaderGains(this.crossfader)
    const fade = this.filterFade ? filterFadeAmounts(this.crossfader) : { left: 0, right: 0 }
    this.decks[0].setCrossfade(gains.left, fade.left)
    this.decks[1].setCrossfade(gains.right, fade.right)
  }

  setMaster(value: number) {
    this.masterLevel.gain.setTargetAtTime(masterGain(value), this.context.currentTime, 0.01)
  }

  setHeadphoneMix(value: number) {
    const x = Math.min(1, Math.max(0, value / 100))
    const now = this.context.currentTime
    this.headphoneCue.gain.setTargetAtTime(Math.cos((x * Math.PI) / 2), now, 0.01)
    this.headphoneMaster.gain.setTargetAtTime(Math.sin((x * Math.PI) / 2), now, 0.01)
  }

  setHeadphoneLevel(value: number) {
    this.headphoneLevel.gain.setTargetAtTime(Math.pow(value / 100, 2), this.context.currentTime, 0.01)
  }

  /** Sends the headphone mix to another output device; null turns it off. */
  async setHeadphoneOutput(deviceId: string | null) {
    if (!deviceId) {
      this.headphoneAudio?.pause()
      this.headphoneAudio = null
      return
    }
    const audio: SinkAudio = this.headphoneAudio ?? new Audio()
    if (!audio.setSinkId) throw new Error("This browser can't send audio to a second output.")
    audio.srcObject = this.headphoneOut.stream
    await audio.setSinkId(deviceId)
    await audio.play()
    this.headphoneAudio = audio
  }

  setSample(bank: number, slot: number, buffer: AudioBuffer) {
    this.sampleBuffers[bank][slot] = buffer
  }

  playSample(bank: number, slot: number) {
    const buffer = this.sampleBuffers[bank]?.[slot]
    if (!buffer) return null
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.connect(this.samplerBus)
    source.start()
    return source
  }
}

let engine: AudioEngine | null = null

function getEngine(fxTypes?: FxType[][]) {
  if (engine) return engine
  if (typeof AudioContext === "undefined" || typeof AudioWorkletNode === "undefined" || !fxTypes) return null
  engine = new AudioEngine(fxTypes)
  if (import.meta.env.DEV) Object.assign(window, { __djEngine: engine })
  return engine
}

export { AudioEngine, getEngine }
