/** HKU beyond the Main Building, plus Pinewood Battery on the hill and the cargo pier on the water. */
import {
  CylinderGeometry,
  ExtrudeGeometry,
  LatheGeometry,
  Matrix4,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';

import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { rng } from '../../core/rng';
import { addLight } from '../atmosphere/lightmap';
import { railing, ramp, roundPost, solid, triFan, triQuad, triShape } from '../colliders';
import { groundY, SEA_Y } from '../layout';
import { standLamp } from '../streets/lamps';
import {
  balustrade,
  BRICK,
  column,
  CONCRETE,
  cornice,
  IRON,
  modern,
  move,
  paint,
  PLASTER,
  sash,
  steps,
  STONE,
} from './arch';
import { buildCampusAccess, tsuiEntrance } from './campus-access';
import { centennialEntrances, centennialSites, SHAW, shawPoint } from './campus-centennial';
import { buildEastCampus } from './campus-east';
import { buildHillside } from './campus-hillside';
import { buildMengWah } from './campus-meng-wah';
import { buildScience } from './campus-science';
import { buildEngineering } from './engineering';
import { fac } from './facade';
import { mainBuilding } from './main-building';
import { COURT, GALLERY, HHY, MAIN, MAIN_PLAN, MUSEUM } from './main-levels';
import { mainLibrary } from './main-library';
import { signUV } from './signs';

/** World positions other systems need: spawn points, objectives, lifts. */
export const SPOTS = {
  forecourt: COURT,
  // Leave room for two people to stand beside the pool rather than in it.
  courtyard: { x: MAIN.x + MAIN_PLAN * 15.8, y: GALLERY, z: MAIN.z + MAIN_PLAN * 19.1 },
  lilyPond: { x: 14, y: 60, z: 88 },
  liftBase: { x: -204, y: 56.07, z: 9.2 },
  liftApproach: { x: -204, y: 56.07, z: 7.4 },
  liftRoof: shawPoint(0, 105.14, -14),
  farm: shawPoint(0, 105.02, 7),
  mtr: { x: -58, y: 56, z: -22 },
  mtrSaiYingPun: { x: 405, y: 7.6, z: -230 },
  mtrPier: { x: 12, y: 3.8, z: -324 },
  stone: { x: -79, y: 162, z: 399 },
  pier: { x: 62, y: 3.2, z: -332 },
  museum: { ...MUSEUM, z: MUSEUM.z - 13 },
} as const;

const glassPane = (c: string, alpha: number, glow = 0): Style => ({ mat: 'glass', c: hex(c), a: [alpha, 0, glow, 0] });
const at = (k: GeometryBuilder, x: number, y: number, z: number) => k.world(x, y, z);
function pool(k: GeometryBuilder, x: number, z: number, r: number, color: string, power = 0.8) {
  const p = at(k, x, 0, z);
  addLight(p[0], p[2], r, color, power);
}

function globePost(t: GeometryBuilder) {
  t.add(IRON, new CylinderGeometry(0.05, 0.09, 3.4, 8), move(0, 1.7, 0));
  t.add(IRON, new CylinderGeometry(0.16, 0.2, 0.4, 8), move(0, 0.2, 0));
}
/** Black iron campus lamp with a warm globe. */
function globeLamp(k: GeometryBuilder, x: number, y: number, z: number, warm = '#ffc078') {
  const globe = (t: GeometryBuilder) => {
    t.add({ mat: 'neon', c: hex(warm), a: [0, 0, 5.5, 0] }, new SphereGeometry(0.24, 10, 8), move(0, 3.6, 0));
  };
  const douse = addLight(x, z, 12, warm, 0.85, undefined, y + 3.6);
  standLamp(k, `globe ${warm}`, 3.4, globePost, globe, douse, [x, y, z, 0]);
}

function hungHingYing(k: GeometryBuilder) {
  // One storey on the forecourt side. The retaining wall faces Bonham Road,
  // a full storey below the entrance. Keep the roof parapets solid.
  k.at(HHY.x, HHY.y, HHY.z, 0, () => {
    k.m.scale(new Vector3(0.8, 1, 1));
    k.box({ mat: 'rubble' }, 0, -13, 0, 27, 13.25, 7, 'b');
    k.box(BRICK, 0, 0.25, 0, 27, 4.85, 7, 'b');
    solid(k, 0, -13, 0, 27, 18.1, 7);
    for (const s of [-1, 1]) {
      for (const x of [6.5, 9.3, 12.1]) sash(k, s * x, 1.1, 3.5, 1.25, 2.5, x + s);
      k.at(s * 9.2, 0, 0, 0, () => {
        cornice(k, -4.3, 4.3, 4.4, 3.5, 0.8);
        balustrade(k, -4.3, 4.3, 5.1, 3.5, 0.58);
      });
      k.at(0, 0, 0, (s * Math.PI) / 2, () => {
        for (const x of [-1.5, 1.5]) sash(k, x, 1.1, 13.5, 1.25, 2.5, x);
      });
    }
    k.at(0, 0, 0, Math.PI, () => {
      for (let x = -12; x <= 12; x += 3) sash(k, x, 1.1, 3.5, 1.3, 2.6, x);
      cornice(k, -13.5, 13.5, 4.4, 3.5, 0.8);
    });

    // Pale drum, shallow cap, and the barrel-vaulted entrance opposite Main.
    k.add(PLASTER, new CylinderGeometry(4.2, 4.2, 2.2, 24), move(0, 6.1, 0));
    k.add(PLASTER, new CylinderGeometry(4.5, 4.4, 0.36, 24), move(0, 7.2, 0));
    roundPost(k, 0, 5, 0, 4.4, 2.38);
    const dome = new SphereGeometry(4.38, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const above = new Matrix4().makeScale(1, 0.59, 1).setPosition(0, 7.35, 0);
    k.add(paint('#fff0dc', 0.7), dome, above);
    triShape(k, dome, above);
    k.box(PLASTER, 0, 0, 2.8, 9.6, 5.32, 3.6);
    solid(k, 0, 0, 2.8, 9.6, 5.32, 3.6);
    k.box(paint('#452618'), 0, 0.16, 4.65, 2.1, 3.35, 0.16);
    k.box(STONE, 0, 0.02, 5.1, 4.2, 0.16, 1.4);
    solid(k, 0, 0.02, 5.1, 4.2, 0.16, 1.4);
    for (const s of [-1, 1]) {
      k.box(BRICK, s * 2.48, 0, 4.55, 0.85, 4.2, 0.6);
      column(k, s * 1.78, 0.18, 5.24, 3.94, 0.29);
    }
    const arch = new Shape();
    arch.absarc(0, 0, 2.26, 0, Math.PI, false);
    arch.absarc(0, 0, 1.98, Math.PI, 0, true);
    const vault = new ExtrudeGeometry(arch, { depth: 2.25, bevelEnabled: false, curveSegments: 10 });
    const over = new Matrix4().makeScale(1, 0.5, 1).setPosition(0, 4.06, 3.58);
    k.add(PLASTER, vault, over);
    triShape(k, vault, over);
    // Light the recessed doorway without washing out the moon shadows across the forecourt.
    pool(k, 0, 5, 3.8, '#ffbd86', 0.18);
  });
}

/** Two storeys of red brick over the pale basement, three bays per face. */
function museum(k: GeometryBuilder) {
  k.at(MUSEUM.x, MUSEUM.y, MUSEUM.z, Math.PI, () => {
    k.box(BRICK, 0, 0, 0, 24, 12.4, 8, 'b');
    solid(k, 0, 0, 0, 24, 12.4, 8);
    for (const side of [-1, 0, 1]) {
      const angle = side * 0.48;
      // Meet on the outside corners. A single flat rear wall joins all three faces.
      k.at(side * 4.5 * (1 + Math.cos(angle)), 0, 10 - 4.5 * Math.abs(Math.sin(angle)), angle, () => {
        k.box(BRICK, 0, 0, -3.1, 9, 12.4, 6.2, 'b');
        k.box(STONE, 0, 0, -3.02, 9, 3.8, 6.2, 'b');
        solid(k, 0, 0, -3.1, 9, 12.4, 6.2);
        for (const x of [-3, 0, 3]) {
          if (side || x) sash(k, x, 0.95, 0.09, 0.8, 1.85, x + side);
          sash(k, x, 4.32, 0, 1.43, 2.7, x + side, !x, STONE);
          sash(k, x, 8.89, 0, 1.43, 2.35, x + side + 0.9, false, STONE);
          // The tall museum sashes are divided into small panes.
          for (const [y, height] of [
            [4.32, 2.7],
            [8.89, 2.35],
          ]) {
            for (const dx of [-0.36, 0.36]) k.box(IRON, x + dx, y, 0.078, 0.034, height, 0.04);
            for (let i = 1; i < 5; i++) k.box(IRON, x, y + (height * i) / 5, 0.083, 1.43, 0.04, 0.04);
          }
        }
        for (const x of [-4.5, -1.5, 1.5, 4.5]) k.box(STONE, x, 3.76, 0.06, 0.46, 8.4, 0.16);
        cornice(k, -4.5, 4.5, 3.67, 0, 0.5);
        cornice(k, -4.5, 4.5, 11.98, 0, 0.82);
      });
    }
    k.box(paint('#452718'), 0, 0, 10.12, 2.1, 2.5, 0.12);
    const pediment = new Shape([new Vector2(-4.8, 0), new Vector2(4.8, 0), new Vector2(0, 1.65)]);
    k.add(STONE, new ExtrudeGeometry(pediment, { depth: 0.55, bevelEnabled: false }), move(0, 12.56, 9.85));
    for (const [from, to] of [
      [-4.8, 0],
      [0, 4.8],
    ]) {
      const [y0, y1] = [12.56 + 1.65 * (1 - Math.abs(from) / 4.8), 12.56 + 1.65 * (1 - Math.abs(to) / 4.8)];
      triQuad(k.world(from, y0, 10.4), k.world(to, y1, 10.4), k.world(to, y1, 9.85), k.world(from, y0, 9.85));
    }
    k.quad(
      { mat: 'sign', a: [0, 0, 0.7, 0] },
      [-2, 2.6, 10.21],
      [2, 2.6, 10.21],
      [2, 3.5, 10.21],
      [-2, 3.5, 10.21],
      signUV('p', 7),
    );
    pool(k, 0, 11, 13, '#ffbf74');
  });
  tsuiEntrance(k);
}

function modernBlocks(k: GeometryBuilder) {
  // Kadoorie Biological Sciences Building: a glass block with a round stair core.
  k.at(-44, 56, 2, -Math.PI / 2, () => {
    modern(k, { w: 38, d: 19, h: 51, wall: hex('#799794'), cell: [2.5, 3.9, 2.4, 3.7], seed: 0.37, fins: 'v' });
    k.add(CONCRETE, new CylinderGeometry(4.2, 4.2, 52, 16), move(0, 26, 9.5));
    roundPost(k, 0, 0, 9.5, 4.2, 52);
    for (let i = 0; i < 13; i++)
      k.add(paint('#557677', 0.4, 0.22), new CylinderGeometry(4.24, 4.24, 2.4, 16), move(0, 2 + 4 * i, 9.5));
  });

  // The deep white grid of Knowles and the taller horizontal bands of K.K. Leung.
  k.at(39, 59, 18, 0, () => {
    modern(k, {
      w: 26,
      d: 30,
      h: 49,
      wall: hex('#f3f2ec'),
      cell: [2, 4.5, 1.7, 3.4],
      seed: 0.45,
      fins: 'v',
      pilotis: 4,
    });
    for (let y = 4; y < 49; y += 4.5) k.box(PLASTER, 0, y, 0, 27.2, 0.34, 31.2);
  });
  k.at(75, 59, 20, 0, () => {
    modern(k, { w: 22, d: 20, h: 68, wall: hex('#778b99'), cell: [2, 4, 1.95, 3.92], seed: 0.21, fins: 'h' });
    for (const side of [-1, 1]) {
      k.box(PLASTER, side * 10.45, 0, 0, 1.3, 70, 22);
      solid(k, side * 10.4, 0, 0, 1.2, 70, 22);
    }
    for (let y = 0; y < 68; y += 4) k.box(PLASTER, 0, y, 0, 22.1, 1.16, 20.34);
  });
  k.at(-22, 60, 118, 0, () =>
    modern(k, {
      w: 56,
      d: 17,
      h: 33,
      wall: hex('#d9d4c8'),
      cell: [2.8, 3.3, 2.3, 1.7],
      seed: 0.61,
      fins: 'h',
      pilotis: 4,
    }),
  );
}

const green = (shade: number): Style => ({
  mat: 'leaf',
  c: [0.55 * shade, 0.9 * shade, 0.42 * shade],
  a: [0.05, 0, 0, 0],
});

/** What Kit's ventilation drawings turned into: planters under pink lamps, fed by a run of ducting. */
function rooftopFarm(k: GeometryBuilder) {
  const y = 105.02;
  const tray = paint('#22282a', 0.7);
  const duct = paint('#b9c0c2', 0.35, 0.8);
  const lamp: Style = { mat: 'neon', c: hex('#ff5fd2'), a: [0, 0, 5, 0] };
  for (const x of [-10, -4.5, 4.5, 10])
    for (const z of [-2, 4.5, 11, 17.5]) {
      // the tower's plant room stands here
      if (x > 3 && z < 10) continue;
      k.box(tray, x, y, z, 1.5, 0.75, 4.4);
      solid(k, x, y, z, 1.5, 0.95, 4.4);
      for (let q = 0; q < 6; q++) {
        const [px, pz] = [x + (q % 2 ? 0.36 : -0.36), z - 1.75 + q * 0.7];
        const h = 0.95 + ((q * 7 + Math.round((x - 213) * (z + 98))) % 5) * 0.07;
        for (let turn = 0; turn < 3; turn++)
          k.at(px, y + 0.7, pz, (turn * Math.PI) / 3 + q, () => {
            k.quad(
              // A trace of pink on the two leaves directly under the first lamp.
              x === -4.5 && z === -2 && q === 2 && turn !== 0
                ? { ...green(1), c: [0.84, 0.76, 0.63] }
                : green(0.8 + turn * 0.12),
              [-0.42, 0, 0],
              [0.42, 0, 0],
              [0.36, h, 0.06],
              [-0.36, h, 0.06],
              [0.02, 0.02, 0.47, 0.98],
            );
          });
      }
      k.box(lamp, x, y + 2.5, z, 0.16, 0.07, 3.9);
      for (const s of [-1, 1]) k.box(IRON, x, y, z + s * 2.15, 0.07, 2.6, 0.07);
      k.box(IRON, x, y + 2.57, z, 0.07, 0.07, 4.4);
    }
  for (const x of [-7.2, 7.2]) {
    k.add(duct, new CylinderGeometry(0.32, 0.32, 24, 14).rotateX(Math.PI / 2), move(x, y + 3.1, 8));
    for (const z of [-2, 7, 16]) k.box(IRON, x, y, z, 0.1, 3, 0.1);
  }
  for (const [x, z, h] of [
    [0, 0, 1.5],
    [1.6, 0.3, 1.05],
    [-0.4, 9, 1.2],
    [1, 15, 1.7],
    [-1.2, 15.4, 1.1],
  ]) {
    k.box(paint('#8a6a42', 0.85), x, y, z, 1.4, h, 1.4);
    solid(k, x, y, z, 1.4, h, 1.4);
  }
}

function centennial(k: GeometryBuilder) {
  const terracotta = hex('#a9583a');
  // Keep the two lift levels open beneath the three towers. The split
  // support cores carry Shaw across the oblique C1 bridge and its stairs.
  for (const [i, t] of centennialSites.entries()) {
    k.at(t.x, 62.5, t.z, t.ry, () => {
      modern(k, {
        w: t.w,
        d: t.d,
        h: t.h,
        wall: i === 0 ? hex('#8f9a94') : hex('#a48f7d'),
        cell: [1.5, t.h / 9, 1.42, t.h / 9 - 0.72],
        seed: 0.8 + i * 0.05,
        fins: t.name === 'Jockey Club' ? 'h' : 'v',
        fin: t.name === 'Jockey Club' ? hex('#d9d9d4') : terracotta,
        lit: 0.62,
        ...(i === 0 ? { plant: { x: 6, z: 2.2, w: 7.2, d: 13 } } : {}),
      });
      k.box(CONCRETE, 0, -0.15, 0, t.w, 0.15, t.d, 't');
      const core = (x: number, z: number, w: number, d: number, depth: number) => {
        k.box(fac([0.5, 0.52, 0.5], 0.95, 0.76, 1, 2, 3.18, 1.94, 2.78), x, -depth, z, w, depth, d, 'tb');
        solid(k, x, -depth, z, w, depth, d);
      };
      switch (t.name) {
        case 'Shaw':
          // the western one stops short of the pavement of Pok Fu Lam Road
          core(-2.25, -19, 15, 12.5, 16);
          core(0, 19, 19.5, 12.5, 16);
          for (const z of [-10.8, 10.8])
            for (const x of [-10.5, 10.5]) {
              k.box(CONCRETE, x, -15, z, 0.82, 15, 0.82, 'tb');
              solid(k, x, -15, z, 0.82, 15, 0.82);
            }
          break;
        case 'Jockey Club':
          core(0, 1.43, 46.5, 8.52, 7.5);
          break;
        case 'Cheng Yu Tung':
          core(0, 3, 13.5, 9.1, 7.5);
          break;
        case 'Chi Wah':
          core(0, -3.5, 7.8, 9.3, 9);
          break;
      }
    });
  }
  // Learning commons podium. Its roof garden is between CYT and JC.
  k.box(fac([0.5, 0.52, 0.5], 0.95, 0.95, 1, 2, 3.1, 1.94, 2.96), -216.15, 56, 18, 121.7, 6.1, 8, 'tb');
  solid(k, -216.15, 56, 18, 121.7, 6.1, 8);
  k.box(CONCRETE, -216.6, 62.1, 18, 122.5, 0.4, 11);
  solid(k, -216.6, 62.1, 18, 122.5, 0.4, 11);
  k.box({ mat: 'terrain' }, -230, 62.4, 18, 16, 0.25, 8);
  solid(k, -230, 62.4, 18, 16, 0.25, 8);
  for (let x = -270; x <= -156; x += 9.5) addLight(x, 11, 9, '#fff0d2', 0.55);
  // Granite seats face the lawn between the podium paths.
  for (const x of [-235, -228]) {
    k.box(STONE, x, 62.65, 19, 3.6, 0.46, 1);
    solid(k, x, 62.65, 19, 3.6, 0.46, 1);
  }
  k.at(SHAW.x, 0, SHAW.z, SHAW.ry, () => {
    k.box(paint('#2f3a38', 0.8), 0, 105, -14, 14, 0.14, 12);
    for (const x of [-6.5, 6.5])
      k.box({ mat: 'neon', c: hex('#54ffd0'), a: [0, 0, 5, 0] }, x, 105.17, -14, 0.14, 0.06, 11.6);
    solid(k, 0, 104.72, -14, 14, 0.42, 12);
    rooftopFarm(k);
  });
  centennialEntrances(k);
  // lift lobby
  k.at(-204, 56, 12, Math.PI, () => {
    solid(k, 0, 0, 0, 4, 4.9, 3.38);
    k.box(glassPane('#9fe8d8', 0.18, 0.12), 0, 0, 0, 4, 4.6, 3.4);
    k.box(paint('#d7ded9', 0.3, 0.8), 0, 4.6, 0, 4.4, 0.3, 3.8);
    k.box({ mat: 'neon', c: hex('#54ffd0'), a: [0, 0, 6, 0] }, 0, 4.1, 1.76, 1.6, 0.3, 0.06);
  });
}

/** From the driveway up to the Main Library, Knowles and K.K. Leung. */
function forecourts(k: GeometryBuilder) {
  const paving: Style = { mat: 'paver', c: [1, 0.96, 0.87] };
  function pave(left: number, right: number, front: number, back: number, y: number) {
    const x = (left + right) / 2,
      z = (front + back) / 2;
    k.box(paving, x, y - 0.85, z, right - left, 0.85, back - front, 'b');
    solid(k, x, y - 0.85, z, right - left, 0.85, back - front);
    // Retain the downhill edge where the East Gate driveway cuts into the museum terrace.
    if (front < -20) {
      k.box({ mat: 'rubble' }, x, y - 9, z, right - left, 8.15, back - front, 'tb');
      solid(k, x, y - 9, z, right - left, 8.15, back - front);
    }
  }
  // The front of the old museum and the steps of the adjacent T.T. Tsui tower.
  pave(64, 90, -36, -24, 55.07);
  pave(90, 104, -36, -31, 55.07);
  // Rear court from Main's south wall to Library and Knowles, then round the museum to K.K. Leung.
  pave(-28, 55, -13, -10, 55.07);
  pave(55, 64, -36, -2, 55.07);
  pave(64, 88, -4, -2, 55.07);
  pave(-18.4, 18.4, -3.4, 1.4, 57.07);
  pave(26, 52, 0, 3, 59.07);
  pave(64, 86, 8, 9, 59.07);
  // Keep a lower return walk behind the engineering frontage.
  pave(-231, -155, 31, 51, 56.07);
  pave(-155, -62, 42, 51, 56.07);
  // The pavement stops half a metre short of the first riser.
  pave(-151, -141, 51, 51.5, 56.07);
  pave(-62, 23, 31, 51, 56.07);
  for (const [x, z, rise, run] of [
    [0, -10, 2, 6.6],
    [39, -10, 4, 10],
    [75, -2, 4, 10],
  ]) {
    k.at(x, 55.07, z, Math.PI, () => {
      const flight = run - 0.01;
      steps(k, 10, rise, flight, paving);
      // Support the side face below each tread, leaving its ramp clear to walk on.
      const count = Math.round(rise / 0.17);
      for (let i = 0; i < count; i++) {
        solid(k, 0, (rise * i) / count - 1.6, (-flight * (i + 0.5)) / count, 10, 1.6, flight / count);
      }
    });
  }
}

function streetAndPond(k: GeometryBuilder) {
  forecourts(k);
  buildEngineering(k);
  // the driveway cuts into the ground here, so the forecourt carries its own collision and a ramp for cars
  k.box({ mat: 'paver' }, 0.75, 54.22, -61, 56.5, 0.85, 15, 'b');
  solid(k, 0.75, 54.35, -61, 56.5, 0.7, 15);
  k.box({ mat: 'rubble' }, 0.75, 44, -61, 56.5, 10.22, 15, 'tb');
  solid(k, 0.75, 44, -61, 56.5, 10.35, 15);
  // Keep both edges of the forecourt fenced up to the Hung Hing Ying entrance.
  for (const [left, right] of [
    [-27.5, -1.5],
    [6.5, 27],
  ]) {
    const x = (left + right) / 2;
    const w = right - left;
    k.box({ mat: 'rubble', c: [1.05, 1.02, 0.96] }, x, 54.9, -68.2, w, 0.85, 0.42);
    k.box({ mat: 'stone' }, x, 55.75, -68.2, w, 0.12, 0.56);
    solid(k, x, 54.9, -68.2, w, 1, 0.5);
    railing([left, 55, -68.2], [right, 55, -68.2], 0.7);
  }
  // Start the transition on the straight, after the steep uphill bend and its camber.
  ramp(33, 54.45, -61, 28.6, 55.05, -61, 7.5);
  // drawn as well, or a walker on it stands on air
  k.quad({ mat: 'paver' }, [33, 54.45, -53.5], [33, 54.45, -68.5], [28.6, 55.05, -68.5], [28.6, 55.05, -53.5]);
  // The gallery narrows at the uphill bend in Lee Chung Yin Road.
  for (const [left, right, front, back] of [
    [31, 35, -53.5, -42],
    [32, 44, -42, -13],
  ]) {
    const width = right - left,
      depth = back - front;
    const x = (left + right) / 2,
      z = (front + back) / 2;
    k.box({ mat: 'paver' }, x, 54.22, z, width, 0.85, depth, 'b');
    solid(k, x, 54.4, z, width, 0.67, depth);
    k.box({ mat: 'rubble' }, x, 49, z, width, 5.22, depth, 'tb');
    solid(k, x, 49, z, width, 5.4, depth);
  }
  k.box({ mat: 'paver', c: [0.9, 0.95, 0.98] }, -16, 59.22, 88, 60, 0.85, 24, 'b');
  solid(k, -16, 59.4, 88, 60, 0.67, 24);
  k.box({ mat: 'paver', c: [0.95, 0.95, 1] }, -213, 55.22, 12, 128, 0.85, 11, 'b');
  solid(k, -213, 55.4, 12, 128, 0.67, 11);
  // covered walkway down University Street
  for (let x = -200; x <= 20; x += 11) {
    if (x >= -155 && x < -62) continue;
    for (const z of [35, 39.4]) {
      k.add(paint('#e8e6de', 0.5, 0.2), new CylinderGeometry(0.11, 0.11, 3.4, 8), move(x, 57.7, z));
      roundPost(k, x, 56, z, 0.11, 3.4, true);
    }
    k.box(paint('#e8e6de', 0.5, 0.2), x, 59.3, 37.2, 0.16, 0.16, 5.6);
    addLight(x + 5, 37, 10, '#fff1d8', 0.62);
    k.box({ mat: 'neon', c: hex('#fff1d8'), a: [0, 0, 5, 0] }, x + 5, 59.36, 37.2, 1.6, 0.06, 0.14);
  }
  for (const [a, b] of [
    [-203, -155],
    [-62, 23],
  ]) {
    k.box(paint('#cfd6d2', 0.35, 0.5), (a + b) / 2, 59.46, 37.2, b - a, 0.14, 6);
    solid(k, (a + b) / 2, 59.46, 37.2, b - a, 0.14, 6);
  }
  // grand stair up to Sun Yat-sen Place and the Lily Pond
  k.at(-39, 56, 66.4, Math.PI, () => steps(k, 14, 4.05, 9, { mat: 'walk', c: [1.06, 1, 0.9] }));
  k.at(-146, 56, 51.5, Math.PI, () => steps(k, 10, 2.05, 5.2, { mat: 'walk', c: [1.06, 1, 0.9] }));
  // pond
  const stone: Style = { mat: 'rubble', c: [1.1, 1.08, 1.02] };
  const [px, pz, rx, rz] = [22, 100, 15, 9];
  const n = 40;
  const ring = Array.from({ length: n }, (_, i) => (i * Math.PI * 2) / n);
  for (const a of ring) {
    const r = 1 + 0.1 * Math.sin(a * 3 + 1);
    k.at(px + Math.cos(a) * rx * r, 60, pz + Math.sin(a) * rz * r, -a, () => {
      k.box(stone, 0, -0.1, 0, 0.9, 0.62, 2.1);
      solid(k, 0, -0.1, 0, 0.9, 0.62, 2.1);
    });
  }
  const water = new CylinderGeometry(1, 1, 0.02, 40);
  k.add(
    { mat: 'glass', c: hex('#143c34'), a: [0.72, 0, 0, 0] },
    water,
    new Matrix4().makeScale(rx, 1, rz).setPosition(px, 60.32, pz),
  );
  triFan(ring.map((a) => k.world(px + rx * Math.sin(a), 60.33, pz + rz * Math.cos(a))));
  const r = rng(23);
  for (let i = 0; i < 70; i++) {
    const a = r.range(0, 6.28);
    const d = Math.sqrt(r()) * 0.88;
    const size = r.range(0.35, 0.75);
    const pad = new CylinderGeometry(size, size, 0.02, 12, 1, false, 0.3, 5.7);
    const spin = new Matrix4()
      .makeRotationY(r.range(0, 6))
      .setPosition(px + Math.cos(a) * d * rx, 60.34 + (i % 12) * 0.0008, pz + Math.sin(a) * d * rz);
    k.add(paint(r.pick(['#2f6a35', '#3e7c3c', '#245a34']), 0.5), pad, spin);
    if (i % 5 === 0)
      k.add(
        paint('#e88fb4', 0.6, 0, 0.05),
        // an open flower: a cup, up the outside and down the inside
        new LatheGeometry([new Vector2(0, 0), new Vector2(0.22, 0.17), new Vector2(0, 0.05)], 8),
        move(px + Math.cos(a) * d * rx, 60.34, pz + Math.sin(a) * d * rz),
      );
  }
  for (const [x, y, z] of [
    [-26.5, 55, -67],
    [-10, 55, -67],
    [14, 55, -67],
    [27, 55, -54],
    [34, 55, -27],
    [34, 55, -16],
    [-6, 60, 80],
    [-30, 60, 80],
    [-17.6, 60, 78.1],
    [-46.7, 60, 81],
    [40, 60, 84],
    [40, 60, 114],
    [2, 60, 106],
    [-120, 56, 48],
    [-60, 56, 48],
    [0, 56, 32],
    [-176, 56.07, 7.2],
    [-246, 56.07, 7.2],
    [64, 55, -34],
    [64, 55, -17],
  ])
    globeLamp(k, x, y, z);
  for (const [x, z, ry] of [
    [-20, -67, 0],
    [-5, -67, 0],
    [20, -67, 0],
    [-20, 80, Math.PI],
    [36, 92, 2],
    [-90, 49, Math.PI],
    [-30, 49, Math.PI],
  ])
    k.at(x, groundY(x, z), z, ry, () => {
      solid(k, 0, 0, 0, 1.8, 0.5, 0.5);
      solid(k, 0, 0.5, -0.26, 1.8, 0.42, 0.05);
      for (const q of [-0.7, 0.7]) k.box(IRON, q, 0, 0, 0.07, 0.45, 0.5);
      for (const q of [-0.18, 0, 0.18]) k.box(paint('#7a4a26', 0.7), 0, 0.45, q, 1.8, 0.05, 0.14);
      for (const q of [0.62, 0.8]) k.box(paint('#7a4a26', 0.7), 0, q, -0.26, 1.8, 0.12, 0.05);
    });
}

function battery(k: GeometryBuilder) {
  const old: Style = { mat: 'concrete', c: hex('#8f8a72') };
  // the last fight is here on the darkest night
  for (const x of [-106, -90]) globeLamp(k, x, 162.08, 380.5);
  k.at(-95, 162, 385, 0, () => {
    k.box({ mat: 'walk', c: [0.9, 0.88, 0.8] }, -4, 0.02, -12, 34, 0.06, 18, 'b');
    solid(k, -4, -0.5, -12, 34, 0.58, 18);
    for (const [x, z] of [
      [-24, 8],
      [2, 10],
    ])
      k.at(x, 0, z, 0, () => {
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 1.55 + Math.PI * 0.72;
          k.at(Math.cos(a) * 6.6, 0, Math.sin(a) * 6.6, -a, () => {
            k.box(old, 0, -0.6, 0, 0.9, 2.1, 1.64);
            solid(k, 0, 0, 0, 0.9, 1.5, 1.64);
          });
        }
        roundPost(k, 0, 0, 0, 2.3, 0.5);
        k.add(old, new CylinderGeometry(2.3, 2.5, 0.5, 24), move(0, 0.25, 0));
        k.add(
          paint('#4a3a2c', 0.7, 0.6),
          new TorusGeometry(1.6, 0.07, 6, 28),
          new Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0.52, 0),
        );
      });
    for (const [x, z, w, d] of [
      [-13, 17, 16, 5],
      [14, -2, 6, 12],
    ])
      k.at(x, 0, z, 0, () => {
        k.box(old, 0, -0.5, 0, w, 3.9, d);
        k.box({ mat: 'terrain' }, 0, 3.3, 0, w + 0.6, 0.5, d + 0.6);
        solid(k, 0, 0, 0, w, 3.8, d);
        // Recessed bays of the two surviving concrete blocks, one facing north and one west.
        const north = w > d;
        k.at(north ? 0 : -w / 2, 0, north ? -d / 2 : 0, north ? Math.PI : -Math.PI / 2, () => {
          const trim: Style = { mat: 'concrete', c: hex('#b1aa93') };
          k.box(trim, 0, 2.94, 0.08, (north ? w : d) + 0.32, 0.33, 0.5);
          for (let i = -1; i <= 1; i++) {
            const offset = i * (north ? 4.6 : 3.4);
            k.box(paint('#211f19', 0.94), offset, 0, 0.015, 1.64, 2.3, 0.05);
            for (const s of [-1, 1]) k.box(trim, offset + s * 0.94, -0.1, 0.1, 0.26, 2.4, 0.3);
            k.box(trim, offset, 2.3, 0.14, 2.42, 0.26, 0.4);
            k.box(old, offset, 0, 0.17, 2.2, 0.16, 0.46);
            for (const dx of [-0.6, -0.3, 0, 0.3, 0.6]) k.box(IRON, offset + dx, 0.16, 0.11, 0.044, 2.14, 0.04);
            k.box(IRON, offset, 1.1, 0.13, 1.68, 0.075, 0.045);
            solid(k, offset, 0, 0.11, 2.14, 2.56, 0.22);
          }
        });
      });
    // The marker stays at the battery for the finale. The two sockets sit at grade.
    k.at(16, 0, 14, 0, () => {
      k.add(
        { mat: 'rubble', c: [1.25, 1.22, 1.15] },
        new CylinderGeometry(0.34, 0.46, 1.5, 4, 1),
        new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 0.75, 0),
      );
      k.add(
        { mat: 'rubble', c: [1.25, 1.22, 1.15] },
        new CylinderGeometry(0.02, 0.34, 0.34, 4, 1),
        new Matrix4().makeRotationY(Math.PI / 4).setPosition(0, 1.67, 0),
      );
      for (const s of [-1, 1])
        k.add(
          paint('#1f6a50', 0.25, 0.1, 0.65),
          new TorusGeometry(0.24, 0.05, 8, 20),
          new Matrix4().makeRotationX(Math.PI / 2).setPosition(s * 1.05, 0.04, 0.7),
        );
      // Match the rotated, four-sided stone down to its tapered tip.
      const rim = (radius: number, h: number) =>
        [0, 1, 2, 3].map((i) => {
          const a = Math.PI / 4 + (i * Math.PI) / 2;
          return k.world(radius * Math.sin(a), h, radius * Math.cos(a));
        });
      const bottom = rim(0.46, 0),
        shoulder = rim(0.34, 1.5),
        tip = rim(0.02, 1.84);
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        triQuad(bottom[i], bottom[j], shoulder[j], shoulder[i]);
        triQuad(shoulder[i], shoulder[j], tip[j], tip[i]);
      }
      triFan(tip);
    });
    const uv = signUV('p', 6);
    k.at(-30, 0, -16, 0, () => {
      for (const s of [-1.6, 1.6]) k.box(paint('#5a4326', 0.8), s, 0, 0, 0.14, 1.9, 0.14);
      k.quad(
        { mat: 'sign', a: [0, 0, 0.5, 0] },
        [-1.8, 1, 0.09],
        [1.8, 1, 0.09],
        [1.8, 1.9, 0.09],
        [-1.8, 1.9, 0.09],
        uv,
      );
      k.quad(
        { mat: 'sign', a: [0, 0, 0.5, 0] },
        [1.8, 1, -0.09],
        [-1.8, 1, -0.09],
        [-1.8, 1.9, -0.09],
        [1.8, 1.9, -0.09],
        uv,
      );
    });
    for (const [x, z] of [
      [-8, -10],
      [4, -14],
      [-20, -13],
    ])
      k.at(x, 0, z, x, () => {
        k.box(paint('#6b4a2a', 0.8), 0, 0.72, 0, 1.9, 0.08, 0.9);
        for (const s of [-0.75, 0.75]) {
          k.box(paint('#6b4a2a', 0.8), 0, 0.42, s, 1.9, 0.07, 0.3);
          solid(k, 0, 0, s, 1.9, 0.49, 0.3);
          k.box(paint('#6b4a2a', 0.8), s, 0, 0, 0.1, 0.72, 1.6);
        }
        solid(k, 0, 0, 0, 1.9, 0.8, 1);
      });
  });
  for (const [x, z] of [
    [-109, 371],
    [-75, 391],
    [-71, 401],
    [-125, 395],
  ])
    globeLamp(k, x, 162, z, '#ffb060');
}

function pier(k: GeometryBuilder) {
  const r = rng(330);
  k.box({ mat: 'concrete', c: [0.4, 0.39, 0.37] }, 0, SEA_Y - 4, -333, 1040, 3.24 - SEA_Y + 4, 19, 'b');
  solid(k, 0, SEA_Y - 4, -333, 1040, 3.24 - SEA_Y + 4, 19);
  const colors = ['#b5432c', '#2f6a8c', '#3b7a57', '#c98a2b', '#7a7f80', '#8c2f3a'];
  for (const [cx, n] of [
    [-60, 5],
    [-20, 4],
    [104, 6],
    [150, 3],
    [-120, 4],
  ])
    for (let i = 0; i < n; i++) {
      const [x, z, h] = [cx + (i % 3) * 7, -336 + Math.floor(i / 3) * 6, r.int(1, 3)];
      for (let q = 0; q < h; q++)
        k.at(x, 3.24 + q * 2.6, z, r.range(-0.04, 0.04), () => {
          const c = paint(r.pick(colors), 0.6, 0.3);
          k.box(c, 0, 0, 0, 6.1, 2.58, 2.44);
          for (let u = -2.9; u < 3; u += 0.42)
            for (const s of [-1, 1]) k.box(c, u, 0.15, s * 1.24, 0.2, 2.25, 0.06, 'tb');
        });
      solid(k, x, 3.24, z, 6.1, h * 2.6, 2.44);
    }
  for (let x = -500; x <= 500; x += 12) {
    k.add(paint('#2b2e2c', 0.6, 0.6), new CylinderGeometry(0.28, 0.34, 0.6, 10), move(x, 3.5, -341.4));
    roundPost(k, x, 3.2, -341.4, 0.31, 0.6);
  }
  for (const x of [-90, 28, 130])
    k.at(x, 3.24, -338, 0, () => {
      // derrick-barge cranes, a Western District signature
      const steel = paint('#d6a21f', 0.5, 0.5);
      for (const s of [-1, 1]) {
        k.add(
          steel,
          new CylinderGeometry(0.16, 0.2, 21, 6),
          new Matrix4().makeRotationX(-0.62).setPosition(s * 0.9, 8.5, -7),
        );
        k.add(
          steel,
          new CylinderGeometry(0.14, 0.14, 13, 6),
          new Matrix4().makeRotationX(0.12).setPosition(s * 1.4, 6.5, 0.8),
        );
      }
      for (let i = 1; i < 9; i++) {
        k.box(steel, 0, i * 2, -1.4 - i * 1.4, 1.8, 0.1, 0.1);
        solid(k, 0, i * 2, -1.4 - i * 1.4, 1.8, 0.1, 0.1);
      }
      // shots meet the masts where they are drawn: a column of short boxes up each, all of it above your head
      for (const s of [-1, 1]) {
        for (let y = 2.4; y < 16.6; y += 0.6) solid(k, s * 0.9, y, -0.9 - (y + 0.35) * 0.714, 0.36, 0.6, 0.8);
        for (let y = 2.6; y < 12; y += 1.2) solid(k, s * 1.4, y, 0.02 + (y + 0.55) * 0.121, 0.3, 1.2, 0.45);
      }
      for (const s of [-1, 1]) solid(k, s * 0.9, 0, -2, 0.4, 2.4, 0.8);
      k.box(paint('#4d5a58', 0.6, 0.5), 0, 0, 0, 4.4, 2.6, 3.4);
      solid(k, 0, 0, 0, 4.4, 2.6, 3.4);
    });
  for (let x = -210; x <= 260; x += 26) {
    k.box(IRON, x, 3.24, -325, 0.16, 8, 0.16);
    roundPost(k, x, 3.24, -325, 0.09, 8, true);
    k.box({ mat: 'neon', c: hex('#ffa64d'), a: [0, 0, 9, 0] }, x, 11.2, -326, 0.6, 0.14, 1.2);
    addLight(x, -329, 17, '#ff9a45', 0.85);
  }
}

export function buildCampus(k: GeometryBuilder) {
  k.at(MAIN.x, MAIN.y, MAIN.z, Math.PI, () => {
    k.m.scale(new Vector3(MAIN_PLAN, 1, MAIN_PLAN));
    mainBuilding(k);
  });
  hungHingYing(k);
  museum(k);
  buildCampusAccess(k);
  mainLibrary(k);
  modernBlocks(k);
  centennial(k);
  buildHillside(k);
  buildMengWah(k);
  buildScience(k);
  buildEastCampus(k);
  streetAndPond(k);
  battery(k);
  pier(k);
}
