/**
 * The two six-storey science buildings stand above University Street. A
 * glazed corner of Hui Oi Chow looks across the paving towards the pond.
 * The Geological Museum wraps the north and east faces of James Lee.
 * Wing Two is a separate entrance on the Shaw Podium, reached around
 * the south edge of the library. References and viewpoints in places.json.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, solid } from '../colliders';
import { groundY } from '../layout';
import { IRON, PLASTER, STONE, paint } from './arch';
import { approach } from './campus-hillside';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const tile: Style = { mat: 'brick', c: hex('#b4cad2') };
const sill = paint('#4f4c49'),
  steel = paint('#999a95', 0.44, 0.43);
const glass: Style = { mat: 'glass', c: hex('#7cabb4'), a: [0.31, 0, 0, 0] };
const frost = paint('#eaf4f2', 0.66, 0, 0.34);
const glazing = fac(hex('#304947'), 0.73, 0.48, 3, 1.56, 3.32, 1.5, 3.25);

function slab(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}
function nameplate(k: GeometryBuilder, name: string, x: number, y: number, z: number, w: number) {
  const i = HORIZONTAL.findIndex((s) => s.zh === name);
  if (i < 0) throw new Error('Missing science sign ' + name);
  const a = x - w / 2,
    b = x + w / 2;
  k.quad(
    { mat: 'sign', a: [0, 0, 0.56, 0] },
    [a, y, z],
    [b, y, z],
    [b, y + w / 5, z],
    [a, y + w / 5, z],
    signUV('h', i),
  );
}

/** Tall flush glazing under a continuous projecting stainless hood.
 * The illuminated upper panes at the Innovation Wing have a white backing. */
function lobby(k: GeometryBuilder, w: number, museum: boolean) {
  const n = Math.ceil(w / 1.5),
    spacing = w / n;
  k.box(glazing, 0, 0, 0.08, w, 3.32, 0.14, 'tbnew');
  k.box(museum ? glazing : frost, 0, 3.3, 0.08, w, 2.2, 0.14, 'tbnew');
  k.box(glass, 0, 0, 0.21, w, 5.49, 0.06, 'tbnew');
  for (let i = 0; i <= n; i++) k.box(steel, i * spacing - w / 2, 0, 0.26, 0.058, 5.5, 0.11, 'n');
  for (const h of [0.04, 3.21, 5.39]) k.box(sill, 0, h, 0.26, w + 0.1, 0.12, 0.15, 'n');
  if (!museum) {
    slab(k, steel, 0, 3.2, 0.48, w + 0.14, 0.11, 0.93);
    slab(k, steel, 0, 5.5, 0.95, w + 0.26, 0.14, 1.95);
    for (let i = 0; i <= n; i++) k.box(PLASTER, i * spacing - w / 2, 5.36, 1.11, 0.075, 0.14, 1.62);
    k.box({ mat: 'neon', c: hex('#eef8ff'), a: [0, 0, 2, 0] }, 0, 5.4, 0.44, w - 0.22, 0.06, 0.11);
  }
}
function lab(k: GeometryBuilder, museum: boolean) {
  const w = museum ? 17.6 : 28,
    d = museum ? 15.3 : 15.4;
  const height = museum ? 31.4 : 32.7;
  const depth = 5;
  slab(k, STONE, 0, -depth, 0, w, depth, d);
  slab(k, tile, 0, 0, 0, w, height - 1.45, d);
  slab(k, PLASTER, 0, height - 1.45, 0, w + 0.16, 0.28, d + 0.16);
  slab(k, sill, 0, height - 1.17, -1, 6.27, 1.17, 4.11);
  const pitch = (height - 7.6) / 5;
  for (let side = 0; side < 4; side++) {
    const span = side % 2 === 0 ? w : d,
      front = side % 2 === 0 ? d / 2 : w / 2;
    k.at(0, 0, 0, (side * Math.PI) / 2, () =>
      k.at(0, 0, front, 0, () => {
        // Five levels of paired strip windows above the tall ground floor.
        for (const sign of [-1, 1]) {
          const band = span / 2 - 1.83,
            x = (sign * span) / 4;
          const count = Math.round(band / 1.42),
            cw = band / count;
          k.box(
            fac(hex('#5a4b4a'), 0.19 + side + sign * 0.17, 0.42, 3, cw, pitch, cw - 0.045, 1.95),
            x,
            6,
            0.04,
            band,
            pitch * 5,
            0.1,
            'tbnew',
          );
          for (let i = 0; i < 5; i++) {
            const y = 6 + i * pitch;
            k.box(tile, x, y, 0.14, band + 0.06, 0.97, 0.32, 'n');
            k.box(tile, x, y + pitch - 1.06, 0.14, band + 0.06, 1.06, 0.32, 'n');
            if (museum && (i + side + sign) % 3 === 0) {
              const end = x + sign * (band / 2 - 0.58);
              k.box(PLASTER, end, y + 0.98, 0.25, 0.77, 0.54, 0.45);
              for (const dy of [1.1, 1.24, 1.38]) k.box(sill, end, y + dy, 0.48, 0.63, 0.055, 0.02);
            }
          }
        }
        if (museum && (side === 1 || side === 2)) {
          const width = span * 0.53;
          k.at(((side === 1 ? 1 : -1) * (span - width)) / 2, 0, 0, 0, () => lobby(k, width, true));
          if (side === 1) {
            slab(k, PLASTER, 4.7, 0, 0.22, 5.74, 3.12, 0.47);
            nameplate(k, '許士芬地質博物館', 4.65, 1.62, 0.47, 4.61);
            nameplate(k, '厲樹雄科學館', -4.67, 3.52, 0.035, 5.12);
            slab(k, steel, 1.32, 5.14, 0.62, 3.46, 0.14, 1.34);
          }
        } else if (!museum && (side === 0 || side === 1)) {
          const width = side === 0 ? 18 : 11.2;
          const x = ((side === 0 ? 1 : -1) * (span - width)) / 2;
          k.at(x, 0, 0, 0, () => lobby(k, width, false));
          if (!side) {
            nameplate(k, '譚榮芬創科翼', 5.7, 3.43, 0.345, 7.54);
            nameplate(k, '許愛周科學館', -9.12, 3.54, 0.045, 6.24);
            // The member entrance has a recessed dark panel and two narrow pull bars.
            slab(k, sill, 9.62, 0, 0.16, 3.43, 3.13, 0.36);
            k.box(glazing, 9.62, 0.06, 0.36, 3.29, 3.02, 0.07, 'tbnew');
            for (const xx of [9.45, 9.79]) k.box(steel, xx, 0.73, 0.43, 0.06, 1.24, 0.09);
          }
        } else {
          k.box(glazing, 0, 1.72, 0.035, span - 3.1, 2.76, 0.09, 'tbnew');
        }
      }),
    );
  }
}

/** The two Lands footprints are slightly oblique. Align the compressed
 * frontages to the existing level paving and leave the western path open. */
export const scienceSites = [
  { name: 'Hui Oi Chow Science Building', surveyId: '3223115988T20050430', x: -6.8, y: 60.07, z: 48.2 },
  { name: 'James Hsioung Lee Science Building', surveyId: '3220415967T20050430', x: -21.7, y: 60.07, z: 65.8 },
] as const;

export function buildScience(k: GeometryBuilder) {
  const ground = k.ground;
  k.ground = groundY;
  for (const site of scienceSites)
    k.at(site.x, site.y, site.z, 0, () => lab(k, site.name === 'James Hsioung Lee Science Building'));
  // The lab doors open onto a common court. Along the east face of James Lee
  // the path continues south to Sun Yat-sen Place at the same level.
  const paving: Style = { mat: 'paver', c: [0.9, 0.95, 0.98] };
  function pave(left: number, right: number, front: number, back: number) {
    slab(k, paving, (left + right) / 2, 55.7, (front + back) / 2, right - left, 4.37, back - front);
  }
  pave(-30.5, -12.9, 56.1, 58.15);
  pave(-12.9, 1.7, 55.9, 76);
  pave(1.7, 8, 55.9, 61.6);
  pave(-30.5, -12.9, 73.45, 76);
  k.at(-25.6, 60.07, 56.1, Math.PI, () => approach(k, 0, 4.2, 5.1, false, { landing: 0, depth: 1.4, paving: 56.07 }));
  addLight(2.6, 57, 10, '#fff7e9', 0.64);
  addLight(-11, 65, 8, '#fff3d7', 0.42);
  secondWing(k);
  k.ground = ground;
}

function secondWing(k: GeometryBuilder) {
  // A continuous verandah above the cutting keeps the building accessible
  // from the Lily Pond to the west and the shared Shaw landing to the east.
  slab(k, STONE, 19.3, 67, 57.9, 22.6, 0.4, 7.4);
  slab(k, STONE, 29.45, 67, 62.05, 2.3, 0.4, 0.9);
  for (const x of [8.65, 14, 21.2, 28.85]) {
    slab(k, tile, x, 55.5, 55.22, 1.06, 11.5, 1.1);
  }
  slab(k, STONE, 8.085, 55.5, 59.74, 0.17, 11.5, 2.94);
  k.at(8, 67.4, 59.74, -Math.PI / 2, () =>
    approach(k, 0, 2.94, 12.5, false, { landing: 0, depth: 3.6, paving: 60.07 }),
  );
  // Leave an opening at the head of each flight. Protect the exposed
  // return beside the library stairs as well as the long northern edge.
  for (const [x, z, length, turn] of [
    [8.13, 54.33, 22.35, 0],
    [8.13, 54.33, 3.84, -Math.PI / 2],
    [8.13, 61.43, 0.69, 0],
    [30.48, 54.33, 6.87, -Math.PI / 2],
  ])
    k.at(x, 67.4, z, turn, () => {
      const n = Math.ceil(length / 1.68);
      for (let i = 0; i <= n; i++) k.box(IRON, (length * i) / n, 0, 0, 0.061, 1.04, 0.061);
      for (const h of [0.37, 1.01]) k.box(IRON, length / 2, h, 0, length, 0.06, 0.08);
      railing(k.world(0, 0, 0), k.world(length, 0, 0));
    });
  k.at(15, 67.4, 61.6, Math.PI, () => {
    // The exhibition decal covers the left panes under a long silver
    // soffit, with the glazed double doors on its right.
    slab(k, steel, 0, 0, 0.35, 12.2, 4.68, 0.64);
    k.box(glazing, 0, 0, 0.7, 10.83, 3.42, 0.1, 'tbnew');
    for (let i = -4; i <= 4; i++) k.box(steel, i * 1.3, 0, 0.8, 0.078, 3.45, 0.14);
    for (const x of [-4.7, 4.7]) slab(k, PLASTER, x, 0, 1.17, 2.8, 3.4, 1.03);
    for (const [i, tint] of ['#ede9a7', '#8ba99a', '#95b56d', '#72588f'].entries()) {
      const x = -2.92 + i * 1.01;
      k.box(paint('#dddcb8', 0.52, 0, 0.16), x, 0.12, 0.9, 0.98, 2.38, 0.08, 'tbnew');
      k.box(paint(tint, 0.48, 0, 0.22), x, 2.5, 0.9, 0.98, 0.84, 0.08, 'tbnew');
    }
    nameplate(k, '譚榮芬創科翼二期', -1.34, 1.57, 0.955, 3.18);
    slab(k, steel, 0, 3.4, 2.6, 12.36, 0.18, 4.15);
    k.box(frost, 0, 3.58, 0.82, 11.86, 1.06, 0.19);
    for (let x = -5.8; x < 6; x += 1.24) k.box(PLASTER, x, 3.23, 2.81, 0.15, 0.17, 3.58);
    k.box({ mat: 'neon', c: hex('#eee8c8'), a: [0, 0, 1, 0] }, 0, 3.18, 2.79, 10.72, 0.05, 0.13);
    k.box(sill, -5.19, 0.33, 1.72, 1.19, 2.12, 0.09);
    for (const h of [0.8, 1.12, 1.44, 1.76, 2.08]) k.box(frost, -5.19, h, 1.77, 0.93, 0.087, 0.01);
  });
  // A free-standing diagram of the coloured campus zones at the way in.
  k.at(11.62, 67.4, 57.65, Math.PI * 0.67, () => {
    for (const side of [-1, 1]) slab(k, PLASTER, side * 1.03, 0, 0, 0.08, 2.31, 0.09);
    slab(k, PLASTER, 0, 0.68, 0, 2, 1.59, 0.11);
    nameplate(k, '香港大學校園', 0, 1.85, 0.06, 1.84);
    for (const [i, tint] of ['#d7a034', '#ce6771', '#2f8c96', '#9ba347'].entries())
      for (let j = 0; j <= 3; j++) {
        k.box(
          paint(tint),
          -0.68 + i * 0.4 + j * 0.044,
          0.8 + j * 0.21,
          0.06,
          0.33 - 0.047 * ((i + j) % 3),
          0.19,
          0.018,
          'tbnew',
        );
      }
  });
  addLight(15, 58.6, 9, '#ffebcd', 0.48);
}
