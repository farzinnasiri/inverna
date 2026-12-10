# App Store screenshots

Inverna's App Store screenshots: 8 slides for iPhone 6.9" (1320×2868), designed as one panorama so they read as a single strip in the store. This is version 11 (2026-12-10): version 10's design, agreed with Farzin on 2026-12-07, with real night-time captures in place of the stand-ins, slide 4 turned into "Made for you" (Help me pick a sound and Take a nap, with adaptive light in its line), the nap on slide 7, new sounds on slide 5, and the nap alarm in slide 8's Premium list. Slide 6 shows the Composer with its separate Noise section. Nothing here has been uploaded to App Store Connect yet.

The finished slides are in `out/`: `inverna-1.png` to `inverna-8.png`. Also in `out/`:
- `inverna.png`: the whole strip.
- `inverna_prev.png`: a side-by-side preview.
- `inverna_search.png`: a mock of the App Store search row.

## The slides

| # | Title (white, then **gold**) | Shows |
|---|---|---|
| 1 | Tired, but your head **won't switch off?** | Answer line, the four promises (No ads, Pay once, Plays offline, No data collected), Sounds and Lanterns |
| 2 | Sounds that carry you **off to sleep.** | The ribbon splits into the Composer's nine sound rows, then braids into the Theta rain orb |
| 3 | Play yourself **to sleep.** | Kumiko, Pond, and Lanterns (marked Premium) |
| 4 | What do you need tonight? **Inverna asks how you feel.** | "Made for you": Help me pick a sound ("How busy is your mind?", Very busy) and Take a nap ("How long do you want to rest?", 80 min). Adaptive light is in the line under the title. The nap's alarm is marked "Alarm with Premium" |
| 5 | Can't sleep in silence? **Pick a sound for tonight.** | Hearth & drift in the middle; Help me pick a sound's "Sounds for you" on the left and Your mix (purple) on the right, for colour (marked With Premium) |
| 6 | Make a sleep sound **just for you.** | The Composer, with strands running from the ribbon into its sliders |
| 7 | How is it 1 AM already? **Inverna keeps track for you.** | Three phones: Lanterns asking "Sleepy? Let's sleep." (marked Premium), the bedtime sheet's "How sleepy are you?", and the nap sheet's "How long do you want to rest?" (30 min, wake-up alarm on). Below, four things Inverna does for you; the nap row says the alarm is Premium |
| 8 | Start free. **Pay once, keep it for life.** | Free and Premium (Premium ends with the paywall's "An alarm to end your nap"), and "Made with ❤️ by someone who couldn't sleep either." |

## Rules these slides follow

Each rule was learned the hard way. Keep to them when you change anything.

- **Real iPhone captures only.** Never use the web build: it puts the tab bar at the top and has no Liquid Glass.
- **Each title is two lines.** The white line is what the person is thinking, in their words. The gold line is Inverna's answer. The lines come from the inner-voice section in `DISTRIBUTION.md` §1b.
- **Each promise appears once in the whole set.** No ads, pay once, offline and privacy are on slide 1 only.
- **Write for someone who has never opened the app.** Don't use the app's own terms for its features. The Premium list uses the Premium sheet's lines, and "Customize" stands in for the sheet's "Choose".
- **Mark paid things.** Anything shown that needs Premium carries a tag (Apple guideline 2.3.2).
- **Every claim must be true in the shipped app.** Avoid the words in `design/copy/VOICE.md`. Never use "calm", "quiet" or "quieter" about games. Don't use specifics that will change, such as "an hour before bed".
- **The ribbon crosses every seam at a crest.** That keeps it level across the gap between screenshots in the store, so it lines up on both sides. It never crosses a title.
- **Improve what's there; don't rebuild it.**
- **Colour is sRGB end to end.** iOS tags vivid captures (the sound orbs) Display P3. `prep_iphone.py` converts those to sRGB rather than dropping the tag, and the slides are saved as RGB with no alpha and an sRGB profile, which is what App Store Connect expects.

## Build

These need macOS with SF Pro (the system font), Python with Pillow and numpy, and Playwright's headless Chrome. To use another Chrome binary, set `CHROME`.

```sh
uv run --with pillow --with numpy python prep_iphone.py captures/2026-12-07-iphone screens   # status bar → 9:41, full signal and battery
# new captures and screens: lossless recompression, keeps the colour profile (about 40% smaller)
uv run --with pyoxipng python -c "import oxipng,sys; [oxipng.optimize(f, level=4, strip=oxipng.StripChunks.safe()) for f in sys.argv[1:]]" captures/<day>/*.png screens/p7-*.png
uv run --with pillow --with numpy python background.py   # background.png from scenes/ (only if the order changes)
uv run --with pillow python build.py                     # → out/
```

## Files

| File | What it does |
|---|---|
| `build.py` | Lays out the slides and draws the ribbon, the sound rows and the Composer strands. |
| `lib.py` | Phone frame, text helpers, Chrome rendering, previews. |
| `prep_iphone.py` | Cleans the status bar of 1206×2622 iPhone captures, including ones with Inverna's live activity in the Dynamic Island. |
| `background.py` | Builds `background.png` from the app's own sound scenes in `scenes/`, cross-faded at each seam. |
| `captures/` | Raw phone screenshots, one folder per day (see `captures/README.md`). Take new ones when the app's look changes. |
| `screens/` | The prepared screens `build.py` uses. |
| `icons.json`, `frame-deepblue.png` | Lucide icon paths and the iPhone frame. |

The audience panel run on version 8 is in `test-audience-runs/2026-12-06-screenshots/` at the repo root.
