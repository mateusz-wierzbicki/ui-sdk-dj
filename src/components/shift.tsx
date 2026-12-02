import { useEffect, useMemo, useState, type ReactNode } from "react"
import { ShiftContext, useShifted, type Deck, type ShiftState } from "./shift-state"

function ShiftProvider({ children }: { children: ReactNode }) {
  const [held, setHeldState] = useState<Record<Deck, boolean>>({ 1: false, 2: false })
  const [keyboard, setKeyboard] = useState(false)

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
      keyboard,
      setHeld: (deck, next) => setHeldState((current) => (current[deck] === next ? current : { ...current, [deck]: next })),
    }),
    [held, keyboard],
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

export { ShiftProvider, ShiftLabel }
