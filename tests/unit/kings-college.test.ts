import { Vector3 } from 'three/webgpu';
import { beforeAll, expect, it, vi } from 'vitest';

import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';
import { castWorld, createPhysics, GROUP } from '../../src/core/physics';
import { kingsCollege } from '../../src/world/buildings/kings-college';
import { boxes, posts, tri } from '../../src/world/colliders';
import { placeAt, roadsNear, terrainY, verge } from '../../src/world/layout';

vi.mock('../../src/world/atmosphere/lightmap', () => ({ addLight: () => undefined }));

const OX = 148;
const OY = 41;
const OZ = -73;
const G_Y = -3.4;

beforeAll(() => {
  boxes.length = 0;
  posts.length = 0;
  tri.v.length = 0;
  tri.i.length = 0;
  const k = new GeometryBuilder();
  k.at(OX, OY, OZ, 0, () => kingsCollege(k));
});

it('keeps outer walls and pavilions clear of Bonham Road, Western Street, High Street and the west neighbour', () => {
  // street furniture and railings are lower than any wall
  const walls = boxes.filter((b) => b.y + b.hy > OY + 5);
  expect(walls.length).toBeGreaterThan(20);
  for (const { x, z, hx, hz, ry } of walls)
    for (const [i, j] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ]) {
      const wx = x + i * hx * Math.cos(ry) + j * hz * Math.sin(ry);
      const wz = z - i * hx * Math.sin(ry) + j * hz * Math.cos(ry);
      for (const { d, road } of roadsNear(wx, wz, 25))
        expect(d, `wall at ${wx.toFixed(1)}, ${wz.toFixed(1)} and ${road.id}`).toBeGreaterThan(verge(road));
      // the block to the west, 3244616201T20131118, ends at x 124.2
      expect(wx).toBeGreaterThan(126);
    }
});

it('carves sunken G/F garden and court below floor level while keeping wings solid to authentic 5-floor heights', () => {
  expect(terrainY(OX - 3.5, OZ + 13.5)).toBeLessThan(OY + G_Y);
  expect(terrainY(OX - 2.75, OZ - 6.5)).toBeLessThan(OY + G_Y);
  expect(Math.min(...boxes.map((b) => b.y - b.hy))).toBeLessThan(terrainY(OX + 15.8, OZ - 25.0));
  expect(Math.min(...boxes.map((b) => b.y - b.hy))).toBeLessThan(terrainY(OX - 19.5, OZ - 25.0));
  // Modern 2000 5-storey West Wing roof (14.6) and overrun (16.6)
  expect(Math.max(...boxes.map((b) => b.y + b.hy))).toBeCloseTo(OY + 16.6, 1);
  // South Wing brick attic parapet reaches ~OY + 10.85..11.43
  const southTop = Math.max(
    ...boxes.filter((b) => b.x > OX - 12 && b.x < OX + 5 && b.z > OZ + 6.4 && b.z < OZ + 11.4).map((b) => b.y + b.hy),
  );
  expect(southTop).toBeGreaterThan(OY + 10.8);
});

it('blocks Rapier rays on all exterior wings and keeps the garden gateway and G/F courtyard archway open', async () => {
  const world = await createPhysics();
  try {
    world.step();

    // Outer East Assembly Hall wall along Western Street
    const hallHit = castWorld(
      world,
      new Vector3(OX + 18.5, OY + 2.0, OZ - 16.0),
      new Vector3(-1, 0, 0),
      10,
      GROUP.world,
    );
    expect(hallHit).not.toBeNull();
    expect(hallHit ?? 99).toBeLessThan(3.5);

    // Outer North Wing retaining wall facing High Street
    const northHit = castWorld(
      world,
      new Vector3(OX - 5.0, OY - 6.0, OZ - 28.0),
      new Vector3(0, 0, 1),
      10,
      GROUP.world,
    );
    expect(northHit).not.toBeNull();
    expect(northHit ?? 99).toBeLessThan(4.0);

    // Outer 2000 West Wing wall
    const westHit = castWorld(world, new Vector3(OX - 22.0, OY + 6.0, OZ - 6.0), new Vector3(1, 0, 0), 10, GROUP.world);
    expect(westHit).not.toBeNull();
    expect(westHit ?? 99).toBeLessThan(3.5);

    // SE-South corner pavilion facade facing Bonham Road
    const southPavHit = castWorld(
      world,
      new Vector3(OX + 7.7, OY + 5.0, OZ + 17.0),
      new Vector3(0, 0, -1),
      10,
      GROUP.world,
    );
    expect(southPavHit).not.toBeNull();
    expect(southPavHit ?? 99).toBeLessThan(4.0);

    // Open Bonham Rd garden gateway (x ∈ [2.4, 4.4], y = 0.8 above pavement)
    const gateHit = castWorld(
      world,
      new Vector3(OX + 3.4, OY + 0.8, OZ + 18.5),
      new Vector3(0, 0, -1),
      3.0,
      GROUP.world,
    );
    expect(gateHit).toBeNull();

    // Open G/F central arcade archway leading from sunken garden to basketball court (i = 4, x = -2.4375)
    const archHit = castWorld(
      world,
      new Vector3(OX - 2.4375, OY + G_Y + 1.4, OZ + 11.6),
      new Vector3(0, 0, -1),
      6.5,
      GROUP.world,
    );
    expect(archHit).toBeNull();
  } finally {
    world.free();
  }
});

it("keeps the King's College place label anchored at (148, -73)", () => {
  expect(placeAt(OX, OZ)?.id).toBe('kings');
});

it('keeps solid colliders strictly below the sunken garden staircase and gateway bridge ramp', () => {
  const zBot = OZ + 11.5;
  const zTop = OZ + 16.5;
  const zLanding = OZ + 19.45;
  const zOut = OZ + 22.4;
  const yBot = OY + G_Y;
  const yTop = OY + 0.22;
  const yLanding = OY + 0.92;
  const rampY = (z: number) =>
    z <= zTop
      ? yBot + ((z - zBot) / (zTop - zBot)) * (yTop - yBot)
      : z <= zLanding
        ? yTop + ((z - zTop) / (zLanding - zTop)) * (yLanding - yTop)
        : yLanding;
  const blocking = boxes.filter(
    (b) => !b.soft && b.x + b.hx > OX + 2.5 && b.x - b.hx < OX + 4.6 && b.z > zBot && b.z < zOut && b.y + b.hy > yBot,
  );
  for (const b of blocking) {
    const northZ = Math.max(zBot, b.z - b.hz);
    expect(
      b.y + b.hy,
      `box at (${b.x.toFixed(2)}, ${b.z.toFixed(2)}) top ${(b.y + b.hy).toFixed(2)} exceeds ramp ${rampY(northZ).toFixed(2)} at z=${northZ.toFixed(2)}`,
    ).toBeLessThanOrEqual(rampY(northZ) + 0.05);
  }
});

it('keeps the ground below the floors of the walks, the court and the entrance', () => {
  const above: string[] = [];
  const look = (x: number, z: number, floor: number) => {
    const over = terrainY(OX + x, OZ + z) - OY - floor;
    if (over > 0) above.push(`${x.toFixed(1)}, ${z.toFixed(1)} by ${over.toFixed(2)}`);
  };
  for (const [x0, x1, z0, z1] of [
    [-13.6, 10.1, -21.2, 6.4],
    [-11.55, 5, 8.7, 11.2],
    // east of the stepped planters
    [-4.9, 5, 11.2, 16.5],
  ])
    for (let x = x0; x <= x1; x += 0.5) for (let z = z0; z <= z1; z += 0.5) look(x, z, G_Y);
  // the curved floor behind the columns, and the steps down to it
  for (let a = 0.27; a < 1.4; a += 0.05)
    for (const [r, floor] of [
      [7.4, -0.55],
      [8.5, -0.55],
      [9.6, -0.55],
      [9.9, -0.36],
      [10.2, -0.19],
      [10.6, -0.02],
    ])
      look(8.1 + r * Math.sin(a), 6.4 + r * Math.cos(a), floor);
  expect(above).toEqual([]);
});
