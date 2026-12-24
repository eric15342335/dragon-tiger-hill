/** The two lift entrances and the open-sided shelter at the waterfront. */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { signUV } from '../buildings/signs';
import { railing, solid } from '../colliders';

const terracotta: Style = { mat: 'concrete', c: hex('#d58660') };
const grey: Style = { mat: 'concrete', c: hex('#949e9e') };
const trim: Style = { mat: 'prop', c: hex('#343f47'), a: [0.4, 0.6, 0, 0] };
const glazing: Style = { mat: 'glass', c: hex('#98c9cf'), a: [0.42, 0, 0.1, 0] };
const light: Style = { mat: 'neon', c: hex('#ecffff'), a: [0, 0, 3, 0] };

/** The plate sits on the leading edge of a canopy with lit transverse beams. Local south is out. */
function canopy(k: GeometryBuilder, plate: 0 | 8 | 9, width: number, depth: number) {
  k.box(glazing, 0, 0, depth / 2, width, 0.1, depth);
  for (let i = -3; i <= 3; i++) {
    const x = (i * (width - 0.2)) / 6;
    k.box(trim, x, -0.16, depth / 2, 0.16, 0.3, depth);
    k.box(light, x, -0.21, depth * 0.7, 0.12, 0.05, 0.38);
  }
  k.box(trim, 0, -0.15, depth, width, 0.3, 0.14);
  k.box(trim, 0, -0.8, depth, 4.4, 0.8, 0.18);
  k.quad(
    { mat: 'sign', a: [0, 0, 2.1, 0] },
    [-2.1, -0.79, depth + 0.11],
    [2.1, -0.79, depth + 0.11],
    [2.1, 0.1, depth + 0.11],
    [-2.1, 0.1, depth + 0.11],
    signUV('p', plate),
  );
}

function doors(k: GeometryBuilder) {
  for (const x of [-3, 0, 3]) {
    k.box(trim, x, 0, 0, 2.6, 3.2, 0.2);
    for (const side of [-1, 1]) k.box(grey, x + side * 0.57, 0, 0.14, 1.08, 2.55, 0.12);
    k.box(light, x, 2.85, 0.11, 0.5, 0.07, 0.05);
  }
}

function hku(k: GeometryBuilder) {
  // Lift shaft between the street cutting and the walkway on the university terrace.
  k.at(-60, 46.6, -72, 0, () => {
    k.box(grey, 0, -10, 0, 13, 14, 11);
    k.box(terracotta, 0, 4, 0, 12.8, 4.4, 10.8);
    solid(k, 0, -10, 0, 13, 18.4, 11);
    for (const side of [-1, 1]) {
      k.box(trim, side * 6.4, 4, 0, 0.1, 4.4, 1.8);
      for (let i = -2; i <= 2; i++) k.box(trim, i * 2.1, 4, side * 5.4, 0.04, 4.4, 0.04);
    }
    for (let i = 1; i < 8; i++) k.box(trim, 0, 4 + i * 0.55, 5.4, 12.8, 0.025, 0.035);
    k.box(grey, 0, -2, 6.4, 10, 2, 1.8);
    solid(k, 0, -2, 6.4, 10, 2, 1.8);
    k.at(0, 0, 5.5, 0, () => doors(k));
    k.at(0, 4, 5.5, 0, () => canopy(k, 0, 12, 2.7));
    // A recessed glass lift lobby with an overhanging box at bridge level.
    k.box(terracotta, 0, 8.4, 0, 14, 1.05, 12);
    k.box(trim, 0, 9.45, 0, 11, 4, 10);
    k.box(glazing, 0, 9.45, 0, 13, 4, 11.5);
    k.box(grey, 0, 13.45, 0, 14.1, 0.55, 12.1);
    k.box(grey, 0, 14, 0, 10, 2.5, 7);
    k.at(0, 9.45, 5, 0, () => doors(k));
    solid(k, 0, 8.4, 0, 14, 1.05, 12);
    solid(k, 0, 9.45, 0, 13, 4.55, 11.5);
    solid(k, 0, 14, 0, 10, 2.5, 7);
  });
  // The bridge is walkable all the way from the terrace. Its fascia carries the same cladding as the shaft.
  k.at(-60, 56.05, -46, 0, () => {
    k.box(terracotta, 0, -1.05, 0, 5.6, 0.95, 40);
    k.box(grey, 0, -0.1, 0, 5.7, 0.1, 40);
    solid(k, 0, -1.05, 0, 5.6, 1.05, 40);
    k.box(glazing, 0, 3.7, 0, 5.8, 0.14, 40);
    for (const x of [-2.68, 2.68]) {
      k.box(grey, x, 0, 0, 0.2, 0.92, 40);
      k.box(trim, x, 1.05, 0, 0.13, 0.1, 40);
      k.box(trim, x, 3.6, 0, 0.18, 0.25, 40);
      railing(k.world(x, 0, -20), k.world(x, 0, 20), 0.4);
      for (let i = -19; i <= 19; i += 4.75) k.box(trim, x, 0.92, i, 0.18, 2.8, 0.18);
    }
    k.at(0, 3.7, 19.8, 0, () => canopy(k, 0, 5.8, 1.3));
  });
}

export function buildStations(k: GeometryBuilder) {
  hku(k);
  k.at(316, 14.04, -174, Math.PI, () => {
    k.box(grey, 0, -2.5, 0, 13, 6.5, 9);
    k.box(terracotta, 0, 4, 0, 13, 2.4, 9);
    k.box(trim, 0, 6.4, 0, 13.15, 0.22, 9.15);
    solid(k, 0, -2.5, 0, 13, 9.12, 9);
    k.at(0, 0, 4.5, 0, () => doors(k));
    k.at(0, 4, 4.5, 0, () => canopy(k, 8, 10, 3.1));
    for (let i = 0; i < 5; i++) {
      const z = 4.7 + i * 0.4;
      k.box(grey, 0, -1.5, z, 10, 1.5 - 0.185 * i, 0.4);
      solid(k, 0, -1.5, z, 10, 1.5 - 0.185 * i, 0.4);
    }
  });
  // Fast travel is still available at the pier, which has no underground station.
  k.at(12, 3.24, -328, 0, () => {
    for (const x of [-3, 3]) {
      k.box(trim, x, 0, 0, 0.18, 3.5, 0.18);
      solid(k, x, 0, 0, 0.18, 3.5, 0.18);
    }
    k.at(0, 3.5, 0, 0, () => canopy(k, 9, 6.5, 2.6));
  });
}
