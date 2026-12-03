import { useEffect, useRef, useState, type ChangeEvent } from "react"
import { useShallow } from "zustand/react/shallow"
import { HugeiconsIcon } from "@hugeicons/react"
import { Add01Icon, KeyboardIcon, MusicNote03Icon } from "@hugeicons/core-free-icons"
import { Button } from "@ui-sdk/react/button"
import { Select, SelectContent, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@ui-sdk/react/select"
import { NumberInput, NumberInputControl, NumberInputDecrement, NumberInputGroup, NumberInputIncrement } from "@ui-sdk/react/number-input"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs"
import { Toggle } from "@ui-sdk/react/toggle"
import { Toolbar, ToolbarButton, ToolbarGroup, ToolbarSeparator } from "@ui-sdk/react/toolbar"
import { formatTime } from "../audio/dj-math"
import {
  addToLibrary,
  beatsLabel,
  browse,
  effectiveBpm,
  loadTrack,
  nudgeGrid,
  position,
  resetGrid,
  scaleGridBpm,
  setDownbeatHere,
  setGridBpm,
  tapTempo,
  refreshOutputDevices,
  seekTo,
  setHeadphoneDevice,
  setPanel,
  setShortcutsOpen,
  useDj,
  type DeckIndex,
  type Panel,
} from "../state/dj-store"
import { FxPanel } from "./fx-panel"
import { GLOBAL_KEYS } from "./shortcuts"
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
  const meterRef = useRef<HTMLSpanElement>(null)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    let frame = 0
    let drawn = { position: Number.NaN, state: null as unknown, width: 0, height: 0 }
    const draw = () => {
      frame = requestAnimationFrame(draw)
      const current = stateRef.current
      const track = current.track
      const now = track ? position(deck) : 0
      const zoom = zoomRef.current
      const overview = overviewRef.current
      if (!zoom || !overview) return
      const width = zoom.offsetWidth
      const height = zoom.offsetHeight
      if (Math.abs(now - drawn.position) < 0.0005 && drawn.state === current && drawn.width === width && drawn.height === height) return
      drawn = { position: now, state: current, width, height }
      const marks = {
        cuePoint: current.cuePoint,
        hotCues: current.hotCues,
        loop: current.loop,
        grid: track?.grid ?? null,
        accent: ACCENT[deck],
      }
      drawZoom(zoom, track?.waveform ?? null, now, marks)
      drawOverview(overview, track?.waveform ?? null, now, track?.duration ?? 0, marks)
      if (meterRef.current) {
        const grid = track?.grid
        const beat = grid ? Math.floor((now - grid.offset) / (60 / grid.bpm) + 1e-6) : -1
        meterRef.current.dataset.beat = grid && now >= grid.offset - 0.01 ? String(((beat % 4) + 4) % 4) : ""
      }
      if (elapsedRef.current) elapsedRef.current.textContent = formatTime(now)
      if (remainingRef.current) remainingRef.current.textContent = `−${formatTime((track?.duration ?? 0) - now)}`
    }
    const redraw = () => {
      drawn = { ...drawn, width: 0 }
    }
    window.addEventListener("resize", redraw)
    draw()
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", redraw)
    }
  }, [deck])

  const track = state.track
  const bpm = effectiveBpm(deck)
  const pitch = (state.rate - 1) * 100
  const fxActive = state.fxTypes.filter((_, index) => state.fxOn[index])
  const [editingGrid, setEditingGrid] = useState(false)
  const editing = editingGrid && Boolean(track)

  return (
    <section
      className="display"
      data-deck={deck + 1}
      data-drop-deck={deck}
      data-editing={editing ? "" : undefined}
      aria-label={`Deck ${deck + 1} display`}
    >
      <header className="display-head">
        <span className="display-art" aria-hidden>
          {track?.artwork ? <img src={track.artwork} alt="" /> : <HugeiconsIcon icon={MusicNote03Icon} strokeWidth={1.8} />}
        </span>
        <span className="display-title">
          <strong>{state.loading ? `Loading ${state.loading}…` : (track?.title ?? "No track loaded")}</strong>
          <span>{state.error ?? (track ? track.artist || "Unknown artist" : "Drop an MP3 here, or load one from the library")}</span>
        </span>
        <Toggle
          className="grid-toggle"
          aria-label={`Deck ${deck + 1} grid edit`}
          pressed={editing}
          disabled={!track}
          onPressedChange={setEditingGrid}
        >
          Grid
        </Toggle>
        <span className="beat-meter" ref={meterRef} aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </span>
        <span className="display-bpm">
          <strong>{bpm ? bpm.toFixed(1) : track?.analyzing ? "···" : "—"}</strong>
          <span>BPM</span>
        </span>
      </header>
      <canvas ref={zoomRef} className="display-zoom" aria-hidden />
      <canvas
        ref={overviewRef}
        className="display-overview"
        aria-hidden
        data-seekable={track ? "" : undefined}
        onPointerDown={(event) => {
          if (!track || event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          seekFromPointer(deck, event.currentTarget, event.clientX, track.duration)
        }}
        onPointerMove={(event) => {
          if (track && event.currentTarget.hasPointerCapture(event.pointerId)) {
            seekFromPointer(deck, event.currentTarget, event.clientX, track.duration)
          }
        }}
      />
      {editing ? (
        <GridTools deck={deck} />
      ) : (
      <footer className="display-status">
        <span className="display-time" ref={elapsedRef}>0:00.0</span>
        <span className="display-time display-time-dim" ref={remainingRef}>−0:00.0</span>
        <span className="display-pill" data-on={Math.abs(pitch) > 0.005 ? "" : undefined}>
          {pitch >= 0 ? "+" : "−"}
          {Math.abs(pitch).toFixed(2)}% <em>±{Math.round(state.tempoRange * 100)}</em>
        </span>
        <span className="display-pill" data-on={state.keylock ? "" : undefined}>Key</span>
        <span className="display-pill" data-on={state.sync ? "" : undefined}>Sync</span>
        <span className="display-pill" data-on={state.loop.active ? "" : undefined}>
          Loop {state.loop.active && state.loop.beats ? formatBeats(state.loop.beats) : ""}
        </span>
        <span className="display-fx">
          {fxActive.length ? fxActive.join(" · ") : "FX off"} <em>{beatsLabel(state.fxBeats)}</em>
        </span>
      </footer>
      )}
    </section>
  )
}

const NUDGE_SECONDS = 0.005
const FINE_NUDGE_SECONDS = 0.001

/** Fixes a beat grid by hand: move it, set beat one, set or tap the tempo, or go back to the analyzer's. */
function GridTools({ deck }: { deck: DeckIndex }) {
  const grid = useDj((store) => store.decks[deck].track?.grid ?? null)
  const auto = useDj((store) => store.decks[deck].track?.autoGrid ?? null)
  const name = `Deck ${deck + 1}`
  const edited = Boolean(grid && auto && (grid.bpm !== auto.bpm || Math.abs(grid.offset - auto.offset) > 1e-6))

  return (
    <Toolbar className="grid-tools" aria-label={`${name} grid`}>
      <ToolbarGroup className="grid-group" aria-label="Move the grid">
        <ToolbarButton
          className="grid-button"
          aria-label={`${name} grid earlier`}
          title="Move the grid earlier (Shift: 1 ms)"
          onClick={(event) => nudgeGrid(deck, -(event.shiftKey ? FINE_NUDGE_SECONDS : NUDGE_SECONDS))}
        >
          ‹
        </ToolbarButton>
        <ToolbarButton
          className="grid-button"
          aria-label={`${name} grid later`}
          title="Move the grid later (Shift: 1 ms)"
          onClick={(event) => nudgeGrid(deck, event.shiftKey ? FINE_NUDGE_SECONDS : NUDGE_SECONDS)}
        >
          ›
        </ToolbarButton>
      </ToolbarGroup>
      <ToolbarButton
        className="grid-button grid-text"
        aria-label={`${name} set downbeat here`}
        title="Put beat one of the bar at the playhead"
        onClick={() => setDownbeatHere(deck)}
      >
        Set 1
      </ToolbarButton>
      <ToolbarSeparator className="grid-separator" />
      <NumberInput
        className="grid-bpm"
        value={grid?.bpm ?? null}
        min={40}
        max={250}
        step={0.01}
        largeStep={0.1}
        format={{ minimumFractionDigits: 2, maximumFractionDigits: 3 }}
        onValueChange={(value) => {
          if (value !== null && value !== grid?.bpm) setGridBpm(deck, value)
        }}
      >
        <NumberInputGroup className="grid-bpm-group">
          <NumberInputDecrement className="grid-button" aria-label={`${name} BPM down`}>
            −
          </NumberInputDecrement>
          <NumberInputControl className="grid-bpm-input" aria-label={`${name} BPM`} />
          <NumberInputIncrement className="grid-button" aria-label={`${name} BPM up`}>
            +
          </NumberInputIncrement>
        </NumberInputGroup>
      </NumberInput>
      <ToolbarButton className="grid-button grid-text" aria-label={`${name} half BPM`} onClick={() => scaleGridBpm(deck, 0.5)}>
        ½×
      </ToolbarButton>
      <ToolbarButton className="grid-button grid-text" aria-label={`${name} double BPM`} onClick={() => scaleGridBpm(deck, 2)}>
        2×
      </ToolbarButton>
      <ToolbarSeparator className="grid-separator" />
      <ToolbarButton
        className="grid-button grid-text"
        aria-label={`${name} tap tempo`}
        title="Tap on the beat; while playing, the first tap is beat one"
        onPointerDown={() => tapTempo(deck)}
        onKeyDown={(event) => {
          if ((event.key === " " || event.key === "Enter") && !event.repeat) tapTempo(deck)
        }}
      >
        Tap
      </ToolbarButton>
      <ToolbarButton className="grid-button grid-text" aria-label={`${name} reset grid`} disabled={!edited} onClick={() => resetGrid(deck)}>
        Reset
      </ToolbarButton>
    </Toolbar>
  )
}

function seekFromPointer(deck: DeckIndex, canvas: HTMLCanvasElement, clientX: number, duration: number) {
  const box = canvas.getBoundingClientRect()
  const fraction = Math.min(1, Math.max(0, (clientX - box.left) / box.width))
  seekTo(deck, fraction * duration)
}

function formatBeats(beats: number) {
  return beats >= 1 ? String(beats) : `1/${Math.round(1 / beats)}`
}

function CenterPanel() {
  const panel = useDj((store) => store.panel)
  const count = useDj((store) => store.library.length)
  const inputRef = useRef<HTMLInputElement>(null)

  const onFiles = (event: ChangeEvent<HTMLInputElement>) => {
    void addToLibrary(Array.from(event.target.files ?? []))
    event.target.value = ""
  }

  return (
    <section className="display display-center" data-drop-library aria-label="Browser">
      <Tabs className="center-tabs" value={panel} onValueChange={(value) => value && setPanel(value as Panel)}>
        <header className="library-head">
          <TabsList className="screen-tabs" aria-label="Screen">
            <TabsTab value="library" className="screen-tab">
              Library <em>{count}</em>
            </TabsTab>
            <TabsTab value="fx" className="screen-tab">
              FX <kbd aria-hidden>{GLOBAL_KEYS.fx}</kbd>
            </TabsTab>
            <TabsTab value="setup" className="screen-tab">
              Audio
            </TabsTab>
          </TabsList>
          <span className="library-actions">
            <Button className="screen-button" aria-label="Add tracks" onClick={() => inputRef.current?.click()}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2.2} aria-hidden />
            </Button>
            <Button className="screen-button" aria-label="Keyboard shortcuts" aria-keyshortcuts="Shift+Slash" onClick={() => setShortcutsOpen(true)}>
              <HugeiconsIcon icon={KeyboardIcon} strokeWidth={2} aria-hidden />
            </Button>
          </span>
          <input ref={inputRef} type="file" accept="audio/*,.mp3" multiple hidden onChange={onFiles} />
        </header>
        <TabsPanel value="library" className="center-panel">
          <Library onAdd={() => inputRef.current?.click()} />
        </TabsPanel>
        <TabsPanel value="fx" className="center-panel">
          <FxPanel />
        </TabsPanel>
        <TabsPanel value="setup" className="center-panel">
          <AudioSetup />
        </TabsPanel>
      </Tabs>
    </section>
  )
}

function Library({ onAdd }: { onAdd: () => void }) {
  const { library, selected } = useDj(useShallow((store) => ({ library: store.library, selected: store.selected })))
  const listRef = useRef<HTMLOListElement>(null)

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${selected}"]`)?.scrollIntoView({ block: "nearest" })
  }, [selected])

  if (!library.length) {
    return (
      <div className="library-empty">
        <span className="print">Drop MP3s here</span>
        <Button className="screen-button screen-button-text" onClick={onAdd}>
          Choose files
        </Button>
        <span className="print print-dim">Press ? for keyboard shortcuts</span>
      </div>
    )
  }

  return (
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
          <span className="library-load">
            <Button className="load-chip" data-deck="1" aria-label={`Load ${track.title} to deck A`} title={`Load to deck A  ${GLOBAL_KEYS.loadA}`} onClick={() => void loadTrack(0, track.id)}>
              A
            </Button>
          </span>
          <span className="library-text">
            <span className="library-title">{track.title}</span>
            <span className="library-artist">{track.artist || "Unknown artist"}</span>
          </span>
          <span className="library-meta">{track.bpm ? track.bpm.toFixed(0) : "–"}</span>
          <span className="library-meta">{track.duration ? formatTime(track.duration).replace(/\.\d$/, "") : ""}</span>
          <span className="library-load">
            <Button className="load-chip" data-deck="2" aria-label={`Load ${track.title} to deck B`} title={`Load to deck B  ${GLOBAL_KEYS.loadB}`} onClick={() => void loadTrack(1, track.id)}>
              B
            </Button>
          </span>
        </li>
      ))}
    </ol>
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
      <Select
        value={device ?? "off"}
        onValueChange={(value) => void setHeadphoneDevice(value === "off" || value === null ? null : String(value))}
      >
        <SelectLabel className="print print-dim">Headphone cue output</SelectLabel>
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
