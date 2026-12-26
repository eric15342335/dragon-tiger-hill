import { DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { expect, it } from 'vitest';

import { minibus } from '../../src/actors/vehicles/minibus-model';
import { GeometryBuilder } from '../../src/core/geometry/geometry-builder';

const body = new GeometryBuilder(0);
const glass = new GeometryBuilder(0);
const distant = new GeometryBuilder(0);
minibus(body, glass);
minibus(distant, null);

const shell = body.geo('body', 0, 0);
const closed = distant.geo('body', 0, 0);
const walls = new MeshBVH(shell.build());
const panes = new MeshBVH(glass.geo('glass', 0, 0).build());
const painted = new MeshBVH(closed.build());

it('leaves the right hand driver a clear view through both the windscreen and side glass', () => {
  for (const way of [
    [0, 0, 1],
    [-1, 0, 0],
  ]) {
    const ray = new Ray(new Vector3(-0.5, 1.68, 1.85), new Vector3(...way));
    expect(walls.raycastFirst(ray, DoubleSide)).toBeNull();
    expect(panes.raycastFirst(ray, DoubleSide)).not.toBeNull();
    expect(painted.raycastFirst(ray, DoubleSide)).not.toBeNull();
  }
  expect(closed.idx.length).toBeLessThan(shell.idx.length);
});

it('keeps the green roof above the cream metal at both ends', () => {
  for (const mesh of [walls, painted]) {
    const colours = mesh.geometry.getAttribute('color');
    for (const z of [-2.84, 2.66])
      for (const x of [-0.62, 0, 0.62]) {
        const hit = mesh.raycastFirst(new Ray(new Vector3(x, 4, z), new Vector3(0, -1, 0)), DoubleSide);
        if (!hit?.face) throw new Error('Opening in the roof');
        const i = hit.face.a;
        expect(colours.getY(i)).toBeGreaterThan(colours.getX(i));
        expect(colours.getY(i)).toBeGreaterThan(colours.getZ(i));
      }
  }
});

it('mounts both mirrors at the cab, clear of the rear quarter windows', () => {
  for (const x of [-1.24, 1.24]) {
    const hit = walls.raycastFirst(new Ray(new Vector3(x, 1.42, 4), new Vector3(0, 0, -1)), DoubleSide);
    expect(hit?.point.z).toBeGreaterThan(2);
  }
});
