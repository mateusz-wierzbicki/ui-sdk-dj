import type { ComponentProps, KeyboardEvent } from "react"
import { Button } from "@ui-sdk/react/button"

type HoldButtonProps = Omit<ComponentProps<typeof Button>, "onPointerDown"> & {
  held: boolean
  onHeldChange: (held: boolean) => void
}

function HoldButton({ held, onHeldChange, ...props }: HoldButtonProps) {
  const isHoldKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter"

  return (
    <Button
      {...props}
      aria-pressed={held}
      data-held={held ? "" : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        onHeldChange(true)
      }}
      onPointerUp={() => onHeldChange(false)}
      onPointerCancel={() => onHeldChange(false)}
      onKeyDown={(event) => {
        if (isHoldKey(event) && !event.repeat) onHeldChange(true)
      }}
      onKeyUp={(event) => {
        if (isHoldKey(event)) onHeldChange(false)
      }}
      onBlur={() => onHeldChange(false)}
    />
  )
}

export { HoldButton }
