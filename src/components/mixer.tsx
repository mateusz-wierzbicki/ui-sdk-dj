import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowLeft01Icon, ArrowRight01Icon, HeadphonesIcon } from "@hugeicons/core-free-icons"
import { Button } from "@ui-sdk/react/button"
import { Toggle } from "@ui-sdk/react/toggle"
import {
  browse,
  loadSelected,
  setCrossfader,
  setEq,
  setFader,
  setFilter,
  setFilterFade,
  setHeadphoneCue,
  setHeadphoneLevel,
  setHeadphoneMix,
  setMaster,
  cyclePanel,
  setPanel,
  toggleFxPanel,
  useDj,
  type DeckIndex,
} from "../state/dj-store"
import { Fader } from "./fader"
import { Knob } from "./knob"
import { ShiftLabel } from "./shift"
import { useShifted, type Deck } from "./shift-state"
import { GLOBAL_KEYS, crossfader } from "./shortcuts"

function Mixer() {
  const selected = useDj((store) => store.selected)
  const libraryCount = useDj((store) => store.library.length)
  const filterFade = useDj((store) => store.filterFade)
  const fxOpen = useDj((store) => store.panel === "fx")
  const anyShift = useShifted()

  return (
    <section className="mixer" aria-label="Mixer">
      <div className="rule-v" />
      <div className="mixer-body">
        <div className="browse">
          <span className="browse-title print">Browse</span>
          <div className="load-row">
            <div className="load">
              <span className="print print-dim">Load</span>
              <span className="load-button">
                <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2.4} aria-hidden />
                <Button className="led-button" data-deck="1" aria-label="Load to deck 1" aria-keyshortcuts={GLOBAL_KEYS.loadA} onClick={() => loadSelected(0)}>
                  <kbd className="keycap" aria-hidden>
                    {GLOBAL_KEYS.loadA}
                  </kbd>
                </Button>
              </span>
            </div>
            <div className="load">
              <span className="print print-dim">FX</span>
              <Toggle
                className="led-button fx-toggle"
                aria-label="Show effects"
                aria-keyshortcuts={GLOBAL_KEYS.fx}
                pressed={fxOpen}
                onPressedChange={toggleFxPanel}
              >
                <kbd className="keycap" aria-hidden>
                  {GLOBAL_KEYS.fx}
                </kbd>
              </Toggle>
            </div>
            <div className="load">
              <span className="print print-dim">Load</span>
              <span className="load-button">
                <Button className="led-button" data-deck="2" aria-label="Load to deck 2" aria-keyshortcuts={GLOBAL_KEYS.loadB} onClick={() => loadSelected(1)}>
                  <kbd className="keycap" aria-hidden>
                    {GLOBAL_KEYS.loadB}
                  </kbd>
                </Button>
                <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2.4} aria-hidden />
              </span>
            </div>
          </div>
        </div>

        <div className="mixer-grid">
          <Channel deck={1} />
          <div className="mixer-center">
            <Knob
              aria-label="Browse library"
              size="lg"
              scale="none"
              min={0}
              max={Math.max(1, libraryCount - 1)}
              value={selected}
              onValueChange={browse}
            />
            <div className="rail-button">
              <span className="print">Back</span>
              <Button className="led-button" aria-label="Back" onClick={() => (anyShift ? cyclePanel() : setPanel("library"))} />
              <ShiftLabel>Panel</ShiftLabel>
            </div>
            <div className="master-well">
              <Knob label="Master level" aria-label="Master level" size="sm" defaultValue={72} ends={["−∞", "0"]} onValueChange={setMaster} />
              <Knob
                label="Headphones mix"
                aria-label="Headphones mix"
                size="sm"
                bipolar
                center={50}
                defaultValue={50}
                ends={["Cue", "Master"]}
                onValueChange={setHeadphoneMix}
              />
              <Knob
                label="Headphones level"
                aria-label="Headphones level"
                size="sm"
                defaultValue={60}
                ends={["Min", "Max"]}
                onValueChange={setHeadphoneLevel}
              />
            </div>
          </div>
          <Channel deck={2} />
        </div>

        <div className="faders-row">
          <ChannelFader deck={1} />
          <div className="brand">
            <span className="brand-name">UI SDK DJ</span>
            <span className="brand-bar" aria-hidden />
          </div>
          <ChannelFader deck={2} />
        </div>

        <div className="crossfader">
          <div className="rail-button">
            <span className="print">Filter fade</span>
            <Toggle
              className="led-button"
              data-shape="round"
              aria-label="Filter fade"
              pressed={filterFade}
              onPressedChange={setFilterFade}
            />
          </div>
          <Fader
            aria-label="Crossfader"
            orientation="horizontal"
            length={230}
            ticks={8}
            fill={false}
            defaultValue={50}
            controller={crossfader}
            onValueChange={setCrossfader}
          />
        </div>
      </div>
      <div className="rule-v" />
    </section>
  )
}

function Channel({ deck }: { deck: Deck }) {
  const index = (deck - 1) as DeckIndex
  const cue = useDj((store) => store.decks[index].headphoneCue)
  return (
    <div className="channel" data-deck={deck}>
      <Knob label="Hi" aria-label={`Channel ${deck} high`} size="sm" bipolar center={50} defaultValue={50} ends={["Min", "Max"]} onValueChange={(value) => setEq(index, "high", value)} />
      <Knob label="Mid" aria-label={`Channel ${deck} mid`} size="sm" bipolar center={50} defaultValue={50} ends={["Min", "Max"]} onValueChange={(value) => setEq(index, "mid", value)} />
      <Knob label="Low" aria-label={`Channel ${deck} low`} size="sm" bipolar center={50} defaultValue={50} ends={["Min", "Max"]} onValueChange={(value) => setEq(index, "low", value)} />
      <Knob
        label="Filter"
        aria-label={`Channel ${deck} filter`}
        scale="spectrum"
        bipolar
        center={50}
        defaultValue={50}
        ends={["LPF", "HPF"]}
        onValueChange={(value) => setFilter(index, value)}
      />
      <div className="headphones-cue">
        <span className="print">
          <HugeiconsIcon icon={HeadphonesIcon} aria-hidden /> Cue
        </span>
        <Toggle
          className="led-button"
          aria-label={`Channel ${deck} headphone cue`}
          pressed={cue}
          onPressedChange={(pressed) => setHeadphoneCue(index, pressed)}
        />
      </div>
    </div>
  )
}

function ChannelFader({ deck }: { deck: Deck }) {
  const index = (deck - 1) as DeckIndex
  const shift = useShifted(deck)
  return (
    <div className="channel" data-deck={deck}>
      <span className="channel-number">{deck}</span>
      <Fader aria-label={`Channel ${deck} volume`} length={210} ticks={10} defaultValue={80} onValueChange={(value) => setFader(index, value, shift)} />
      <ShiftLabel deck={deck}>Ch fader start</ShiftLabel>
    </div>
  )
}

export { Mixer }
