# Inverna

Classic games, procedural sleep sounds, and a low-blue night light — built with **Expo + React Native** for **iOS, Android, and Web PWA** to replace late-night doomscrolling.

No backend, no accounts, no ads, no streaks, no leaderboards. Everything lives on your device.

## Quick start

```bash
make install      # pnpm install
make dev          # Run Inverna through Portless (named local URL + LAN Metro for Expo Go)
make start        # Expo Metro directly for Expo Go / iPhone over LAN
make ios          # Launch on iOS Simulator
make android      # Launch on Android Emulator
```

Open any game directly on web: `http://localhost:8081/game/<id>`, where the id is one of `kumiko`, `pond`, `hue`, `thread`, `drift`, `nine`, `weave`, `dim`, `lanterns`, `settle`, `kindle` (Ember), `cascade`, `chime`, `rally`.

## Commands

```bash
make check        # typecheck (app + zero-DOM src/core) + all Vitest suites
make build-web    # export static Expo web bundle + offline PWA service worker into dist/
make deploy       # build-web + deploy static PWA to Cloudflare Workers
make site-dev     # preview the website (site/) locally
make deploy-site  # deploy the website to inverna.app (never on push)
make doctor       # run expo-doctor dependency health check
```

## What's inside

### 14 classic games
Each game opens on a door that offers a short walkthrough the first time, and eases off as bedtime gets closer.

1. **Kumiko** (endless loops): turn hairline pieces to close loops, room by room, until tonight's cloth is finished.
2. **Pond** (koi pond): loop families of lotus buds to reveal a hidden picture.
3. **Hue** (colour gradient): swap tiles until every row and column blends.
4. **Thread** (connect paths): join matching shapes and cover the board.
5. **Drift** (sliding tiles): slide the numbered tiles back into order.
6. **Nine** (Sudoku): 9×9 Sudoku with unique solutions and notes.
7. **Weave** (nonogram): use the number clues to uncover a picture.
8. **Dim** (light switches): flip squares until the board is dark.
9. **Lanterns** (light paths): turn pipes to carry light up a tower of floors.
10. **Settle** (falling blocks): stack blocks and clear rows at your own pace.
11. **Ember** (2048): slide matching numbers together.
12. **Cascade** (tile match): clear groups of matching stones.
13. **Chime** (brick breaker): bounce the ball to clear each wall.
14. **Rally** (table rally): keep a slow rally going.

### On-device sleep tools
- **Wind-down sessions** (`15 / 30 / 45 / 60 min`) — progressively warm and dim the screen, soften audio, ease game pacing (`calm: 0 → 1`), and end with a quiet fade to black.
- **One synthesis engine** — every sound and game cue is synthesized live on the device (Web Audio on the web, `react-native-audio-api` on iOS and Android), with lock-screen playback; no audio files are bundled.
- **Native device polish** — `expo-haptics` tactile engine on iOS/Android, `expo-notifications` daily on-device bedtime wind-down reminders (with `.ics` fallback on Web), `expo-sqlite` synchronous local persistence, and `expo-keep-awake` only while a game is played during a wind down (elsewhere the phone's own Auto-Lock decides).

## Architecture

All 14 game engines, RNG, session curves, bedtime schedules, sound catalog, and OKLab Watchmaker tokens live in `src/core/` and `src/design/` with **zero DOM and zero React dependencies** (enforced by `tsconfig.core.json`).

## Vision, Naming & Distribution

- [`VISION.md`](VISION.md) — 2027 product vision & Apple Editors' Choice release arc.
- [`DISTRIBUTION.md`](DISTRIBUTION.md) — Positioning thesis, core pillars, pricing/freemium model, complete App Store Connect metadata, screenshot & banner playbook, icon architecture, and marketing copy bank.
- [`GLOSSARY.md`](GLOSSARY.md) — Canonical names for every feature in code, copy, and docs.
- [`docs/store/APP_STORE.md`](docs/store/APP_STORE.md) — App Store Connect submission & review checklist.
