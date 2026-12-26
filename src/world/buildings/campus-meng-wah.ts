/**
 * Meng Wah faces the Old Halls across two different levels. The narrow core
 * links two staggered wings. The west end of the gallery has a return stair
 * in place of a working lift. The passage beneath it stays open.
 * Survey IDs, HKU Estates routes and 1/F plan in references/places.json.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, solid, triQuad } from '../colliders';
import { CONCRETE, IRON, PLASTER, STONE, paint } from './arch';
import { approach, entrance, plaque } from './campus-hillside';
import { fac } from './facade';

// The surveyed 97.1 mPD core starts at the game terrace. Retain roof
// differences (142.3, 142.2 and 150.1 mPD) and fit the landings to the halls.
const ground = 57.07,
  first = 60.25,
  third = 65.25,
  yaw = -0.04;
const grey = paint('#9d9fa0'),
  orange = paint('#de652c'),
  sill = paint('#d78268'),
  cap = paint('#b74623');
const green = paint('#285246'),
  silver = paint('#b7c2bf', 0.31, 0.46);
const lamp = paint('#fff5cf', 0.5, 0, 2.2);
const floor: Style = { mat: 'paver', c: [1.25, 1.2, 1.1] };

export const mengWahSites = [
  {
    name: 'Wong Chuang Lai Wah Building',
    surveyId: '3238415949T20050430',
    x: 80.74,
    z: 69.21,
    width: 24.4,
    top: 102.27,
  },
  { name: 'Wong Chue Meng Building', surveyId: '3237415928T20050430', x: 85.16, z: 86.4, width: 25, top: 102.17 },
  { name: 'Meng Wah Complex', surveyId: '3237415939T20050430', x: 82.77, z: 77.8, width: 8.8, top: 110.07 },
] as const;

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

// The broad orange frame returns around a genuine opening above the roof.
// A glider can land on the sill below it and on the lintel.
function crown(k: GeometryBuilder) {
  for (const side of [-1, 1]) block(k, orange, side * 4.1, 0, 0, 1.4, 4.6, 0.6);
  block(k, orange, 0, 3.8, 0, 6.8, 0.8, 0.6);
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * i) / 12,
      b = (Math.PI * (i + 1)) / 12;
    const x = 3.4 * Math.cos(a),
      y = 0.4 + 3.4 * Math.sin(a);
    const u = 3.4 * Math.cos(b),
      v = 0.4 + 3.4 * Math.sin(b);
    for (const z of [-0.3, 0.3]) {
      k.sheet(orange, [x, y, z], [x, 3.81, z], [u, 3.81, z], [u, v, z]);
      triQuad(k.world(x, y, z), k.world(x, 3.81, z), k.world(u, 3.81, z), k.world(u, v, z));
    }
    k.sheet(cap, [x, y, -0.3], [x, y, 0.3], [u, v, 0.3], [u, v, -0.3]);
    triQuad(k.world(x, y, -0.3), k.world(x, y, 0.3), k.world(u, v, 0.3), k.world(u, v, -0.3));
  }
}

function wing(k: GeometryBuilder, w: number, top: number, outside: number) {
  const roof = top - 4.6;
  block(k, grey, 0, 51.57, 0, w, roof - 51.75, 11);
  block(k, CONCRETE, 0, roof - 0.18, 0, w + 0.4, 0.18, 11.4);
  // The orange uprights flank the short ends. Pairs of strip windows on
  // each long front leave room for the taller lift core between the wings.
  for (const side of [-1, 1]) {
    k.at((side * w) / 2, roof, 0, (side * Math.PI) / 2, () => crown(k));
    for (const end of [true, false]) {
      // From Eliot the sills wrap round the corner in one continuous band.
      // Split only the inner walls where the lift tower meets them.
      const split = !end && side !== outside;
      const width = end ? 6.8 : split ? (w - 10.6) / 2 : w - 1.4;
      const bays = end ? 4 : split ? 5 : 15,
        pitch = (roof - third) / 10;
      k.at(0, 0, 0, end ? (side * Math.PI) / 2 : side > 0 ? 0 : Math.PI, () => {
        const z = end ? w / 2 : 5.5;
        for (const x of split ? [-(w / 2 - width / 2 - 0.7), w / 2 - width / 2 - 0.7] : [0]) {
          const windows = fac(hex('#655956'), 0.34 + x, 0.35, 3, width / bays, pitch, width / bays - 0.09, 1.61);
          k.box(windows, x, third, z + 0.02, width, pitch * 10, 0.08, 'tbnew');
          for (let i = 0; i < 10; i++) {
            const y = third + i * pitch;
            k.box(CONCRETE, x, y, z + 0.1, width, 0.55, 0.31, 'n');
            k.box(sill, x, y + 0.55, z + 0.16, width, 0.22, 0.22, 'n');
          }
        }
        if (end) {
          for (const x of [-4.1, 4.1]) block(k, orange, x, ground, z, 1.4, roof - ground, 0.6);
          block(k, orange, 0, roof - 0.53, z, 6.8, 0.53, 0.6);
          k.box(grey, 0, third, z + 0.12, 0.32, roof - third - 0.53, 0.14, 'n');
          k.box(fac(hex('#6a7175'), 0.73, 0.32, 3, 1.7, 2.7, 1.62, 1.22), 0, ground, z + 0.02, 6.8, 8.1, 0.08, 'tbnew');
        } else {
          for (const x of [-w / 2 + 0.32, w / 2 - 0.32])
            k.box(orange, x, ground, z + 0.045, 0.52, roof - ground, 0.16, 'n');
          k.box(CONCRETE, 0, roof - 1.6, z + 0.25, 8.8, 1.6, 0.55);
          for (const y of [ground + 0.66, first + 0.1, third - 0.5])
            k.box(grey, 0, y, z + 0.06, w - 1.4, 0.24, 0.16, 'n');
        }
      });
    }
  }
}

function rail(k: GeometryBuilder, y: number, x0: number, z0: number, x1: number, z1: number) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  k.at(x0, y, z0, Math.atan2(z0 - z1, x1 - x0), () => {
    const n = Math.ceil(length / 1.35);
    for (let i = 0; i <= n; i++) k.box(IRON, (length * i) / n, 0, 0, 0.065, 1.03, 0.065);
    for (const h of [0.38, 0.99]) k.box(cap, length / 2, h, 0, length, 0.085, 0.11);
    railing(k.world(0, 0, 0), k.world(length, 0, 0));
  });
}

function deck(k: GeometryBuilder, y: number, x0: number, x1: number, z0: number, z1: number) {
  const x = (x0 + x1) / 2,
    z = (z0 + z1) / 2;
  k.box(floor, x, y - 0.32, z, x1 - x0, 0.32, z1 - z0, 'bnsew');
  k.box(CONCRETE, x, y - 0.32, z, x1 - x0, 0.32, z1 - z0, 't');
  solid(k, x, y - 0.32, z, x1 - x0, 0.32, z1 - z0);
}

function gallery(k: GeometryBuilder) {
  deck(k, ground, -15.4, 9, -3, 3);
  deck(k, first, -4.5, 15.25, -3, 3);
  deck(k, first, -13, -4.5, 0, 3);
  deck(k, third, -15.6, -13, -3, 3);
  deck(k, third, -13, -4.5, -3, 0);
  deck(k, third, -4.5, 19.5, -3, 3);
  k.at(-4.5, first, -1.5, -Math.PI / 2, () =>
    approach(k, 0, 2.74, 6, false, { landing: 0, depth: 0.2, paving: ground }),
  );
  k.at(-13, third, 1.5, Math.PI / 2, () => approach(k, 0, 2.74, 8.5, false, { landing: 0, depth: 0.2, paving: first }));
  rail(k, third, -15.5, -3, -15.5, 3);
  rail(k, third, -15.5, 2.94, -9.75, 2.94);
  rail(k, third, -15.5, -2.94, -14.5, -2.94);
  for (const z of [-2.84, 2.84]) block(k, grey, -15.4, 56.5, z, 0.38, third - 56.82, 0.32);

  // Reach the west gable of Eliot from the open side of the T4/T5 lobby.
  deck(k, first, 11.6, 15.25, -10.4, -3);
  deck(k, first, 15.25, 19.4, -10.4, -7.3);
  rail(k, first, 9.82, -2.94, 11.66, -2.94);
  rail(k, first, 11.66, -2.94, 11.66, -10.34);
  rail(k, first, 11.66, -10.34, 18.13, -10.34);
  rail(k, first, 15.2, 3, 15.2, -7.36);
  rail(k, first, 15.2, -7.36, 19.3, -7.36);
  // Upstairs the footbridge turns south past the end of the second wing.
  deck(k, third, 16, 19.5, 3, 10.6);
  deck(k, third, 19.5, 25.35, 7.5, 10.6);
  rail(k, third, 9.82, -2.94, 19.44, -2.94);
  rail(k, third, 19.44, -2.94, 19.44, 7.56);
  rail(k, third, 19.44, 7.56, 24.1, 7.56);
  rail(k, third, 15.25, 2.94, 16.06, 2.94);
  rail(k, third, 16.06, 2.94, 16.06, 10.54);
  rail(k, third, 16.06, 10.54, 25.26, 10.54);
  // Keep the passage open under each turn. The slope meets a solid
  // abutment at May where there would be insufficient headroom.
  block(k, grey, 13.4, 56.5, -7.8, 0.64, first - 56.82, 0.64);
  block(k, grey, 17.4, 56.5, 8.7, 0.64, third - 56.82, 0.64);
  block(k, STONE, 23.38, 56.5, 9.05, 3.94, third - 56.82, 3.1);
  k.at(18.686, first, -8.875, 0.37 - Math.PI / 2, () => entrance(k, 0, 'ELIOT HALL'));
  k.at(24.689, third, 9.086, 0.37 - Math.PI / 2, () => entrance(k, 0, 'MAY HALL'));
}

function core(k: GeometryBuilder) {
  gallery(k);
  block(k, grey, 0, 68.65, 0, 8.8, 41.42, 6);
  for (const side of [-1, 1]) {
    k.at(side * 4.4, 0, 0, (side * Math.PI) / 2, () => {
      k.box(fac(hex('#4a565e'), 0.29, 0.41, 3, 1.2, 3.21, 1.12, 2.96), 0, 68.65, 0.04, 3.6, 32.1, 0.11, 'tbnew');
      for (const x of [-2.2, 2.2]) k.box(orange, x, 68.65, 0.04, 0.7, 32.1, 0.18, 'n');
      plaque(k, '明華綜合大樓', 69.05, 0.23, 4.76);
    });
  }
  for (const [y, name] of [
    [first, '1/F  儀禮堂'],
    [third, '3/F  梅堂'],
  ] as const) {
    // Recessed lift lobby on the north and dark green double doors opposite.
    for (const x of [-1.54, 1.54]) {
      block(k, IRON, x, y, -2.91, 2.39, 2.63, 0.28);
      for (const d of [-0.51, 0.51]) k.box(silver, x + d, y, -2.72, 1, 2.42, 0.12);
      k.box(lamp, x, y + 2.47, -2.72, 0.39, 0.07, 0.12);
    }
    for (const x of [5.5, 8.1]) {
      block(k, green, x, y, 2.9, 2.21, 2.45, 0.27);
      for (const d of [-0.55, 0.55]) k.box(silver, x + d, y + 1, 2.72, 0.22, 1.15, 0.1);
    }
    const ceiling = y === first ? third - 0.32 : 68.65;
    for (const x of [-3, 0, 3]) k.box(lamp, x, ceiling - 0.06, 0, 0.15, 0.06, 2.9);
    for (const z of [-1.42, 1.42]) k.box(IRON, 4.22, y + 3.22, z, 0.05, ceiling - y - 3.22, 0.05);
    k.at(4.22, y + 2.52, 0, -Math.PI / 2, () => plaque(k, name, 0, 0, 3.73));
    const [x, , z] = k.world(0, 0, 0);
    addLight(x, z, 6, '#fff2cc', 0.48, undefined, y + 2.8);
  }
  k.at(-15.4, 0, 0, -Math.PI / 2, () => plaque(k, '明華綜合大樓', ground + 2.4, 0.24, 4.5));
  block(k, PLASTER, -15.4, ground + 2.33, 0, 0.4, 1.04, 6);
}

export function buildMengWah(k: GeometryBuilder) {
  for (const { x, z, width, top, name } of mengWahSites) {
    k.at(x, 0, z, yaw, () => {
      if (name === 'Meng Wah Complex') core(k);
      else wing(k, width, top, name === 'Wong Chue Meng Building' ? 1 : -1);
    });
  }
}
