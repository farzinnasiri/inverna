# Search-result asset

The 3:2 card App Store search shows beside other apps. It's always muted and it loops. People scroll past in a second or two, so the first frame is the hook, and Inverna answers by second 5.

**Apple's spec:** 3:2, 1920×1280 to 3840×2560. The art safe area is 2168×1030 at x 836, y 765 on a 3840×2560 canvas. Video runs at 30 or 60 fps, for 5–30 s, as .mov, .m4v or .mp4.

## The video

`search.mp4` is the file to upload: 2880×1920 (drawn at 3840×2560; H.264 at 3840×2560 needs level 6.0, which Apple hardware won't play), 30 fps, 10 s. `search-poster.png` is its first frame.

| Time (s) | Picture | Words |
|---|---|---|
| 0.0 | 3:07 AM, out of focus behind rain on the window, its warm light catching the drops. This is the poster. | Can't sleep? |
| 2.0 | A feed: a wall of posts tilted away into the dark, flicked up again and again, in cold light. | Can't stop scrolling? |
| 3.6 | The last flick dies, the light gathers and breathes out (the app's wave), and the wave clears the glass. | |
| 4.2 | Behind it, Pond at night: rain rings on the water, the moon's broken reflection, and the koi swimming a line of light that opens the buds as it passes. | INVERNA / **For busy minds that can't fall asleep.** |
| 8.4 | The words leave, the pond dims, and the rain and the clock come back. "Can't sleep?" is written again: the frame the video opens on. | |

**How it's made:**
- **The words:** the problem is said in the user's own voice, then answered once. A small gold INVERNA sits over the answer line (Farzin's line, 2026-12-09). Lines are written the way onboarding writes them, and each leaves before the next is written.
- **One picture for the answer:** Pond, drawn with the game's own code ported from `src/ui/rn/games/pond` (the water shader, koi, lily pads, stones, leaves, reeds, buds and blossoms, in the app's colours) at 6.2 px per app point. The rain on the water is the rain sound. The water is lifted a little from the app's near-black so it reads in a small card. Not a screenshot: the first screenshots already follow the video in search.
- **The feed:** made-up posts (photos as shapes, no real apps or people) on a plane in perspective, blurred along the scroll and graded cold.
- **The drawing:** the header's code (`../header/art.py`) gives the rain on the glass, the ink and the breath and wave.

## Re-render

```
uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py                 # search.mp4 + poster
uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py --stills 0,1.2,2.7,3.45,4.5,5.2,8.0,9.6
```

The render is memory-bounded in the same way as the header's.
