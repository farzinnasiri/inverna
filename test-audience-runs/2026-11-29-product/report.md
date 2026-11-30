# Test audience report: product validation, 2026-11-29

**SYNTHETIC HYPOTHESIS: not user validation.** 25 AI personas used the app once each. This finds where the product loses people and what they make of it; it can't show that it helps real people sleep.

**Verdict: the core works, the edges get in its way.** Everyone who reached the app found something to do; the moment that sold it was *Wind down + a scoreless game* (the screen warms, the sound fades, "a physical cue to stop"). What cost goodwill was almost all *extra asking*: the day check-in right after "Start winding down", tutorials, setup before value, and sound starting before they chose one. Nobody objected to the price, accounts or nagging; the skeptics liked the privacy and the one-time unlock.

| | |
|---|---|
| Target | Web build of `main` (uncommitted tree, 2026-11-29 ~19:00), static, served locally; viewport 390x844 @3x |
| Personas | 25: 5 segments x 5 people (`personas.md`), each an independent agent with its own fresh browser, given only `brief.md` |
| Models | 13 Gemini 4 Neon (medium), 12 GPT-6.1 Terra (high), every segment on both |
| Concurrency | rolling pool of 5; each agent closed its browser before the next started |
| Not testable here | sound (heard), haptics, Liquid Glass, Dynamic Island, notifications, purchase sheet, the real 11pm tiredness. Web build is unlocked, so free-tier locks were only seen by the one persona who used the dev preview switch |

## The journey (25 personas)

| Step | Reached |
|---|---|
| Onboarding done (or skipped through) | 25 |
| First game played | 24 (Kumiko 15, Hue 2, Settle 2, Pond 2, Nine 2, Cascade 1, Ember 1) |
| Tried a sound | 24 |
| Started a wind-down | 19 |
| Opened Settings | 17 |

Median 21 actions. Most left either **on the check-in sheet right after starting a wind-down** (they wanted to stop interacting) or **once a sound and timer were set**, which is the intended ending.

**Would they open it tomorrow night?** (their own words, hand-coded)
- **Yes / probably: 10** (S1a, S1c, S1e, S2b, S2d, S3a, S3c, S3e, S5a, S5c), all Gemini.
- **Maybe, with a condition: 13**, mostly "if I can hear the sound is good", "if it stops asking questions", "if I can get straight to a game".
- **No: 2.** S4a (audiobook listener: "no reason to replace a routine that works") and S4d (yoga instructor with an analog ritual: "a solution to a phone habit I don't have").

Scored with SSR (5 per segment, anchors in `panel.json`) the segments land at 3.2 to 3.5 with overlapping intervals: **the panel doesn't separate them.** The model does: every GPT persona answered "Maybe" with conditions, Gemini personas were warmer. Read the themes below (both models agree on them) rather than the scores.

## Who it's for

- **Works best:** people whose problem is *the phone itself*: the evening scroller (S1), the racing mind (S2), and the mobile gamer stuck on "one more round" (S1e: "Wind down plus a scoreless game like Pond broke the loop"). Kumiko worked as "something for the hands" for the racing minds (S2b, S2d: "interrupted the workday replay loop").
- **Works if you respect them:** the skeptics (S3) came back *because* there's no account, no subscription, no nagging, and a plain privacy policy. They're the most sensitive to overclaiming (see science, below).
- **Not for:** people who already have a working screen-free routine (S4a, S4d). That's a positioning boundary, not a bug; don't chase them.
- **Half-served:** irregular sleepers (S5). The on-demand Wind down button won them over ("a lifesaver for jet lag"), but the rest of the app speaks a normal-night language.

## Good (what to protect)

1. **Wind down is the product's best moment** (praised by more than half): concrete, visible (screen warms and dims), and it ends things. "The clearest reason to use this instead of Reels."
2. **Skip setup and no walls**: no account, no paywall ambush, no streaks. Named by nearly every skeptic and impatient persona.
3. **Kumiko, Pond, Settle, Nine as calm things to hold**: no timers, no lives, "You can put the phone down".
4. **The one-time unlock sheet** (seen by S3a via the dev preview): "Pay once, plays offline, no ads, no data collected, a plain Not now, zero guilt-tripping."
5. **The privacy policy and "This stays on your phone."**

## Bad and ugly (ranked by how many hit it, then how badly)

| # | Theme | Hit by | What they said |
|---|---|---|---|
| P1 | **The day check-in interrupts "Start winding down"** | 18 of 25, both models | "I'd just told it I want to sleep, not journal my feelings." It was the single most common quitting point. On first opening a game it also collided with the game's intro sheet (S5a), and for S5e it wouldn't dismiss at all. |
| P2 | **Too much before the first calm thing**: the "three signals" page, the bedtime wheel, and a 3-4 step tutorial on every first game ("Show me how" and "How to play" side by side) | 14 tutorial, 12 setup | "Homework at 11:40pm." Even after "Just play", 8 weren't sure what Kumiko wanted ("abstract lines didn't tell me what to do"). |
| P3 | **Sound starts before they chose one** | 10 | Ends onboarding with Theta rain already playing. Worried about a sleeping partner or baby. |
| P4 | **"Brown noise" is promised but not findable** | 9 | The App Store subtitle says "Brown Noise"; the Sounds page has 12 poetic names and plain brown noise is buried in Create. Two left for their own brown-noise app. Related: 10 said names like "Nocturne" or "Theta rain" don't say what they'll hear. |
| P5 | **Defaults look like decisions they made** | 6 | After Skip setup: "Bedtime is at 11:00 PM", "Fades out at 11:59". "I never chose that." S1c answered "2:00 AM" honestly and the app made 2am the *target*, the opposite of why she downloaded it. |
| P6 | **The app assumes a normal night** | 3 of 5 irregular sleepers | "See you tonight / Bedtime is at 8:00 AM"; adaptive light says "normal colours in the day"; one fixed window for a rotating schedule. |
| P7 | **The opener reads as judgment to some** | 7 | "Doomscrolling in bed again?" lands for scrollers (they laughed) but feels presumptuous to those who don't scroll. |
| P8 | **Brainwave language costs credibility with skeptics** | 5 | "Alpha-Theta border ~7.8 Hz", "θ 5.0 Hz" chip, Wikipedia links under "Read the science". "Roll your eyes past the brainwave marketing." The non-medical disclaimer was noticed and appreciated. |
| P9 | **Scores in a sleep app** | 3 | Cascade and Ember flash "New best" on move two. "Pokes the exact competitive itch I'm trying to avoid." |
| P10 | **14 games at once** | 5 | "A wall of 14 choices is another decision", even with two marked for tonight. |

## Bugs found on the way

Real (likely on iPhone too, verify):
- **Two sheets at once**: first opening a game while the check-in is due shows the game intro and the check-in together; the intro's Skip is unreachable (S5a, `shots/S5a-05.png`). S5e couldn't dismiss either (`shots/S5e-04.png`).
- **Two fade-out times** during a wind-down: Play said 8:28, Sounds said "end of my sleep time, 9:27" (S5a).
- **Sheets are hard to close**: no visible close button on Sound & light, Composer and New sound; the backdrop tap was intercepted (10 personas, web). Check on iPhone whether the grabber-swipe is the only obvious way out.
- **Pond shows Difficulty and Pictures/Endless** on its door, which confused 3 ("for an ambient koi pond?").
- Sound pill truncates "Hearth & drift" to "Hearth…"; card subtitles truncate ("moonlit gla…").
- Accessibility: switches report unchecked when on, the volume slider reports 50 while showing 85% (web semantics; check VoiceOver).

Web-build or dev-build only (not in the iPhone app):
- The top tab bar covers headers and the Sounds Sleep timer button (13 personas; the iPhone app's tab bar is at the bottom). Web layout is parked.
- "Preview free tier (Dev only)" switch is visible (11); it exists only in Dev and web builds.
- Black screen for ~3 s at launch before the welcome (3): web loading; native has the splash.
- Mind slider wouldn't move by drag or keys (2, Gemini): likely the web gesture, check native.

## Fix brief

Owner decisions first (product, not code):
1. **Check-in vs wind-down (P1).** Don't ask on "Start winding down". Options: ask from the Play hero earlier in the evening only, or offer it once as a quiet line ("Tell me about today?") that never opens a sheet on its own. Never stack it on a game's first door.
2. **Brown noise (P4).** Either a preset literally called "Brown noise" (and white/pink) on page one of Sounds, or change the subtitle. The subtitle is a promise people go looking for.
3. **First-run asks (P2).** Consider: first game opens straight into play with one inline hint, the full "Show me how" behind a ? button; merge "Show me how" and "How to play".
4. **Silent until chosen (P3)?** Keep rain through onboarding but fade it out at the end unless they tap it, or ask with one tap. (Your call: rain carrying through was a deliberate choice.)
5. **Bedtime wording (P5, P6).** Ask "When would you like to be asleep?" rather than "when do you fall asleep", label skipped defaults as defaults ("Bedtime 11:00 · change"), and use neutral words for non-night bedtimes ("See you at 8:00 AM").
6. **Science sheet (P8).** Lead with what the app does; keep frequencies and brainwave bands out of first-run screens and the Sounds chip.
7. **Scores (P9).** Hide "New best" during a wind-down, or in all games after the evening starts.

Code fixes (verify on iPhone first): the stacked sheets, the two fade-out times, Pond's door options, sheet close affordance, pill truncation, switch/slider accessibility values.

## Limits

Agents can't get sleepy or hear the sound, so "did it help me sleep" is unanswered; the sound was the most common "I'd have to hear it" condition for coming back. Synthetic users are more agreeable than people, which makes the bad and ugly the trustworthy part. The two models differed a lot in warmth; themes were kept only where both raised them.

## Next real step

Put TestFlight build in front of 5 to 8 people from segments S1 and S2 (scrollers and racing minds) for three nights, after fixing P1 to P4. Ask only: what did you do, when did you put the phone down, would you open it tonight. That answers the one thing this run can't: whether the sound and the wind-down actually help.

Files: `results/*.json` (each persona), `personas.md`, `brief.md`, `panel.json`, `shots/` (a few key screenshots; all 264 are in the run folder `/Users/farzin/.t3/scratch/2026-11-23-from-my-personal-experience-the-79fdcf71/ta-run/shots/`).
