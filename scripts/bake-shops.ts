/**
 * The address survey and raw Overpass query live in references/research/shops.
 * Both snapshots © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright
 * bun scripts/bake-shops.ts reuses the pinned side survey offline.
 * After bun run references --place map, pass --survey to derive it again from the latest road centrelines.
 */
import { createHash } from 'node:crypto';

import { z as schema } from 'zod';

import references from '../references/places.json';
import records from '../references/research/shops/shops.json';

const source = 'references/research/shops/shops.json';
const sides = 'references/research/shops/frontages.json';
const osm = 'references/files/map/openstreetmap.json';
const digest = async (path: string) =>
  createHash('sha256')
    .update(await Bun.file(path).bytes())
    .digest('hex');
const alongZ = (id: string) => ['CEN', 'WAT', 'WES', 'HIL'].includes(id);
const addressed = records.filter(
  (r) =>
    r.roadFrom === 'address' &&
    !/撚/.test(r.zh ?? '') &&
    !['clinic', 'doctors', 'dentist'].includes(r.type) &&
    (!r.level || ['0', 'G'].includes(r.level)),
);
type Entry = (typeof records)[number];
const roadOf = (s: Entry) => (s.street?.startsWith('般咸道') ? 'BON' : s.road);
const point = schema.object({ lat: schema.number(), lon: schema.number() });
const way = schema.object({
  tags: schema.record(schema.string(), schema.string()).optional(),
  geometry: schema.array(point).optional(),
});

// Project onto a carriageway (steps count on Centre Street), never onto one of its two pavements.
// The sign of the cross product follows the order in layout.ts, regardless of OSM's one-way direction.
function survey(ways: schema.infer<typeof way>[], s: Entry) {
  const id = roadOf(s);
  let distance = Infinity,
    side = 0;
  for (const { tags, geometry } of ways) {
    if (
      !geometry ||
      !tags ||
      tags['name:zh'] !== s.street?.split(' ')[0] ||
      !/^(primary|secondary|tertiary|residential|steps|pedestrian)$/.test(tags['highway'])
    )
      continue;
    for (let i = 1; i < geometry.length; i++) {
      const a = geometry[i - 1],
        b = geometry[i];
      const x = (s.lon - a.lon) * 103000,
        z = (a.lat - s.lat) * 111200,
        dx = (b.lon - a.lon) * 103000,
        dz = (a.lat - b.lat) * 111200;
      const direction = alongZ(id) ? dz : id === 'PFL' || id === 'BON' ? -dx : dx;
      if (!direction) continue;
      const t = Math.min(1, Math.max(0, (x * dx + z * dz) / (dx * dx + dz * dz)));
      const d = Math.hypot(x - t * dx, z - t * dz);
      if (d < distance) {
        distance = d;
        side = Math.sign(direction * (dx * z - dz * x));
      }
    }
  }
  return distance > 45 || distance < 1 ? 0 : side;
}
const attribution = '© OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright';
if (Bun.argv.includes('--survey')) {
  const { elements } = schema.object({ elements: schema.array(way) }).parse(await Bun.file(osm).json());
  const streets = elements.filter((e) => e.tags?.['highway']);
  const url = references.map.references.find((r) => r.file === 'openstreetmap.json')?.download;
  const side = Object.fromEntries(addressed.map((s) => [s.osm, survey(streets, s)]));
  await Bun.write(
    sides,
    JSON.stringify(
      { attribution, url, roadsSHA256: await digest(osm), shopsSHA256: await digest(source), side },
      null,
      2,
    ) + '\n',
  );
}
const pinned = schema
  .object({ shopsSHA256: schema.string(), side: schema.record(schema.string(), schema.number()) })
  .parse(await Bun.file(sides).json());
if (pinned.shopsSHA256 !== (await digest(source)))
  throw new Error('Shop list changed. Refresh frontages with --survey.');

// The town is compressed by different amounts between junctions. Interpolate along each street.
// On the cross streets use southward distance from the equator (negative latitude).
type Marks = [number, number][];
const marks: Record<string, Marks> = {
  DVR: [
    [114.1323, -400],
    [114.13543, -205],
    [114.1388, -20],
    [114.14082, 150],
    [114.14233, 330],
    [114.1455, 472],
  ],
  QRW: [
    [114.1323, -400],
    [114.13523, -208],
    [114.13905, -20],
    [114.14072, 151],
    [114.1423, 330],
    [114.1455, 472],
  ],
  THI: [
    [114.13739, -100],
    [114.13897, -20],
    [114.14074, 154],
    [114.14223, 331],
  ],
  BON: [
    [114.1373, -20],
    [114.14069, 158],
    [114.1422, 330],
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
    [-22.28797, -250],
    [-22.287, -192],
    [-22.28569, -145],
    [-22.28425, -75],
  ],
  CEN: [
    [-22.2885, -312],
    [-22.28788, -250],
    [-22.28693, -194],
    [-22.28565, -145],
    [-22.28457, -92],
  ],
};
function position(id: string, s: Entry) {
  const p = alongZ(id) ? -s.lat : s.lon;
  const line = marks[id === 'CRW' ? 'DVR' : id];
  const i = line.findIndex(([at]) => at >= p);
  if (i <= 0) return null;
  const [[a, x], [b, y]] = [line[i - 1], line[i]];
  return Math.round((x + ((y - x) * (p - a)) / (b - a)) * 100) / 100;
}

// The game has one repeating day. Use Saturday's spell (the sky is dated 2026-09-12).
// Unlisted hours are scenery choices. Independent shops close a quarter hour apart.
const defaults: Record<string, [number, number]> = {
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
};
function hours(s: Entry) {
  if (s.hours === '24/7') return [0, 96];
  const spell = s.hours?.split(';').find((p) => /Sa|Mo-Su|Tu-Su/.test(p)) ?? s.hours;
  const times = Array.from(spell?.matchAll(/(\d\d):(\d\d)/g) ?? [], (m) => Number(m[1]) * 4 + Number(m[2]) / 15);
  if (times.length > 1) return [times[0], (times[times.length - 1] - times[0] + 96) % 96 || 96];
  const [a, b] = defaults[s.category] ?? [10, 20];
  return [a * 4, (b - a) * 4 + (b === 24 ? 0 : (Number(s.osm.slice(-1)) % 3) - 1)];
}
const shops = addressed.flatMap((s) => {
  const road = roadOf(s),
    side = pinned.side[s.osm],
    at = position(road, s);
  if (!side || at === null) return [];
  const [opens, duration] = hours(s);
  const zh = s.zh?.replace('潮洲', '潮州') ?? '';
  const en =
    s.en
      ?.replace('Siu Hinf', 'Siu Hing')
      .replace('Lense Centre', 'Lens Centre')
      .replace('Tangs Roast', "Tang's Roast") ?? '';
  const category = s.type === 'beauty' ? 'hair' : s.category;
  return [{ osm: s.osm, road, side, at, zh, en, category, opens, duration }];
});
await Bun.write('src/assets/shops.json', JSON.stringify({ attribution, shops }, null, 2) + '\n');
process.stdout.write(shops.length + ' street-level shops\n');
