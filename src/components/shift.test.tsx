import { act, fireEvent, render, screen } from "@testing-library/react"
import { expect, test } from "vitest"
import { App } from "../App"

const litLabels = () => document.querySelectorAll('[data-deck="1"] .shift-label[data-active]').length

test("tapping SHIFT arms it for the next control, then it lets go", async () => {
  render(<App />)
  const shift = screen.getByRole("button", { name: "Deck 1 shift" })
  expect(litLabels()).toBe(0)

  fireEvent.pointerDown(shift, { button: 0, pointerId: 1 })
  fireEvent.pointerUp(shift, { button: 0, pointerId: 1 })
  expect(shift.getAttribute("aria-pressed")).toBe("true")
  expect(litLabels()).toBeGreaterThan(0)

  const sync = screen.getByRole("button", { name: "Deck 1 sync" })
  fireEvent.pointerDown(sync, { button: 0, pointerId: 2 })
  fireEvent.pointerUp(sync, { button: 0, pointerId: 2 })
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)))
  expect(shift.getAttribute("aria-pressed")).toBe("false")
  expect(litLabels()).toBe(0)
})

test("tapping an armed SHIFT turns it off", () => {
  render(<App />)
  const shift = screen.getByRole("button", { name: "Deck 2 shift" })
  for (let i = 0; i < 2; i++) {
    fireEvent.pointerDown(shift, { button: 0, pointerId: 1 })
    fireEvent.pointerUp(shift, { button: 0, pointerId: 1 })
  }
  expect(shift.getAttribute("aria-pressed")).toBe("false")
})
