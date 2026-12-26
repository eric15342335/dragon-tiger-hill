/**
 * The two older Kwan Yick estates. Lands survey, 3189816436T20050430 and
 * 3222116498T20050430 to 3229216517T20050430. Heights start at the podium.
 * I faces north along the tram line, II south. The rear of I is uphill.
 * Fronts and shopping arcade checked against:
 * https://commons.wikimedia.org/wiki/File:HK_Sai_Ying_Pun_430-440_Connaught_Road_West_均益大廈一期_Kwan_Yick_Building_facade_May-2014_002.JPG
 * https://commons.wikimedia.org/wiki/File:Kwan_Yick_Building_-_Phase_II.jpg
 * https://commons.wikimedia.org/wiki/File:HK_SYP_西環_Sai_Ying_Pun_德輔道西_Des_Voeux_Road_West_Kwan_Yick_Building_Two_shops_August_2022_Px3.jpg
 * https://commons.wikimedia.org/wiki/File:HK_Sai_Ying_Pun_Des_Voeux_Road_West_均益大廈_Kwan_Yick_Building_Phase_2_main_entrance.JPG
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { rng, type Rng } from '../../core/rng';
import { addLight } from '../atmosphere/lightmap';
import { solid } from '../colliders';
import { fac, metal } from './facade';
import { bays } from './shopfronts';
import { HORIZONTAL, signUV } from './signs';

const stone = (h: string): Style => ({ mat: 'concrete', c: hex(h) });
const ivory = stone('#f2ecdb'),
  sand = stone('#c1ac91'),
  trim = stone('#e6c1ac');
const alloy = metal('#b8b9b4'),
  vent = metal('#454745'),
  pipe = metal('#a28674');
const terracotta = stone('#ab7f73');
const peach = '#e2b59e',
  mint = '#8dc6af',
  buff = '#d7c9b0';

function mass(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d, 'b');
  solid(k, x, y, z, w, h, d);
}

function unit(k: GeometryBuilder, x: number, y: number, z: number) {
  k.box(alloy, x, y, z + 0.18, 0.62, 0.42, 0.36, 'n');
  k.box(vent, x - 0.05, y + 0.07, z + 0.365, 0.42, 0.28, 0.015, 'tbenw');
}

// The gated lobby interrupts the row of shops. Behind the grille a short
// flight climbs into the arcade. The shut gate is the collision boundary.
function lobby(k: GeometryBuilder, name: string) {
  k.box(vent, 0, 0, -1.4, 5.5, 4.48, 0.14, 'n');
  for (const side of [-1, 1]) {
    k.box(terracotta, side * 2.62, 0, -0.63, 0.25, 4.46, 1.48, 'n');
    for (const x of [1.75, 2.2]) k.box(alloy, side * x, 0, 0.08, 0.06, 3.2, 0.09);
  }
  for (let j = 0; j < 6; j++) {
    const h = (j + 1) * 0.15;
    k.box(sand, 0, 0, -0.14 - j * 0.22, 5, h, 0.22, 'benw');
    k.box(alloy, 0, h - 0.035, -0.025 - j * 0.22, 5, 0.035, 0.04, 'benw');
  }
  for (let j = -11; j <= 11; j++) k.box(alloy, j * 0.21, 0, 0.05, 0.034, 3.15, 0.055, 'tb');
  for (const y of [0.05, 0.98, 2.53, 3.11]) k.box(alloy, 0, y, 0.07, 5.1, 0.05, 0.08, 'n');
  k.box(terracotta, 0, 3.15, -0.56, 5.5, 1.33, 1.37, 'n');
  solid(k, 0, 0, 0, 5.5, 4.48, 0.22);
  const plate = HORIZONTAL.findIndex((s) => s.zh === name);
  if (plate >= 0)
    k.quad(
      { mat: 'sign', a: [0, 0, 0.8, 0] },
      [-2.5, 3.2, 0.14],
      [2.5, 3.2, 0.14],
      [2.5, 4.42, 0.14],
      [-2.5, 4.42, 0.14],
      signUV('h', plate),
    );
  const [lx, , lz] = k.world(0, 0, 0.5);
  addLight(lx, lz, 5, '#f2ecdc', 0.31);
}

function market(k: GeometryBuilder, one: boolean) {
  const cap = one ? 10.2 : 6;
  const wall = one ? trim : sand;
  // Leave a 1.5 m deep recess for the steps in the middle.
  mass(k, wall, 0, -2, -0.75, 56, cap + 2, 24.5);
  for (const side of [-1, 1]) {
    mass(k, wall, side * 15.375, -2, 12.25, 25.25, cap + 2, 1.5);
    for (let j = 0; j < 5; j++) {
      const [x, y, z] = k.world(side * (2.75 + 5.05 * (j + 0.5)), 0, 13.055);
      bays.push({
        road: 'DVR',
        side: one ? 1 : -1,
        at: x,
        x,
        y,
        z,
        ry: Math.atan2(k.m.elements[8], k.m.elements[10]),
        width: 5.05,
        paint: '#e2d6c5',
      });
    }
  }
  mass(k, wall, 0, 4.48, 12.25, 5.5, cap - 4.48, 1.5);
  k.at(0, 0, 13, 0, () => lobby(k, one ? '均益大廈第一期' : '均益大廈第二期'));
  mass(k, one ? trim : terracotta, 0, 4.49, 13.53, 56, 0.48, 1.16);
  k.box(vent, 0, 4.47, 13.6, 56, 0.025, 0.94, 'tn');
  // The upper glazing, condenser shelf and the shallow arches of Phase I.
  const high = cap - 5;
  const glass = fac(hex(one ? peach : buff), 0.27, 0.67, 1, 2, high, 1.76, high * 0.65);
  k.box(glass, 0, 5, 13.035, 56, high, 0.1, 'tbnew');
  for (let j = 0; j < 10; j++) {
    const x = 5.6 * j - 25.2;
    k.box(wall, x - 2.65, 4.97, 13.09, 0.3, cap - 4.97, 0.23, 'nb');
    if (one) {
      for (let part = -2; part <= 2; part++) {
        const a = x + (part - 0.5) * 1.06,
          b = a + 1.06;
        const y = (t: number) => 9.74 - 0.084 * (t - x) ** 2;
        k.quad(trim, [a, y(a), 13.24], [b, y(b), 13.24], [b, 10.2, 13.24], [a, 10.2, 13.24]);
      }
      unit(k, x - 1.38, 5.12, 13.1);
      if (j % 3) unit(k, x - 0.66, 5.12, 13.1);
    }
  }
  k.box(wall, 0, cap - 0.12, 13.13, 56, 0.16, 0.26, 'n');
  // The back of Phase I runs along Queen's Road West.
  if (one)
    k.at(0, 0, -13, Math.PI, () => {
      for (let i = -5; i <= 5; i++) k.box(terracotta, i * 5.5, 0, 0.04, 0.3, cap, 0.13, 'n');
      for (let i = -5; i < 5; i++) k.box(vent, i * 5.5 + 2.75, cap - 1.5, 0.04, 3.4, 0.9, 0.1, 'n');
    });
  for (const side of [-1, 1])
    k.at(side * 28, 0, 0, (side * Math.PI) / 2, () => {
      for (let i = -2; i <= 2; i++) {
        k.box(terracotta, i * 5, 0, 0.04, 0.17, cap, 0.11, 'n');
        if (!one || i > 0) k.box(vent, i * 5 + 1.6, cap - 1.12, 0.04, 2.7, 0.78, 0.1, 'n');
      }
    });
}

// A run of vertical windows set just proud of the masonry. Keep each
// stack's shader grid independent so neighbouring flats light separately.
function stack(k: GeometryBuilder, r: Rng, x: number, z: number, w: number, h: number, count: number, tint: string) {
  const floor = h / count;
  const glass = fac(hex(tint), r(), 0.56, 0, w, floor, w - 0.16, Math.min(1.56, floor * 0.57));
  k.box(glass, x, 0, z + 0.025, w, h, 0.06, 'tbnew');
  for (let i = 0; i < count; i++) {
    const y = i * floor;
    if (tint === peach && i % 4 === 0) k.box(ivory, x, y, z + 0.07, w, 0.68, 0.04, 'tbnew');
    if (r.chance(i < 12 ? 0.57 : 0.28))
      unit(k, x + (r.chance(0.5) ? 1 : -1) * (w * 0.5 - 0.47), y + floor * 0.52 + 0.25, z + 0.06);
  }
}

function headhouse(k: GeometryBuilder, x: number, y: number, z: number, h: number) {
  mass(k, sand, x, y, z, 3.6, h - 0.18, 3.7);
  mass(k, ivory, x, y + h - 0.18, z, 3.88, 0.18, 3.98);
  k.box(pipe, x + 1.38, y + h, z, 0.09, 1.4, 0.09);
}

export function kwanYickOne(k: GeometryBuilder) {
  const r = rng(430);
  k.at(0, 0, 0, Math.PI, () => market(k, true));
  k.at(0, 10.2, 0, 0, () => {
    const h = 59.2,
      pitch = 55.6 / 14;
    mass(k, sand, 0, 0, -4, 55.6, h, 4.4);
    // The two service wings take the place of two pairs of rear stacks.
    for (const dir of [-1, 1]) {
      k.at(0, 0, -4 + 2.2 * dir, dir < 0 ? Math.PI : 0, () => {
        for (let j = 0; j < 14; j++) {
          const x = (j - 6.5) * pitch;
          if (dir > 0 && [2, 3, 10, 11].includes(j)) continue;
          mass(k, ivory, x, 0, 0.95, 2.88, h, 1.9);
          stack(k, r, x, 1.9, 2.64, h, 22, peach);
          if (j === 13) continue;
          const centre = x + pitch / 2;
          if (j % 2) {
            k.box(pipe, centre - 0.25, 0, 0.14, 0.094, h, 0.15, 'nb');
            k.box(pipe, centre + 0.16, 0, 0.14, 0.074, h, 0.15, 'nb');
            k.box(fac(hex(buff), r(), 0.32, 0, 1, h / 22, 0.48, 0.92), centre, 0, 0.03, 1, h, 0.08, 'tbnew');
          } else {
            for (let i = 0; i <= 22; i += 3) k.box(ivory, centre, (i * h) / 22, 1.8, pitch - 2.88, 0.15, 0.19, 'ew');
          }
        }
      });
    }
    for (const side of [-1, 1]) {
      const x = side * 4 * pitch;
      const end = side < 0 ? 11.7 : 8.5;
      mass(k, sand, x, 0, (end - 1.8) / 2, 7.91, h, end + 1.8);
      for (const offset of [-1.92, 1.92]) stack(k, r, x + offset, end, 3.5, h, 22, peach);
      for (const dir of [-1, 1])
        k.at(x + dir * 3.955, 0, 0, (dir * Math.PI) / 2, () => {
          const n = side < 0 ? 3 : 2;
          for (let i = 0; i < n; i++) {
            const a = -dir * (-1.8 + ((i + 0.5) * (end + 1.8)) / n);
            stack(k, r, a, 0, 3.14, h, 22, peach);
          }
        });
      headhouse(k, x, h, 0, 2.4);
    }
  });
}

// Phase II has a broad slab across the west end and three repeated
// cruciform towers along the east-west spine. The top levels step up to D.
export function kwanYickTwo(k: GeometryBuilder) {
  const r = rng(343);
  market(k, false);
  k.at(0, 6, 0, 0, () => {
    const fins = (h: number, w: number) => {
      for (const side of [-1, 1]) {
        stack(k, r, side * w * 0.226, 0, w * 0.31, h, 23, mint);
        k.box(ivory, side * w * 0.43, 0, 0.08, w * 0.105, h, 0.17, 'nb');
      }
      k.box(ivory, 0, 0, 0.07, w * 0.119, h, 0.16, 'nb');
    };
    const a = 59;
    mass(k, ivory, -22.2, 0, 0, 7.6, a, 22.8);
    mass(k, sand, -14.2, 0, 0, 8.4, a, 3.9);
    for (const dir of [-1, 1]) {
      k.at(-22.2, 0, dir * 11.4, dir < 0 ? Math.PI : 0, () => fins(a, 7.6));
      k.at(-22.2 + dir * 3.8, 0, 0, (dir * Math.PI) / 2, () => {
        for (const x of [-9.45, -5.67, -1.89, 1.89, 5.67, 9.45]) {
          if (dir > 0 && Math.abs(x) < 2) continue;
          mass(k, sand, x, 0, 0.48, 2.9, a, 0.96);
          stack(k, r, x, 0.96, 2.73, a, 23, buff);
        }
      });
      for (const x of [-16.25, -12.15])
        k.at(x, 0, dir * 1.95, dir < 0 ? Math.PI : 0, () => stack(k, r, 0, 0, 2.86, a, 23, buff));
    }
    headhouse(k, -22.2, a, 0, 2.4);
    for (const [x, h] of [
      [-4, 68],
      [8, 68.2],
      [20, 73.2],
    ]) {
      mass(k, sand, x, 0, 0, 12, h, 3.9);
      for (const dir of [-1, 1])
        k.at(x, 0, dir * 1.95, dir < 0 ? Math.PI : 0, () => {
          mass(k, sand, 0, 0, 1.48, 3.96, h, 2.96);
          mass(k, ivory, 0, 0, 4.505, 6, h, 3.09);
          k.at(0, 0, 6.05, 0, () => fins(h, 6));
          for (const side of [-1, 1]) {
            const ax = side * 4.38;
            mass(k, sand, ax, 0, 0.76, 2.72, h, 1.52);
            stack(k, r, ax, 1.52, 2.51, h, 23, buff);
            k.at(side * 3, 0, 4.505, (side * Math.PI) / 2, () => {
              const narrow = fac(hex(buff), r(), 0.29, 0, 1.35, h / 23, 0.62, 0.84);
              k.box(narrow, 0, 0, 0.02, 2.7, h, 0.055, 'tbnew');
              for (const dx of [-0.7, 0.64]) k.box(pipe, dx, 0, 0.13, 0.105, h, 0.13, 'nb');
            });
          }
        });
      headhouse(k, x, h, 0, 2.4);
    }
  });
}
