import { createContext, useContext } from "react"

type Deck = 1 | 2

type ShiftState = {
  held: Record<Deck, boolean>
  latched: Record<Deck, boolean>
  keyboard: boolean
  setHeld: (deck: Deck, held: boolean) => void
  setLatched: (deck: Deck, latched: boolean) => void
}

const ShiftContext = createContext<ShiftState | null>(null)

function useShift() {
  const context = useContext(ShiftContext)
  if (!context) throw new Error("useShift needs a ShiftProvider")
  return context
}

function useShifted(deck?: Deck) {
  const { held, latched, keyboard } = useShift()
  const on = (d: Deck) => held[d] || latched[d]
  return keyboard || (deck ? on(deck) : on(1) || on(2))
}

export { ShiftContext, useShift, useShifted, type Deck, type ShiftState }
