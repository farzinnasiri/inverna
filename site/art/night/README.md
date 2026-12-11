# The town goes to sleep

This is the illustrated footer for Inverna. The lit PNG key is 3200 × 1400. The midnight-blue upper edge is graded to `#05080f`.

## Layer order

Stack `sky`, `hills`, `town`, `front`, then `lights-1` through `lights-8`. Move the window layers with `town` when applying parallax. `sky` is opaque. The hills have a painted underlap beneath the village, and the sky and lake continue behind the silhouettes. The combined `lights.png` is a master for the complete glow pass. On the page (`index.html`, the footer) the windows are grouped with `town` under `front`, so only three layers move; no window sits under the foreground, so it looks the same.

Remove the groups in ascending order. The first seven are scattered across the shore. Group 8 contains one window near x = 50.9%. Each group’s boxes in `lights.json` use the upper-left origin and 0–100 canvas percentages. Some boxes cover two neighboring sets of panes.

The moon is centered at **62.39% across and 23.64% down**. Its visible radius is **3.74% of canvas width** and **8.38% of canvas height**, about 119 px at master scale.

## Proofs

- [Lit](previews/lit.png)
- [Asleep](previews/asleep.png)
- [Mid-parallax](previews/parallax.png) with sky at 0, hills at +10 px, town and lights at +24 px, and front at +48 px
- [Phone centre crop](previews/phone.png) at 390 × 520
- [Rejected candidates](rejected-candidates.png)

The three desktop proofs are 1440 × 630 and are composited from the shipping WebPs. The combined full-size PNG layers match the key pixel for pixel. The eight light masks are disjoint and cover the complete glow pass.

## Image generation

All three candidates were painted with the built-in gpt-image tool. Candidate C was selected for its clear upper sky and crop. The source plate was 1897 × 829 and was resampled to the 3200 × 1400 master. Its layers were cut from the same plate. Pillow and NumPy were used for masking, colour grading, extending the existing engraving behind the cut edges, and darkening the window glass. WebP exports are 2880 × 1260 at colour quality 78 and alpha quality 80. The sky's alpha channel is fully opaque.

### Candidate A

```text
Paint a single panoramic 16:7 original 19th-century steel engraving in Ink & Brass for the bottom of a near-black bedtime website. Strict exact framing: top 40% of the landscape is silent near-black blue ink night sky, almost flat #05080f at the very top, no border, no cloud band at top, perhaps a few tiny stars. One full moon centred at 62% canvas width, 24% canvas height, diameter about 16% of image height, moon-cream with subtle engraved texture. Across the middle, y=45–75%, a tiny historic anonymous lakeside town of stone houses with steep pitched roofs and a little slender bell tower, grouped most densely inside central 40% width; smaller stretches of shoreline to each side. Low dark hill ridges behind. Around 32 small distinct evenly scattered upright rectangular warm antique-brass lit windows, all in the buildings, many near the middle. Window light is restrained and only lights its own glass and a pixel-thin immediate surround; absolutely no gold in water. Across the bottom third, dark still lake with a broken, narrow column of cream engraved moon reflection directly under the moon and soft horizontal ripples. One dark pine silhouette anchored to the extreme left margin in lower half and dark reeds anchored at the extreme right in the bottom fifth. Keep foreground easy to read as silhouettes. Style: real hand-burnished steel-plate intaglio, disciplined thin physical cross-hatching and fine short individual burin marks, crisply drawn credible architecture in a hushed night. Dark navy #05080f to #1a2746, muted moon-cream #e8e0cc on fine moonlit edges only, antique brass #c2a15f to #e0b86a exclusively in windows. Dark ink-negative space; darkness elsewhere with visible dark-blue hatchwork. No people, boats, text, borders, logos, famous landmarks, haze washed across windows, luminous clouds, purple or orange sky. Make a finished wide artwork, edge to edge.
```

### Candidate B

```text
Original illustrated website footer, 16:7 panorama, night in a small old lakeside town falling asleep. Draw it as a dark nineteenth-century steel engraving with crisp short individual engraved strokes, distinctive roofs and a slender anonymous bell tower. Very dark navy and blue-black; moon-cream highlights on thin hatch lines. Tiny discrete antique brass windows, around 32 evenly strewn through the village, each with a small luminous rectangle of glass; gold appears only in those rectangles. Absolutely quiet upper 36%: near #05080f at the top, no tree branch or letter or cloud, with one large soft cream full moon centered at x62%, y24%. Low dark hills begin near y42%, rooftops and bell tower overlap them near y44%, shoreline at y70%. The tight cluster of old stone houses mostly sits between x31% and x68%, with enough houses at x42–56% to read from a narrow center crop. The bottom third is still navy lake with a broken pale reflection under the moon and deep shadow at frame bottom. Small pines in silhouette on the lower far left, rooted at the lake foreground with their tips below y45%, and reeds on the lower far right. Give the foreground a very dark crisp profile against the slightly lighter middle distance. Tonally quiet, almost black, confident steel-plate intaglio, antique brass sparks amid deep ink, stillness, hushed. No letters, humans, boat, border, landmark, other colors or light sources.
```

### Candidate C · selected

```text
Paint one widescreen 16:7 original landscape for the footer of a dark bedtime website. Authentic nineteenth-century engraved print. Thin sharp steel-plate hatched lines, structural precision and quiet black negative space. Scene: a handful of old lakeside houses with pitched roofs, tiny bell tower, low blue-black hill behind, still dark lake below. Place the core village around x48–55% and y59–68%, with scattered small outer houses, densest architecture within central 40% of width. Have 30 clearly separated tiny upright amber rectangles representing individually lit windows, with immediate subdued brass glow only inside and just around each window. Full cream engraved moon centered at x62%, y24%, about 8% canvas width in diameter. Dark, near-empty sky in the upper 40%, top edge near flat #05080f. Water starts around y70%, and its lower reaches fall to black. One narrow broken vertical shimmer of pale cold moon-cream aligns with the moon. Well below the horizon, foreground black pines on a shallow low rock shelf at the lower left and silhouetted grasses in the far lower right, both with plenty of still water around and behind them. Dark ink-navy #05080f to #1a2746, tiny markings of moon-cream #e8e0cc, antique brass window-glass #c2a15f. No sepia haze, orange tint, lettering, people, border, landmark, boat, smoothing or photographic effects. Entire drawing reads as a rich black print with visible crisp hatching.
```

## File sizes

The 12 shipping WebPs total **676,652 bytes**.

| File | Bytes |
| --- | ---: |
| [sky.webp](../../public/img/night/sky.webp) | 17,120 |
| [hills.webp](../../public/img/night/hills.webp) | 182,952 |
| [town.webp](../../public/img/night/town.webp) | 189,442 |
| [front.webp](../../public/img/night/front.webp) | 202,786 |
| [lights-1.webp](../../public/img/night/lights-1.webp) | 10,936 |
| [lights-2.webp](../../public/img/night/lights-2.webp) | 10,256 |
| [lights-3.webp](../../public/img/night/lights-3.webp) | 10,274 |
| [lights-4.webp](../../public/img/night/lights-4.webp) | 11,362 |
| [lights-5.webp](../../public/img/night/lights-5.webp) | 11,308 |
| [lights-6.webp](../../public/img/night/lights-6.webp) | 10,958 |
| [lights-7.webp](../../public/img/night/lights-7.webp) | 10,900 |
| [lights-8.webp](../../public/img/night/lights-8.webp) | 8,358 |
| [lights.json](../../public/img/night/lights.json) | 5,684 |
| [key.png](key.png) | 3,968,461 |
| [sky.png](sky.png) | 833,868 |
| [hills.png](hills.png) | 2,320,621 |
| [town.png](town.png) | 2,428,678 |
| [front.png](front.png) | 1,037,920 |
| [lights-1.png](lights-1.png) | 27,960 |
| [lights-2.png](lights-2.png) | 25,206 |
| [lights-3.png](lights-3.png) | 25,308 |
| [lights-4.png](lights-4.png) | 29,355 |
| [lights-5.png](lights-5.png) | 27,995 |
| [lights-6.png](lights-6.png) | 27,368 |
| [lights-7.png](lights-7.png) | 26,965 |
| [lights-8.png](lights-8.png) | 19,198 |
| [lights.png](lights.png) | 81,672 |
| [rejected-candidates.png](rejected-candidates.png) | 1,192,605 |
| [previews/lit.png](previews/lit.png) | 806,167 |
| [previews/asleep.png](previews/asleep.png) | 803,456 |
| [previews/parallax.png](previews/parallax.png) | 790,951 |
| [previews/phone.png](previews/phone.png) | 207,725 |
