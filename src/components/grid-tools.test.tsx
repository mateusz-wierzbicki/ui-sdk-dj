import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, expect, test } from "vitest"
import { App } from "../App"
import { useDj } from "../state/dj-store"

const grid = { bpm: 128, offset: 0.25 }

beforeEach(() => {
  const empty = new Float32Array(10)
  useDj.setState((state) => ({
    decks: [
      {
        ...state.decks[0],
        track: {
          id: "t1",
          title: "Test",
          artist: "",
          artwork: null,
          duration: 60,
          grid,
          autoGrid: grid,
          analyzing: false,
          waveform: { binsPerSecond: 100, peak: empty, low: empty, mid: empty, high: empty },
        },
      },
      state.decks[1],
    ],
  }))
})

const deckGrid = () => useDj.getState().decks[0].track!.grid!

test("the grid editor moves, retimes and resets the beat grid", () => {
  render(<App />)
  fireEvent.click(screen.getByRole("button", { name: "Deck 1 grid edit" }))
  expect(screen.getByRole("toolbar", { name: "Deck 1 grid" })).toBeTruthy()

  fireEvent.click(screen.getByRole("button", { name: "Deck 1 grid later" }))
  expect(deckGrid().offset).toBeCloseTo(0.255, 6)
  fireEvent.click(screen.getByRole("button", { name: "Deck 1 grid earlier" }), { shiftKey: true })
  expect(deckGrid().offset).toBeCloseTo(0.254, 6)

  fireEvent.click(screen.getByRole("button", { name: "Deck 1 half BPM" }))
  expect(deckGrid().bpm).toBeCloseTo(64)
  fireEvent.click(screen.getByRole("button", { name: "Deck 1 double BPM" }))
  expect(deckGrid().bpm).toBeCloseTo(128)

  const bpm = screen.getByRole("textbox", { name: "Deck 1 BPM" }) as HTMLInputElement
  act(() => {
    fireEvent.change(bpm, { target: { value: "126.5" } })
  })
  fireEvent.blur(bpm)
  expect(deckGrid().bpm).toBeCloseTo(126.5)

  const reset = screen.getByRole("button", { name: "Deck 1 reset grid" })
  fireEvent.click(reset)
  expect(deckGrid()).toEqual(grid)
})
