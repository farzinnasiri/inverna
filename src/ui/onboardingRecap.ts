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

/**
 * The closing bridge's words: each answer said back to them (when they fall
 * asleep, how busy their mind is, what they do in bed), then that Inverna will
 * use them, said simply (`copy.recap.closing`).
 */
export function composeRecap(profile: SleepProfile, schedule: Schedule): { lines: [string, string, string]; closing: string } {
  const clock = formatBedtime12h(rangeCentre(schedule))
  const verbs = profile.habits
    .filter((h): h is Exclude<PhoneHabit, 'other'> => h !== 'other')
    .map((h) => copy.recap.habitVerbs[h])
  return {
    lines: [
      copy.recap.asleep(clock),
      copy.recap.mind(mindStageOf(profile.mind)),
      verbs.length > 0 ? copy.recap.habits(orList(verbs)) : copy.recap.habitsNone,
    ],
    closing: copy.recap.closing,
  }
}
