import type { CSSProperties } from "react"
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack } from "@ui-sdk/react/slider"

type FaderProps = {
  "aria-label": string
  orientation?: "vertical" | "horizontal"
  length: number
  ticks?: number
  fill?: boolean
  min?: number
  max?: number
  step?: number
  defaultValue?: number
}

function Fader({ orientation = "vertical", length, ticks = 10, fill = true, "aria-label": label, ...slider }: FaderProps) {
  return (
    <div
      className="fader"
      data-orientation={orientation}
      data-fill={fill ? undefined : "none"}
      style={{ "--length": `${length}px`, "--ticks": ticks } as CSSProperties}
    >
      <span className="fader-ticks" aria-hidden />
      <Slider orientation={orientation} {...slider}>
        <SliderControl>
          <SliderTrack>
            <SliderIndicator />
            <SliderThumb aria-label={label} />
          </SliderTrack>
        </SliderControl>
      </Slider>
    </div>
  )
}

export { Fader }
