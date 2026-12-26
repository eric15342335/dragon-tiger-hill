import { expect, it } from 'vitest';

import survey from '../../references/places.json';
import { toGame } from '../../scripts/lib/references';
import { road, roadsNear, terrainY, verge } from '../../src/world/layout';
import { JUNCTIONS } from '../../src/world/streets/junctions';

it('meets the surveyed Hill Road corners below the flyover with overhead clearance for double-deckers', () => {
  const crossings = survey.map.points.filter((point) => point.name.startsWith('Hill Road and '));
  expect(crossings).toHaveLength(2);
  for (const p of crossings) {
    const { x, z } = toGame(p, survey.map);
    const street = p.name.includes('Queen') ? 'QRW' : 'DVR';
    const joint = JUNCTIONS.find((j) => [street, 'HIL'].every((id) => j.links.some((l) => l.road.id === id)));
    if (!joint) throw new Error(p.name);
    expect(Math.hypot(joint.x - x, joint.z - z), p.name).toBeLessThan(2);
    const deck = roadsNear(joint.x, joint.z, 5, true).find((n) => n.road.id === 'FLY');
    if (!deck) throw new Error('Missing flyover at ' + p.name);
    expect(deck.y - joint.y, p.name).toBeGreaterThan(7);
  }
});

it('keeps a usable ground floor behind the uphill tram-side shops at Hill Road', () => {
  const tram = road('DVR');
  for (const x of [-175, -163, -134, -126]) {
    const i = tram.x.findIndex((p) => p >= x);
    // Centre of a five-metre shop, with its door 1.2 m behind the pavement.
    const offset = verge(tram) + 1.2 + 2.5;
    const ground = terrainY(tram.x[i] - tram.tz[i] * offset, tram.z[i] + tram.tx[i] * offset);
    expect(ground - tram.y[i], 'shop near ' + x).toBeLessThan(1.5);
  }
});

it('puts Western and Centre streets at their surveyed tram, market and Third Street corners', () => {
  for (const p of survey.map.points.filter((point) => /^(Western|Centre) Street and (?!Bonham)/.test(point.name))) {
    const { x, z } = toGame(p, survey.map);
    const id = p.name.startsWith('Centre') ? 'CEN' : 'WES';
    const cross = p.name.includes('Third') ? 'THI' : p.name.includes('Queen') ? 'QRW' : 'DVR';
    const matches = JUNCTIONS.filter((j) => [id, cross].every((s) => j.links.some((l) => l.road.id === s)));
    expect.soft(matches, p.name).toHaveLength(1);
    expect
      .soft(
        matches.some((j) => Math.hypot(j.x - x, j.z - z) < 12),
        p.name,
      )
      .toBe(true);
  }
});

it('climbs the whole ladder in order with a level crossing at each landing', () => {
  for (const id of ['WES', 'CEN', 'EAS']) {
    const r = road(id);
    let last = -1;
    for (const key of ['DVR', 'QRW', 'FIR', 'SEC', 'THI', 'HIG', 'PFL']) {
      const crossing = JUNCTIONS.find((j) => [id, key].every((k) => j.links.some((l) => l.road.id === k)));
      if (!crossing) throw Error(id + ' misses ' + key);
      const at = crossing.links.find((l) => l.road.id === id);
      if (!at) throw Error(key);
      expect(at.i).toBeGreaterThan(last);
      const next = roadsNear(r.x[at.i], r.z[at.i], 3).find((n) => n.road.id === key);
      expect(Math.abs((next?.y ?? -100) - r.y[at.i])).toBeLessThan(0.5);
      last = at.i;
    }
  }
});
