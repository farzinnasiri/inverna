// A few rules that catch real bugs. No style rules: formatting isn't linted.
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'

const UI_HOOKS = new Set(['useAnimatedStyle', 'useDerivedValue', 'useAnimatedReaction', 'useAnimatedProps', 'usePathValue'])
const GESTURE_CALLBACKS = /^on(Begin|Start|Update|Change|End|Finalize|TouchesDown|TouchesMove|TouchesUp|TouchesCancelled)$/

function isFnNode(node) {
  return node && (node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression' || node.type === 'ArrowFunctionExpression')
}

function hasWorkletDirective(fn) {
  const first = fn?.body?.type === 'BlockStatement' ? fn.body.body[0] : null
  return Boolean(first && first.type === 'ExpressionStatement' && first.expression?.type === 'Literal' && first.expression.value === 'worklet')
}

function walkAst(node, visit) {
  if (!node || typeof node !== 'object') return
  visit(node)
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue
    const child = node[key]
    if (Array.isArray(child)) {
      for (const item of child) if (item && typeof item.type === 'string') walkAst(item, visit)
    } else if (child && typeof child.type === 'string') {
      walkAst(child, visit)
    }
  }
}

/**
 * Reanimated worklet safety (replaces the old 70-test AST scanner and covers `app/` too):
 * 1. In files with `'worklet'`, module-level functions must be defined before their callers
 *    (worklet compilation turns them into consts, so JS hoisting no longer applies).
 * 2. Functions running on the UI thread (`'worklet'` or Reanimated/Gesture callbacks) must
 *    not synchronously call plain module-level functions.
 */
const workletSafetyPlugin = {
  rules: {
    'worklet-safety': {
      meta: { type: 'problem', schema: [] },
      create(context) {
        return {
          Program(program) {
            const topFns = []
            for (const stmt of program.body) {
              const decl = stmt.type === 'ExportNamedDeclaration' ? stmt.declaration : stmt
              if (!decl) continue
              if (decl.type === 'FunctionDeclaration' && decl.id?.name && decl.body) {
                topFns.push({ name: decl.id.name, node: decl })
              } else if (decl.type === 'VariableDeclaration') {
                for (const d of decl.declarations) {
                  if (d.id?.type === 'Identifier' && isFnNode(d.init)) {
                    topFns.push({ name: d.id.name, node: d.init })
                  }
                }
              }
            }

            let hasAnyWorklet = false
            const uiFns = []
            walkAst(program, (n) => {
              if (isFnNode(n) && hasWorkletDirective(n)) {
                hasAnyWorklet = true
                uiFns.push(n)
              }
              if (n.type === 'CallExpression') {
                const c = n.callee
                const name = c?.type === 'Identifier' ? c.name : c?.type === 'MemberExpression' && c.property?.type === 'Identifier' ? c.property.name : ''
                if (UI_HOOKS.has(name) || GESTURE_CALLBACKS.test(name)) {
                  for (const arg of n.arguments) if (isFnNode(arg)) uiFns.push(arg)
                }
              }
            })

            if (hasAnyWorklet) {
              const indexOf = new Map(topFns.map((f, i) => [f.name, i]))
              topFns.forEach((fn, i) => {
                walkAst(fn.node.body, (n) => {
                  if (n.type === 'CallExpression' && n.callee?.type === 'Identifier') {
                    const targetIdx = indexOf.get(n.callee.name)
                    if (targetIdx !== undefined && targetIdx > i) {
                      context.report({
                        node: n,
                        message: `Worklet order: '${fn.name}' calls '${n.callee.name}', which is defined below it.`,
                      })
                    }
                  }
                })
              })
            }

            if (uiFns.length > 0) {
              const plain = new Set(topFns.filter((f) => !hasWorkletDirective(f.node)).map((f) => f.name))
              for (const fn of uiFns) {
                walkAst(fn.body, (n) => {
                  if (n.type === 'CallExpression' && n.callee?.type === 'Identifier' && plain.has(n.callee.name)) {
                    context.report({
                      node: n,
                      message: `'${n.callee.name}' is called on the UI thread but is not marked 'worklet'.`,
                    })
                  }
                })
              }
            }
          },
        }
      },
    },
  },
}

export default tseslint.config(
  { ignores: ['node_modules', 'dist', 'ios', 'android', 'public', '.expo', 'scripts', '*.config.*', 'design', 'build', 'site', 'modules', 'test-audience-runs'] },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser },
    plugins: { 'react-hooks': reactHooks, '@typescript-eslint': tseslint.plugin, inverna: workletSafetyPlugin },
    rules: {
      // Hooks called conditionally break state in ways tests rarely catch.
      'react-hooks/rules-of-hooks': 'error',
      // Shown, not failing: some omissions are deliberate (commented where they are).
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: ['**/*.test.*'],
    plugins: { inverna: workletSafetyPlugin },
    rules: {
      'inverna/worklet-safety': 'error',
    },
  },
  {
    // The pure core: same input, same output. Time and randomness come in as arguments.
    files: ['src/core/**/*.ts'],
    ignores: ['src/core/**/*.test.ts'],
    rules: {
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use createRng from src/core/rng.ts.' },
        { object: 'Date', property: 'now', message: 'Pass the time in as an argument.' },
      ],
      // It runs anywhere, and is tested without a device: no UI, no device APIs.
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['react', 'react-*', 'react-native', 'react-native-*', 'expo', 'expo-*', '@shopify/*', '@/ui', '@/ui/*', '@/platform', '@/platform/*'],
              message: 'The core is pure TypeScript: no React, no device APIs, no UI. Pass what it needs in as arguments.',
            },
          ],
        },
      ],
    },
  },
  {
    // Device APIs that have an adapter are used through it, so the web build and tests can stand in for them.
    files: ['src/ui/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    // The stores are the owners these rules point to.
    ignores: ['**/*.test.*', 'src/ui/state/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['expo-haptics', 'expo-notifications', 'react-native-audio-api', 'expo-sqlite', 'expo-sqlite/*', 'expo-iap'],
              message: 'Go through @/platform (haptics, notifications, sound, storage, store).',
            },
          ],
          // One text-size ceiling for the whole app (src/ui/rn/Text.tsx): past it, layouts cut words in half.
          paths: [
            {
              name: 'react-native',
              importNames: ['Text', 'TextInput'],
              message: "Use Text and TextInput from '@/ui/rn/Text' (they carry the text-size ceiling).",
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          // One owner for playback: a screen that starts, fades or stops the sound itself fights the sleep fade.
          selector: "CallExpression[callee.object.name='sound'][callee.property.name=/^(setMix|setMaster|setDescent|stop|scheduleSleepFade|cancelSleepFade|prepare)$/]",
          message: 'Playback goes through useSound (src/ui/state/sound.ts). Screens may only play cues.',
        },
        {
          // Reanimated's Animated.Text is react-native's Text underneath, without the ceiling (Kumiko's walkthrough ran off the screen).
          selector: "JSXMemberExpression[object.name='Animated'][property.name='Text']",
          message: "Use AnimatedText from '@/ui/rn/Text' (it carries the text-size ceiling).",
        },
        {
          // The look is flat: hairlines and glass, never drop shadows.
          selector: 'Property[key.name=/^(shadowColor|shadowOpacity|shadowRadius|shadowOffset|elevation|boxShadow)$/]',
          message: 'No shadows: use a hairline border or a glass surface.',
        },
      ],
    },
  },
  {
    // Nothing leaves the phone: no analytics, no crash reporting, no data over the network.
    files: ['src/**/*.{ts,tsx}', 'app/**/*.{ts,tsx}'],
    ignores: ['**/*.test.*'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: 'Inverna sends nothing off the phone. Change the privacy page first if that ever changes.' },
        { name: 'XMLHttpRequest', message: 'Inverna sends nothing off the phone.' },
        { name: 'WebSocket', message: 'Inverna sends nothing off the phone.' },
      ],
    },
  },
  {
    // An unawaited promise here is a sound or a save that silently fails.
    files: ['src/platform/**/*.ts', 'src/ui/state/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.web.ts'],
    languageOptions: { parserOptions: { project: './tsconfig.json', tsconfigRootDir: import.meta.dirname } },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
)
