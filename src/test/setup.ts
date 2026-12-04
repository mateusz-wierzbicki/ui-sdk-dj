import { cleanup } from "@testing-library/react"
import { afterEach, vi } from "vitest"

declare global {
  var __UI_SDK_STRICT__: boolean | undefined
}
globalThis.__UI_SDK_STRICT__ = true

HTMLElement.prototype.showPopover = function () {}
HTMLElement.prototype.hidePopover = function () {}
Element.prototype.getAnimations = () => []
Element.prototype.scrollIntoView = function () {}
Element.prototype.checkVisibility = () => true
Element.prototype.getClientRects = () => [] as unknown as DOMRectList
document.elementFromPoint = () => null
document.elementsFromPoint = () => []
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
document.head.append(
  Object.assign(document.createElement("style"), {
    textContent: "[popover] { display: block !important }",
  }),
)

HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext

Element.prototype.setPointerCapture = function () {}
Element.prototype.hasPointerCapture = () => false
Element.prototype.releasePointerCapture = function () {}

// Tests never reach the network: the GitHub star counter gets a fixed answer.
vi.stubGlobal(
  "fetch",
  vi.fn(async () => new Response(JSON.stringify({ stargazers_count: 42 }), { status: 200 })),
)

afterEach(cleanup)
