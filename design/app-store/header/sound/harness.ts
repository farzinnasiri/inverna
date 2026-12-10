// Runs Inverna's own sound engine offline, in virtual time, and writes the result as raw float32 stereo.
//
//   node harness.js plan.json out.f32
//
// plan.json: { seconds, sampleRate, actions: [{ t, op, args }] }
// The engine expects a live AudioContext: timers, Date.now and a "running" state. Here the context is an
// OfflineAudioContext seen through a proxy that always reports "running", and every timer runs on the
// render clock: rendering stops every 10 ms, due timers and plan actions fire, then it carries on.
import { createNeuroSoundEngine } from '@/platform/audio'
import { PRESETS } from '@/core/sound/catalog'
import * as fs from 'node:fs'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const wa = require('node-web-audio-api')

type Timer = { id: number; at: number; fn: () => void; every?: number }
const realImmediate = setImmediate
let now = 0 // virtual ms
let nextId = 1
const timers = new Map<number, Timer>()
const g = globalThis as unknown as Record<string, unknown>
g.setTimeout = (fn: () => void, ms = 0) => { const id = nextId++; timers.set(id, { id, at: now + Math.max(0, ms), fn }); return id }
g.clearTimeout = (id: number) => { timers.delete(id) }
g.setInterval = (fn: () => void, ms = 0) => { const id = nextId++; timers.set(id, { id, at: now + ms, fn, every: Math.max(1, ms) }); return id }
g.clearInterval = g.clearTimeout
const epoch = 1_765_000_000_000
Date.now = () => epoch + Math.round(now)

const drain = () => new Promise<void>((r) => realImmediate(r))
async function runDue(): Promise<void> {
  for (;;) {
    let due: Timer | null = null
    for (const t of timers.values()) if (t.at <= now && (!due || t.at < due.at)) due = t
    if (!due) break
    if (due.every) due.at += due.every
    else timers.delete(due.id)
    due.fn()
    await drain()
  }
}

async function main() {
  const [planPath, outPath] = process.argv.slice(2)
  const plan = JSON.parse(fs.readFileSync(planPath!, 'utf8'))
  const sr: number = plan.sampleRate ?? 48000
  const frames = Math.round(plan.seconds * sr)
  const off = new wa.OfflineAudioContext(2, frames, sr)
  const ctx = new Proxy(off, {
    get(target, p) {
      if (p === 'state') return 'running'
      if (p === 'resume' || p === 'suspend' || p === 'close') return () => Promise.resolve()
      const v = target[p]
      return typeof v === 'function' ? v.bind(target) : v
    },
  })
  const engine = createNeuroSoundEngine({ createContext: () => ctx })
  const preset = (id: string) => PRESETS.find((p) => p.id === id)!.mix
  const ops: Record<string, (...a: any[]) => void> = {
    setMix: (id: string, over: object, fade: number) => engine.setMix({ ...preset(id), ...over }, fade),
    setMuffle: (a: number, r: number) => engine.setMuffle?.(a, r),
    setAmbientLevel: (l: number, r: number) => engine.setAmbientLevel?.(l, r),
    setMaster: (v: number, r: number) => engine.setMaster(v, r),
    setHarmonicKey: (k: string) => engine.setHarmonicKey?.(k as never),
    cue: (name: string, vol: number) => engine.cue(name as never, vol),
  }
  const actions: { t: number; op: string; args: unknown[] }[] = [...plan.actions].sort((a, b) => a.t - b.t)
  const quantum = 128 / sr
  const step = Math.round(0.01 / quantum) * quantum
  // every stop is registered before rendering starts (this runtime can't add one from inside a handler)
  const stops = Math.floor((plan.seconds - step) / step)
  for (let k = 0; k <= stops; k++) {
    const t = k * step
    off.suspend(t).then(async () => {
      now = t * 1000
      while (actions.length && actions[0]!.t <= t + 1e-9) {
        const a = actions.shift()!
        ops[a.op]!(...a.args)
        await drain()
      }
      await runDue()
      await drain()
      off.resume()
    })
  }
  const buf = await off.startRendering()
  const L = buf.getChannelData(0), R = buf.getChannelData(1)
  const inter = new Float32Array(frames * 2)
  for (let i = 0; i < frames; i++) { inter[2 * i] = L[i]!; inter[2 * i + 1] = R[i]! }
  fs.writeFileSync(outPath!, Buffer.from(inter.buffer))
  let peak = 0
  for (const v of inter) peak = Math.max(peak, Math.abs(v))
  console.log(`rendered ${plan.seconds}s, peak ${peak.toFixed(3)}`)
  process.exit(0)
}
main().catch((e) => { console.error(e); process.exit(1) })
