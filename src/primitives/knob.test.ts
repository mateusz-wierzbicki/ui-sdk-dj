import { checkServer, mount } from "@ui-sdk/core/testing"
import { expect, test } from "vitest"
import { knob } from "./knob"

test("arrow keys step the value and Home and End go to the bounds", async () => {
  const view = mount(knob, { defaultValue: 50, min: 0, max: 100 }, `<root aria-label="Gain"></root>`)
  try {
    await view.keys("Tab", "ArrowUp", "ArrowUp")
    expect(view.state.value).toBe(52)
    await view.keys("ArrowLeft")
    expect(view.state.value).toBe(51)
    await view.keys("End")
    expect(view.state.value).toBe(100)
    await view.keys("Home")
    expect(view.state.value).toBe(0)
    expect(view.changes.at(-1)).toMatchObject({ key: "value", source: "keyboard" })
    expect(view.part("root")!.getAttribute("aria-valuenow")).toBe("0")
  } finally {
    view.unmount()
  }
})

test("double click returns to the center", async () => {
  const view = mount(knob, { defaultValue: 80, center: 50 }, `<root aria-label="Filter"></root>`)
  try {
    view.part("root")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
    await view.settle()
    expect(view.state.value).toBe(50)
    expect(view.part("root")!.hasAttribute("data-at-center")).toBe(true)
  } finally {
    view.unmount()
  }
})

test("a disabled knob ignores keys and leaves the tab order", async () => {
  const view = mount(knob, { defaultValue: 10, disabled: true }, `<root aria-label="Gain"></root>`)
  try {
    expect(view.part("root")!.getAttribute("tabindex")).toBe("-1")
    view.part("root")!.focus()
    await view.keys("ArrowUp")
    expect(view.state.value).toBe(10)
  } finally {
    view.unmount()
  }
})

test("renders on the server", () => {
  checkServer(knob, { defaultValue: 30 }, `<root aria-label="Gain"></root>`)
})
