/**
 * Centre Street's two different markets face one another over Second Street.
 * FEHD lists 44 and 45 separately. The older one at 44 is shuttered in
 * line with the 2026 consolidation plan. See the references for Centre Street.
 */
import { IcosahedronGeometry } from 'three/webgpu';

import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { solid, triQuad } from '../colliders';
import { move, paint } from './arch';
import type { Footprint } from './city';
import { HORIZONTAL, signUV } from './signs';

const cream = paint('#e1d6b9'),
  tile = paint('#cfbca4'),
  dark = paint('#322e2c');
const steel = paint('#727878', 0.45, 0.51),
  green = paint('#255544', 0.45, 0.21);
const glass = paint('#395c5e', 0.27, 0.24),
  blue = paint('#1d698c', 0.55, 0.23);
const red = paint('#b6312a'),
  lamp = paint('#ffe4ae', 0.6, 0, 2.2);
const timber = paint('#b78354'),
  canvas = paint('#216451', 0.8, 0, 0.09);

function block(k: GeometryBuilder, style: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(style, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function sign(k: GeometryBuilder, name: string, x: number, y: number, z: number, width: number) {
  const id = HORIZONTAL.findIndex((s) => s.zh === name);
  const l = x - width / 2,
    r = x + width / 2;
  k.quad(
    { mat: 'sign', a: [0, 0, 0.52, 0] },
    [l, y, z],
    [r, y, z],
    [r, y + width / 5, z],
    [l, y + width / 5, z],
    signUV('h', id),
  );
}

function windows(k: GeometryBuilder, y: number, z: number, width: number) {
  k.box(glass, 0, y, z, width, 1.96, 0.08, 'tbnew');
  for (let i = 0; i <= 10; i++) k.box(green, (i / 10 - 0.5) * width, y, z + 0.08, 0.078, 1.96, 0.13, 'tbn');
  for (const h of [0, 1.42, 1.93]) k.box(green, 0, y + h, z + 0.09, width, 0.08, 0.15, 'n');
  k.box(cream, 0, y - 0.22, z + 0.07, width + 0.48, 0.23, 0.5, 'n');
}

// First Street, the downhill end of the old market. The side wall climbs
// nearly six metres into the hill, leaving only the upper windows exposed.
function oldMarket(k: GeometryBuilder) {
  block(k, cream, 0, -1.1, 0, 13.6, 14.6, 13);
  // The enclosed stairhead rises above the old parapet at the bridge.
  block(k, tile, 4.92, 13.5, 4.96, 3.6, 2.4, 3.28);
  k.box(steel, 4.92, 15.89, 4.96, 3.96, 0.15, 3.6, 'b');
  k.box(tile, 0, 12.92, 0, 13.92, 0.48, 13.32, 'b');
  for (const side of [-1, 1])
    k.at(0, 0, 0, (side * Math.PI) / 2, () => {
      for (const y of [6, 9.86]) windows(k, y, 6.82, 11.9);
      for (const x of [-5.12, 0, 5.12]) block(k, tile, x, -0.85, 6.93, 0.43, 13.81, 0.33);
      k.box(tile, 0, 8.6, 6.9, 13, 0.36, 0.44, 'n');
    });
  k.at(6.81, 0, 0, Math.PI / 2, () => {
    for (const x of [1.62, 3.94]) {
      k.box(steel, x, -0.17, 0.07, 2.19, 4.63, 0.1, 'tbnew');
      for (let i = 0; i < 16; i++) k.box(dark, x, 0.42 + i * 0.25, 0.13, 2.2, 0.025, 0.03, 'tbnew');
    }
    k.box(green, 2.76, 4.46, 0.24, 4.71, 0.16, 0.6, 'n');
  });
  k.at(0, 0, -6.5, Math.PI, () => {
    for (const y of [5.75, 9.68]) windows(k, y, 0.015, 12);
    for (const x of [-5.99, -2.11, 2.11, 5.99]) k.box(tile, x, 0, 0.055, 0.47, 13, 0.27, 'n');
    for (const x of [-4, 0, 4]) {
      k.box(steel, x, -0.42, 0.1, 3.53, 3.95, 0.11, 'tbnew');
      for (let i = 0; i < 12; i++) k.box(dark, x, 0.2 + i * 0.26, 0.18, 3.5, 0.034, 0.04, 'tbnew');
    }
    block(k, tile, 0, 3.47, 0.29, 13.76, 0.48, 1.02);
    k.box(green, 0, 3.57, 0.8, 13.74, 0.25, 0.06, 'n');
    // The shutters stay down, but the market can be identified from below the link.
    k.box(green, 0, 4.04, 0.15, 6.7, 1.4, 0.16, 'n');
    sign(k, '正街街市', 0, 4.1, 0.25, 6.4);
  });
}

const fruit = new IcosahedronGeometry(0.16);
const colours = ['#ffa528', '#db4531', '#bddc45', '#efb629', '#be4828', '#72aa57'].map((c) => paint(c, 0.72, 0, 0.14));

// A fruit stall under two strip awnings. No invented trader or price signs.
function stall(k: GeometryBuilder, base = -0.36) {
  // Three paired trays step with the First Street slope. Keep the
  // lowest tray at waist height rather than above the shopper's head.
  const tiers = base < -1 ? [-1.22, -0.44, 0.39] : [0, 0, 0];
  for (const [i, offset] of tiers.entries()) {
    const x = (i - 1) * 1.78;
    block(k, dark, x, base, 0.48, 1.78, 0.61 + offset - base, 0.92);
    // Expose each step of the counter against the dark shop interior.
    k.box(timber, x, base, 0.947, 1.76, 0.47 + offset - base, 0.03, 'tbn');
    k.box(green, x, 0.46 + offset, 0.96, 1.78, 0.16, 0.04, 'bn');
    k.box(tile, x, 1.46 + offset * 0.59, 0.16, 1.78, 0.09, 0.28, 'n');
  }
  // A second shelf is visible from below the steep approach.
  for (let i = 0; i < 12; i++) {
    const shelf = 1.55 + tiers[Math.floor(i / 4)] * 0.59;
    k.box(colours[(i + 2) % 6], (i - 5.5) * 0.44, shelf, 0.12, 0.39, 0.27, 0.22, 'bn');
    k.box(cream, (i - 5.5) * 0.44, shelf + 0.08, 0.245, 0.13, 0.071, 0.024, 'tbnew');
  }
  for (const [i, colour] of colours.entries()) {
    const x = (i - 2.5) * 0.88;
    k.at(0, tiers[Math.floor(i / 2)], 0, 0, () => {
      k.box(i % 3 === 1 ? red : green, x, 0.53, 0.49, 0.86, 0.2, 0.87, 'bn');
      for (let j = 0; j < 9; j++) {
        const top = j > 5;
        k.add(
          colour,
          fruit,
          move(x + ((j % 3) - 1) * 0.263, 0.81 + (top ? 0.18 : 0), top ? 0.51 : 0.34 + Math.floor(j / 3) * 0.35),
        );
      }
      k.box(cream, x + 0.13, 0.51, 0.99, 0.27, 0.14, 0.019, 'tbnew');
      k.box(tile, x, 0.06, 0.98, 0.77, 0.38, 0.04, 'tbnew');
      k.box(dark, x, 0.32, 1.01, 0.32, 0.05, 0.02, 'tbnew');
    });
    k.box(lamp, x, 2.94, 0.43, 0.16, 0.13, 0.16, 't');
  }
  k.box(steel, 0, 3.06, 0.43, 5.5, 0.065, 0.08);
  for (const [i, x] of [-1.94, 0, 1.94].entries()) {
    const drop = 0.46 * tiers[i];
    k.box(steel, x, 2.18 + drop, 0.34, 0.035, 0.87 - drop, 0.04, 'tb');
    k.box(red, x, 2.12 + drop, 0.34, 0.35, 0.21, 0.37, 'b');
    k.box(lamp, x, 2.06 + drop, 0.34, 0.27, 0.07, 0.29, 't');
  }
}
function awning(k: GeometryBuilder, colour: Style) {
  k.sheet(colour, [-3, 3.42, 0], [3, 3.42, 0], [3, 2.8, 1.76], [-3, 2.8, 1.76]);
  triQuad(k.world(-3, 3.42, 0), k.world(3, 3.42, 0), k.world(3, 2.8, 1.76), k.world(-3, 2.8, 1.76));
  k.box(colour, 0, 2.57, 1.74, 6, 0.24, 0.06);
  for (const x of [-2.94, 2.94]) {
    k.sheet(steel, [x, 2.25, 0], [x, 2.8, 1.7], [x, 2.87, 1.7], [x, 2.32, 0]);
    k.sheet(cream, [x - 0.045, 3.45, 0], [x + 0.045, 3.45, 0], [x + 0.045, 2.83, 1.76], [x - 0.045, 2.83, 1.76]);
  }
}

// The photographed lower fruit stand would block the ring at Queen's
// Road West. Keep the shutters, cool green glazing and dark canvas on
// a short six-storey frontage beside First Street. The sloping plinth
// closes a two-metre drop under the downhill end of the counter.
function lowerFront(k: GeometryBuilder) {
  block(k, tile, 0, -2.41, 0, 8, 22.96, 3.8);
  k.box(dark, 0, -2, 1.915, 7.32, 5.89, 0.14, 'tbnew');
  k.at(0, 0, 2, 0, () => {
    // One high shelf of cartons behind the stepped trays.
    k.box(timber, 0, 2.35, 0.15, 5.56, 0.08, 0.3, 'n');
    for (let i = 0; i < 9; i++) {
      const x = (i - 4) * 0.61;
      k.box(i % 2 ? tile : timber, x, 2.43, 0.13, 0.58, 0.33, 0.26, 'bn');
      k.box(colours[i % 6], x, 2.51, 0.27, 0.26, 0.14, 0.04, 'tbnew');
    }
    stall(k, -2.12);
    awning(k, canvas);
    for (const x of [-3.14, 3.14]) k.box(steel, x, -2.15, 0.09, 0.63, 6.1, 0.12, 'tbn');
  });
  // At the uphill return the ground is 1.6 m above the shop datum.
  for (const side of [-1, 1])
    k.at(side * 4, 0, 0, (side * Math.PI) / 2, () => {
      const sill = side > 0 ? 1.94 : 0.05;
      const top = side > 0 ? 3.92 : 2.87;
      k.box(glass, 0, sill, 0.035, 3.1, top - sill, 0.08, 'tbnew');
      for (const x of [-1.55, 0, 1.55]) k.box(green, x, sill, 0.075, 0.08, top - sill, 0.12, 'tbn');
      k.box(green, 0, sill - 0.11, 0.08, 3.3, 0.13, 0.19, 'n');
      if (side < 0) {
        k.sheet(canvas, [-1.88, 3.05, 0], [1.88, 3.05, 0], [1.88, 2.58, 1], [-1.88, 2.58, 1]);
        k.box(canvas, 0, 2.34, 1, 3.76, 0.25, 0.05);
      }
    });
  for (let floor = 0; floor < 5; floor++) {
    const y = 4.5 + floor * 3.36;
    windows(k, y, 1.92, 7.36);
    const x = floor % 2 === 0 ? 2.83 : -2.72;
    k.box(cream, x, y - 0.72, 2.04, 0.92, 0.51, 0.31, 'n');
    k.box(steel, x - 0.06, y - 0.65, 2.21, 0.64, 0.38, 0.04, 'tbnew');
    for (const side of [-1, 1])
      k.at(0, 0, 0, (side * Math.PI) / 2, () => {
        k.box(glass, 0, y, 4.024, 3.12, 1.96, 0.11, 'tbnew');
        k.box(green, 0, y, 4.09, 0.09, 1.96, 0.12, 'tbn');
        k.box(cream, 0, y - 0.22, 4.05, 3.88, 0.23, 0.38, 'n');
        k.box(steel, -0.96, y - 0.55, 4.12, 0.88, 0.52, 0.27, 'n');
      });
  }
  k.box(cream, 0, 20.28, 0, 8.26, 0.29, 4.09, 'b');
  for (const x of [-3.96, 3.96]) k.box(steel, x, 3.96, 1.94, 0.1, 16.32, 0.14, 'bn');
  k.box(tile, -0.82, 3.92, 2.015, 1.21, 16.4, 0.36, 'n');
  for (let i = 0; i < 5; i++) k.box(dark, -0.82, 4.72 + i * 3.36, 2.21, 0.86, 1.17, 0.08, 'tbnew');
}

// The existing uphill block remains in place behind the Second Street
// frontage. Retain its proxy status, since we only model the market face.
function marketFront(k: GeometryBuilder) {
  block(k, tile, 0, -0.85, 0, 14.15, 21.35, 3.7);
  for (const y of [6.43, 10.33, 14.23, 18.12]) windows(k, y, 1.87, 12.8);
  for (const y of [4.85, 9, 12.9, 16.8]) k.box(cream, 0, y, 1.89, 14.26, 0.59, 0.46, 'n');
  for (const x of [-6.76, 0, 6.76]) block(k, cream, x, -0.2, 1.95, 0.55, 20.7, 0.56);
  k.box(dark, 0, -0.23, 1.9, 13.1, 3.95, 0.15, 'tbnew');
  sign(k, '西營盤街市', -1.98, 3.73, 2.26, 6.8);
  k.at(-3.34, 0, 1.83, 0, () => {
    stall(k);
    awning(k, green);
  });
  k.at(3.34, 0, 1.99, 0, () => {
    awning(k, red);
    for (let i = -2; i <= 2; i++) k.box(glass, i * 1.07, 0, 0.01, 1.01, 2.68, 0.12, 'tbn');
    k.box(lamp, 0, 2.9, 0.25, 4.4, 0.1, 0.24);
    for (const side of [-1, 1]) k.box(steel, side * 0.43, 0.89, 0.13, 0.054, 0.63, 0.078);
  });
}

/** OSM 155738281. The blue enclosed link crosses both roads diagonally.
 * Extend it into each shifted corner without putting a pier on the pavement. */
function link(k: GeometryBuilder) {
  const dx = 16.8,
    dz = 16,
    w = Math.hypot(dx, dz);
  k.at(271.1, 23.55, -173.2, -Math.atan2(dz, dx), () => {
    solid(k, 0, 0, 0, w, 3.42, 2.62);
    k.box(blue, 0, 0, 0, w, 1.25, 2.62);
    for (let i = 1; i < 9; i++) k.box(steel, (i / 9 - 0.5) * w, -0.09, 0, 0.16, 0.1, 2.61, 't');
    k.box(steel, 0, 3, 0, w, 0.44, 2.77);
    k.box(dark, 0, 2.94, 0, w, 0.11, 2.76);
    for (let i = 0; i <= 9; i++) k.box(blue, (i / 9 - 0.5) * w, 1.2, 0, 0.136, 1.8, 2.56, 'tb');
    for (const side of [-1, 1]) {
      k.box(cream, 0, 1.18, side * 1.29, w, 0.12, 0.112, 'tb');
      k.box(glass, 0, 1.29, side * 1.12, w, 1.68, 0.08, 'tbew');
      k.box(blue, 0, 2.69, side * 1.28, w, 0.27, 0.14, 'tb');
    }
  });
}

export function centreMarkets(k: GeometryBuilder, footprints: Footprint[]) {
  k.at(256.78, 11.35, -186.8, 0, () => oldMarket(k));
  footprints.push({ x: 256.78, z: -186.8, w: 13.6, d: 13, ry: 0, h: 13.5, surveyId: '3269316384T20050430' });
  k.at(285.58, 17.08, -164.39, Math.PI, () => marketFront(k));
  footprints.push({ x: 285.58, z: -164.39, w: 14.15, d: 3.7, ry: 0, h: 20.5 });
  // Trim and turn the First Street strip towards the junction. Its
  // frontage fills part of parcel 3272916410T20050430, not the full site.
  k.at(288.48, 9.38, -208.42, (-3 * Math.PI) / 4, () => lowerFront(k));
  footprints.push({ x: 288.48, z: -208.42, w: 8, d: 3.8, ry: (-3 * Math.PI) / 4, h: 22.96 });
  link(k);
}
