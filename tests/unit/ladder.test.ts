import { expect, it } from 'vitest';

import survey from '../../references/places.json';
import { toGame } from '../../scripts/lib/references';
import { road, roadsNear } from '../../src/world/layout';
import { JUNCTIONS } from '../../src/world/streets/junctions';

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
