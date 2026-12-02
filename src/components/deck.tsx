import { useState } from "react"
import { HugeiconsIcon } from "@hugeicons/react"
import { PauseIcon, PlayIcon, PreviousIcon } from "@hugeicons/core-free-icons"
import { Button } from "@ui-sdk/react/button"
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle"
import { Fader } from "./fader"
import { JogWheel } from "./jog-wheel"
import { Knob } from "./knob"
import { HoldButton } from "./hold-button"
import { ShiftLabel } from "./shift"
import { useShift, type Deck as DeckNumber } from "./shift-state"

const modes = [
  { value: "hot-cue", label: "Hot cue", sub: "In", shift: "Hotcue 5-8" },
  { value: "auto-loop", label: "Auto loop", sub: "Out", shift: "Roll" },
  { value: "manual-loop", label: "Manual loop", sub: "Exit", shift: "Hotloop" },
  { value: "sampler", label: "Sampler", sub: "1/2X", shift: "Bank" },
] as const

type Mode = (typeof modes)[number]["value"]

const pads = ["1", "2", "3", "4"] as const

function Deck({ deck, side }: { deck: DeckNumber; side: "left" | "right" }) {
  const [mode, setMode] = useState<Mode>("hot-cue")
  const { setHeld, held } = useShift()

  return (
    <section className="deck" data-deck={deck} data-side={side} aria-label={`Deck ${deck}`}>
      <div className="deck-rail">
        <div className="tempo">
          <span className="print">Tempo</span>
          <div className="tempo-scale">
            {side === "left" ? <TempoMarks /> : null}
            <Fader aria-label={`Deck ${deck} tempo`} length={270} ticks={16} fill={false} min={-8} max={8} step={0.1} defaultValue={0} />
            {side === "right" ? <TempoMarks /> : null}
          </div>
        </div>
        <div className="rail-button">
          <span className="print">Key lock</span>
          <Toggle className="led-button" aria-label={`Deck ${deck} key lock`} />
          <ShiftLabel deck={deck}>Tempo range</ShiftLabel>
        </div>
        <div className="rail-button">
          <span className="print">Vinyl</span>
          <Toggle className="led-button" aria-label={`Deck ${deck} vinyl mode`} defaultPressed />
          <ShiftLabel deck={deck}>Slip</ShiftLabel>
        </div>
        <div className="rail-spacer" />
        {side === "right" ? (
          <div className="model-plate">
            <span className="print print-dim">Performance</span>
            <span className="print print-dim">DJ controller</span>
            <strong>UI SDK DJ</strong>
          </div>
        ) : (
          <div className="model-plate" aria-hidden />
        )}
      </div>

      <div className="deck-main">
        <fieldset className="fx">
          <legend className="fx-title">FX{deck}</legend>
          {(["1", "2", "3"] as const).map((slot) => (
            <div className="fx-slot" key={slot}>
              <span className="print">{slot}</span>
              <Toggle className="led-button" aria-label={`Deck ${deck} effect ${slot}`} />
              <ShiftLabel deck={deck}>Select</ShiftLabel>
            </div>
          ))}
          <Knob
            className="fx-level"
            label={<>Level <ShiftLabel deck={deck}>Beats</ShiftLabel></>}
            aria-label={`Deck ${deck} effect level`}
            scale="arc"
            defaultValue={35}
          />
        </fieldset>

        <JogWheel deck={deck} />

        <div className="deck-perform">
        <div className="pads">
          <ToggleGroup
            className="pad-modes"
            aria-label={`Deck ${deck} pad mode`}
            value={[mode]}
            deselectable={false}
            onValueChange={(value) => value[0] && setMode(value[0] as Mode)}
          >
            {modes.map((item) => (
              <Toggle key={item.value} value={item.value} className="mode-button" data-mode={item.value}>
                {item.label}
              </Toggle>
            ))}
          </ToggleGroup>
          {modes.map((item) => (
            <div className="pad-sub" key={item.value} aria-hidden>
              <span className="print print-dim">{item.sub}</span>
              <ShiftLabel deck={deck}>{item.shift}</ShiftLabel>
            </div>
          ))}
          {pads.map((pad) => (
            <Button key={pad} className="pad" data-mode={mode} aria-label={`Deck ${deck} pad ${pad}`} />
          ))}
        </div>

        <div className="transport">
          <Toggle className="transport-button" data-kind="play" aria-label={`Deck ${deck} play or pause`}>
            <span className="transport-tag" aria-hidden>
              <HugeiconsIcon icon={PlayIcon} strokeWidth={2.4} />/<HugeiconsIcon icon={PauseIcon} strokeWidth={2.4} />
            </span>
          </Toggle>
          <Button className="transport-button" data-kind="cue" aria-label={`Deck ${deck} cue`}>
            <span className="transport-tag" aria-hidden>Cue</span>
            <span className="transport-shift">
              <ShiftLabel deck={deck}>
                <HugeiconsIcon icon={PreviousIcon} size={9} strokeWidth={2.6} />
              </ShiftLabel>
            </span>
          </Button>
          <Toggle className="transport-button" data-kind="sync" aria-label={`Deck ${deck} sync`}>
            <span className="transport-tag" aria-hidden>Sync</span>
            <span className="transport-shift">
              <ShiftLabel deck={deck}>Off</ShiftLabel>
            </span>
          </Toggle>
          <HoldButton
            className="transport-button"
            data-kind="shift"
            aria-label={`Deck ${deck} shift`}
            held={held[deck]}
            onHeldChange={(next) => setHeld(deck, next)}
          >
            <span className="transport-tag" aria-hidden>Shift</span>
          </HoldButton>
        </div>
        </div>
      </div>
    </section>
  )
}

function TempoMarks() {
  return (
    <span className="tempo-marks" aria-hidden>
      <span>+</span>
      <span>0</span>
      <span>−</span>
    </span>
  )
}

export { Deck }
