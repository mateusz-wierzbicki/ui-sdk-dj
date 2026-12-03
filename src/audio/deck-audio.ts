import SignalsmithStretch from "signalsmith-stretch"
import { FxUnit, type FxType } from "./fx"
import { channelFaderGain, eqGainDb, filterCutoffs, keylockSemitones } from "./dj-math"

type PlayerReport = {
  position: number
  rate: number
  playing: boolean
  slipPosition: number | null
  time: number
  ended: boolean
}

type StretchNode = AudioNode & {
  schedule: (change: Record<string, number | boolean>) => void
  start: (when?: number) => void
  stop: (when?: number) => void
  latency: () => number | Promise<number>
}

type PlayerMessage = Record<string, unknown> & { type: string }

class DeckAudio {
  readonly trim: GainNode
  readonly eqLow: BiquadFilterNode
  readonly eqMid: BiquadFilterNode
  readonly eqHigh: BiquadFilterNode
  readonly lowpass: BiquadFilterNode
  readonly highpass: BiquadFilterNode
  readonly fadeHighpass: BiquadFilterNode
  readonly fx: FxUnit
  readonly preFader: GainNode
  readonly fader: GainNode
  readonly crossfade: GainNode
  readonly cueSend: GainNode
  private dry: GainNode
  private keyed: GainNode
  private player: AudioWorkletNode | null = null
  private stretch: StretchNode | null = null
  private keylock = false
  private keyedActive = false
  private lastSemitones = 0
  private stretchLatency = 0
  private stretchStop = 0
  private duration = 0
  private scratching = false
  report: PlayerReport = { position: 0, rate: 0, playing: false, slipPosition: null, time: 0, ended: false }
  onReport: ((report: PlayerReport) => void) | null = null

  private context: AudioContext

  constructor(context: AudioContext, output: AudioNode, cueBus: AudioNode, fxTypes: FxType[]) {
    this.context = context
    const gain = (value = 1) => {
      const node = context.createGain()
      node.gain.value = value
      return node
    }
    const filter = (type: BiquadFilterType, frequency: number, q = 0.7) => {
      const node = context.createBiquadFilter()
      node.type = type
      node.frequency.value = frequency
      node.Q.value = q
      return node
    }
    this.dry = gain(1)
    this.keyed = gain(0)
    this.trim = gain(0.9)
    this.eqLow = filter("lowshelf", 220)
    this.eqMid = filter("peaking", 1000, 0.7)
    this.eqHigh = filter("highshelf", 3200)
    this.lowpass = filter("lowpass", 22000, 1.1)
    this.highpass = filter("highpass", 10, 1.1)
    this.fadeHighpass = filter("highpass", 10, 0.9)
    this.fx = new FxUnit(context, fxTypes)
    this.fx.setLevel(35)
    this.preFader = gain(1)
    this.fader = gain(channelFaderGain(80))
    this.crossfade = gain(1)
    this.cueSend = gain(0)

    this.dry.connect(this.trim)
    this.keyed.connect(this.trim)
    this.trim.connect(this.eqLow).connect(this.eqMid).connect(this.eqHigh).connect(this.lowpass).connect(this.highpass).connect(this.fadeHighpass)
    this.fadeHighpass.connect(this.fx.input)
    this.fx.output.connect(this.preFader)
    this.preFader.connect(this.fader).connect(this.crossfade).connect(output)
    this.preFader.connect(this.cueSend).connect(cueBus)
  }

  async init() {
    this.player = new AudioWorkletNode(this.context, "deck-player", { numberOfInputs: 0, outputChannelCount: [2] })
    this.player.port.onmessage = (event: MessageEvent<PlayerReport & { type: string }>) => {
      if (event.data.type !== "state") return
      this.report = event.data
      this.updateKeylock()
      this.onReport?.(this.report)
    }
    this.player.connect(this.dry)
    try {
      this.stretch = (await SignalsmithStretch(this.context)) as unknown as StretchNode
      this.stretch.connect(this.keyed)
      const latency = Number(await this.stretch.latency())
      this.stretchLatency = Number.isFinite(latency) && latency > 0 ? latency : 0
    } catch {
      this.stretch = null
    }
  }

  private post(message: PlayerMessage, transfer: Transferable[] = []) {
    this.player?.port.postMessage(message, transfer)
  }

  load(buffer: AudioBuffer) {
    this.duration = buffer.duration
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, i) => buffer.getChannelData(i).slice())
    this.post({ type: "load", channels }, channels.map((channel) => channel.buffer))
    this.report = { position: 0, rate: 0, playing: false, slipPosition: null, time: this.context.currentTime, ended: false }
  }

  play() {
    this.post({ type: "play" })
  }

  pause(instant = false) {
    this.post({ type: "pause", instant })
  }

  seek(position: number) {
    const duration = this.duration
    const clamped = Math.min(Math.max(0, position), Math.max(0, duration - 0.001))
    this.post({ type: "seek", position: clamped })
    this.report = { ...this.report, position: clamped, time: this.context.currentTime }
  }

  setTempo(rate: number) {
    this.post({ type: "tempo", rate })
  }

  /**
   * Moves the playhead by an amount rather than to a place. The player applies it to where it
   * really is, so output latency and message delay can't throw the jump off, which matters for sync.
   */
  seekBy(seconds: number) {
    this.post({ type: "seek-by", seconds })
    this.report = { ...this.report, position: Math.min(Math.max(0, this.report.position + seconds), this.duration) }
  }

  setBend(amount: number) {
    this.post({ type: "bend", amount })
  }

  /** A small tempo correction the beat sync uses to hold phase, separate from the user's bend. */
  setTrim(amount: number) {
    this.post({ type: "trim", amount })
  }

  setMotor(seconds: number) {
    this.post({ type: "motor", seconds })
  }

  setScratch(active: boolean) {
    this.scratching = active
    this.post({ type: "scratch", active })
    this.updateKeylock()
  }

  scratchMove(seconds: number) {
    this.post({ type: "scratch-move", seconds })
  }

  setLoop(active: boolean, start = 0, end = 0) {
    this.post({ type: "loop", active, start, end })
  }

  setSlip(active: boolean, release = true) {
    this.post({ type: "slip", active, release })
  }

  /** The stretcher is heavy, so it only runs, and only gets input, while key lock is on. */
  setKeylock(on: boolean) {
    if (on === this.keylock) return
    this.keylock = on
    window.clearTimeout(this.stretchStop)
    if (this.stretch && this.player) {
      if (on) {
        this.player.connect(this.stretch)
        this.stretch.start()
        this.lastSemitones = Number.NaN
      } else {
        const { player, stretch } = this
        this.stretchStop = window.setTimeout(() => {
          stretch.stop()
          player.disconnect(stretch)
        }, 80)
      }
    }
    this.updateKeylock()
  }

  /** Key lock only runs while playback is near normal speed; scratches and stops use the direct path. */
  private updateKeylock() {
    if (!this.stretch) return
    const rate = this.report.rate
    const wanted = this.keylock && !this.scratching && rate > 0.5 && rate < 2
    if (wanted) {
      const semitones = keylockSemitones(rate)
      if (!(Math.abs(semitones - this.lastSemitones) <= 0.01)) {
        this.stretch.schedule({ semitones })
        this.lastSemitones = semitones
      }
    }
    if (wanted !== this.keyedActive) {
      this.keyedActive = wanted
      const now = this.context.currentTime
      this.keyed.gain.setTargetAtTime(wanted ? 1 : 0, now, 0.015)
      this.dry.gain.setTargetAtTime(wanted ? 0 : 1, now, 0.015)
    }
  }

  /** Where the listener is now, accounting for output latency and the key lock delay. */
  position(now = this.context.currentTime) {
    const { position, rate, time } = this.report
    const duration = this.duration
    const latency = (this.context.outputLatency || 0) + (this.context.baseLatency || 0) + (this.keyedActive ? this.stretchLatency : 0)
    const extrapolated = position + rate * Math.max(0, now - time) - rate * latency
    if (!Number.isFinite(extrapolated)) return Math.min(Math.max(0, position), duration)
    return Math.min(Math.max(0, extrapolated), duration)
  }

  setEq(band: "low" | "mid" | "high", value: number) {
    const node = band === "low" ? this.eqLow : band === "mid" ? this.eqMid : this.eqHigh
    node.gain.setTargetAtTime(eqGainDb(value), this.context.currentTime, 0.01)
  }

  setFilter(value: number) {
    const { lowpass, highpass } = filterCutoffs(value)
    const now = this.context.currentTime
    this.lowpass.frequency.setTargetAtTime(lowpass, now, 0.01)
    this.highpass.frequency.setTargetAtTime(highpass, now, 0.01)
  }

  setFader(value: number) {
    this.fader.gain.setTargetAtTime(channelFaderGain(value), this.context.currentTime, 0.005)
  }

  setCrossfade(gain: number, fadeAmount: number) {
    const now = this.context.currentTime
    this.crossfade.gain.setTargetAtTime(gain, now, 0.005)
    this.fadeHighpass.frequency.setTargetAtTime(10 * Math.pow(600, fadeAmount), now, 0.01)
  }

  setCue(on: boolean) {
    this.cueSend.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.01)
  }
}

export { DeckAudio, type PlayerReport }
