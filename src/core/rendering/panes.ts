/**
 * Every wall, window and shopfront the phone renderer needs, painted into the layers of one texture. A single texture
 * means a single material, so a whole block of the city is one draw. Alpha marks glass: it keeps its own colour instead
 * of the wall's paint, and glows when the room behind it is lit.
 */
import {
  DataArrayTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
} from 'three/webgpu';

import { SHOP_COLS, SHOP_ROWS, SHUTTER } from '../../logic/shops';
import { attachment } from '../attachment';
import { rng } from '../rng';
import { context2d } from './canvas';
import { canvas, type Surfaces } from './textures';

/** The drawings are laid out on a 256 grid, whatever size they are painted at. */
const N = 256;
type Brush = CanvasRenderingContext2D;
/** `wall` is painted in greys that multiply the building's colour. `glass` paints both the colour and the glow mask. */
interface Sheet {
  wall: (c: string, x: number, y: number, w: number, h: number) => void;
  glass: (c: string, x: number, y: number, w: number, h: number, glow?: number) => void;
}
type Rand = ReturnType<typeof rng>;
const grey = (v: number) => `rgb(${v} ${v} ${v})`;

/** One flat's worth of wall: window, sill, air conditioner, sometimes washing on a pole. */
const home = (lit: boolean) => (s: Sheet, r: Rand) => {
  s.wall(grey(196), 0, 0, N, 10);
  const [x, y, w, h] = [54, 58, 148, 124];
  s.wall(grey(150), x - 8, y - 8, w + 16, h + 16);
  const rooms = ['#ffd9a0', '#ffe9c4', '#dfeaff', '#ffc98a', '#cfe6ff'];
  s.glass(lit ? r.pick(rooms) : r.pick(['#232c31', '#2b3438', '#1e282e', '#2f3a3c']), x, y, w, h, lit ? 1 : 0.04);
  if (lit) {
    s.glass('#fff6de', x + 48, y + 6, 40, 8, 1);
    s.glass(r.pick(['#8a6a4a', '#6f7f86', '#9a5a48']), x + r.int(8, 70), y + 66, r.int(34, 62), 58, 0.55);
  }
  if (r.chance(0.6)) {
    const c = r.pick(['#a8866a', '#7f95a0', '#b59a86', '#8d9b78', '#b9a7a0']);
    const side = r.chance(0.5) ? x : x + w - 46;
    s.glass(c, side, y, 46, h, lit ? 0.7 : 0.05);
  }
  for (const p of [0.33, 0.66]) s.glass('#8e9290', x + w * p - 2, y, 5, h, 0.02);
  s.glass('#8e9290', x, y + 36, w, 5, 0.02);
  s.wall(grey(228), x - 14, y + h + 6, w + 28, 9);
  if (r.chance(0.7)) {
    const ax = x + r.int(10, 80);
    s.wall(grey(214), ax, y + h + 17, 62, 34);
    s.wall(grey(96), ax + 6, y + h + 22, 34, 24);
    for (let i = 0; i < 5; i++) s.wall(grey(150), ax + 6, y + h + 24 + i * 5, 34, 2);
    s.wall(grey(168), ax + 22, y + h + 52, 7, N);
  }
};
const office = (lit: boolean) => (s: Sheet, r: Rand) => {
  s.wall(grey(120), 0, 0, N, N);
  s.glass(
    lit ? r.pick(['#b9c6cf', '#d8c79c', '#a9bcc8']) : r.pick(['#27343c', '#2d3c44']),
    8,
    26,
    N - 16,
    N - 40,
    lit ? 0.68 : 0.05,
  );
  if (lit) for (const x of [40, 120, 200]) s.glass('#ffffff', x, 34, 44, 7, 1);
  if (lit) s.glass('#7d868a', r.int(16, 120), 170, 90, 72, 0.4);
  s.glass('#89938f', N / 2 - 3, 26, 6, N - 40, 0.02);
  s.glass('#89938f', 8, 96, N - 16, 5, 0.02);
};
const campus = (lit: boolean) => (s: Sheet, r: Rand) => {
  s.wall(grey(205), 0, 0, N, N);
  s.glass('#e4e0d4', 10, 12, N - 20, N - 22, 0.02);
  for (const cx of [18, 132])
    for (const cy of [20, 96, 172])
      s.glass(
        lit ? r.pick(['#ffe2ae', '#fff0cc']) : r.pick(['#31414a', '#2a3942', '#3a4a52']),
        cx,
        cy,
        106,
        70,
        lit ? 0.85 : 0.05,
      );
};

const windows = async () => createImageBitmap(await attachment('shops/windows.webp'));
export async function shopTexture() {
  const atlas = await windows();
  const texture = canvas(atlas.width, atlas.height, (g) => g.drawImage(atlas, 0, 0));
  atlas.close();
  return texture;
}
/** Four rooms per layer, so the extra shops cost only a few layers on a phone. */
const pages = Math.ceil(SHUTTER / 4);
function shopPage(sheet: Sheet, g: Brush, image: ImageBitmap, page: number) {
  const half = N / 2;
  for (let i = 0; i < 4; i++) {
    const x = (i % 2) * half,
      y = Math.floor(i / 2) * half;
    if (page === pages) {
      sheet.wall('#80908c', x, y, half, half);
      for (let j = 0; j < half; j += 4) sheet.wall('#596966', x, y + j, half, 1);
      sheet.wall('#454440', x + 59, y + 114, 10, 3);
      continue;
    }
    const id = page * 4 + i;
    if (id >= SHUTTER) continue;
    const w = image.width / SHOP_COLS,
      h = image.height / SHOP_ROWS;
    // The top quarter of a bay sits behind its lightbox.
    sheet.glass('#333', x, y + 30, half, half - 30, 0.74);
    g.drawImage(image, (id % SHOP_COLS) * w, Math.floor(id / SHOP_COLS) * h, w, h, x, y + 30, half, half - 30);
  }
}

const same = (paint: (s: Sheet, r: Rand) => void, times: number) => Array.from({ length: times }, () => paint);

/** The first layer of each family and how many looks it has. Lit looks follow the dark ones. */
export const PANES = {
  white: { layer: 0, looks: 1 },
  brick: { layer: 1, looks: 1 },
  stone: { layer: 2, looks: 1 },
  rubble: { layer: 3, looks: 1 },
  paver: { layer: 4, looks: 1 },
  tile: { layer: 5, looks: 1 },
  concrete: { layer: 6, looks: 1 },
  walk: { layer: 7, looks: 1 },
  roof: { layer: 8, looks: 1 },
  asphalt: { layer: 9, looks: 1 },
  grass: { layer: 10, looks: 1 },
  forest: { layer: 11, looks: 1 },
  home: { layer: 12, looks: 5 },
  office: { layer: 22, looks: 2 },
  shop: { layer: 26, looks: pages + 1 },
  campus: { layer: 26 + pages + 1, looks: 2 },
} as const;
const WINDOWS = [
  ...same(home(false), 5),
  ...same(home(true), 5),
  ...same(office(false), 2),
  ...same(office(true), 2),
  ...Array.from({ length: pages + 1 }, () => null),
  ...same(campus(false), 2),
  ...same(campus(true), 2),
];
const SURFACES = [
  'brick',
  'stone',
  'rubble',
  'paver',
  'tile',
  'concrete',
  'walk',
  'roof',
  'asphalt',
  'grass',
  'forest',
] as const;

const fill = (g: Brush, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

export async function paneTexture(surfaces: Surfaces, size: number) {
  const image = await windows();
  const layers = 1 + SURFACES.length + WINDOWS.length;
  const page = size * size * 4;
  const data = new Uint8Array(page * layers);
  data.fill(255, 0, page);
  for (let i = 3; i < page; i += 4) data[i] = 0;
  for (const [i, name] of SURFACES.entries()) {
    const { colour, bumps } = surfaces[name];
    const to = (i + 1) * page;
    // the relief is lit once, from above and to the left, because there is no normal map to do it live
    for (let k = 0; k < page; k += 4) {
      const light = 1 + ((bumps[k] - 128) * 0.4 + (bumps[k + 1] - 128) * 0.6) / 128;
      for (let c = 0; c < 3; c++) data[to + k + c] = Math.min(255, colour[k + c] * light);
    }
  }
  const [colour, mask] = [0, 1].map(() => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = context2d(c);
    g.scale(size / N, size / N);
    return g;
  });
  const r = rng(2047);
  const sheet: Sheet = {
    wall: (c, x, y, w, h) => {
      fill(colour, c, x, y, w, h);
      fill(mask, '#000', x, y, w, h);
    },
    glass: (c, x, y, w, h, glow = 0) => {
      fill(colour, c, x, y, w, h);
      fill(mask, grey(Math.round(128 + 127 * glow)), x, y, w, h);
    },
  };
  for (const [i, paint] of WINDOWS.entries()) {
    sheet.wall(grey(246), 0, 0, N, N);
    const layer = 1 + SURFACES.length + i;
    if (paint) paint(sheet, r);
    else shopPage(sheet, colour, image, layer - PANES.shop.layer);
    const [c, m] = [colour, mask].map((g) => g.getImageData(0, 0, size, size).data);
    const to = layer * page;
    // canvas rows run downwards and texture rows run upwards
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const [p, q] = [(y * size + x) * 4, to + ((size - 1 - y) * size + x) * 4];
        data[q] = c[p];
        data[q + 1] = c[p + 1];
        data[q + 2] = c[p + 2];
        data[q + 3] = m[p];
      }
  }
  image.close();
  const t = new DataArrayTexture(data, size, size, layers);
  return Object.assign(t, {
    format: RGBAFormat,
    type: UnsignedByteType,
    colorSpace: SRGBColorSpace,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    magFilter: LinearFilter,
    minFilter: LinearMipmapLinearFilter,
    generateMipmaps: true,
    anisotropy: 4,
    needsUpdate: true,
  });
}
