import { expect, it } from 'vitest';

import {
  KERB,
  naturalHeight,
  pickupKerb,
  road,
  ROADS,
  roadsNear,
  safeStreet,
  STEP,
  terrainY,
  verge,
} from '../../src/world/layout';

/** The lowest step that stopped a scooter was 0.43 metres. Junctions and sloping streets are left out. */
it('leaves no ledge between a pavement and the open ground beside it', () => {
  const drops = ROADS.filter((r) => r.walk > 0).flatMap((r) =>
    Array.from({ length: r.n - 2 }, (_, i) => i + 1).flatMap((i) => {
      if (Math.abs(r.y[i + 1] - r.y[i - 1]) > 0.1) return [];
      return [-1, 1].flatMap((side) => {
        const off = side * (verge(r) + 1);
        const [x, z] = [r.x[i] - r.tz[i] * off, r.z[i] + r.tx[i] * off];
        // steeper ground has a wall or a railing
        if (Math.abs(naturalHeight(x, z) - r.y[i]) > 1) return [];
        return roadsNear(x, z, 24).some((n) => n.road !== r) ? [] : [r.y[i] + KERB - terrainY(x, z)];
      });
    }),
  );
  expect(drops.length).toBeGreaterThan(500);
  expect(Math.max(...drops)).toBeLessThan(0.3);
});

it.each([
  [-85, -238, -1],
  [-68, -183, 1],
])('recovers a car inside the single Whitty lane away from the tramway at %s,%s', (x, z, dir) => {
  const spot = safeStreet(x, z);
  const [lane] = roadsNear(spot.x, spot.z, 2);
  expect(lane.road.id).toBe('WHI');
  expect(lane.road.hw - lane.d).toBeGreaterThan(1.3);
  expect(Math.cos(spot.heading) * dir).toBeGreaterThan(0.9);
});

it('turns Hatton Road gently enough for a minibus to follow', () => {
  const { n, tx, tz } = road('HAT');
  // a minibus circles in nine metres at 40 km/h, and needs room to spare on a road seven metres wide
  for (let i = 3; i < n - 3; i++) {
    const turned = Math.atan2(tx[i + 2], tz[i + 2]) - Math.atan2(tx[i - 2], tz[i - 2]);
    const by = Math.abs(Math.atan2(Math.sin(turned), Math.cos(turned)));
    expect((4 * STEP) / by, `sample ${i}`).toBeGreaterThan(18);
  }
});

// The lane sweep in scripts/check-clipping.ts follows alternate road samples. An abrupt
// change in grade at a side street used to put a crest through its 60 cm bumper ray.
it('leaves the bumper line clear over short blocks between junctions', () => {
  const crests: string[] = [];
  for (const r of ROADS) {
    for (let i = 3; i + 3 < r.n; i += 2) {
      const bumper = (r.y[i - 1] + r.y[i + 1]) / 2 + 0.6;
      if (r.y[i] >= bumper) crests.push(`${r.id} sample ${i}`);
    }
  }
  expect(crests).toEqual([]);
});

it.each([
  ['Shek Tong Tsui', -230, -220],
  ['University Museum', 76, -27],
  ['Western Cargo Pier', 40, -318],
  ['Centennial Campus', -205, 20],
  ['Main Building', 1.5, -61],
  ['Sai Ying Pun station', 405, -230],
] as const)('stops on the address side at %s and picks the passenger up from the pavement', (_, x, z) => {
  const [address] = roadsNear(x, z, 100);
  const stop = safeStreet(x, z, true);
  const kerb = pickupKerb(stop.x, stop.z);
  const [lane] = roadsNear(stop.x, stop.z, 15);
  const [waiting] = roadsNear(kerb.x, kerb.z, 15);
  for (const p of [lane, waiting]) {
    expect(p.road.id).toBe(address.road.id);
    expect(p.side).toBe(address.side);
  }
  expect(lane.d).toBeLessThan(address.road.hw);
  expect(waiting.d).toBeGreaterThan(address.road.hw);
  expect(waiting.d).toBeLessThan(verge(address.road));
});
