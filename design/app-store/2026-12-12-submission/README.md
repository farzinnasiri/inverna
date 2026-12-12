# What's in App Store Connect for Inverna 1.0, 2026-12-12

A copy of everything set for version 1.0, taken the day it was made ready for App Review. It's a record: don't edit it. The files to change and render again are one folder up.

It was read back from App Store Connect, not from our own files. Every media file here is the one Apple has: the screenshots and the walkthrough match Apple's checksum, the header and search videos match its name and size (Apple gives no checksum for those).

## The page

| | |
|---|---|
| Version | 1.0, build 11 |
| Name | Inverna: Sleep Sounds & Games ([`text/name.txt`](text/name.txt)) |
| Subtitle | Play until you're sleepy ([`text/subtitle.txt`](text/subtitle.txt)) |
| Promotional text | [`text/promotional-text.txt`](text/promotional-text.txt) |
| Description | [`text/description.txt`](text/description.txt) |
| Keywords | [`text/keywords.txt`](text/keywords.txt) |
| Links | Site `https://inverna.app`, support `https://inverna.app/support`, privacy `https://inverna.app/privacy` |
| Language | English (U.S.) only |
| Screenshots, iPhone 6.9" | [`screenshots/`](screenshots/), 8, in this order |
| Product page header | [`header/header.mp4`](header/header.mp4) |
| Search results | [`search/search.mp4`](search/search.mp4) |

## Settings

| | |
|---|---|
| Category | Health & Fitness, then Games (Puzzle) |
| Price | Free |
| Where | 173 of 175 storefronts, and new ones as Apple adds them. Off in China and Vietnam. |
| Release | By hand, after approval |
| Age rating | 4+. Every answer is none or no, except "Health or wellness topics": yes. |
| Content rights | No third-party content |
| Copyright | 2026 Farzin Nasiri |
| License | Apple's standard one |
| Encryption | None that needs declaring (`ITSAppUsesNonExemptEncryption` is false in the app) |
| App privacy | Data Not Collected, published * |
| EU trader status | Not a trader * |
| Regulated medical device | No * |
| Agreements, tax and bank | Active * |
| Accessibility labels | A draft (dark interface, reduced motion). Not published, so the page doesn't show them. |

\* Read on the website. Apple's API doesn't give these, so there is no file for them.

## Inverna Premium

`com.oooflabs.inverna.unlock`, a one-time purchase: $6.99 in the US, with Family Sharing. It goes to review together with version 1.0. Its name, description, note and screenshot for App Review are in [`premium/`](premium/).

## For App Review

- [`app-review/notes.txt`](app-review/notes.txt): the notes.
- [`app-review/inverna-review-walkthrough-2026-12-12.mp4`](app-review/inverna-review-walkthrough-2026-12-12.mp4): the walkthrough, recorded on build 10.
- The contact person is set in App Store Connect. The details are left out because this repository is public.

## Raw answers

[`app-store-connect/`](app-store-connect/) has what Apple's API returned for each part, as JSON, with links and the contact details taken out. It includes every age rating answer (`app-info.json`) and every storefront (`territories.json`).
