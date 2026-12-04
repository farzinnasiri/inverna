/**
 * Makes every sound icon that can't be a React view, from the same shapes
 * SoundGlyph draws (its lucide icons, in the order it maps them), so they're
 * the same icon everywhere:
 * - the Sounds tab's icons, as template PNGs the native tab bar can tint;
 * - the lock screen's and the Dynamic Island's artwork, brass on black.
 *
 *   node scripts/tab-sound-icons.cjs
 *
 * Writes assets/tab-sounds/<icon>.png, @2x and @3x (25 pt, Apple's tab bar
 * size), and assets/artwork/icon-<icon>.png (512 px).
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const ck = require.resolve('canvaskit-wasm/bin/full/canvaskit.js', {
  paths: [require.resolve('@shopify/react-native-skia/package.json', { paths: [ROOT] })],
})
const CanvasKitInit = require(ck)
const LUCIDE = path.join(ROOT, 'node_modules/lucide-react-native/dist/esm/icons')

/** 25 pt square, lucide's 24 grid inside it. Slightly heavier than SoundGlyph's 1.65 so it sits with the SF Symbols beside it. */
const PT = 25
const STROKE = 1.85
/** Artwork: 512 px, the icon in the middle 300 at SoundGlyph's own weight, in the accent on the OLED ground. */
const ART = 512
const ART_ICON = 300
const ART_STROKE = 1.65
const BRASS = [0xc2, 0xa1, 0x5f]

// SoundIconId -> lucide component, read from SoundGlyph so the two can't drift apart.
const glyph = fs.readFileSync(path.join(ROOT, 'src/ui/rn/SoundGlyph.tsx'), 'utf8')
const pairs = [...glyph.matchAll(/case '([a-z-]+)':\s*return <([A-Za-z0-9]+) /g)].map((m) => [m[1], m[2]])
if (pairs.length === 0) throw new Error('No icons found in SoundGlyph.tsx')
const kebab = (name) => name.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase()

/** lucide's [tag, attrs] list for one icon, from its ESM file. */
function iconNode(component, file = `${kebab(component)}.mjs`) {
  const src = fs.readFileSync(path.join(LUCIDE, file), 'utf8')
  // Some names are aliases of another icon (Music2 is eighth-note): follow them.
  const alias = /export \{ default \} from '\.\/([^']+)'/.exec(src)
  if (alias) return iconNode(component, alias[1])
  return [...src.matchAll(/\[\s*"(\w+)",\s*\{([^}]*)\}\s*\]/g)].map((m) => {
    const attrs = {}
    for (const a of m[2].matchAll(/(\w+): "([^"]*)"/g)) attrs[a[1]] = a[2]
    return [m[1], attrs]
  })
}

CanvasKitInit({ locateFile: (f) => path.join(path.dirname(ck), f) }).then((CK) => {
  const paint = new CK.Paint()
  paint.setAntiAlias(true)
  paint.setColor(CK.Color(0, 0, 0, 1))
  paint.setStyle(CK.PaintStyle.Stroke)
  paint.setStrokeWidth(STROKE)
  paint.setStrokeCap(CK.StrokeCap.Round)
  paint.setStrokeJoin(CK.StrokeJoin.Round)

  /** Every lucide element as SVG path data, so CanvasKit draws them all the same way. */
  const toD = ([tag, a]) => {
    const n = (k) => Number(a[k] ?? 0)
    const ring = (cx, cy, rx, ry) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`
    switch (tag) {
      case 'path':
        return a.d
      case 'circle':
        return ring(n('cx'), n('cy'), n('r'), n('r'))
      case 'ellipse':
        return ring(n('cx'), n('cy'), n('rx'), n('ry'))
      case 'rect': {
        const [x, y, w, h] = [n('x'), n('y'), n('width'), n('height')]
        const r = Math.min(n('rx') || n('ry'), w / 2, h / 2)
        return `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
      }
      case 'line':
        return `M${n('x1')} ${n('y1')}L${n('x2')} ${n('y2')}`
      case 'polyline':
      case 'polygon': {
        const pts = a.points.trim().split(/[\s,]+/).map(Number)
        let d = `M${pts[0]} ${pts[1]}`
        for (let i = 2; i < pts.length; i += 2) d += `L${pts[i]} ${pts[i + 1]}`
        return tag === 'polygon' ? `${d}z` : d
      }
      default:
        throw new Error(`Unhandled lucide element: ${tag}`)
    }
  }
  const toPath = (el) => {
    const p = CK.Path.MakeFromSVGString(toD(el))
    if (!p) throw new Error(`Bad path in ${el[0]}`)
    return p
  }

  const dir = path.join(ROOT, 'assets/tab-sounds')
  fs.mkdirSync(dir, { recursive: true })
  for (const [id, component] of pairs) {
    const shapes = iconNode(component).map(toPath)
    if (shapes.length === 0) throw new Error(`No shapes for ${component}`)
    for (const scale of [1, 2, 3]) {
      const px = PT * scale
      const s = CK.MakeSurface(px, px)
      const c = s.getCanvas()
      c.clear(CK.TRANSPARENT)
      c.scale(scale * (PT / 25), scale * (PT / 25))
      c.translate(0.5, 0.5)
      for (const shape of shapes) c.drawPath(shape, paint)
      const file = `${id}${scale === 1 ? '' : `@${scale}x`}.png`
      fs.writeFileSync(path.join(dir, file), s.makeImageSnapshot().encodeToBytes())
      s.delete()
    }
    console.log('wrote', id, `(${component})`)
  }

  const art = path.join(ROOT, 'assets/artwork')
  fs.mkdirSync(art, { recursive: true })
  const brass = new CK.Paint()
  brass.setAntiAlias(true)
  brass.setColor(CK.Color(BRASS[0], BRASS[1], BRASS[2], 1))
  brass.setStyle(CK.PaintStyle.Stroke)
  brass.setStrokeWidth(ART_STROKE)
  brass.setStrokeCap(CK.StrokeCap.Round)
  brass.setStrokeJoin(CK.StrokeJoin.Round)
  for (const [id, component] of pairs) {
    const shapes = iconNode(component).map(toPath)
    const s = CK.MakeSurface(ART, ART)
    const c = s.getCanvas()
    c.clear(CK.Color(0, 0, 0, 1))
    c.translate((ART - ART_ICON) / 2, (ART - ART_ICON) / 2)
    c.scale(ART_ICON / 24, ART_ICON / 24)
    for (const shape of shapes) c.drawPath(shape, brass)
    fs.writeFileSync(path.join(art, `icon-${id}.png`), s.makeImageSnapshot().encodeToBytes())
    s.delete()
  }
  console.log('wrote artwork for', pairs.length, 'icons')
})
