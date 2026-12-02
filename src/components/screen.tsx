import { useEffect, useRef, type ChangeEvent } from "react"
import { useShallow } from "zustand/react/shallow"
import { HugeiconsIcon } from "@hugeicons/react"
import { Add01Icon, HeadphonesIcon, MusicNote03Icon, Settings02Icon } from "@hugeicons/core-free-icons"
import { Button } from "@ui-sdk/react/button"
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@ui-sdk/react/select"
import { formatTime } from "../audio/dj-math"
import {
  addToLibrary,
  beatsLabel,
  browse,
  effectiveBpm,
  position,
  refreshOutputDevices,
  setHeadphoneDevice,
  togglePanel,
  useDj,
  type DeckIndex,
} from "../state/dj-store"
import { drawOverview, drawZoom } from "./waveform"

const ACCENT = ["rgb(240 168 222)", "rgb(176 188 245)"]

function Screen() {
  return (
    <div className="screen">
      <DeckDisplay deck={0} />
      <CenterPanel />
      <DeckDisplay deck={1} />
    </div>
  )
}

function DeckDisplay({ deck }: { deck: DeckIndex }) {
  const state = useDj((store) => store.decks[deck])
  const zoomRef = useRef<HTMLCanvasElement>(null)
  const overviewRef = useRef<HTMLCanvasElement>(null)
  const elapsedRef = useRef<HTMLSpanElement>(null)
  const remainingRef = useRef<HTMLSpanElement>(null)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    let frame = 0
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const current = stateRef.current
      const track = current.track
      const now = track ? position(deck) : 0
      const marks = {
        cuePoint: current.cuePoint,
        hotCues: current.hotCues,
        loop: current.loop,
        grid: track?.grid ?? null,
        accent: ACCENT[deck],
      }
      if (zoomRef.current) drawZoom(zoomRef.current, track?.waveform ?? null, now, marks)
      if (overviewRef.current) drawOverview(overviewRef.current, track?.waveform ?? null, now, track?.duration ?? 0, marks)
      if (elapsedRef.current) elapsedRef.current.textContent = formatTime(now)
      if (remainingRef.current) remainingRef.current.textContent = `−${formatTime((track?.duration ?? 0) - now)}`
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [deck])

  const track = state.track
  const bpm = effectiveBpm(deck)
  const pitch = (state.rate - 1) * 100
  const fxActive = state.fxTypes.filter((_, index) => state.fxOn[index])

  return (
    <section className="display" data-deck={deck + 1} data-drop-deck={deck} aria-label={`Deck ${deck + 1} display`}>
      <header className="display-head">
        <span className="display-art" aria-hidden>
          {track?.artwork ? <img src={track.artwork} alt="" /> : <HugeiconsIcon icon={MusicNote03Icon} strokeWidth={1.8} />}
        </span>
        <span className="display-title">
          <strong>{state.loading ? `Loading ${state.loading}…` : (track?.title ?? "No track loaded")}</strong>
          <span>{state.error ?? (track ? track.artist || "Unknown artist" : "Drop an MP3 here, or load one from the library")}</span>
        </span>
        <span className="display-bpm">
          <strong>{bpm ? bpm.toFixed(1) : track?.analyzing ? "···" : "—"}</strong>
          <span>BPM</span>
        </span>
      </header>
      <canvas ref={zoomRef} className="display-zoom" aria-hidden />
      <canvas ref={overviewRef} className="display-overview" aria-hidden />
      <footer className="display-status">
        <span className="display-time" ref={elapsedRef}>0:00.0</span>
        <span className="display-time display-time-dim" ref={remainingRef}>−0:00.0</span>
        <span className="display-pill" data-on={Math.abs(pitch) > 0.005 ? "" : undefined}>
          {pitch >= 0 ? "+" : "−"}
          {Math.abs(pitch).toFixed(2)}% <em>±{Math.round(state.tempoRange * 100)}</em>
        </span>
        <span className="display-pill" data-on={state.keylock ? "" : undefined}>Key</span>
        <span className="display-pill" data-on={state.sync ? "" : undefined}>Sync</span>
        <span className="display-pill" data-on={state.slip ? "" : undefined}>Slip</span>
        <span className="display-pill" data-on={state.loop.active ? "" : undefined}>
          Loop {state.loop.active && state.loop.beats ? formatBeats(state.loop.beats) : ""}
        </span>
        <span className="display-fx">
          {fxActive.length ? fxActive.join(" · ") : "FX off"} <em>{beatsLabel(state.fxBeats)}</em>
        </span>
      </footer>
    </section>
  )
}

function formatBeats(beats: number) {
  return beats >= 1 ? String(beats) : `1/${Math.round(1 / beats)}`
}

function CenterPanel() {
  const panel = useDj((store) => store.panel)
  return (
    <section className="display display-center" data-drop-library aria-label="Library">
      {panel === "library" ? <Library /> : <AudioSetup />}
    </section>
  )
}

function Library() {
  const { library, selected } = useDj(useShallow((store) => ({ library: store.library, selected: store.selected })))
  const listRef = useRef<HTMLOListElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" })
  }, [selected])

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    void addToLibrary(Array.from(event.target.files ?? []))
    event.target.value = ""
  }

  return (
    <>
      <header className="library-head">
        <span className="print">Library</span>
        <span className="print print-dim">{library.length} tracks</span>
        <span className="library-actions">
          <Button className="screen-button" aria-label="Add tracks" onClick={() => inputRef.current?.click()}>
            <HugeiconsIcon icon={Add01Icon} strokeWidth={2.2} aria-hidden />
          </Button>
          <Button className="screen-button" aria-label="Audio setup" onClick={togglePanel}>
            <HugeiconsIcon icon={Settings02Icon} strokeWidth={2} aria-hidden />
          </Button>
        </span>
        <input ref={inputRef} type="file" accept="audio/*,.mp3" multiple hidden onChange={onFiles} />
      </header>
      {library.length ? (
        <ol className="library-list" ref={listRef}>
          {library.map((track, index) => (
            <li
              key={track.id}
              data-index={index}
              data-selected={index === selected ? "" : undefined}
              draggable
              onDragStart={(event) => event.dataTransfer.setData("application/x-dj-track", track.id)}
              onClick={() => browse(index)}
            >
              <span className="library-title">{track.title}</span>
              <span className="library-meta">{track.bpm ? track.bpm.toFixed(0) : ""}</span>
              <span className="library-meta">{track.duration ? formatTime(track.duration).replace(/\.\d$/, "") : ""}</span>
              <span className="library-artist">{track.artist}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="library-empty">
          <span className="print">Drop MP3s here</span>
          <span className="print print-dim">Turn Browse, then press Load ◀ or ▶</span>
        </div>
      )}
    </>
  )
}

function AudioSetup() {
  const { devices, device, error } = useDj(
    useShallow((store) => ({ devices: store.outputDevices, device: store.headphoneDevice, error: store.outputError })),
  )

  useEffect(() => {
    void refreshOutputDevices()
  }, [])

  return (
    <div className="setup">
      <header className="library-head">
        <span className="print">
          <HugeiconsIcon icon={HeadphonesIcon} strokeWidth={2} aria-hidden /> Headphones
        </span>
        <span className="library-actions">
          <Button className="screen-button screen-button-text" onClick={togglePanel}>
            Done
          </Button>
        </span>
      </header>
      <Select
        value={device ?? "off"}
        onValueChange={(value) => void setHeadphoneDevice(value === "off" || value === null ? null : String(value))}
      >
        <SelectLabel className="print print-dim">Cue output</SelectLabel>
        <SelectTrigger className="setup-trigger">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="setup-content">
          <SelectItem value="off" className="setup-item">
            Off (master only)
          </SelectItem>
          {devices.map((output) => (
            <SelectItem key={output.id} value={output.id} className="setup-item">
              {output.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button className="screen-button screen-button-text" onClick={() => void refreshOutputDevices(true)}>
        Show device names
      </Button>
      <p className="setup-note">
        {error ??
          "Pick a second output, like a USB headset, to hear CUE and the Headphones knobs. Device names need microphone permission; no audio is recorded."}
      </p>
    </div>
  )
}

export { Screen }
