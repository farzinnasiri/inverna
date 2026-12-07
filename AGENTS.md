# Inverna — agent guide

Inverna is an offline-first **Expo SDK 58 + React Native** app: 14 classic games, procedural sleep sounds, and a low-blue night light built to replace late-night doomscrolling. Zero backend, no accounts, no ads, no streaks, no leaderboards.

iPhone is the product. The web build compiles so screens can be looked at quickly; nobody uses it. Android is parked.

Read `docs/DESIGN.md` before making major UI changes. The rules below that can be checked are checked by `make check` (types, lint, tests); the rest is here.

How Farzin works and what he expects from an agent: the `working-with-farzin` skill. Where the product is going and what was already tried and dropped: [`PRODUCT-DIRECTION.md`](PRODUCT-DIRECTION.md). Read both before your first change.

Names: [`GLOSSARY.md`](GLOSSARY.md) has one name for each thing in Inverna. Use it in code, copy and docs.

Product direction & distribution: read [`VISION.md`](VISION.md) and [`DISTRIBUTION.md`](DISTRIBUTION.md) before changing positioning, onboarding copy, paywall/entitlements, App Store metadata, icons, or screenshots.

One App Store Connect app, Inverna. Three builds install side by side, each with its own data: Inverna Dev and Inverna Internal (both ad hoc) and Inverna (TestFlight, then the App Store), picked by `APP_VARIANT`. See `docs/RELEASES.md` before building, submitting or changing app IDs, icons or build numbers.

Haptics follow the Haptics section of `docs/DESIGN.md`: five named events (`tick`, `settle`, `reward`, `complete`, `commit`), silent buttons and navigation, nothing felt for events the person didn't cause. Read it before adding or changing any haptic.

## Commands

```bash
make dev          # Run Inverna through Portless (named local URL + LAN Metro)
make start        # Expo Metro for Expo Go / phone over LAN
make check        # typecheck (app, zero-DOM src/core, our .web files) + lint + tests
make build-web    # export static Expo web PWA into dist/
```

## Hard rules

1. **The core is pure TypeScript.** No React, no device APIs, no DOM, no clock and no `Math.random`: time and randomness come in as arguments, so it runs and tests anywhere. Device APIs live in the platform layer, behind small adapters.
2. **Engines are deterministic state machines.** Plain serialisable objects in, plain objects out. Time comes in as an argument.
3. **Screens are thin universal React Native views.** `src/ui/rn/games/<id>/` renders engine state with React Native primitives + `react-native-svg` + `PanResponder` and maps touch + keyboard (`useKeys` on web) to engine actions. Never use HTML DOM elements (`<div>`, `<canvas>`, `.css`).
4. **Use the shared RN primitives:** `GameShell`, `Completion` (`src/ui/rn/GameShell.tsx`), `Button`/`IconButton`/`Segmented`/`Toggle`/`PillSlider`/`Slider`/`Sheet` (`src/ui/rn/controls.tsx`), hooks in `src/ui/rn/hooks.ts`, and `useTokenColors()` (`src/ui/hooks/useTokenColors.ts`).
5. **Watchmaker Ink & Brass tokens only.** True `#000000` OLED ground, flat surfaces (`surface1`, `surface2`, `surface3`), 1px hairline borders, antique brass accent (`#C2A15F`), zero shadows (`shadow*`, `elevation`), zero UI gradients, zero `mix-blend-mode`.
6. **Calm is a parameter.** Every engine accepts `calm` (0..1) from `useCalm()`: higher calm = slower, simpler, more forgiving.
7. **Persistence:** `useGameSave(id, fallback, isSave)` stores one JSON blob per game via sync `kv()` (`expo-sqlite/localStorage/install` on native, `localStorage` on web) on meaningful moments, never per frame (`{ defer: true }` mid-drag). Saved data is `unknown` until the game's own `isSave` (or a field check in `settings.ts`) accepts it.
8. **Ambient motion runs on the ambient clock.** Anything that moves on its own outside a game (backdrop, orb, ribbon, studio picture) steps on `useAmbientTime(active)` (`src/ui/rn/ambientClock.ts`, 30 fps, one shared timer), never on its own `useFrameCallback` or an endless `withRepeat`: those run at 120 Hz on ProMotion iPhones and make every glass surface above them redraw. Pass `active` false when hidden, the app is inactive, or a sheet covers it (`useCovered()`).
9. **Playback has one owner,** the sound store. Screens only play cues. The store keeps one deadline (the sound timer, or half an hour past sleep start once a wind down is running or they've gone to sleep, unless the timer is All night) and keeps start, edit, interruption and stop apart: an edit never touches the sleep fade, an interruption keeps the deadline, and the deadline stops the sound from the audio thread itself, so it holds while JS is asleep on a locked phone.
10. **Nothing leaves the phone.** No server, no account, no analytics, no crash reporting, no network calls for data. The privacy page and the App Store label ("Data Not Collected") say so; change them together or not at all. Erase all data clears everything, including reminders and anything on the lock screen.
11. **Don't touch files outside your assignment.** No git commands that write unless asked.

## Tests

Run `make check` before handing back changes, and test at the cheapest boundary that can show the failure: persistence, scheduling, playback, a state machine. Every test names the failure it prevents and must fail if its guard is removed. Prefer behaviour, solvability, determinism, save recovery and async cancellation; don't assert TypeScript types, inventory counts, copied formulas or incidental node counts. Where today's behaviour is a known bug, a skipped test records the right behaviour until it's fixed.
