declare const sampleRate: number
declare const currentTime: number
declare function registerProcessor(name: string, processor: unknown): void
declare class AudioWorkletProcessor {
  readonly port: MessagePort
}

type DeckMessage =
  | { type: "load"; channels: Float32Array[] }
  | { type: "unload" }
  | { type: "play" }
  | { type: "pause"; instant?: boolean }
  | { type: "seek"; position: number }
  | { type: "seek-by"; seconds: number }
  | { type: "tempo"; rate: number }
  | { type: "bend"; amount: number }
  | { type: "trim"; amount: number }
  | { type: "motor"; seconds: number }
  | { type: "scratch"; active: boolean }
  | { type: "scratch-move"; seconds: number }
  | { type: "loop"; active: boolean; start: number; end: number }
  | { type: "slip"; active: boolean; release?: boolean }

const REPORT_EVERY = 4
const SCRATCH_LAG = 0.025

class DeckProcessor extends AudioWorkletProcessor {
  private left: Float32Array<ArrayBufferLike> = new Float32Array(0)
  private right: Float32Array<ArrayBufferLike> = new Float32Array(0)
  private length = 0
  private position = 0
  private playing = false
  private motor = 0
  private motorSeconds = 0.004
  private tempo = 1
  private bend = 0
  private trim = 0
  private scratching = false
  private scratchTarget = 0
  private scratchRate = 0
  private loopActive = false
  private loopStart = 0
  private loopEnd = 0
  private slipActive = false
  private slipPosition = 0
  private rate = 0
  private blocks = 0
  /** A jump crossfades from where it left for a few ms, so seeks and sync snaps don't click. */
  private fadeFrom = 0
  private fadeLeft = 0
  private readonly fadeFrames = Math.round(0.005 * sampleRate)

  constructor() {
    super()
    this.port.onmessage = (event: MessageEvent<DeckMessage>) => this.handle(event.data)
  }

  private handle(message: DeckMessage) {
    switch (message.type) {
      case "load":
        this.left = message.channels[0]
        this.right = message.channels[1] ?? message.channels[0]
        this.length = this.left.length
        this.position = 0
        this.playing = false
        this.motor = 0
        this.loopActive = false
        this.slipActive = false
        break
      case "unload":
        this.left = new Float32Array(0)
        this.right = this.left
        this.length = 0
        this.playing = false
        break
      case "play":
        if (this.length) this.playing = true
        break
      case "pause":
        this.playing = false
        if (message.instant) this.motor = 0
        break
      case "seek":
      case "seek-by":
        if (this.length && this.motor > 0.01) {
          this.fadeFrom = this.position
          this.fadeLeft = this.fadeFrames
        }
        this.position = this.clampPosition(message.type === "seek" ? message.position * sampleRate : this.position + message.seconds * sampleRate)
        this.scratchTarget = this.position
        break
      case "tempo":
        this.tempo = message.rate
        break
      case "bend":
        this.bend = message.amount
        break
      case "trim":
        this.trim = message.amount
        break
      case "motor":
        this.motorSeconds = Math.max(0.002, message.seconds)
        break
      case "scratch":
        if (message.active && !this.scratching) {
          this.scratchTarget = this.position
          this.scratchRate = this.rate
        }
        this.scratching = message.active
        break
      case "scratch-move":
        this.scratchTarget = this.clampPosition(this.scratchTarget + message.seconds * sampleRate)
        break
      case "loop":
        this.loopActive = message.active && message.end > message.start
        this.loopStart = message.start * sampleRate
        this.loopEnd = message.end * sampleRate
        if (this.loopActive && (this.position > this.loopEnd || this.position < this.loopStart - sampleRate * 0.05)) {
          this.position = this.loopStart
        }
        break
      case "slip":
        if (message.active && !this.slipActive) this.slipPosition = this.position
        if (!message.active && this.slipActive && message.release !== false) {
          this.position = this.clampPosition(this.slipPosition)
          this.scratchTarget = this.position
        }
        this.slipActive = message.active
        break
    }
  }

  private clampPosition(samples: number) {
    return Math.min(Math.max(0, samples), Math.max(0, this.length - 1))
  }

  private read(data: Float32Array<ArrayBufferLike>, position: number) {
    const index = Math.floor(position)
    const fraction = position - index
    const before = data[index - 1] ?? 0
    const now = data[index] ?? 0
    const next = data[index + 1] ?? 0
    const after = data[index + 2] ?? 0
    const c = (next - before) * 0.5
    const v = now - next
    const w = c + v
    const a = w + v + (after - now) * 0.5
    const b = w + a
    return ((a * fraction - b) * fraction + c) * fraction + now
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]) {
    const output = outputs[0]
    const outLeft = output[0]
    const outRight = output[1] ?? output[0]
    const frames = outLeft.length
    let ended = false

    if (!this.length) {
      outLeft.fill(0)
      outRight.fill(0)
    } else {
      const motorStep = 1 - Math.exp(-1 / (this.motorSeconds * sampleRate))
      const scratchLag = SCRATCH_LAG * sampleRate
      const loopLength = this.loopEnd - this.loopStart

      for (let i = 0; i < frames; i++) {
        this.motor += ((this.playing ? 1 : 0) - this.motor) * motorStep
        let rate: number
        if (this.scratching) {
          const wanted = (this.scratchTarget - this.position) / scratchLag
          this.scratchRate += (wanted - this.scratchRate) * 0.01
          rate = this.scratchRate
        } else {
          rate = this.motor * (this.tempo + this.bend + this.trim)
        }

        outLeft[i] = this.read(this.left, this.position)
        outRight[i] = this.read(this.right, this.position)
        if (this.fadeLeft > 0) {
          const old = this.fadeLeft / this.fadeFrames
          outLeft[i] = outLeft[i] * (1 - old) + this.read(this.left, this.fadeFrom) * old
          outRight[i] = outRight[i] * (1 - old) + this.read(this.right, this.fadeFrom) * old
          this.fadeFrom = Math.min(Math.max(0, this.fadeFrom + rate), this.length - 1)
          this.fadeLeft--
        }
        this.position += rate
        if (this.slipActive) this.slipPosition += this.motor * this.tempo

        if (this.loopActive && loopLength > 0) {
          if (rate > 0 && this.position >= this.loopEnd) this.position -= loopLength
          else if (rate < 0 && this.position < this.loopStart) this.position += loopLength
        }
        if (this.position >= this.length - 1) {
          this.position = this.length - 1
          if (this.playing && !this.scratching) {
            this.playing = false
            this.motor = 0
            ended = true
          }
        } else if (this.position < 0) {
          this.position = 0
        }
        this.rate = rate
      }
    }

    this.blocks++
    if (ended || this.blocks % REPORT_EVERY === 0) {
      this.port.postMessage({
        type: "state",
        position: this.position / sampleRate,
        rate: this.rate,
        playing: this.playing,
        slipPosition: this.slipActive ? this.slipPosition / sampleRate : null,
        time: currentTime,
        ended,
      })
    }
    return true
  }
}

registerProcessor("deck-player", DeckProcessor)
