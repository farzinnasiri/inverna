# Design language — "Low Light"

**A phone that is already half asleep.** True black ground, quiet warm greys,
one antique brass accent used sparingly, flat matte surfaces, one typeface, and
every primary screen fits in one viewport with zero scroll.

## Principles

1. **Darkness is the material.** True `#000000` ground (OLED pixels off). Light
   only where there is information, dimmer than you think.
2. **One accent, rarely.** Antique brass (`#C2A15F`) marks at most one element per
   screen at rest. Most screens use no accent at all.
3. **Flat and precise.** Surfaces step by value (`bg → surface1 → surface2 →
   surface3`), edges are 1px hairlines. Zero UI gradients, zero bevels, zero
   Y-offset drop shadows, zero glows.
4. **The object is the title.** No screen titles, subtitles, essays, or hints.
   The bedtime clock, the sound orb, and the game tiles name themselves.
5. **One viewport.** No primary screen scrolls at 390×844.

## Colour

| Token | Value | Use |
|---|---|---|
| `--c-bg` | `#000000` | App ground, game ground |
| `--c-surface-1` | `#0E0D0C` | Sheets, sound orb ground, board wells |
| `--c-surface-2` | `#171614` | Tiles, controls at rest |
| `--c-surface-3` | `#22201D` | Selected/pressed states, fader tracks |
| `--c-line` | `rgb(232 224 212 / 0.08)` | Hairlines, tile borders |
| `--c-line-strong` | `rgb(232 224 212 / 0.14)` | Island edge, sheet top border |
| `--c-ink` | `#DAD4CB` | Primary text (warm stone, not white) |
| `--c-ink-2` | `#A8A198` | Secondary text, icons |
| `--c-ink-3` | `#7A746D` | Labels (≥13px/500) |
| `--c-ink-4` | `#4A4642` | Disabled, inactive strokes, grid dots |
| `--c-accent` | `#C2A15F` | Antique brass (at most one per screen) |
| `--c-accent-ink` | `#14110D` | Text on accent |
| `--c-accent-dim` | `#7D6A51` | Horizon disc, session rim arc |
| `--c-accent-wash` | `rgb(196 165 124 / 0.12)` | Soft brass behind a live icon |

**Light & colour:** Warmth shifts ink, accent, and piece tokens in OKLab via
`applyTokens({ warmth })`, and a multiply layer over the whole app takes blue
(and some green) out of every pixel, like Night Shift. Multiply leaves black
`#000000`, so nothing turns muddy. Dimming is a plain `#000000` layer. Both
follow Adaptive light & colour (`adaptiveFilter` in `core/night.ts`) unless
the person sets the sliders by hand. On iPhone, a higher system brightness
eases the scheduled veil while retaining the same warmth. A wind down still applies
its own dimming.

**Dusk stones (`--p-*`):** Matte, low-chroma (`<= 0.07` OKLCH), zero blue:
`clay #A6705B · ochre #B48F5E · straw #CBBA8F · sage #8B9372 · rosewood #9E6866 · stone #8A817A · bone #DCD2C2`.

## Glass and selection

Surfaces are Liquid Glass (`GlassSurface`). When something is selected,
chosen, suggested or is the main action, the glass itself turns warm: a brass
tint inside the glass (`GLASS_TINT` in `Glass.tsx`; `accent` on a surface does
it), with the same thin edge as every other surface. Never draw an outline or
glow around glass to mark a state: it stops reading as glass. Shades can differ
(selected, primary, suggested); the treatment doesn't. Primary and quiet
`Button`s are glass too. A control that switches something on (the sound
pill on Play) is warm only while it's on, never to look important at rest.
The bedtime bar on Play is never warm: getting ready is a state of the
evening, not a selection. When getting ready counts (from 90 minutes before
the wind-down window, and once bedtime has passed) it fills with moonlight and
says how long until bed ("Get ready for bed · 43 min"), and one soft light
crosses it when the app opens. It never pulses or loops; with Reduce Motion
the moonlight alone says it. The nap, the alarm and "Back to sleep" stay plain.

Sleep has its own light: **moonlight**, a dim cool blue (`GLASS_TINT.moon`,
`MOON_INK` in `SleepMoon.tsx`), never brass and never the paywall's indigo.
It means the way to sleep. The moon by Back opens into it when it asks
"Sleepy? Let's sleep.", the sleep sheet's moon fills with it through the
breath, and Play's bedtime bar wears it when getting ready counts. It's quiet company at
1 AM, not an alert: nothing bright.

The sleep prompt is the one surface that isn't brass: when a game's moon opens
into "Sleepy? Let's sleep." it fills with a dim, cool moonlight (`SleepMoon`).
It isn't a selection or a reward, just quiet company at 1 AM, so it stays
dark and soft, and nothing but the way to sleep uses that tint.
With a play timer running, a thin ring of the same moon ink (55%) fills around
the moon from the top, clockwise; nothing counts down in numbers.

Every sheet (`Sheet` in `controls.tsx`) has the same top strip: the handle to
drag it away and a round close button on the right, with its own height so the
sheet's content starts below it. Sheets don't draw their own close button.

When a screen that stays put changes state (Play when getting ready starts or
stops), nothing below the change moves: slots keep one height, and what's in
them fades out and the new content fades in (`FadeSwap` in `motion.tsx`).

**Hold menus.** Where holding a control saves a trip (a quick choice that
would otherwise take a sheet or another tab), it opens iOS's own menu out of
the control: `HoldMenu` (Expo UI's SwiftUI `Menu` with a primary action), so
it morphs out of the glass as Photos' buttons do, and a tap still does what it
did. The control is drawn in React Native and never touched; the menu takes
the touch. A menu opens from the control's exact outline only when the glass
is iOS's own button's, so a control on its own glass passes `glass` and leaves
drawing it to `HoldMenu`. Use it sparingly: the sound timer, switching sounds, a sound's
Fine-tune and Pin. Play's games keep their own hold (their card).

## Games: light on ink

Every game is drawn in one material (`src/ui/rn/games/material.ts`, its board
in `games/Board.tsx`):

- **Board.** Black with a hairline edge (`Board`), never a glass bezel. A
  solved board's edge turns brass. Grid lines, court markings, empty slots and
  ghosts are structure: thin (`LINE.structure`) and faint.
- **Pieces.** A piece is a stone you can see into: a see-through tint of its
  colour with a thin edge of the same colour (`stoneLook`, or `stoneView` for
  plain views). No gradients, sheen, bevels, pips or marks in the middle;
  depth comes from brightness alone. Colours are the warmed piece tokens, so
  every game warms with the night light.
- **Light is what happens.** A piece in your hand is `active` (a little
  brighter); a clear, a merge or a hit is `lit` for a moment (the warm ink for
  its edge, `LINE.energy`) and goes out. A light that's on, as in Dim, is
  rings of brass, not a solid dot.
- **Widths are points.** A game drawing in its own viewBox converts with
  `inUnits`, so a line is as thick in one game as in the next.

Hue keeps solid tiles: matching exact colours is the game. Controls under a
board are flat too: a row of round hairline keys on black (Settle), the one
decisive key with a brass edge.

## Typography

One UI family: **SF Pro** on Apple devices, **Inter Variable** elsewhere. No
serif. Six strict classes:

- `.t-hero` — 64/1.0, weight 200, `-0.03em`, `tnum` (time only)
- `.t-title` — 22/1.2, weight 600, `-0.015em` (sheet titles, onboarding questions)
- `.t-headline` — 16/1.3, weight 500, `-0.005em` (names, row labels)
- `.t-body` — 15/1.4, weight 400, `ink2` (at most one supporting line)
- `.t-label` — 13/1.25, weight 500, `ink3`, sentence case (never uppercase)
- `.t-kicker` — 11.5–13, weight 600, letter-spacing ~1.1, uppercase. Only a
  short tag above a name ("Tonight", a game's kind, "Made by you"); never a
  sentence or a button.

**Text size.** Text follows the system size up to the first accessibility size
(1.6×, `MAX_FONT_SCALE` in `src/ui/rn/Text.tsx`); always import `Text`,
`TextInput` and `AnimatedText` from there, never Reanimated's `Animated.Text`
(lint enforces both). Layouts hold that size: heights are floors
(`minHeight`), not fixed; labels wrap; names in a grid sized to the screen
(Play's tiles, Sounds' cards) shrink to fit rather than end in "…". The time
wheel's digits (28pt) and Play's sound pill stop at 1.25×; Play's big line,
display text at 54pt, doesn't grow.

## Copy rules

1. One label per control — no hints under labels.
2. Never echo a value already shown by a control.
3. No counts, vanity badges, greetings, or periods on single-line UI text.
4. No new UI text without removing some.

## Haptics

Haptics confirm, they never decorate. They are for three things only: a value
that steps under your finger, something you did in a game, and the few actions
that change your night. Everything else is silent, as on iOS itself: buttons,
tabs, opening a sheet, moving between screens. Nothing you didn't cause is
felt: a brick breaking on its own, the far paddle in Rally, a wind down ending
by itself. Nothing in Inverna is a failure, so there is no warning or error buzz,
and nothing heavier than one medium tap.

There are five events (`feel(...)` in the app, `haptic(...)` in games), each
with one meaning everywhere. `tick` (the iOS selection tick) is a value
stepping: a wheel row, a slider detent, a segment, a toggle, a page of
onboarding, selecting a cell. `settle` (a soft tap) is something coming to rest
under your touch: a piece placed, the ball off your paddle, a long press
caught. `reward` (a light tap) is a small moment you earned: a line cleared, a
pair found, a lotus opened. `complete` (the success pattern) is a puzzle
solved, once per round. `commit` (a medium tap) is starting or ending a wind
down, putting the phone down, finishing onboarding or erasing everything. In
games each haptic goes with its sound cue (`tap` → `tick`, `place` →
`settle`, `clear` → `reward`, `chime` → `complete`; `undo` is never felt).
The breath (pull any tab past its top): nothing while pulling (ticks on the
way down came as a burst that changed with the speed of the pull); `settle`
at the mark; `tick` on each count of the five; `commit` when it's
time to let go, the one moment the pull builds to; and `complete` for a full
breath let out (`settle` for one let out early). Play's invitation to try it is
never felt: nothing they didn't do.

`Segmented`, `Toggle`, `PillSlider` and `TimeWheel` already tick, so don't add
another in their `onChange`. A slider ticks where its word changes (`ticks` on
`PillSlider`: "Quiet" to "A little busy", 20 to 25 minutes); a slider of an
amount (volume, a percentage) has no steps, so it ticks only as it reaches
either end. A picture that moves with a slider (the bedtime sheet's) ticks
at the same places. A button that opens something, even the Premium sheet, is
silent, and so are play, save, reset and the buttons in offer sheets: none of
them is a value stepping or an action that changes the night. A pin on or off
is a toggle (`tick`); a long press caught is `settle` (a hold menu's opening is iOS's own, so add nothing). Dragging onto a place that holds you (the sound map's Suggested) is `settle`; a hold that counts out its seconds (erasing) ticks each second and `commit`s when full. Something that moves on
its own (a drop landing in onboarding) is heard, not felt. A gate (`core/hapticGate.ts`) drops repeats of the
same event that come too fast and doubles from one action, but always lets a
heavier event through, so a solve on the last move is still felt. Haptics are
always optional: Settings → Haptics turns them off, and nothing may depend on
them alone.

**The one exception: the welcome.** Onboarding's welcome and the way into
the app have haptics of their own (`feelMoment` and `feelSlowingHeartbeat` in
`src/ui/onboardingFeel.ts`), using Apple's Core Haptics
(`modules/inverna-core-haptics`) on iPhone with the five-event phrases as
fallback: a soft heartbeat as the welcome opens, a warm swell as the screen
warms, and a long breath let out on the pull and as Play opens. Settings → Haptics still turns all of it off. Every question page
after them follows the rules above, and nothing outside onboarding may use
these instruments.
