import type { CSSProperties } from "react"
import { createParts } from "@ui-sdk/react/primitive"
import { jogWheel } from "../primitives/jog-wheel"

const { Root: JogRoot } = createParts(jogWheel, { root: "div" })

function JogWheel({ deck }: { deck: 1 | 2 }) {
  return (
    <div className="jog-field">
      <span className="jog-label print print-dim" data-pos="search" aria-hidden>
        − Search +
      </span>
      <JogRoot
        className="jog"
        aria-label={`Deck ${deck} jog wheel`}
        style={({ angle }) => ({ "--jog-angle": `${angle}deg` }) as CSSProperties}
      >
        <span className="jog-ring" aria-hidden />
        <span className="jog-platter" aria-hidden>
          <span className="jog-marker" />
        </span>
        <span className="jog-hub" aria-hidden />
        <span className="jog-cap" aria-hidden>
          {deck === 1 ? "A" : "B"}
        </span>
      </JogRoot>
      <span className="jog-label print print-dim" data-pos="rev" aria-hidden>
        − Rev
      </span>
      <span className="jog-label print print-dim" data-pos="fwd" aria-hidden>
        Fwd +
      </span>
    </div>
  )
}

export { JogWheel }
