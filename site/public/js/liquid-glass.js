/* Inverna Optical Liquid Glass Engine
 * Physically-based Apple Liquid Glass (iOS 26 / macOS Tahoe):
 * - Computes convex squircle bevel SDF & Snell's-law refraction displacement maps per element
 * - Generates matching directional Fresnel specular rim maps
 * - Injects per-element SVG <filter> with RGB chromatic dispersion + feDisplacementMap
 * - Tracks pointer coordinates for live specular bevel glints across all browsers
 * Zero external dependencies.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

let svgRoot = null;
let filterSeq = 0;

function ensureSvgRoot() {
  if (svgRoot) return svgRoot;
  svgRoot = document.createElementNS(SVG_NS, 'svg');
  svgRoot.setAttribute('aria-hidden', 'true');
  svgRoot.setAttribute('focusable', 'false');
  svgRoot.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;overflow:hidden;';
  const defs = document.createElementNS(SVG_NS, 'defs');
  svgRoot.appendChild(defs);
  document.body.appendChild(svgRoot);
  return svgRoot;
}

/* Rounded-rectangle signed distance function (negative inside, 0 on border) */
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inn = Math.min(Math.max(qx, qy), 0);
  return out + inn - r;
}

/* Convex squircle height profile h(t) = (1 - (1 - t)^4)^(1/4) and Snell refraction */
function buildOpticalMaps(width, height, radius, opts) {
  const w = Math.max(24, Math.min(640, Math.round(width)));
  const h = Math.max(20, Math.min(640, Math.round(height)));
  const scale = w / Math.max(1, width);
  const r = Math.min(radius * scale, w * 0.5, h * 0.5);
  const bezel = Math.max(6, Math.min(opts.bezel * scale, Math.min(w, h) * 0.42));

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = w;
  dispCanvas.height = h;
  const dCtx = dispCanvas.getContext('2d');
  const dImg = dCtx.createImageData(w, h);
  const dData = dImg.data;

  const specCanvas = document.createElement('canvas');
  specCanvas.width = w;
  specCanvas.height = h;
  const sCtx = specCanvas.getContext('2d');
  const sImg = sCtx.createImageData(w, h);
  const sData = sImg.data;

  const halfW = w * 0.5;
  const halfH = h * 0.5;
  const ior = opts.ior ?? 1.52;
  const eps = 0.75;

  // First pass: raw refraction vectors + track max magnitude for normalization
  const vecX = new Float32Array(w * h);
  const vecY = new Float32Array(w * h);
  let maxMag = 0.0001;

  for (let y = 0; y < h; y++) {
    const py = y + 0.5 - halfH;
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - halfW;
      const dist = sdRoundedBox(px, py, halfW, halfH, r);
      const idx = y * w + x;

      if (dist >= 0) continue; // outside rounded rect

      const depth = -dist; // distance inward from edge
      if (depth >= bezel) continue; // flat interior

      // Outward unit normal via central differences of SDF
      const nxRaw = sdRoundedBox(px + eps, py, halfW, halfH, r) - sdRoundedBox(px - eps, py, halfW, halfH, r);
      const nyRaw = sdRoundedBox(px, py + eps, halfW, halfH, r) - sdRoundedBox(px, py - eps, halfW, halfH, r);
      const nLen = Math.hypot(nxRaw, nyRaw) || 1;
      const nx = nxRaw / nLen;
      const ny = nyRaw / nLen;

      // Normalized distance into bezel: t = 0 at outer edge, 1 at inner flat plateau
      const t = Math.max(0.002, Math.min(0.999, depth / bezel));
      const omt = 1 - t;
      // Convex squircle derivative dh/dt = (1-t)^3 / (1 - (1-t)^4)^(3/4)
      const hVal = Math.pow(Math.max(1e-5, 1 - omt * omt * omt * omt), 0.25);
      const slope = Math.min(5.5, (omt * omt * omt) / Math.pow(Math.max(1e-4, hVal), 3));

      // Incident angle theta1 = atan(slope); Snell's law: sin(theta2) = sin(theta1) / ior
      const theta1 = Math.atan(slope);
      const sinT2 = Math.sin(theta1) / ior;
      const theta2 = Math.asin(Math.max(-0.99, Math.min(0.99, sinT2)));
      // Lateral displacement proportional to tan(theta1 - theta2) * thickness
      const mag = Math.tan(theta1 - theta2) * (hVal * bezel * 0.65);

      // Refract inward (opposite outward normal)
      const dx = -nx * mag;
      const dy = -ny * mag;
      vecX[idx] = dx;
      vecY[idx] = dy;
      const m = Math.hypot(dx, dy);
      if (m > maxMag) maxMag = m;

      // Specular Fresnel rim highlight (strongest near outer edge, catches -45 deg key light + 135 deg bounce)
      const edgeFalloff = Math.pow(1 - t, 2.4);
      const keyDot = Math.max(0, -(nx * 0.68 + ny * 0.73));
      const bounceDot = Math.max(0, nx * 0.62 + ny * 0.78);
      const rim = edgeFalloff * (0.14 + Math.pow(keyDot, 1.8) * 0.92 + Math.pow(bounceDot, 2.2) * 0.34);

      const p4 = idx * 4;
      const bright = Math.min(255, Math.round(rim * 255 * opts.specular));
      // Slight cool-white key + faint violet-gold tint on bounce
      sData[p4] = Math.min(255, Math.round(bright * (1.0 + bounceDot * 0.08)));
      sData[p4 + 1] = Math.min(255, Math.round(bright * (0.98 + keyDot * 0.02)));
      sData[p4 + 2] = Math.min(255, Math.round(bright * (1.06)));
      sData[p4 + 3] = Math.min(255, Math.round(rim * 210 * opts.specular));
    }
  }

  for (let i = 0; i < w * h; i++) {
    const p4 = i * 4;
    const rx = vecX[i] / maxMag;
    const ry = vecY[i] / maxMag;
    dData[p4] = Math.max(0, Math.min(255, Math.round(128 + rx * 127)));
    dData[p4 + 1] = Math.max(0, Math.min(255, Math.round(128 + ry * 127)));
    dData[p4 + 2] = 128;
    dData[p4 + 3] = 255;
  }

  dCtx.putImageData(dImg, 0, 0);
  sCtx.putImageData(sImg, 0, 0);

  return {
    dispUrl: dispCanvas.toDataURL('image/png'),
    specUrl: specCanvas.toDataURL('image/png'),
    maxDisp: Math.min(opts.maxScale, (maxMag / scale) * opts.strength),
  };
}

const PRESETS = {
  pill: { bezel: 22, strength: 2.0, maxScale: 36, blur: 1.4, dispersion: 0.12, specular: 0.88, saturate: 1.9, brightness: 1.12 },
  card: { bezel: 30, strength: 1.65, maxScale: 28, blur: 10.0, dispersion: 0.08, specular: 0.42, saturate: 1.55, brightness: 1.03 },
  thumb: { bezel: 16, strength: 2.1, maxScale: 28, blur: 1.2, dispersion: 0.12, specular: 0.92, saturate: 1.95, brightness: 1.16 },
  orb: { bezel: 42, strength: 2.3, maxScale: 40, blur: 1.8, dispersion: 0.14, specular: 0.78, saturate: 1.9, brightness: 1.12 },
};

function createSvgFilter(id, w, h, maps, opts) {
  const filter = document.createElementNS(SVG_NS, 'filter');
  filter.setAttribute('id', id);
  filter.setAttribute('x', '0%');
  filter.setAttribute('y', '0%');
  filter.setAttribute('width', '100%');
  filter.setAttribute('height', '100%');
  filter.setAttribute('color-interpolation-filters', 'sRGB');

  const sR = (maps.maxDisp * (1 + opts.dispersion)).toFixed(2);
  const sG = maps.maxDisp.toFixed(2);
  const sB = (maps.maxDisp * (1 - opts.dispersion)).toFixed(2);

  filter.innerHTML = `
    <feGaussianBlur in="SourceGraphic" stdDeviation="${opts.blur}" result="blurred"/>
    <feImage href="${maps.dispUrl}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="dispMap"/>
    <feDisplacementMap in="blurred" in2="dispMap" scale="${sR}" xChannelSelector="R" yChannelSelector="G" result="dispR"/>
    <feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanR"/>
    <feDisplacementMap in="blurred" in2="dispMap" scale="${sG}" xChannelSelector="R" yChannelSelector="G" result="dispG"/>
    <feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="chanG"/>
    <feDisplacementMap in="blurred" in2="dispMap" scale="${sB}" xChannelSelector="R" yChannelSelector="G" result="dispB"/>
    <feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="chanB"/>
    <feBlend in="chanR" in2="chanG" mode="screen" result="rg"/>
    <feBlend in="rg" in2="chanB" mode="screen" result="refracted"/>
    <feImage href="${maps.specUrl}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="specMap"/>
    <feBlend in="refracted" in2="specMap" mode="screen"/>
  `;
  return filter;
}

/* Detect Chromium support for SVG url() inside backdrop-filter */
function supportsSvgBackdropFilter() {
  const ua = navigator.userAgent;
  const isChromium = /Chrome|Chromium|Edg\//.test(ua) && !/Firefox/.test(ua);
  return isChromium && CSS.supports('backdrop-filter', 'blur(2px)');
}

export function initLiquidGlass() {
  const els = [...document.querySelectorAll('[data-liquid-glass]')];
  if (!els.length) return;

  const useSvg = supportsSvgBackdropFilter();
  const defs = useSvg ? ensureSvgRoot().querySelector('defs') : null;

  for (const el of els) {
    const presetKey = el.dataset.liquidGlass || 'card';
    const opts = PRESETS[presetKey] || PRESETS.card;
    const filterId = `lg-opt-${++filterSeq}`;
    let lastW = 0;
    let lastH = 0;
    let timer = 0;

    function rebuild() {
      if (!useSvg || !defs) return;
      const rect = el.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w < 16 || h < 16) return;
      if (Math.abs(w - lastW) < 3 && Math.abs(h - lastH) < 3) return;
      lastW = w;
      lastH = h;

      const cs = getComputedStyle(el);
      let radius = parseFloat(cs.borderTopLeftRadius) || 28;
      if (cs.borderTopLeftRadius.includes('%')) radius = Math.min(w, h) * 0.5;
      radius = Math.min(radius, Math.min(w, h) * 0.5);

      const maps = buildOpticalMaps(w, h, radius, opts);
      const old = defs.querySelector(`#${filterId}`);
      const next = createSvgFilter(filterId, w, h, maps, opts);
      if (old) old.replaceWith(next);
      else defs.appendChild(next);

      el.style.setProperty('--lg-filter', `url(#${filterId}) saturate(${Math.round(opts.saturate * 100)}%) brightness(${opts.brightness})`);
      el.classList.add('has-lg-filter');
    }

    if (useSvg) {
      const ro = new ResizeObserver(() => {
        clearTimeout(timer);
        timer = setTimeout(rebuild, 70);
      });
      ro.observe(el);
      requestAnimationFrame(rebuild);
    }

    // Live interactive specular glint tracking on pointer hover
    el.addEventListener(
      'pointermove',
      (e) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) return;
        const x = ((e.clientX - r.left) / r.width) * 100;
        const y = ((e.clientY - r.top) / r.height) * 100;
        el.style.setProperty('--lg-mx', `${x.toFixed(1)}%`);
        el.style.setProperty('--lg-my', `${y.toFixed(1)}%`);
      },
      { passive: true },
    );
  }
}
