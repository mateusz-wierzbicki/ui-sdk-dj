import type { BeatGrid } from "../audio/dj-math"
import type { Waveform } from "../audio/analysis"

const LOW = [240, 168, 222]
const MID = [240, 222, 122]
const HIGH = [122, 218, 240]
const SHADES = 24

const styleCache = new Map<number, string>()

function bandColor(low: number, mid: number, high: number, light: number) {
  const total = low + mid + high || 1
  const l = Math.round((low / total) * SHADES)
  const h = Math.round((high / total) * SHADES)
  const key = (l * (SHADES + 1) + h) * 4 + Math.round(light * 3)
  let style = styleCache.get(key)
  if (!style) {
    const lw = l / SHADES
    const hw = h / SHADES
    const mw = Math.max(0, 1 - lw - hw)
    const scale = 0.55 + (Math.round(light * 3) / 3) * 0.45
    const channel = (i: number) => Math.round((LOW[i] * lw + MID[i] * mw + HIGH[i] * hw) * scale)
    style = `rgb(${channel(0)} ${channel(1)} ${channel(2)})`
    styleCache.set(key, style)
  }
  return style
}

type Marks = {
  cuePoint: number
  hotCues: (number | null)[]
  loop: { active: boolean; start: number; end: number }
  grid: BeatGrid | null
  accent: string
}

type Surface = { context: CanvasRenderingContext2D; width: number; height: number; ratio: number }

function prepare(canvas: HTMLCanvasElement): Surface | null {
  const context = canvas.getContext("2d")
  if (!context) return null
  const rect = canvas.getBoundingClientRect()
  const ratio = canvas.offsetWidth ? (rect.width / canvas.offsetWidth) * (window.devicePixelRatio || 1) : 1
  const width = Math.max(1, Math.round(canvas.offsetWidth * ratio))
  const height = Math.max(1, Math.round(canvas.offsetHeight * ratio))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  return { context, width, height, ratio }
}

type Strip = {
  waveform: Waveform
  grid: BeatGrid | null
  width: number
  height: number
  pxPerSecond: number
  start: number
  image: HTMLCanvasElement
}

const STRIP_SCREENS = 3
const strips = new WeakMap<HTMLCanvasElement, Strip>()

/** Draws a few screens of waveform and beat grid once, so each frame only slides it into place. */
function renderStrip(waveform: Waveform, grid: BeatGrid | null, start: number, width: number, height: number, pxPerSecond: number, ratio: number) {
  const image = document.createElement("canvas")
  image.width = width
  image.height = height
  const context = image.getContext("2d")
  if (!context) return image
  const middle = height / 2
  const timeAt = (x: number) => start + x / pxPerSecond

  if (grid) {
    const beat = 60 / grid.bpm
    const first = Math.ceil((start - grid.offset) / beat)
    const last = Math.floor((timeAt(width) - grid.offset) / beat)
    for (let n = first; n <= last; n++) {
      const x = Math.round((grid.offset + n * beat - start) * pxPerSecond)
      const downbeat = ((n % 4) + 4) % 4 === 0
      context.fillStyle = downbeat ? "rgb(255 255 255 / 0.28)" : "rgb(255 255 255 / 0.1)"
      context.fillRect(x, 0, Math.max(1, ratio * (downbeat ? 1 : 0.75)), height)
    }
  }

  const step = Math.max(1, Math.round(ratio))
  for (let x = 0; x < width; x += step) {
    const bin = Math.floor(timeAt(x) * waveform.binsPerSecond)
    if (bin < 0 || bin >= waveform.peak.length) continue
    const amplitude = waveform.peak[bin] * middle * 0.94
    if (amplitude < 0.5) continue
    context.fillStyle = bandColor(waveform.low[bin], waveform.mid[bin], waveform.high[bin], 1)
    context.fillRect(x, middle - amplitude, step, amplitude * 2)
  }
  return image
}

/** The scrolling view: the playhead sits in the middle, the track moves under it. */
function drawZoom(canvas: HTMLCanvasElement, waveform: Waveform | null, position: number, marks: Marks, seconds = 8) {
  const surface = prepare(canvas)
  if (!surface) return
  const { context, width, height, ratio } = surface
  context.clearRect(0, 0, width, height)
  const center = width / 2
  const middle = height / 2
  const pxPerSecond = width / seconds
  const xAt = (time: number) => center + (time - position) * pxPerSecond

  context.fillStyle = "rgb(255 255 255 / 0.05)"
  context.fillRect(0, middle, width, Math.max(1, ratio * 0.5))
  if (!waveform) return

  const viewStart = position - seconds / 2
  let strip = strips.get(canvas)
  const stripSeconds = seconds * STRIP_SCREENS
  if (
    !strip ||
    strip.waveform !== waveform ||
    strip.grid !== marks.grid ||
    strip.height !== height ||
    strip.pxPerSecond !== pxPerSecond ||
    viewStart < strip.start ||
    viewStart + seconds > strip.start + stripSeconds
  ) {
    const start = viewStart - seconds
    strip = {
      waveform,
      grid: marks.grid,
      width: Math.round(stripSeconds * pxPerSecond),
      height,
      pxPerSecond,
      start,
      image: renderStrip(waveform, marks.grid, start, Math.round(stripSeconds * pxPerSecond), height, pxPerSecond, ratio),
    }
    strips.set(canvas, strip)
  }
  context.drawImage(strip.image, Math.round((viewStart - strip.start) * pxPerSecond), 0, width, height, 0, 0, width, height)

  context.fillStyle = "rgb(20 21 24 / 0.5)"
  context.fillRect(0, 0, center, height)

  if (marks.loop.end > marks.loop.start) {
    context.fillStyle = marks.loop.active ? "rgb(122 218 240 / 0.18)" : "rgb(255 255 255 / 0.06)"
    context.fillRect(xAt(marks.loop.start), 0, (marks.loop.end - marks.loop.start) * pxPerSecond, height)
  }

  const marker = (time: number, color: string, label?: string) => {
    const x = xAt(time)
    if (x < -10 || x > width + 10) return
    context.fillStyle = color
    context.fillRect(Math.round(x), 0, Math.max(1, ratio), height)
    context.beginPath()
    context.moveTo(x - 5 * ratio, 0)
    context.lineTo(x + 5 * ratio, 0)
    context.lineTo(x, 7 * ratio)
    context.fill()
    if (label) {
      context.font = `600 ${9 * ratio}px "Geist Mono Variable", monospace`
      context.fillText(label, x + 3 * ratio, height - 4 * ratio)
    }
  }
  marker(marks.cuePoint, "rgb(245 190 120)")
  marks.hotCues.forEach((cue, index) => cue !== null && marker(cue, marks.accent, String(index + 1)))

  context.fillStyle = "rgb(255 255 255)"
  context.fillRect(Math.round(center - ratio), 0, Math.max(2, Math.round(ratio * 2)), height)
}

const overviewCache = new WeakMap<Waveform, { width: number; height: number; image: HTMLCanvasElement }>()

function overviewImage(waveform: Waveform, width: number, height: number) {
  const cached = overviewCache.get(waveform)
  if (cached && cached.width === width && cached.height === height) return cached.image
  const image = document.createElement("canvas")
  image.width = width
  image.height = height
  const context = image.getContext("2d")
  if (context) {
    const bins = waveform.peak.length
    const middle = height / 2
    for (let x = 0; x < width; x++) {
      const start = Math.floor((x / width) * bins)
      const end = Math.max(start + 1, Math.floor(((x + 1) / width) * bins))
      let peak = 0
      let low = 0
      let mid = 0
      let high = 0
      for (let bin = start; bin < end && bin < bins; bin++) {
        peak = Math.max(peak, waveform.peak[bin])
        low += waveform.low[bin]
        mid += waveform.mid[bin]
        high += waveform.high[bin]
      }
      const amplitude = peak * middle * 0.95
      context.fillStyle = bandColor(low, mid, high, 1)
      context.fillRect(x, middle - amplitude, 1, amplitude * 2)
    }
  }
  overviewCache.set(waveform, { width, height, image })
  return image
}

/** The whole track, with what's been played dimmed. */
function drawOverview(canvas: HTMLCanvasElement, waveform: Waveform | null, position: number, duration: number, marks: Marks) {
  const surface = prepare(canvas)
  if (!surface) return
  const { context, width, height, ratio } = surface
  context.clearRect(0, 0, width, height)
  if (!waveform || duration <= 0) return
  context.drawImage(overviewImage(waveform, width, height), 0, 0)
  const xAt = (time: number) => (time / duration) * width
  const played = xAt(position)
  context.fillStyle = "rgb(18 19 22 / 0.6)"
  context.fillRect(0, 0, played, height)
  if (marks.loop.end > marks.loop.start) {
    context.fillStyle = marks.loop.active ? "rgb(122 218 240 / 0.3)" : "rgb(255 255 255 / 0.12)"
    context.fillRect(xAt(marks.loop.start), 0, Math.max(ratio, xAt(marks.loop.end) - xAt(marks.loop.start)), height)
  }
  context.fillStyle = "rgb(245 190 120)"
  context.fillRect(Math.round(xAt(marks.cuePoint)), 0, Math.max(1, ratio), height)
  context.fillStyle = marks.accent
  marks.hotCues.forEach((cue) => cue !== null && context.fillRect(Math.round(xAt(cue)), 0, Math.max(1, ratio), height * 0.4))
  context.fillStyle = "rgb(255 255 255)"
  context.fillRect(Math.round(played - ratio / 2), 0, Math.max(1.5, ratio * 1.5), height)
}

export { drawOverview, drawZoom, type Marks }
