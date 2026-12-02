import { useRef, type ComponentProps, type KeyboardEvent } from "react"
import { Button } from "@ui-sdk/react/button"

type MomentaryButtonProps = Omit<ComponentProps<typeof Button>, "onPointerDown" | "onPointerUp"> & {
  onDown: () => void
  onUp?: () => void
}

/** A button that acts on press and on release, like a pad or CUE. */
function MomentaryButton({ onDown, onUp, ...props }: MomentaryButtonProps) {
  const down = useRef(false)
  const press = () => {
    if (down.current) return
    down.current = true
    onDown()
  }
  const release = () => {
    if (!down.current) return
    down.current = false
    onUp?.()
  }
  const isPressKey = (event: KeyboardEvent) => event.key === " " || event.key === "Enter"

  return (
    <Button
      {...props}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        press()
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        if (isPressKey(event) && !event.repeat) press()
      }}
      onKeyUp={(event) => {
        if (isPressKey(event)) release()
      }}
      onBlur={release}
    />
  )
}

export { MomentaryButton }
