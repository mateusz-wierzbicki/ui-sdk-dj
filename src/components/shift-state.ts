import { createContext, useContext } from "react"

type Deck = 1 | 2

type ShiftState = {
  held: Record<Deck, boolean>
  keyboard: boolean
  setHeld: (deck: Deck, held: boolean) => void
}

const ShiftContext = createContext<ShiftState | null>(null)

function useShift() {
  const context = useContext(ShiftContext)
  if (!context) throw new Error("useShift needs a ShiftProvider")
  return context
}

function useShifted(deck?: Deck) {
  const { held, keyboard } = useShift()
  return keyboard || (deck ? held[deck] : held[1] || held[2])
}

export { ShiftContext, useShift, useShifted, type Deck, type ShiftState }
