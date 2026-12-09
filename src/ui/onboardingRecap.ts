import { formatBedtime12h, rangeCentre, type Schedule } from '@/core/night'
import type { PhoneHabit, SleepProfile } from '@/core/profile'
import { onboarding as copy } from './copy'

/** "a", "a or b", "a, b or c": how someone lists what they do. */
function orList(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`
}

/** The busy-mind stage they set, as the question shows it. */
export function mindStageOf(mind: number): string {
  const stages = copy.mind.stages
  return stages[Math.min(stages.length - 1, Math.floor(mind * stages.length))]!
}

/** The night light's dial in words: "warm", "dim", on its page as they turn it. */
export function warmthInWords(step: number): string {
  return copy.recap.warmthWords[step] ?? copy.recap.warmthWords[3]!
}
export function brightnessInWords(step: number): string {
  return copy.recap.brightnessWords[step] ?? copy.recap.brightnessWords[3]!
}

/** What they set on the light pages, when they kept it (skipped, it isn't said back), and whether their own sound comes next. */
export interface RecapExtras {
  /** Each dial they kept, in steps; null for one they skipped. */
  light?: { warmthStep: number | null; brightnessStep: number | null } | null
  /** They kept their own sound: it's shown to them next, so the recap ends with "one more thing". */
  soundNext?: boolean
  /** Question pages they skipped: nothing is said back for those (their answer is only Inverna's default). */
  skipped?: readonly string[]
}

/** The question pages a recap line can answer: its step dot comes down to light it. */
export type RecapPage = 'bedtime' | 'mind' | 'habits' | 'brightness' | 'warmth' | 'sound' | 'noise' | 'music'

/** A line of the recap, and the question page it answers. */
export interface RecapLine {
  text: string
  page: RecapPage
}

/**
 * The closing bridge's words: each answer said back to them (when they fall
 * asleep, how busy their mind is, what they do in bed, how they like their
 * screen; a skipped question isn't said back), then that Inverna will use them, said simply (`copy.recap.closing`);
 * or, when their own sound is shown next, "one more thing".
 */
export function composeRecap(
  profile: SleepProfile,
  schedule: Schedule,
  extras: RecapExtras = {},
): { lines: RecapLine[]; closing: string; button: string } {
  const clock = formatBedtime12h(rangeCentre(schedule))
  const verbs = profile.habits
    .filter((h): h is Exclude<PhoneHabit, 'other'> => h !== 'other')
    .map((h) => copy.recap.habitVerbs[h])
  const skipped = new Set(extras.skipped ?? [])
  const lines: RecapLine[] = (
    [
      { text: copy.recap.asleep(clock), page: 'bedtime' },
      { text: copy.recap.mind(mindStageOf(profile.mind)), page: 'mind' },
      { text: verbs.length > 0 ? copy.recap.habits(orList(verbs)) : copy.recap.habitsNone, page: 'habits' },
    ] as RecapLine[]
  ).filter((line) => !skipped.has(line.page))
  // One line for the night light, "warm and dim", or the one dial they set; its drop comes from the last of them.
  const w = extras.light?.warmthStep ?? null
  const b = extras.light?.brightnessStep ?? null
  if (w !== null && b !== null) lines.push({ text: copy.recap.light(copy.recap.both(warmthInWords(w), brightnessInWords(b))), page: 'warmth' })
  else if (w !== null) lines.push({ text: copy.recap.light(warmthInWords(w)), page: 'warmth' })
  else if (b !== null) lines.push({ text: copy.recap.light(brightnessInWords(b)), page: 'brightness' })
  // Their sound isn't said here: the next page shows it to them.
  return extras.soundNext
    ? { lines, closing: copy.recap.closingMore, button: copy.recap.buttonMore }
    : { lines, closing: copy.recap.closing, button: copy.recap.button }
}
