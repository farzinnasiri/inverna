/**
 * The app's living backdrop, on the website.
 *
 * This runs the app's own code, not a copy of it: the simulation
 * (src/core/backdrop/sim.ts), the particle and structure drawing
 * (src/ui/rn/backdrop/draw.ts) and the field shader
 * (src/ui/rn/backdrop/fieldShader.ts), on Skia's web build (CanvasKit), the
 * same way the app's web build does. So the site's sky is the app's sky: the
 * drops on the window for Theta rain, the embers for Hearth, the moon on the
 * water for Lunar tide.
 *
 * Built into site/public/js/scene.js by `make site-scene`. Rebuild it when the
 * backdrop changes in the app.
 */
// @ts-expect-error: build.ts resolves this to the CanvasKit that react-native-skia ships with.
import CanvasKitInit from 'canvaskit-wasm/bin/canvaskit.js'
import { JsiSkApi } from '@shopify/react-native-skia/lib/module/skia/web/JsiSkia'
import { JsiSkCanvas } from '@shopify/react-native-skia/lib/module/skia/web/JsiSkCanvas'
import { BlendMode } from '@shopify/react-native-skia/lib/module/skia/types/Paint/BlendMode'
import { PaintStyle, StrokeCap, StrokeJoin } from '@shopify/react-native-skia/lib/module/skia/types/Paint/Paint'
import { FilterMode, MipmapMode } from '@shopify/react-native-skia/lib/module/skia/types/Image/Image'
import { ColorType } from '@shopify/react-native-skia/lib/module/skia/types/Image/ColorType'
import { AlphaType } from '@shopify/react-native-skia/lib/module/skia/types/Image/ImageFactory'
import { BlurStyle } from '@shopify/react-native-skia/lib/module/skia/types/MaskFilter'
import { BACKDROP_IDS, SCENE_PALETTES, paletteFamily, type AtmosphericPalette, type BackdropId } from '@/core/backdrop/scenes'
import { createSim, frontEdge, prewarm, simSnap, simStep, type Sim } from '@/core/backdrop/sim'
import { drawFrame, fieldUniforms, makeGfx, type Gfx } from '@/ui/rn/backdrop/draw'
import { FIELD_SKSL } from '@/ui/rn/backdrop/fieldShader'

export { BACKDROP_IDS }

/** As in BackdropCanvas.tsx: 30 fps while playing, 20 idle; the field at 1 pixel per 1.5pt. */
const FRAME_PLAYING = 1 / 30
const FRAME_IDLE = 1 / 20
const FIELD_PT_PER_PX = 1.5
/** The sky is soft light, so on a big Retina window it is drawn at fewer pixels than the screen has and stretched; the glass on top stays sharp. */
const SKY_PIXELS = 3.4e6
/**
 * Liquid glass, matched to the app's (iOS's own): a clear film that lifts what's
 * behind it a little, hardly frosts it, bends it near the rim, and has
 * continuous corners. A bright reflection and a weaker return move across
 * the rim as the viewing angle changes.
 *
 * The sky shades it, from the frame it just drew, into one small offscreen
 * sheet. Each pane's piece is then read back into a canvas inside its own
 * element, so glass moves with its button however the browser scrolls, and only
 * those few pixels ever leave the graphics card.
 */
const GLASS_SKSL = `
uniform shader sky;
uniform float4 rect;
uniform float radius;
uniform float px;
uniform float bezel;
uniform float strength;
uniform float frost;
uniform float film;
uniform float edge;
uniform float lens;
uniform float2 lightDir;
uniform float scale;
uniform float ss;

// Below 0 inside. Continuous corners, as iOS draws them: the curve starts
// further along the edge than a plain arc, and eases in.
float shape(float2 p, float2 b) {
  if (lens > 0.5) return length(p) / b.x - 1.0;
  float2 e = min(float2(radius * 1.28), b);
  float2 u = (abs(p) - b + e) / e;
  float2 o = max(u, 0.0);
  // A pill's ends stay nearly round.
  float k = radius > b.y - 1.0 ? 2.1 : 2.5;
  return pow(pow(o.x, k) + pow(o.y, k), 1.0 / k) + min(max(u.x, u.y), 0.0) - 1.0;
}

half4 main(float2 xy) {
  float2 b = rect.zw * 0.5;
  float2 p = xy - (rect.xy + b);
  float f = shape(p, b);
  float2 g = float2(shape(p + float2(1, 0), b) - shape(p - float2(1, 0), b),
                    shape(p + float2(0, 1), b) - shape(p - float2(0, 1), b)) * 0.5;
  float gl = max(length(g), 0.00001);
  float2 n = g / gl;
  float inside = -f / gl;
  float cover = clamp(inside + 0.5, 0.0, 1.0);
  if (cover <= 0.0) return half4(0);

  // The pane is rendered at its resting size even when its DOM element
  // scales. Sample at its actual position so the sky follows the curve.
  float bend = 1.0 - clamp(inside / bezel, 0.0, 1.0);
  float2 center = rect.xy + b;
  float2 at = center + (p + n * bend * bend * strength) * scale;
  half4 c = sky.eval(at * ss) * 0.24;
  for (int i = 0; i < 6; i++) {
    float a = float(i) * 1.047198;
    float2 o = float2(cos(a), sin(a)) * frost;
    c += sky.eval((at + o) * ss) * 0.08 + sky.eval((at + o * 0.43) * ss) * 0.046667;
  }

  // A second view of the surroundings caught in the curved lip. Keep
  // the middle clear and let the rim pick up the colour of passing lights.
  half3 reflection = sky.eval((center - (p + n * 22.0 * px) * scale) * ss).rgb;
  float2 face = p / b;
  float facing = dot(normalize(n + face * 0.38 + float2(0.0001)), lightDir);
  float key = pow(max(facing, 0.0), 9.0);
  float bounce = pow(max(-facing, 0.0), 7.0);
  float line = exp(-max(inside - 0.45, 0.0) / (0.57 * px));
  float soft = exp(-inside / (4.8 * px));
  float shine = key + 0.65 * bounce;
  float rim = line * (0.12 + 0.14 * n.y * n.y + 0.64 * shine) + soft * (0.025 + 0.14 * shine);
  half3 silver = half3(0.91, 0.94, 1.0);
  half3 col = c.rgb * 0.89 + silver * half(film);
  col += reflection * half(bend * (0.25 + 0.85 * shine));
  col += silver * half(rim * edge);
  // Transmit the rest of the page's light, including the warm horizon
  // behind the translucent Skia canvas. The lip is optically thicker.
  half alpha = half(0.74 + 0.26 * bend);
  return half4(min(col, half3(1.0)) * alpha, alpha) * half(cover);
}
`

/** A piece of glass to draw, in CSS pixels from the window's top left. */
export interface GlassPane {
  x: number
  y: number
  w: number
  h: number
  r: number
  /** A round lens (the orb): it bends far more, and hardly frosts. */
  lens?: boolean
  /** Current CSS scale and the direction to the shared light. */
  scale?: number
  lightX?: number
  lightY?: number
  /** The canvas inside the pane's element, sized w x h. */
  ctx?: CanvasRenderingContext2D
}

/** As in AmbientBackdrop.tsx: a new sound's colours take 1.6 s to come in. */
const FAMILY_FADE_S = 1.6

export interface Scene {
  /** Which sound's scene to show (BACKDROP_IDS). The change grows from the focus point, as in the app. */
  setScene(id: BackdropId): void
  setPlaying(on: boolean): void
  /** 0..1: how much of the colour ground shows (the app's SceneAtmosphere). */
  setGround(amount: number): void
  /** 0..1: how much of the soft field shows (the particles always do). */
  setField(amount: number): void
  /** Off while nothing of the sky can be seen (the first moments of the gate). */
  setActive(on: boolean): void
  /** Called after every sky frame is drawn. */
  onFrame(cb: () => void): void
  /** Where the page's glass is. Asked after every sky frame. */
  setGlass(panes: () => GlassPane[]): void
  /** Where a scene change grows from, in CSS pixels from the top of the window. */
  setFocus(y: number): void
  stop(): void
}

/**
 * Draws one frame of a scene on a canvas nobody sees, in a worker (scene-warm.js).
 *
 * The first frame makes the graphics card compile the sky's shaders, and Safari
 * holds the whole page still for it, about 1.5 s, the first time it sees them.
 * Done in a worker first, the page stays live, and the page's own first frame
 * finds them already compiled. The sky itself stays on
 * the page, which needs its frames for the glass.
 */
export async function warmScene(canvas: OffscreenCanvas, opts: { wasm: string; scene: BackdropId; width: number; height: number }): Promise<void> {
  // Compile the same two-texture shader as the page, using an empty star map.
  const scene = await mountScene(canvas, { ...opts, reduced: true, stars: new ImageData(2, 2) })
  scene?.setGlass(() => [{ x: 20, y: 20, w: 120, h: 40, r: 20 }])
  scene?.setScene(opts.scene) // reduced motion: this draws it straight away
  // Wait for the graphics card to really be done.
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl')
  gl?.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
}

export async function mountScene(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  opts: { wasm: string; scene?: BackdropId; reduced?: boolean; width?: number; height?: number; stars?: HTMLCanvasElement | ImageData },
): Promise<Scene | null> {
  /** The page's canvas; null in the warm-up worker, which has no page. */
  const page = typeof document === 'undefined' ? null : (canvas as HTMLCanvasElement)
  const CK = await CanvasKitInit({ locateFile: () => opts.wasm })
  const Skia = JsiSkApi(CK)
  const effect = Skia.RuntimeEffect.Make(FIELD_SKSL)
  const gfx: Gfx | null = makeGfx(Skia as never, {
    plus: BlendMode.Plus,
    modulate: BlendMode.Modulate,
    linear: FilterMode.Linear,
    mipLinear: MipmapMode.Linear,
    stroke: PaintStyle.Stroke,
    fill: PaintStyle.Fill,
    roundCap: StrokeCap.Round,
    roundJoin: StrokeJoin.Round,
    rgba8888: ColorType.RGBA_8888,
    premul: AlphaType.Premul,
    blurNormal: BlurStyle.Normal,
  })
  const glassEffect = CK.RuntimeEffect.Make(GLASS_SKSL, (e: string) => console.error(e))
  if (!effect || !gfx || !glassEffect) return null
  const glassPaint = new CK.Paint()
  glassPaint.setAntiAlias(true)

  // Uniforms by name, flattened in the order the shader declares them.
  const ref = (effect as unknown as { ref: { getUniformCount(): number; getUniformName(i: number): string } }).ref
  const names: string[] = []
  for (let i = 0; i < ref.getUniformCount(); i++) names.push(ref.getUniformName(i))
  const flat: number[] = []
  const push = (v: unknown) => {
    if (typeof v === 'number') flat.push(v)
    else if (Array.isArray(v) || ArrayBuffer.isView(v)) for (const x of Array.from(v as ArrayLike<unknown>)) push(x)
  }

  const fieldPaint = Skia.Paint()
  const blit = Skia.Paint()
  blit.setAntiAlias(true)

  let W = 0
  let H = 0
  let dpr = 1
  let sdpr = 1
  let active = true
  let surface: ReturnType<typeof CK.MakeWebGLCanvasSurface> = null
  let fieldSurface: ReturnType<NonNullable<typeof surface>['makeSurface']> | null = null
  let fw = 1
  let fh = 1
  let sim: Sim | null = null
  let target = BACKDROP_IDS.indexOf(opts.scene ?? 'theta-rain')
  let playing = false
  let field = 1
  let ground = 1
  let intensity = 0.72
  let atmosT = 0
  // The colour ground: the family showing, and the one fading out under it.
  let front = paletteFamily(opts.scene ?? 'theta-rain')
  let back: typeof front | null = null
  let fade = 1
  const listeners: (() => void)[] = []
  let glassOf: (() => GlassPane[]) | null = null
  let focusY = 0.3
  let raf = 0
  let acc = 0
  let last = performance.now()

  // The star trail is a separate, static canvas above the sky. Upload it
  // once per size, never read it back from the page during a frame.
  let stars: ReturnType<NonNullable<typeof surface>['makeImageFromTextureSource']> = null
  let sheet: typeof fieldSurface = null
  function size() {
    // The width sets the scene; the height is the tallest the window gets, so a
    // phone's toolbar sliding away never rebuilds it.
    const w = Math.round(page ? page.clientWidth : opts.width!)
    const h = Math.round(page ? Math.max(page.clientHeight, window.innerHeight) : opts.height!)
    const d = page ? Math.min(window.devicePixelRatio || 1, 2) : 1
    const sd = Math.min(d, Math.max(1, Math.sqrt(SKY_PIXELS / (w * h))))
    if (w === W && h === H && d === dpr && sd === sdpr && surface) return
    const rebuild = !sim || w !== W
    W = w
    H = h
    dpr = d
    sdpr = sd
    canvas.width = Math.round(W * sdpr)
    canvas.height = Math.round(H * sdpr)
    stars?.delete()
    stars = null
    sheet?.delete()
    sheet = null
    surface?.delete()
    surface = CK.MakeWebGLCanvasSurface(canvas as HTMLCanvasElement, undefined, { alpha: 1, antialias: 0, premultipliedAlpha: 1, preserveDrawingBuffer: 0 } as never)
    if (!surface) return
    const k = FIELD_PT_PER_PX * sdpr
    fw = Math.max(1, Math.round((W * sdpr) / k))
    fh = Math.max(1, Math.round((H * sdpr) / k))
    fieldSurface?.delete()
    fieldSurface = surface.makeSurface({
      width: fw,
      height: fh,
      colorType: CK.ColorType.RGBA_8888,
      alphaType: CK.AlphaType.Premul,
      colorSpace: CK.ColorSpace.SRGB,
    })
    if (rebuild) {
      sim = createSim(W, H, target, (Date.now() >>> 0) ^ 0x5eed)
      prewarm(sim, 3)
    } else if (sim) {
      sim.H = H
    }
    draw()
  }

  function draw() {
    if (!surface || !sim) return
    const ck = surface.getCanvas()
    ck.clear(CK.TRANSPARENT)
    if (ground > 0.002) {
      ck.save()
      ck.scale(sdpr, sdpr)
      const f = fade * fade * (3 - 2 * fade)
      if (back && f < 1) atmosphere(ck, SCENE_PALETTES[back], ground * (1 - f))
      atmosphere(ck, SCENE_PALETTES[front], ground * (back ? f : 1))
      ck.restore()
    }
    // The soft field: small, then drawn up to cover the screen.
    if (fieldSurface && field > 0.002) {
      flat.length = 0
      const u = fieldUniforms(sim, fw, fh, frontEdge(sim), [0.5, (focusY * sim.H) / sim.W]) as Record<string, unknown>
      for (const n of names) push(u[n])
      const shader = effect!.makeShader(flat)
      fieldPaint.setShader(shader)
      const fc = fieldSurface.getCanvas()
      fc.clear(CK.TRANSPARENT)
      new JsiSkCanvas(CK, fc).drawPaint(fieldPaint)
      shader.dispose?.()
      const img = fieldSurface.makeImageSnapshot()
      const p = new CK.Paint()
      p.setAlphaf(field)
      ck.drawImageRectOptions(img, CK.XYWHRect(0, 0, fw, fh), CK.XYWHRect(0, 0, W * sdpr, H * sdpr), CK.FilterMode.Linear, CK.MipmapMode.None, p)
      p.delete()
      img.delete()
    }
    ck.save()
    ck.scale(sdpr, sdpr)
    drawFrame(new JsiSkCanvas(CK, ck) as never, sim, gfx!)
    ck.restore()
    surface.flush()
    glass()
    for (const cb of listeners) cb()
  }

  function glass() {
    const panes = glassOf?.() ?? []
    if (!surface || !panes.length) return
    // Lay the panes out in rows on the sheet.
    const GAP = 2
    const WIDE = 1600
    let x = 0
    let y = 0
    let row = 0
    let wide = 1
    const spots = panes.map((g) => {
      const w = Math.max(1, Math.round(g.w * dpr))
      const h = Math.max(1, Math.round(g.h * dpr))
      if (x && x + w > WIDE) {
        x = 0
        y += row + GAP
        row = 0
      }
      const spot = { x, y, w, h }
      x += w + GAP
      row = Math.max(row, h)
      wide = Math.max(wide, spot.x + w)
      return spot
    })
    const tall = y + row
    if (!sheet || sheet.width() < wide || sheet.height() < tall) {
      const w = Math.max(wide, sheet?.width() ?? 0)
      const h = Math.max(tall, sheet?.height() ?? 0)
      sheet?.delete()
      sheet = surface.makeSurface({ width: w, height: h, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Premul, colorSpace: CK.ColorSpace.SRGB })
    }
    const img = surface.makeImageSnapshot()
    const scene = img.makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Linear, CK.MipmapMode.None)
    if (!stars && opts.stars?.width) stars = surface.makeImageFromTextureSource(opts.stars)
    const trail = stars?.makeShaderOptions(CK.TileMode.Clamp, CK.TileMode.Clamp, CK.FilterMode.Linear, CK.MipmapMode.None,
      CK.Matrix.scaled(img.width() / stars.width(), img.height() / stars.height()))
    const sky = trail ? CK.Shader.MakeBlend(CK.BlendMode.SrcOver, scene, trail) : scene
    const ck = sheet.getCanvas()
    ck.clear(CK.TRANSPARENT)
    panes.forEach((g, i) => {
      const spot = spots[i]!
      const gx = g.x * dpr
      const gy = g.y * dpr
      const { w, h } = spot
      const angle = Math.atan2(g.lightY ?? -1, g.lightX ?? 0.45) + 0.12 * Math.sin(atmosT * 0.47)
      const u = [
        gx, gy, w, h, g.r * dpr, dpr,
        ...(g.lens
          ? [w * 0.5, w * 0.16, dpr, 0.02, 0.35, 1]
          : [Math.min(h * 0.38, 18 * dpr), 18 * dpr, 3 * dpr, 0.095, 1, 0]),
        Math.cos(angle), Math.sin(angle), g.scale ?? 1, sdpr / dpr,
      ]
      const shader = glassEffect!.makeShaderWithChildren(u, [sky])
      glassPaint.setShader(shader)
      ck.save()
      ck.translate(spot.x - gx, spot.y - gy)
      ck.drawRect(CK.XYWHRect(gx, gy, w, h), glassPaint)
      ck.restore()
      glassPaint.setShader(null)
      shader.delete()
    })
    sheet.flush()
    const pixels = ck.readPixels(0, 0, { width: wide, height: tall, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB })
    if (trail) {
      trail.delete()
      scene.delete()
    }
    sky.delete()
    img.delete()
    if (!pixels) return
    const data = new ImageData(new Uint8ClampedArray(pixels.buffer as ArrayBuffer, pixels.byteOffset, wide * tall * 4), wide, tall)
    panes.forEach(({ ctx }, i) => {
      if (!ctx) return
      const { x, y, w, h } = spots[i]!
      if (ctx.canvas.width !== w || ctx.canvas.height !== h) {
        ctx.canvas.width = w
        ctx.canvas.height = h
      }
      ctx.putImageData(data, -x, -y, x, y, w, h)
      if (!ctx.canvas.classList.contains('drawn')) ctx.canvas.classList.add('drawn')
    })
  }

  /* The colour ground, as AmbientBackdrop.tsx's SceneAtmosphere draws it: a canopy
     of light at the top, a veil across the middle, a glow along the horizon and
     two slowly turning caustic arcs. */
  const swing = (t: number, period: number) => 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / period)
  const col = (hex: string, a: number) => {
    const n = parseInt(hex.slice(1), 16)
    return CK.Color4f(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, a)
  }
  const atmosPaint = new CK.Paint()
  atmosPaint.setAntiAlias(true)
  const arcPaint = new CK.Paint()
  arcPaint.setAntiAlias(true)
  arcPaint.setStyle(CK.PaintStyle.Stroke)
  arcPaint.setStrokeCap(CK.StrokeCap.Round)
  const ARCS_UP = [CK.Path.MakeFromSVGString('M40 262 C92 104, 352 66, 446 178')!, CK.Path.MakeFromSVGString('M72 300 C150 176, 318 150, 412 236')!]
  const ARC_LOW = CK.Path.MakeFromSVGString('M62 222 C160 322, 330 332, 420 244')!

  type Ck = ReturnType<NonNullable<typeof surface>['getCanvas']>

  /** One soft elliptical glow filling a box, its centre and radius in the box's own units (SVG objectBoundingBox). */
  function glow(ck: Ck, box: { x: number; y: number; w: number; h: number; dx: number; dy: number; sx: number; sy: number }, cx: number, cy: number, r: number, stops: [string, number, number][], alpha: number) {
    if (alpha <= 0.002) return
    const m = CK.Matrix.multiply(CK.Matrix.translated(cx * box.w, cy * box.h), CK.Matrix.scaled(r * box.w, r * box.h))
    const shader = CK.Shader.MakeRadialGradient([0, 0], 1, stops.map(([c, , a]) => col(c, a)), stops.map(([, p]) => p), CK.TileMode.Clamp, m)
    atmosPaint.setShader(shader)
    atmosPaint.setAlphaf(Math.min(1, alpha))
    ck.save()
    ck.translate(box.x + box.w / 2 + box.dx, box.y + box.h / 2 + box.dy)
    ck.scale(box.sx, box.sy)
    ck.translate(-box.w / 2, -box.h / 2)
    ck.drawRect(CK.XYWHRect(0, 0, box.w, box.h), atmosPaint)
    ck.restore()
    atmosPaint.setShader(null)
    shader.delete()
  }

  /** SoftArc: a wide faint glow, a softer band and a fine core, fading out at both ends. */
  function arc(ck: Ck, path: ReturnType<typeof CK.Path.MakeFromSVGString> & object, x0: number, x1: number, hex: string, opacity: number) {
    const shader = CK.Shader.MakeLinearGradient([x0, 0], [x1, 0], [col(hex, 0), col(hex, 1), col(hex, 1), col(hex, 0)], [0, 0.35, 0.65, 1], CK.TileMode.Clamp)
    arcPaint.setShader(shader)
    for (const [w, a] of [[9, 0.12], [3.5, 0.28], [1, 0.6]] as const) {
      arcPaint.setStrokeWidth(w)
      arcPaint.setAlphaf(Math.min(1, opacity * a))
      ck.drawPath(path, arcPaint)
    }
    arcPaint.setShader(null)
    shader.delete()
  }

  function atmosphere(ck: Ck, pal: AtmosphericPalette, alpha: number) {
    const H = Math.max(1, sim!.H)
    const t = atmosT
    const driftA = swing(t, 30)
    const driftB = swing(t, 38)
    const breath = swing(t, 20)
    const spin = (t / 48) % 1
    const k = alpha * intensity
    const orbW = Math.max(W, 390) * 1.32
    const orbH = Math.max(H * 0.62, 480)

    glow(ck, { x: (W - orbW) / 2 - W * 0.06, y: -orbH * 0.3, w: orbW, h: orbH, dx: (driftA - 0.5) * 48, dy: (driftB - 0.5) * 32, sx: 0.98 + breath * 0.08, sy: 0.98 + breath * 0.08 },
      0.48, 0.46, 0.54, [[pal.canopy, 0, 0.92], [pal.mid, 0.48, 0.36], ['#000000', 1, 0]], (0.72 + breath * 0.24) * k)
    const mw = orbW * 1.05
    const mh = orbH * 1.05
    glow(ck, { x: (W - mw) / 2 + W * 0.08, y: H * 0.22, w: mw, h: mh, dx: (0.5 - driftB) * 62, dy: (driftA - 0.5) * 44, sx: 1.04 - breath * 0.08, sy: 1.04 - breath * 0.08 },
      0.5, 0.5, 0.52, [[pal.mid, 0, 0.54], [pal.canopy, 0.48, 0.2], ['#000000', 1, 0]], (0.56 + (1 - breath) * 0.24) * k)
    const hw = orbW * 1.16
    const hh = orbH * 0.92
    glow(ck, { x: (W - hw) / 2, y: H - hh + orbH * 0.28, w: hw, h: hh, dx: (driftA - 0.5) * 38, dy: 0, sx: 1.02 + breath * 0.09, sy: 1 },
      0.5, 0.58, 0.54, [[pal.caustic, 0, 0.3], [pal.horizon, 0.36, 0.56], ['#000000', 1, 0]], (0.6 + breath * 0.24) * k)

    // The caustic arcs, in their 480-unit drawing, turning about its centre.
    const up = W * 1.3
    ck.save()
    ck.translate(-W * 0.15 + up / 2, H * 0.02 + up / 2)
    ck.rotate(spin * 360, 0, 0)
    ck.scale((up / 480) * (0.97 + breath * 0.06), (up / 480) * (0.97 + breath * 0.06))
    ck.translate(-240, -240)
    const ou = (0.34 + breath * 0.16) * k
    arc(ck, ARCS_UP[0]!, 40, 446, pal.caustic, 0.26 * ou)
    arc(ck, ARCS_UP[1]!, 72, 412, pal.caustic, 0.2 * ou)
    ck.restore()
    const lo = W * 1.24
    ck.save()
    ck.translate(-W * 0.12 + lo / 2, H + W * 0.14 - lo + lo / 2)
    ck.rotate(-spin * 360, 0, 0)
    ck.scale((lo / 480) * (1.02 - breath * 0.05), (lo / 480) * (1.02 - breath * 0.05))
    ck.translate(-240, -240)
    arc(ck, ARC_LOW, 62, 420, pal.detail, 0.24 * (0.26 + (1 - breath) * 0.14) * k)
    ck.restore()
  }

  function frame(now: number) {
    raf = requestAnimationFrame(frame)
    const dtReal = Math.min(0.25, Math.max(0, (now - last) / 1000))
    last = now
    if (!sim || document.hidden || !active) return
    acc += dtReal
    const interval = playing ? FRAME_PLAYING : FRAME_IDLE
    if (acc < interval * 0.9) return
    const dt = Math.min(acc, 0.1)
    acc = 0
    atmosT += dt
    if (fade < 1) fade = Math.min(1, fade + dt / FAMILY_FADE_S)
    if (fade >= 1) back = null
    intensity += ((playing ? 1 : 0.72) - intensity) * Math.min(1, dt * 3)
    sim.originY += (focusY - sim.originY) * Math.min(1, dt * 4)
    simStep(sim, dt, { timeScale: playing ? 1 : 0.6, intensity: playing ? 1 : 0.72, breathHz: 0.1, wash: 0 }, target, null, null)
    draw()
  }

  size()
  if (page) new ResizeObserver(size).observe(page)
  if (opts.reduced) draw()
  else if (page) raf = requestAnimationFrame(frame)

  return {
    setScene(id) {
      const i = BACKDROP_IDS.indexOf(id)
      if (i < 0) return
      target = i
      const fam = paletteFamily(id)
      if (fam !== front) {
        back = fade < 0.5 && back ? back : front
        front = fam
        fade = opts.reduced ? 1 : 0
      }
      if (opts.reduced && sim) {
        simSnap(sim, i)
        prewarm(sim, 3)
        draw()
      }
    },
    setPlaying(on) {
      playing = on
      if (opts.reduced) {
        intensity = on ? 1 : 0.72
        draw()
      }
    },
    setGround(amount) {
      ground = Math.max(0, Math.min(1, amount))
      if (opts.reduced) draw()
    },
    onFrame(cb) {
      listeners.push(cb)
    },
    setGlass(panes) {
      glassOf = panes
      if (page && opts.reduced) {
        // No loop with reduced motion, so the glass catches up with the page as it scrolls.
        draw()
        addEventListener('scroll', () => requestAnimationFrame(draw), { passive: true })
      }
    },
    setActive(on) {
      active = on
      if (on && opts.reduced) draw()
    },
    setField(amount) {
      field = Math.max(0, Math.min(1, amount))
      if (opts.reduced) draw()
    },
    setFocus(y) {
      focusY = Math.max(0, Math.min(1, y / Math.max(1, H)))
    },
    stop() {
      cancelAnimationFrame(raf)
    },
  }
}
