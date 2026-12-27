import {
  Color,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshBasicNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
/** The smoke screen: one instanced pool, a dense cylinder that grows and thins on time, and clouds that keep their look. */
import { describe, expect, it } from 'vitest';

import { U } from '../../src/core/rendering/shared-uniforms';
import { obscured, SMOKE } from '../../src/logic/smoke';
import { Blast } from '../../src/systems/presentation/blast';
import { SmokeScreen } from '../../src/systems/presentation/smoke-screen';

/** Every screen here is only updated by hand, so time is exact. */
const FACE = new Quaternion();
const STEP = 1 / 30;

interface Seen {
  count: number;
  visible: boolean;
  cloud: number;
  /** Centre, width and colour of every drawn puff. */
  puffs: { x: number; y: number; z: number; wide: number; r: number; g: number; b: number; alpha: number }[];
}

/** What the draw would put on screen: matrices, instance colours and per-instance fade, in draw order. */
const look = (screen: SmokeScreen): Seen => {
  const { mesh } = screen;
  const fade = mesh.geometry.getAttribute('fade');
  if (!(fade instanceof InstancedBufferAttribute)) throw new Error('smoke fades are not a per-instance attribute');
  const m = new Matrix4();
  const tint = new Color();
  const puffs: Seen['puffs'] = [];
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m);
    mesh.getColorAt(i, tint);
    const e = m.elements;
    puffs.push({
      x: e[12],
      y: e[13],
      z: e[14],
      wide: Math.hypot(e[0], e[1], e[2]),
      r: tint.r,
      g: tint.g,
      b: tint.b,
      alpha: fade.getX(i),
    });
  }
  return { count: mesh.count, visible: mesh.visible, cloud: screen.clouds.length, puffs };
};

/** How far the drawn billboards reach from the canister: the widest edge and the highest top. */
const reach = (seen: Seen, cloud: { x: number; z: number; y: number }) => {
  let sideways = 0;
  let top = 0;
  let bottom = Infinity;
  for (const p of seen.puffs) {
    sideways = Math.max(sideways, Math.hypot(p.x - cloud.x, p.z - cloud.z) + p.wide / 2);
    top = Math.max(top, p.y + p.wide / 2);
    bottom = Math.min(bottom, p.y - p.wide / 2);
  }
  return { sideways, top, bottom };
};

const opacity = (seen: Seen) => seen.puffs.reduce((sum, p) => sum + p.alpha, 0);
const meanX = (seen: Seen) => seen.puffs.reduce((sum, p) => sum + p.x, 0) / seen.puffs.length;

describe('SmokeScreen', () => {
  it('starts hidden inside one instanced pool of billboards', () => {
    const screen = new SmokeScreen();
    expect(screen.clouds).toEqual([]);
    expect(screen.group.children).toEqual([screen.mesh]);
    expect(screen.mesh).toBeInstanceOf(InstancedMesh);
    expect(screen.mesh.count).toBe(0);
    expect(screen.mesh.visible).toBe(false);
    expect(screen.mesh.frustumCulled).toBe(false);
    // above contact shadows, explosion smoke and fire, and flames
    expect(screen.mesh.renderOrder).toBeGreaterThan(3);
    expect(screen.mesh.instanceMatrix.count).toBe(SMOKE.limit * 56);
    expect(screen.mesh.geometry.getAttribute('fade').count).toBe(SMOKE.limit * 56);
    const material = screen.mesh.material;
    expect(material).toBeInstanceOf(MeshBasicNodeMaterial);
    if (!(material instanceof MeshBasicNodeMaterial)) throw new Error('smoke is not drawn with a basic node material');
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    // the soft puff shader is there, taking its fade from the instanced attribute of the same name
    expect(material.opacityNode).toBeTruthy();
    expect(material.colorNode).toBeTruthy();
  });

  it('places a canister on the ground with its full life and keeps the live array', () => {
    const screen = new SmokeScreen();
    const live = screen.clouds;
    const previous = U.night.value;
    U.night.value = 0;
    try {
      screen.add(new Vector3(12, 3.5, -8));
      expect(screen.clouds).toBe(live);
      expect(screen.clouds).toHaveLength(1);
      expect(screen.clouds[0]).toEqual({
        x: 12,
        y: 3.5,
        z: -8,
        radius: SMOKE.radius,
        height: SMOKE.height,
        left: SMOKE.seconds,
        recovery: 0,
      });
      screen.update(STEP, FACE);
      expect(screen.clouds).toBe(live);
      expect(screen.clouds[0].left).toBeCloseTo(SMOKE.seconds - STEP, 9);
    } finally {
      U.night.value = previous;
    }
  });

  it('draws a dense white-grey column that fills the cylinder and stays above the ground', () => {
    const screen = new SmokeScreen();
    const previous = U.night.value;
    U.night.value = 0;
    try {
      const at = new Vector3(12, 3.5, -8);
      screen.add(at);
      for (let t = 0; t < 10; t += STEP) screen.update(STEP, FACE);
      const seen = look(screen);
      expect(seen.visible).toBe(true);
      expect(seen.count).toBeGreaterThan(48);
      expect(seen.count).toBeLessThanOrEqual(56);
      expect(opacity(seen)).toBeGreaterThan(14);
      // every centre sits inside the footprint and between the ground and the top
      for (const p of seen.puffs) {
        expect(Math.hypot(p.x - at.x, p.z - at.z)).toBeLessThanOrEqual(SMOKE.radius * 1.09);
        expect(p.y).toBeGreaterThanOrEqual(at.y);
        expect(p.y).toBeLessThanOrEqual(at.y + SMOKE.height);
        expect(p.alpha).toBeGreaterThan(0);
        expect(p.alpha).toBeLessThan(0.5);
        // unlit white-grey by day: bright, close to neutral, a touch cool
        expect(Math.min(p.r, p.g, p.b)).toBeGreaterThan(0.5);
        expect(Math.max(p.r, p.g, p.b) - Math.min(p.r, p.g, p.b)).toBeLessThan(0.2);
        expect(p.b).toBeGreaterThanOrEqual(p.r);
      }
      // the billboards cover the whole volume, not a thin pillar or a few specks
      const span = reach(seen, at);
      expect(span.sideways).toBeGreaterThan(SMOKE.radius);
      expect(span.top - at.y).toBeGreaterThan(SMOKE.height * 0.9);
      expect(span.bottom).toBeLessThan(at.y + 1.2);
      const radial = seen.puffs.map((p) => Math.hypot(p.x - at.x, p.z - at.z));
      expect(radial.filter((r) => r > SMOKE.radius * 0.5).length).toBeGreaterThan(10);
      expect(radial.filter((r) => r < SMOKE.radius * 0.4).length).toBeGreaterThan(5);
      const heights = seen.puffs.map((p) => p.y - at.y);
      expect(heights.filter((y) => y > SMOKE.height * 0.6).length).toBeGreaterThan(5);
      expect(heights.filter((y) => y < SMOKE.height * 0.35).length).toBeGreaterThan(5);
    } finally {
      U.night.value = previous;
    }
  });

  it('keeps smoke gone for five seconds, then fades it in over two seconds while its clock runs', () => {
    const screen = new SmokeScreen();
    const at = new Vector3(0, 1, 0);
    const across = () => obscured(new Vector3(-12, 1, 0), new Vector3(12, 1, 0), screen.clouds);
    screen.add(new Vector3(-4, 0, 0));
    screen.add(new Vector3(4, 0, 0));
    screen.update(8, FACE);
    expect(across()).toBe(true);
    expect(screen.disperse(at, FACE)).toBe(true);
    expect(look(screen)).toMatchObject({ visible: false, count: 0 });
    for (let i = 0; i < 149; i++) screen.update(STEP, FACE);
    expect(across()).toBe(false);
    expect(screen.mesh.visible).toBe(false);
    expect(screen.clouds.map((c) => c.left)).toEqual([SMOKE.seconds - 8, SMOKE.seconds - 8]);
    screen.update(STEP, FACE);
    expect(screen.mesh.visible).toBe(false);
    expect(screen.clouds.map((c) => c.left)).toEqual([SMOKE.seconds - 8, SMOKE.seconds - 8]);
    const advance = (seconds: number) => {
      screen.update(seconds, FACE);
      return opacity(look(screen));
    };
    const first = advance(0.5);
    expect(across()).toBe(false);
    const middle = advance(0.5);
    const later = advance(0.5);
    expect(across()).toBe(true);
    const full = advance(0.5);
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(middle);
    expect(middle).toBeLessThan(later);
    expect(later).toBeLessThan(full);
    const uninterrupted = new SmokeScreen();
    uninterrupted.add(new Vector3(-4, 0, 0));
    uninterrupted.add(new Vector3(4, 0, 0));
    uninterrupted.update(10, FACE);
    expect(look(screen)).toEqual(look(uninterrupted));
    screen.update(30, FACE);
    expect(screen.clouds).toEqual([]);
  });

  it('lets another grenade scatter thin smoke as it returns', () => {
    const screen = new SmokeScreen();
    const at = new Vector3(0, 1, 0);
    screen.add(at);
    screen.update(3, FACE);
    screen.disperse(at, FACE);
    screen.update(5.5, FACE);
    expect(screen.mesh.visible).toBe(true);
    expect(obscured(new Vector3(-12, 1, 0), new Vector3(12, 1, 0), screen.clouds)).toBe(false);
    expect(screen.disperse(at, FACE)).toBe(true);
    screen.update(5, FACE);
    expect(screen.mesh.visible).toBe(false);
    expect(screen.clouds[0].left).toBe(SMOKE.seconds - 3.5);
  });

  it('leaves a gap through the blast plume only when the grenade dispersed smoke', () => {
    const screen = new SmokeScreen();
    screen.add(new Vector3());
    screen.update(2, FACE);
    for (const x of [10, 0]) {
      const at = new Vector3(x, 1, 0);
      const blast = new Blast();
      blast.burst(at, 0, screen.disperse(at, FACE));
      blast.update(2, FACE);
      expect(blast['smoke'].mesh.visible).toBe(x === 10);
    }
  });

  it('keeps smoke above or outside a blast and forgets dispersed clouds when cleared', () => {
    const screen = new SmokeScreen();
    screen.add(new Vector3(0, 0, 0));
    screen.add(new Vector3(0, 6, 0));
    screen.add(new Vector3(5.01, 0, 0));
    screen.update(2, FACE);
    screen.disperse(new Vector3(0, 1, 0), FACE);
    expect(screen.mesh.count).toBe(112);
    screen.update(2, FACE);
    expect(screen.clouds.map((c) => c.left)).toEqual([2, 4, 4].map((spent) => SMOKE.seconds - spent));
    screen.clear();
    screen.update(5, FACE);
    expect(look(screen)).toMatchObject({ visible: false, count: 0, cloud: 0 });
  });

  it('reads as smoke at night too, a little darker and cooler than by day', () => {
    const screen = new SmokeScreen();
    const previous = U.night.value;
    try {
      U.night.value = 0;
      screen.add(new Vector3(0, 0, 0));
      for (let t = 0; t < 3; t += STEP) screen.update(STEP, FACE);
      const day = look(screen).puffs;
      U.night.value = 1;
      screen.update(0, FACE);
      const night = look(screen).puffs;
      expect(night.length).toBe(day.length);
      for (const [i, n] of night.entries()) {
        expect(n.r).toBeLessThan(day[i].r);
        expect(n.g).toBeLessThan(day[i].g);
        expect(n.b).toBeLessThan(day[i].b);
        // still light enough to read as pale smoke against the dark
        expect(n.g).toBeGreaterThan(0.05);
        expect(n.b).toBeGreaterThan(n.r);
      }
    } finally {
      U.night.value = previous;
    }
  });

  it('grows for about a second and a half, stays full, then thins over the last second and a half', () => {
    const screen = new SmokeScreen();
    const previous = U.night.value;
    U.night.value = 0;
    try {
      const at = new Vector3(0, 0, 0);
      screen.add(at);
      const advance = (dt: number) => {
        screen.update(dt, FACE);
        return look(screen);
      };
      const early = advance(0.08);
      const later = advance(0.52);
      const nearly = advance(0.5);
      const full = advance(0.6);
      const steady = advance(0.5);
      const earlySpan = reach(early, at);
      const fullSpan = reach(full, at);
      expect(earlySpan.sideways).toBeLessThan(reach(later, at).sideways);
      expect(reach(later, at).sideways).toBeLessThan(reach(nearly, at).sideways);
      expect(reach(nearly, at).sideways).toBeLessThanOrEqual(fullSpan.sideways + 0.15);
      // no change in footprint once grown, only the gentle billow
      expect(Math.abs(fullSpan.sideways - reach(steady, at).sideways)).toBeLessThan(0.25);
      expect(fullSpan.top - at.y).toBeGreaterThan(SMOKE.height * 0.9);
      expect(opacity(early)).toBeLessThan(opacity(full));
      // mid-life density
      const middle = advance(10 - 2.2);
      expect(opacity(middle)).toBeGreaterThan(opacity(early));
      const before = advance(SMOKE.seconds - 1.4 - 10);
      const thinning = advance(0.8);
      const nearlyGone = advance(0.45);
      expect(screen.clouds).toHaveLength(1);
      expect(opacity(thinning)).toBeLessThan(opacity(before));
      expect(opacity(nearlyGone)).toBeLessThan(opacity(thinning));
      expect(nearlyGone.count).toBeGreaterThan(0);
      // once the clock runs out the cloud and every puff are gone
      const gone = advance(0.17);
      expect(gone).toMatchObject({ count: 0, visible: false, cloud: 0 });
      expect(screen.clouds).toEqual([]);
      screen.update(1, FACE);
      expect(look(screen)).toMatchObject({ count: 0, visible: false, cloud: 0 });
    } finally {
      U.night.value = previous;
    }
  });

  it('gives every canister in a full pocket its own time', () => {
    const screen = new SmokeScreen();
    for (let i = 0; i < 9; i++) {
      screen.add(new Vector3(i * 12, 1, 0));
      screen.update(1, FACE);
    }
    screen.update(SMOKE.seconds - 10, FACE);
    expect(screen.clouds).toHaveLength(9);
    expect(screen.clouds[0]).toMatchObject({ x: 0, left: 1 });
    expect(look(screen).puffs.some((p) => p.x < SMOKE.radius)).toBe(true);
    screen.update(1, FACE);
    expect(screen.clouds).toHaveLength(8);
    expect(screen.clouds[0]).toMatchObject({ x: 12, left: 1 });
  });

  it('caps the number of clouds at the limit, dropping the oldest and its visuals', () => {
    const screen = new SmokeScreen();
    for (let i = 0; i < SMOKE.limit + 2; i++) screen.add(new Vector3(i * 12, 1, 0));
    for (let t = 0; t < 1; t += STEP) screen.update(STEP, FACE);
    expect(screen.clouds.map((c) => c.x)).toEqual(Array.from({ length: SMOKE.limit }, (_, i) => (i + 2) * 12));
    const seen = look(screen);
    expect(seen.count).toBeGreaterThan(48 * SMOKE.limit);
    expect(seen.count).toBeLessThanOrEqual(56 * SMOKE.limit);
    for (const p of seen.puffs) {
      // nothing is drawn where the two dropped clouds used to be
      expect(p.x).toBeGreaterThan(24 - SMOKE.radius * 1.5);
      expect(p.x).toBeLessThan((SMOKE.limit + 1) * 12 + SMOKE.radius * 1.5);
    }
  });

  it('keeps a surviving cloud looking the same when an older cloud expires', () => {
    // Two screens: on the left an old cloud clears away from under a younger one; on the right the younger
    // cloud lives alone. Once the old cloud is gone the two pictures must agree puff for puff.
    const both = new SmokeScreen();
    const alone = new SmokeScreen();
    both.add(new Vector3(0, 0, 0));
    both.update(1, FACE);
    const at = new Vector3(30, 2, -16);
    both.add(at);
    alone.add(at);
    both.update(0.5, FACE);
    alone.update(0.5, FACE);
    both.update(SMOKE.seconds - 1.6, FACE);
    alone.update(SMOKE.seconds - 1.6, FACE);
    expect(both.clouds).toHaveLength(2);
    both.update(0.2, FACE);
    alone.update(0.2, FACE);
    expect(both.clouds).toHaveLength(1);
    expect(both.clouds[0].x).toBe(at.x);
    const [a, b] = [look(both), look(alone)];
    expect(a.count).toBe(b.count);
    expect(a.count).toBeGreaterThan(40);
    for (const [i, p] of a.puffs.entries()) {
      const q = b.puffs[i];
      expect(p.x).toBeCloseTo(q.x, 9);
      expect(p.y).toBeCloseTo(q.y, 9);
      expect(p.z).toBeCloseTo(q.z, 9);
      expect(p.wide).toBeCloseTo(q.wide, 9);
      expect(p.r).toBeCloseTo(q.r, 9);
      expect(p.g).toBeCloseTo(q.g, 9);
      expect(p.b).toBeCloseTo(q.b, 9);
      expect(p.alpha).toBeCloseTo(q.alpha, 9);
    }
    // and the last cloud clears on time too
    both.update(0.95, FACE);
    alone.update(0.95, FACE);
    expect(look(both)).toMatchObject({ count: 0, visible: false, cloud: 0 });
    expect(look(alone)).toMatchObject({ count: 0, visible: false, cloud: 0 });
  });

  it('moves a cloud when its rules position changes, and clear() wipes everything at once', () => {
    const screen = new SmokeScreen();
    screen.add(new Vector3(0, 0, 0));
    for (let t = 0; t < 2; t += STEP) screen.update(STEP, FACE);
    const before = look(screen);
    // shifting the live cloud shifts what is drawn on the next update
    screen.clouds[0].x += 25;
    screen.update(STEP, FACE);
    expect(meanX(look(screen))).toBeGreaterThan(meanX(before) + 20);

    // the living array stays the same object, now empty, and the draw is hidden
    const live = screen.clouds;
    screen.clear();
    expect(screen.clouds).toBe(live);
    expect(live).toEqual([]);
    expect(look(screen)).toMatchObject({ count: 0, visible: false, cloud: 0 });
    screen.update(1, FACE);
    expect(look(screen)).toMatchObject({ count: 0, visible: false, cloud: 0 });
    // and the same pool can be used again
    screen.add(new Vector3(-10, 0, 4));
    screen.update(2, FACE);
    expect(look(screen).count).toBeGreaterThan(40);
  });
});
