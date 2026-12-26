/** Bakes the weapons from Quaternius' "50 Low Poly Guns" (CC0), scaled to metres with the barrel along +Z. */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';

import { upstream } from './lib/fetch';
import { pack } from './lib/pack';

const FROM =
  'https://raw.githubusercontent.com/Touhid-HZ/shooter-asset-library/1009454e3be1490de7e25a14191a3f3248b06a6d/assets/weapons/q-guns50-';
const GUNS: Record<string, [file: string, scale: number]> = {
  pistol: ['pistol-2', 0.118],
  smg: ['submachinegun-1', 0.135],
  shotgun: ['shotgun-1', 0.155],
  rifle: ['assaultrifle-1', 0.205],
};
/** The GLBs have no maps and mark every colour as equally polished metal, even the brown grips.
 * Keep the source palette, lifting the blacks enough for play at night. */
function finish([r, g, b]: readonly number[]) {
  if (r > g * 1.15) return [r * 2.1, g * 1.15, b * 0.7, 0.66, 0];
  const dark = Math.max(r, g, b) < 0.03;
  const bright = b > 0.08;
  const rgb = [r, g, b].map((v) => v * 1.65 + 0.009);
  return [...rgb, dark ? 0.72 : bright ? 0.35 : 0.45, dark ? 0.05 : bright ? 0.78 : 0.56];
}

/** Bake contact shade from the original mesh into its existing colours. Rays on a Fibonacci sphere,
 * weighted by incidence, keep recesses darker without shadows, textures or extra draws at runtime. */
function shade(pos: number[], extra: number[], idx: number[]) {
  const full = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3));
  const bvh = new MeshBVH(full.setIndex(idx));
  const normal = new Vector3(),
    ray = new Ray();
  const rays = Array.from({ length: 48 }, (_, i) =>
    new Vector3().setFromSphericalCoords(1, Math.acos(1 - (2 * i + 1) / 48), i * Math.PI * (3 - Math.sqrt(5))),
  );
  const reach = 0.045;
  for (let i = 0; i < pos.length / 3; i++) {
    normal.fromArray(extra, i * 10);
    ray.origin.fromArray(pos, i * 3).addScaledVector(normal, 0.0002);
    let total = 0,
      covered = 0;
    for (const dir of rays) {
      const weight = normal.dot(dir);
      if (weight <= 0) continue;
      total += weight;
      ray.direction.copy(dir);
      const hit = bvh.raycastFirst(ray, DoubleSide, 0, reach);
      if (hit) covered += weight * (1 - hit.distance / reach);
    }
    // Reuse a small palette of shades so the packed colours compress along with their neighbours.
    const gain = 1 - Math.round((16 * 0.68 * covered) / total) / 16;
    for (let k = 3; k < 6; k++) extra[i * 10 + k] *= gain;
  }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const out: Record<string, ReturnType<typeof pack>> = {};
await Array.fromAsync(Object.entries(GUNS), async ([name, [file, scale]]) => {
  const doc = await io.readBinary(new Uint8Array(await upstream(`${FROM}${file}.glb`)));
  const [pos, extra, idx]: [number[], number[], number[]] = [[], [], []];
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const [p, n, i] = [prim.getAttribute('POSITION'), prim.getAttribute('NORMAL'), prim.getIndices()];
      if (!p || !n || !i) continue;
      const surface = finish(prim.getMaterial()?.getBaseColorFactor() ?? [0.05, 0.05, 0.05]);
      const base = pos.length / 3;
      for (let k = 0; k < p.getCount(); k++) {
        const at: number[] = p.getElement(k, [0, 0, 0]);
        pos.push(-at[2] * scale, at[1] * scale, at[0] * scale);
        const normal: number[] = n.getElement(k, [0, 0, 0]);
        extra.push(-normal[2], normal[1], normal[0], ...surface, 0, 0);
      }
      for (let k = 0; k < i.getCount(); k++) idx.push(base + i.getScalar(k));
    }
  shade(pos, extra, idx);
  out[name] = pack(
    { pos: Float32Array.from(pos), extra: Float32Array.from(extra), idx: Uint32Array.from(idx) },
    900,
    name,
    0.02,
  );
});
await Bun.write('src/assets/guns.json', JSON.stringify(out));
