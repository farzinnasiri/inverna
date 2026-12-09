# TestFlight: external testing (Inverna)

TestFlight builds are Inverna itself (`com.oooflabs.inverna`, app
6839721977): the build the Night testers get is the build that goes to App
Review. Apple reviews the first build of each version for external testers
(Beta App Review); later builds of the same version usually go straight
through. Internal testers need no review.

Set with `asc` (see the `asc-testflight-orchestration` skill):

```sh
asc testflight app-localizations create --app 6839721977 --locale en-US \
  --description "<Beta app description>" --feedback-email support@inverna.app \
  --marketing-url https://inverna.app --privacy-policy-url https://inverna.app/privacy
asc testflight review edit --id 6839721977 --contact-first-name … --contact-last-name … \
  --contact-email … --contact-phone … --demo-account-required=false --notes "<Notes for Beta App Review>"
asc testflight groups create --app 6839721977 --name "Night testers" --feedback-enabled
asc builds add-groups --build-id <build> --group <group id>
asc builds test-notes create --build-id <build> --locale en-US --whats-new "<What to Test>"
asc testflight review submit --build-id <build> --confirm
```

(`asc builds add-groups` refuses a build waiting for review; the raw API call
`POST /v1/betaGroups/<group>/relationships/builds` accepts it.)

Set up on Inverna on 2026-12-06: the en-US beta description, feedback email
and links; the Beta App Review contact and notes below; the external group
**Night testers** (`f0e39228-7d97-4c62-a227-1c4cb7538fa5`, feedback on,
public link https://testflight.apple.com/join/BKW15sdC capped at 50 testers).
Internal testers get every build with no review. Build 1 (1.0.0, commit
`ac0afe7`) was added to Night testers and submitted for Beta App Review the
same day.

The old separate Inverna Beta app (`com.oooflabs.inverna.beta`, app
6839721993) was removed from App Store Connect on 2026-12-06.

Export compliance needs no answer per build: `ITSAppUsesNonExemptEncryption`
is `false` in `app.config.ts`.

## Beta app description (testers see it in TestFlight)

```text
Inverna is for the last hour of your day. Instead of scrolling in bed, play a calm game, put on a sleep sound, and let the screen get warmer and dimmer as bedtime gets closer.

What's inside:
• 14 slow games with no timers, streaks or ads. Kumiko, Pond and Settle are free.
• Sleep sounds made live on your phone, and a Composer to make your own.
• A night light that warms and dims the screen toward bedtime.
• Get ready for bed: the screen dims and the sound slows down, then the screen goes dark.

Everything works offline. No account, and no data collected.

In TestFlight, Inverna Premium is a test purchase: you won't be charged.
```

## Notes for Beta App Review (Apple only)

```text
Inverna is an offline evening wind-down app: 14 games, sleep sounds synthesized live on the device, and a warm night light. No account or login is needed.

- In-app purchase: one non-consumable, com.oooflabs.inverna.unlock ("Inverna Premium"), unlocks all games and sounds, more saved sounds, manual light, Sound timer lengths, a nap alarm and pins. Free: Kumiko, Pond and Settle, 4 sounds, one saved sound. Tap any locked game, or Settings → Inverna Premium. The sheet has Buy, Restore, Redeem and Privacy.
- Background audio: on Sounds, play a sound and lock the device; it keeps playing and fades with the Sound timer.
- Nap alarm (Premium): Play → Take a nap → "Wake me up at …". On iOS 26 and later it is an AlarmKit alarm (iOS asks permission the first time); before iOS 26 it is a local notification.
- Notifications are local bedtime reminders, off until the user turns them on. The microphone is never used or requested.
```

## What to Test (per build)

Build 5:

```text
Thanks for testing! Please use Inverna at night, in bed, for a few nights.

• If you're new, go through the first setup. If your phone's volume is low, it asks you to turn it up.
• In the evening, tap "Get ready for bed" on Play and pick a sound.
• Play a game, or a few, until you feel sleepy. Does the moon ask you to sleep at the right time? Tell us if it asks too early or too late.
• Lock your phone with a sound playing. Does it keep playing, and fade when it should?
• In the daytime, take a nap from Play. Try the nap alarm.
• If you wake up in the night, open Inverna. You can play your sound again from the dark screen.
• In the morning, open Inverna. Does it say good morning?
• Try Inverna Premium. In TestFlight it's a test purchase, so you won't be charged.

Tell us anything that was confusing, too bright, too loud, or kept you awake: take a screenshot in the app to send feedback through TestFlight.
```
