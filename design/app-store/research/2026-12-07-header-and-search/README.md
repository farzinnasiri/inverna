# Header and search-result assets: research (2026-12-07)

This is what other apps put in the two creative-asset slots iOS 27 added to the App Store:
- **Header:** 21:9, shown above the app's icon and name on its product page.
- **Search result:** 3:2, shown in place of the screenshot row in search results.

It was collected to decide what Inverna should put in both slots.

## How it was collected

- **Search:** 1,364 apps from the US App Store web search, using about 230 search terms. The terms cover three areas: sleep and wellness, relaxing and puzzle games, and well-regarded apps and games in other categories (Editors' Choice and the like).
- **Where the data comes from:** the web store's page data marks these assets directly:
  - Search result: the `alignedRegionArtwork` / `alignedRegionVideo` fields on each search result.
  - Header: the `uber` object on each product page.
- **Result:** 155 headers and 108 search-result assets, 43 of them videos. 47 apps have both. 20 of the headers come from Editors' Choice apps. About 12% of the apps crawled had a header so far.

| | Headers | Search results |
|---|---|---|
| Sleep and wellness | 63 (11 video) | 34 (6 video) |
| Relaxing and puzzle games | 27 | 17 (3 video) |
| High-quality apps and games | 65 (11 video) | 57 (12 video) |

The groups are based on the search term each app was found with, so they are approximate. "Tide – Offline Tide Times" landed in sleep and wellness, for example.

## Files

| Path | What it is |
|---|---|
| `best-headers.jpg`, `best-search.jpg` | The examples the findings below point to. Start here. |
| `sheet-header-NN.jpg`, `sheet-search-NN.jpg` | Every asset on labelled contact sheets. `H` = header, `S` = search result, ★EC = Editors' Choice, VID = video with its length. |
| `header/`, `search/` | Each asset at 1280 px wide, as JPEG. For a video, this is its poster frame. |
| `video-frames/` | Six frames across each video's loop. The videos themselves were not kept. |
| `sheet-videos-1.jpg`, `sheet-videos-2.jpg` | Frame strips of the most relevant videos. |
| `our-first-drafts/` | Inverna's first header and search drafts, made by Gemini, Sol and Claude 2 from one brief. Farzin rejected them: "directionally good, but a person wouldn't be convinced to open them." |
| `index.json` | One row per asset: code, app, Apple id, file, search term, Editors' Choice flag, rating count, video length. |

To redo this research, read the same fields from the web store's page data. The search page is `https://apps.apple.com/us/iphone/search?term=…` and the product page is `https://apps.apple.com/us/app/id<id>`.

## What Apple says

These quotes come from WWDC26 session 205 and Apple's asset best practices page.

- **Header:** "express your visual identity or brand". Focus on "a single, clear idea" for "a first-time visitor".
- **Search result:** "clearly communicate your app's core value". "State the obvious", and "showcase the firsthand experience".
- **Text:** use a short phrase that "enhances your visual rather than describes it".
- **Video:** loops, and the poster frame must work on its own. Start strong, and avoid quick cuts. Search-result video is always muted. Third-party guides say header video starts muted and the viewer can turn the sound on. Apple's spec page wasn't read, so this is unconfirmed.
- **Performance:** no source has measured what either slot does for conversion yet.

## What the headers show

1. **Most are a brand moment with few or no words.** The best headers, especially from Editors' Choice apps, are a mark on a scene or a scene alone:
   - mark on a scene: Breethe (H3), BetterSleep (H9), Flighty (H98), Things (H105), Darkroom (H104);
   - scene alone: Endel (H1), Portal (H2), Airbnb (H94), AllTrails (H93), Obscura (H108);
   - games show their world and nothing else: Tsuki (H68), A Little to the Left (H67), Good Coffee (H66), Cats & Soup (H71).

   The app's name sits right below the header, so a slogan there repeats it.
2. **Few headers use a line of text, and they're mostly small apps.** When one works, it is the problem in the user's own words:
   - "No buttons. Just sleep." (AutoSleep, H11)
   - "2:47 AM" (Just Let Me Sleep, H14)
   - "Plan your evening. Sleep more easily." (Nocala, H16)
3. **Phone screens in the header don't work.** At 21:9, and cropped on a phone, the UI turns into noise (Murmo H37, Hypnova H52, Streaks H106).
4. **Video headers are almost all slow ambient loops:**
   - stars twinkling over a logo (Breethe);
   - a drifting gradient (TIDE, H6);
   - a slow pan across a content wall (White Noise Deep Sleep H8, Slumber H17);
   - sky colour cycling (byAir, H140).

   A few are quick logo reveals whose first frame is blank (Calm Health, SnoreLab, DailyBean), which leaves a weak poster frame. Only SoundCloud (H92) uses cuts, and it is a music brand.
5. **The sleep category looks alike.** Navy, a starry night, a moon or a sleeping woman appear in BetterSleep, Breethe, Sleep Tracker, SLEEP by Max Richter, Deep Sleep Hypnosis and Sleep Cycle. Endel (H1) is the exception: white line art of a waveform through a head, on black. It is the closest thing to Inverna's ribbon, and it is Editors' Choice.

## What the search results show

1. **Search is where an app persuades, and the strong ones pair a promise with proof.** In search, the card sits next to competitors. The best ones put a short promise beside real UI:
   - Tiimo (S57): "Turn a busy mind into a doable day."
   - Haven (S51): "Stress relief in seconds", plus "No ads, no tracking, works offline".
   - Relive (S55), MyFitnessPal (S59), Priceline (S60), NYT Games (S53).
2. **A problem hook alone can work, if it is sharp.** Just Let Me Sleep (S6) shows "2:47 AM / Awake again? Start here." It is the sleep-category card closest to Inverna's inner-voice titles.
3. **Video works in search when it tells a short story:**
   - Sleep Cycle (S9) runs six cards over 20 s, each one headline plus one visual: "Wind down with sounds." → "Records while you sleep." → "Smart alarm wakes you gently." → "Hear your sleep." → "See your sleep patterns." → "Understand your nights." It is the best card in the set.
   - Zero (S66) cycles a single line: "It's a beautiful day to fast / to nail your protein / to stay hydrated …".
4. **Reusing the header in search wastes the slot.** White Noise (S5), Calm Health (S8) and Pure Nature (S10) put a logo or scene next to the app name, so the card tells the searcher nothing new.
5. **Games use key art,** characters and logo. None of the games found show sounds or sleep, and none of the sleep apps show games. Inverna is alone in pairing the two.

What this means for Inverna is kept apart, in [`CONCLUSIONS.md`](CONCLUSIONS.md), so the findings above can be read on their own.
