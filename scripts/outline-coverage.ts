/**
 * bun run references
 * bun scripts/outline-coverage.ts [--label before]
 *
 * Reads the government footprints in one projection. Anonymous massing is
 * reported separately because overlap alone cannot verify a building's identity.
 */
import { parseArgs } from 'node:util';

import places from '../references/places.json';
import { GeometryBuilder } from '../src/core/geometry/geometry-builder';
import { boxes } from '../src/world/colliders';
import { EDGE, ROADS, roadName } from '../src/world/layout';
import { coverage, type Model } from './lib/outline-match';
import { readOutlines } from './lib/outlines';

const {
  values: { label },
} = parseArgs({ options: { label: { type: 'string', default: 'current' } } });
if (!/^[a-zA-Z0-9_-]+$/.test(label)) throw new Error('Use letters, digits, underscores or hyphens for the label.');

// The game also paints lights on a canvas as it builds the city. Only the
// building layouts and solid geometry are needed here, so omit the light pass.
Bun.plugin({
  name: 'footprints',
  setup(build) {
    build.onLoad({ filter: /[\\/]world[\\/]atmosphere[\\/]lightmap\.ts$/ }, () => ({
      contents: 'export function addLight() {}',
      loader: 'js',
    }));
  },
});

const { buildCity, FOOTPRINTS } = await import('../src/world/buildings/city');
const { buildCampus } = await import('../src/world/buildings/campus');

// Stable government identifiers of buildings modelled by hand. Bind the
// catalogue pin only to a block that was actually built around that pin.
const { centennialSites } = await import('../src/world/buildings/campus-centennial');
const { hillsideSites } = await import('../src/world/buildings/campus-hillside');
const { eastSites } = await import('../src/world/buildings/campus-east');
const { mengWahSites } = await import('../src/world/buildings/campus-meng-wah');
const { scienceSites } = await import('../src/world/buildings/campus-science');
const { engineeringSites } = await import('../src/world/buildings/engineering');
const surveyed = [
  ...centennialSites,
  ...hillsideSites,
  ...scienceSites,
  ...engineeringSites,
  ...mengWahSites,
  ...eastSites,
];
const campusIds = new Map([
  ['hku-station-c1', '3190416180T20141212'],
  ['main-building', '3224216127T20050430'],
  ['hung-hing-ying', '3223916197T20050430'],
  ['main-library', '3223416063T20050430'],
  ['fung-ping-shan', '3237416089T20050430'],
  ['tt-tsui', '3240316120T20050430'],
  ['knowles', '3230516048T20050430'],
  ['kk-leung', '3236716044T20050430'],
  ['kadoorie', '3216716066T20050430'],
]);

// A single campus building can include many towers, stairs and wall
// colliders. Take the envelope of the major solids in each top-level group.
class CampusInventory extends GeometryBuilder {
  private nested = false;
  readonly models: Model[] = [];
  override at(...args: Parameters<GeometryBuilder['at']>) {
    if (this.nested) {
      super.at(...args);
      return;
    }
    this.nested = true;
    const first = boxes.length;
    super.at(...args);
    this.nested = false;
    const mass = boxes.slice(first).filter((b) => b.hx >= 3 && b.hz >= 3 && b.hy >= 2.5);
    if (!mass.length) return;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (const b of mass) {
      const c = Math.abs(Math.cos(b.ry)),
        s = Math.abs(Math.sin(b.ry));
      const dx = b.hx * c + b.hz * s,
        dz = b.hz * c + b.hx * s;
      x0 = Math.min(x0, b.x - dx);
      x1 = Math.max(x1, b.x + dx);
      z0 = Math.min(z0, b.z - dz);
      z1 = Math.max(z1, b.z + dz);
    }
    const pin = places.places.find(
      (p) => campusIds.has(p.id) && p.game.x >= x0 && p.game.x <= x1 && p.game.z >= z0 && p.game.z <= z1,
    );
    this.models.push({
      source: 'campus',
      surveyId:
        surveyed.find((site) => Math.abs(site.x - args[0]) < 0.1 && Math.abs(site.z - args[2]) < 0.1)?.surveyId ??
        (pin && campusIds.get(pin.id)),
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      w: x1 - x0,
      d: z1 - z0,
      ry: 0,
    });
  }
}

const outlines = await readOutlines(places.map, EDGE);
buildCity(new GeometryBuilder(), 1);
const campus = new CampusInventory();
buildCampus(campus);
const models: Model[] = [...FOOTPRINTS.map((f) => Object.assign({ source: 'city' as const }, f)), ...campus.models];
const excluded = Bun.file('reports/block-exclusions.json');
const reasons: Record<string, string> = (await excluded.exists()) ? await excluded.json() : {};
// Keep the last failed setback from the bake separate from the observed
// shape mismatch. One continuous road in the renderer
// can carry several names, e.g. Bonham Road and Pok Fu Lam Road.
const roadNames = new Map(
  ROADS.map((r) => [r.name, [...new Set(Array.from({ length: r.n }, (_, i) => roadName(r, i).name))].join(' / ')]),
);
const rows = coverage(outlines, models).map((row) => {
  const why = reasons[row.id];
  if (row.status === 'identified' || !why) return row;
  const lastFitExclusion = why.replace(
    /^(Pavement or carriageway on |Elevated road and supports on )(.+)$/,
    (_whole, prefix: string, name: string) => prefix + (roadNames.get(name) ?? name),
  );
  return Object.assign(row, { lastFitExclusion });
});
const stats = ['identified', 'proxy', 'missing'].map((status) => {
  const group = rows.filter((row) => row.status === status);
  const rms =
    group.length && status !== 'missing'
      ? Math.sqrt(group.reduce((s, r) => s + (r.distance ?? 0) ** 2, 0) / group.length)
      : null;
  return { status, count: group.length, share: group.length / rows.length, rms };
});
const output = `reports/outlines-${label}.json`;
const { origin, scale, rotation } = places.map;
await Bun.write(
  output,
  JSON.stringify(
    { projection: { origin, scale, rotation }, bounds: EDGE, models: models.length, stats, rows },
    null,
    2,
  ) + '\n',
);
process.stdout.write(
  `${rows.length} survey outlines touching the playable area, ${models.length} model envelopes. Game metres.\n`,
);
for (const { status, count, share, rms } of stats)
  process.stdout.write(
    `${status}: ${count} (${(share * 100).toFixed(2)}%)${rms === null ? '' : `, RMS offset ${rms.toFixed(2)} m`}\n`,
  );
process.stdout.write(`Full list: ${output}\n`);
