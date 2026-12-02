import { Toggle } from "@ui-sdk/react/toggle"
import { ECHO_BEATS } from "../audio/fx"
import { setFxBeats, setFxLevel, toggleFx, useDj, type DeckIndex } from "../state/dj-store"
import { Knob } from "./knob"
import { ShiftLabel } from "./shift"
import { useShifted, type Deck } from "./shift-state"

const BEAT_STEP = 100 / (ECHO_BEATS.length - 1)

function beatsText(beats: number) {
  return beats >= 1 ? String(beats) : `1/${Math.round(1 / beats)}`
}

function FxPanel() {
  return (
    <div className="fx-panel">
      <FxUnit deck={1} />
      <FxUnit deck={2} />
    </div>
  )
}

function FxUnit({ deck }: { deck: Deck }) {
  const index = (deck - 1) as DeckIndex
  const state = useDj((store) => store.decks[index])
  const shift = useShifted(deck)

  return (
    <section className="fx-unit" data-deck={deck} aria-label={`FX${deck}`}>
      <span className="fx-unit-title">FX{deck}</span>
      {[0, 1, 2].map((slot) => (
        <div className="fx-slot" key={slot}>
          <span className="print">{state.fxTypes[slot]}</span>
          <Toggle
            className="led-button"
            aria-label={`Deck ${deck} effect ${slot + 1}`}
            pressed={state.fxOn[slot]}
            onPressedChange={(_pressed, details) => {
              if (shift) details.cancel()
              toggleFx(index, slot, shift)
            }}
          />
          <ShiftLabel deck={deck}>Select</ShiftLabel>
        </div>
      ))}
      <Knob
        className="fx-level"
        size="sm"
        label={shift ? `Beats ${beatsText(ECHO_BEATS[state.fxBeats])}` : "Level"}
        aria-label={`Deck ${deck} effect level`}
        scale="arc"
        value={shift ? state.fxBeats * BEAT_STEP : state.fxLevel}
        onValueChange={(value) => (shift ? setFxBeats(index, Math.round(value / BEAT_STEP)) : setFxLevel(index, value))}
      />
    </section>
  )
}

export { FxPanel }
