/** The station lift entrances and the open-sided shelter at the waterfront. */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { signUV } from '../buildings/signs';
import { railing, solid } from '../colliders';

const terracotta: Style = { mat: 'concrete', c: hex('#d58660') };
const grey: Style = { mat: 'concrete', c: hex('#949e9e') };
const trim: Style = { mat: 'prop', c: hex('#343f47'), a: [0.4, 0.6, 0, 0] };
const glazing: Style = { mat: 'glass', c: hex('#98c9cf'), a: [0.42, 0, 0.1, 0] };
const light: Style = { mat: 'neon', c: hex('#ecffff'), a: [0, 0, 3, 0] };

/** Where each station's name is among the plates of the sign atlas. */
const HKU = 0;
const SAI_YING_PUN = 8;
const HARBOURFRONT = 9;
/** A glass canopy on lit beams, with the name of the station along its outer edge. It faces south. */
function canopy(k: GeometryBuilder, plate: number, width: number, depth: number) {
  k.box(glazing, 0, 0, depth / 2, width, 0.1, depth);
  solid(k, 0, 0, depth / 2, width, 0.1, depth);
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

/** The lifts of HKU station, from the street in its cutting up to the footbridge. */
function liftTower(k: GeometryBuilder) {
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
    k.at(0, 4, 5.5, 0, () => canopy(k, HKU, 12, 2.7));
    // the lobby at the level of the bridge juts out over the shaft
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
}
/** The covered footbridge from the lifts to the university terrace. */
function footbridge(k: GeometryBuilder) {
  k.at(-60, 56.05, -46, 0, () => {
    k.box(terracotta, 0, -1.05, 0, 5.6, 0.95, 40);
    k.box(grey, 0, -0.1, 0, 5.7, 0.1, 40);
    solid(k, 0, -1.05, 0, 5.6, 1.05, 40);
    k.box(glazing, 0, 3.7, 0, 5.8, 0.14, 40);
    solid(k, 0, 3.7, 0, 5.8, 0.14, 40);
    for (const x of [-2.68, 2.68]) {
      k.box(grey, x, 0, 0, 0.2, 0.92, 40);
      k.box(trim, x, 1.05, 0, 0.13, 0.1, 40);
      k.box(trim, x, 3.6, 0, 0.18, 0.25, 40);
      railing(k.world(x, 0, -20), k.world(x, 0, 20), 0.4);
      for (let i = -19; i <= 19; i += 4.75) k.box(trim, x, 0.92, i, 0.18, 2.8, 0.18);
    }
    k.at(0, 3.7, 19.8, 0, () => canopy(k, HKU, 5.8, 1.3));
  });
}

function saiYingPun(k: GeometryBuilder) {
  k.at(405, 8.46, -238, 0, () => {
    k.box(grey, 0, -2.5, 0, 13, 6.5, 9);
    k.box(terracotta, 0, 4, 0, 13, 2.4, 9);
    k.box(trim, 0, 6.4, 0, 13.15, 0.22, 9.15);
    solid(k, 0, -2.5, 0, 13, 9.12, 9);
    k.at(0, 0, 4.5, 0, () => doors(k));
    k.at(0, 4, 4.5, 0, () => canopy(k, SAI_YING_PUN, 10, 3.1));
    for (let i = 0; i < 5; i++) {
      const [z, h] = [4.7 + i * 0.4, 1.5 - 0.185 * i];
      k.box(grey, 0, -1.5, z, 10, h, 0.4);
      solid(k, 0, -1.5, z, 10, h, 0.4);
    }
  });
}
/** Bonham Road exit C, on the downhill pavement. Based on MTR's
 * street map and OSM node 7617293457. The lift bank faces the hill. */
function bonhamExit(k: GeometryBuilder) {
  k.at(334, 38.16, -80, 0.095, () => {
    k.box(grey, 0, -3.2, 0, 11.4, 9.4, 8);
    solid(k, 0, -3.2, 0, 11.4, 9.4, 8);
    k.box(glazing, 0, 4.08, 0, 11.65, 2.04, 8.12);
    k.box(trim, 0, 6.2, 0, 11.8, 0.25, 8.35);
    solid(k, 0, 6.2, 0, 11.8, 0.25, 8.35);
    k.at(0, 0, 4, 0, () => doors(k));
    k.at(0, 4, 4, 0, () => canopy(k, SAI_YING_PUN, 10.8, 2.5));
    k.box(grey, 0, -1.6, 4.8, 10.8, 1.6, 1.65);
    solid(k, 0, -1.6, 4.8, 10.8, 1.6, 1.65);
  });
}
/** There is no railway at the pier, but you can travel from there too. */
function harbourfront(k: GeometryBuilder) {
  k.at(12, 3.24, -328, 0, () => {
    for (const x of [-3, 3]) {
      k.box(trim, x, 0, 0, 0.18, 3.5, 0.18);
      solid(k, x, 0, 0, 0.18, 3.5, 0.18);
    }
    k.at(0, 3.5, 0, 0, () => canopy(k, HARBOURFRONT, 6.5, 2.6));
  });
}

export function buildStations(k: GeometryBuilder) {
  liftTower(k);
  footbridge(k);
  saiYingPun(k);
  bonhamExit(k);
  harbourfront(k);
}
