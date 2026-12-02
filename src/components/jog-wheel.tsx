import { useEffect, useRef, useState } from "react"
import { createParts } from "@ui-sdk/react/primitive"
import { positionToJogAngle } from "../audio/dj-math"
import { jogTouch, jogTurn, position, useDj, type DeckIndex } from "../state/dj-store"
import { jogWheel } from "../primitives/jog-wheel"

const { Root: JogRoot } = createParts(jogWheel, { root: "div" })

const ARIA_INTERVAL = 120

function JogWheel({ deck, shift }: { deck: DeckIndex; shift: boolean }) {
  const loaded = useDj((store) => store.decks[deck].track !== null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState(0)

  // The platter turns every frame, so its angle goes straight to a CSS variable; the value
  // agents and screen readers see updates a few times a second instead of re-rendering 60 times.
  useEffect(() => {
    const frame = frameRef.current
    if (!frame) return
    if (!loaded) {
      frame.style.setProperty("--jog-angle", `${value}deg`)
      return
    }
    let raf = 0
    let lastAngle = Number.NaN
    let lastAria = 0
    const tick = (time: number) => {
      raf = requestAnimationFrame(tick)
      const angle = positionToJogAngle(position(deck))
      if (Math.abs(angle - lastAngle) < 0.05) return
      lastAngle = angle
      frame.style.setProperty("--jog-angle", `${angle.toFixed(2)}deg`)
      if (time - lastAria > ARIA_INTERVAL) {
        lastAria = time
        setValue(Math.round(angle))
      }
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [deck, loaded, value])

  return (
    <div className="jog-field">
      <div className="jog-frame" ref={frameRef}>
        <span className="jog-label print print-dim" data-pos="search" aria-hidden>
          − Search +
        </span>
        <JogRoot
          className="jog"
          aria-label={`Deck ${deck + 1} jog wheel`}
          value={value}
          onValueChange={(next) => {
            if (!loaded) setValue(next)
          }}
          onTurn={(degrees) => jogTurn(deck, degrees, shift)}
          onTouchChange={(touched) => jogTouch(deck, touched)}
        >
          <span className="jog-ring" aria-hidden />
          <span className="jog-platter" aria-hidden>
            <span className="jog-marker" />
          </span>
          <span className="jog-hub" aria-hidden />
          <span className="jog-cap" aria-hidden>
            {deck === 0 ? "A" : "B"}
          </span>
        </JogRoot>
        <span className="jog-label print print-dim" data-pos="rev" aria-hidden>
          − Rev
        </span>
        <span className="jog-label print print-dim" data-pos="fwd" aria-hidden>
          Fwd +
        </span>
      </div>
    </div>
  )
}

export { JogWheel }
