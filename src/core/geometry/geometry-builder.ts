/** Geometry batching: everything static is written into per-chunk, per-material buffers. */
import type { Material } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, Vector3 } from 'three/webgpu';

import { CELL, fading, type Size, sizeOf } from '../rendering/detail';

export type V3 = [number, number, number];
export type RGB = [number, number, number];
export type V4 = [number, number, number, number];
const tmpColor = new Color();
export const hex = (h: number | string): RGB => {
  tmpColor.set(h);
  return [tmpColor.r, tmpColor.g, tmpColor.b];
};
/** Layer of everything that never moves. The phone's cached shadow map draws only this. */
export const STILL = 1;
/** Layer of everything that moves and casts a shadow. It has a small shadow map of its own, drawn every frame. */
export const MOVING = 2;
/** Layer of thin still things, such as railings. Only the sharp shadow map near the player can show them. */
export const FINE = 3;
const WHITE: RGB = [1, 1, 1],
  ZERO: V4 = [0, 0, 0, 0];

const floats = (a: number[], size: number) => new BufferAttribute(new Float32Array(a), size);

export class Geo {
  p: number[] = [];
  n: number[] = [];
  t: number[] = [];
  c: number[] = [];
  a: number[] = [];
  d: number[] = [];
  idx: number[] = [];
  /** Size class of each triangle. */
  size: Size[] = [];
  get count() {
    return this.p.length / 3;
  }
  vert(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    c: RGB,
    a: V4,
    d: V4,
  ) {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.t.push(u, v);
    this.c.push(c[0], c[1], c[2]);
    this.a.push(a[0], a[1], a[2], a[3]);
    this.d.push(d[0], d[1], d[2], d[3]);
    return this.p.length / 3 - 1;
  }
  build() {
    const g = new BufferGeometry(),
      f = floats;
    g.setAttribute('position', f(this.p, 3));
    g.setAttribute('normal', f(this.n, 3));
    g.setAttribute('uv', f(this.t, 2));
    g.setAttribute('color', f(this.c, 3));
    g.setAttribute('aux', f(this.a, 4));
    g.setAttribute('dim', f(this.d, 4));
    g.setIndex(new BufferAttribute(this.count > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1));
    return g;
  }
}

export interface Style {
  mat: string;
  c?: RGB;
  a?: V4;
  d?: V4;
  uvScale?: number;
}

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const tmpV = new Vector3(),
  tmpN = new Vector3(),
  tmpM = new Matrix4(),
  tmpT = new Matrix4();

/** A pen with a transform stack that draws into chunked batches. */
export class GeometryBuilder {
  private readonly geos = new Map<string, Geo>();
  private readonly stack: Matrix4[] = [new Matrix4()];
  constructor(private readonly chunk = 130) {}
  get m() {
    return this.stack[this.stack.length - 1];
  }
  at(x: number, y: number, z: number, ry: number, fn: () => void, scale = 1) {
    const m = new Matrix4().makeRotationY(ry).setPosition(x, y, z);
    if (scale !== 1) m.scale(tmpV.set(scale, scale, scale));
    this.stack.push(new Matrix4().multiplyMatrices(this.m, m));
    fn();
    this.stack.pop();
  }
  /** The height of the paving at a place. While it is set, a facade has plain wall where an opening would be under it. */
  ground?: (x: number, z: number) => number;
  /** Whether a point in the current space is under that paving. */
  buried(x: number, y: number, z: number) {
    const [wx, wy, wz] = this.world(x, y, z);
    return this.ground !== undefined && wy < this.ground(wx, wz);
  }
  /**
   * Writes a level facade wall in pieces, leaving out every window and louvre that the paving would cut. Says whether
   * it did: a wall that is clear of the ground is left to be written whole.
   */
  private wall(s: Style, a: V3, b: V3, d: V3, uv: V4) {
    const ground = this.ground;
    const [cw, ch, ww, wh] = s.d ?? ZERO;
    if (!ground || s.mat !== 'facade' || a[1] !== b[1] || d[1] <= a[1]) return false;
    const [u0, v0, u1, v1] = uv;
    const [pa, pb, pd] = [this.world(...a), this.world(...b), this.world(...d)];
    const out = new Vector3(pb[0] - pa[0], 0, pb[2] - pa[2]).cross(new Vector3(0, 1, 0)).setLength(0.4);
    const kind = s.a?.[2] ?? 0;
    // the shader's window, and under a home's the louvre of its air conditioner
    const sill = ch * (kind === 2 ? 0.45 : 0.55) - wh / 2 - (kind === 0 ? 0.5 : 0.1);
    const rise = (pd[1] - pa[1]) / (v1 - v0);
    const bays: { from: number; to: number; cut: number }[] = [];
    for (let col = Math.floor(u0 / cw); col * cw < u1 - 1e-3; col++) {
      const [from, to] = [Math.max(u0, col * cw), Math.min(u1, (col + 1) * cw)];
      const paving = Math.max(
        ...[-0.5, 0, 0.5].map((side) => {
          const t = (Math.min(to, Math.max(from, (col + 0.5) * cw + side * ww)) - u0) / (u1 - u0);
          return ground(pa[0] + (pb[0] - pa[0]) * t + out.x, pa[2] + (pb[2] - pa[2]) * t + out.z);
        }),
      );
      let cut = v0;
      for (let row = Math.floor(v0 / ch); row * ch < v1 - 1e-3; row++) {
        if (pa[1] + Math.max(0, row * ch + sill - v0) * rise >= paving + 0.15) break;
        cut = Math.min(v1, (row + 1) * ch);
      }
      bays.push({ from, to, cut });
    }
    if (bays.every((bay) => bay.cut === v0)) return false;
    const point = (u: number, v: number): V3 => {
      const [t, up] = [(u - u0) / (u1 - u0), (v - v0) / (v1 - v0)];
      return [a[0] + (b[0] - a[0]) * t, a[1] + (d[1] - a[1]) * up, a[2] + (b[2] - a[2]) * t];
    };
    const piece = (st: Style, from: number, to: number, low: number, high: number) => {
      if (high - low > 1e-3)
        this.quad(st, point(from, low), point(to, low), point(to, high), point(from, high), [from, low, to, high]);
    };
    this.ground = undefined;
    for (const { from, to, cut } of bays) {
      piece({ mat: 'concrete', c: s.c }, from, to, v0, cut);
      piece(s, from, to, cut, v1);
    }
    this.ground = ground;
    return true;
  }
  /** Set while a box or model is being written, so all its faces share one size class. */
  private current: Size | null = null;
  geo(mat: string, wx: number, wz: number) {
    const k = this.chunk ? `${mat}|${Math.floor(wx / this.chunk)}|${Math.floor(wz / this.chunk)}` : mat;
    let g = this.geos.get(k);
    if (!g) this.geos.set(k, (g = new Geo()));
    return g;
  }
  world(x: number, y: number, z: number): V3 {
    tmpV.set(x, y, z).applyMatrix4(this.m);
    return [tmpV.x, tmpV.y, tmpV.z];
  }

  /** Quad a→b→c→d (counter-clockwise from the front); uv spans [u0,v0]–[u1,v1]. */
  quad(s: Style, a: V3, b: V3, c: V3, d: V3, uv: V4 = [0, 0, 1, 1], normals?: V3[]) {
    if (this.wall(s, a, b, d, uv)) return;
    const P = [a, b, c, d].map((q) => this.world(...q));
    const e = P[0],
      f = P[1],
      h = P[3];
    tmpN
      .set(
        (f[1] - e[1]) * (h[2] - e[2]) - (f[2] - e[2]) * (h[1] - e[1]),
        (f[2] - e[2]) * (h[0] - e[0]) - (f[0] - e[0]) * (h[2] - e[2]),
        (f[0] - e[0]) * (h[1] - e[1]) - (f[1] - e[1]) * (h[0] - e[0]),
      )
      .normalize();
    const g = this.geo(s.mat, (P[0][0] + P[2][0]) / 2, (P[0][2] + P[2][2]) / 2),
      o = g.count;
    const U = [
      [uv[0], uv[1]],
      [uv[2], uv[1]],
      [uv[2], uv[3]],
      [uv[0], uv[3]],
    ];
    for (let i = 0; i < 4; i++) {
      const N = normals ? normals[i] : ([tmpN.x, tmpN.y, tmpN.z] as V3);
      g.vert(P[i][0], P[i][1], P[i][2], N[0], N[1], N[2], U[i][0], U[i][1], s.c ?? WHITE, s.a ?? ZERO, s.d ?? ZERO);
    }
    g.idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    const thin = Math.min(dist(P[0], P[1]), dist(P[1], P[2]));
    const size = this.current ?? sizeOf(thin, thin);
    g.size.push(size, size);
  }
  /** A thin sheet, such as netting or an awning, that can be seen from both sides. */
  sheet(s: Style, a: V3, b: V3, c: V3, d: V3) {
    this.quad(s, a, b, c, d);
    // starting from the opposite corner folds a twisted sheet along the same diagonal
    this.quad(s, c, b, a, d);
  }
  /** Box centred on x/z, sitting on y. UVs are in metres so materials tile physically. `skip`: any of 'tbnsew'. */
  box(s: Style, x: number, y: number, z: number, sx: number, sy: number, sz: number, skip = '', v0 = 0) {
    const a = x - sx / 2,
      b = x + sx / 2,
      c = z - sz / 2,
      d = z + sz / 2,
      t = y + sy,
      k = s.uvScale ?? 1;
    const has = (f: string) => !skip.includes(f);
    this.current = sizeOf(sx, sy, sz);
    if (has('s')) this.quad(s, [a, y, d], [b, y, d], [b, t, d], [a, t, d], [0, v0 * k, sx * k, (v0 + sy) * k]);
    if (has('n')) this.quad(s, [b, y, c], [a, y, c], [a, t, c], [b, t, c], [0, v0 * k, sx * k, (v0 + sy) * k]);
    if (has('e')) this.quad(s, [b, y, d], [b, y, c], [b, t, c], [b, t, d], [0, v0 * k, sz * k, (v0 + sy) * k]);
    if (has('w')) this.quad(s, [a, y, c], [a, y, d], [a, t, d], [a, t, c], [0, v0 * k, sz * k, (v0 + sy) * k]);
    if (has('t')) this.quad(s, [a, t, d], [b, t, d], [b, t, c], [a, t, c], [0, 0, sx * k, sz * k]);
    if (has('b')) this.quad(s, [a, y, c], [b, y, c], [b, y, d], [a, y, d], [0, 0, sx * k, sz * k]);
    this.current = null;
  }
  /** Any three.js geometry, transformed by the stack (plus an optional local matrix). */
  add(
    s: Style,
    geom: BufferGeometry,
    local?: Matrix4,
    uv?: (x: number, y: number, z: number, u: number, v: number) => [number, number],
  ) {
    tmpM.copy(this.m);
    if (local) tmpM.multiply(local);
    const e = tmpM.elements,
      g = this.geo(s.mat, e[12], e[14]),
      o = g.count,
      p = geom.attributes.position,
      n = geom.attributes.normal,
      t = geom.attributes.uv,
      col = geom.attributes.color;
    const nm = tmpT.copy(tmpM).invert().transpose();
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i),
        ly = p.getY(i),
        lz = p.getZ(i);
      tmpV.set(lx, ly, lz).applyMatrix4(tmpM);
      tmpN.set(n.getX(i), n.getY(i), n.getZ(i)).transformDirection(nm);
      const uu = t ? t.getX(i) : 0,
        vv = t ? t.getY(i) : 0,
        U = uv ? uv(lx, ly, lz, uu, vv) : [uu, vv];
      g.vert(
        tmpV.x,
        tmpV.y,
        tmpV.z,
        tmpN.x,
        tmpN.y,
        tmpN.z,
        U[0],
        U[1],
        col ? [col.getX(i), col.getY(i), col.getZ(i)] : (s.c ?? WHITE),
        s.a ?? ZERO,
        s.d ?? ZERO,
      );
    }
    if (geom.index) for (let i = 0; i < geom.index.count; i++) g.idx.push(o + geom.index.getX(i));
    else for (let i = 0; i < p.count; i++) g.idx.push(o + i);
    if (!geom.boundingBox) geom.computeBoundingBox();
    const span = geom.boundingBox?.getSize(tmpV) ?? tmpV.set(9, 9, 9);
    const grow = tmpM.getMaxScaleOnAxis();
    const size = sizeOf(span.x * grow, span.y * grow, span.z * grow);
    while (g.size.length < g.idx.length / 3) g.size.push(size);
  }
  /** Everything drawn so far, by material. */
  *drawn(): Generator<[string, Geo]> {
    for (const [key, g] of this.geos) yield [key.split('|')[0], g];
  }
  /** Turns everything drawn so far into meshes, split by material, size class and place. */
  finish(materials: Record<string, Material>, o: FinishOptions = {}) {
    const packingStrategy = o.packingStrategy ?? plainPackingStrategy;
    const batches = new Map<string, Batch>();
    for (const [key, g] of this.geos) {
      const mat = key.split('|')[0];
      const bucket = packingStrategy.bucket(mat);
      if (!materials[bucket]) throw new Error(`No material ${bucket}`);
      const keep = !this.chunk || WHOLE.has(mat);
      for (let t = 0; t < g.idx.length; t += 3) {
        const size: Size = keep ? 2 : (g.size[t / 3] ?? 2);
        const cell = this.chunk ? CELL[size] * (o.cell ?? 1) : 0;
        const at = (axis: number) =>
          cell
            ? Math.floor(
                (g.p[g.idx[t] * 3 + axis] + g.p[g.idx[t + 1] * 3 + axis] + g.p[g.idx[t + 2] * 3 + axis]) / 3 / cell,
              )
            : 0;
        const id = `${bucket}|${size}|${at(0)}|${at(2)}`;
        let b = batches.get(id);
        if (!b) batches.set(id, (b = { bucket, size, parts: new Map() }));
        let part = b.parts.get(key);
        if (!part) b.parts.set(key, (part = { mat, g, tris: [] }));
        part.tris.push(g.idx[t], g.idx[t + 1], g.idx[t + 2]);
      }
    }
    const group = new Group();
    for (const [id, b] of batches) {
      const reach = this.chunk ? o.reach?.[b.size] : undefined;
      const material = materials[b.bucket];
      const mesh = new Mesh(
        packingStrategy.build([...b.parts.values()], b.bucket),
        reach ? fading(material) : material,
      );
      mesh.name = id;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = o.cast ? o.cast(b.bucket) : true;
      if (mesh.castShadow) mesh.layers.enable(b.size > 0 ? STILL : FINE);
      mesh.receiveShadow = true;
      if (reach) mesh.userData['reach'] = reach;
      group.add(mesh);
    }
    this.geos.clear();
    return group;
  }
}

/** Ground and walls would leave holes if parts of them were hidden. */
const WHOLE = new Set(['road', 'walk', 'facade', 'terrain', 'sign', 'paver', 'tile']);
export interface Part {
  mat: string;
  g: Geo;
  tris: number[];
}
interface Batch {
  bucket: string;
  size: Size;
  parts: Map<string, Part>;
}
/** Decides which material a surface ends up in, and how its vertices are stored. */
export interface GeometryPackingStrategy {
  bucket(mat: string): string;
  build(parts: Part[], bucket: string): BufferGeometry;
}
export interface FinishOptions {
  cast?: (bucket: string) => boolean;
  /** How far away each size class stays visible, in metres. */
  reach?: Partial<Record<Size, number>>;
  packingStrategy?: GeometryPackingStrategy;
  /** Makes the cells larger, for fewer draws with more in each. */
  cell?: number;
}
export const plainPackingStrategy: GeometryPackingStrategy = {
  bucket: (mat) => mat,
  build: (parts) => {
    const out = new Geo();
    for (const { g, tris } of parts) {
      const seen = new Map<number, number>();
      for (const i of tris) {
        let to = seen.get(i);
        if (to === undefined) {
          to = out.count;
          seen.set(i, to);
          for (const [list, from, n] of [
            [out.p, g.p, 3],
            [out.n, g.n, 3],
            [out.t, g.t, 2],
            [out.c, g.c, 3],
            [out.a, g.a, 4],
            [out.d, g.d, 4],
          ] as const)
            for (let k = 0; k < n; k++) list.push(from[i * n + k]);
        }
        out.idx.push(to);
      }
    }
    return out.build();
  },
};
