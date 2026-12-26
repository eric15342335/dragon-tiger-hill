/**
 * Western Barracks / Bonham Towers 西區軍營（般含閣）, 88 Bonham Road.
 * Directly opposite King's College across Bonham Road (-Z faces Bonham Road).
 * Lands Department footprints:
 *   podium 3249916107P20050620 (base 53.2, top 59.1, 2 storeys)
 *   tower  3249016114T20050430 (base 59.1, top 135.1, 24 storeys)
 * Colours and articulation follow Wikimedia Commons photos of 88 Bonham Road:
 * white structural concrete grid, deep forest-green tiled spandrels,
 * projecting balcony stacks with coral-red slab edges, and a two-storey white
 * carpark podium with diagonal ramp vents and a street-level security gate.
 */
import type { GeometryBuilder, Style } from '../../core/geometry/geometry-builder';
import { hex } from '../../core/geometry/geometry-builder';
import { solid, triQuad } from '../colliders';
import { IRON, paint } from './arch';
import type { Footprint } from './city';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const WHITE_CON = paint('#ebeae4', 0.78, 0.04);
const PODIUM_CON = paint('#e3e2dc', 0.82, 0.03);
const GREEN_SPANDREL = paint('#1f5240', 0.72, 0.06);
const DARK_VENT = paint('#1d2424', 0.88, 0.08);
const RED_TRIM = paint('#c85240', 0.65, 0.08);
const RAIL_GREY = paint('#c4c8c5', 0.5, 0.45);
const PLAY_FLOOR = paint('#6e3b36', 0.86, 0.02);
const DECK_TILE = paint('#b9b4a7', 0.84, 0.02);
const SLIDE_BLUE = paint('#38749e', 0.45, 0.15);
const SENTRY_GLASS: Style = { mat: 'prop', c: hex('#2a4248'), a: [0.22, 0.35, 0, 0] };
const ROOF_CON = paint('#d4d3cd', 0.85, 0.03);

const PODIUM_W = 21.8;
const PODIUM_D = 20.6;
const PODIUM_TOP = 5.9;
const FLOORS = 24;
const FLOOR_H = 3.05;
const TOWER_BODY_H = FLOORS * FLOOR_H; // 73.2 m
const TOWER_TOP = PODIUM_TOP + TOWER_BODY_H; // 79.1 m
const TOTAL_H = 81.9; // 5.9 + 76.0

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}

function balconyStack(
  k: GeometryBuilder,
  x: number,
  z: number,
  w: number,
  d: number,
  outAxis: 'z-' | 'z+' | 'x+' | 'x-',
) {
  // One solid vertical column backs the entire balcony stack so characters and camera never clip behind rails.
  solid(k, x, PODIUM_TOP, z, w, TOWER_BODY_H, d);
  const edgeW = outAxis === 'z-' || outAxis === 'z+' ? w + 0.08 : 0.12;
  const edgeD = outAxis === 'z-' || outAxis === 'z+' ? 0.12 : d + 0.08;
  const edgeX = outAxis === 'x+' ? x + w / 2 - 0.03 : outAxis === 'x-' ? x - w / 2 + 0.03 : x;
  const edgeZ = outAxis === 'z+' ? z + d / 2 - 0.03 : outAxis === 'z-' ? z - d / 2 + 0.03 : z;
  const barCount = Math.max(2, Math.floor((outAxis === 'z-' || outAxis === 'z+' ? w : d) / 0.65));

  for (let f = 0; f < FLOORS; f++) {
    const y = PODIUM_TOP + f * FLOOR_H;
    // White balcony deck slab + signature coral-red front edge trim.
    k.box(WHITE_CON, x, y, z, w, 0.24, d);
    k.box(RED_TRIM, edgeX, y + 0.03, edgeZ, edgeW, 0.18, edgeD);
    // Side solid privacy cheeks.
    if (outAxis === 'z-' || outAxis === 'z+') {
      for (const side of [-1, 1]) k.box(WHITE_CON, x + side * (w / 2 - 0.08), y + 0.24, z, 0.16, 1.05, d);
      k.box(RAIL_GREY, edgeX, y + 1.24, edgeZ, w, 0.07, 0.08);
      for (let i = 0; i <= barCount; i++) {
        const bx = x - w / 2 + 0.2 + ((w - 0.4) * i) / barCount;
        k.box(RAIL_GREY, bx, y + 0.24, edgeZ, 0.04, 1.0, 0.04);
      }
    } else {
      for (const side of [-1, 1]) k.box(WHITE_CON, x, y + 0.24, z + side * (d / 2 - 0.08), w, 1.05, 0.16);
      k.box(RAIL_GREY, edgeX, y + 1.24, edgeZ, 0.08, 0.07, d);
      for (let i = 0; i <= barCount; i++) {
        const bz = z - d / 2 + 0.2 + ((d - 0.4) * i) / barCount;
        k.box(RAIL_GREY, edgeX, y + 0.24, bz, 0.04, 1.0, 0.04);
      }
    }
  }
}

function dressGridFace(k: GeometryBuilder, w: number, bays: number, seed: number) {
  const cw = w / bays;
  const wall = fac(hex('#1e5240'), seed, 0.48, 0, cw, FLOOR_H, Math.min(2.1, cw - 0.72), 1.48);
  // Window/spandrel panel offset proud of solid core by 0.04 m to prevent z-fighting.
  k.box(wall, 0, PODIUM_TOP, 0.06, w - 0.1, TOWER_BODY_H, 0.08, 'tbnew');
  // Projecting white horizontal floor slab bands.
  for (let f = 0; f <= FLOORS; f++) {
    const y = PODIUM_TOP + f * FLOOR_H;
    k.box(WHITE_CON, 0, y - 0.12, 0.11, w + 0.18, 0.24, 0.18);
  }
  // Projecting white vertical structural piers framing each bay.
  for (let i = 0; i <= bays; i++) {
    const px = -w / 2 + i * cw;
    const thick = i === 0 || i === bays ? 0.46 : 0.3;
    k.box(WHITE_CON, px, PODIUM_TOP, 0.11, thick, TOWER_BODY_H + 0.12, 0.22);
  }
}

function podium(k: GeometryBuilder) {
  // Full solid podium core down to y = -6 so sloped terrain never leaves a gap underneath.
  // Align deck tile top exactly with PODIUM_TOP collider height (zero uneven floor offset).
  k.box(PODIUM_CON, 0, -6, 0, PODIUM_W, PODIUM_TOP + 5.92, PODIUM_D);
  k.box(DECK_TILE, 0, PODIUM_TOP - 0.08, 0, PODIUM_W, 0.08, PODIUM_D);
  solid(k, 0, -6, 0, PODIUM_W, PODIUM_TOP + 6, PODIUM_D);

  // West retaining cheek wall bridging up to the Tang Chi Ngong terrace behind x ≈ 141,
  // and south retaining terrace wall cleanly retaining the hillside behind the podium.
  k.box({ mat: 'rubble' }, -13.125, -6, 0.9, 6.15, 19.3, 18.8);
  k.box(ROOF_CON, -13.125, 13.3, 0.9, 6.15, 0.2, 18.8);
  solid(k, -13.125, -6, 0.9, 6.15, 19.5, 18.8);
  k.box({ mat: 'rubble' }, 4.0, -6, 13.9, 32.0, 18.6, 7.2);
  k.box(ROOF_CON, 4.0, 12.6, 13.9, 32.0, 0.2, 7.2);
  solid(k, 4.0, -6, 13.9, 32.0, 18.8, 7.2);

  // Front (-Z) Bonham Road facade: horizontal carpark vents, sloped ramp recess, vehicle gate, sentry booth & sign.
  k.at(0, 0, -PODIUM_D / 2, Math.PI, () => {
    // Upper carpark ventilation band cleanly on the right above the vehicle gate & sentry booth.
    k.box(DARK_VENT, 3.9, 3.3, 0.05, 10.2, 1.1, 0.1);
    for (let i = 0; i < 4; i++) k.box(PODIUM_CON, 3.9, 3.45 + i * 0.26, 0.12, 10.2, 0.06, 0.05);
    // Signature diagonal carpark ramp band cleanly on the left side (no overlap with louvers).
    k.quad(DARK_VENT, [-9.4, 1.9, 0.08], [-1.8, 4.1, 0.08], [-1.8, 4.65, 0.08], [-9.4, 2.45, 0.08]);
    // Ground-floor dark vehicle portal + iron gate bars.
    k.box(DARK_VENT, 5.8, -0.5, 0.06, 6.2, 3.2, 0.12);
    for (let i = -8; i <= 8; i++) k.box(IRON, 5.8 + i * 0.34, -0.4, 0.14, 0.045, 2.9, 0.05);
    for (const y of [0.6, 1.7, 2.5]) k.box(IRON, 5.8, y, 0.14, 5.9, 0.06, 0.055);
    // Projecting lintel canopy over vehicle entrance.
    block(k, WHITE_CON, 5.8, 2.65, 0.45, 6.9, 0.35, 0.9);
    // Small white PLA sentry booth beside the entrance gate.
    block(k, WHITE_CON, 1.65, -0.5, 0.65, 1.65, 2.85, 1.3);
    k.box(SENTRY_GLASS, 1.65, 1.25, 1.32, 1.25, 0.95, 0.06);
    block(k, ROOF_CON, 1.65, 2.35, 0.72, 1.95, 0.18, 1.55);
    // Wall plaque: 西區軍營 WESTERN BARRACKS.
    const sign = HORIZONTAL.findIndex((s) => s.zh === '西區軍營');
    if (sign >= 0) {
      k.box(IRON, -3.6, 1.35, 0.08, 3.4, 0.92, 0.12);
      k.quad(
        { mat: 'sign', a: [0, 0, 0.55, 0] },
        [-5.22, 1.43, 0.16],
        [-1.98, 1.43, 0.16],
        [-1.98, 2.19, 0.16],
        [-5.22, 2.19, 0.16],
        signUV('h', sign),
      );
    }
    // Lower side vent grille raised clear of the sloping corner lawn.
    k.box(DARK_VENT, -7.6, 1.05, 0.05, 3.2, 0.75, 0.09);
  });

  // East (+X) podium facade vents.
  k.at(PODIUM_W / 2, 0, 0, Math.PI / 2, () => {
    k.box(DARK_VENT, 0, 3.1, 0.05, 14.0, 1.15, 0.1);
    k.box(DARK_VENT, -3.2, 0.7, 0.05, 6.2, 1.0, 0.1);
    k.box(DARK_VENT, 4.8, 0.7, 0.05, 4.4, 1.0, 0.1);
  });

  // Solid podium perimeter parapets (h = 1.05 m, thick 0.36 m) + mesh-fence steel posts.
  const para = (x: number, z: number, w: number, d: number) => block(k, WHITE_CON, x, PODIUM_TOP, z, w, 1.05, d);
  para(0, -PODIUM_D / 2 + 0.18, PODIUM_W, 0.36);
  para(0, PODIUM_D / 2 - 0.18, PODIUM_W, 0.36);
  para(-PODIUM_W / 2 + 0.18, 0, 0.36, PODIUM_D - 0.72);
  para(PODIUM_W / 2 - 0.18, 0, 0.36, PODIUM_D - 0.72);
  // Thin security fence posts along front & east podium deck edge.
  for (let x = -PODIUM_W / 2 + 0.6; x <= PODIUM_W / 2 - 0.6; x += 2.2) {
    k.box(IRON, x, PODIUM_TOP + 1.05, -PODIUM_D / 2 + 0.18, 0.06, 1.15, 0.06);
  }
  k.box(IRON, 0, PODIUM_TOP + 2.15, -PODIUM_D / 2 + 0.18, PODIUM_W - 0.8, 0.05, 0.05);

  // NE open deck playground surface (2 cm proud of PODIUM_TOP collider) + solid slide/frame.
  k.box(PLAY_FLOOR, 4.8, PODIUM_TOP, -3.5, 9.2, 0.02, 8.8);
  block(k, SLIDE_BLUE, 3.6, PODIUM_TOP, -4.6, 1.2, 1.5, 1.2);
  k.sheet(
    SLIDE_BLUE,
    [3.0, PODIUM_TOP + 1.4, -4.0],
    [4.2, PODIUM_TOP + 1.4, -4.0],
    [4.2, PODIUM_TOP + 0.04, -1.7],
    [3.0, PODIUM_TOP + 0.04, -1.7],
  );
  triQuad(
    k.world(3.0, PODIUM_TOP + 1.4, -4.0),
    k.world(4.2, PODIUM_TOP + 1.4, -4.0),
    k.world(4.2, PODIUM_TOP + 0.04, -1.7),
    k.world(3.0, PODIUM_TOP + 0.04, -1.7),
  );
  // Compact green awning shelter on the west edge of the deck.
  k.box(GREEN_SPANDREL, -1.6, PODIUM_TOP, -7.8, 4.2, 0.02, 2.6);
  for (const sx of [-3.5, 0.3]) {
    for (const sz of [-8.9, -6.7]) block(k, IRON, sx, PODIUM_TOP, sz, 0.1, 2.47, 0.1);
  }
  block(k, GREEN_SPANDREL, -1.6, PODIUM_TOP + 2.47, -7.8, 4.4, 0.18, 2.8);
}

function tower(k: GeometryBuilder) {
  // Two cleanly abutting non-overlapping solid L-wing volumes (zero coplanar overlap).
  // South Wing: x in [-10.0, 9.8], z in [2.8, 9.4] -> w = 19.8, d = 6.6, centre (-0.1, 6.1)
  // West Wing:  x in [-10.0, -3.4], z in [-8.6, 2.8] -> w = 6.6, d = 11.4, centre (-6.7, -2.9)
  block(k, GREEN_SPANDREL, -0.1, PODIUM_TOP, 6.1, 19.8, TOWER_BODY_H, 6.6);
  block(k, GREEN_SPANDREL, -6.7, PODIUM_TOP, -2.9, 6.6, TOWER_BODY_H, 11.4);

  // Dress each outward face with crisp white grid piers/slabs and green window bays.
  // South Wing front (courtyard / Bonham side, -Z facing north at z = 2.8, from x = -3.4 to 9.8 -> w = 13.2)
  k.at(3.2, 0, 2.8, Math.PI, () => dressGridFace(k, 13.2, 4, 0.19));
  // South Wing rear (+Z at z = 9.4, full w = 19.8)
  k.at(-0.1, 0, 9.4, 0, () => dressGridFace(k, 19.8, 6, 0.37));
  // South Wing east end (+X at x = 9.8, d = 6.6)
  k.at(9.8, 0, 6.1, Math.PI / 2, () => dressGridFace(k, 6.6, 2, 0.51));
  // West Wing east face (courtyard / Bonham side, +X at x = -3.4, d = 11.4)
  k.at(-3.4, 0, -2.9, Math.PI / 2, () => dressGridFace(k, 11.4, 4, 0.63));
  // West Wing north end facing Bonham Road (-Z at z = -8.6, w = 6.6)
  k.at(-6.7, 0, -8.6, Math.PI, () => dressGridFace(k, 6.6, 2, 0.77));
  // Combined west end wall (-X at x = -10.0, full depth from -8.6 to 9.4 -> d = 18.0)
  k.at(-10.0, 0, 0.4, -Math.PI / 2, () => dressGridFace(k, 18.0, 5, 0.89));

  // Signature projecting balcony stacks with coral-red slab edges.
  balconyStack(k, -0.3, 2.35, 3.0, 0.9, 'z-');
  balconyStack(k, 5.4, 2.35, 3.0, 0.9, 'z-');
  balconyStack(k, -2.95, -0.9, 0.9, 2.9, 'x+');
  balconyStack(k, -2.95, -6.1, 0.9, 2.9, 'x+');

  // Solid roof parapets and stepped penthouse / mechanical plant rooms (y = 79.1 .. 81.9).
  block(k, WHITE_CON, -0.1, TOWER_TOP, 6.1, 20.1, 0.95, 6.9);
  block(k, WHITE_CON, -6.7, TOWER_TOP, -2.9, 6.9, 0.95, 11.4);
  block(k, ROOF_CON, -6.6, TOWER_TOP + 0.95, 5.4, 5.2, TOTAL_H - TOWER_TOP - 0.95, 4.8);
  block(k, ROOF_CON, 4.5, TOWER_TOP + 0.95, 6.0, 4.8, TOTAL_H - TOWER_TOP - 0.95, 4.2);
  block(k, GREEN_SPANDREL, -6.7, TOWER_TOP + 0.95, -4.5, 4.6, 1.85, 5.6);
  // White rooftop parapet rail framing penthouse band.
  for (const x of [-9.9, 9.7]) k.box(RAIL_GREY, x, TOWER_TOP + 0.95, 6.1, 0.08, 0.75, 6.7);
  k.box(RAIL_GREY, -6.7, TOWER_TOP + 0.95, -8.45, 6.7, 0.75, 0.08);
}

export function westernBarracks(k: GeometryBuilder, footprints: Footprint[]) {
  k.at(154.5, 41.8, -16.2, -0.19, () => {
    podium(k);
    tower(k);
    const [px, , pz] = k.world(0, 0, 0);
    footprints.push({
      x: px,
      z: pz,
      ry: -0.19,
      w: PODIUM_W,
      d: PODIUM_D,
      h: PODIUM_TOP,
      surveyId: '3249916107P20050620',
    });
    const [tx, , tz] = k.world(-3.4, 0, 1.8);
    footprints.push({ x: tx, z: tz, ry: -0.19, w: 19.8, d: 18.0, h: TOTAL_H, surveyId: '3249016114T20050430' });
  });
}
