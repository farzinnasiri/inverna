# Product-page header (2026-12-09)

One 20-second loop, built on round 2's "breath" with Farzin's changes. `header.mp4` is the file to upload, and `header-poster.png` is its first frame. To review it on a phone, run `phone.py`: it writes `phone-header.mp4` (the header on a 393 pt iPhone, with the status bar, island, back and share drawn over it) and `island-check.png`. Both are review aids, ignored by git.

## The story

| Time (s) | What happens |
|---|---|
| 0.0 | Rain on black glass. **"Can’t sleep?"** shows; this is the poster frame. |
| 2.4 | It lifts away, and **"Can’t stop scrolling?"** is written in its place, in the same style, word by word, as onboarding writes its lines. |
| 5.4 | The line leaves, and a soft light gathers at the Dynamic Island's lower edge, with three slow beats. |
| 8.0 | The breath out: a wave of light leaves the island, and the world fades up behind it one layer at a time over about 3 s: the scene pillars first, then the orb's glass (settling from 94% size), its rings and the ribbon, then its glyph. The orb plays until 14.0. |
| 14.0 | The ribbon draws into the orb. The orb's three rings tighten into the three cut-outs of the Inverna mark, and the glass fills with ivory light. |
| 16.0 | The world dims around the mark, which stays lit. |
| 16.9 | The mark gives its light back: its cut-outs fill with light, it softens into a ball of light, and the light rises into the island, which glows once as it takes it. The opening's light in reverse. Black glass and rain again. |
| 19.0 | "Can’t sleep?" is written again, the same way the second line was. The loop closes on the frame it opened with. |

Both lines are the person's own thoughts (DISTRIBUTION.md §1b), and only one shows at a time. No line speaks for Inverna; the light and the mark answer.

## Taken from the app, not imitated

- **Orb:** a port of `LensLightCanvas.tsx`: the same three tilted rings with their depth gradient, the brass core, the scene's colour pooling low, and the rim lit from the top right. The glass bends what's behind it, most near the rim, and reads darker inside, like thick glass.
- **Ribbon:** `RibbonCanvas.tsx`'s five strands, brass at the heart. It draws into the orb before the mark forms, so the mark's cut-outs show quiet dark glass.
- **Colour:** nothing behind the glass until the breath out. The words sit on black glass and rain.
- **Words:** onboarding's ink (`WelcomeArc.tsx`). The pen moves at 21 characters a second, and each word fades up and rises 3 pt as the pen passes. The outgoing line lifts 8 pt over 480 ms.
- **Breath and wave:** the app's own SkSL, `breathLight()` from `fieldShader.ts`, with the wave timing from `sim.ts`.
  - **The origin:** the light starts at the island's lower edge, 48 pt down, as `breathOrigin` places it. Under the assumed crop that is y 192 on the canvas: y 201 on a 393 pt iPhone and y 180 on a 440 pt Pro Max.
  - **Left out:** the app's slow rays and streak. On a 21:9 header they read as a camera flare.
- **Drops:** round 2's "through the window" rain: 760 beads and 24 runners, with shorter trails.
- **Pillars:** the app's scene renders.
  - Orange hearth sits left of the orb, sea-green cove sits right, and rain sits behind it.
  - A grey opening (an image filter) takes out the art's fine arcs and strands, so only the broad glows remain.

## Audit (GPT-6.2 Astra, 2026-12-09)

**Taken:**
- one line at a time, in one style, inked as onboarding does;
- the light moved up to the island's edge, without the rays and streak;
- the ribbon withdraws before the mark forms;
- the mark stays whole through its exit (Farzin rejected both an eye-close and a shrinking, fading mark under the invitation ring; it now turns into light and rises into the island, and only ever gets brighter and softer, never see-through);
- the orb gets more time (Farzin's call later: 20 s rather than 16, and the pulse kept slow);
- the colour fix: RGB is now converted with the BT.709 matrix, and primaries, transfer and matrix are tagged.

**Not taken:**
- Dropping the orange and green pillars: Farzin asked for them.
- Removing the rain runners: Farzin likes how the drops move.

**Open:** the 900 px orb and mark run past Apple's 661 px-tall art safe area, so the widest iPad crop cuts their top and bottom. A disc of about 640 px would fit, at the cost of the orb's size on iPhone.

## Sound

The video carries a soundtrack. It starts muted on the product page, and a viewer can turn it on. It's the app's own sound engine (`src/platform/audio`), rendered offline by `sound/sound.py`, not a stock track:

| Time (s) | Sound |
|---|---|
| 0–8 | Theta rain heard through the glass, darker and lower, using the engine's own muffle. |
| 2.9 and 19.0 | One note of onboarding's opening tune (the `drop` cue) as each line is written. |
| 5.4–8.0 | The in-breath: a low D with its fifth swells under a breath of air, with soft swells on the three visual beats. |
| 8.0 | The app's `exhale` cue. The rain opens up and Theta rain's pad comes in with the world. |
| 14.9 | The app's `resolve` cue as the mark is drawn, as onboarding plays it. |
| 16.0–18.55 | The pad leaves and the rain goes back behind the glass. The resolve chord, played backwards, swells into the island and stops as the light arrives. |

How it stays exact:
- **The engine runs offline:** an OfflineAudioContext in virtual time (`sound/harness.ts`), so its timers and ramps behave as on a phone.
- **The rain-and-pad bed loops seamlessly:** it's rendered as three continuous cycles, and the middle cycle is kept with its start crossfaded from what follows it.
- **The cues loop too:** each one is a one-shot render placed on the loop circularly, so a tail that crosses 20 s returns at the start.
- **Loudness:** −18 LUFS integrated, true peak about −5 dBTP. AAC 256 kbps, 48 kHz stereo.
- **No binaural beat:** it needs headphones, and on a phone speaker it's only a hum.

`build.py` writes a silent `header.mp4`, so run `sound/sound.py` after it. It bundles the harness with esbuild, installing `node-web-audio-api` and esbuild into `sound/.node/` (ignored by git) on first run. It writes `sound/header-sound.wav` for listening and muxes the audio into `header.mp4`.

## Format

Checked against Apple's [creative assets specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/creative-assets-specifications/) on 2026-12-09. Header video: 21:9, 3840×1646, 30 or 60 fps, 5–30 s, .mov/.m4v/.mp4. The page names no codec, bitrate or size limit. On the product page the video starts muted and the viewer can unmute it.

- **Video:** 3840×1646, 30 fps, 20 s, H.264 High@5.1, yuv420p. It's converted from RGB with the BT.709 matrix and fully tagged. The poster is sRGB. Stereo AAC soundtrack (see Sound).
- **Why 30 fps and 20 s:**
  - The slot takes 5–30 s at 30 or 60 fps.
  - Sleep-app headers in our research run 6–30 s.
  - 16 s rushed the pulse and the orb, so it's 20 s.
  - The motion is slow, so 60 fps would double the file and add nothing visible.
- **Loop:** the last frame and the first are the same scene. Every moving thing is periodic in 20 s.
- **Unconfirmed:**
  - Apple publishes no codec, bitrate or size limit for this slot. H.264 at CRF 15 is the safe choice.
  - The iPhone crop (the centred 1646×1646 square from the top) is our reading, not Apple's. Check both in App Store Connect's Preview before relying on them.

## Re-render

```
uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py     # header.mp4 + poster
uv run --with numpy --with scipy python sound/sound.py                                       # then the soundtrack, muxed in
uv run --with skia-python --with numpy --with pillow --with psutil --with scipy python build.py --stills 0,3.5,7.3,9,13,15,17.5,19.5
uv run --with pillow --with numpy python phone.py                                             # phone-header.mp4 + island-check.png
```

`render()` is memory-bounded. It runs 3 low-priority workers with at most 6 frames in flight, pauses under 3 GB free and stops under 1.5 GB. An unbounded earlier version crashed the Mac.
