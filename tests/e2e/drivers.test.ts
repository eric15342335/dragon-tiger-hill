/** Who sits in the cars: the player with every limb inside, and somebody at the wheel of whatever else drives past. */
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

import { expect, test } from './play';

const AXES = [0, 1, 2].flatMap((axis) => [1, -1].map((way) => new Vector3().setComponent(axis, way)));

for (const kind of ['taxi', 'sedan', 'coupe', 'patrol', 'van', 'ambulance', 'minibus', 'bus'] as const)
  test(`nothing of the player sticks out of the ${kind}`, async ({ play }) => {
    await play.open();
    await play.start();
    await play.skipScenes();
    const { body, head, shell } = await play.page.evaluate((k) => {
      const { player, vehicleRegistry } = window.game;
      const car = vehicleRegistry.spawn(k, 60, 12.6, -187, 1.57, true);
      player.board(car);
      const { root, mesh } = player.person;
      const at = car.position.clone();
      const seated: number[] = [];
      // over the whole of the pose, while the springs move
      for (let moment = 0; moment < 6; moment++) {
        car.body.applyImpulse({ x: 0, y: car.body.mass() * 2, z: 0 }, true);
        for (let i = 0; i < 7; i++) window.game.tick(1 / 30);
        root.updateMatrixWorld(true);
        car.mesh.updateMatrixWorld(true);
        const into = car.mesh.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
        for (let i = 0; i < mesh.geometry.getAttribute('position').count; i += 3)
          seated.push(...mesh.getVertexPosition(i, at).applyMatrix4(into).toArray());
      }
      const surfaces = [car.model.geometry, car.model.glass].flatMap((g) => g ?? []);
      const skull = player.person['bones'].get('head')?.getWorldPosition(at.clone());
      if (!skull) throw new Error('No head');
      return {
        body: seated,
        head: car.mesh.worldToLocal(skull).toArray(),
        shell: surfaces.map((g) => ({
          position: Array.from(g.getAttribute('position').array),
          index: Array.from(g.index?.array ?? []),
        })),
      };
    }, kind);
    const walls = shell.map(({ position, index }) => {
      const g = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
      return new MeshBVH(g.setIndex(index));
    });
    const open = (p: Vector3, way: Vector3) => !walls.some((w) => w.raycastFirst(new Ray(p, way), DoubleSide));
    const aside = new Vector3(0.017, 0.013, 0.019);
    const out: string[] = [];
    for (let i = 0; i < body.length; i += 3) {
      const p = new Vector3().fromArray(body, i);
      // inside there is bodywork or glass whichever way one looks; asked twice, because a ray can slip through a seam
      if (AXES.some((way) => open(p, way) && open(p.clone().add(aside), way)))
        out.push(
          p
            .toArray()
            .map((v) => v.toFixed(2))
            .join(),
        );
    }
    expect(body.length).toBeGreaterThan(3000);
    expect(out).toEqual([]);
    // in a car with four doors the driver sits at the front one: nothing but glass beside the head, nor from there on to the wheel
    if (['taxi', 'sedan', 'patrol'].includes(kind))
      for (let ahead = -0.1; ahead < 0.4; ahead += 0.05)
        expect(
          walls[0].raycastFirst(new Ray(new Vector3(head[0], head[1] + 0.05, head[2] + ahead), AXES[1]), DoubleSide),
          `${ahead.toFixed(2)} m ahead of the head`,
        ).toBeNull();
  });

test('cars that drive have a driver, and parked or stolen ones do not', async ({ play }) => {
  await play.open();
  await play.start();
  await play.skipScenes();
  const seen = await play.page.evaluate(() => {
    const { game } = window;
    const { mesh } = game.pedestrians;
    game.player.teleport(60, 12.6, -190, 0);
    const [busy, empty, police] = (['taxi', 'sedan', 'patrol'] as const).map((kind, i) =>
      game.vehicleRegistry.spawn(kind, 50 + i * 9, 12.6, -186, 1.57, true),
    );
    busy.occupied = true;
    police.occupied = true;
    /** The shape of whoever is drawn in the seat of a car, or null. */
    const driver = (car: typeof busy) => {
      const at = car.mesh.matrixWorld.clone();
      const root = car.mesh.clone(false);
      car.carry(root);
      for (let i = 0; i < mesh.instanceCount; i++)
        if (
          mesh.getVisibleAt(i) &&
          root.position.distanceTo(root.up.clone().setFromMatrixPosition(mesh.getMatrixAt(i, at))) < 0.05
        )
          return mesh.getGeometryIdAt(i);
      return null;
    };
    const look = () => {
      for (let i = 0; i < 20; i++) game.tick(1 / 30);
      game.rig.snap(game.player.position, 0);
      game.tick(1 / 30);
      return [busy, empty, police].map(driver);
    };
    const before = look();
    const later = look();
    game.player.board(busy);
    return { before, later, stolen: look() };
  });
  expect(seen.before).toEqual([expect.any(Number), null, expect.any(Number)]);
  expect(seen.later, 'the same person stays at the wheel').toEqual(seen.before);
  expect(seen.stolen[0]).toBeNull();
});
