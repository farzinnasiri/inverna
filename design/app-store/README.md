# App Store, version 1.0

Everything for Inverna's 1.0 App Store page: the files to upload, the scripts that make them, and the research behind them. Inverna is iPhone only (`supportsTablet: false`), so there are no iPad screenshots.

## What to upload

| App Store Connect slot | File | Status |
|---|---|---|
| iPhone 6.9" screenshots (1320×2868) | [`screenshots/out/inverna-1.png`](screenshots/out/) … `inverna-8.png` | Version 11, 2026-12-10: real night captures, "Made for you" on slide 4, naps and the nap alarm. |
| Product page header, video (3840×1646, 21:9) | [`header/header.mp4`](header/header.mp4) | Approved 2026-12-09. 20 s loop, 30 fps, H.264, BT.709, with the app's own sound (`header/sound/`). |
| Search results, video (2880×1920, 3:2) | [`search/search.mp4`](search/search.mp4) | Approved 2026-12-09. 10 s loop, 30 fps, H.264, muted. |
| App Review attachment, video | [`review-video/inverna-review-walkthrough-2026-12-12.mp4`](review-video/inverna-review-walkthrough-2026-12-12.mp4) | Uploaded 2026-12-12. Farzin's iPhone recording of a fresh install on build 10, 2:17, made smaller (886×1926, 30 fps, H.264). Only Apple sees it. |

Apple's sizes and rules for the header and search slots are on its [creative assets specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications/) page.

## Folders

| Folder | What's in it |
|---|---|
| [`screenshots/`](screenshots/README.md) | The 8 screenshots, `build.py` that renders them, and the raw phone captures, one folder per day. |
| [`header/`](header/notes.md) | The header video and its poster, `build.py` + `art.py` that draw it frame by frame, `phone.py` for a phone mock-up, and `notes.md` (the story, what's ported from the app, format, re-render commands). |
| [`search/`](search/README.md) | The search-result video, `build.py` that draws it (reusing the header's `art.py`). |
| [`review-video/`](review-video/) | The walkthrough video attached for App Review. |
| [`2026-12-12-submission/`](2026-12-12-submission/README.md) | A copy of everything in App Store Connect the day version 1.0 was made ready for review: text, media, settings, notes. A record, not for editing. |
| [`research/`](research/) | Dated studies, one folder each, with a `README.md` holding the conclusions. |

## Research so far

- [`research/2026-12-07-header-and-search/`](research/2026-12-07-header-and-search/README.md): 155 headers and 108 search-result assets from 1,364 App Store apps. Covers what Apple asks for, the patterns among strong apps, and what that means for Inverna.
- `test-audience-runs/2026-12-06-screenshots/` at the repo root: a simulated-audience panel run on screenshot version 8.

## Rules for every store asset

- **Voice:** the user's own words. Use the inner-voice lines in `DISTRIBUTION.md` §1b and avoid the words in `design/copy/VOICE.md`.
- **Real app, real phone:** iPhone captures only. Never the web build.
- **Mark paid content:** anything that needs Premium is marked (guideline 2.3.2).
- **Banned from store art:** prices, URLs, ©, awards or Apple recognitions, other platforms.
- **Files:** RGB, no alpha, sRGB profile embedded. Video in BT.709.
- **Heavy renders are memory-bounded:** the header's `render()` caps frames in flight and stops if memory runs low. An unbounded render once crashed the 16 GB Mac.
- **Improve, don't redo:** change what's there rather than starting again.
