/** Vehicle catalogue: procedural Hong Kong road/rail fleet plus the baked Harbour GT coupé. */
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BufferGeometry } from 'three/webgpu';

import carAsset from '../../assets/car.json';
import { unpack } from '../../core/geometry/baked';
import { GeometryBuilder, hex, type V3 } from '../../core/geometry/geometry-builder';
import { simplify } from '../../core/geometry/lod';
import { PRESIDENT_BMW_HEALTH } from '../../logic/president-bmw';
import { RIDES } from '../../logic/records';
import { AMBULANCE, ambulance } from './ambulance-model';
import { BMW, bmw } from './bmw-model';
import { BUS, bus } from './bus-model';
import { steering } from './cabin';
import { DRIVER_SEAT } from './coachwork';
import { minibus } from './minibus-model';
import { PATROL, patrol } from './patrol-model';
import { scooter } from './scooter-model';
import { SEDAN, sedan } from './sedan-model';
import { TAXI, taxi } from './taxi-model';
import { TRAM, tram } from './tram-model';
import { VAN, van } from './van-model';
import type { WheelDesign } from './wheel-factory';

export const KINDS = RIDES;
export type Kind = (typeof KINDS)[number];
interface Wheel {
  x: number;
  y: number;
  z: number;
  r: number;
  w: number;
}
export interface VehicleModel {
  geometry: BufferGeometry;
  /** Windows that are drawn see-through. The others are painted on the body. */
  glass?: BufferGeometry;
  /** The body with those windows painted on as well, for when nobody can see in. */
  shut?: BufferGeometry;
  wheels: Wheel[];
  tyres: WheelDesign;
  /** Half extents of the collision box and its centre height. */
  half: V3;
  centre: number;
  /** Where the driver's hips go, on the right, and how far the seat leans back beyond that of a saloon, in radians. */
  seat: V3;
  recline?: number;
  name: string;
  zh: string;
  mass: number;
  /** Starting health when different from the default 100. */
  health?: number;
  /** Engine force, top speed (m/s) and tyre grip. */
  power: number;
  top: number;
  grip: number;
}

const axles = (zs: readonly number[], x: number, r: number, w: number): Wheel[] =>
  zs.flatMap((z) => [-1, 1].map((s): Wheel => ({ x: s * x, y: r, z, r, w })));
const finish = (k: GeometryBuilder) => k.geo('body', 0, 0).build();
/** Each renderer reads how much the glass hides and glows from an attribute of its own. */
const glazed = (g: BufferGeometry) => g.setAttribute('tag', g.getAttribute('aux'));

/** Builds a body twice: with windows to see through, and with painted ones for far away. */
function windowed(build: (k: GeometryBuilder, glass: GeometryBuilder | null) => void) {
  const [k, glass, far] = [new GeometryBuilder(0), new GeometryBuilder(0), new GeometryBuilder(0)];
  build(k, glass);
  build(far, null);
  return { geometry: finish(k), glass: glazed(glass.geo('glass', 0, 0).build()), shut: finish(far) };
}

const box = (L: number, W: number, H: number): Pick<VehicleModel, 'half' | 'centre'> => ({
  half: [W / 2, (H - 0.45) / 2, L / 2],
  centre: (H - 0.45) / 2 + 0.45,
});

/** Bodywork and cabin apart, because together the many small parts inside would use up the triangles of the bodywork. */
function harbourGt(lite: boolean): { geometry: BufferGeometry; glass: BufferGeometry; shut: BufferGeometry } {
  const [paint, trim, glass] = [carAsset.paint, carAsset.trim, carAsset.glass].map(unpack);
  const parts = lite ? [simplify(paint, 0.27, 0.01), simplify(trim, 0.27, 0.04)] : [paint, trim];
  const k = new GeometryBuilder(0);
  steering(k, [-0.52, 0.65, 0.14], 0.35);
  const wheel = finish(k);
  for (const name of Object.keys(wheel.attributes)) if (!paint.hasAttribute(name)) wheel.deleteAttribute(name);
  parts.push(wheel);
  const dark = glass.clone();
  for (let i = 0; i < dark.getAttribute('position').count; i++) {
    dark.getAttribute('color').setXYZ(i, ...hex('#10181c'));
    dark.getAttribute('aux').setXYZW(i, 0.08, 0.1, 0, 0);
  }
  return { geometry: mergeGeometries(parts), glass: glazed(glass), shut: mergeGeometries([paint, trim, dark]) };
}

/** Every model, plus a lighter copy of each body for when it is far from the camera. */
export function createVehicleModels(lite: boolean): Record<Kind, VehicleModel & { far: BufferGeometry }> {
  const light = (m: VehicleModel) => {
    const shut = m.shut ?? m.geometry;
    const [tris, all] = [m.geometry, shut].map((g) => (g.index?.count ?? 0) / 3);
    return {
      ...m,
      geometry: lite && tris > 16_000 ? simplify(m.geometry, 16_000 / tris, 0.01) : m.geometry,
      far: all > 9000 ? simplify(shut, 9000 / all, 0.01) : simplify(shut, 0.68, 0.003),
    };
  };
  const saloon = {
    tyres: 'road' as const,
    half: [0.87, 0.5, 2.3] as V3,
    centre: 0.78,
    seat: DRIVER_SEAT,
    mass: 1380,
    grip: 2.1,
  };
  return {
    taxi: light({
      ...windowed(taxi),
      wheels: axles(TAXI.axle, TAXI.W / 2 - 0.12, TAXI.wheel, 0.2),
      ...saloon,
      name: 'Red Taxi',
      zh: '紅的',
      power: 7600,
      top: 36,
    }),
    sedan: light({
      ...windowed(sedan),
      wheels: axles(SEDAN.axle, SEDAN.W / 2 - 0.12, SEDAN.wheel, 0.2),
      ...saloon,
      half: [0.89, 0.49, 2.32],
      centre: 0.77,
      mass: 1360,
      name: 'Private Car',
      zh: '私家車',
      power: 8200,
      top: 39,
      grip: 2.2,
    }),
    bmw: light({
      ...windowed(bmw),
      wheels: axles(BMW.axle, BMW.W / 2 - 0.13, BMW.wheel, 0.22),
      ...saloon,
      tyres: 'sport',
      half: [0.95, 0.51, 2.59],
      centre: 0.79,
      health: PRESIDENT_BMW_HEALTH,
      mass: 1580,
      name: "President's BMW",
      zh: '校長的寶馬',
      power: 9520,
      top: 39,
      grip: 2.25,
    }),
    coupe: light({
      tyres: 'sport',
      ...harbourGt(lite),
      wheels: axles([-1.31, 1.49], 0.98, 0.38, 0.27),
      half: [1.02, 0.44, 2.2],
      centre: 0.72,
      seat: [-0.52, 0.27, -0.02],
      recline: 0.3,
      mass: 1250,
      name: 'Harbour GT',
      zh: '海港 GT',
      power: 13_500,
      top: 56,
      grip: 2.7,
    }),
    patrol: light({
      ...windowed(patrol),
      wheels: axles(PATROL.axle, PATROL.W / 2 - 0.12, PATROL.wheel, 0.2),
      ...saloon,
      half: [0.91, 0.49, 2.36],
      centre: 0.78,
      mass: 1480,
      name: 'Police Car',
      zh: '警車',
      power: 10_800,
      top: 44,
      grip: 2.45,
    }),
    ambulance: light({
      tyres: 'lorry',
      ...windowed(ambulance),
      wheels: axles(AMBULANCE.axle, AMBULANCE.W / 2 - 0.18, AMBULANCE.wheel, 0.26),
      ...box(AMBULANCE.L, AMBULANCE.W, AMBULANCE.H),
      seat: [-0.45, 0.94, 1.36],
      mass: 2900,
      name: 'Ambulance',
      zh: '救護車',
      power: 15_200,
      top: 37,
      grip: 2.1,
    }),
    van: light({
      tyres: 'lorry',
      ...windowed(van),
      wheels: axles(VAN.axle, VAN.W / 2 - 0.16, VAN.wheel, 0.24),
      ...box(VAN.L, VAN.W, VAN.H),
      seat: [-0.42, 0.9, 0.79],
      mass: 1950,
      name: 'White Van',
      zh: '白色 van 仔',
      power: 10_100,
      top: 34,
      grip: 1.95,
    }),
    minibus: light({
      tyres: 'lorry',
      ...windowed(minibus),
      wheels: axles([2.05, -1.95], 0.845, 0.36, 0.26),
      ...box(6.6, 2.05, 2.65),
      seat: [-0.5, 1, 1.74],
      mass: 2800,
      name: 'Green Minibus',
      zh: '綠 van',
      power: 13_200,
      top: 33,
      grip: 2.1,
    }),
    bus: light({
      tyres: 'lorry',
      ...windowed(bus),
      wheels: axles(BUS.axle, BUS.W / 2 - 0.18, BUS.wheel, 0.28),
      ...box(BUS.L, BUS.W, BUS.H),
      seat: [-0.6, 0.9, 4.02],
      mass: 7200,
      name: 'Double-decker',
      zh: '雙層巴士',
      power: 31_500,
      top: 27,
      grip: 1.95,
    }),
    tram: light({
      tyres: 'rail',
      ...windowed(tram),
      wheels: axles(TRAM.axle, 0.53, TRAM.wheel, 0.1),
      ...box(TRAM.L, TRAM.W, TRAM.H),
      seat: [-0.3, 0.9, 2.94],
      mass: 7200,
      name: 'Tram',
      zh: '電車',
      power: 20_000,
      top: 13,
      grip: 1.6,
    }),
    scooter: light({
      tyres: 'scooter',
      geometry: finish(
        (() => {
          const k = new GeometryBuilder(0);
          scooter(k);
          return k;
        })(),
      ),
      wheels: [
        { x: 0, y: 0.27, z: 0.74, r: 0.27, w: 0.11 },
        { x: 0, y: 0.27, z: -0.62, r: 0.27, w: 0.12 },
      ],
      half: [0.3, 0.34, 0.95],
      centre: 0.62,
      seat: [0, 0.12, -0.36],
      mass: 240,
      name: 'Delivery Scooter',
      zh: '外賣綿羊仔',
      power: 1880,
      top: 29,
      grip: 2.45,
    }),
    // It has a body of its own, see `Cow`, and stands on two wheels that nobody sees.
    cow: {
      geometry: new BufferGeometry(),
      far: new BufferGeometry(),
      tyres: 'scooter',
      wheels: [0.47, -0.47].map((z) => ({ x: 0, y: 0.3, z, r: 0.3, w: 0.1 })),
      half: [0.34, 0.62, 1.15],
      centre: 0.95,
      seat: [0, 0.67, -0.2],
      mass: 420,
      name: 'Yellow Cow',
      zh: '黃牛',
      power: 6500,
      top: 12.5,
      grip: 3.6,
    },
  };
}
