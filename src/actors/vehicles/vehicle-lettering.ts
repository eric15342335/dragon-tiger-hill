/** One texture and one draw for registrations, fleet numbers and route boards. */
import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  type Group,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';

import { canvas } from '../../core/rendering/textures';
import { PLATE_COUNT, registration } from './registration';
import type { Vehicle } from './vehicle';
import type { Kind } from './vehicle-model-factory';

/** Pixels across and down the atlas. Plates occupy rows 0–895 and 1024–1279; signs share two rows between them. */
const ATLAS_W = 1024;
const ATLAS_H = 1280;
type Cell = readonly [x: number, y: number, w: number, h: number];
interface Sign {
  text: string;
  ink: string;
  ground: string;
}
const SIGNS = {
  ambulance: { text: '救護車 AMBULANCE', ink: '#cc2015', ground: '#fffdf2' },
  police: { text: '警 POLICE 察', ink: '#ffffff', ground: '#0f3b8c' },
  minibus: { text: 'PUBLIC LIGHT BUS  19 SEATS  公共小型巴士十九座位', ink: '#ffffff', ground: '#177145' },
  kennedyTown: { text: '堅尼地城', ink: '#ffdd8b', ground: '#14130f' },
  sheungWan: { text: '上環', ink: '#ffdd8b', ground: '#14130f' },
  saiYingPun: { text: '西營盤', ink: '#ffbd4c', ground: '#14130f' },
  university: { text: '香港大學', ink: '#ffbd4c', ground: '#14130f' },
} satisfies Record<string, Sign>;
/** What a taxi has painted or stuck on: on nothing, so what is behind shows round the letters. */
const TAXI_SIGNS = {
  taxiRoof: (g) => {
    g.fillStyle = '#b5140f';
    g.font = '700 58px "Barlow Semi Condensed"';
    g.fillText('TAXI', 106, 34, 180);
    g.font = '700 30px "Chiron Hei HK"';
    g.fillText('的', 226, 18);
    g.fillText('士', 226, 47);
  },
  taxiDoor: (g) => {
    g.fillStyle = '#fff';
    g.font = '700 31px "Barlow Semi Condensed", "Chiron Hei HK"';
    g.fillText('的士', 44, 17);
    g.fillText('TAXI', 44, 48);
  },
  /** The green plate that says how many passengers it may carry. */
  taxiSeats: (g) => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.ellipse(52, 60, 51, 58, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#0c6b43';
    g.beginPath();
    g.ellipse(52, 58, 48, 54, 0, Math.PI, 0);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '700 15px "Barlow Semi Condensed"';
    g.fillText('TAXI', 52, 15);
    g.fillText('SEATS', 52, 50);
    g.font = '700 24px "Barlow Semi Condensed"';
    g.fillText('4', 52, 33);
  },
  /** The disc behind the windscreen that says it is for hire. */
  taxiFlag: (g) => {
    g.fillStyle = '#e0241b';
    g.beginPath();
    g.arc(31, 32, 29, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '700 24px "Barlow Semi Condensed"';
    g.fillText('TAXI', 31, 33);
  },
} satisfies Record<string, (g: CanvasRenderingContext2D) => void>;
type SignName = keyof typeof SIGNS | keyof typeof TAXI_SIGNS;
const BMW_PLATE_CELL: Cell = [384, 960, 128, 32];
const SIGN_CELLS: Record<string, Cell> = {
  ...Object.fromEntries(
    Object.keys(SIGNS).map((name, i): [string, Cell] => [
      name,
      i < 4 ? [i * 256, 896, 256, 64] : [(i - 4) * 128, 960, 128, 64],
    ]),
  ),
  taxiRoof: [512, 960, 256, 64],
  taxiDoor: [768, 960, 88, 64],
  taxiSeats: [856, 960, 104, 64],
  taxiFlag: [960, 960, 62, 64],
};
function plateCell(kind: Kind, slot: number): Cell {
  if (kind === 'bmw') return BMW_PLATE_CELL;
  const grid = (columns: number, top: number, w: number, h: number): Cell => [
    (slot % columns) * w,
    top + Math.floor(slot / columns) * h,
    w,
    h,
  ];
  if (kind === 'tram') return grid(16, 512, 64, 32);
  if (kind === 'scooter') return grid(16, 640, 64, 64);
  if (kind === 'ambulance') return grid(8, 1024, 128, 32);
  return grid(8, kind === 'patrol' ? 256 : 0, 128, 32);
}

const atlas = () =>
  canvas(ATLAS_W, ATLAS_H, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, ATLAS_W, ATLAS_H);
    g.fillStyle = '#111';
    g.font = '700 32px "Barlow Semi Condensed"';
    // a taxi stands for every kind with ordinary plates
    for (const kind of ['taxi', 'patrol', 'ambulance', 'scooter', 'tram'] as const)
      for (let slot = 0; slot < PLATE_COUNT; slot++) {
        const [x, y, w] = plateCell(kind, slot);
        for (const [row, line] of registration(kind, slot).split('\n').entries())
          g.fillText(line, x + w / 2, y + 16 + row * 32, w - 8);
      }
    const [bx, by, bw] = BMW_PLATE_CELL;
    g.fillText(registration('bmw', 0), bx + bw / 2, by + 16, bw - 8);
    for (const [name, { text, ink, ground }] of Object.entries(SIGNS)) {
      const [x, y, w, h] = SIGN_CELLS[name];
      g.fillStyle = ground;
      g.fillRect(x, y, w, h);
      g.fillStyle = ink;
      g.font = '700 46px "Barlow Semi Condensed", "Chiron Hei HK"';
      g.fillText(text, x + w / 2, y + h / 2, w - 14);
    }
    for (const [name, draw] of Object.entries(TAXI_SIGNS)) {
      const [x, y, w, h] = SIGN_CELLS[name];
      g.clearRect(x, y, w, h);
      g.save();
      g.translate(x, y);
      draw(g);
      g.restore();
    }
  });

/** A flat board on the outside of a vehicle, in metres from the middle of its floor. */
interface Board {
  /** How far out it is. Positive is the front or the left, negative is the rear or the right. */
  out: number;
  y: number;
  width: number;
  height: number;
  /** On the front or the rear: how far to the left of the car its middle is. */
  shift?: number;
  /** How far it leans back for every metre it goes up. */
  lean?: number;
  /** On a side: how far towards the front its middle is. Left out for a board on the front or the rear. */
  along?: number;
}
type Mount = readonly [out: number, y: number];
const plates = (front: Mount, rear: Mount): readonly Board[] =>
  [front, rear].map(([out, y]) => ({ out, y, width: 0.51, height: 0.12 }));
/** The plate on the rear of anything but a tram is yellow. */
const PLATES: Record<Kind, readonly Board[]> = {
  taxi: plates([2.423, 0.425], [-2.381, 0.725]),
  sedan: plates([2.346, 0.37], [-2.346, 0.575]),
  bmw: plates([2.616, 0.36], [-2.616, 0.585]),
  patrol: plates([2.386, 0.37], [-2.386, 0.565]),
  coupe: plates([2.422, 0.414], [-1.945, 0.545]),
  van: plates([2.502, 0.452], [-2.462, 0.505]),
  ambulance: plates([2.736, 0.452], [-2.736, 0.505]),
  minibus: plates([3.341, 0.46], [-3.332, 0.833]),
  bus: plates([5.336, 0.462], [-5.334, 0.505]),
  tram: [4.142, -4.142].map((out) => ({ out, y: 2.26, width: 0.42, height: 0.22 })),
  scooter: [{ out: -0.952, y: 0.59, width: 0.22, height: 0.175 }],
  cow: [],
};
const both = (sign: SignName, board: Board): readonly (readonly [SignName, Board])[] =>
  [1, -1].map((side) => [sign, { ...board, out: side * board.out }] as const);
const LETTERING: Partial<Record<Kind, readonly (readonly [SignName, Board])[]>> = {
  taxi: [
    ...both('taxiRoof', { out: 0.0735, y: 1.61, width: 0.5, height: 0.12, lean: 0.27 }),
    ...both('taxiDoor', { out: 0.856, y: 0.7, width: 0.235, height: 0.17, along: -0.5 }),
    ['taxiSeats', { out: 2.38, y: 0.545, width: 0.25, height: 0.15, shift: -0.56 }],
    ['taxiSeats', { out: -2.337, y: 0.73, width: 0.25, height: 0.15, shift: 0.44 }],
    ['taxiFlag', { out: 0.875, y: 1.12, width: 0.11, height: 0.069, shift: 0.13, lean: 1.27 }],
  ],
  patrol: [
    ...both('police', { out: 0.912, y: 0.845, width: 0.7, height: 0.125, along: 0.36 }),
    ['police', { out: 1.72, y: 0.906, width: 0.76, height: 0.022, lean: 10 }],
  ],
  ambulance: [
    ...both('ambulance', { out: 1.012, y: 1.38, width: 1.56, height: 0.24, along: -0.56 }),
    ['ambulance', { out: 1.282, y: 2.29, width: 1.12, height: 0.17, lean: 1.18 }],
    ['ambulance', { out: -2.724, y: 1.55, width: 1.44, height: 0.2 }],
  ],
  bus: [['saiYingPun', { out: 5.358, y: 2.4, width: 2.08, height: 0.42 }]],
  minibus: [
    ['university', { out: 3.291, y: 2.509, width: 1.298, height: 0.322 }],
    ...both('minibus', { out: 1.031, y: 2.416, width: 3.84, height: 0.205, along: -0.19 }),
  ],
};
const TRAM_BLIND: Board = { out: 4.138, y: 3.895, width: 1.38, height: 0.3 };
/** A taxi carries the most: two plates and seven signs. */
const MAX = PLATE_COUNT * 9;
const CORNERS = [
  [-0.5, -0.5],
  [0.5, -0.5],
  [0.5, 0.5],
  [-0.5, 0.5],
] as const;
/** Pixels kept free along the edge of a cell, so its neighbour does not bleed in. */
const MARGIN = 2;
const WHITE = [1, 1, 1] as const;
const YELLOW = [1, 0.66, 0.02] as const;
const stream = (size: number) => new BufferAttribute(new Float32Array(MAX * 4 * size), size).setUsage(DynamicDrawUsage);
const corner = new Vector3();

export class VehicleLettering {
  private readonly pos = stream(3);
  private readonly uv = stream(2);
  private readonly tint = stream(3);
  private readonly mesh: Mesh;
  private count = 0;

  constructor(group: Group) {
    const g = new BufferGeometry();
    g.setAttribute('position', this.pos);
    g.setAttribute('uv', this.uv);
    g.setAttribute('color', this.tint);
    g.setIndex(Array.from({ length: MAX * 6 }, (_, i) => 4 * Math.floor(i / 6) + [0, 1, 2, 0, 2, 3][i % 6]));
    const material = new MeshBasicNodeMaterial({
      map: atlas(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    group.add(this.mesh);
  }

  clear() {
    this.count = 0;
  }

  private board(car: Vehicle, [u, v, w, h]: Cell, b: Board, tint: readonly [number, number, number] = WHITE) {
    if (this.count >= MAX) return;
    for (let i = 0; i < 4; i++) {
      const [across, up] = CORNERS[i];
      // seen from outside, a board on the rear or the right runs the other way
      const offset = across * b.width * Math.sign(b.out);
      if (b.along === undefined)
        corner.set(
          offset + (b.shift ?? 0),
          b.y + up * b.height,
          b.out - Math.sign(b.out) * up * b.height * (b.lean ?? 0),
        );
      else corner.set(b.out, b.y + up * b.height, b.along - offset);
      corner.applyQuaternion(car.rotation).add(car.mesh.position);
      const at = this.count * 4 + i;
      this.pos.setXYZ(at, corner.x, corner.y, corner.z);
      this.uv.setXY(
        at,
        (u + (across > 0 ? w - MARGIN : MARGIN)) / ATLAS_W,
        (v + (up > 0 ? MARGIN : h - MARGIN)) / ATLAS_H,
      );
      this.tint.setXYZ(at, ...tint);
    }
    this.count++;
  }
  private sign(car: Vehicle, name: SignName, board: Board) {
    this.board(car, SIGN_CELLS[name], board);
  }

  add(car: Vehicle) {
    const { kind } = car;
    const plate = plateCell(kind, car.plateIndex);
    for (const board of PLATES[kind]) this.board(car, plate, board, kind !== 'tram' && board.out < 0 ? YELLOW : WHITE);
    for (const [name, board] of LETTERING[kind] ?? []) this.sign(car, name, board);
    if (kind === 'tram') this.sign(car, car.forward.x > 0 ? 'sheungWan' : 'kennedyTown', TRAM_BLIND);
  }

  commit() {
    this.mesh.visible = this.count > 0;
    this.mesh.geometry.setDrawRange(0, this.count * 6);
    if (this.count)
      for (const a of [this.pos, this.uv, this.tint]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, this.count * 4 * a.itemSize);
        a.needsUpdate = true;
      }
  }
}
