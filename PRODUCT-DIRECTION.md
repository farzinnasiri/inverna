# Inverna: product direction

What Inverna stands for, why it took the shape it has, and what was tried and dropped. Read it before proposing a feature.

## Where it started

Farzin noticed that playing Tetris slowly in bed, with no speed-up, calmed his ADHD mind better than scrolling did. Calm music helped too. Inverna puts the two together: classic games, sleep sounds, and a screen that warms and dims toward bedtime.

## Who it's for

People whose problem is the phone itself: evening scrollers, racing minds that need something for the hands, and mobile gamers stuck on "one more round". It isn't for people who already have a working screen-free routine.

## Principles

1. **Replace the scroll; don't lecture about it.** Give the hands something calm to do, then help the person stop. No shame, streaks, leaderboards or ads.
2. **Bedtime is the pivot.** The app behaves differently depending on where tonight stands. Past bedtime, it notices and offers what makes sense.
3. **Bedtime is a range, not a target.** People have a usual time, give or take, and the app learns the real range from real nights. It never tries to fix anyone's bedtime.
4. **The app decides; the person doesn't configure.** Onboarding shapes the app around the person, then play history takes over. Ask only what can't be inferred.
5. **Each concept does one job.** The sound timer is just a timer, getting ready for bed is one tap, going to sleep is one tap, and the check-in is two questions. When two features overlap, merge them or cut one.
6. **Calm is a parameter.** As the night goes on, games get slower and gentler, never harder.
7. **Nothing leaves the phone.** No server, account, analytics or crash reporting. This is a promise to users, not a technical detail.
8. **Honest words.** It helps; it doesn't cure. No brainwave numbers or neuroscience claims. The app talks like a calm person.
9. **Feel is the identity.** Glass that reacts to a living backdrop, a scene for each sound, and transitions that feel like stepping into a game and back out. Performance work has to keep that.
10. **iPhone first.** The web build is only for looking at screens. Android is parked.

## Why things are the way they are

- **Games** are the real classics under their own names, not variations. A game that doesn't fit the family gets replaced. Every game has a clear picture of success; Pond was rebuilt because it didn't have one.
- **Play** fits on one screen with no vertical scroll, and the games page sideways. Its order starts from a quiet first guess (Kumiko and Lanterns, then the game that best fits onboarding's answers, then the rest by those answers), then follows play counts, and stays fixed for the night, so tiles never move while someone is using it. Every tile is the same size, so no game has to win a bigger spot. Pins come first, and reordering them is a separate mode, because a long press inside a sideways pager fought the pager. Locked games show on the free tier so people learn there's more.
- **The wind down's** job is "help me stop, starting now". One tap ("Get ready for bed") starts it; the screen warms and dims, games ease, then the screen goes dark, and the sound plays on a while and then fades.
- **Going to sleep's** job is "I'm done, let me put the phone down". One tap, from anywhere it's needed, is sleep start now: the game is saved, the sound plays half an hour more, and the screen goes to Goodnight so the phone can lock.
- **The sound timer** only decides when the sound fades. Sleep start overrides it, except when the timer is set to all night.
- **Words on screen are what a person would say** ("Get ready for bed", "I'm going to sleep"), not product names. "Unplug" is for marketing.
- **The check-in** asks two questions with positive answers as well as negative ones, and opens only when the person asks for help picking a sound. When it opened by itself, most testers quit right there.
- **Onboarding** introduces the app, asks a few questions that set a starting point (including that first guess at the games, never announced), then asks for a first name. Rain starts on the first screen, with mute in view. There are no explanatory subtitles.
- **Money:** free to start, then one Full Unlock purchase for everything. Apple's own rating prompt, asked rarely and only of regular users.
- **Personal touches** (Farzin's own story, a breath gesture at the Dynamic Island) are there for delight and have to cost nothing in stability.

## Later: ideas not built yet

Parked on purpose, not rejected. Each waits for real use to show it's needed. Anything here learns on the phone only (principle 7).

- **Sound picks that learn.** The bedtime sheet's three sounds come from a fixed rule today (`chooseSounds` and `fitScore` in `src/core/tonight.ts`): each sound's traits, read from its mix (steady, music, slow pulse), are scored against the two sliders. Three gaps, for when there's enough use to learn from:
  - **It doesn't learn from choices.** It never notices that someone always picks Rain, or always skips the middle one. Next step: lean the ranking toward the sounds they keep, and away from the ones they pass over.
  - **It doesn't use how their nights went.** Nights after a sound that came before a quick lights out, or a good morning, could count in that sound's favour.
  - **The traits are a rough reading of the mix,** not checked against how people actually sleep with each sound. They should be tuned against what people actually choose and keep.
- **Starting a sound without being asked to every night.** Coming back to Inverna at night, it's silent until they start a sound. Most nights they start one, often the same one, so the app asks a question every night that it already knows the answer to. Playing it by itself on open answers for them, so that's out (see Tried and dropped). The fix is to get the answer once, or to take it from something they're already doing. Still open: is the pain the tap every night, or the room feeling empty for the first few seconds? If it's the tap, 1 and 2 together; if it's the silence, something else (maybe a short sound on opening that doesn't keep playing).
  1. **Learn the habit, then ask once.** If they've started a sound within a minute of opening on most recent evenings (say 4 of the last 5), ask once: "You start a sound most nights. Should Inverna start it when you open the app?" Yes makes it their own setting, which they can turn off in Settings; no means it never asks again. Small to build.
  2. **The sound comes with what they came to do.** Getting ready already starts a sound; opening a game in the evening doesn't, so they still go back and press play. If an evening game started tonight's sound too, starting a sound stops being a separate job, and a few seconds of silence on Play doesn't matter. Turning it off once in the game's sound button keeps it off.
  3. **Start it from outside the app.** A Control Center or Lock Screen button ("Play tonight's sound") and a Shortcuts action, so Sleep Focus can start it at bedtime. Fixes the most, but it's native work (a widget extension). Worth it once people are seen reaching for the sound from outside the app.

## Tried and dropped

Each of these was proposed or built, then rejected. Don't bring one back without new evidence.
- Analytics and remote error logging.
- A hard paywall before the app opens.
- A wind-down sheet asking "how long?" every time.
- A sleep timer that did more than time the sound.
- The check-in opening by itself.
- Suggesting games for tonight: "Suggested tonight" tints on tiles, then Game of the Night. Nobody asked for it; the order by play counts already puts their games first. (Play first is a different thing, from what users said: going to bed sent them straight to a dark screen, though playing is why they came. It shows once, after they've said how they feel and picked a sound, and each game has a reason that's true of them.)
- Every game on one screen.
- Moving the bedtime to fix people's sleep, or re-asking onboarding questions to change it.
- Opening straight into a playable Pond.
- Big yellow buttons, white squares behind icons, and several titles on one card.
- A "Replay intro" button. Erase all data already starts over.
- Playing tonight's sound by itself when the app opens, even softly, only in the evening and only when the phone isn't on silent. It decides for them, and a sound that starts on its own is a surprise.
