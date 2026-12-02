# dj-console

A two-deck DJ controller UI, styled with the "next" design system from DS Manager. Every control moves and keeps its own state. There is no audio engine yet.

Built with Vite, React 19, Tailwind v4 and [UI SDK](https://ui-sdk.dev) `0.1.0-beta.23`, pinned exactly because it's in beta.

## Run it

```bash
npm install
npm run dev
```

Other scripts: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`.

## Where things are

- `src/primitives/knob.ts` and `src/primitives/jog-wheel.ts` are custom UI SDK primitives, since UI SDK ships no rotary knob or jog wheel. Both use the slider role. The knob turns on a vertical or horizontal drag, on arrow keys, Page Up/Down and Home/End, and a double click resets it to center. The jog wheel follows a circular drag and nudges with the arrow keys.
- Faders use UI SDK `Slider`. Lit buttons and the pad mode row use `Toggle` and `ToggleGroup`. Pads, Cue, Load and Back use `Button`.
- Holding either deck's SHIFT, or the Shift key, lights that deck's secondary labels.
- `src/styles/index.css` holds a snapshot of next's dark tokens (DS Manager version 85). `src/styles/console.css` styles the hardware.
- The `ui-sdk` agent skill is installed in `.agents/skills/ui-sdk`, symlinked from `.claude/skills`.

Desktop only: the console renders at 1600×960 and scales to fit the window.
