import type { CSSProperties } from "react"
import { Slider, SliderControl, SliderIndicator, SliderThumb, SliderTrack, type createSliderController } from "@ui-sdk/react/slider"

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
  value?: number
  onValueChange?: (value: number) => void
  controller?: ReturnType<typeof createSliderController<number>>
}

function Fader({ orientation = "vertical", length, ticks = 10, fill = true, "aria-label": label, onValueChange, ...slider }: FaderProps) {
  return (
    <div
      className="fader"
      data-orientation={orientation}
      data-fill={fill ? undefined : "none"}
      style={{ "--length": `${length}px`, "--ticks": ticks } as CSSProperties}
    >
      <span className="fader-ticks" aria-hidden />
      <Slider
        orientation={orientation}
        {...slider}
        onValueChange={(value) => onValueChange?.(Array.isArray(value) ? value[0] : value)}
      >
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
