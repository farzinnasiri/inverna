import { useEffect, useRef, useState } from 'react'
import { AppState, Platform } from 'react-native'
import { useIsFocused, usePathname } from 'expo-router'
import { useShallow } from 'zustand/react/shallow'
import { GAMES } from '@/core/games/catalog'
import { hintDue } from '@/core/hints'
import { canUseManualLight } from '@/core/access'
import { calibrationHours, nightKey, nightPhase } from '@/core/night'
import { nextPlayOffer, type PlayOffer } from '@/core/playOffers'
import { presetById } from '@/core/sound/catalog'
import { descentOf, isUp, takesScreen } from '@/core/sessionState'
import { openWhenQuiet } from '@/ui/rn/promptGate'
import { useHints } from '@/ui/state/hints'
import { useNav } from '@/ui/state/nav'
import { useSession } from '@/ui/state/session'
import { currentSchedule, useSettings } from '@/ui/state/settings'
import { currentTonight, useSound } from '@/ui/state/sound'
import { isAppUnlocked, useUnlock } from '@/ui/state/unlock'

/** On the night they onboard, sitting on Play this long with nothing open brings the Inverna Premium sheet. */
const WAIT_ON_PLAY_MS = 25_000
/** How long Play settles before an offer comes up: longer for Inverna Premium at launch, so Play is seen first. */
const OPEN_DELAY_MS: Record<PlayOffer, number> = { calibrate: 2000, premium: 2300, reminder: 1500, name: 1500, windDownHint: 2600 }

/**
 * Play's offers, one at a time (core/playOffers decides which): setting the
 * night light, Inverna Premium, the bedtime reminder, their first name. Each waits until Play is in
 * front, nothing else is open and nothing is being touched (`openWhenQuiet`),
 * and only one comes per visit to Play. Everything here reacts to what the
 * person did (came back from a game, from Sounds, sat still), not to a clock,
 * so it holds however they wander through the app.
 */
export function usePlayOffers(now: Date, sheetOpen: boolean): void {
  const playFocused = useIsFocused()
  const pathname = usePathname()
  // Anything else up (a sheet, the light calibrator, a hint) or Goodnight (lifted for a moment too): no offer, and a pending one is cancelled.
  const goodnight = useSession((s) => takesScreen(s.phase) || isUp(s.phase))
  const hintShowing = useHints((s) => s.active !== null)
  const anySheetOpen =
    useNav(
      (s) =>
        s.bedtime !== null || s.mixOpen || s.reminderOffer || s.nameOffer || s.calibrateOffer || s.paywall !== null || s.calibrating,
    ) ||
    sheetOpen ||
    goodnight ||
    hintShowing
  const paywallOpen = useNav((s) => s.paywall !== null)
  // Free only once StoreKit has answered that it isn't bought: never offer it
  // to a buyer while it's still being asked, or when StoreKit couldn't say.
  const free = useUnlock((s) => s.status !== 'checking' && !s.ownershipUnknown && !isAppUnlocked(s))
  const manualAllowed = useUnlock((s) => canUseManualLight(isAppUnlocked(s)))

  const settings = useSettings(
    useShallow((s) => ({
      reminders: s.reminders,
      onboarded: s.onboarded,
      onboardedNight: s.onboardedNight,
      reminderOfferAt: s.reminderOfferAt,
      reminderOfferDeclines: s.reminderOfferDeclines,
      userName: s.userName,
      nameOfferAt: s.nameOfferAt,
      nameOfferDeclines: s.nameOfferDeclines,
      launchPaywallAt: s.launchPaywallAt,
      launchPaywallDeclines: s.launchPaywallDeclines,
      calibrated: s.lightCalibrations.length > 0,
      adaptiveLight: s.adaptiveLight,
      calibrateOfferAt: s.calibrateOfferAt,
      calibrateOfferDeclines: s.calibrateOfferDeclines,
      playedEver: Object.values(s.plays).some((n) => (n ?? 0) > 0),
      windDownHint: s.hints.windDown,
    })),
  )
  const winding = useSession((s) => descentOf(s.phase) !== null)

  // Where they went from Play, and whether they've come back from anywhere this launch.
  const awayFrom = useRef<string | null>(null)
  const wasFocused = useRef(playFocused)
  const [cameBack, setCameBack] = useState(false)
  const [askedThisVisit, setAskedThisVisit] = useState(false)
  useEffect(() => {
    if (!playFocused) awayFrom.current = pathname
  }, [playFocused, pathname])
  useEffect(() => {
    if (playFocused && !wasFocused.current) setCameBack(true)
    // Leaving Play ends the visit: the next ask may come when they're back.
    if (!playFocused) setAskedThisVisit(false)
    wasFocused.current = playFocused
  }, [playFocused])
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background') {
        setAskedThisVisit(false)
        awayFrom.current = null
      }
    })
    return () => sub.remove()
  }, [])

  // Any Inverna Premium sheet counts as tonight's, however it opened (a locked
  // tile, Sounds, Settings), so the queue never shows it again the same night.
  useEffect(() => {
    if (!paywallOpen) return
    setAskedThisVisit(true)
    const at = useSettings.getState().launchPaywallAt
    if (at === null || nightKey(new Date(at)) !== nightKey(new Date())) useSettings.getState().set({ launchPaywallAt: Date.now() })
  }, [paywallOpen])

  // A while on Play with nothing open and nothing done.
  const [waitedOnPlay, setWaitedOnPlay] = useState(false)
  useEffect(() => {
    if (waitedOnPlay || !playFocused || anySheetOpen) return
    const t = setTimeout(() => setWaitedOnPlay(true), WAIT_ON_PLAY_MS)
    return () => clearTimeout(t)
  }, [waitedOnPlay, playFocused, anySheetOpen])

  const offer = nextPlayOffer(
    {
      free,
      onboarded: settings.onboarded,
      onboardedNight: settings.onboardedNight,
      premium: { lastShownAt: settings.launchPaywallAt, declines: settings.launchPaywallDeclines },
      calibrate: {
        calibrated: settings.calibrated,
        adaptive: manualAllowed ? settings.adaptiveLight : true,
        nightHours: calibrationHours(currentSchedule(now), now),
        lastOfferAt: settings.calibrateOfferAt,
        declines: settings.calibrateOfferDeclines,
      },
      reminder: {
        reminders: settings.reminders || Platform.OS === 'web',
        lastOfferAt: settings.reminderOfferAt,
        declines: settings.reminderOfferDeclines,
      },
      name: {
        userName: settings.userName,
        lastOfferAt: settings.nameOfferAt,
        declines: settings.nameOfferDeclines,
      },
      triedSomething: settings.playedEver || cameBack,
      waitedOnPlay,
      askedThisVisit,
      // In the evening before bed (or past it), with no wind-down running: when "Get ready for bed" is the next thing to do.
      windDownHint: !winding && hintDue(settings.windDownHint, nightKey(now)) && nightPhase(currentSchedule(now), now).phase !== 'day',
    },
    now,
  )

  useEffect(() => {
    if (!playFocused || anySheetOpen || !offer) return
    return openWhenQuiet(() => {
      setAskedThisVisit(true)
      const set = useSettings.getState().set
      if (offer === 'calibrate') {
        set({ calibrateOfferAt: Date.now() })
        useNav.getState().setCalibrateOffer(true)
      } else if (offer === 'premium') {
        set({ launchPaywallAt: Date.now() })
        const lead = whatTheyJustEnjoyed(awayFrom.current)
        useNav.getState().openPaywall('launch', lead?.name, { peek: true, ...(lead ? { after: lead.kind } : null) })
      } else if (offer === 'reminder') {
        set({ reminderOfferAt: Date.now() })
        useNav.getState().setReminderOffer(true)
      } else if (offer === 'name') {
        set({ nameOfferAt: Date.now() })
        useNav.getState().setNameOffer(true)
      } else {
        useHints.getState().show('windDown')
      }
    }, OPEN_DELAY_MS[offer])
  }, [playFocused, anySheetOpen, offer])
}

/** The game they just came back from, or the sound they were choosing, for the sheet to name. */
function whatTheyJustEnjoyed(from: string | null): { kind: 'game' | 'sound'; name: string } | null {
  if (!from) return null
  const game = /^\/game\/([^/?]+)/.exec(from)?.[1]
  if (game) {
    const meta = GAMES.find((g) => g.id === game)
    return meta ? { kind: 'game', name: meta.name } : null
  }
  if (from.startsWith('/sounds')) {
    const { presetId, mixMeta } = useSound.getState()
    const tonight = currentTonight()
    const name = presetId ? presetById(presetId)?.name : (mixMeta?.title ?? tonight.saved?.name ?? presetById(tonight.presetId)?.name)
    return name ? { kind: 'sound', name } : null
  }
  return null
}
