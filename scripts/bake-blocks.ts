/**
 * bun run references
 * bun scripts/bake-blocks.ts
 *
 * Fit to the Lands survey using the same grid and exclusions as gameplay.
 * No maps, spatial search or fitting code go into the shipped page.
 */
import places from '../references/places.json';
import { GeometryBuilder } from '../src/core/geometry/geometry-builder';
import { clearance } from '../src/logic/footprint';
import { clearOfStory } from '../src/logic/shops';
import { type Block, type Claim, reserveBlock } from '../src/world/buildings/blocks';
import type { Footprint } from '../src/world/buildings/city';
import { EDGE, terrainY, roadsNear, verge } from '../src/world/layout';
import { lots, probes } from './lib/block-fit';
import { type Outline, readOutlines } from './lib/outlines';

const survey = await readOutlines(places.map, EDGE);
const blocks: Block[] = [];
const omitted = new Map<string, string>();

function fit(site: Outline, claim: Claim, houses: Footprint[]): Block | string {
  const { kind, id, base, top } = site;
  if (kind !== 'Tower' && kind !== 'Podium')
    return kind.startsWith('Open')
      ? 'Open-sided shelter: a closed block would obstruct access'
      : 'Temporary structure outside the permanent building pass';
  if (base === null || top === null || top - base < 2.6) return 'No usable above-ground height in survey';
  const h = Math.round((top - base) * 100) / 100;
  const storeys = site.storeys || Math.max(1, Math.round(h / 3.25));
  const plans = lots(site);
  if (!plans.length) return 'Too narrow or irregular for a solid without filling a courtyard or alley';
  let reason = 'Inside a reserved site or its two-metre clearance grid';
  const near = houses.filter(
    (f) => Math.hypot(site.x - f.x, site.z - f.z) < Math.hypot(f.w, f.d) / 2 + Math.hypot(plans[0].w, plans[0].d) + 5,
  );
  sites: for (const { x, z, w, d, ry } of plans) {
    let high = -Infinity,
      low = Infinity;
    const plan = { x, z, w, d, ry };
    for (const p of probes(plan)) {
      if (p.x < EDGE.minX + 4 || p.x > EDGE.maxX - 4) {
        reason = 'Intersects the road closures at the edge of play';
        continue sites;
      }
      if (p.z < -300) {
        reason = 'Harbour, freight yard or Connaught Road frontage';
        continue sites;
      }
      // Outside the two university approaches the flanking slopes are
      // residential, including the switchbacks above Pokfield Road.
      const flank = (p.x > 274 && p.z < 235) || (p.x < -367 && p.z < 255);
      if (p.z > -34 && !flank) {
        reason = 'Reserved for the campus, halls and hillside paths';
        continue sites;
      }
      if (!clearOfStory(p.x, p.z)) {
        reason = 'Inside the protected story or job corridor';
        continue sites;
      }
      const road = roadsNear(p.x, p.z, 17).find((q) => q.d < verge(q.road) + 0.65);
      if (road) {
        reason = 'Pavement or carriageway on ' + road.road.name;
        continue sites;
      }
      const bridge = roadsNear(p.x, p.z, 15, true).find((q) => q.d < q.road.hw + 2.7);
      if (bridge) {
        reason = 'Elevated road and supports on ' + bridge.road.name;
        continue sites;
      }
      const obstacle = near.find((house) => clearance(house, p.x, p.z) < 0.46);
      if (obstacle) {
        reason =
          'Site already occupied by ' +
          (obstacle.surveyId ?? `street block at (${obstacle.x.toFixed(1)}, ${obstacle.z.toFixed(1)})`);
        continue sites;
      }
      const y = terrainY(p.x, p.z);
      high = Math.max(high, y);
      low = Math.min(low, y);
    }

    if (high - low > Math.min(7, h * 0.5)) {
      reason = 'Steep site needs a stepped foundation';
      continue;
    }
    const block = {
      surveyId: id,
      ...plan,
      h,
      storeys,
      high: Math.ceil(high * 10) / 10,
      low: Math.floor(low * 10) / 10,
    };
    if (reserveBlock(claim, block)) return block;
    reason = 'Inside a reserved site or its two-metre clearance grid';
  }
  return reason;
}

Bun.plugin({
  name: 'survey-sites',
  setup(build) {
    build.onLoad({ filter: /[\\/]world[\\/]atmosphere[\\/]lightmap\.ts$/ }, () => ({
      contents: 'export function addLight() {}',
      loader: 'js',
    }));
  },
});
const rank = (o: Outline) => (o.kind === 'Tower' ? 10000 : 0) + (o.top ?? 0) - (o.base ?? 0);
const { buildCity } = await import('../src/world/buildings/city');
buildCity(new GeometryBuilder(), 1, (_k, houses, claim) => {
  const named = new Set(houses.map((f) => f.surveyId));
  for (const outline of survey.toSorted((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id))) {
    if (named.has(outline.id)) continue;
    const decision = fit(outline, claim, houses);
    if (typeof decision === 'string') omitted.set(outline.id, decision);
    else {
      blocks.push(decision);
      houses.push(decision);
    }
  }
});
if (!blocks.length) throw new Error('No buildable survey plots. Check the footprint projection and city reservations.');
await Bun.write('src/assets/blocks.json', JSON.stringify(blocks) + '\n');
await Bun.write('reports/block-exclusions.json', JSON.stringify(Object.fromEntries(omitted), null, 2) + '\n');
process.stdout.write(`${blocks.length} surveyed blocks. See reports/block-exclusions.json for the remaining plots.\n`);
