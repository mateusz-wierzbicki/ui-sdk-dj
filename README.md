# UI SDK DJ

A two-deck DJ controller that runs in the browser, styled with the [UI SDK DJ design system](https://manager.shadcndesign.com/s/83bEavwL6Mx4ApwRXrF1TA) from DS Manager. Drop in MP3s and mix them: play, cue, sync, scratch, loop, add effects and blend with EQ, filter and crossfader.

Built with Vite, React 19, Tailwind v4 and [UI SDK](https://ui-sdk.dev) `0.1.0-beta.23`, pinned exactly because it's in beta.

Try it at https://ui-sdk-dj.vercel.app.

## Run it

You need Node 22.12 or newer.

```bash
npm install
npm run dev
```

Other scripts: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. [CONTRIBUTING.md](CONTRIBUTING.md) covers pull requests and bug reports.

## Design system

The look comes from the [UI SDK DJ design system](https://manager.shadcndesign.com/s/83bEavwL6Mx4ApwRXrF1TA) in DS Manager: a dark, neutral shadcn/ui system with Instrument Sans and Geist Mono, a 0.625rem radius, Hugeicons, OKLCH colour tokens and soft gradients with inset highlights. The console doesn't install shadcn/ui. Its controls come from UI SDK, unstyled, and the system's tokens, fonts and component styles were read through DS Manager's MCP server and rebuilt in CSS on top of them. Open the link to browse the system, or fork it for your own project.

## Where things are

- `src/primitives/knob.ts` and `src/primitives/jog-wheel.ts` are custom UI SDK primitives, since UI SDK ships no rotary knob or jog wheel. Both use the slider role. The knob turns on a vertical or horizontal drag, on arrow keys, Page Up/Down and Home/End, and a double click resets it to center. The jog wheel follows a circular drag and nudges with the arrow keys.
- Faders use UI SDK `Slider`. Lit buttons and the pad mode row use `Toggle` and `ToggleGroup`. Pads, Cue, Load and Back use `Button`.
- Shift: hold the Shift key, or tap a deck's SHIFT button to arm it for the next control (it lets go by itself). The small colored labels show what Shift does on each control.
- `src/styles/index.css` holds a snapshot of the UI SDK DJ design system's dark tokens. `src/styles/console.css` styles the hardware.
- The `ui-sdk` agent skill is installed in `.agents/skills/ui-sdk`, symlinked from `.claude/skills`.

Desktop only: the console renders at 1600×960 and scales to fit the window.

## Playing music

The app opens with two tracks ready: **Behaviors First** on deck A and **Own Every Line** on deck B, both by shadcndesign.com (in `public/tracks`, licensed CC BY 4.0). Press Q or P to start.

Drop MP3s (or WAV, M4A, OGG, FLAC) on a deck to load them there, or anywhere else to add them to the library. Press **A** or **B** on a library row, turn Browse and press Load ◀ or ▶, or drag a row onto a deck. Files stay in your browser.

Keyboard: every control prints its key on it, and **?** lists them all.

| | Deck A | Deck B |
| --- | --- | --- |
| Play / pause | Q | P |
| Cue (hold to preview) | W | O |
| Sync | E | I |
| Pads | 1 2 3 4 | 7 8 9 0 |
| Pitch bend − / + | A S | K L |

Crossfader ← →, browse ↑ ↓, load to deck A / B [ ], effects F. Hold Shift (or tap SHIFT) for each control's second function.

- Transport: Play/Pause, CDJ-style Cue (set, preview while held, return), Shift+Cue jumps to the start, Sync locks tempo and beats like pro gear: the synced deck starts on the bar, stays phase-locked (drift under 3 ms is left alone, small drift gets a correction under 0.5%), jumps back with a 5 ms crossfade after hot cues or grid edits, and its tempo slider moves to show its tempo (moving it changes both decks). Shift+Sync turns it off.
- Tempo fader with ±6/10/16/50% ranges (Shift+Key Lock cycles them). Key lock keeps the pitch while the tempo changes.
- Jog: holding the platter scratches, and Play starts at full speed straight away. Arrow keys on a focused jog, or A/S and K/L, bend the pitch. Shift+jog searches fast.
- Pads: hot cues (Shift deletes, Shift+Hot Cue switches to 5–8), auto loops of 1/2/4/8 beats (Shift+Auto Loop switches to rolls), manual loop In/Out/Exit/½× (Shift doubles), and a sampler with built-in sounds (drop a file on a sampler pad to replace one).
- FX: open them with the FX button by Browse (or F). Three effects per deck (Echo, Reverb, Flanger, Phaser). Shift+effect button picks another, Level sets the depth, Shift+Level sets the echo beats.
- Mixer: 3-band EQ with kills, a bipolar filter, channel faders (Shift+fader starts and stops the deck), crossfader, Filter Fade, master level.
- Headphones: press Back (or the gear) to choose a second output device for CUE. Chrome and Edge only.

Beat grids come from the app's own analyzer (`src/audio/beat-grid.ts`, run in a worker). It tracks every beat from a spectral-flux onset curve, checks whether the song keeps one steady tempo, and if so fits one exact grid: tempo to about 0.01 BPM, beats to a few milliseconds, and the bar's downbeat. A song that really changes tempo gets the grid of its longest steady stretch. Each display shows a four-step beat counter. If a grid is off, press **Grid** on that deck's display: ‹ › move it 5 ms (1 ms with Shift), **Set 1** puts beat one at the playhead, the BPM field takes an exact tempo (steps of 0.01, 0.1 with Shift), **½×** and **2×** fix half or double readings (the downbeats stay put), **Tap** sets the tempo from your taps (and beat one, while playing), and **Reset** goes back to the analyzer's grid. A synced deck re-locks to the edited grid straight away.

Libraries: [signalsmith-stretch](https://www.npmjs.com/package/signalsmith-stretch) for key lock, [music-metadata](https://www.npmjs.com/package/music-metadata) for tags, [zustand](https://www.npmjs.com/package/zustand) for state.

## AI agents

The app runs UI SDK's agent bridge (`src/agent.ts`) and offers its three tools, `snapshot`, `query` and `act`, to browsers that support WebMCP. An agent reads every control by name and changes it directly, without screenshots or clicks.

In a WebMCP-capable AI browser (for example the ChatGPT desktop app's built-in browser with Site tools turned on), open the site and try:

```text
Use the page's snapshot tool and tell me what's loaded on each deck.
```

```text
Use the page's act tool to start deck A, sync deck B to it, start deck B,
then move the Crossfader from 0 to 100 in steps of 10.
```

In any browser's console, `agent.snapshot()` lists the controls, and `await agent.act({ steps: [{ ref: "Deck 1 play or pause", action: "setPressed", args: [true] }] })` presses Play on deck A.

## License

The code is MIT licensed, see [LICENSE](LICENSE). Copyright (c) 2026 shadcndesign.com.

The starter tracks in `public/tracks` are licensed separately under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): reuse them freely with credit to shadcndesign.com. See [public/tracks/LICENSE.md](public/tracks/LICENSE.md).

Third-party pieces keep their own licenses:

- [UI SDK](https://ui-sdk.dev) (`@ui-sdk/core`, `@ui-sdk/react`) and the `ui-sdk` agent skill in `.agents/skills/ui-sdk`, copied from [vercel-labs/ui](https://github.com/vercel-labs/ui): Apache-2.0.
- [Geist Mono](https://vercel.com/font) and [Instrument Sans](https://github.com/Instrument/instrument-sans) via Fontsource: SIL Open Font License 1.1.
- [Hugeicons](https://hugeicons.com) free icons, signalsmith-stretch, music-metadata, React and zustand: MIT.

The sampler sounds are synthesized in code (`src/audio/samples.ts`), so there are no sample files to credit.
