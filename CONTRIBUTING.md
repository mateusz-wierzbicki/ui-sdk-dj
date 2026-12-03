# Contributing

Thanks for wanting to help. Bug reports, fixes and new ideas are all welcome.

## Setup

You need Node 22.12 or newer (`.nvmrc` pins 22).

```bash
npm install
npm run dev
```

Open the printed URL in Chrome, Edge or Firefox on a desktop. The console is built for a 1600×960 layout and scales to fit the window.

## Before you open a pull request

Run the same checks CI runs:

```bash
npm run typecheck && npm run lint && npm test && npm run build
```

- Keep pull requests focused on one change.
- Add or update a test when you change behavior. Audio maths lives in `src/audio/dj-math.ts` and the beat analyzer in `src/audio/beat-grid.ts`. Both have tests next to them that run without a browser.
- `@ui-sdk/*` is pinned to an exact beta version on purpose. Upgrade it in its own pull request.
- If you change how a control behaves, update its row in the README and its entry in the keyboard help.

## Reporting a bug

Open an issue with your browser and OS, what you did, what you expected and what happened. For beat grid problems, say which track it was (or attach a short clip you have the rights to share), the BPM the app showed and what you think it should be. Your browser's audio sample rate helps too: Macs usually run at 48 kHz.

## License

By contributing, you agree that your contributions are licensed under the MIT license in [LICENSE](LICENSE).
