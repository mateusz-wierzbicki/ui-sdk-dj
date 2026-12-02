import { useEffect } from "react"
import { createSliderController } from "@ui-sdk/react/slider"
import {
  browse,
  cueDown,
  cueUp,
  jogTurn,
  loadSelected,
  padDown,
  padUp,
  pressSync,
  setShortcutsOpen,
  toggleFxPanel,
  togglePlay,
  useDj,
  type DeckIndex,
} from "../state/dj-store"

const crossfader = createSliderController<number>()

type DeckKeys = { play: string; cue: string; sync: string; pads: string[]; bendDown: string; bendUp: string }

/** One map for the key handler, the help window and the key labels printed on the controls. */
const DECK_KEYS: [DeckKeys, DeckKeys] = [
  { play: "Q", cue: "W", sync: "E", pads: ["1", "2", "3", "4"], bendDown: "A", bendUp: "S" },
  { play: "P", cue: "O", sync: "I", pads: ["7", "8", "9", "0"], bendDown: "K", bendUp: "L" },
]

const GLOBAL_KEYS = {
  crossfaderLeft: "←",
  crossfaderRight: "→",
  browseUp: "↑",
  browseDown: "↓",
  loadA: "[",
  loadB: "]",
  fx: "F",
  help: "?",
}

const codeFor = (key: string) => (/^\d$/.test(key) ? `Digit${key}` : `Key${key}`)
const BEND_DEGREES = 5

function isTyping(target: EventTarget | null) {
  const element = target as HTMLElement | null
  if (!element) return false
  return element.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) && (element as HTMLInputElement).type !== "range"
}

/** Arrow keys belong to whatever control has focus, if it moves with them. */
function ownsArrows(target: EventTarget | null) {
  const element = target as HTMLElement | null
  return Boolean(element?.closest('[role="slider"], input[type="range"], [role="tablist"], [role="listbox"], [role="radiogroup"], [role="group"]'))
}

function useKeyboardShortcuts() {
  useEffect(() => {
    const held = new Set<string>()

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return
      if (event.key === "?") {
        event.preventDefault()
        setShortcutsOpen(!useDj.getState().shortcutsOpen)
        return
      }
      if (useDj.getState().shortcutsOpen) return
      const shift = event.shiftKey
      const code = event.code

      for (const deck of [0, 1] as DeckIndex[]) {
        const keys = DECK_KEYS[deck]
        if (code === codeFor(keys.bendDown) || code === codeFor(keys.bendUp)) {
          event.preventDefault()
          jogTurn(deck, code === codeFor(keys.bendUp) ? BEND_DEGREES : -BEND_DEGREES, false)
          return
        }
        if (event.repeat) {
          if ([keys.play, keys.cue, keys.sync, ...keys.pads].some((key) => code === codeFor(key))) event.preventDefault()
          continue
        }
        if (code === codeFor(keys.play)) {
          event.preventDefault()
          togglePlay(deck)
          return
        }
        if (code === codeFor(keys.cue)) {
          event.preventDefault()
          held.add(code)
          cueDown(deck, shift)
          return
        }
        if (code === codeFor(keys.sync)) {
          event.preventDefault()
          pressSync(deck, shift)
          return
        }
        const pad = keys.pads.findIndex((key) => code === codeFor(key))
        if (pad >= 0) {
          event.preventDefault()
          held.add(code)
          padDown(deck, pad, shift)
          return
        }
      }

      if (event.repeat && (code === "BracketLeft" || code === "BracketRight" || code === "KeyF")) return
      if (code === "BracketLeft") loadSelected(0)
      else if (code === "BracketRight") loadSelected(1)
      else if (code === "KeyF") toggleFxPanel()
      else if (!ownsArrows(event.target) && (code === "ArrowLeft" || code === "ArrowRight")) {
        const step = shift ? 50 : 10
        crossfader.setValue(crossfader.getValue() + (code === "ArrowRight" ? step : -step))
      } else if (!ownsArrows(event.target) && (code === "ArrowUp" || code === "ArrowDown")) {
        browse(useDj.getState().selected + (code === "ArrowDown" ? 1 : -1))
      } else return
      event.preventDefault()
    }

    const onKeyUp = (event: KeyboardEvent) => {
      if (!held.has(event.code)) return
      held.delete(event.code)
      for (const deck of [0, 1] as DeckIndex[]) {
        const keys = DECK_KEYS[deck]
        if (event.code === codeFor(keys.cue)) cueUp(deck)
        if (keys.pads.some((key) => event.code === codeFor(key))) padUp(deck)
      }
    }

    const release = () => {
      held.forEach((code) => onKeyUp(new KeyboardEvent("keyup", { code })))
    }

    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("keyup", onKeyUp)
    window.addEventListener("blur", release)
    return () => {
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("keyup", onKeyUp)
      window.removeEventListener("blur", release)
    }
  }, [])
}

export { DECK_KEYS, GLOBAL_KEYS, crossfader, useKeyboardShortcuts }
