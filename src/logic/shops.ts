/** Which real shop goes into which built shopfront, what its window shows, and where the story needs invented streets. */

/** Retail frontage. Each side of a street is fitted separately. */
export interface Front {
  road: string;
  side: number;
  /** Metres along the street: `x` on the level streets, `z` on the ladder streets. See `along`. */
  at: number;
}

const LADDER_STREETS = new Set(['CEN', 'WAT', 'WES', 'HIL']);
/** Whether a street climbs the hill from the harbour, instead of following the shore. */
export const isLadder = (road: string) => LADDER_STREETS.has(road);
export const along = (road: string, x: number, z: number) => (isLadder(road) ? z : x);

/** The interiors seen through shop windows, in the order they are painted. */
export const DISPLAYS = [
  'convenience',
  'supermarket',
  'pharmacy',
  'medicine',
  'fast-food',
  'coffee',
  'teahouse',
  'roast-meat',
  'bakery',
  'bank',
  'agency',
  'salon',
  'clothes',
  'electronics',
  'workshop',
  'fruit',
  'seafood',
  'hardware',
  'arcade',
] as const;
type Display = (typeof DISPLAYS)[number];
/** Two arrangements of each trade, followed by the rooms with their own fittings. */
export const SPECIALS: readonly (readonly [string, Display])[] = [
  ['7-Eleven', 'convenience'],
  ['Circle K', 'convenience'],
  ['Wellcome', 'supermarket'],
  ['PARKnSHOP', 'supermarket'],
  ['Mannings', 'pharmacy'],
  ['Watsons', 'pharmacy'],
  ["McDonald's", 'fast-food'],
  ['Fairwood', 'fast-food'],
  ['Yoshinoya', 'fast-food'],
  ['MINISO', 'convenience'],
  ['Starbucks', 'coffee'],
  ['PACIFIC COFFEE', 'coffee'],
  ['759 Store', 'convenience'],
  ['Best Mart 360', 'convenience'],
  ['Fortress', 'electronics'],
  ['Centaline Property', 'agency'],
  ['Hang Seng Bank', 'bank'],
  ['Bank of China (Hong Kong)', 'bank'],
  ['ICBC (Asia)', 'bank'],
  ['Bank of East Asia', 'bank'],
  ['Chong Hing Bank', 'bank'],
  ['Standard Chartered', 'bank'],
  ['CCB (Asia)', 'bank'],
  ['China CITIC Bank International', 'bank'],
  ['super super', 'fast-food'],
  ['Super Farm', 'fast-food'],
  ['KING OF CHARSIU', 'roast-meat'],
  ['DS Groceries', 'supermarket'],
  ['U Select', 'supermarket'],
  ['International by PARKnSHOP', 'supermarket'],
  ['Nanyang Commercial Bank', 'bank'],
  ['DBS', 'bank'],
  ['群記茶檔', 'teahouse'],
  ['山道冰室', 'teahouse'],
  ['錢大媽', 'fruit'],
  ["Tang's Roast", 'roast-meat'],
];
export const displayIndex = (display: Display) => 2 * DISPLAYS.indexOf(display);
export const SHUTTER = DISPLAYS.length * 2 + SPECIALS.length;
export const SHOP_COLS = 8;
export const SHOP_ROWS = Math.ceil(SHUTTER / SHOP_COLS);
const DISPLAY_OF: Partial<Record<string, Display>> = {
  convenience: 'convenience',
  hardware: 'hardware',
  fruit: 'fruit',
  seafood: 'seafood',
  general: 'convenience',
  stationer: 'convenience',
  pet: 'convenience',
  supermarket: 'supermarket',
  pharmacy: 'pharmacy',
  'chinese-medicine': 'medicine',
  'fast-food': 'fast-food',
  coffee: 'coffee',
  'cha-chaan-teng': 'teahouse',
  restaurant: 'teahouse',
  'roast-meat': 'roast-meat',
  bakery: 'bakery',
  bank: 'bank',
  'estate-agent': 'agency',
  clinic: 'salon',
  hair: 'salon',
  clothes: 'clothes',
  electronics: 'electronics',
  amusement: 'arcade',
  garage: 'workshop',
  laundry: 'workshop',
};
/** The window for a kind of shop in the survey. A kind nobody has painted keeps its shutter down. */
export function displayFor(category: string, name = '', variant = 0) {
  const special = SPECIALS.findIndex(([brand]) => brand === name);
  if (special >= 0) return DISPLAYS.length * 2 + special;
  const trade = DISPLAY_OF[category];
  return trade ? displayIndex(trade) + variant : SHUTTER;
}

/** Whether a shop is open at this many minutes past midnight. Its hours are kept in quarter-hours. */
export const openAt = (opens: number, duration: number, minutes: number) =>
  duration >= 96 || (((Math.floor(minutes / 15) - opens) % 96) + 96) % 96 < duration;

/** Metres a real shop's name keeps from a till to rob, a gun dealer, a clinic or the start of a job. */
const APART = 25;
/** CSS pixels it keeps from a marker that moves about, such as one of a gang. */
const APART_ON_SCREEN = 60;
type At = Readonly<{ x: number; z: number }>;
/** Whether a real shop may be named: never right beside crime or an invented business. `scale` is CSS pixels a metre. */
export const clearOfMarks = (shop: At, fixed: readonly At[], moving: readonly At[], scale: number) =>
  fixed.every((m) => Math.hypot(m.x - shop.x, m.z - shop.z) >= APART) &&
  moving.every((m) => Math.hypot(m.x - shop.x, m.z - shop.z) * scale >= APART_ON_SCREEN);

type Zone = readonly [x: number, z: number, radius: number];
const RING = 18;
/**
 * Where the story happens, so no real shop may show its name there. A test compares this with the story's own places.
 * The van can stop anywhere, so `nameVisible` in the material factory clears the street around it instead.
 */
const STORY: readonly Zone[] = [
  // the cafe, the minibus and the road past them
  [60, -199, 35],
  [74, -200, 30],
  [78, -197, 30],
  // the East Gate, and where the van sets off
  [68, -62, 30],
  [205, -80, 30],
  [0, -87, 30],
  // the campus: forecourt, courtyard, and the lift and the farm on the roof
  [1.5, -61, 42],
  [11.6, -40.8, 35],
  [-208, -3, 30],
  // the pier, the yard and the battery
  [62, -332, 55],
  [118, -322, 45],
  [-95, 385, 70],
  // the rings of the delivery round
  [72, -225, RING],
  [-144, -216, RING],
  [-318, -250, RING],
  [-430, -222, RING],
  [-414, -50, RING],
  [-300, 8, RING],
  [-100, -51, RING],
  [160, -41, RING],
  [178, -143, RING],
  [273, -224, RING],
  [275, -284, RING],
  [188, -312, RING],
  // the rings of the flight off the roof
  [-213, -64, RING],
  [-217, -92, RING],
  [-229, -126, RING],
  [-241, -160, RING],
  [-261, -226, RING],
  [-261, -292, RING],
];
export const clearOfStory = (x: number, z: number) =>
  STORY.every(([sx, sz, radius]) => Math.hypot(sx - x, sz - z) > radius);

/** Where the side streets cut each street into blocks, measured like `Front.at`. */
const JUNCTIONS: Partial<Record<string, readonly number[]>> = {
  DVR: [-144, 62, 184, 275, 362],
  QRW: [-156, 82, 180, 273, 360],
  THI: [73, 178, 270],
  BON: [174, 269, 352],
  CRW: [45, 188, 276, 364],
  HIL: [-216, -168],
  WES: [-282, -226, -201, -177, -143, -112, -45],
  WAT: [-252, -192, -145, -96],
  CEN: [-284, -224, -199, -173, -140, -109],
};
const block = ({ road, side, at }: Front) =>
  [road, side, (JUNCTIONS[road] ?? []).filter((junction) => at > junction).length].join('/');
const byPosition = (a: Front, b: Front) => a.at - b.at;

/** A shop may move this many metres from its address. */
const SHIFT = 44;
/** What a placed shop is worth, less a point for every metre it moves. */
const PLACED = 100;
/**
 * Fits the shops of one block into its bays, both in street order. Leaving out a bay or a shop is allowed, and swapping
 * two neighbours is not, which makes it the alignment of two sequences.
 */
function align<B extends Front, S extends Front>(bays: readonly B[], shops: readonly S[]): [B, S][] {
  // best[i][j] is the most the first i bays and the first j shops can score
  const best = Array.from({ length: bays.length + 1 }, () => new Float64Array(shops.length + 1));
  for (let i = 1; i <= bays.length; i++)
    for (let j = 1; j <= shops.length; j++) {
      const shift = Math.abs(bays[i - 1].at - shops[j - 1].at);
      const placed = shift > SHIFT ? 0 : best[i - 1][j - 1] + PLACED - shift;
      best[i][j] = Math.max(best[i - 1][j], best[i][j - 1], placed);
    }
  const pairs: [B, S][] = [];
  let [i, j] = [bays.length, shops.length];
  while (i && j) {
    if (best[i][j] === best[i - 1][j]) i--;
    else if (best[i][j] === best[i][j - 1]) j--;
    else pairs.push([bays[--i], shops[--j]]);
  }
  return pairs;
}
/** Gives shops to bays on the same side of the same block, in the order they stand in the real street. */
export function matchFronts<B extends Front, S extends Front>(bays: readonly B[], shops: readonly S[]): Map<B, S> {
  const rows = Map.groupBy(bays, block);
  return new Map(
    [...Map.groupBy(shops, block)].flatMap(([key, row]) =>
      align((rows.get(key) ?? []).toSorted(byPosition), row.toSorted(byPosition)),
    ),
  );
}
