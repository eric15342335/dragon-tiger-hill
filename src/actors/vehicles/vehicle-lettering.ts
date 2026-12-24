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

const SIZE = 1024;
const SIGNS = [
  ['TAXI', '#a21610', '#fffae3'],
  ['的士 TAXI', '#ffffff', '#b81a12'],
  ['警察 POLICE', '#163083', '#ffffff'],
  ['公共小型巴士 19 座位', '#ffffff', '#177145'],
  ['堅尼地城', '#ffdd8b', '#14130f'],
  ['上環', '#ffdd8b', '#14130f'],
  ['西營盤', '#ffbd4c', '#14130f'],
  ['香港大學', '#ffbd4c', '#14130f'],
] as const;
type Cell = readonly [x: number, y: number, w: number, h: number];
function cell(kind: Kind, slot: number): Cell {
  if (kind === 'tram') return [(slot % 16) * 64, 512 + Math.floor(slot / 16) * 32, 64, 32];
  if (kind === 'scooter') return [(slot % 16) * 64, 640 + Math.floor(slot / 16) * 64, 64, 64];
  return [(slot % 8) * 128, (kind === 'patrol' ? 256 : 0) + Math.floor(slot / 8) * 32, 128, 32];
}
const boards = SIGNS.map((_, i): Cell => [(i % 4) * 256, 896 + Math.floor(i / 4) * 64, 256, 64]);

function atlas() {
  return canvas(SIZE, SIZE, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff';
    g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#111';
    g.font = '700 32px "Barlow Semi Condensed"';
    for (const kind of ['taxi', 'patrol', 'scooter', 'tram'] as const)
      for (let i = 0; i < PLATE_COUNT; i++) {
        const [x, y, w] = cell(kind, i);
        const lines = registration(kind, i).split('\n');
        for (const [j, line] of lines.entries()) g.fillText(line, x + w / 2, y + 16 + j * 32, w - 8);
      }
    for (const [i, [label, paint, bg]] of SIGNS.entries()) {
      const [x, y, w, h] = boards[i];
      g.fillStyle = bg;
      g.fillRect(x, y, w, h);
      g.fillStyle = paint;
      g.font = '700 46px "Barlow Semi Condensed", "Chiron Hei HK"';
      g.fillText(label, x + w / 2, y + h / 2, w - 14);
    }
  });
}

// Front and rear set independently. The GT has a longer nose than tail.
const MOUNTS: Record<
  Exclude<Kind, 'tram' | 'scooter'>,
  readonly [front: number, rear: number, frontY: number, rearY: number]
> = {
  taxi: [2.421, -2.381, 0.37, 0.565],
  sedan: [2.386, -2.346, 0.37, 0.565],
  patrol: [2.386, -2.346, 0.37, 0.565],
  coupe: [2.422, -1.945, 0.414, 0.545],
  van: [2.477, -2.477, 0.46, 0.505],
  minibus: [3.327, -3.327, 0.46, 0.505],
  bus: [5.427, -5.427, 0.46, 0.505],
};
const MAX = PLATE_COUNT * 6;
const stream = (size: number) => new BufferAttribute(new Float32Array(MAX * 4 * size), size).setUsage(DynamicDrawUsage);
const p = new Vector3();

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
    const material = new MeshBasicNodeMaterial({ map: atlas(), vertexColors: true });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    group.add(this.mesh);
  }

  clear() {
    this.count = 0;
  }

  /** z is the signed distance along the face normal. The rear and left read outwards too. */
  private board(
    car: Vehicle,
    rect: Cell,
    z: number,
    y: number,
    width: number,
    height: number,
    yellow = false,
    side = false,
    along = 0,
  ) {
    if (this.count >= MAX) return;
    const [u, v, w, h] = rect;
    for (let i = 0; i < 4; i++) {
      const right = i === 1 || i === 2;
      const up = i >= 2;
      const offset = (right ? 0.5 : -0.5) * width * Math.sign(z);
      p.set(side ? z : offset, y + (up ? 0.5 : -0.5) * height, side ? along - offset : z)
        .applyQuaternion(car.rotation)
        .add(car.position);
      const j = this.count * 4 + i;
      this.pos.setXYZ(j, p.x, p.y, p.z);
      this.uv.setXY(j, (u + (right ? w - 2 : 2)) / SIZE, (v + (up ? 2 : h - 2)) / SIZE);
      this.tint.setXYZ(j, 1, yellow ? 0.66 : 1, yellow ? 0.02 : 1);
    }
    this.count++;
  }

  add(car: Vehicle) {
    const { kind, plateIndex } = car;
    const plate = cell(kind, plateIndex);
    if (kind === 'tram') {
      this.board(car, plate, 4.14, 2.26, 0.42, 0.22);
      this.board(car, plate, -4.14, 2.26, 0.42, 0.22);
      this.board(car, boards[car.forward.x > 0 ? 5 : 4], 4.15, 3.89, 1.38, 0.31);
      return;
    }
    if (kind === 'scooter') {
      this.board(car, plate, -0.952, 0.59, 0.22, 0.175, true);
      return;
    }
    const [a, b, y, z] = MOUNTS[kind];
    this.board(car, plate, a, y, 0.51, 0.12);
    this.board(car, plate, b, z, 0.51, 0.12, true);
    if (kind === 'taxi') {
      this.board(car, boards[0], 0.091, 1.62, 0.54, 0.135);
      this.board(car, boards[0], -0.091, 1.62, 0.54, 0.135);
      for (const side of [-1, 1]) this.board(car, boards[1], side * 0.861, 0.68, 0.65, 0.185, false, true, 0.32);
    }
    if (kind === 'patrol')
      for (const side of [-1, 1]) this.board(car, boards[2], side * 0.884, 0.669, 0.76, 0.18, false, true, 0.35);
    if (kind === 'bus') this.board(car, boards[6], 5.451, 2.37, 2.12, 0.46);
    if (kind === 'minibus') {
      this.board(car, boards[7], 3.351, 2.39, 1.4, 0.3);
      for (const side of [-1, 1]) this.board(car, boards[3], side * 1.046, 2.548, 2.35, 0.192, false, true);
    }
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
