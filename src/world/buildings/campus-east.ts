/**
 * Swire rises beside T.T. Tsui. The Chong Yuet Ming labs face each
 * other across a tiled court further uphill. See places.json for views,
 * the HKU floor names and Lands Department survey IDs below. Match the
 * measured heights, but set LG1 and GA to the game's lower terrace. The
 * two deeper service basements and taxi lift are outside the walkable map.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { solid } from '../colliders';
import { IRON, PLASTER, STONE, paint } from './arch';
import { approach, plaque } from './campus-hillside';
import { fac } from './facade';

export const eastSites = [
  { surveyId: '3243416102T20050430', name: '太古樓', x: 115.7, z: -14.2, h: 55.5 },
  { surveyId: '3245916024T20050430', name: '莊月明物理樓', x: 122.8, z: 21.25, h: 44.5 },
  { surveyId: '3245816004T20050430', name: '莊月明化學樓', x: 136.55, z: 37.15, h: 42 },
] as const;

const lower = 55.07,
  rise = 3.8,
  upper = lower + rise;
const tile: Style = { mat: 'concrete', c: hex('#e6d8c7') };
const clay: Style = { mat: 'brick', c: hex('#afd0cd') };
const red = paint('#ab2140'),
  blue = paint('#a3c6d3'),
  metal = paint('#d0cfcc', 0.44, 0.53);
const doors = fac(hex('#223334'), 0.23, 0.9, 3, 1.21, 2.7, 1.14, 2.47);

function mass(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function portal(k: GeometryBuilder, label: string, trim: Style) {
  mass(k, doors, 0, 0, 0.1, 2.42, 2.72, 0.18);
  for (const side of [-1, 1]) {
    k.box(trim, side * 1.25, 0, 0.15, 0.14, 2.78, 0.29, 'n');
    k.box(metal, side * 0.13, 0.91, 0.24, 0.06, 0.7, 0.07, 'n');
  }
  k.box(trim, 0, 2.63, 0.16, 3.6, 0.72, 0.31, 'n');
  plaque(k, label, 2.68, 0.33, 3.1);
  const [x, , z] = k.world(0, 0, 0.62);
  addLight(x, z, 5, '#ffeacc', 0.42);
}

function swire(k: GeometryBuilder) {
  const { x, z, h } = eastSites[0];
  k.at(x, lower, z, -Math.PI / 2, () => {
    // Three lower levels of amenities below ten floors of rooms.
    mass(k, PLASTER, 0, -1, 0, 25.2, 12.3, 12.1);
    mass(k, clay, 0, 11.3, 0, 25.2, h - 12.6, 12.1);
    mass(k, PLASTER, 0, h - 1.3, 0, 25.4, 0.36, 12.3);
    mass(k, PLASTER, -7, h - 1, 0, 5.8, 1, 5);
    const rooms = fac(hex('#77463f'), 0.21, 0.58, 3, 2.4, 4.29, 1.97, 2.3);
    for (let side = 0; side < 4; side++) {
      const face = side % 2 === 0;
      k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        const d = face ? 6.05 : 12.6;
        k.box(rooms, 0, 11.33, d + 0.03, face ? 24 : 9.6, 42.86, 0.08, 'tbnew');
        if (!face || side === 2) {
          k.box(rooms, 0, 0.36, d + 0.06, face ? 23.6 : 9.6, 10.44, 0.13, 'tbnew');
          if (!face) {
            for (const a of [-4.2, 4.2]) k.box(PLASTER, a, 0, d + 0.16, 1.4, h - 0.42, 0.39, 'n');
            return;
          }
        }
        for (const a of [-10.4, -4.6, 11.6]) mass(k, PLASTER, a, 0, d + 0.22, 1.8, h - 0.2, 0.56);
        for (let i = 0; i < 10; i++) {
          const y = 11.3 + 4.29 * i;
          k.box(PLASTER, 3.5, y, d + 0.25, 14.8, 0.48, 0.57, 'n');
          for (const a of [0.2, 5, 9.8]) {
            k.box(metal, a, y + 0.58, d + 0.31, 0.98, 0.58, 0.52, 'n');
            k.box(IRON, a, y + 0.68, d + 0.58, 0.73, 0.38, 0.05, 'tbnew');
          }
        }
      });
    }
    const strip = fac(hex('#42615d'), 0.48, 0.45, 3, 1.2, 3.6, 1.14, 3.2);
    for (const a of [-7.5, 0, 7.5]) k.box(strip, a, 0, 6.09, a === 0 ? 6 : 4.8, 10.8, 0.11, 'tbnew');
    k.at(0, 0, 6.15, 0, () => portal(k, '方樹泉文娛中心', PLASTER));
    // The projecting lift core hides the returns above the accessible flight.
    mass(k, PLASTER, 3.25, 4.6, 8.63, 2.77, h - 5.1, 1.8);
    k.at(3.25, 5.36, 9.6, 0, () => plaque(k, '太古樓', 0, 0, 2.54));
    k.box(strip, 2.22, 12.28, 9.55, 0.27, 41.3, 0.1, 'tbnew');
    for (const a of [-1.87, 1.55]) {
      k.box(PLASTER, a, 0, 6.35, 0.68, 0.46, 0.59);
      spray(k, a, 0.32, 6.35, 0.54);
    }
    k.at(3.25, 3.6, 6.15, 0, () => portal(k, '太古堂', PLASTER));
    mass(k, PLASTER, 3.25, -1, 7.52, 2.8, 4.6, 2.94);
    k.at(4.65, 3.6, 7.52, Math.PI / 2, () => approach(k, 0, 2.22, 7.5, false, { landing: 0, paving: lower }));
    mass(k, PLASTER, 3.25, 3.6, 8.96, 2.8, 1.03, 0.16);
    mass(k, PLASTER, 1.92, 3.6, 7.52, 0.15, 1.03, 2.94);
    for (const y of [7.23, 10.84]) {
      mass(k, PLASTER, 7.1, y, 7.81, 10.5, 0.48, 3.54);
      for (const offset of [0.4, 0.91, 1.35]) k.box(red, 7.1, y + offset, 9.56, 10.5, 0.055, 0.08);
      for (const a of [2, 5.4, 8.8, 12.2]) k.box(red, a, y + 0.46, 9.56, 0.05, 0.91, 0.06);
    }
    for (const floor of [0, 1, 2]) {
      const a = floor === 1 ? 11.85 : 4.65,
        b = 16.5 - a;
      const start = 3.6 + floor * 3.6,
        end = start + 3.6;
      k.sheet(PLASTER, [a, start - 0.24, 9.61], [b, end - 0.24, 9.61], [b, end + 0.64, 9.61], [a, start + 0.64, 9.61]);
      for (const y of [0.75, 1.01, 1.25])
        k.sheet(red, [a, start + y, 9.62], [b, end + y, 9.62], [b, end + y + 0.06, 9.62], [a, start + y + 0.06, 9.62]);
      for (let i = 0; i < 5; i++) k.box(red, a + ((b - a) * i) / 4, start + 0.62 + 0.9 * i, 9.62, 0.05, 0.66, 0.05);
    }
    mass(k, PLASTER, 11.92, -1, 9.11, 0.51, 12.3, 0.51);
    k.sheet(PLASTER, [4.65, 3, 8.69], [12.15, -0.6, 8.69], [12.15, 0.45, 8.69], [4.65, 4.05, 8.69]);
    for (const y of [4.12, 4.45, 4.59])
      k.sheet(red, [4.65, y, 8.72], [12.15, y - 3.6, 8.72], [12.15, y - 3.54, 8.72], [4.65, y + 0.06, 8.72]);
  });
}

function lab(k: GeometryBuilder, chemistry: boolean) {
  const { x, z, h, name } = eastSites[chemistry ? 2 : 1];
  const w = chemistry ? 11.4 : 23.6,
    d = chemistry ? 24.9 : 12.2;
  const trim = chemistry ? red : blue;
  k.at(x, lower, z, chemistry ? -Math.PI / 2 : 0, () => {
    mass(k, tile, 0, -3, 0, w, h + 1.4, d);
    mass(k, PLASTER, 0, h - 1.6, 0, w + 0.16, 0.37, d + 0.16);
    mass(k, metal, 0, h - 1.23, -0.81, 5.7, 1.23, 4.88);
    // the topmost sunshade all round
    if (chemistry) solid(k, 0, h - 1.74, 0, w + 1.24, 0.15, d + 1.24);
    const pitch = (h - 1.6 - 2 * rise) / 8;
    for (let side = 0; side < 4; side++) {
      const span = side % 2 === 0 ? w : d,
        depth = side % 2 === 0 ? d : w;
      const width = span / 2 - 1.24,
        cell = width / Math.round(width / 1.31);
      const glass = fac(hex('#263635'), 0.31 + side, 0.27, 3, cell, pitch, cell - 0.04, pitch * 0.75);
      k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        for (const sign of [-1, 1]) {
          const a = (sign * span) / 4;
          k.box(glass, a, 2 * rise, depth / 2 + 0.036, width, pitch * 8, 0.08, 'tbnew');
          for (let i = 0; i < 8; i++) {
            const y = 2 * rise + i * pitch;
            k.box(tile, a, y, depth / 2 + 0.09, width + 0.02, pitch * 0.26, 0.2, 'bn');
            k.box(trim, a, y + 0.67 * pitch, depth / 2 + 0.16, width, 0.12, 0.21, 'n');
            if (chemistry) k.box(IRON, a, y + pitch - 0.14, depth / 2 + 0.29, width + 0.05, 0.15, 0.66, 'n');
          }
          k.box(trim, a, 2 * rise + 0.48, depth / 2 + 0.12, 0.13, pitch * 8 - 0.57, 0.19, 'n');
          k.box(doors, a, 0.16, depth / 2 + 0.056, width, 7.11, 0.12, 'tbnew');
          k.box(tile, a, 3.47, depth / 2 + 0.09, width, 0.74, 0.22, 'n');
        }
      });
    }
    const door = chemistry ? -1 : -4.5;
    for (const y of [0, rise]) k.at(door, y, d / 2 + 0.13, 0, () => portal(k, name, trim));
    if (chemistry) {
      mass(k, red, door, rise + 3.47, d / 2 + 0.88, 4.64, 0.22, 1.78);
      const face = d / 2 + 1.77;
      for (const y of [3.68, 4.86]) k.box(red, door, rise + y, face, 4.64, 0.14, 0.16);
      for (const side of [-1, 1]) k.box(red, door + side * 2.21, rise + 3.7, face, 0.22, 1.19, 0.14);
      for (let i = -5; i <= 5; i++) k.box(red, door + i * 0.39, rise + 3.75, face, 0.065, 1.16, 0.08);
      for (let i = 0; i < 8; i++) k.box(red, 0, 2 * rise + (i + 0.71) * pitch, d / 2 + 0.28, w - 1, 0.08, 0.12);
    }
  });
}

// Crossed sprays from the existing leaf atlas, with a small upward cant.
function spray(k: GeometryBuilder, x: number, y: number, z: number, r: number) {
  const leaf: Style = { mat: 'leaf', c: [0.81, 0.93, 0.52], a: [0.04, 0, 0, 0] };
  for (let i = 0; i < 3; i++)
    k.at(x, y, z, i * 1.07 + y, () => {
      k.quad(
        leaf,
        [-r, 0, -r * 0.25],
        [r, 0, -r * 0.25],
        [r, 1.34 * r, r * 0.25],
        [-r, 1.34 * r, r * 0.25],
        [0, 0, 0.49, 1],
      );
    });
}
function court(k: GeometryBuilder) {
  // The covered LG1 corridor continues east between the two buildings.
  // An open red-tiled court above it reaches the two G/F entrances.
  // Link the stair toes to each other and to the museum passage.
  mass(k, STONE, 107.1, lower - 0.4, 2, 3.8, 0.4, 50.7);
  k.box(STONE, 109.34, lower - 0.3, -13.15, 0.68, 0.3, 20.4, 'bw');
  k.box(STONE, 105.09, lower - 0.3, -17.18, 0.22, 0.3, 12.34, 'be');
  mass(k, STONE, 103.5, lower - 0.4, 32.35, 11, 0.4, 10);
  mass(k, STONE, 116.55, lower - 0.44, 34.5, 15.1, 0.44, 14.3);
  mass(k, STONE, 129.55, lower - 0.4, 29.4, 10.9, 0.4, 4.1);
  mass(k, clay, 116.55, upper - 0.43, 34.5, 15.1, 0.43, 14.3);
  k.box(PLASTER, 116.55, upper - 0.5, 34.5, 15.08, 0.08, 14.28, 't');
  const lamp: Style = { mat: 'neon', c: hex('#ffefc6'), a: [0, 0, 2.5, 0] };
  for (const x of [110.5, 115, 119.5, 122.5]) {
    k.box(PLASTER, x, upper - 0.6, 34.5, 0.17, 0.11, 14.26, 't');
    for (const z of [30.3, 36.1]) k.box(lamp, x, upper - 0.64, z, 0.13, 0.05, 1.36);
  }
  for (const x of [109.46, 116.55, 123.4])
    for (const z of [28.37, 40.9]) mass(k, PLASTER, x, lower, z, 0.43, rise - 0.43, 0.43);
  mass(k, PLASTER, 116.55, upper, 41.54, 15.1, 1, 0.22);
  for (const z of [29.87, 39.13]) mass(k, PLASTER, 109.11, upper, z, 0.22, 1, 5.04);
  for (const [x, z, w, d] of [
    [110.07, 27.46, 2.14, 0.22],
    [123.99, 29.4, 0.22, 4.1],
  ])
    mass(k, PLASTER, x, upper, z, w, 1, d);
  k.at(109, upper, 34.5, -Math.PI / 2, () => approach(k, 0, 4, 9.2, false, { landing: 0, paving: lower }));
  for (const x of [110, 114.9, 120]) mass(k, PLASTER, x, upper, 31.4, 0.31, 3.37, 0.31);
  mass(k, PLASTER, 114.88, upper + 3.37, 29.5, 11.76, 0.27, 4.3);
  k.box(clay, 114.88, upper + 3.42, 31.67, 11.76, 0.15, 0.13, 'n');
  // A tree rises through the gap beside the covered walk.
  mass(k, tile, 113.85, upper, 32.73, 2.4, 0.55, 1.78);
  mass(k, paint('#624e3c'), 113.85, upper + 0.55, 32.73, 0.24, 9, 0.25);
  for (let i = 0; i < 17; i++) {
    const y = upper + 4.6 + i * 0.33,
      angle = i * 2.4;
    k.at(113.85, y, 32.73, angle, () => {
      const w = i > 13 ? 1.02 : 1.75;
      k.sheet(paint('#68513a'), [0, 0, 0], [w, 0.56, 0], [w, 0.63, 0], [0, 0.1, 0]);
      spray(k, w * 0.88, 0.31, 0, 1.05);
      spray(k, w * 0.48, 0.08, 0, 0.69);
    });
  }
  for (const x of [111.5, 120.6]) {
    mass(k, tile, x, upper, 40.81, 4.11, 0.56, 1.32);
    for (let i = -3; i <= 3; i++) spray(k, x + i * 0.54, upper + 0.46, 40.81, 0.63);
  }
}

export function buildEastCampus(k: GeometryBuilder) {
  swire(k);
  lab(k, false);
  lab(k, true);
  court(k);
}
