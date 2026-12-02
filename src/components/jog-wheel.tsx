import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import { createParts } from "@ui-sdk/react/primitive"
import { positionToJogAngle } from "../audio/dj-math"
import { jogTouch, jogTurn, position, useDj, type DeckIndex } from "../state/dj-store"
import { jogWheel } from "../primitives/jog-wheel"

const { Root: JogRoot } = createParts(jogWheel, { root: "div" })

function useTrackAngle(deck: DeckIndex, enabled: boolean) {
  const [angle, setAngle] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let frame = 0
    let last = -1
    const tick = () => {
      frame = requestAnimationFrame(tick)
      const next = Math.round(positionToJogAngle(position(deck)) * 4) / 4
      if (next !== last) {
        last = next
        setAngle(next)
      }
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [deck, enabled])
  return angle
}

function JogWheel({ deck, shift }: { deck: DeckIndex; shift: boolean }) {
  const loaded = useDj((store) => store.decks[deck].track !== null)
  const trackAngle = useTrackAngle(deck, loaded)
  const [idleAngle, setIdleAngle] = useState(0)
  const angle = loaded ? trackAngle : idleAngle
  const angleRef = useRef(angle)
  useLayoutEffect(() => {
    angleRef.current = angle
  }, [angle])

  return (
    <div className="jog-field">
      <div className="jog-frame">
      <span className="jog-label print print-dim" data-pos="search" aria-hidden>
        − Search +
      </span>
      <JogRoot
        className="jog"
        aria-label={`Deck ${deck + 1} jog wheel`}
        value={angle}
        onValueChange={(next) => {
          const delta = ((((next - angleRef.current + 180) % 360) + 360) % 360) - 180
          if (!loaded) setIdleAngle(next)
          jogTurn(deck, delta, shift)
        }}
        onTouchChange={(touched) => jogTouch(deck, touched)}
        style={({ angle: current }) => ({ "--jog-angle": `${current}deg` }) as CSSProperties}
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
