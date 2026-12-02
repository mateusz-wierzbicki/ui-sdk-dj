import { HugeiconsIcon } from "@hugeicons/react"
import { PauseIcon, PlayIcon, PreviousIcon } from "@hugeicons/core-free-icons"
import { Toggle, ToggleGroup } from "@ui-sdk/react/toggle"
import { ECHO_BEATS } from "../audio/fx"
import {
  AUTO_LOOP_BEATS,
  ROLL_BEATS,
  cueDown,
  cueUp,
  cycleTempoRange,
  padDown,
  padUp,
  pressSync,
  setFxBeats,
  setFxLevel,
  setKeylock,
  setPadMode,
  setPitch,
  setVinyl,
  toggleFx,
  togglePlay,
  toggleSlip,
  useDj,
  type DeckIndex,
  type DeckState,
  type PadMode,
} from "../state/dj-store"
import { Fader } from "./fader"
import { HoldButton } from "./hold-button"
import { JogWheel } from "./jog-wheel"
import { Knob } from "./knob"
import { MomentaryButton } from "./momentary-button"
import { ShiftLabel } from "./shift"
import { useShift, useShifted, type Deck as DeckNumber } from "./shift-state"

const modes: { value: PadMode; label: string; sub: string; shift: string }[] = [
  { value: "hot-cue", label: "Hot cue", sub: "In", shift: "Hotcue 5-8" },
  { value: "auto-loop", label: "Auto loop", sub: "Out", shift: "Roll" },
  { value: "manual-loop", label: "Manual loop", sub: "Exit", shift: "Hotloop" },
  { value: "sampler", label: "Sampler", sub: "1/2X", shift: "Bank" },
]

const pads = [0, 1, 2, 3] as const
const BEAT_STEP = 100 / (ECHO_BEATS.length - 1)

function beatsText(beats: number) {
  return beats >= 1 ? String(beats) : `1/${Math.round(1 / beats)}`
}

function modeLabel(item: (typeof modes)[number], state: DeckState) {
  if (item.value === "auto-loop" && state.rollMode) return "Roll"
  if (item.value === "hot-cue" && state.hotCueBank === 1) return "Hot cue 5-8"
  if (item.value === "sampler" && state.samplerBank === 1) return "Sampler B"
  return item.label
}

function padInfo(state: DeckState, pad: number, samplerNames: string[][], shift: boolean) {
  switch (state.padMode) {
    case "hot-cue": {
      const index = state.hotCueBank * 4 + pad
      return { label: String(index + 1), lit: state.hotCues[index] !== null }
    }
    case "auto-loop": {
      const beats = (state.rollMode ? ROLL_BEATS : AUTO_LOOP_BEATS)[pad]
      return { label: beatsText(beats), lit: state.loop.active && state.loop.beats === beats }
    }
    case "manual-loop": {
      const defined = state.loop.end > state.loop.start
      if (pad === 0) return { label: "In", lit: state.loopIn !== null }
      if (pad === 1) return { label: "Out", lit: state.loop.active }
      if (pad === 2) return { label: state.loop.active ? "Exit" : "Reloop", lit: defined }
      return { label: shift ? "2×" : "½×", lit: state.loop.active }
    }
    case "sampler":
      return { label: samplerNames[state.samplerBank]?.[pad] ?? "", lit: state.samplesPlaying[pad] }
  }
}

function Deck({ deck, side }: { deck: DeckNumber; side: "left" | "right" }) {
  const index = (deck - 1) as DeckIndex
  const state = useDj((store) => store.decks[index])
  const samplerNames = useDj((store) => store.samplerNames)
  const { setHeld, held } = useShift()
  const shift = useShifted(deck)

  return (
    <section className="deck" data-deck={deck} data-side={side} data-drop-deck={index} aria-label={`Deck ${deck}`}>
      <div className="deck-rail">
        <div className="tempo">
          <span className="print">Tempo</span>
          <div className="tempo-scale">
            {side === "left" ? <TempoMarks /> : null}
            <Fader
              aria-label={`Deck ${deck} tempo`}
              length={270}
              ticks={16}
              fill={false}
              min={-100}
              max={100}
              step={0.5}
              defaultValue={0}
              onValueChange={(value) => setPitch(index, value / 100)}
            />
            {side === "right" ? <TempoMarks /> : null}
          </div>
        </div>
        <div className="rail-button">
          <span className="print">Key lock</span>
          <Toggle
            className="led-button"
            aria-label={`Deck ${deck} key lock`}
            pressed={state.keylock}
            onPressedChange={(pressed, details) => {
              if (shift) {
                details.cancel()
                cycleTempoRange(index)
              } else setKeylock(index, pressed)
            }}
          />
          <ShiftLabel deck={deck}>Tempo range</ShiftLabel>
        </div>
        <div className="rail-button">
          <span className="print">Vinyl</span>
          <Toggle
            className="led-button"
            aria-label={`Deck ${deck} vinyl mode`}
            pressed={state.vinyl}
            onPressedChange={(pressed, details) => {
              if (shift) {
                details.cancel()
                toggleSlip(index)
              } else setVinyl(index, pressed)
            }}
          />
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
            label={
              <>
                {shift ? `Beats ${beatsText(ECHO_BEATS[state.fxBeats])}` : "Level"} <ShiftLabel deck={deck}>Beats</ShiftLabel>
              </>
            }
            aria-label={`Deck ${deck} effect level`}
            scale="arc"
            value={shift ? state.fxBeats * BEAT_STEP : state.fxLevel}
            onValueChange={(value) => (shift ? setFxBeats(index, Math.round(value / BEAT_STEP)) : setFxLevel(index, value))}
          />
        </fieldset>

        <JogWheel deck={index} shift={shift} />

        <div className="deck-perform">
          <div className="pads">
            <ToggleGroup
              className="pad-modes"
              aria-label={`Deck ${deck} pad mode`}
              value={[state.padMode]}
              deselectable={false}
              onValueChange={(value) => value[0] && setPadMode(index, value[0] as PadMode, false)}
            >
              {modes.map((item) => (
                <Toggle
                  key={item.value}
                  value={item.value}
                  className="mode-button"
                  data-mode={item.value}
                  onClick={() => shift && setPadMode(index, item.value, true)}
                >
                  {modeLabel(item, state)}
                </Toggle>
              ))}
            </ToggleGroup>
            {modes.map((item) => (
              <div className="pad-sub" key={item.value} aria-hidden>
                <span className="print print-dim">{item.sub}</span>
                <ShiftLabel deck={deck}>{item.shift}</ShiftLabel>
              </div>
            ))}
            {pads.map((pad) => {
              const info = padInfo(state, pad, samplerNames, shift)
              return (
                <MomentaryButton
                  key={pad}
                  className="pad"
                  data-mode={state.padMode}
                  data-lit={info.lit ? "" : undefined}
                  data-sample-slot={state.padMode === "sampler" ? `${state.samplerBank}:${pad}` : undefined}
                  aria-label={`Deck ${deck} pad ${pad + 1}`}
                  onDown={() => padDown(index, pad, shift)}
                  onUp={() => padUp(index)}
                >
                  <span className="pad-label" aria-hidden>
                    {info.label}
                  </span>
                </MomentaryButton>
              )
            })}
          </div>

          <div className="transport">
            <Toggle
              className="transport-button"
              data-kind="play"
              aria-label={`Deck ${deck} play or pause`}
              pressed={state.playing && !state.previewing}
              onPressedChange={() => togglePlay(index)}
            >
              <span className="transport-tag" aria-hidden>
                <HugeiconsIcon icon={PlayIcon} strokeWidth={2.4} />/<HugeiconsIcon icon={PauseIcon} strokeWidth={2.4} />
              </span>
            </Toggle>
            <MomentaryButton
              className="transport-button"
              data-kind="cue"
              data-held={state.previewing ? "" : undefined}
              aria-label={`Deck ${deck} cue`}
              onDown={() => cueDown(index, shift)}
              onUp={() => cueUp(index)}
            >
              <span className="transport-tag" aria-hidden>
                Cue
              </span>
              <span className="transport-shift">
                <ShiftLabel deck={deck}>
                  <HugeiconsIcon icon={PreviousIcon} size={9} strokeWidth={2.6} />
                </ShiftLabel>
              </span>
            </MomentaryButton>
            <Toggle
              className="transport-button"
              data-kind="sync"
              aria-label={`Deck ${deck} sync`}
              pressed={state.sync}
              onPressedChange={() => pressSync(index, shift)}
            >
              <span className="transport-tag" aria-hidden>
                Sync
              </span>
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
              <span className="transport-tag" aria-hidden>
                Shift
              </span>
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
