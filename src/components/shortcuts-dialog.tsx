import { HugeiconsIcon } from "@hugeicons/react"
import { Cancel01Icon } from "@hugeicons/core-free-icons"
import { Dialog, DialogBackdrop, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@ui-sdk/react/dialog"
import { setShortcutsOpen, useDj } from "../state/dj-store"
import { DECK_KEYS, GLOBAL_KEYS } from "./shortcuts"

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="shortcut-keys">
      {keys.map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  )
}

function Row({ label, keys, note }: { label: string; keys: string[]; note?: string }) {
  return (
    <li>
      <span>
        {label}
        {note ? <em>{note}</em> : null}
      </span>
      <Keys keys={keys} />
    </li>
  )
}

function ShortcutsDialog() {
  const open = useDj((store) => store.shortcutsOpen)
  return (
    <Dialog open={open} onOpenChange={setShortcutsOpen}>
      <DialogBackdrop className="shortcuts-backdrop" />
      <DialogContent className="shortcuts">
        <header className="shortcuts-head">
          <DialogTitle className="shortcuts-title">Keyboard shortcuts</DialogTitle>
          <DialogClose className="screen-button" aria-label="Close">
            <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2.2} aria-hidden />
          </DialogClose>
        </header>
        <DialogDescription className="shortcuts-description">
          The key for each control is printed on it. The small colored labels are each control's second function: hold the Shift key while you press, or tap a deck's SHIFT button and then use the control.
        </DialogDescription>
        <div className="shortcuts-grid">
          {DECK_KEYS.map((keys, deck) => (
            <section key={deck} data-deck={deck + 1}>
              <h3>Deck {deck === 0 ? "A" : "B"}</h3>
              <ul>
                <Row label="Play / pause" keys={[keys.play]} />
                <Row label="Cue" note="hold to preview, Shift jumps to start" keys={[keys.cue]} />
                <Row label="Sync" note="Shift turns it off" keys={[keys.sync]} />
                <Row label="Pads 1–4" note="hot cues, loops or samples" keys={keys.pads} />
                <Row label="Pitch bend − / +" note="nudge to line up beats" keys={[keys.bendDown, keys.bendUp]} />
              </ul>
            </section>
          ))}
          <section>
            <h3>Mixer and library</h3>
            <ul>
              <Row label="Crossfader" note="Shift moves it further" keys={[GLOBAL_KEYS.crossfaderLeft, GLOBAL_KEYS.crossfaderRight]} />
              <Row label="Browse the library" keys={[GLOBAL_KEYS.browseUp, GLOBAL_KEYS.browseDown]} />
              <Row label="Load to deck A / B" keys={[GLOBAL_KEYS.loadA, GLOBAL_KEYS.loadB]} />
              <Row label="Show effects" keys={[GLOBAL_KEYS.fx]} />
              <Row label="This list" keys={[GLOBAL_KEYS.help]} />
            </ul>
          </section>
          <section>
            <h3>Mouse</h3>
            <ul>
              <Row label="Turn a knob" note="drag up or down, double-click resets" keys={["Drag"]} />
              <Row label="Scratch" note="hold the platter and move it" keys={["Drag"]} />
              <Row label="Load a track" note="drop a file, or drag a row onto a deck" keys={["Drop"]} />
            </ul>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export { ShortcutsDialog }
