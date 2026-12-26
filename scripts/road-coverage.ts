/**
 * bun run references --place map && bun scripts/road-coverage.ts
 *
 * Plan comparison only. A covered way follows a matching drawn alignment throughout the part inside EDGE.
 * This does not certify connectivity, paving continuity or walkability. An OSM way may be one block,
 * one carriageway or a whole street. The length share accounts for how often the source is split.
 */
import { mock } from 'bun:test';
import { createHash } from 'node:crypto';

import sharp from 'sharp';
import { z as schema } from 'zod';

import places from '../references/places.json';
import { GeometryBuilder } from '../src/core/geometry/geometry-builder';
import { EDGE, PLACES, ROADS, roadName } from '../src/world/layout';
import { beside } from '../src/world/streets/beside';
import { CROSSINGS, JUNCTIONS } from '../src/world/streets/junctions';
import { Manifest, toGame } from './lib/references';
import { compareWay, type Trace } from './lib/road-coverage';

const { map } = Manifest.parse(places);
const source = Bun.file('references/files/map/openstreetmap.json');
if (!(await source.exists())) throw new Error('Download the survey with bun run references --place map');
const osm = schema
  .object({
    osm3s: schema.object({ timestamp_osm_base: schema.string() }),
    elements: schema.array(
      schema.object({
        type: schema.string(),
        id: schema.number(),
        tags: schema.record(schema.string(), schema.string()).optional(),
        geometry: schema.array(schema.object({ lat: schema.number(), lon: schema.number() })).optional(),
      }),
    ),
  })
  .parse(await source.json());

const traces: Trace[] = [];
function traceRoads() {
  for (const r of ROADS) {
    for (let i = 0; i < r.n - 1;) {
      const { id, name, zh } = roadName(r, i);
      const start = i;
      do {
        i++;
      } while (i < r.n - 1 && roadName(r, i).id === id);
      const line = (offset: number) =>
        Array.from({ length: i - start + 1 }, (_, j) => {
          const [x, , z] = beside(r, start + j, offset);
          return { x, z };
        });
      const road: Trace = { kind: 'road', name, zh, points: line(0), raised: r.elevated, tolerance: r.hw };
      traces.push(road);
      if (r.hill) traces.push({ ...road, kind: 'walk' });
      if (r.walk)
        for (const side of [-1, 1])
          traces.push({ ...road, kind: 'walk', points: line(side * (r.hw + r.walk / 2)), tolerance: r.walk / 2 });
    }
  }
  for (const { road: r, c } of CROSSINGS) {
    const points = [-r.hw, r.hw].map((d) => {
      const [x, , z] = beside(r, c, d);
      return { x, z };
    });
    traces.push({ kind: 'crossing', points, tolerance: 1.4 });
  }
}

// Read the same transformed paving slabs and individual treads as the mesh builder.
// A plaza is not a route just because a reference footway cuts through it.
class Paving extends GeometryBuilder {
  constructor(private readonly centre = false) {
    super();
  }
  override box(...args: Parameters<GeometryBuilder['box']>) {
    const [style, x, y, z, width, height, depth] = args;
    if (this.centre ? width < 2 || height > 0.5 : style.mat !== 'walk' && style.mat !== 'paver') return;
    const step = this.centre || depth <= 1;
    if (!step && Math.max(width, depth) < 3 * Math.min(width, depth)) return;
    const alongX = !step && width > depth;
    const points = [-0.5, 0.5].map((d) => {
      const [u, , v] = this.world(x + (alongX ? d * width : 0), y, z + (alongX ? 0 : d * depth));
      return { x: u, z: v };
    });
    const street = PLACES.find(
      (p) => p.id === 'street' && Math.abs(p.x - x) < width / 2 && Math.abs(p.z - z) < depth / 2,
    );
    const label = this.centre ? ROADS.find((r) => r.id === 'CEN') : street;
    traces.push({
      kind: step ? 'steps' : 'walk',
      name: label?.name,
      zh: label?.zh,
      points,
      tolerance: (alongX ? depth : width) / 2,
    });
  }
}
traceRoads();
// Only the lighting pass needs a browser canvas. Neither the pavement nor its placement depends on the lights.
await mock.module('../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));
const { buildCampus } = await import('../src/world/buildings/campus');
const { escalators } = await import('../src/world/streets/transit');
buildCampus(new Paving());
escalators(new Paving(true));

const items: Array<
  Omit<NonNullable<ReturnType<typeof compareWay>>, 'pieces'> & {
    id: number;
    name: string | null;
    zh: string | null;
    highway: string;
    footway?: string;
  }
> = [];
const paths: string[] = [];
const coordinates = ({ x, z }: { x: number; z: number }) => x.toFixed(2) + ',' + z.toFixed(2);
for (const { type, id, tags, geometry } of osm.elements) {
  if (type !== 'way' || !tags?.highway) continue;
  if (!geometry?.length) throw new Error('No geometry for highway ' + id);
  const result = compareWay(
    geometry.map((p) => toGame(p, map)),
    tags,
    traces,
    EDGE,
  );
  if (!result) continue;
  const { pieces, ...row } = result;
  items.push({
    id,
    name: tags['name:en'] ?? tags.name ?? null,
    zh: tags['name:zh'] ?? null,
    highway: tags.highway,
    footway: tags.footway,
    ...row,
  });
  const stroke =
    row.status === 'covered'
      ? '#52e7a7'
      : row.status === 'partial'
        ? '#f2cf56'
        : row.kind === 'road'
          ? '#ff8245'
          : '#746573';
  const d = pieces.map(({ from, to }) => 'M' + coordinates(from) + 'L' + coordinates(to)).join('');
  paths.push('<path stroke="' + stroke + '" stroke-width="' + (row.kind === 'road' ? 1.5 : 0.7) + '" d="' + d + '"/>');
}
if (!items.length) throw new Error('No highway ways intersect EDGE');
const summary = (rows: typeof items) => {
  const count = rows.length;
  const covered = rows.filter((row) => row.status === 'covered').length;
  const partial = rows.filter((row) => row.status === 'partial').length;
  const length = rows.reduce((n, row) => n + row.length, 0);
  const matched = rows.reduce((n, row) => n + row.matched, 0);
  return {
    count,
    covered,
    partial,
    missing: count - covered - partial,
    coveredPercent: count ? +((100 * covered) / count).toFixed(2) : null,
    length: +length.toFixed(1),
    matched: +matched.toFixed(1),
    lengthPercent: length ? +((100 * matched) / length).toFixed(2) : null,
  };
};
const totals = {
  all: summary(items),
  ...Object.fromEntries(
    ['road', 'walk', 'steps', 'crossing'].map((k) => [k, summary(items.filter((i) => i.kind === k))]),
  ),
};
const attribution = '© OpenStreetMap contributors · ODbL 1.0 · https://www.openstreetmap.org/copyright';
// Keep the calibration fixed. Re-fitting it after each moved junction would
// change the coordinate system of every building and conceal local errors.
const ids = new Map(ROADS.map((r) => [r.name, r.id]));
ids.set('Bonham Road', 'PFL');
const controls = map.points.map((p) => {
  const labels = p.name.split(' and ');
  const target = toGame(p, map);
  const junction =
    labels.length === 2
      ? JUNCTIONS.find((j) => labels.every((label) => j.links.some((l) => l.road.id === ids.get(label))))
      : undefined;
  if (labels.length === 2 && !junction) throw new Error('No junction for ' + p.name);
  // Compare the two landmark centres in the live map, never the old coordinates from the survey.
  const anchor = junction ?? PLACES.find((place) => place.name === p.name);
  if (!anchor) throw new Error('No map anchor for ' + p.name);
  const { x, z } = anchor;
  return { name: p.name, x, z, original: p.error, offset: Math.hypot(x - target.x, z - target.z) };
});
const report = {
  controls,
  controlRms: Math.sqrt(controls.reduce((s, c) => s + c.offset ** 2, 0) / controls.length),
  attribution,
  asOf: osm.osm3s.timestamp_osm_base,
  sha256: createHash('sha256')
    .update(await source.bytes())
    .digest('hex'),
  area: EDGE,
  projection: { origin: map.origin, rotation: map.rotation, scale: map.scale },
  method:
    'OSM highway ways clipped to EDGE. Distances in game metres to eligible traces of the same type and level. Named ways need a matching name. Unnamed carriageways need an unnamed carriageway. Angles within 30 degrees and offsets within half-width. Areas compared by perimeter. Each gap illustrates the first uncovered sample against the nearest trace of that type. Building interiors and navigability require separate review.',
  totals,
  items,
};
await Bun.write('reports/road-coverage.json', JSON.stringify(report, null, 2) + '\n');
process.stdout.write(JSON.stringify(totals, null, 2) + '\n');
const { minX, minZ, maxX, maxZ } = EDGE;
const game = traces.map(
  (t) =>
    '<polyline stroke="#67dcfa" stroke-width="' +
    (t.kind === 'road' ? 1.45 : 0.5) +
    '" points="' +
    t.points.map(coordinates).join(' ') +
    '"/>',
);
const width = maxX - minX,
  height = maxZ - minZ;
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1856" height="${Math.ceil((1856 * height) / width) + 88}">
 <rect width="100%" height="100%" fill="#131f2b"/>
 <svg y="0" width="1856" height="${Math.ceil((1856 * height) / width)}" viewBox="${minX} ${minZ} ${width} ${height}" fill="none">
 ${paths.join('')}${game.join('')}</svg>
 <g fill="#e7f1ff" font-family="Arial" font-size="23">
 <text x="24" y="96.7%">Street alignment · north up　<tspan fill="#67dcfa">Game</tspan>　<tspan fill="#52e7a7">Covered</tspan>　<tspan fill="#f2cf56">Partial</tspan>　<tspan fill="#ff8245">Missing street</tspan>　<tspan fill="#ae99ab">Missing footpath, steps or crossing</tspan></text>
 <text x="24" y="99%">${attribution} · ${osm.osm3s.timestamp_osm_base}</text></g></svg>`;
await sharp(Buffer.from(svg)).png().toFile('reports/road-coverage.png');
