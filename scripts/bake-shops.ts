/**
 * Turns the survey of real shops into the list the game places: which street and side, how far along it, and when it opens.
 *
 *   bun run shops              uses the sides of the street that were worked out before
 *   bun run shops --survey     works them out again, after `bun run references --place map`
 *
 * The survey and its Overpass query are in references/research/shops. Both are © OpenStreetMap contributors, ODbL 1.0.
 */
import { createHash } from 'node:crypto';

import { z as schema } from 'zod';

import references from '../references/places.json';
import licences from '../references/research/shops/licences.json';
import records from '../references/research/shops/shops.json';
import { clamp, lerp } from '../src/logic/math';
import { isLadder } from '../src/logic/shops';

const SHOPS = 'references/research/shops/shops.json';
const SIDES = 'references/research/shops/frontages.json';
const MAP = 'references/files/map/openstreetmap.json';
const ATTRIBUTION = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
const digest = async (path: string) =>
  createHash('sha256')
    .update(await Bun.file(path).bytes())
    .digest('hex');
const write = (path: string, content: object) => Bun.write(path, `${JSON.stringify(content, null, 2)}\n`);

type Entry = (typeof records)[number];
/** Medical practices are left out. */
const MEDICAL = new Set(['clinic', 'doctors', 'dentist']);
/** A swear word that two shops have in their names. */
const RUDE = '撚';
const atStreetLevel = (s: Entry) => !s.level || s.level === '0' || s.level === 'G';
const addressed = records.filter(
  (s) => s.roadFrom === 'address' && !s.zh?.includes(RUDE) && !MEDICAL.has(s.type) && atStreetLevel(s),
);
/** The survey counts Bonham Road as part of Pok Fu Lam Road. */
const roadOf = (s: Entry) => (s.street?.startsWith('般咸道') ? 'BON' : s.road);

const point = schema.object({ lat: schema.number(), lon: schema.number() });
const way = schema.object({
  tags: schema.record(schema.string(), schema.string()).optional(),
  geometry: schema.array(point).optional(),
});
type Way = schema.infer<typeof way>;
/** Metres in a degree at the latitude of Hong Kong. */
const METRES = { lon: 103_000, lat: 111_200 };
/** Centre Street is partly steps. The pavements are left out, because a shop beside one could be on either side of it. */
const CARRIAGEWAYS = new Set(['primary', 'secondary', 'tertiary', 'residential', 'steps', 'pedestrian']);
/** Whether the game lays out a street from east to west. */
const runsWest = (road: string) => road === 'PFL' || road === 'BON';
/**
 * Which side of its street a shop is on, as in the game's own survey: 1, -1, or 0 if that is not clear. OpenStreetMap draws
 * a one-way street in the direction of its traffic, so that direction says nothing.
 */
function sideOf(s: Entry, ways: readonly Way[]) {
  const road = roadOf(s);
  const name = s.street?.split(' ')[0];
  let [distance, side] = [Infinity, 0];
  for (const { tags, geometry } of ways) {
    if (!geometry || !tags || tags['name:zh'] !== name || !CARRIAGEWAYS.has(tags['highway'])) continue;
    for (const [i, b] of geometry.entries()) {
      if (i === 0) continue;
      const a = geometry[i - 1];
      // x to the east and z to the south, in metres from a
      const [x, z] = [(s.lon - a.lon) * METRES.lon, (a.lat - s.lat) * METRES.lat];
      const [dx, dz] = [(b.lon - a.lon) * METRES.lon, (a.lat - b.lat) * METRES.lat];
      const east = runsWest(road) ? -dx : dx;
      const forward = isLadder(road) ? dz : east;
      if (!forward) continue;
      const t = clamp((x * dx + z * dz) / (dx * dx + dz * dz));
      const away = Math.hypot(x - t * dx, z - t * dz);
      if (away >= distance) continue;
      distance = away;
      side = Math.sign(forward * (dx * z - dz * x));
    }
  }
  return distance > 45 || distance < 1 ? 0 : side;
}
if (Bun.argv.includes('--survey')) {
  const { elements } = schema.object({ elements: schema.array(way) }).parse(await Bun.file(MAP).json());
  await write(SIDES, {
    attribution: ATTRIBUTION,
    url: references.map.references.find((r) => r.file === 'openstreetmap.json')?.download,
    roadsSHA256: await digest(MAP),
    shopsSHA256: await digest(SHOPS),
    side: Object.fromEntries(addressed.map((s) => [s.osm, sideOf(s, elements)])),
  });
}
const pinned = schema
  .object({ shopsSHA256: schema.string(), side: schema.record(schema.string(), schema.number()) })
  .parse(await Bun.file(SIDES).json());
if (pinned.shopsSHA256 !== (await digest(SHOPS)))
  throw new Error('The shops have changed since their sides were worked out. Run this again with --survey.');

/**
 * Junctions of each street: the real longitude and the game's x, or on a ladder street the negative latitude and the game's
 * z. The map is squeezed by a different amount between every two of them.
 */
const JUNCTIONS: Partial<Record<string, readonly (readonly [real: number, game: number])[]>> = {
  DVR: [
    [114.1323, -400],
    [114.13543, -205],
    [114.1388, -20],
    [114.14082, 184],
    [114.14233, 275],
    [114.1455, 472],
  ],
  QRW: [
    [114.1323, -400],
    [114.13523, -208],
    [114.13905, -20],
    [114.14072, 180],
    [114.1423, 273],
    [114.1455, 472],
  ],
  THI: [
    [114.13739, -100],
    [114.13897, -20],
    [114.14074, 178],
    [114.14223, 270],
  ],
  BON: [
    [114.1373, -20],
    [114.14069, 174],
    [114.1422, 269],
    [114.1455, 472],
  ],
  PFL: [
    [114.13199, -338],
    [114.1373, -20],
  ],
  HIL: [
    [-22.2874, -312],
    [-22.28683, -250],
    [-22.2861, -194],
  ],
  WAT: [
    [-22.28835, -312],
    [-22.28744, -250],
    [-22.2866, -194],
    [-22.28582, -145],
    [-22.28498, -57],
  ],
  WES: [
    [-22.28865, -312],
    [-22.28797, -282],
    [-22.287, -226],
    [-22.28569, -143],
    [-22.28425, -69],
  ],
  CEN: [
    [-22.2885, -312],
    [-22.28788, -284],
    [-22.28693, -224],
    [-22.28565, -140],
    [-22.28457, -69],
  ],
};
/** How far along its street a shop is, or null beyond the last junction. */
function position(s: Entry) {
  const road = roadOf(s);
  const real = isLadder(road) ? -s.lat : s.lon;
  // Connaught Road West has the same side streets as Des Voeux Road West
  const line = JUNCTIONS[road === 'CRW' ? 'DVR' : road] ?? [];
  const i = line.findIndex(([at]) => at >= real);
  if (i <= 0) return null;
  const [[a, from], [b, to]] = [line[i - 1], line[i]];
  return Math.round(lerp(from, to, (real - a) / (b - a)) * 100) / 100;
}

/** Hours for a shop that lists none. They are guesses, for scenery. */
const HOURS: Partial<Record<string, readonly [opens: number, closes: number]>> = {
  convenience: [0, 24],
  supermarket: [8, 22],
  bank: [9, 13],
  bakery: [7, 20],
  coffee: [8, 20],
  restaurant: [11, 23],
  'cha-chaan-teng': [7, 22],
  'fast-food': [6, 23],
  'roast-meat': [10, 21],
  pharmacy: [9, 22],
  garage: [9, 18],
  laundry: [7, 23],
  amusement: [10, 24],
};
const DAY = 96;
/** The game has one day that repeats, a Saturday. */
const SATURDAY = /Sa|Mo-Su|Tu-Su/;
/** Opening time and duration, in quarter-hours. */
function hours(s: Pick<Entry, 'osm' | 'category'> & { hours?: string | null }) {
  if (s.hours === '24/7') return [0, DAY];
  const spell = s.hours?.split(';').find((part) => SATURDAY.test(part)) ?? s.hours;
  const times = Array.from(spell?.matchAll(/(\d\d):(\d\d)/g) ?? [], (m) => Number(m[1]) * 4 + Number(m[2]) / 15);
  if (times.length > 1) return [times[0], (times[times.length - 1] - times[0] + DAY) % DAY || DAY];
  const [opens, closes] = HOURS[s.category] ?? [10, 20];
  // neighbours do not all close at the same minute
  const late = closes === 24 ? 0 : (Number(s.osm.slice(-1)) % 3) - 1;
  return [opens * 4, (closes - opens) * 4 + late];
}

/** Typing mistakes in OpenStreetMap. */
const TYPOS = [
  ['fairwood', 'Fairwood'],
  ['潮洲', '潮州'],
  ['Siu Hinf', 'Siu Hing'],
  ['Lense Centre', 'Lens Centre'],
  ['Tangs Roast', "Tang's Roast"],
] as const;
const corrected = (name: string | null) =>
  TYPOS.reduce((text, [wrong, right]) => text.replace(wrong, right), name ?? '');

const shops = addressed.flatMap((s) => {
  const { osm } = s;
  const [side, at] = [pinned.side[osm], position(s)];
  if (!side || at === null) return [];
  const [opens, duration] = hours(s);
  const [zh, en] = [corrected(s.zh), corrected(s.en)];
  const category = s.type === 'beauty' ? 'hair' : s.category;
  return [{ osm, road: roadOf(s), side, at, zh, en: en === '759' ? '759 Store' : en, category, opens, duration }];
});
// Ground-floor FEHD licences, 24 December 2026. The survey's sides take precedence over number parity.
// Two are game centre licences. Their streets are not in the game, so they stand on its west end of Queen's Road West.
for (const { licence, road, side, at, zh, en, category } of licences) {
  const osm = 'licence/' + licence;
  const [opens, duration] = hours({ osm, category });
  shops.push({ osm, road, side, at, zh, en, category, opens, duration });
}
await write('src/assets/shops.json', { attribution: ATTRIBUTION, shops });
process.stdout.write(`${shops.length} street-level shops\n`);
