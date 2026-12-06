# Report: App Store screenshots (A8), 2026-12-06

**SYNTHETIC HYPOTHESIS: not user validation.** 24 synthetic respondents, one per agent: 8 segments × 3 models (Gemini 4 Neon, Claude Sonnet 5.5, GPT-6.2 Sol, all at medium). Each saw only `brief.md`, its own card (`personas.md`) and the images in `shots/`. Answers are in `results/`.

Material: the A8 set (review-8), with the search mock-up re-rendered under the name "Inverna: Sleep Sounds & Games". The captures still show padlocks and a locked Save button, because they come from a free-tier build.

Retries: 7C and 8C hit the Kia Codex usage limit and were rerun on the Farzin and Zahra subs. 6S, 7S and 8S hit the weekly limit on Farzin's Claude account and were rerun on Maryam's. The briefs and cards were unchanged.

## Verdict

The search result works for people who recognise the first line, and fails for people who searched for one plain thing (brown noise, sudoku, a night light, insomnia) and don't see it. On the full page, almost every respondent gets stuck on the same question: **what is free, and what does it cost?** The padlocks in the captures make this worse. Slide 7 (no subscription, no ads, offline) is the strongest slide, and it sits too late.

## What they decided (coded from their own words)

| | Yes / probably | Maybe | No |
|---|---|---|---|
| Tap from search | 15 | – | 9 |
| Download tonight | 11 | 6 | 7 |

- **The 9 who didn't tap** all searched for one specific thing they didn't see in the first three slides: plain noise without loops (3C), brown noise (3G), insomnia (4C), "no subscription" (4G), offline puzzles (5C), sudoku (5G), daytime sleep (6C), a night light (6G), white noise (8G).
- **By model:** Sonnet tapped 8 of 8 but mostly said "maybe" to downloading. Gemini tapped 3 of 8, the harshest at the search stage. Sol tapped 4 of 8 and gave the shortest, most concrete answers.
- **SSR scores** (`panel-tap.json`, `panel-download.json`; anchors written for "tap" and "download tonight"; embedding model all-MiniLM-L6-v2): expected tap 3.27–3.41, download 3.37–3.47, with every model's interval overlapping. With one variant there's nothing to rank, and the scores don't separate anything, so treat them as a baseline for the next version, not a result.

## Weakest and strongest slides

| Slide | Weakest | Strongest |
|---|---|---|
| 2 orbs | 3 | – |
| 3 games | 3 | 1 |
| 4 Composer | 1 | 3 |
| 5 night light | 8 | – |
| 6 wind down | – | 6 |
| 7 pay once | – | 14 |
| 8 founder | 9 | – |

## Objections, by how many raised them

1. **What's free, and the price (about 22/24).** Padlocks on Hearth & drift, Create, Save as new and most of the games grid; "Start free" doesn't say what's free; "Pay once" has no price. Quotes: "make the 'Free' tier look really stingy" (1G); "I can't tell whether playing a basic rain sound with the phone locked is part of the free version" (4C); "I'd drop it if I had to pay before I could try a sound that runs all night" (8C).
2. **Slide 7 is too late (about 12).** Respondents want "No subscription · No ads · Works offline" in the first three slides, where search shows it. "Burying it on slide 7 is baffling" (4G).
3. **"Lots of classic games" misleads (about 20 list it as filler).** People expect games they'd recognise, then see Kumiko, Pond and Hue. "Undersells what looks original" (7S); "where's the match-3?" (5S); "None of these look like sudoku" (5G).
4. **The game slides are too dark, small and cropped to read (about 15).** No one can tell how Kumiko plays. Several ask for one big game shown mid-play, with a one-line rule.
5. **The night light slide doesn't show the change (about 16).** Day, Evening and Bedtime look the same. Several ask whether it dims the whole phone or only the app (1C, 2C, 3C, 4C, 5C, 7C, 8C). Three say iOS already has Night Shift. 6G searched "night light" and expected a lamp.
6. **Sound names confuse (about 14).** Theta rain, Deep delta, Lunar tide, Hearth & drift, Nocturne, "δ Asleep". Theta and Delta read as "pseudo-scientific" (4S, 2G). People want the plain words: rain, ocean, fire, piano.
7. **Noise seekers see only music (about 8).** Slide 2 shows piano, chimes and cello, and people who want steady noise worry about melody and loop points (2G, 3C, 3G, 6C, 8G). Plain brown or white noise first appears on slide 4.
8. **Slide 8 is an end card (9 weakest).** People find it human, but it tells them nothing. 3S and 4S also read "one person" as a risk that the app gets abandoned.
9. **Slide 2's orbs are decoration (about 8).** "Stock/AI glowing-orb wellness art" (7G), "mood art" (2S). 7G calls the whole wrapper (orbs and gold swoosh) a "generic wellness template" that hides the craft of the games.
10. **The Composer looks like work (about 8).** "An audio-engineer screen" (1S), "homework" (2C).
11. **Games in a sleep app (about 6).** Respondents worry the games keep them on the phone longer (1S, 2S, 4C, 6S, 8S).

## What landed

- **"Tired, but your head won't switch off?"**: the line most often quoted as the reason to tap (1S, 2S, 2G, 5S, 8S, 1C, 2C).
- **"Your sound keeps playing after the screen goes off"** (slide 6): the most useful promise for sound users, and the strongest slide for 6.
- **Slide 7's list** is trusted and readable.
- **The games look original and calm**, not match-3 (1S, 7G, 7S), but only when respondents can see them.

## Suggestions to weigh (not decided)

- Recapture with the unlocked (Premium) build so no padlocks show. That removes the biggest stopper caused by the captures themselves.
- Move the slide 7 message into the first three slides, for example as a line or a strip on slide 1 or 2.
- Say what's free in a way that won't go stale when the free set changes, for example "Start free. One price unlocks everything." The tension: people want the price and what's free, and the free set may change.
- Replace "Lots of classic games" with something true of what's shown, and show one game big and mid-play, with its rule.
- Night light: show a whole phone going warm and dim, or a stronger before/after, and say it's the app's screen.
- Show plain names next to the sound names, and put steady noise (rain or brown noise) where search can see it.
- Slide 8: cut it or merge it into another slide; use the space for a game or the free list.

## Limits

This is a synthetic panel: it shows relative reactions and objections, not real demand. Synthetic respondents tend to be flatter and more polite than people. One respondent per model and segment, so the segment differences are only hypotheses about who to recruit. Several personas searched for things Inverna doesn't claim to be (a lamp, sudoku), which makes them harsh by design. The smallest real test is to put the next version of slides 1–3 in front of 5 people in the target audience and ask "what does it do, and would you tap it?"
