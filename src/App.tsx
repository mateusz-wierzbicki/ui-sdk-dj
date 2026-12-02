import { useEffect, useRef, type CSSProperties, type DragEvent } from "react"
import { Deck } from "./components/deck"
import { Mixer } from "./components/mixer"
import { Screen } from "./components/screen"
import { ShiftProvider } from "./components/shift"
import { useKeyboardShortcuts } from "./components/shortcuts"
import { ShortcutsDialog } from "./components/shortcuts-dialog"
import { useStage } from "./hooks/use-stage"
import { addToLibrary, loadFiles, loadStarterTracks, loadTrack, setSamplerFile, wakeAudio, type DeckIndex } from "./state/dj-store"

const DROP_TARGETS = "[data-sample-slot], [data-drop-deck], [data-drop-library]"
const TRACK_TYPE = "application/x-dj-track"

function dropTarget(event: DragEvent) {
  return (event.target as HTMLElement).closest<HTMLElement>(DROP_TARGETS)
}

function App() {
  const stage = useStage()
  const highlighted = useRef<HTMLElement | null>(null)
  useKeyboardShortcuts()

  useEffect(() => {
    void loadStarterTracks()
  }, [])

  useEffect(() => {
    const wake = () => wakeAudio()
    const block = (event: globalThis.DragEvent) => event.preventDefault()
    window.addEventListener("pointerdown", wake, { capture: true })
    window.addEventListener("keydown", wake, { capture: true })
    window.addEventListener("dragover", block)
    window.addEventListener("drop", block)
    return () => {
      window.removeEventListener("pointerdown", wake, { capture: true })
      window.removeEventListener("keydown", wake, { capture: true })
      window.removeEventListener("dragover", block)
      window.removeEventListener("drop", block)
    }
  }, [])

  const highlight = (element: HTMLElement | null) => {
    if (highlighted.current === element) return
    highlighted.current?.removeAttribute("data-drag-over")
    element?.setAttribute("data-drag-over", "")
    highlighted.current = element
  }

  const onDragOver = (event: DragEvent) => {
    event.preventDefault()
    event.dataTransfer.dropEffect = "copy"
    highlight(dropTarget(event) ?? document.querySelector<HTMLElement>("[data-drop-library]"))
  }

  const onDrop = (event: DragEvent) => {
    event.preventDefault()
    highlight(null)
    wakeAudio()
    const target = dropTarget(event)
    const files = Array.from(event.dataTransfer.files)
    const trackId = event.dataTransfer.getData(TRACK_TYPE)
    const slot = target?.dataset.sampleSlot
    if (slot && files[0]) {
      const [bank, pad] = slot.split(":").map(Number)
      setSamplerFile(bank, pad, files[0])
      return
    }
    const deck = target?.dataset.dropDeck
    if (deck !== undefined) {
      const index = Number(deck) as DeckIndex
      if (trackId) void loadTrack(index, trackId)
      else if (files.length) void loadFiles(index, files)
      return
    }
    if (files.length) void addToLibrary(files)
  }

  return (
    <ShiftProvider>
      <main
        className="stage"
        style={{ "--stage-scale": stage.scale, "--stage-width": `${stage.width}px`, "--stage-height": `${stage.height}px` } as CSSProperties}
      >
        <div className="stage-scaler">
          <div
            className="console"
            onDragOver={onDragOver}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) highlight(null)
            }}
            onDrop={onDrop}
          >
            <span className="grille" aria-hidden />
            <Screen />
            <Deck deck={1} side="left" />
            <Mixer />
            <Deck deck={2} side="right" />
          </div>
        </div>
      </main>
      <ShortcutsDialog />
    </ShiftProvider>
  )
}

export { App }
