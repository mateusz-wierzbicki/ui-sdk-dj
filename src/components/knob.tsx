import type { CSSProperties, ReactNode } from "react"
import { createParts } from "@ui-sdk/react/primitive"
import { knob, type KnobOptions } from "../primitives/knob"

const { Root: KnobRoot } = createParts(knob, { root: "div" })

type KnobProps = KnobOptions & {
  label?: ReactNode
  "aria-label": string
  size?: "sm" | "md" | "lg"
  scale?: "ticks" | "arc" | "spectrum" | "none"
  bipolar?: boolean
  ends?: [ReactNode, ReactNode]
  className?: string
}

function Knob({ label, size = "md", scale = "ticks", bipolar = false, ends, className, ...options }: KnobProps) {
  return (
    <div className={["knob-field", className].filter(Boolean).join(" ")} data-size={size}>
      {label ? <span className="print">{label}</span> : null}
      <KnobRoot
        {...options}
        className="knob"
        data-scale={scale}
        style={({ fraction, centerFraction }) => {
          const start = bipolar ? Math.min(fraction, centerFraction) : 0
          const end = bipolar ? Math.max(fraction, centerFraction) : fraction
          return {
            "--knob-angle": `${-135 + fraction * 270}deg`,
            "--lit-start": `${start * 270}deg`,
            "--lit-end": `${end * 270}deg`,
          } as CSSProperties
        }}
      >
        <span className="knob-scale" aria-hidden />
        <span className="knob-body" aria-hidden>
          <span className="knob-cap" />
        </span>
        {scale === "spectrum" ? <span className="knob-marker" aria-hidden /> : null}
      </KnobRoot>
      {ends ? (
        <span className="knob-ends print print-dim" aria-hidden>
          <span>{ends[0]}</span>
          <span>{ends[1]}</span>
        </span>
      ) : null}
    </div>
  )
}

export { Knob }
