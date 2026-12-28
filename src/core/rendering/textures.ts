/** The surfaces of the game: photographs, and the few that are computed at boot. */
import type { Texture } from 'three/webgpu';
import {
  CanvasTexture,
  ClampToEdgeWrapping,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  NoColorSpace,
  RGBAFormat,
  RepeatWrapping,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three/webgpu';

import { pixels } from '../attachment';
import { clamp, lerp, rng } from '../rng';
import { context2d } from './canvas';

function data(size: number, px: Uint8Array<ArrayBuffer>, srgb: boolean) {
  const t = new DataTexture(px, size, size, RGBAFormat, UnsignedByteType);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return once(t);
}

/** Tileable value-noise fBm lattice. */
function tileNoise(seed: number, period: number, octaves = 4) {
  const r = rng(seed),
    N = 256,
    lat = new Float32Array(N * N).map(() => r());
  const at = (x: number, y: number, p: number, o: number) =>
    lat[((((x % p) + p) % p) * 57 + o * 91 + (((y % p) + p) % p) * 113) % (N * N)];
  return (u: number, v: number) => {
    let a = 0.5,
      s = 0,
      w = 0,
      p = period;
    for (let o = 0; o < octaves; o++) {
      const x = u * p,
        y = v * p,
        i = Math.floor(x),
        j = Math.floor(y),
        fx = x - i,
        fy = y - j,
        sx = fx * fx * (3 - 2 * fx),
        sy = fy * fy * (3 - 2 * fy);
      s +=
        a *
        lerp(lerp(at(i, j, p, o), at(i + 1, j, p, o), sx), lerp(at(i, j + 1, p, o), at(i + 1, j + 1, p, o), sx), sy);
      w += a;
      a *= 0.5;
      p *= 2;
    }
    return s / w;
  };
}

/** Four independent tileable noises packed in RGBA — the workhorse for grime, puddles, clouds and waves. */
export function noiseTexture(size = 256) {
  const f = [tileNoise(1, 4, 5), tileNoise(2, 8, 4), tileNoise(3, 16, 3), tileNoise(4, 4, 6)],
    px = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      for (let k = 0; k < 4; k++)
        px[(y * size + x) * 4 + k] = clamp((f[k](x / size, y / size) - 0.5) * 1.5 + 0.5) * 255;
  return data(size, px, false);
}

export interface Surf {
  map: Texture;
  normal: Texture;
  metres: number;
  /** The same pixels as `map` and `normal`, for whoever wants to bake them into something else. */
  colour: Uint8Array;
  bumps: Uint8Array;
}
type Texel = [h: number, r: number, g: number, b: number, rough: number];
/** Bakes albedo+roughness and a tangent-space normal map from one height/colour function. */
function bake(size: number, metres: number, bump: number, fn: (u: number, v: number) => Texel): Surf {
  const h = new Float32Array(size * size),
    c = new Uint8Array(size * size * 4),
    n = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x,
        q = fn((x + 0.5) / size, (y + 0.5) / size);
      h[i] = q[0];
      c[i * 4] = clamp(q[1]) * 255;
      c[i * 4 + 1] = clamp(q[2]) * 255;
      c[i * 4 + 2] = clamp(q[3]) * 255;
      c[i * 4 + 3] = clamp(q[4]) * 255;
    }
  const px = metres / size,
    W = (a: number) => (a + size) % size;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = ((h[y * size + W(x - 1)] - h[y * size + W(x + 1)]) * bump) / (2 * px),
        dy = ((h[W(y - 1) * size + x] - h[W(y + 1) * size + x]) * bump) / (2 * px),
        l = 1 / Math.hypot(dx, dy, 1),
        i = (y * size + x) * 4;
      n[i] = (dx * l * 0.5 + 0.5) * 255;
      n[i + 1] = (dy * l * 0.5 + 0.5) * 255;
      n[i + 2] = (l * 0.5 + 0.5) * 255;
      n[i + 3] = 255;
    }
  return { map: data(size, c, true), normal: data(size, n, false), metres, colour: c, bumps: n };
}

/** Cheap per-cell hash for brick and tile variation. */
const cell = (i: number, j: number, s: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Photographed surfaces: how many metres one repeat covers, and how rough they are. */
const PHOTOS = {
  brick: [1.5, 0.82],
  stone: [2.6, 0.82],
  rubble: [2.8, 0.9],
  paver: [1.8, 0.8],
  concrete: [3, 0.86],
  walk: [1.9, 0.84],
  asphalt: [2.4, 0.86],
  grass: [2.2, 0.95],
  forest: [3, 0.95],
} as const;
export type Surfaces = Record<keyof typeof PHOTOS | 'tile' | 'roof', Surf>;

/** Photographs for most of the city. The two patterns nobody has photographed, HKU's floor tiles and the pan-tiled roofs, are drawn. */
export async function surfaces(size = 512): Promise<Surfaces> {
  const photo = async (name: keyof typeof PHOTOS): Promise<Surf> => {
    const [metres, rough] = PHOTOS[name];
    const [colour, bumps] = await Promise.all([
      pixels(`surfaces/${name}-color.webp`, size),
      pixels(`surfaces/${name}-normal.webp`, size),
    ]);
    for (let i = 3; i < colour.length; i += 4) colour[i] = rough * 255;
    return { map: data(size, colour, true), normal: data(size, bumps, false), metres, colour, bumps };
  };
  const [brick, stone, rubble, paver, concrete, walk, asphalt, grass, forest] = await Promise.all([
    photo('brick'),
    photo('stone'),
    photo('rubble'),
    photo('paver'),
    photo('concrete'),
    photo('walk'),
    photo('asphalt'),
    photo('grass'),
    photo('forest'),
  ]);
  const nB = tileNoise(12, 32, 3);
  return {
    brick,
    stone,
    rubble,
    paver,
    concrete,
    walk,
    asphalt,
    grass,
    forest,
    tile: bake(size, 1.2, 0.003, (u, v) => {
      const N = 4,
        x = u * N,
        y = v * N,
        i = Math.floor(x),
        j = Math.floor(y),
        fx = x - i - 0.5,
        fy = y - j - 0.5,
        r = Math.abs(fx) + Math.abs(fy),
        q = Math.max(Math.abs(fx), Math.abs(fy)),
        g = 0.92 + 0.16 * nB(u, v);
      const alt = (i + j) % 2,
        C: [number, number, number] =
          q > 0.485
            ? [0.25, 0.2, 0.18]
            : r < 0.16
              ? [0.86, 0.76, 0.58]
              : r < 0.3
                ? alt
                  ? [0.14, 0.12, 0.12]
                  : [0.62, 0.2, 0.13]
                : r < 0.5
                  ? alt
                    ? [0.66, 0.24, 0.15]
                    : [0.85, 0.74, 0.55]
                  : r < 0.62
                    ? [0.16, 0.13, 0.13]
                    : [0.7, 0.28, 0.17];
      return [q > 0.485 ? 0 : 1, C[0] * g, C[1] * g, C[2] * g, 0.42];
    }),
    roof: bake(size, 2, 0.05, (u, v) => {
      const N = 8,
        x = u * N,
        i = Math.floor(x),
        fx = x - i,
        y = v * 6,
        j = Math.floor(y),
        fy = y - j,
        h = Math.sin(fx * Math.PI) ** 1.5 + fy * 0.25,
        g = nB(u, v),
        t = cell(i, j, 4),
        k = 0.8 + 0.25 * (t - 0.5) + 0.2 * (g - 0.5);
      return [h, 0.5 * k, 0.25 * k, 0.17 * k, 0.8];
    }),
  };
}

/** Gives back the memory of a picture that never changes, once the graphics chip has its own copy. Phones close the game when they run out. */
export function once<T extends Texture>(t: T): T {
  t.onUpdate = () => {
    const { image }: { image: unknown } = t;
    if (image instanceof HTMLCanvasElement) image.width = image.height = 1;
    else if (image instanceof Object) Object.assign(image, { data: null });
    t.onUpdate = null;
  };
  return t;
}

export function canvas(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, w: number, h: number) => void,
  srgb = true,
  mips = true,
) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(context2d(c), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.minFilter = mips ? LinearMipmapLinearFilter : LinearFilter;
  t.generateMipmaps = mips;
  t.anisotropy = 8;
  t.flipY = false;
  return once(t);
}

/** Leaf cluster (left half) + palm frond (right half) alpha atlas. */
export function foliageAtlas() {
  return canvas(1024, 512, (g) => {
    const r = rng(77);
    g.clearRect(0, 0, 1024, 512);
    const leaf = (x: number, y: number, a: number, l: number, w: number, c: string) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = c;
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(l * 0.45, -w, l, 0);
      g.quadraticCurveTo(l * 0.45, w, 0, 0);
      g.fill();
      g.strokeStyle = 'rgba(255,255,210,.16)';
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(l * 0.92, 0);
      g.stroke();
      g.restore();
    };
    for (let i = 0; i < 430; i++) {
      const a = r() * 6.283,
        d = Math.sqrt(r()) * 205,
        x = 256 + Math.cos(a) * d,
        y = 256 + Math.sin(a) * d,
        k = 0.45 + 0.55 * (i / 430),
        h = 92 + r() * 34;
      leaf(
        x,
        y,
        a + (r() - 0.5) * 2.2,
        34 + r() * 26,
        9 + r() * 6,
        `hsl(${h} ${34 + r() * 18}% ${14 + k * 24 + r() * 8}%)`,
      );
    }
    // frond: pinnate leaflets along a midrib running left→right
    for (let s = 0; s < 74; s++) {
      const t = s / 73,
        x = 520 + t * 480,
        L = Math.sin(Math.PI * (0.12 + t * 0.84)) * 200 + 14;
      for (const k of [-1, 1])
        leaf(x, 256, k * (1.18 - t * 0.62), L, 6.5, `hsl(${84 + r() * 22} 38% ${20 + r() * 17}%)`);
    }
    g.strokeStyle = '#8a8a4c';
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(514, 256);
    g.lineTo(1000, 256);
    g.stroke();
  });
}
