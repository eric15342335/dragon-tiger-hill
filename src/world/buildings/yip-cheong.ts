/**
 * Yip Cheong Building, west side of Hill Road. Lands 3196416434T20050430
 * gives 17 storeys and 44.4 m. The 39 m long block shares this compressed
 * corner with a row of shops, leaving 21 m at street level. The upper
 * floors reach north over their roofs as far as the tram pavement.
 * See references/places.json, hill-road: Woradeslis, 7 March 2010.
 */
import { type GeometryBuilder, hex } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import type { Footprint } from './city';
import { fac, metal } from './facade';

const blue = metal('#466a93', 0.69, 0.16);
const casing = metal('#bcc0b9');
const grille = metal('#3c4444');
const sill = metal('#d7d0b9', 0.91, 0.1);

export function yipCheong(k: GeometryBuilder, houses: Footprint[]) {
  const x = -167.5,
    z = -191.8,
    ry = 1.337;
  k.at(x, 5, z, ry, () => {
    // Three levels of service spaces and shuttered shops against a climbing pavement.
    k.box(fac(hex('#928f80'), 0.18, 0.91, 1, 3.5, 3, 3.1, 2.43), 0, 0, 0, 21, 9, 16, 'tb');
    solid(k, 0, 0, 0, 21, 9, 16);
    for (let i = 0; i < 6; i++) {
      const bx = 8.75 - 3.5 * i,
        y = Math.min(5.3, 1.1 + i * 0.95);
      k.box(grille, bx, y, 8.035, 3.18, 3.04, 0.07, 'tbenw');
      k.box(sill, bx, y + 3.04, 8.15, 3.32, 0.57, 0.3, 'n');
      solid(k, bx, y + 3.04, 8.15, 3.32, 0.57, 0.3);
      for (let j = 0; j < 4; j++) k.box(casing, bx, y + 1.46 + j * 0.33, 8.076, 3.15, 0.042, 0.02, 'tbenw');
    }
    // Fourteen continuous window ribbons with blue trim and projecting condensers.
    const h = 35.4,
      floor = h / 14;
    const windows = fac(hex('#d3cbb3'), 0.26, 0.45, 0, 3.25, floor, 2.92, 1.59);
    k.box(windows, 2.5, 9, 0, 26, h, 16, 'tb');
    // The overhang is visible from the tram stop. Keep the window shader
    // off the soffit and the flat roof.
    k.box(sill, 13, 9, 0, 5, 0.12, 16, 'tnews');
    k.box(sill, 2.5, 9 + h - 0.12, 0, 26, 0.12, 16, 'bnews');
    solid(k, 2.5, 9, 0, 26, h, 16);
    k.box(blue, 2.5, 9.01, 0, 26.1, 0.23, 16.85, 'n');
    for (let i = 0; i < 14; i++) {
      const y = 9 + floor * i;
      k.box(blue, 2.5, y + 0.41, 8.055, 26, 0.11, 0.11, 'n');
      for (let j = 0; j < 8; j++) {
        if ((i + j * 3) % 5 > 2 && i > 3) continue;
        const u = -7.66 + j * 3.25;
        k.box(casing, u, y + 1.7, 8.22, 0.61, 0.43, 0.44, 'n');
        k.box(grille, u, y + 1.77, 8.447, 0.45, 0.29, 0.016, 'tbenw');
      }
    }
    for (const u of [-10.32, -4, 2.5, 9, 15.32]) k.box(blue, u, 9.23, 8.095, 0.09, h - 0.23, 0.19, 'n');
  });
  houses.push({ x, z, ry, w: 21, d: 16, h: 44.4, surveyId: '3196416434T20050430' });
}
