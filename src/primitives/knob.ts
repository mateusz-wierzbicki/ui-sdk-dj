import { bindDrag, createChange, definePrimitive, dragThreshold, type ChangeDetails } from "@ui-sdk/core"
import { clamp, fractionOf, scrubTo, stepBy, stepFromKey } from "@ui-sdk/core/number"

type KnobChangeReason = "drag" | "step-key" | "double-click" | "imperative"

type KnobOptions = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number, details: ChangeDetails<KnobChangeReason>) => void
  min?: number
  max?: number
  step?: number
  center?: number
  disabled?: boolean
}

const PIXELS_PER_TURN = 200

function rangeOf(options: KnobOptions) {
  const min = options.min ?? 0
  const max = options.max ?? 100
  const step = options.step ?? 1
  return { min, max, step, largeStep: (max - min) / 10 }
}

const knob = definePrimitive({
  name: "knob",
  options: {
    value: "number",
    defaultValue: "number",
    onValueChange: "callback",
    min: "number",
    max: "number",
    step: "number",
    center: "number",
    disabled: "boolean",
  },
  controlled: ["value"],
  state: (options: KnobOptions) => {
    const range = rangeOf(options)
    return {
      value: options.value ?? options.defaultValue ?? options.center ?? range.min,
      min: range.min,
      max: range.max,
      center: options.center ?? range.min,
      disabled: options.disabled ?? false,
      dragging: false,
    }
  },
  sync: (options) => {
    const range = rangeOf(options)
    return {
      min: range.min,
      max: range.max,
      center: options.center ?? range.min,
      disabled: options.disabled ?? false,
      ...(options.value === undefined ? {} : { value: options.value }),
    }
  },
  api: (context) => {
    const change = createChange(context)
    let stop: (() => void) | undefined
    let raw = 0
    context.onDestroy(() => stop?.())

    const setValue = (value: number, details: { reason: KnobChangeReason; event?: Event }) => {
      const range = rangeOf(context.options())
      return change("value", scrubTo(value, range).value, details)
    }

    return {
      setValue: (value: number) => setValue(value, { reason: "imperative" }),
      reset: (event?: Event) => setValue(context.store.get().center, { reason: "double-click", event }),
      keydown(event: KeyboardEvent) {
        if (context.store.get().disabled) return
        const move = stepFromKey(event)
        if (!move) return
        event.preventDefault()
        const range = rangeOf(context.options())
        setValue(stepBy(context.store.get().value, move, range), { reason: "step-key", event })
      },
      pointerdown(event: PointerEvent, el: HTMLElement) {
        if (event.button !== 0 || context.store.get().disabled) return
        event.preventDefault()
        el.focus()
        stop?.()
        raw = context.store.get().value
        let last = { x: event.clientX, y: event.clientY }
        stop = bindDrag(el, event, {
          threshold: dragThreshold,
          onStart: () => {
            context.store.set({ dragging: true })
          },
          onMove: ({ x, y, event: move }) => {
            const range = rangeOf(context.options())
            const fine = move.shiftKey ? 0.2 : 1
            const travel = x - last.x - (y - last.y)
            last = { x, y }
            raw = clamp(raw + (travel / PIXELS_PER_TURN) * (range.max - range.min) * fine, range.min, range.max)
            setValue(raw, { reason: "drag", event: move })
          },
          onEnd: () => context.store.set({ dragging: false }),
        })
      },
    }
  },
  slots: (slot) => ({
    root: slot<{}, { value: number; fraction: number; centerFraction: number; dragging: boolean }>({
      role: "slider",
      focus: "tab-stop",
      keys: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"],
      state: (state) => ({
        value: state.value,
        fraction: fractionOf(state.value, state),
        centerFraction: fractionOf(state.center, state),
        dragging: state.dragging,
      }),
      attrs: (state) => ({
        tabindex: state.disabled ? "-1" : "0",
        "aria-valuenow": String(state.value),
        "aria-valuemin": String(state.min),
        "aria-valuemax": String(state.max),
        "aria-disabled": state.disabled ? "true" : undefined,
        "data-dragging": state.dragging ? "" : undefined,
        "data-at-center": state.value === state.center ? "" : undefined,
      }),
      on: {
        keydown: (event, { api }) => api.keydown(event as KeyboardEvent),
        pointerdown: (event, { api, el }) => el && api.pointerdown(event as PointerEvent, el),
        dblclick: (event, { api }) => api.reset(event),
      },
    }),
  }),
  agent: { actions: ["setValue", "reset"] },
})

export { knob, type KnobOptions, type KnobChangeReason }
