/**
 * Des Voeux Road West. The orange price cards, red tubs of cuttlefish,
 * and fish hanging in paper sleeves are based on the September 2024
 * R12S 01 and 09 photos indexed in references/research/shops/first-search.json.
 * Ko Shing Street's apothecaries keep their jars above banks of small drawers.
 */
import { CylinderGeometry, Matrix4, OctahedronGeometry } from 'three/webgpu';

import type { GeometryBuilder } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import { groundY, roadsNear } from '../layout';
import { move, paint } from './arch';
import { PRICES, signUV } from './signs';

const mahogany = paint('#53241c');
const brass = paint('#ddaa44', 0.37, 0.65);
const vermilion = paint('#ba2c22', 0.47);
const linen = paint('#f4e8cd');
const rim = paint('#e0b781');
const paper = paint('#fff6ea');
const cardboard = paint('#b88857');
const teal = paint('#138390');
const glass = paint('#abc6c1', 0.2, 0.25);
const stock = ['#924a20', '#ecbb67', '#7a432d', '#de792f', '#d9b18b', '#f3d090'].map((c) => paint(c));
const grain = new OctahedronGeometry(1);
const sack = new CylinderGeometry(0.197, 0.16, 0.6, 8, 1, true);
const cuff = new CylinderGeometry(0.215, 0.213, 0.069, 8, 1, true);
const fill = new CylinderGeometry(0.12, 0.206, 0.065, 8);
const fish = new CylinderGeometry(0.036, 0.087, 0.44, 5, 1, true);
const sleeve = new CylinderGeometry(0.09, 0.097, 0.28, 5);
const jar = new CylinderGeometry(0.133, 0.133, 0.36, 7, 1, true);
const cap = new CylinderGeometry(0.126, 0.143, 0.071, 7);

function ticket(k: GeometryBuilder, x: number, y: number, z: number, title: string) {
  const id = PRICES.indexOf(title);
  k.box(rim, x, y, z, 0.48, 0.184, 0.018, 'n');
  if (id >= 0)
    k.quad(
      { mat: 'sign', a: [0, 0, 0.24, 0] },
      [x - 0.23, y + 0.01, z + 0.012],
      [x + 0.23, y + 0.01, z + 0.012],
      [x + 0.23, y + 0.174, z + 0.012],
      [x - 0.23, y + 0.174, z + 0.012],
      signUV('price', id),
    );
}

/** Bright plastic trays of flaked squid in overlapping rows. */
function seafood(k: GeometryBuilder, seed: number) {
  k.box(cardboard, 0, -0.04, 0.264, 1.27, 0.74, 0.47, 'bn');
  k.box(rim, 0, 0.22, 0.502, 1.28, 0.067, 0.019, 'n');
  k.box(mahogany, 0, 0.38, 0.502, 1.28, 0.021, 0.018, 'n');
  for (const side of [-1, 1]) {
    const x = 0.324 * side;
    const h = side < 0 ? 0.87 : 0.99;
    k.box(side < 0 ? vermilion : teal, x, 0.7, 0.26, 0.633, h - 0.7, 0.48, 'bn');
    k.box(stock[(seed + 2 + side) % 6], x, h - 0.01, 0.26, 0.59, 0.06, 0.425, 'bn');
    for (let i = 0; i < 5; i++) {
      k.add(
        stock[(seed + 2 + side + (i % 2)) % 6],
        grain,
        new Matrix4()
          .makeScale(0.082, 0.046, 0.204)
          .setPosition(x + (i - 2) * 0.107, h + 0.062 + (i % 2) * 0.014, 0.259),
      );
    }
    ticket(k, x, h - 0.17, 0.521, side < 0 ? '魷魚 $180' : '瑤柱 $220');
  }
  solid(k, -0.324, 0, 0.259, 0.648, 0.946, 0.52);
  solid(k, 0.324, 0, 0.259, 0.648, 1.066, 0.52);

  // Hang the bundles over the crates so neither their ropes nor the price
  // cards intrude on the walking space in front of the counter.
  k.box(mahogany, 0, 2.52, 0.119, 1.29, 0.059, 0.25, 'n');
  for (let i = 0; i < 5; i++) {
    const x = (i - 2) * 0.244;
    const y = 1.57 + (i % 2) * 0.095;
    k.box(vermilion, x, y + 0.72, 0.175, 0.032, 2.54 - y - 0.72, 0.035, 'tb');
    const skin = stock[((seed + i) % 3) + 1];
    k.add(skin, fish, move(x, y + 0.5, 0.175));
    // Forked tails extend past the red twine.
    for (const side of [-1, 1]) {
      k.sheet(
        skin,
        [x - side * 0.023, y + 0.69, 0.19],
        [x + side * 0.03, y + 0.69, 0.19],
        [x + side * 0.106, y + 0.818, 0.197],
        [x + side * 0.01, y + 0.765, 0.199],
      );
    }
    k.add(paper, sleeve, move(x, y + 0.14, 0.175));
    k.box(vermilion, x, y + 0.66, 0.175, 0.107, 0.038, 0.113, 'tb');
  }
}

function apothecary(k: GeometryBuilder, seed: number) {
  k.box(mahogany, 0, -0.04, 0.247, 1.27, 1.02, 0.468, 'bn');
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++) {
      const x = (i - 1.5) * 0.308,
        y = j * 0.266 + 0.123;
      k.box(stock[2], x, y, 0.486, 0.29, 0.233, 0.029, 'ntbew');
      k.box(brass, x, y + 0.08, 0.507, 0.085, 0.052, 0.033, 'ntbew');
    }
  k.box(stock[2], 0, 0.94, 0.265, 1.31, 0.074, 0.515, 'n');
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.307;
    // Alternating red and brass lids, a pale reflection on the curved glass.
    k.add(stock[(seed + i) % 6], jar, move(x, 1.194, 0.26));
    k.add(i % 2 ? vermilion : brass, cap, move(x, 1.409, 0.26));
    k.box(glass, x - 0.07, 1.03, 0.377, 0.022, 0.319, 0.023, 'ntbew');
    k.box(rim, x, 1.19, 0.394, 0.17, 0.078, 0.015, 'ntbew');
  }
  ticket(k, -0.31, 0.849, 0.536, '杞子 $60');
  ticket(k, 0.31, 0.849, 0.536, '花旗參 $280');
  solid(k, 0, 0, 0.26, 1.31, 1.02, 0.52);
  solid(k, 0, 1.02, 0.26, 1.2, 0.424, 0.26);
}

function sacks(k: GeometryBuilder, seed: number, sea: boolean) {
  for (let i = 0; i < 2; i++) {
    const x = (i - 0.5) * 0.452;
    const contents = stock[(i + seed) % 6];
    k.add(linen, sack, move(x, 0.278, 0.261));
    k.add(rim, cuff, move(x, 0.555, 0.261));
    k.add(contents, fill, move(x, 0.617, 0.261));
    for (let j = 0; j < 6; j++) {
      const a = (j * Math.PI) / 3;
      k.add(
        j % 3 ? contents : stock[(i + seed + 1) % 6],
        grain,
        new Matrix4()
          .makeScale(0.067, 0.052, 0.067)
          .setPosition(x + 0.115 * Math.cos(a), 0.651, 0.261 + 0.115 * Math.sin(a)),
      );
    }
    solid(k, x, 0, 0.26, 0.41, 0.677, 0.41);
  }
  k.box(mahogany, 0, 0.34, 0.478, 0.36, 0.035, 0.11, 'n');
  ticket(k, 0, 0.285, 0.534, sea ? '瑤柱 $220' : '杞子 $60');
}

/** Check both ends of every display, including where a second street meets
 * this one. Leave two metres for pedestrians in front of the goods. */
function space(k: GeometryBuilder, x: number, half: number) {
  const [wx, y, wz] = k.world(x, 0, 0.26);
  const floor = groundY(wx, wz);
  if (Math.abs(floor - y) > 0.22) return undefined;
  for (const offset of [-half, half]) {
    const [sx, , sz] = k.world(x + offset, 0, 0.56);
    const near = roadsNear(sx, sz, 16);
    if (!near.some((n) => n.road.walk >= 2.5) || near.some((n) => n.d - n.road.hw < 2)) return undefined;
    if (Math.abs(groundY(sx, sz) - floor) > 0.035) return undefined;
  }
  return floor - y;
}

export function driedGoods(k: GeometryBuilder, width: number, category: 'seafood' | 'chinese-medicine', id: number) {
  const sea = category === 'seafood';
  if (width < 3.17) return;
  const side = id % 2 ? 1 : -1;
  const x = side * (width / 2 - 0.96);
  const floor = space(k, x, 0.66);
  if (floor !== undefined) k.at(x, floor, 0, 0, () => (sea ? seafood(k, id) : apothecary(k, id)));
  if (width < 4.4) return;
  const opposite = -side * (width / 2 - 0.78);
  const y = space(k, opposite, 0.45);
  if (y !== undefined) k.at(opposite, y, 0, 0, () => sacks(k, id, sea));
}
