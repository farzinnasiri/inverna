/**
 * Inverna's voice: the words the app says, in one place.
 *
 * Inverna talks like a calm friend, one idea at a time, in plain words people
 * actually use ("go to bed", "fall asleep", "relax"). Source of truth for the
 * wording: design/copy/copy.json and design/copy/VOICE.md.
 * The user's name is used sparingly: greetings and reminders, not every line.
 */

/** "Good evening" or "Good evening, Sam". */
export const named = (line: string, name: string) => (name.trim() ? `${line}, ${name.trim()}` : line)

export function greeting(hour: number, name: string): string {
  const part = hour < 5 ? 'Hello' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return named(part, name)
}

/** The breath from the island: pull Play down to breathe in, hold, let go. */
export const breath = {
  in: 'Breathe in',
  hold: 'Hold',
  letGo: 'Let go',
  out: 'Breathe out',
  /** Play's invitation, under the island, until they've tried it. */
  invite: 'Pull down to breathe',
}

export const play = {
  /**
   * Said the way a person would say it. "Wind down" is the name inside the
   * product (GLOSSARY.md); "Unplug" is for marketing only.
   */
  windDown: 'Get ready for bed',
  /** The same bar in the daytime: a nap, not bedtime. */
  takeANap: 'Take a nap',
  /** After "Get ready for bed" on the bar when bed is close: how long until it ("43 min"). */
  timeToBed: (time: string) => `· ${time}`,
  timeToBedLabel: (time: string) => `Get ready for bed. ${time} until bed.`,
  takeANapHint: 'Choose how long, pick a sound, then one breath and the screen goes dark.',
  /** The moon beside the bar while getting ready: sleep now, without waiting for the end (no breath here). */
  goingToSleep: 'I’m going to sleep',
  goingToSleepHint: 'The screen goes dark now. Your sound keeps playing for half an hour.',
  /** The bar after Goodnight was lifted for a moment while the sound plays: one tap back to the dark. */
  backToSleep: 'Back to sleep',
  backToNap: 'Back to your nap',
  backToSleepHint: 'The screen goes dark again. Your sound keeps playing.',
  soundUntil: (clock: string) => `Your sound plays until ${clock}`,
  soundAllNight: 'Your sound plays all night',
  /** On the bar while getting ready: tapping it asks first (StopSheet). */
  stopWindDown: 'Stop',
  endWindDownHint: 'Shows what happens next, and lets you stop',
  windDownHint: 'Asks how you feel and picks a sound. Then the screen dims and the sound slows down, then the screen goes dark.',
  /** The bar while a wind-down runs (tapping it stops). The time is said here, not in the hero above. */
  gettingReady: 'Getting ready for bed',
  /** Under it, on the bar. */
  gettingReadyDark: (clock: string) => `Screen goes dark at ${clock}`,
  gettingReadyLabel: (clock: string) => `Getting ready for bed. The screen goes dark at ${clock}.`,
  /** Under the hero while getting ready: what's changing (when is on the bar). */
  readyDoing: (dimming: boolean, slowing: boolean) =>
    dimming && slowing ? 'Dimming the screen and slowing the sound' : dimming ? 'Dimming the screen' : slowing ? 'Slowing the sound' : '',
  /** Playing before a nap: the same bar and countdown, heading for the nap. */
  napNext: 'Nap coming up',
  napNextAt: (clock: string) => `Starts at ${clock}`,
  napNextLabel: (clock: string) => `Your nap starts at ${clock}.`,
  napNow: 'Time for your nap',
  startNap: 'Start my nap now',
  startNapHint: 'The screen goes dark now. Your sound keeps playing.',
  /** Tapping the sound pill (not its play button) opens Sounds. */
  soundOpenHint: 'Opens Sounds. Touch and hold to switch sounds here.',
  /** A game's sound button: a tap turns the sound off or on, a hold lists the sounds. */
  soundHoldHint: 'Touch and hold to switch sounds.',
  /** Top corner of Play whenever they're on the free tier: the way back to Inverna Premium. */
  freeBadge: 'Free',
  freeBadgeLabel: 'Free version. Opens Inverna Premium.',
  /** In a game's peek: put it on Play's first page, or take it off. */
  pin: 'Pin',
  unpin: 'Unpin',
  /** In a pinned game's peek: move the pins around by dragging. */
  reorder: 'Reorder pins',
  reorderDone: 'Done',
  reorderDoneHint: 'Ends reordering',
  /** Read out on a pin while reordering. */
  pinPosition: (n: number, of: number) => `${n} of ${of}`,
  pinsFull: 'First page is full',
  pinnedLabel: 'pinned',
  /** Afternoon: one idea, when bed is. */
  bedtimeIs: (bedtime: string) => `Bedtime is at ${bedtime}`,
  tonightBedtimeIs: (bedtime: string) => `Tonight's bedtime is ${bedtime}`,
  /** Setup was skipped: the bedtime is Inverna's starting guess, not theirs. */
  bedtimeForNow: (bedtime: string) => `Bedtime ${bedtime} for now · tap to change`,
  /** Past bedtime: no telling off, just an open door. */
  pastBig: (name: string) => (name.trim() ? `Still up, ${name.trim()}?` : 'Still up?'),
  pastSub: 'Get ready for bed whenever you like',
  /** Between the early and late edge of their usual range. */
  rangeBig: (name: string) => named('Good night', name),
  rangeSub: (lateEdge: string) => `Your usual sleep time, until ${lateEdge}`,
  peekHint: 'Press and hold to see what it is, or to pin it',
  peekPlay: 'Play',
  peekPlays: (n: number) => (n === 1 ? 'Played once' : `Played ${n} times`),
  peekNew: 'Not played yet',
  restBig: (name: string) => named('Rest well', name),
  restSub: 'I’m here if you need a sound',
  morningSub: 'Hope you slept well',
  /** `dayBed`: their bedtime is in the daytime (a night shift), so "tonight" would be wrong. */
  daytimeBig: (name: string, dayBed = false) =>
    name.trim() ? `Good to see you, ${name.trim()}` : dayBed ? 'See you later' : 'See you tonight',
  noBedtimeBig: 'When do you go to bed?',
  noBedtimeSub: 'Tap to set a bedtime',
}

/**
 * The bedtime sheet: getting ready for bed, a nap, going to sleep, and Help me
 * pick a sound, all one sheet with one step at a time. Two sliders say how
 * they feel (or one says how long the nap is), then the sound picked for them
 * and what will happen, in a few words each.
 */
export const bedtimeSheet = {
  next: 'Next',
  skip: 'Skip',
  start: 'Start',
  sleepyTitle: 'How sleepy are you?',
  sleepyLabel: 'Sleepy',
  sleepyStages: ['Wide awake', 'A little sleepy', 'Sleepy', 'Very sleepy'],
  mindTitle: 'How busy is your mind?',
  mindLabel: 'Your mind',
  /** The same words as onboarding's busy-mind page. */
  mindStages: ['Quiet', 'A little busy', 'Busy', 'Very busy'],
  /** Lowercased into "You're sleepy and your mind is busy." */
  sleepyWords: ['wide awake', 'a little sleepy', 'sleepy', 'very sleepy'],
  mindWords: ['quiet', 'a little busy', 'busy', 'very busy'],
  /** Help me pick a sound: under each picture, the word in colour and one plain line. */
  mindLines: ['Nothing much on your mind.', 'A few thoughts drifting by.', 'Lots going round in your head.', 'Your thoughts won’t slow down.'],
  bodyTitle: 'How does your body feel?',
  bodyLabel: 'Your body',
  bodyStages: ['Heavy', 'Calm', 'Fidgety', 'Restless'],
  bodyWords: ['heavy', 'calm', 'fidgety', 'restless'],
  bodyLines: ['Heavy, ready to sink into bed.', 'Calm and comfortable.', 'A bit fidgety.', 'You can’t keep still.'],
  /** The day so far: in the morning only the morning. */
  dayTitle: (hour: number) => (hour < 12 ? 'How’s your morning been?' : hour < 17 ? 'How’s your day been?' : 'How was your day?'),
  dayStages: ['Easy', 'Okay', 'Busy', 'Hard'],
  dayWords: ['easy', 'okay', 'busy', 'hard'],
  dayParts: { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' },
  /** Lowercased into the line under the day. */
  dayPartWords: ['morning', 'afternoon', 'evening'],
  /** A part of the day that hasn't come yet. */
  later: 'Later',
  dayMorning: 'Your morning so far.',
  daySame: 'About the same all day.',
  dayHardest: (part: string) => `Hardest in the ${part}.`,
  dayEasiest: (part: string) => `Easiest in the ${part}.`,
  /** Under "Sounds for you", once they've answered. */
  pickLine: (mind: string, body: string, day: string) => `${mind.charAt(0).toUpperCase()}${mind.slice(1)} mind, ${body} body, ${day} day.`,
  pickTitle: 'Sounds for you',
  /** The sound map: across, then down, and where they are on it. */
  map: { steady: 'Steady', music: 'Music', light: 'Light', deep: 'Deep', you: 'You', suggested: 'Suggested' },
  /** Help me pick a sound's timer, beside the sounds; remembered for next time. */
  timer: 'Sound timer',
  /** The pick's timer with no length: it plays until they stop it, at any hour. */
  untilStopped: 'Until I stop',
  timerLabel: (value: string) => `Sound timer, ${value}`,
  timerHint: 'Changes when the sound fades out',
  feelLine: (sleepy: string, mind: string) => `You’re ${sleepy} and your mind is ${mind}.`,
  soundTitle: 'A sound for tonight',
  napSoundTitle: 'A sound for your nap',
  /** Under the sound in the middle, picked for how they feel. */
  bestTag: 'Best for now',
  playingTag: 'Playing now',
  /** A sound row's own button, for VoiceOver (with the sound's name). */
  playSound: 'Play',
  pauseSound: 'Pause',
  /** Help me pick a sound: the last step's button. */
  play: 'Play',
  done: 'Done',
  /** What will happen, a few words under each time. */
  now: 'Now',
  soundOn: 'Sound on',
  darkAt: 'Screen goes dark',
  bedtime: 'Your bedtime',
  soundOff: 'Sound fades',
  allNight: 'All night',
  soundStays: 'Sound stays on',
  napDark: 'Screen goes dark',
  /** The time the screen goes dark is a button: it steps through the lengths. */
  lengthLabel: (clock: string, minutes: number) => `The screen goes dark at ${clock}, in ${minutes} minutes`,
  lengthHint: 'Changes how long you get ready',
  minutes: (m: number) => (m === 60 ? '1 hour' : m === 90 ? '1½ hours' : `${m} min`),
  napTitle: 'How long do you want to rest?',
  napLabel: 'Your nap',
  awake: 'Awake',
  deepSleep: 'Deep sleep',
  /** What waking at that length is like: a tag, then one plain line. */
  nap: {
    /** One line each: it never wraps. */
    fresh: { tag: 'Good for a quick rest', line: 'You wake up before deep sleep, feeling fresh.' },
    groggy: { tag: 'Not suggested', line: 'Waking in deep sleep can leave you tired and slow.' },
    full: { tag: 'A full nap', line: 'A full round of sleep, ending in light sleep.' },
  },
  /** Why each sound, in one line (the one in the middle also gets the line about how they feel). */
  why: {
    'theta-rain': 'Steady rain gives your mind one simple thing to follow.',
    nocturne: 'Slow piano and strings to help you let the day go.',
    hearth: 'A low, warm fire. Cosy and close.',
    'low-tide': 'Slow waves to breathe along with.',
    'deep-drift': 'A deep, soft hum with a slow pulse. Nothing to follow.',
    'still-horizon': 'Soft wind with very little going on.',
    'ink-reverie': 'Light rain and gentle keys for a calm mind.',
    'adagio-dusk': 'Soft strings that slow everything down.',
    starfield: 'A deep hum that drifts slowly, for very sleepy nights.',
    'amber-study': 'A warm fire and soft keys to wind down with.',
    'mist-pine': 'Forest air and soft rain. Calm and steady.',
    'midnight-cove': 'Deep, dark waves with a very slow pulse.',
  } as Record<string, string>,
  ownWhy: 'The sound you made.',
}

export const soundsHelp = {
  link: 'Help me pick a sound',
  create: 'Create',
}

/** The Mix studio: make a sound, hear it, save it. Plain words; the details are in its guides. */
export const studioCopy = {
  titleEdit: 'Composer',
  titleNew: 'New sound',
  silence: 'Silence. Raise a slider to begin.',
  rowChords: 'Chords',
  sounds: 'Sounds',
  noise: 'Noise',
  noiseWords: { brown: 'Low', pink: 'Middle', white: 'High' } as Record<string, string>,
  chords: 'Soft chords',
  pulse: 'Pulse',
  pulseStrength: 'Strength',
  guide: 'Guide',
  bands: {
    off: { name: 'Off', target: 'No pulse' },
    alpha: { name: 'Evening', target: 'Getting ready for bed' },
    theta: { name: 'In bed', target: 'Lying in bed, ready to sleep' },
    delta: { name: 'Asleep', target: 'Once you’re asleep' },
  },
  strengths: {
    subtle: { name: 'Gentle', sub: 'Barely there' },
    deep: { name: 'Strong', sub: 'A clearer beat' },
  },
  play: 'Play',
  pause: 'Pause',
  saveNew: 'Save as new',
  saveChanges: 'Save changes',
  saveAsNew: 'Save as a new sound',
  reset: 'Reset',
  nameTitle: 'Name your sound',
  detailsTitle: 'Details',
  save: 'Save',
  nameLabel: 'Name',
  namePlaceholder: 'Rainy cabin',
  hintLabel: 'A few words',
  hintOptional: 'Optional',
  hintPlaceholder: 'Rain on the roof, low hum',
  iconLabel: 'Icon',
  back: 'Back',
  /** Deleting one of their sounds: from its menu in Sounds or the Composer, then iOS's own alert. */
  delete: 'Delete',
  deleteSound: 'Delete sound',
  deleteTitle: (name: string) => `Delete “${name}”?`,
  deleteBody: 'It’s gone from this phone. This can’t be undone.',
  deleteCancel: 'Cancel',
  yourMix: 'Your mix',
  editHint: 'Touch and hold to fine-tune, pin or delete',
}

/** Holding a sound in Sounds (its menu): the Composer on it, and pinning it. */
export const soundPeek = {
  fineTune: 'Fine-tune',
  pin: 'Pin',
  pinnedLabel: 'pinned',
  premium: 'Inverna Premium',
  /** On the orb: hold it for the Composer, on what's playing. */
  orbHint: 'Touch and hold to fine-tune',
}

/** One line in a studio guide: what it is, and when to reach for it. */
export interface GuideRow {
  id: string
  name: string
  /** Small print after the name (a symbol, a rate). */
  tag?: string
  use: string
}

interface GuideSection {
  title?: string
  note?: string
  rows: GuideRow[]
}

interface StudioGuide {
  title: string
  intro: string
  sections: GuideSection[]
  tip?: string
}

/**
 * The (i) guides in the Composer, one per section. Every guide has the same
 * shape: a title, a one-line intro, short rows (what it is, then when it
 * helps), and a tip. Plain, short words.
 */
export const studioGuides: Record<'sounds' | 'noise' | 'chords' | 'pulse', StudioGuide> = {
  sounds: {
    title: 'Sounds',
    intro: 'Sounds from nature. Use one, or mix a few.',
    sections: [
      {
        rows: [
          { id: 'rain', name: 'Rain', use: 'Steady and calm. Good when your mind is busy.' },
          { id: 'waves', name: 'Waves', use: 'Slow and rolling. Good when your body feels tense.' },
          { id: 'fire', name: 'Fire', use: 'Warm, with soft crackles. Good on cold nights.' },
          { id: 'wind', name: 'Wind', use: 'Soft, with very little going on. Good when other sounds feel like too much.' },
        ],
      },
    ],
    tip: 'Start with one sound. Add another if it feels empty.',
  },
  noise: {
    title: 'Noise',
    intro: 'A steady hiss that hides the sounds that could wake you.',
    sections: [
      {
        rows: [
          { id: 'brown', name: 'Brown', tag: 'Low', use: 'Deep and soft. Hides traffic, snoring and a TV next door. Most people like this one best.' },
          { id: 'pink', name: 'Pink', tag: 'Middle', use: 'Hides a bit of everything. Try it if brown sounds muffled.' },
          { id: 'white', name: 'White', tag: 'High', use: 'Like a fan. Hides voices, doors and barking. Keep it low.' },
        ],
      },
    ],
    tip: 'Start with one noise at about half. Then add a sound from nature on top.',
  },
  chords: {
    title: 'Soft chords',
    intro: 'Soft music under your sound. Games play in the same key, so they always fit.',
    sections: [
      {
        title: 'Loudness',
        rows: [
          { id: 'up', name: 'Turn it up', use: 'If silence feels too empty, or music helps you relax.' },
          { id: 'down', name: 'Turn it down', use: 'If music keeps you thinking. All the way down turns it off.' },
        ],
      },
      {
        title: 'Colour',
        rows: [
          { id: 'd-dorian', name: 'Wistful', use: 'A little sad and dreamy. Nice on rainy nights.' },
          { id: 'e-min-classical', name: 'Nocturne', use: 'Calm, like piano at night. A good first pick.' },
          { id: 'f-lydian', name: 'Glow', use: 'Warm and bright, like a lamp. For a happy, cosy mood.' },
          { id: 'c-maj9', name: 'Open', use: 'Simple, with lots of space. Easy to forget it’s there.' },
          { id: 'g-min9', name: 'Velvet', use: 'Dark and low. The calmest one.' },
          { id: 'a-min9', name: 'Air', use: 'Light and floating. Barely there.' },
        ],
      },
    ],
    tip: 'Not sure? Start with Nocturne.',
  },
  pulse: {
    title: 'Pulse',
    intro: 'Pulse adds a slow, soft beat to your sound, to give you something steady to settle into. It works best with headphones.',
    sections: [
      {
        title: 'Speed',
        rows: [
          { id: 'off', name: 'Off', use: 'Just your sound, with no beat.' },
          { id: 'alpha', name: 'Evening', tag: 'α', use: 'The fastest. For the evening, while you read or play.' },
          { id: 'theta', name: 'In bed', tag: 'θ', use: 'Slower. For when you get into bed. A good place to start.' },
          { id: 'delta', name: 'Asleep', tag: 'δ', use: 'The slowest. For lying in the dark, and for sound that plays all night.' },
        ],
      },
      {
        title: 'Strength',
        rows: [
          { id: 'subtle', name: 'Gentle', use: 'You can barely hear it. Start here.' },
          { id: 'deep', name: 'Strong', use: 'Easier to hear. Try it with headphones.' },
        ],
      },
    ],
    tip: 'As you get ready for bed, the beat slows down by itself.',
  },
}

export type SciencePillarKey = 'attention' | 'sound' | 'light'

export const onboarding = {
  /** Passes the current page only; whatever it asks keeps its default. */
  skip: 'Skip',
  skipLabel: 'Skip this step',
  back: 'Back',
  mute: 'Mute onboarding sounds',
  unmute: 'Play onboarding sounds',
  /** The welcome builds a line at a time; any tap brings the next. */
  tapToContinue: 'Tap to continue',
  intro: {
    name: 'Inverna',
    /** The first page, on black. Rows don't wrap: "\n" breaks a line, a blank line is a pause before the rest. */
    tagline: 'Can’t sleep?',
    /** The second page, still silent, the first drops already on the dark. */
    /** "+" starts a line written together with the one above (WelcomeArc writePlan). */
    tired: 'You’re tired.\nBut your head\n+won’t switch off.\n\nLet’s slow this down.',
    /** Before the rain, only when the phone's volume is under 60% (VolumeSlider under it). */
    volume: 'For the best experience,\nturn your volume up.',
    /** As the first drops fall; the water appears as the second line is written. */
    rain: 'Hear that?\nIt’s starting to rain.',
    /** The pull-down breath: clear up front that you pull down and hold. */
    pullMoon: 'Pull down and hold',
    /** Fallback button when skipping the staged welcome (Reduce Motion, VoiceOver, or stepping back). */
    button: 'Continue',
  },
  /** The welcome's volume slider (VolumeSlider), under copy.intro.volume. */
  volume: {
    good: 'That’s about right.',
    /** Over the line on the slider that shows how far up. */
    mark: 'Bring it to here',
    label: 'Phone volume',
    /** Goes on with the volume as it is, turned up or not. */
    button: 'I can hear it',
  },
  /** The bridge into the questions, after the breath: a drop of light for each question. */
  ready: {
    line: 'A few questions\nabout your nights.',
    button: 'I’m ready',
  },
  bedtime: {
    title: 'Most nights,\nwhen do you fall asleep?',
    button: 'Around then',
  },
  mind: {
    title: 'How busy is your mind\nat bedtime?',
    label: 'Your mind at bedtime',
    stages: ['Quiet', 'A little busy', 'Busy', 'Very busy'],
    button: 'That’s me',
  },
  habits: {
    title: 'What do you usually do\non your phone in bed?',
    habits: {
      short_video: 'Scroll Instagram, TikTok or YouTube',
      x_news: 'Read X or the news',
      reading: 'Read a book',
      audio: 'Listen to music or podcasts',
      games: 'Play games',
      other: 'Something else',
    },
    note: 'Pick any that fit',
    button: 'That’s what I do',
    none: 'None of these',
  },
  /**
   * Before the night light's dials, only when onboarding is in the evening or
   * at night (core/night calibrationHours): set in daylight they'd be a guess.
   */
  lightAsk: {
    title: 'Let’s set your screen\nfor the night',
    subtitle: 'Do it somewhere dark, like your room at bedtime.',
    dark: 'I’m somewhere dark',
    later: 'Skip for now',
  },
  /** The night light's dial: the screen changes as they turn it. Inverna's own night is where it starts. */
  /** The night light, one dial a page: how bright, then how warm. */
  warmth: {
    title: 'How warm do you like\nyour screen at night?',
    label: 'Warmth',
    /** VoiceOver values, one per dial step. */
    steps: ['Coolest', 'Cool', 'A little warm', 'Warm', 'Warmer', 'Very warm', 'Warmest'],
    button: 'That’s how I like it',
  },
  brightness: {
    title: 'How bright do you like\nyour screen at night?',
    label: 'Brightness',
    steps: ['Darkest', 'Very dim', 'Dim', 'Soft', 'A little bright', 'Bright', 'Very bright'],
    button: 'That feels right',
  },
  /** Their own sound, made from what Inverna offers for their answers; then soft noise and soft chords, a page each. */
  sound: {
    title: 'Make your own\nbedtime sound',
    subtitle: 'Tap one to turn it on or off.\nUse − and + to set how loud.',
    /** Read out on a lens: how loud it is. */
    levels: ['Off', 'Low', 'Medium', 'High'] as const,
    nature: { rain: 'Rain', waves: 'Waves', fire: 'Fire', wind: 'Wind' },
    button: 'Sounds good',
  },
  /**
   * How much soft noise under their sound (`hum` in code), on a slider like the busy-mind page's.
   * The line under the title says what more and less do, in the plainest words.
   */
  noise: {
    title: 'Add some\nsoft noise',
    label: 'Soft noise',
    stages: ['None', 'A little', 'Some', 'A lot'],
    /** Under the step, one line each: what that much soft noise does for them in bed. */
    means: [
      'Only your sound, nothing under it.',
      'Softens small sounds around you.',
      'Covers most sounds in the house.',
      'Covers traffic, snoring and loud rooms.',
    ],
    button: 'Just right',
  },
  /** How much of the matched sound's music: its soft chords, or soft piano when it has a piano in it. */
  music: {
    title: 'Add some\nsoft chords',
    titlePiano: 'Add some\nsoft piano',
    label: 'Soft chords',
    labelPiano: 'Soft piano',
    stages: ['None', 'A little', 'Some', 'A lot'],
    /** Under the step, one line each: what that much music does for a mind settling to sleep. */
    means: [
      'Nothing for your mind to follow.',
      'A hint of warmth in the background.',
      'Something soft to follow as you drift.',
      'Warm and full, for a busy mind.',
    ],
    button: 'I like it',
  },
  /** After the recap: the sound made for them, named, before the finale. */
  yourSound: {
    /** Over the glass; under it, its name, and "Made by you". */
    title: 'Meet',
    madeBy: 'Made by you',
    button: 'Let’s get started',
  },
  recap: {
    title: 'Got it.',
    asleep: (clock: string) => `You fall asleep around ${clock}.`,
    /** One per `mind.stages`, lowercased into the line. */
    mind: (stage: string) => `By then, your mind is ${stage.toLowerCase()}.`,
    /** What they do in bed, as they'd say it; "Something else" isn't listed. */
    habitVerbs: {
      short_video: 'watch videos',
      x_news: 'read the news',
      reading: 'read a book',
      audio: 'listen to something',
      games: 'play games',
    },
    habits: (list: string) => `In bed, you usually ${list}.`,
    habitsNone: 'In bed, you have your own way of winding down.',
    /** The dials, in words; one per step, darkest and coolest first. */
    warmthWords: ['as cool as it goes', 'cool', 'a little warm', 'warm', 'warmer', 'very warm', 'as warm as it goes'],
    brightnessWords: ['as dark as it goes', 'very dim', 'dim', 'soft', 'a little bright', 'bright', 'very bright'],
    /** The two together, or the one they set. */
    both: (warmth: string, brightness: string) => `${warmth} and ${brightness}`,
    light: (words: string) => `You like your screen ${words}.`,
    /** That it's heard and acted on, said simply: no times again, no how. */
    closing: 'All set. Let’s begin.',
    button: 'Let’s go',
    /** When their own sound comes next: there's something to show them. */
    closingMore: 'And one more thing.',
    buttonMore: 'Show me',
  },
  night: {
    /** The last page: "Welcome to Inverna", then "Inverna is sounds", "is light", "is games", then the way in. */
    welcome: 'Welcome to',
    is: 'is',
    sound: 'sounds',
    light: 'light',
    games: 'games',
    unplug: 'Let’s Unplug',
    seeYouTonight: 'See you tonight',
  },
}

/** The sound timer: when the sound fades out. Only a timer for the sound; a wind-down overrides it. */
export const soundTimer = {
  title: 'Sound timer',
  /** The button, read out: what it's set to. */
  label: (summary: string) => `Sound timer, ${summary}`,
  hint: 'When the sound fades out. Touch and hold to pick a time here.',
  /** On the button. */
  minutes: (min: number) => `${min} min`,
  sub: 'When the sound fades out, gently.',
  fadingAt: (clock: string) => `Fading out at ${clock}`,
  /** While winding down: the wind-down decides, half an hour past the screen going dark. */
  windDown: (clock: string) => `While you get ready for bed, it keeps playing until ${clock}, half an hour after the screen goes dark.`,
  /** Playing before a nap: the sound is the nap's. */
  beforeNap: (clock: string) => `It keeps playing until your nap ends, at ${clock}.`,
  endOfSleep: 'End of my sleep time',
  untilEnd: (clock: string) => `At the end of my sleep time, ${clock}`,
  after: (min: number) => (min === 60 ? 'After 1 hour' : `After ${min} minutes`),
  min: 'min',
  hour: 'hour',
  allNight: 'Keep playing all night',
  /** The hold menu's last choice: no timer. */
  keepPlaying: 'Keep playing',
  allNightShort: 'All night',
  allNightNote: 'No timer',
}

/** The "around, give or take" sleep-time control (onboarding and Settings). */
export const sleepAround = {
  around: 'Around',
  giveOrTake: 'Give or take',
  giveOrTakeLabel: (min: number) => (min === 60 ? '1 hour' : `${min} min`),
  summary: (range: string) => `So usually ${range}`,
}

export const settingsCopy = {
  nameLabel: 'Your name',
  namePlaceholder: 'Your name',
  rangeLabel: 'Asleep between',
  lightLabel: 'Light & colour',
  lightAdaptiveSummary: 'Adaptive',
  lightManualSummary: 'Manual',
  /** Adaptive, never set for their nights (Settings' folded row). */
  lightUncalibratedSummary: 'Not calibrated',
  adaptiveLabel: 'Adaptive light & colour',
  /** Opens the night light's dial; before they've ever set it, the first time. */
  recalibrate: 'Recalibrate',
  calibrate: 'Calibrate',
  calibrateNote: 'Set how your screen looks at night, in the light you’re in now',
  /** Under adaptive light while they've never set it. */
  uncalibrated: 'Not calibrated yet. Adaptive light fits you best once you set it at night, somewhere dark.',
  close: 'Close',
  adaptiveNote: 'Dims and warms the screen by itself as bedtime gets closer, whatever time that is. Normal colours the rest of the time.',
  brightness: 'Brightness',
  warmth: 'Warmth',
  brightnessStage: (b: number) => (b < 0.25 ? 'Dimmest' : b < 0.5 ? 'Low' : b < 0.85 ? 'Soft' : 'Full'),
  /** Where brightnessStage changes word: each one a haptic tick on the slider. */
  brightnessSteps: [0.25, 0.5, 0.85] as const,
  warmthStage: (w: number) => (w < 0.15 ? 'Neutral' : w < 0.45 ? 'Soft warm' : w < 0.75 ? 'Candlelight' : 'Ember'),
  warmthSteps: [0.15, 0.45, 0.75] as const,
  rangeLearned: (nights: number) => `Learned from your last ${nights} nights`,
  reminderLabel: 'Bedtime reminder notification',
  reminderNote: 'Sends a reminder an hour before bed.',
  reminderDenied: 'Notifications are off for Inverna. Tap to allow them in iPhone Settings.',
  reminderFailed: 'Couldn’t set the reminder just now. Try again in a moment.',
  privacy: 'Privacy policy',
  terms: 'Terms of use',
  licenses: 'Licences',
  licensesIntro: 'Inverna is built with these open-source libraries. Their notices are below.',
  support: 'Help and support',
  howItWorks: 'How Inverna works',
  erase: 'Erase all data',
  /** The erase sheet: first it asks, saying what goes; then a hold of five seconds. */
  eraseTitle: 'Erase everything?',
  eraseBody: 'Inverna starts again from the beginning, as if new. This can’t be undone.',
  eraseSounds: 'The sounds you made',
  eraseNights: 'Your bedtime and your nights',
  eraseGames: 'Your games and their progress',
  eraseLight: 'Your night light and reminders',
  erasePremium: 'Your Inverna Premium stays with your Apple Account, so you won’t lose it. You can always restore it.',
  eraseGo: 'Erase',
  eraseKeep: 'Keep everything',
  eraseHoldTitle: 'Hold to erase',
  /** The title as drawn: the last word in bold red. */
  eraseHoldLead: 'Hold to ',
  eraseHoldWord: 'erase',
  eraseHoldSub: 'Keep your finger on the moon until it fills.',
  eraseHoldA11y: 'Double tap to erase everything',
  eraseLeft: (seconds: number) => `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
  erasing: 'Erasing',
  unlockTitle: 'Inverna Premium',
  unlockNote: 'All 14 games, 12 sounds, a nap alarm, unlimited mixes & manual light',
  unlockedBadge: 'Premium',
  unlockedTitle: 'All yours, for life',
  unlockedDone: 'Done',
  manualLightLocked: 'Adaptive light is free. Manual brightness & warmth are part of Inverna Premium.',
  devPreviewFree: 'Preview free tier',
  devPreviewFreeNote: 'Dev only — test locked games, sounds, custom mix limit & paywall without paying.',
  devReplayOnboarding: 'Replay onboarding',
  devReplayOnboardingNote: 'Dev only. The whole onboarding again; nothing is erased.',
  devReplay: 'Replay',
}

export type WaveBandKey = 'beta' | 'alpha' | 'theta' | 'delta'

export interface ScienceSource {
  label: string
  url: string
}

interface WaveBandInfo {
  key: WaveBandKey
  symbol: string
  name: string
  hz: string
  state: string
  role: string
}

export const scienceSheet = {
  title: 'How Inverna works',
  intro:
    'Three things work together in the hour before bed: something easy to think about, a sound that slows down, and light that warms. Here’s the idea behind each one.',
  attention: {
    kicker: 'Attention',
    title: 'Something easy to think about',
    compare: {
      emptyLabel: 'Empty silence',
      emptyTag: 'Thoughts go round',
      playLabel: 'Gentle play',
      playTag: 'Eyes and hands busy',
    },
    points: [
      {
        label: 'The idea',
        text: 'Worrying in words and playing with shapes both use your working memory, and it only holds so much. A gentle puzzle can take up some of that room, a bit like the “cognitive shuffle” trick, so the same thoughts have less space to go round.',
      },
      {
        label: 'In Inverna',
        text: 'The games are easy. They have no timers or streaks and you can’t lose, so nothing pushes you to keep going.',
      },
    ],
    sources: [
      { label: 'Working memory', url: 'https://en.wikipedia.org/wiki/Working_memory' },
      { label: 'Rumination', url: 'https://en.wikipedia.org/wiki/Rumination_(psychology)' },
      { label: 'Cognitive shuffle', url: 'https://en.wikipedia.org/wiki/Cognitive_shuffle' },
    ] satisfies readonly ScienceSource[],
  },
  sound: {
    kicker: 'Sound',
    title: 'A sound that slows down',
    lead: 'As you fall asleep, your brain waves slow down, from fast and busy to slow and even. Inverna’s sound has a soft pulse that follows the same path: it starts at the pace of a relaxed, awake mind and slows down as bedtime comes. It’s a gentle rhythm to settle into, not a treatment. Tap a band to see what it is.',
    bands: [
      {
        key: 'beta',
        symbol: 'β',
        name: 'Beta',
        hz: '13–30 Hz',
        state: 'You’re wide awake, and your thoughts are busy or racing.',
        role: 'A busy mind is often still here at bedtime. Inverna’s pulse never goes this fast.',
      },
      {
        key: 'alpha',
        symbol: 'α',
        name: 'Alpha',
        hz: '8–12 Hz',
        state: 'You’re awake but relaxed, like when you rest with your eyes closed.',
        role: 'This is where the pulse starts when you get ready for bed.',
      },
      {
        key: 'theta',
        symbol: 'θ',
        name: 'Theta',
        hz: '4–8 Hz',
        state: 'You’re drifting off, and your thoughts start to feel like dreams.',
        role: 'The pulse slows to this as bedtime gets close, and the brighter sounds get softer.',
      },
      {
        key: 'delta',
        symbol: 'δ',
        name: 'Delta',
        hz: '0.5–4 Hz',
        state: 'You’re in deep sleep, and your brain waves are slow and even.',
        role: 'The pulse ends here, just before the sound fades out on its own.',
      },
    ] satisfies readonly WaveBandInfo[],
    points: [
      {
        label: 'Pink & brown noise',
        text: 'These sound softer than white noise, so they cover sudden noises in the room without a harsh hiss.',
      },
      {
        label: 'Breathing pace',
        text: 'The sound swells gently about every ten seconds, about the pace of slow, calm breathing. You can breathe along with it if you like.',
      },
      {
        label: 'One key',
        text: 'Every tap in a game plays in the same key as your sound, so nothing clashes.',
      },
    ],
    sources: [
      { label: 'Neural oscillation', url: 'https://en.wikipedia.org/wiki/Neural_oscillation' },
      { label: 'Colors of noise', url: 'https://en.wikipedia.org/wiki/Colors_of_noise' },
      { label: 'Music therapy', url: 'https://en.wikipedia.org/wiki/Music_therapy' },
    ] satisfies readonly ScienceSource[],
  },
  light: {
    kicker: 'Light',
    title: 'Less blue light after dark',
    spectrum: {
      startNm: '400 nm',
      peakLabel: '460–480 nm melanopsin peak',
      // What the night light does is turn the screen's blue down; it can't remove a wavelength.
      peakBadge: 'Turned down at night',
      endNm: '700 nm',
      safeBadge: 'Inverna night palette + #000 OLED',
    },
    points: [
      {
        label: 'The idea',
        text: 'Some cells in your eyes are most sensitive to blue light. They tell your body clock it’s daytime, and bright light late at night can hold back melatonin, the hormone that helps you feel sleepy.',
      },
      {
        label: 'In Inverna',
        text: 'Inverna’s black is true black, so those pixels stay off, and as bedtime gets close the night light turns the screen’s blue down and dims it.',
      },
    ],
    sources: [
      { label: 'Melanopsin', url: 'https://en.wikipedia.org/wiki/Melanopsin' },
      { label: 'Circadian rhythm', url: 'https://en.wikipedia.org/wiki/Circadian_rhythm' },
    ] satisfies readonly ScienceSource[],
  },
  footnote: 'Inverna is an evening routine, shaped by ideas from memory, sound and body clock research. The links are a place to start if you want to read more. Inverna can help you relax before bed, but it isn’t a medical device and doesn’t diagnose or treat sleep problems.',
  close: 'Got it',
}

/**
 * One a night an hour before bedtime, rotating across 10 calendar days.
 * Each names a feeling true of evenings in general, never what they're doing
 * right now. Entries with `named` use the user's first name (every 3rd night,
 * so it stays personal without feeling automated).
 */
export const reminders: readonly { title: string; named?: string; body: string }[] = [
  { title: 'Good evening', named: 'Good evening, {name}', body: 'Tonight’s trends will be old news by morning.' },
  { title: 'An hour until your bedtime', body: 'The light in Inverna is already warming for it.' },
  { title: 'Tired, but wired?', body: 'A light puzzle holds your mind without waking it.' },
  { title: 'Not sleepy yet?', named: 'Not sleepy yet, {name}?', body: 'That’s normal. Dim, warm light does the rest.' },
  { title: 'One tap, and the rain starts', body: 'Then the sound fades out by itself.' },
  { title: 'Whatever’s left can wait', body: 'Most of it looks smaller by morning.' },
  { title: 'End the day on something good', named: 'End the day on something good, {name}', body: 'The last hour colours the whole evening.' },
  { title: 'A new puzzle, or an old favourite?', body: 'No timers, no streaks, nothing to lose.' },
  { title: 'Bedtime in an hour', body: 'Rain gives the mind something steady to follow.' },
  { title: 'Ready to call it a day?', named: 'Ready to call it a day, {name}?', body: 'There’s no wrong way to spend the last hour.' },
]

/** A nap's alarm (Premium). */
export const alarm = {
  /** What the alarm itself says. `body` shows only on a notification (before iOS 26). */
  napWords: { title: 'Time to wake up', body: 'Your nap is over.', stop: 'Stop' },
  /** Before iOS 26 there's no real alarm for apps: what they get instead, said plainly. */
  notificationOnly: 'On this iPhone, the alarm is a notification. It sounds once and follows silent mode.',
  napSwitch: (clock: string) => `Wake me up at ${clock}`,
  napLocked: (clock: string) => `Wake me up at ${clock} · Premium`,
  napDenied: 'Alarms are off for Inverna in iPhone Settings.',
  /** Opens iPhone Settings, where they can allow alarms again. */
  allow: 'Allow',
  /** The plan's moment when an alarm rings. */
  rings: 'Alarm',
  // Goodnight, and Play while a nap's alarm is set
  ringsAt: (clock: string) => `Your alarm will ring at ${clock}.`,
  napPill: (clock: string) => `Alarm at ${clock}`,
  turnOff: 'Turn off the alarm',
  turnOffShort: 'Turn off',
}

/**
 * Tapping the bar to stop asks first, and says what's going on: one tap
 * shouldn't undo a wind-down or an alarm by accident.
 */
export const stopSheet = {
  readyTitle: 'Stop getting ready for bed?',
  readyBody: 'Your screen is dimming and your sound is slowing down. If you stop, the screen stops dimming and your sound fades out.',
  /** No sound playing. */
  readyBodyNoSound: 'Your screen is dimming until it goes dark. If you stop, it stops dimming.',
  started: 'Started',
  left: (m: number) => `${m} min left`,
  keepGoing: 'Keep going',
  stop: 'Stop',
  napTitle: 'Skip your nap?',
  napBody: 'You’re playing first, then your nap starts. If you stop, there’s no nap, and your sound fades out.',
  napBodyAlarm: 'You’re playing first, then your nap starts. If you stop, there’s no nap and no alarm, and your sound fades out.',
  napStarts: 'Nap starts',
  keepNap: 'Keep my nap',
  skipNap: 'Skip my nap',
  alarmTitle: 'Turn off your alarm?',
  alarmBody: (clock: string) => `It will ring at ${clock}. If you turn it off, it won’t wake you.`,
  keepAlarm: 'Keep it on',
  turnOff: 'Turn it off',
}

/** Contextual Inverna Premium sheet & half-sheet teaser. */
export const paywall = {
  badge: 'Inverna Premium',
  /** Right after buying (or a code) from the paywall: the sheet turns into this. */
  welcomeTitle: 'It’s all yours now',
  welcomeBody: 'Thank you for buying Inverna. Everything is unlocked, and it’s yours to keep.',
  /** Right after a restore from the paywall. */
  welcomeBackTitle: 'Welcome back',
  welcomeBackBody: 'Everything is unlocked again on this phone.',
  welcomeDone: 'Let’s go',
  title: 'Unlock everything',
  peekTitle: 'Make every night yours',
  peekSub: 'Every game and sound, and your own brightness and warmth. Pay once, keep it for life.',
  peekExpand: 'See everything you get',
  /** The first-session sheet, right after they enjoyed something: it names it. */
  peekAfterGame: (name: string) => `Enjoyed ${name}?`,
  peekAfterGameSub: 'Premium opens every game and sound, and your own brightness and warmth. Pay once, keep it for life.',
  peekAfterSound: (name: string) => `Like ${name}?`,
  peekAfterSoundSub: 'Premium opens every sound and game, and your own brightness and warmth. Pay once, keep it for life.',
  // Titles fit one line on a 6.3-inch iPhone at 27pt: 22 characters or fewer, names included where they can be.
  titleForGame: (name?: string) => (name ? `Unlock ${name}` : 'Unlock every game'),
  titleForSound: (name?: string) => (name ? `Unlock ${name}` : 'Unlock every sound'),
  titleForCustomSound: 'Save more sounds',
  titleForManualLight: 'Set the light yourself',
  body: 'Pay once, and it’s yours for life.',
  bodyForNamed: 'Plus everything else. Pay once, keep it for life.',
  bodyForCustomSound: 'Your first saved sound is free. With Premium, save as many as you like.',
  bodyForCustomSoundNamed: (name: string) =>
    `Your free saved sound is ${name}. You can change it any time. With Premium, save as many as you like.`,
  bodyForManualLight: 'The adaptive night light is free. With Premium, you choose how warm and how bright.',
  titleForTimer: 'Choose when it fades',
  bodyForTimer: 'Fading at your bedtime is free. With Premium, you can also pick 15, 30, 45 or 60 minutes.',
  titleForPin: 'Pin games and sounds',
  bodyForPin: 'With Premium, pin the games and sounds you like best, and they come first.',
  titleForAlarm: 'Wake up on time',
  bodyForAlarm: 'With Premium, an alarm ends your nap. It’s set for you from how long you choose, and rings just as your sound fades.',
  titleForGiveOrTake: 'Set your give or take',
  bodyForGiveOrTake: 'Changing your bedtime is always free. With Premium, you choose how much give or take it has.',
  /** What Premium gives, one plain line each; the same list on the paywall and the Premium sheet. */
  features: {
    games: '14 games crafted for bedtime',
    sounds: '12 sounds designed for sleep',
    own: 'Save as many sounds as you like',
    light: 'Choose brightness and warmth',
    timer: 'Choose when your sound stops',
    alarms: 'An alarm to end your nap',
    pins: 'Pin your top games and sounds',
  },
  pills: {
    offline: 'Plays offline',
    once: 'Pay once',
    noAds: 'No ads',
    private: 'No data collected',
  },
  familySharing: 'Includes Apple Family Sharing',
  devPreviewNote: 'Dev preview — tapping unlock simulates a purchase without charging.',
  cta: (price: string | null) => (price ? `Unlock forever · ${price}` : 'Unlock forever'),
  retry: 'Try again',
  notNow: 'Not now',
  restore: 'Restore',
  redeem: 'Redeem code',
  privacy: 'Privacy',
  terms: 'Terms',
  pending: 'Your purchase is waiting for approval. Inverna unlocks as soon as it’s through.',
  failed: 'The purchase couldn’t be confirmed. If you already paid, tap Restore.',
  nothingToRestore: 'No earlier purchase found on this Apple Account.',
  unreachable: 'Couldn’t get the price from the App Store.',
  restoreUnreachable: 'Couldn’t reach the App Store. Try again in a moment.',
  /**
   * Apple's code sheet closed and Premium isn't on yet. Before iOS 27 a code
   * that worked arrives a moment later, and the app can't tell that from a
   * closed sheet, so it says what to expect either way.
   */
  redeemPending: 'If the code worked, Premium turns on in a moment. If nothing changes, check the code and try again.',
}

/** Now and then, while reminders are off: would they like one? */
export const reminderOffer = {
  title: 'Want a reminder before bed?',
  body: 'I’ll let you know an hour before your bedtime.',
  yes: 'Remind me',
  notNow: 'Not now',
  denied: 'Notifications are off for Inverna. You can turn them on in iPhone Settings.',
  openSettings: 'Open Settings',
  failed: 'I couldn’t set it just now. You can turn it on in Settings.',
  okay: 'OK',
}

/** Play's offer to set the night light, at night, while it isn't set (core/playOffers). */
export const calibrateOffer = {
  title: 'Set your screen for the night',
  body: 'Now is a good time to choose how bright and warm your screen gets at bedtime. Do it somewhere dark, the way your room is then.',
  yes: 'I’m somewhere dark',
  notNow: 'Not now',
}

/** Asked on a later visit, never during onboarding (core/nameOffer decides when). */
export const nameOffer = {
  title: 'What should I call you?',
  body: 'Just a first name. It stays on this phone.',
  placeholder: 'First name',
  save: 'Save',
  notNow: 'Not now',
  done: (name: string) => `Nice to meet you, ${name}.`,
}

/**
 * Hints: one control lit, the rest dimmed, at the moment it's useful (core/hints).
 * Two lines: what to do, then what happens. Tapping the control does it;
 * tapping anywhere else closes the hint.
 */
export const hintsCopy = {
  windDown: {
    line: 'Tap here as you get ready for bed.',
    more: 'The screen dims and the sound slows down, then the screen goes dark.',
  },
  moon: {
    line: 'Tap the moon when you’re ready to sleep.',
    more: 'One slow breath, then the screen goes dark. Your sound keeps playing.',
  },
  /** A puzzle's Hint button, when they've tried a while without getting further. */
  gameHint: {
    line: 'Want a little help? Tap here for a hint.',
    more: 'It shows you one move. Use it any time.',
  },
  dismiss: 'Close hint',
}

/** Goodnight: the black screen after going to sleep. */
export const goodnight = {
  /** With their first name, when they gave one. */
  titleFor: (name: string) => (name ? `Goodnight, ${name}` : 'Goodnight'),
  /** A nap's dark: it isn't night. */
  napTitleFor: (name: string) => (name ? `Have a good rest, ${name}` : 'Have a good rest'),
  /** What to do now: the phone can go down, the sound doesn't need the screen. */
  lockNow: 'You can lock your phone now.',
  /** The word in it that's bold, with a lock beside it. */
  lockWord: 'lock',
  /** When the sound stops. Not its name: they chose it, they know. "Keep playing" says locking won't stop it. */
  playsUntil: (clock: string) => `Your sound will keep playing until ${clock}.`,
  playsAllNight: 'Your sound will keep playing all night.',
  /** Awake in the night after the sound has faded: the same sound again, without leaving the dark. */
  playAgain: (name: string) => `Play ${name} again`,
  back: 'Tap anywhere to come back',
  /** A game's moon button: opens the sleep sheet. */
  goingToSleep: 'I’m going to sleep',
  goingToSleepHint: 'One breath, then the screen goes dark. Your sound keeps playing for half an hour.',
  /** The moon, opened over a game's name when they seem ready for sleep. One line, no more. */
  sleepPrompt: 'Sleepy? Let’s sleep.',
  /** The same, while they play before a nap. */
  napPrompt: 'Sleepy? Let’s nap.',
  /** The moon's hold, when a game has a play timer. */
  goingToSleepTimerHint: 'One breath, then the screen goes dark. Touch and hold to change your play timer.',
  /** The sleep sheet: in the evening and night, or a nap in the daytime. */
  readyForSleep: 'Ready for sleep?',
  readyForNap: 'Ready for a nap?',
  /** Before they press: the moon is held through one breath. */
  holdToBreathe: 'Hold the moon and breathe in',
  /** The breath is full. Says what to let go of: "Let go" alone read as the breath, and they kept holding. */
  letGoMoon: 'Let go of the moon',
  /** Still holding a while later: plainer, without telling them off. */
  liftFinger: 'Lift your finger to sleep',
  /** VoiceOver can't hold: activating goes straight to sleep. */
  holdLabel: 'Hold to breathe, then sleep',
}

/**
 * Good morning: the first visit in the daytime after a night's sleep. The hours
 * are lights out to now, so they're "about", and never judged (no "only", no
 * "great"). One line of the day under them, the same all day.
 */
const hello = (part: 'morning' | 'afternoon' | 'evening', name: string) => {
  const words = part === 'morning' ? 'Good morning' : part === 'afternoon' ? 'Good afternoon' : 'Good evening'
  return name ? `${words}, ${name}` : words
}

/** Back from a nap: the nap's dark says hello and how long they rested. */
/** The time to play before a nap is up. No answer for a minute, and the nap begins. */
export const napDue = {
  title: 'Time for your nap',
  /** `clock`: when the alarm will ring, if it's on and they start now. */
  /** Over a game. */
  saved: 'Your game is saved.',
  body: 'Put your phone down and rest.',
  bodyAlarm: (clock: string) => `Your alarm will ring at ${clock}.`,
  start: 'Start my nap',
  more: '5 more minutes',
  /** They've had those: the nap, or none. */
  skip: 'Skip my nap',
}

/** A game before bed or a nap: the bedtime sheet's last step before the dark. */
export const playFirst = {
  title: 'Want to play something first?',
  /** Why each game, and only when it's true. Never the same reason twice. */
  why: {
    busy: 'Gives a busy mind one thing to follow.',
    sleepy: 'Easy to stop when you get sleepy.',
    awake: 'Something fun before bed.',
    saved: 'Pick up where you left off.',
    favourite: 'You play this one the most.',
    untried: 'You haven’t tried this one yet.',
  },
  playHint: 'Starts the game',
}

export const napBack = {
  title: hello,
  rested: (minutes: number) => {
    if (minutes < 55) return `You rested for about ${minutes} minutes.`
    const hours = Math.round(minutes / 30) / 2
    if (hours === 1) return 'You rested for about an hour.'
    if (hours === 1.5) return 'You rested for about an hour and a half.'
    const whole = Math.floor(hours)
    return hours > whole ? `You rested for about ${whole} and a half hours.` : `You rested for about ${whole} hours.`
  },
  back: 'Tap anywhere to continue',
}

export const morning = {
  title: hello,
  lines: [
    'Time to start your day.',
    'Rise and shine.',
    'Take your time getting up.',
    'Open the curtains and let the light in.',
    'Have a good day.',
  ],
  back: 'Tap anywhere to continue',
}

export const gameDoor = {
  difficulty: 'Difficulty',
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  continue: 'Continue where you left off',
  newGame: 'New game',
  start: 'Start a new game',
  replay: 'Restart this one',
  keepPlaying: 'Keep playing',
  moreOptions: 'More options',
}

/** Pond's end of round and its few words on the water. */
export const pondCopy = {
  /** On the door: the gesture, since nothing else on screen shows it. */
  doorHint: 'Draw a loop around a whole family of matching buds, and the koi paints that stroke of the picture.',
  another: 'Next',
  rest: 'Done',
  restNote: 'You can put the phone down',
  water: 'Pond. Draw a loop around one whole family of matching buds and the koi swims it, drawing that stroke of the picture. A loop with two families or a sleeping bud inside opens nothing',
  mode: 'Mode',
  modePictures: 'Pictures',
  modeEndless: 'Endless',
  openNearest: 'Open the nearest bud',
  painting: (name: string, season: string) => `Tonight's painting, ${name}. ${season}`,
}

/** The first-time walkthrough every game offers, and its steps over the board. */
export const walkthroughCopy = {
  ask: 'New to this one? I can walk you through it while you play.',
  yes: 'Show me how',
  no: 'Just play',
  again: 'Walk me through it',
  next: 'Next',
  back: 'Previous step',
  done: 'Got it',
  skip: 'Skip',
  step: (i: number, n: number) => `${i}/${n}`,
}

/** Which sides a pipe or joint reaches, from its N=1 E=2 S=4 W=8 mask: "north and east". */
function sidesOf(mask: number): string {
  const sides = (['north', 'east', 'south', 'west'] as const).filter((_, i) => mask & (1 << i))
  if (sides.length === 0) return 'nothing'
  if (sides.length === 1) return sides[0]!
  return `${sides.slice(0, -1).join(', ')} and ${sides.at(-1)}`
}

/** Lanterns: carry light up a tower of floors. */
export const lanternsCopy = {
  doorHint: 'Turn the pipes until light reaches every lantern.',
  hint: 'Hint',
  landing: (n: number) => `Landing ${n}`,
  boardLabel: (lit: number, total: number) => `Lanterns tower, ${lit} of ${total} lanterns lit on this floor`,
  pieceLabel: (row: number, col: number) => `Row ${row}, column ${col}`,
  /** What VoiceOver reads after the label: where it points, and whether light reaches it. */
  pieceValue: (mask: number, lantern: boolean, lit: boolean) =>
    `${lantern ? 'Lantern, open to the' : 'Pipe to the'} ${sidesOf(mask)}${lit ? ', lit' : ''}`,
  pieceHint: 'Double tap to turn it a quarter turn.',
}

/** Kumiko's door hint, crest discovery and tonight's finished weave. */
export const kumikoCopy = {
  doorHint: 'Tap a piece to turn it. Join the ends to close the loop.',
  tileLabel: (row: number, col: number) => `Row ${row}, column ${col}`,
  /** Where a tile's joints reach; a twin has two curves that never cross. */
  tileValue: (mask: number, twin: 0 | 1 | null) =>
    twin === null
      ? `Joins ${sidesOf(mask)}`
      : twin === 0
        ? 'Two curves: north to east, and south to west'
        : 'Two curves: east to south, and west to north',
  tileHint: 'Double tap to turn it a quarter turn.',
  goingToSleep: 'I’m going to sleep',
  hint: 'Hint',
  nightDone: 'You’ve finished tonight’s weave.',
  keepWeaving: 'Keep weaving',
  roomMarks: (step: number, length: number) => `Panel ${step} of ${length} in this room`,
  /** Spoken by VoiceOver when a crest closes. */
  crestClosed: (name: string, kanji: string) => `${name} crest, ${kanji}`,
}

/** The maker's note at the bottom of Settings, in Farzin's own words. */
export const about = {
  credit: 'Made with ❤️ by Farzin',
  title: 'Hi, I’m Farzin',
  lines: [
    'I built Inverna because my always-on ADHD brain wouldn’t switch off at night. Lying in silence didn’t work, scrolling kept me up way too late, and I’d wake up exhausted every morning.',
    'Sound apps and classical music helped, but I was always fiddling with timers and switching between apps. Then one night I was playing a classic arcade game in a dark room, wishing it had calmer music, and before I knew it I was drifting off. I actually had a really good night’s sleep.',
    'I woke up the next morning obsessed with the idea and started putting all the pieces together. So I built the app I wished existed, hoping it helps you get some rest too.',
  ],
}

/** The play timer: on the moon in a game. When it's up, the moon asks; nothing else happens. */
export const playTimer = {
  /** The moon opens with this for a moment when a timer starts or changes. */
  note: (minutes: number) => `Play timer: ${minutes} min`,
  /** Read out with the moon. */
  label: (minutes: number) => `Play timer, ${minutes} minutes left`,
  /** The hold menu. */
  menuTitle: 'Play timer',
  length: (minutes: number) => `${minutes} minutes`,
  off: 'No timer',
}
