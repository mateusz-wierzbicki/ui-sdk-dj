import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react"
import { Button } from "@ui-sdk/react/button"
import { ShiftContext, useShift, useShifted, type Deck, type ShiftState } from "./shift-state"

function ShiftProvider({ children }: { children: ReactNode }) {
  const [held, setHeldState] = useState<Record<Deck, boolean>>({ 1: false, 2: false })
  const [keyboard, setKeyboard] = useState(false)
  const [latched, setLatchedState] = useState<Record<Deck, boolean>>({ 1: false, 2: false })
  const anyLatched = latched[1] || latched[2]

  // A tapped SHIFT stays on for the next control someone uses, then lets go, since a mouse
  // can't hold SHIFT and press another control at the same time.
  useEffect(() => {
    if (!anyLatched) return
    const release = (event: Event) => {
      const target = event.target as HTMLElement | null
      if (!target || target.closest('[data-kind="shift"]')) return
      if (event instanceof KeyboardEvent && event.key !== "Escape") return
      if (!(event instanceof KeyboardEvent) && !target.closest('button, [role="slider"], [role="tab"], input')) return
      window.setTimeout(() => setLatchedState({ 1: false, 2: false }), 0)
    }
    window.addEventListener("pointerup", release)
    window.addEventListener("keydown", release)
    return () => {
      window.removeEventListener("pointerup", release)
      window.removeEventListener("keydown", release)
    }
  }, [anyLatched])

  useEffect(() => {
    const down = (event: KeyboardEvent) => event.key === "Shift" && setKeyboard(true)
    const up = (event: KeyboardEvent) => event.key === "Shift" && setKeyboard(false)
    const blur = () => setKeyboard(false)
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  }, [])

  const value = useMemo<ShiftState>(
    () => ({
      held,
      latched,
      keyboard,
      setHeld: (deck, next) => setHeldState((current) => (current[deck] === next ? current : { ...current, [deck]: next })),
      setLatched: (deck, next) => setLatchedState((current) => (current[deck] === next ? current : { ...current, [deck]: next })),
    }),
    [held, latched, keyboard],
  )

  return <ShiftContext.Provider value={value}>{children}</ShiftContext.Provider>
}

function ShiftLabel({ children, deck }: { children: ReactNode; deck?: Deck }) {
  const active = useShifted(deck)
  return (
    <span className="shift-label" data-active={active ? "" : undefined} aria-hidden>
      {children}
    </span>
  )
}

const TAP_MS = 300

/** Hold it like the hardware button, or tap it to arm Shift for the next control. */
function ShiftButton({ deck, ...props }: { deck: Deck } & Omit<ComponentProps<typeof Button>, "onPointerDown">) {
  const { held, latched, setHeld, setLatched } = useShift()
  const pressedAt = useRef(0)
  const wasLatched = useRef(false)
  const on = held[deck] || latched[deck]

  return (
    <Button
      {...props}
      data-kind="shift"
      aria-pressed={on}
      data-held={on ? "" : undefined}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        pressedAt.current = performance.now()
        wasLatched.current = latched[deck]
        setHeld(deck, true)
      }}
      onPointerUp={() => {
        setHeld(deck, false)
        const tapped = performance.now() - pressedAt.current < TAP_MS
        setLatched(deck, tapped && !wasLatched.current)
      }}
      onPointerCancel={() => setHeld(deck, false)}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault()
          setLatched(deck, !latched[deck])
        }
      }}
    />
  )
}

export { ShiftButton, ShiftLabel, ShiftProvider }
