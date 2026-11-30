# Glossary

One name for each thing in Inverna. Use these words in code, copy, docs,
commits and conversation. When the word people see differs from the name in
code, both are listed; don't invent a third. New code takes its names from
here, and a new idea gets a row here first.

## The night

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Night** | One evening-to-morning, from noon to 06:00 the next day. Everything "tonight" belongs to one night. | `nightKey()` (`src/core/night.ts`) | day, date (for this) |
| **Bedtime** | The time they usually go to bed: the early edge of their sleep range. | `schedule.bedtime` | lights out, sleep time |
| **Sleep range** | Bedtime plus "give or take": when they're usually asleep. 30 minutes either side unless changed (Full Unlock, in Settings); learned from their nights. | `schedule.rangeMinutes`, `src/core/sleepRange.ts` | window (that's the evening's warm-up window) |
| **Tonight's bedtime** | A bedtime changed for one night only, by tapping the time on Play. | `tonightBedtime` | override (in copy) |
| **Evening** | The hour before bedtime, when the night light starts warming and Play counts down to bed. | `evening` (`src/core/night.ts`) | pre-bed |
| **Unplug** | A timed session they start with one tap on Play's Unplug bar (15, 30, 45 or 60 minutes; the last length is remembered, and it's 15 by default once it's bedtime or later): the screen warms and dims, games ease, and it ends at lights out. The sound plays on half an hour past lights out, then fades. "Unplug" is the button and the verb; "Unplugging" while it runs. | `Session`, `src/core/session.ts`, `src/ui/windDown.ts` (code still says wind-down) | wind down (old name), session (in copy), routine |
| **Goodnight** | The curtain at the end of an unplug. | `SessionCurtain` | end screen |
| **Check-in** | Two questions ("How was your day?", "How do you feel right now?") that suggest tonight's games and sound. Only when asked ("Help me pick a sound"); it never opens by itself. | `NightCheckIn`, `src/core/tonight.ts` | survey, quiz |
| **Game of the Night** | One playable game suggested close to bedtime, based on the check-in or usual preference. Tap its button on Play. | `gameOfTheNight` | recommendation engine |
| **Reminder** | The notification an hour before bedtime. | `src/ui/rn/reminders.ts` | alert, push |
| **Reminder offer** | The sheet that now and then offers the reminder while it's off. | `ReminderOfferSheet`, `src/core/reminderOffer.ts` | nag, upsell |
| **Bedtime nudge** | The in-game prompt at bedtime ("It's your bedtime"). | `bedtimeNudge` | reminder (that's the notification) |

## Games

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Game** | One of the 14 games. | `GameId`, `src/core/games/catalog.ts` | level, activity |
| **Kumiko** | The endless Japanese hairline loop-weaving game that adapts to your pace and offers a quiet sleep timer when you slow down. | `'kumiko'`, `src/core/games/kumiko/` | Comico, loops |
| **Panel** | One woven section in Kumiko; panels stack into one weave. | `KumikoBand`, `src/core/games/kumiko/` | band (that's Pulse), card, post |
| **Room** | A run of Kumiko panels ending on a crest. Its length shows as marks below the weave; finishing it pulls back to show the room. | `roomLength`, `roomStep`, `src/core/games/kumiko/` | level, chapter |
| **Tonight’s weave** | Kumiko's night: a few rooms (fewer on a short sleep timer). When the last crest closes, the weave is finished and the game offers rest. | `nightRooms`, `finishesNight`, `src/core/games/kumiko/` | session, run |
| **Lanterns** | The game where you turn pipe pieces to carry light up a tower of floors until every lantern glows. | `'lanterns'`, `src/core/games/lanterns/` | memory pairs (the game it replaced), pipes |
| **Floor** | One section of the Lanterns tower; its light leaves through the top into the next floor. | `LanternFloor`, `src/core/games/lanterns/` | level, stage |
| **Landing** | Every five floors of the Lanterns tower; at each one the light and the lamp change colour. | `landingOf`, `LANDING_FLOORS`, `src/core/games/lanterns/` | checkpoint, world |
| **Crest** | A traditional Japanese geometric motif woven into Kumiko. Closing its panel stamps its kanji seal on the weave and opens a room named for it, with the crest's lattice behind the weave; closing it in its canonical weave counts as discovering it. | `CrestPattern`, `src/core/games/kumiko/patterns.ts` | secret level, bonus |
| **Door** | The screen before a game starts: continue, new game, difficulty, mode. | `gameDoor`, `GameShell` | lobby, menu |
| **Round** | One play of a game, from start to its end. | engine state | match, run |
| **Mode** | A game's way of playing (Classic, Endless, Pictures). | per engine | variant |
| **Difficulty** | Easy, Medium, Hard. | `Difficulty` | level |
| **Calm** | 0..1: how forgiving and slow a game is, from difficulty and Unplug. | `useCalm()`, engine `calm` | ease |

## Sound

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Sound** | Anything that plays on Sounds: a preset, their own sound, or Your mix. | — | track, soundscape (in copy) |
| **Preset** | One of the 12 sounds Inverna ships with. | `Preset`, `PRESETS` | template, built-in |
| **Your sound** | A sound they made and saved with a name and icon. | `CustomSound`, `customSounds` | custom preset, my mix |
| **Your mix** | Changes made in the Composer that aren't saved yet. | `settings.mix`, id `'custom'` | draft (in copy) |
| **Composer** | The sheet where a sound is made and changed. | `MixSheet`, `StudioTarget` | studio, mixer (in copy) |
| **Layer** | One sound in a mix with its own fader: rain, waves, fire, wind, brown, pink, white noise. | `LayerId`, `mix.layers` | channel, track |
| **Soft chords** | The four held notes under a sound. **Chord colour** is their mood (Wistful, Nocturne, ...). | `padGain`, `harmonicKey` | pad, key (in copy) |
| **Pulse** | The slow rhythm woven into a sound: Off, Relax (α), Drift off (θ), Deep sleep (δ). **Strength** is Gentle or Strong. | `band`, `bandGain`, `modulationDepth` | binaural beats, brainwaves (in copy) |
| **Slow down before bed** | The pulse and sound slowing across the hour before bedtime. | `autoDescent`, `descent` (`src/core/sound/arc.ts`) | descent (in copy) |
| **Sound timer** | When the sound fades out, and nothing more. Unplug overrides it (half an hour past lights out), except All night. | `sleepTimer`, `PLAYS_PAST_LIGHTS_OUT_MIN` | sleep timer (old name), timer alone |
| **Pin** | A game kept on Play's first page, in the order they chose (press and hold, Pin; move a pin earlier or later from its preview). Up to five. | `pinnedGames`, `playOrder` | favourite (that's learned from plays) |
| **Page** | Play shows the games a page at a time, sideways like Sounds: seven on each of two pages. The first game on a page is wide. | `placeGames`, `src/core/games/arrange.ts` | grid, bento |
| **Orb** | The glass sphere on Sounds that plays and shows the sound. | `SoundField` | dial |
| **Ribbon** | The strands of light on Play that move with the sound. | `SoundRibbon` | waveform |
| **Breath** | Pull any tab down past its top to breathe in, hold for a count of four, let go: a wave of light leaves the island and crosses the scene (and Play's tiles), with a rolled chord in the key that's playing. Until they've tried it, Play now and then **invites** them: a pulse of light rises into the island. | `IslandBreath`, `useBreathInvite`, `breatheIn` / `breatheOut` / `beckon` (`src/core/backdrop/sim.ts`), cue `exhale` | pull to refresh, easter egg |

## Screen and look

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Night light** | Warmth and brightness of the whole screen; **Adaptive** follows bedtime. | `NightFilterOverlay`, `warmth`, `brightness` | filter (in copy) |
| **Scene** | The living picture behind the tabs, one per preset; a mix weaves several. | `BackdropId`, `src/ui/rn/backdrop/` | wallpaper, background animation |
| **Sheet** | Anything that slides up from the bottom. | `Sheet` | modal, popup |
| **Guide** | The second sheet that explains a Composer section. | `GuideSheet` | info, help |
| **Tinted glass** | How something selected, suggested or primary looks. | `GLASS_TINT` | highlight, outline |
| **Ambient clock** | The one 30 fps timer every moving picture steps on. | `useAmbientTime` | frame loop |
| **Cover** | A sheet or curtain over the screen; moving pictures behind it rest. | `useCovered` | overlay |

## Buying and records

| Term | What it is | In code | Don't say |
|---|---|---|---|
| **Free tier** | What everyone has without paying: three games, four sounds, one saved sound, adaptive night light, unplug, sound timer, check-in. | `src/core/access.ts` | trial, lite |
| **Full Unlock** | The one-time purchase that opens everything else: all games and sounds, unlimited saved sounds, manual light. Once seen in a run of the app it stays until the next launch. | `useUnlock`, `isAppUnlocked`, `src/platform/store.*.ts` | subscription, premium, pro |
| **Paywall** | The sheet that offers Full Unlock, opened from whatever locked thing was tapped, and the last page of onboarding. | `PaywallSheet`, `useNav().openPaywall` | upgrade screen |
| **Rating prompt** | Apple's own rating sheet, asked rarely. | `src/ui/rn/reviewPrompt.ts`, `src/core/reviewPrompt.ts` | review popup |

## The apps

| Term | What it is |
|---|---|
| **Inverna** | The App Store app (`com.oooflabs.inverna`). |
| **Inverna Beta** | The TestFlight app (`com.oooflabs.inverna.beta`). |
| **Inverna Dev** | The development build that loads code from Metro (`com.oooflabs.inverna.dev`). |
