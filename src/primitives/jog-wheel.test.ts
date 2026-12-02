import { checkServer, mount } from "@ui-sdk/core/testing"
import { expect, test } from "vitest"
import { jogWheel } from "./jog-wheel"

test("arrow keys nudge the platter and wrap around", async () => {
  const view = mount(jogWheel, {}, `<root aria-label="Jog"></root>`)
  try {
    await view.keys("Tab", "ArrowLeft")
    expect(view.state.value).toBe(357)
    await view.keys("ArrowRight", "ArrowRight")
    expect(view.state.value).toBe(3)
    await view.keys("PageUp")
    expect(view.state.value).toBe(33)
    expect(view.part("root")!.getAttribute("aria-valuetext")).toBe("33 degrees")
  } finally {
    view.unmount()
  }
})

test("renders on the server", () => {
  checkServer(jogWheel, { defaultValue: 90 }, `<root aria-label="Jog"></root>`)
})
