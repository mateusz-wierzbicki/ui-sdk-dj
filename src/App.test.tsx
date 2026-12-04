import { render, screen } from "@testing-library/react"
import { createAgent } from "@ui-sdk/react/agent"
import { expect, test } from "vitest"
import { App } from "./App"

test("an agent can find and change the console's controls", async () => {
  const agent = createAgent()
  render(<App />)

  const components = agent.snapshot().filter((entry) => !entry.offPage && entry.component !== "more" && entry.component !== "closed")
  for (const entry of components) {
    expect(entry.label, `${entry.component} ${entry.ref} has no name`).toBeTruthy()
  }
  const labels = components.map((entry) => entry.label)
  for (const label of [
    "Channel 1 high",
    "Channel 2 filter",
    "Deck 1 jog wheel",
    "Channel 1 volume",
    "Crossfader",
    "Deck 2 play or pause",
    "Deck 1 pad mode",
  ]) {
    expect(labels, `${label} is missing from the snapshot`).toContain(label)
  }

  const result = await agent.act({
    steps: [
      { ref: "Channel 1 high", action: "setValue", args: [70] },
      { ref: "Deck 1 jog wheel", action: "nudge", args: [45] },
      { ref: "Crossfader", action: "setValue", args: [20] },
      { ref: "Deck 1 effect 1", action: "setPressed", args: [true] },
    ],
  })
  expect(result.ok, result.error?.message).toBe(true)
  expect(screen.getByRole("slider", { name: "Channel 1 high" }).getAttribute("aria-valuenow")).toBe("70")
  expect(screen.getByRole("slider", { name: "Deck 1 jog wheel" }).getAttribute("aria-valuenow")).toBe("45")
  expect(screen.getByRole("button", { name: "Deck 1 effect 1" }).getAttribute("aria-pressed")).toBe("true")
})

test("the GitHub plate links to the source and shows the star count", async () => {
  render(<App />)
  const link = await screen.findByRole("link", { name: "UI SDK DJ on GitHub, 42 stars" })
  expect(link.getAttribute("href")).toBe("https://github.com/mateusz-wierzbicki/ui-sdk-dj")
  expect(link.getAttribute("rel")).toContain("noopener")
})
