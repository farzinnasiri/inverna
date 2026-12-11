// Builds site/public/js/scene.js (the app's backdrop for the website, see scene.ts)
// and copies Skia's web build next to it. Run with `make site-scene`.
import { copyFileSync, realpathSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dir, '../..')
const out = path.join(root, 'site/public/js')
// CanvasKit comes with react-native-skia; find it where pnpm put it.
const skia = realpathSync(path.join(root, 'node_modules/@shopify/react-native-skia'))
const canvaskit = path.resolve(skia, '../../canvaskit-wasm')

const result = await Bun.build({
  entrypoints: [path.join(import.meta.dir, 'scene.ts')],
  outdir: out,
  naming: 'scene.js',
  target: 'browser',
  format: 'esm',
  minify: true,
  define: { __DEV__: 'false', 'process.env.NODE_ENV': '"production"' },
  plugins: [
    {
      name: 'canvaskit',
      setup(build) {
        build.onResolve({ filter: /^canvaskit-wasm\// }, (args) => ({ path: path.join(canvaskit, args.path.slice('canvaskit-wasm/'.length)) }))
      },
    },
  ],
})
if (!result.success) {
  for (const log of result.logs) console.error(log)
  process.exit(1)
}
copyFileSync(path.join(canvaskit, 'bin/canvaskit.wasm'), path.join(out, 'canvaskit.wasm'))
for (const o of result.outputs) console.log(`${path.relative(root, o.path)}: ${Math.round(o.size / 1024)} KB`)
