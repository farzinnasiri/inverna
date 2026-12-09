# Glossary

One name for each thing in Inverna. Use these words in code, copy, docs,
commits and conversation. When the word people see differs from the name in
code, both are listed; don't invent a third. New code takes its names from
here, and a new idea gets a row here first.

## The night

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Night** | One evening-to-morning, from noon to 06:00 the next day. Everything "tonight" belongs to one night. | `nightKey()` (`src/core/night.ts`) | day, date (for this) |
| **Bedtime** | The time they usually go to bed: the early edge of their sleep range. | `schedule.bedtime` | lights out (never, anywhere), sleep time |
| **Sleep range** | Bedtime plus "give or take": when they're usually asleep. 30 minutes either side unless changed (Inverna Premium, in Settings); learned from their nights: one moment per night, a sleep start over leaving the app, and the first sleep start over one more than 2 hours later (a wake in the night). | `schedule.rangeMinutes`, `src/core/sleepRange.ts` | window (that's the evening's warm-up window) |
| **Tonight's bedtime** | A bedtime changed for one night only, by tapping the time on Play. | `tonightBedtime` | override (in copy) |
| **Evening** | The hour before bedtime, when the night light starts warming and Play counts down to bed. | `evening` (`src/core/night.ts`) | pre-bed |
| **Wind down** | A timed stretch before sleep start. Play's bedtime bar ("Get ready for bed") opens the bedtime sheet; Start there begins it. It aims at their bedtime when that's 10 to 90 minutes away, is 15 minutes once bedtime has passed, and is otherwise their usual length (15, 30, 45 or 60); the time on the sheet steps through the others. The screen warms and dims, games ease, and it ends with the screen going dark. While it runs, the bar says "Getting ready · Stop" and Play counts down to the screen going dark, saying what it's doing ("Dimming the screen and slowing the sound"), then when ("The screen goes dark at 11:15 PM"), then a minute's warning. It never moves their bedtime. | `Session`, `src/core/session.ts`, `startWindDown` in `src/ui/windDown.ts`, `windDownLength` in `src/core/tonight.ts` | Unplug (marketing only; on screen only as onboarding's last button, "Let’s Unplug"), session (in copy), routine |
| **Going to sleep** | "I'm going to sleep": sleep start now. From a game it goes through the sleep sheet (the moon by Back, asking or not); from the bedtime bar while getting ready, or Kumiko's finished weave, it's at once. In a game it happens in place: Goodnight fades in over it and the game pauses and saves underneath. Always brings sound (tonight's, if nothing plays). | `goToSleep` in `src/ui/windDown.ts` | put my phone down, rest, finished |
| **Bedtime sheet** | Every way to bed in one sheet, one step at a time, at one height that never changes, with Back in the top corner and a big Next with Skip under it. Getting ready for bed: how sleepy (a moon that dozes off), how busy the mind (the water under it gets choppy), then three sounds with the best in the middle, picked and saying why, over three moments with icons (sound on, screen goes dark, sound fades). "Help me pick a sound" on Sounds: the same, and it plays the one kept. A nap: how long (the sleep waves, with "Not suggested" in deep sleep), the sound, then the breath. A game's moon at night: only the breath: hold the moon to breathe in, let go to breathe out, and the sheet fades to black with the screen. A sound tried here and not kept goes back to what was playing. | `BedtimeSheet`, `BedtimePictures`, `src/core/tonight.ts` | sleep sheet, check-in, confirm dialog |
| **Nap** | Going to sleep in the daytime (6 AM to 6 PM), from Play's "Take a nap" or a game's moon: how long (10 to 90 minutes, 20 at first, the last one remembered), a sound, one breath, then the dark screen; the sound fades when the nap ends. Up to 30 minutes wakes before deep sleep ("Good for a quick rest"), 35 to 75 may wake from it ("Not suggested"), 80 to 90 is a full cycle. Not tonight's sleep start, so nothing is recorded. The dark says "Have a good rest"; coming back 10 minutes or more later, it says "Good afternoon" (or morning, evening) and about how long they rested. | `takeANap` in `src/ui/windDown.ts`, `napKind` in `src/core/tonight.ts` | siesta, rest |
| **Wake-up alarm** | Inverna Premium. A time in Settings that rings the morning after each bedtime night (every morning with no bedtime days). It repeats by itself, so it rings whether or not Inverna was opened the night before. Tonight's plan in the bedtime sheet and Goodnight show it when it rings the next morning. On iOS 26 and later it's a real alarm (rings through silent mode and Focus, iOS asks once); before that, a notification that sounds once. | `wakeAlarm`, `src/core/alarm.ts`, `src/ui/alarms.ts`, `modules/inverna-alarms` | morning alarm, smart alarm |
| **Nap alarm** | Inverna Premium. The nap's "Wake me up at 3:15 PM" switch, on its first step; remembered for the next nap. It rings as the nap ends. While it's set, Play's bar says "Alarm at 3:15 PM · Turn off". | `napAlarm`, `napAlarmAt`, `setNapAlarm` in `src/ui/alarms.ts` | timer |
| **Sleep start** | The moment the night starts, however it came: a wind down reaching its end, or going to sleep. Every time, the same things: it's recorded, it becomes tonight's bedtime (so the night light and tonight's reminder follow an early night), the sound plays half an hour more and fades (All night stays all night), and Goodnight shows. On screen: "the screen goes dark". | `lightsOut` in `src/ui/windDown.ts` (code name only), `PLAYS_PAST_LIGHTS_OUT_MIN` | lights out (never, in the app, store, review notes or site), bedtime (that's the plan, not the moment) |
| **Goodnight** | The black screen after sleep start: "Goodnight" (with their first name, if they gave one), that they can lock their phone now, and how long the sound keeps playing; once the sound has faded, a button plays it again (the same half hour, the screen stays dark, nothing recorded). A tap anywhere comes back: to where they were within 20 minutes, after that never the game (Sounds at night, Play in the day). It doesn't outlive the night: opened more than 12 hours later, or on another night, it's gone (good morning may be there instead). Nothing else asks for anything while it shows. | `SessionCurtain`, `landingAfter` (`src/core/goodnight.ts`) | end screen |
| **Good morning** | The first visit in the daytime after a night's sleep (at least 3 hours since sleep start, at most 16; never after a nap): "Good morning" ("Good afternoon" after noon, "Good evening" after 5 PM) with their name, about how long they slept (sleep start to now, to the half hour), and one line of the day. A tap lifts it onto Play. | `morningDue`, `useSession.morning`, `copy.morning` | sleep report, stats |
| **Tonight's feel** | How sleepy they are and how busy their mind is, from the bedtime sheet's two sliders, kept for the night. The sleepy slider starts from the clock (the middle at bedtime, very sleepy two hours after); the mind starts from onboarding. It picks the sounds and feeds sleepiness and Kumiko's pacing. | `tonightFeel`, `TonightFeel`, `chooseSounds` in `src/core/tonight.ts` | check-in, survey, quiz, mood |
| **Reminder** | The notification an hour before bedtime. | `src/ui/rn/reminders.ts` | alert, push |
| **Reminder offer** | The sheet that now and then offers the reminder while it's off. | `ReminderOfferSheet`, `src/core/reminderOffer.ts` | nag, upsell |
| **Sleepiness** | How ready for sleep someone playing seems: their bedtime and sleep range, a wind down, tonight's feel, how long they've played, their pace against their own opening pace (or a game's own reading, like Kumiko's), the sound timer. One engine for every game; always 0 in the daytime. | `src/core/sleepiness.ts` | drowsiness score (in copy) |
| **Sleep prompt** | The moon by Back opening slowly over the game's name into one line in moonlight, "Sleepy? Let's sleep.", when sleepiness is high enough. A tap opens the sleep sheet; playing on folds it back, and it waits 15 minutes before asking again (three times at most a visit). Never felt, since they didn't cause it. | `SleepMoon`, `useSleepPrompt`, `stepPrompt` | bedtime nudge (the old sheet), handoff, popup |

## Games

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Game** | One of the 14 games. | `GameId`, `src/core/games/catalog.ts` | level, activity |
| **Best** | A game's best run, said in that game's own unit: "Best · 12 lines", "New best · 2,048 points". Games that count what you've finished show a plain total ("5 puzzles solved"), never a best. | `describeBest`, `HIGH_SCORE_SPECS`, `src/core/highscores.ts` | high score, personal best, record |
| **Kumiko** | The endless Japanese hairline loop-weaving game that adapts to your pace; its reading of how you've slowed feeds sleepiness. | `'kumiko'`, `src/core/games/kumiko/` | Comico, loops |
| **Panel** | One woven section in Kumiko; panels stack into one weave. | `KumikoBand`, `src/core/games/kumiko/` | band (that's Pulse), card, post |
| **Room** | A run of Kumiko panels ending on a crest. Its length shows as marks below the weave; finishing it pulls back to show the room. | `roomLength`, `roomStep`, `src/core/games/kumiko/` | level, chapter |
| **Tonight’s weave** | Kumiko's night: a few rooms (fewer on a short Sound timer). When the last crest closes, the weave is finished and the game offers rest. | `nightRooms`, `finishesNight`, `src/core/games/kumiko/` | session, run |
| **Lanterns** | The game where you turn pipe pieces to carry light up a tower of floors until every lantern glows. | `'lanterns'`, `src/core/games/lanterns/` | memory pairs (the game it replaced), pipes |
| **Floor** | One section of the Lanterns tower; its light leaves through the top into the next floor. | `LanternFloor`, `src/core/games/lanterns/` | level, stage |
| **Landing** | Every five floors of the Lanterns tower; at each one the light and the lamp change colour. | `landingOf`, `LANDING_FLOORS`, `src/core/games/lanterns/` | checkpoint, world |
| **Crest** | A traditional Japanese geometric motif woven into Kumiko. Closing its panel stamps its kanji seal on the weave and opens a room named for it, with the crest's lattice behind the weave; closing it in its canonical weave counts as discovering it. | `CrestPattern`, `src/core/games/kumiko/patterns.ts` | secret level, bonus |
| **Door** | The sheet before a game starts: continue or new game, nothing to choose. Difficulty comes from the sleep profile; it and any mode wait under More options in New game. | `gameDoor`, `GameShell` | lobby, menu |
| **Round** | One play of a game, from start to its end. | engine state | match, run |
| **Mode** | A game's way of playing (Classic, Endless, Pictures). | per engine | variant |
| **Difficulty** | Easy, Medium, Hard. | `Difficulty` | level |
| **Calm** | 0..1: how forgiving and slow a game is, from difficulty and the wind down. | `useCalm()`, engine `calm` | ease |

## Sound

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Sound** | Anything that plays on Sounds: a preset, their own sound, or Your mix. | — | track, soundscape (in copy) |
| **Preset** | One of the 12 sounds Inverna ships with. | `Preset`, `PRESETS` | template, built-in |
| **Your sound** | A sound they made and saved with a name and icon. | `CustomSound`, `customSounds` | custom preset, my mix |
| **Onboarding sound** | The sound made on onboarding's three sound pages, over the sound their answers matched (the base: its kind of hum, its chords or piano, its pulse and key stay). First the four sounds of nature, each off, low, medium or high (a lens in a ring: tap the glass for on or off, − and + under it or a finger along the ring for how loud). All four arrive on, the matched sound's own ones at their level and the rest low, so they hear the whole sound and take away what they don't like; each icon plays while its sound does, faster and bigger when louder, and every change answers with a ripple and its level in place of its name for a moment. Then a page for soft noise (`hum` in code) and a page for soft chords (soft piano when the base has a piano), each a picture that follows one slider like the busy-mind page's: None, A little, Some, A lot. Its pages say it's theirs to make ("A sound of your own"); no name while they make it. Kept, a page after the recap introduces it: "Meet", its icon in glass, its two-word name, "Made by you", and what's in it ("Hushed embers"). Saved as their sound and tonight's sound when they keep it, free tier or not; skipped, nothing is saved. The details stay the Composer's. | `SimpleSound`, `simpleMix`, `simpleSoundName` (`src/core/sound/simpleSound.ts`), `SoundBuilder` | mini composer, wizard |
| **Your mix** | Changes made in the Composer that aren't saved yet. Always the Composer's icon (sliders), in the app, on the Sounds tab and on the lock screen. | `settings.mix`, id `'custom'`, icon `'mix'` | draft (in copy) |
| **Composer** | The sheet where a sound is made and changed. Reached by holding a sound in Sounds (or the orb, for what's playing) and tapping Fine-tune, or by + to make a new one. Free users keep one saved sound: the one from onboarding, or one made here when they have none. | `MixSheet`, `StudioTarget` | studio, mixer (in copy) |
| **Layer** | One sound in a mix with its own fader: rain, waves, fire, wind, brown, pink, white noise. | `LayerId`, `mix.layers` | channel, track |
| **Soft chords** | The four held notes under a sound. **Chord colour** is their mood (Wistful, Nocturne, ...). | `padGain`, `harmonicKey` | pad, key (in copy) |
| **Pulse** | The slow rhythm woven into a sound: Off, Evening (α), In bed (θ), Asleep (δ). **Strength** is Gentle or Strong. | `band`, `bandGain`, `modulationDepth` | binaural beats, brainwaves (in copy) |
| **Sound timer** | When the sound fades out, and nothing more. In Sounds, the button beside the volume. Sleep start overrides it (half an hour past it), except All night. | `sleepTimer`, `PLAYS_PAST_LIGHTS_OUT_MIN` | sleep timer (old name), timer alone |
| **Pin** | A game kept on Play's first page, in the order they chose (press and hold, Pin; to change the order, hold a pin, Reorder pins, and drag them, then Done). Up to five. Also a sound kept at the front of Sounds' first page (hold a sound: its card has Fine-tune and Pin; up to four, so some of Inverna's always show beside them). Putting a pin on is Premium; taking one off is always free. The sound made in onboarding is pinned for everyone. | `pinnedGames`, `playOrder`, `pinnedSounds`, `soundPages` | favourite (that's learned from plays) |
| **Page** | Play shows the games a page at a time, sideways like Sounds: nine equal tiles to a page, three by three, so fourteen games make one full page and one of five. | `placeGames`, `src/core/games/arrange.ts` | grid, bento |
| **Orb** | The glass sphere on Sounds that plays and shows the sound. | `SoundField` | dial |
| **Ribbon** | The strands of light on Play that move with the sound. | `SoundRibbon` | waveform |
| **Breath** | Pull any tab down past its top to breathe in, hold for a count of four, let go: a wave of light leaves the island and crosses the scene (and Play's tiles), with a rolled chord in the key that's playing. Until they've tried it, Play now and then **invites** them: a pulse of light rises into the island. | `IslandBreath`, `useBreathInvite`, `breatheIn` / `breatheOut` / `beckon` (`src/core/backdrop/sim.ts`), cue `exhale` | pull to refresh, easter egg |

## Screen and look

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Night light** | Warmth and brightness of the whole screen; **Adaptive** follows bedtime. | `NightFilterOverlay`, `warmth`, `brightness` | filter (in copy) |
| **Calibration** | How they like the night light at its darkest: warmth and brightness, each set on its own **dial** (onboarding's two light pages, brightness then warmth, or Settings → Recalibrate in the same order). Adaptive heads there instead of its own night level. One is kept for a dark room and one for a lit room, judged by the phone's screen brightness when it was set; between the two, it blends. | `lightCalibrations`, `nightLevel`, `withCalibration` (`src/core/night.ts`), `LightDial`, `LightCalibrator` | glow, preset, profile |
| **Hint** | One control lit with the rest of the screen dimmed and two lines under it: "Get ready for bed" on Play in the evening, and a game's moon when it asks. Gone for good once they use the control; otherwise at most once a night, three nights in all. | `src/core/hints.ts`, `Spotlight`, `useHintTarget` | tooltip, coach mark, walkthrough (that's Kumiko's) |
| **Licences** | Settings → Licences: the open-source notices for the libraries in the app, generated by `scripts/licenses.mjs`. Libraries under the standard MIT text are listed by their copyright lines above one copy of it; any other text is shown whole. | `LICENSE_GROUPS` (`src/ui/licenses.generated.ts`) | credits, acknowledgements |
| **Screen-reader board** | With VoiceOver on, Hue, Thread, Weave and Cascade lay a button over each square, read as its row, column and what's on it; a double tap plays it. Nothing changes for anyone else. | `ScreenReaderGrid` (`src/ui/rn/games/ScreenReaderGrid.tsx`) | accessibility mode |
| **Scene** | The living picture behind the tabs, one per preset; a mix weaves several. | `BackdropId`, `src/ui/rn/backdrop/` | wallpaper, background animation |
| **Sheet** | Anything that slides up from the bottom. | `Sheet` | modal, popup |
| **Guide** | The second sheet that explains a Composer section. | `GuideSheet` | info, help |
| **Tinted glass** | How something selected, suggested or primary looks. | `GLASS_TINT` | highlight, outline |
| **Ambient clock** | The one 30 fps timer every moving picture steps on. | `useAmbientTime` | frame loop |
| **Cover** | A sheet or curtain over the screen; moving pictures behind it rest, and the scene keeps what it showed until the cover lifts, then washes into what changed (a mix made in the Composer). | `useCovered` | overlay |

## Buying and records

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Free tier** | What everyone has without paying: three games, four sounds, the one sound they made in onboarding (changed and saved again, never added to), adaptive night light, wind down, sound timer, the bedtime sheet's sound picks. | `src/core/access.ts` | trial, lite |
| **Inverna Premium** | The one-time purchase that opens everything else: all games and sounds, unlimited saved sounds, manual light, custom timers, sleep range, and the alarms. Once seen in a run of the app it stays until the next launch. | `useUnlock`, `isAppUnlocked`, `src/platform/store.*.ts` | subscription, pro, Full Unlock |
| **Paywall** | The sheet that offers Inverna Premium, opened from whatever locked thing was tapped, from the Free capsule, and by Play's offers (half height, once a night; on the first night after they're back from a game or Sounds, naming it). | `PaywallSheet`, `useNav().openPaywall` | upgrade screen |
| **Play's offers** | The one queue for what Play asks by itself: Inverna Premium, the reminder offer, their first name. One per visit to Play, only when nothing else is open (no sheet, hint, calibration or Goodnight), and the Premium offer only once the App Store has said they don't own it. | `nextPlayOffer` (`src/core/playOffers.ts`), `usePlayOffers` | popups, prompts |
| **Offer code** | A code from us that makes Inverna Premium free or cheaper, made in App Store Connect and redeemed in Apple's own sheet ("Redeem code" on the paywall), the App Store app, or a redemption link. Apple prices it and checks it; Inverna only asks StoreKit afterwards whether Premium is owned. | `redeemCode` (`src/platform/store.native.ts`), `useUnlock().redeem` | coupon, promo code (Apple's old, retired kind) |
| **Free capsule** | The small "Free" capsule in Play's top corner whenever they're on the free tier: the way back to the paywall. | `FreeDoor` | badge, banner |
| **Rating prompt** | Apple's own rating sheet, asked rarely. | `src/ui/rn/reviewPrompt.ts`, `src/core/reviewPrompt.ts` | review popup |

## The apps

| Term | What it is |
|---|---|
| **Inverna** | The App Store app (`com.oooflabs.inverna`). |
| **Inverna Internal** | The release build for your own phone (`com.oooflabs.inverna.internal`), ad hoc. |
| **Inverna Dev** | The development build that loads code from Metro (`com.oooflabs.inverna.dev`). |
