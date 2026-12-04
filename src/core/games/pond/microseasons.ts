/**
 * Japan's 72 microseasons (kō), each about five days long. The end painting
 * carries tonight's name: a reason to come back that's the season's, not a
 * streak's. Start dates follow the usual modern calendar and can shift by a
 * day from year to year; that's close enough for a line under a painting.
 *
 * The names are the 1874 Japanese calendar's (public domain); the English
 * lines are Inverna's own plain renderings of them.
 */
export interface Microseason {
  /** Month (1-12) and day the season starts. */
  month: number
  day: number
  kanji: string
  english: string
}

const KO: readonly [number, number, string, string][] = [
  [2, 4, '東風解凍', 'The east wind thaws the ice'],
  [2, 9, '黄鶯睍睆', 'Warblers sing in the hills'],
  [2, 14, '魚上氷', 'Fish rise up to the ice'],
  [2, 19, '土脉潤起', 'Rain wakes the soil'],
  [2, 24, '霞始靆', 'Haze begins to trail'],
  [3, 1, '草木萌動', 'Grass and trees stir into bud'],
  [3, 6, '蟄虫啓戸', 'Sleeping insects open their doors'],
  [3, 11, '桃始笑', 'Peach trees begin to smile'],
  [3, 16, '菜虫化蝶', 'Cabbage worms turn into butterflies'],
  [3, 21, '雀始巣', 'Sparrows begin their nests'],
  [3, 26, '櫻始開', 'Cherry trees begin to open'],
  [3, 31, '雷乃発声', 'Thunder finds its voice'],
  [4, 5, '玄鳥至', 'The swallows arrive'],
  [4, 10, '鴻雁北', 'Wild geese head north'],
  [4, 15, '虹始見', 'Rainbows begin to show'],
  [4, 20, '葭始生', 'The reeds begin to grow'],
  [4, 25, '霜止出苗', 'Frost ends, rice shoots come up'],
  [4, 30, '牡丹華', 'The peonies flower'],
  [5, 5, '蛙始鳴', 'Frogs begin to call'],
  [5, 10, '蚯蚓出', 'Earthworms come up'],
  [5, 15, '竹笋生', 'Bamboo shoots come up'],
  [5, 21, '蚕起食桑', 'Silkworms wake to eat mulberry'],
  [5, 26, '紅花栄', 'Safflowers flourish'],
  [5, 31, '麦秋至', 'Harvest time for the barley'],
  [6, 6, '蟷螂生', 'Mantises are born'],
  [6, 11, '腐草為螢', 'Fireflies rise from the damp grass'],
  [6, 16, '梅子黄', 'Plums turn golden'],
  [6, 21, '乃東枯', 'The self-heal fades'],
  [6, 27, '菖蒲華', 'Irises open'],
  [7, 2, '半夏生', 'Crow-dipper comes up'],
  [7, 7, '温風至', 'A warm wind arrives'],
  [7, 12, '蓮始開', 'Lotus flowers begin to open'],
  [7, 17, '鷹乃学習', 'Young hawks practise flying'],
  [7, 23, '桐始結花', 'Paulownia begins to fruit'],
  [7, 29, '土潤溽暑', 'Wet earth and heavy heat'],
  [8, 3, '大雨時行', 'Now and then, heavy rain'],
  [8, 8, '涼風至', 'A cool wind arrives'],
  [8, 13, '寒蝉鳴', 'Evening cicadas call'],
  [8, 18, '蒙霧升降', 'Deep mist rises and settles'],
  [8, 23, '綿柎開', 'Cotton bolls open'],
  [8, 28, '天地始粛', 'Heaven and earth begin to cool'],
  [9, 2, '禾乃登', 'The rice grows heavy'],
  [9, 8, '草露白', 'White dew on the grass'],
  [9, 13, '鶺鴒鳴', 'Wagtails call'],
  [9, 18, '玄鳥去', 'The swallows go'],
  [9, 23, '雷乃収声', 'Thunder falls silent'],
  [9, 28, '蟄虫坏戸', 'Insects close up their doors'],
  [10, 3, '水始涸', 'The paddies begin to dry'],
  [10, 8, '鴻雁来', 'Wild geese come back'],
  [10, 13, '菊花開', 'Chrysanthemums open'],
  [10, 18, '蟋蟀在戸', 'Crickets at the door'],
  [10, 23, '霜始降', 'Frost begins to fall'],
  [10, 28, '霎時施', 'Brief showers come and go'],
  [11, 2, '楓蔦黄', 'Maple and ivy turn'],
  [11, 7, '山茶始開', 'Camellias begin to open'],
  [11, 12, '地始凍', 'The ground begins to freeze'],
  [11, 17, '金盞香', 'Daffodils give their scent'],
  [11, 22, '虹蔵不見', 'Rainbows go into hiding'],
  [11, 27, '朔風払葉', 'The north wind sweeps the leaves away'],
  [12, 2, '橘始黄', 'Mandarins begin to turn gold'],
  [12, 7, '閉塞成冬', 'The sky closes, winter comes'],
  [12, 12, '熊蟄穴', 'Bears go to their dens'],
  [12, 16, '鱖魚群', 'Salmon crowd the rivers'],
  [12, 21, '乃東生', 'The self-heal sprouts'],
  [12, 26, '麋角解', 'Elk shed their antlers'],
  [12, 31, '雪下出麦', 'Barley stirs under the snow'],
  [1, 5, '芹乃栄', 'Water dropwort thrives'],
  [1, 10, '水泉動', 'Springs begin to flow'],
  [1, 15, '雉始雊', 'Pheasants begin to cry'],
  [1, 20, '款冬華', 'Butterbur flowers'],
  [1, 25, '水沢腹堅', 'Marsh water freezes thick'],
  [1, 30, '鶏始乳', 'Hens begin to brood'],
]

export const MICROSEASONS: readonly Microseason[] = KO.map(([month, day, kanji, english]) => ({ month, day, kanji, english }))

/** Day of year (1-366) in a leap year, so Feb 29 has a place. */
function dayIndex(month: number, day: number): number {
  const before = [0, 31, 60, 91, 121, 152, 182, 213, 244, 274, 305, 335]
  return before[month - 1]! + day
}

/** The microseason for a calendar date. */
export function microseasonFor(month: number, day: number): Microseason {
  const d = dayIndex(month, day)
  let best: Microseason | null = null
  let bestStart = -1
  for (const m of MICROSEASONS) {
    const start = dayIndex(m.month, m.day)
    if (start <= d && start > bestStart) {
      best = m
      bestStart = start
    }
  }
  // Before Jan 5: still the season that began on Dec 31.
  return best ?? MICROSEASONS.find((m) => m.month === 12 && m.day === 31)!
}
