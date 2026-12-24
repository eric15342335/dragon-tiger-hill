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
    lit ? r.pick(['#dfeaf2', '#f3efdc', '#cfe0ea']) : r.pick(['#27343c', '#2d3c44']),
    8,
    26,
    N - 16,
    N - 40,
    lit ? 0.9 : 0.05,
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

/** Shelves of stock, seen through the glass. */
const shelves = (palette: string[], rows: number) => (s: Sheet, r: Rand) => {
  s.glass('#2a2420', 0, 0, N, N, 0.5);
  s.glass('#fff8e6', 20, 6, N - 40, 7, 1);
  const h = 196 / rows;
  for (let j = 0; j < rows; j++) {
    const y = 20 + j * h;
    for (let x = 6; x < N - 8;) {
      const w = r.int(5, 15);
      const t = r.range(0.45, 0.9) * h;
      s.glass(r.pick(palette), x, y + h - 5 - t, w, t, r.range(0.55, 0.95));
      x += w + r.int(1, 4);
    }
    s.glass('#b08a5a', 0, y + h - 5, N, 5, 0.7);
  }
  s.glass('#8f867a', 0, 222, N, 34, 0.45);
};

/** Tiled walls, a menu board, a counter and stools. */
const teahouse = (s: Sheet, r: Rand) => {
  s.glass('#e6e9df', 0, 0, N, 150, 0.8);
  s.glass('#5f8f7a', 0, 118, N, 60, 0.6);
  for (let x = 0; x < N; x += 16) s.glass('#c7cfc4', x, 0, 1, 178, 0.6);
  for (let y = 0; y < 178; y += 16) s.glass('#c7cfc4', 0, y, N, 1, 0.6);
  for (let i = 0; i < 6; i++) {
    s.glass(i % 2 ? '#a8261c' : '#f2e3b6', 10 + i * 40, 24, 34, 66, 0.9);
    for (let q = 0; q < 5; q++) s.glass(i % 2 ? '#ffe9b0' : '#8c2219', 16 + i * 40, 30 + q * 12, r.int(12, 24), 5, 0.9);
  }
  s.glass('#fffbe8', 30, 6, 196, 7, 1);
  s.glass('#6d4630', 0, 178, N, 34, 0.5);
  s.glass('#cfd6d8', 0, 174, N, 5, 0.8);
  s.glass('#b9b2a2', 0, 212, N, 44, 0.45);
  for (const x of [34, 104, 174]) s.glass('#a02a20', x, 196, 34, 8, 0.6);
};
const pharmacy = (s: Sheet, r: Rand) => {
  shelves(['#f4f6f2', '#d8e8ea', '#e23d3d', '#f2f2f2', '#6fb0c8', '#f0d25a'], 6)(s, r);
  s.glass('#f3f5f0', 0, 176, N, 46, 0.8);
  s.glass('#d23a34', 112, 184, 32, 8, 0.9);
  s.glass('#d23a34', 124, 178, 8, 28, 0.9);
};
const clothes = (s: Sheet, r: Rand) => {
  s.glass('#efe6da', 0, 0, N, N, 0.65);
  s.glass('#fffaf0', 16, 8, N - 32, 7, 1);
  s.glass('#80807c', 10, 60, N - 20, 4, 0.5);
  for (let x = 14; x < N - 24; x += r.int(14, 20))
    s.glass(
      r.pick(['#c14a5a', '#31506e', '#e0c25a', '#5b7a58', '#efeae2', '#2b2b30', '#c98a5a']),
      x,
      64,
      13,
      r.int(70, 104),
      0.6,
    );
  s.glass('#a89a88', 0, 214, N, 42, 0.45);
};
const shutter = (c: string) => (s: Sheet) => {
  s.wall(c, 0, 0, N, N);
  for (let y = 0; y < N; y += 9) {
    s.wall('rgb(0 0 0 / 34%)', 0, y, N, 3);
    s.wall('rgb(255 255 255 / 16%)', 0, y + 4, N, 2);
  }
  s.wall(grey(60), N / 2 - 10, 232, 20, 6);
};
/** Frame every shopfront the same way, so a row of them reads as one street. */
const shop = (inside: (s: Sheet, r: Rand) => void) => (s: Sheet, r: Rand) => {
  inside(s, r);
  s.glass('#9aa09c', 0, 0, 7, N, 0.04);
  s.glass('#9aa09c', N - 7, 0, 7, N, 0.04);
  s.glass('#9aa09c', N / 2 - 2, 0, 5, N, 0.04);
  s.glass('#9aa09c', 0, 0, N, 5, 0.04);
  s.wall(grey(120), 0, N - 14, N, 14);
};

const TINS = ['#b8443a', '#d8b04a', '#3f7a68', '#e6dcc6', '#a65a34', '#5d7fa0'];
/** Each card goes into the phone texture array and the desktop room's back wall. */
function trade(index: number) {
  return (s: Sheet, r: Rand) => {
    const rect = s.glass;
    const warm = index === 5 || index === 7 || index === 8;
    rect(warm ? '#694335' : '#b8c8c6', 0, 0, 256, 256, 0.45);
    rect(warm ? '#ffe0a4' : '#fffdec', 32, 7, 192, 7, 1);
    rect('#606365', 0, 195, 256, 61, 0.15);
    if (index === 3) {
      for (let x = 6; x < 244; x += 20)
        for (let y = 26; y < 160; y += 20) {
          rect('#442f21', x, y, 19, 19, 0.55);
          rect('#dec486', x + 6, y + 9, 7, 2, 0.8);
        }
      for (let x = 10; x < 240; x += 35) {
        rect('#c68240', x, 119, 27, 40, 0.65);
        rect('#d9ddd4', x, 115, 27, 5, 0.7);
        rect('#ffdf8e', x + 3, 130, 19, 10, 0.7);
      }
    } else if (index === 4 || index === 5) {
      for (let x = 10; x < 225; x += 60) {
        rect(index === 4 ? '#b83422' : '#242824', x, 24, 55, 60, 0.68);
        for (let i = 0; i < 6; i++) rect('#f5e6cb', x + 6, 32 + i * 7, r.int(16, 40), 2, 0.86);
        rect('#302c29', x + 10, 112, 32, 25, 0.3);
      }
    } else if (index === 7) {
      for (let x = 22; x < 247; x += 41) {
        rect('#494443', x, 10, 2, 46, 0.4);
        rect('#c84921', x - 13, 41, 28, 13, 0.95);
        rect('#ffcd5b', x - 12, 54, 26, 4, 1);
        rect('#612f1a', x - 4, 72, 8, 22, 0.7);
        rect('#a83e13', x - 12, 89, 24, 48, 0.78);
        rect('#eb8e34', x - 9, 91, 6, 38, 0.9);
      }
    } else if (index === 8) {
      for (let y = 46; y < 210; y += 33) {
        rect('#403630', 0, y, 256, 6, 0.35);
        for (let x = 8; x < 230; x += 28) {
          rect('#c77126', x, y - 13, 24, 13, 0.72);
          rect('#ffbb51', x + 4, y - 17, 16, 7, 0.9);
        }
      }
    } else if (index === 9) {
      for (let x = 18; x < 220; x += 72) {
        rect('#545e63', x, 43, 63, 105, 0.4);
        rect('#abc8cc', x + 6, 54, 51, 39, 0.85);
        rect('#212a2c', x + 18, 112, 29, 4, 0.2);
      }
    } else if (index === 10) {
      for (let x = 4; x < 240; x += 42)
        for (let y = 20; y < 208; y += 44) {
          rect(r.chance(0.5) ? '#fff5cd' : '#feede4', x, y, 38, 40, 0.8);
          rect('#d04230', x + 4, y + 5, 30, 5, 0.8);
          rect('#828984', x + 4, y + 14, 13, 15, 0.4);
          for (let q = 0; q < 4; q++) rect('#666863', x + 20, y + 14 + q * 4, 14, 2, 0.5);
        }
    } else if (index === 11) {
      for (let x = 16; x < 230; x += 78) {
        rect('#f8f4db', x, 22, 58, 118, 0.88);
        rect('#88968a', x + 4, 28, 50, 106, 0.68);
        rect('#372c26', x, 110, 58, 54, 0.45);
      }
    } else if (index === 13) {
      for (let x = 6; x < 240; x += 62)
        for (let y = 28; y < 180; y += 50) {
          rect('#231e1d', x, y, 59, 46, 0.35);
          rect(r.pick(['#5277a0', '#4bb7ad', '#b35b5d']), x + 4, y + 5, 51, 36, 0.8);
        }
    } else {
      rect('#383a39', 0, 0, 256, 256, 0.26);
      rect('#fcd398', 48, 12, 160, 5, 0.8);
      for (let i = 0; i < 6; i++) {
        rect('#a03827', 12, 90 + i * 16, 96, 14, 0.5);
        rect('#ddddcf', 60, 92 + i * 16, 40, 3, 0.7);
        rect('#181b19', 142, 55 + i * 25, 95, 22, 0.36);
        rect('#595b58', 148, 58 + i * 25, 87, 3, 0.4);
      }
    }
    if (index < 8 || index === 9) {
      rect(warm ? '#8b5031' : '#e5e1cf', 0, 152, 256, 53, 0.57);
      rect('#f8ead7', 0, 152, 256, 5, 0.75);
    }
  };
}
const CARDS = [
  shelves(TINS, 7),
  shelves(['#c3564a', '#e0b85a', '#6a9a86', '#f0e6d0'], 9),
  pharmacy,
  trade(3),
  trade(4),
  trade(5),
  teahouse,
  trade(7),
  trade(8),
  trade(9),
  trade(10),
  trade(11),
  clothes,
  trade(13),
  trade(14),
  shutter('#80908c'),
];
export function shopTexture() {
  return canvas(1024, 1024, (g) => {
    const r = rng(2019);
    const rect = (c: string, x: number, y: number, w: number, h: number) => fill(g, c, x, y, w, h);
    for (const [i, paint] of CARDS.entries()) {
      g.save();
      g.translate((i % 4) * N, Math.floor(i / 4) * N);
      g.beginPath();
      g.rect(0, 0, N, N);
      g.clip();
      paint({ wall: rect, glass: rect }, r);
      g.restore();
    }
  });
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
  shop: { layer: 26, looks: CARDS.length },
  campus: { layer: 26 + CARDS.length, looks: 2 },
} as const;
const WINDOWS = [
  ...same(home(false), 5),
  ...same(home(true), 5),
  ...same(office(false), 2),
  ...same(office(true), 2),
  ...CARDS.map(shop),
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

export function paneTexture(surfaces: Surfaces, size: number): DataArrayTexture {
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
    paint(sheet, r);
    const [c, m] = [colour, mask].map((g) => g.getImageData(0, 0, size, size).data);
    const to = (1 + SURFACES.length + i) * page;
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
