import { bindDrag, createChange, definePrimitive, type ChangeDetails } from "@ui-sdk/core"
import { roundTo, stepFromKey, wrap } from "@ui-sdk/core/number"

type JogWheelChangeReason = "drag" | "step-key" | "imperative"

type JogWheelOptions = {
  value?: number
  defaultValue?: number
  onValueChange?: (angle: number, details: ChangeDetails<JogWheelChangeReason>) => void
  onTouchChange?: (touched: boolean) => void
  onTurn?: (degrees: number, reason: JogWheelChangeReason) => void
  disabled?: boolean
}

const NUDGE = 3
const LARGE_NUDGE = 30

function angleAt(el: HTMLElement, x: number, y: number) {
  const box = el.getBoundingClientRect()
  return (Math.atan2(y - (box.top + box.height / 2), x - (box.left + box.width / 2)) * 180) / Math.PI
}

const jogWheel = definePrimitive({
  name: "jog-wheel",
  options: {
    value: "number",
    defaultValue: "number",
    onValueChange: "callback",
    onTouchChange: "callback",
    onTurn: "callback",
    disabled: "boolean",
  },
  controlled: ["value"],
  state: (options: JogWheelOptions) => ({
    value: options.value ?? options.defaultValue ?? 0,
    disabled: options.disabled ?? false,
    touched: false,
  }),
  sync: (options) => ({
    disabled: options.disabled ?? false,
    ...(options.value === undefined ? {} : { value: options.value }),
  }),
  api: (context) => {
    const change = createChange(context)
    let stop: (() => void) | undefined
    context.onDestroy(() => stop?.())

    const turnBy = (degrees: number, details: { reason: JogWheelChangeReason; event?: Event }) => {
      context.options().onTurn?.(degrees, details.reason)
      return change("value", roundTo(wrap(context.store.get().value + degrees, 0, 360), 2), details)
    }

    const touch = (touched: boolean) => {
      context.store.set({ touched })
      context.options().onTouchChange?.(touched)
    }

    return {
      setValue: (angle: number) => change("value", wrap(angle, 0, 360), { reason: "imperative" }),
      nudge: (degrees: number) => turnBy(degrees, { reason: "imperative" }),
      keydown(event: KeyboardEvent) {
        if (context.store.get().disabled) return
        const move = stepFromKey(event)
        if (!move?.direction) return
        event.preventDefault()
        const size = move.size === "large" ? LARGE_NUDGE : move.size === "small" ? 1 : NUDGE
        turnBy(move.direction * size, { reason: "step-key", event })
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0 || context.store.get().disabled) return
        event.preventDefault()
        el.focus()
        stop?.()
        let last = angleAt(el, event.clientX, event.clientY)
        touch(true)
        stop = bindDrag(el, event, {
          onMove: ({ x, y, event: move }) => {
            const next = angleAt(el, x, y)
            const delta = wrap(next - last + 180, 0, 360) - 180
            last = next
            if (delta !== 0) turnBy(delta, { reason: "drag", event: move })
          },
          onEnd: () => touch(false),
        })
      },
    }
  },
  slots: (slot) => ({
    root: slot<{}, { angle: number; touched: boolean }>({
      role: "slider",
      focus: "tab-stop",
      keys: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown"],
      state: (state) => ({ angle: state.value, touched: state.touched }),
      attrs: (state) => ({
        tabindex: state.disabled ? "-1" : "0",
        "aria-valuenow": String(Math.round(state.value)),
        "aria-valuemin": "0",
        "aria-valuemax": "359",
        "aria-valuetext": `${Math.round(state.value)} degrees`,
        "aria-disabled": state.disabled ? "true" : undefined,
        "data-touched": state.touched ? "" : undefined,
      }),
      on: {
        keydown: (event, { api }) => api.keydown(event as KeyboardEvent),
        pointerdown: (event, { api, el }) => el && api.pointerdown(event as PointerEvent, el),
      },
    }),
  }),
  agent: { actions: ["setValue", "nudge"] },
})

export { jogWheel, type JogWheelOptions, type JogWheelChangeReason }
