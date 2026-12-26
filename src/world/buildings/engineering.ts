/**
 * University Street, engineering section. On OSM way 182670424, walking
 * west from A2 puts Haking Wong, Lee Hall and Chow Yei Ching on the left.
 * Keep the measured east-west centres and straighten the three slight
 * offsets onto a shared frontage. The walk behind them still leads to the
 * lift and Lily Pond. HKU Estates routes 4–6 put the upper and lower walks
 * on 5/F and 4/F of Haking Wong. See references/places.json for photos.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { addLight } from '../atmosphere/lightmap';
import { railing, solid } from '../colliders';
import { paint } from './arch';
import { approach } from './campus-hillside';
import { fac } from './facade';
import { HORIZONTAL, signUV } from './signs';

const lower = 56.07,
  upper = 59.6;
const paving: Style = { mat: 'paver', c: [1.18, 1.18, 1.15] };
const terracotta: Style = { mat: 'brick', c: [1.3, 1.52, 1.67] };
const frame = paint('#bd7354');
const brown = paint('#6b514e'),
  bronze = paint('#65524d', 0.4, 0.36),
  cream = paint('#ece6db');
const dark = paint('#303838'),
  rail = paint('#7e8780', 0.31, 0.67);
const glass: Style = { mat: 'glass', c: hex('#95cbb9'), a: [0.32, 0, 0, 0] };
const lamp: Style = { mat: 'neon', c: hex('#fff1ce'), a: [0, 0, 3, 0] };
const leaves = paint('#759342');

function block(k: GeometryBuilder, s: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
  k.box(s, x, y, z, w, h, d);
  solid(k, x, y, z, w, h, d);
}
function label(k: GeometryBuilder, name: string, x: number, y: number, z: number, w: number) {
  const id = HORIZONTAL.findIndex((s) => s.zh === name);
  if (id < 0) throw Error('Missing University Street sign ' + name);
  const l = x - w / 2,
    r = x + w / 2;
  k.quad(
    { mat: 'sign', a: [0, 0, 0.55, 0] },
    [l, y, z],
    [r, y, z],
    [r, y + w / 5, z],
    [l, y + w / 5, z],
    signUV('h', id),
  );
}

// The Lands base sometimes lies below the occupied podium. In particular,
// only the storeys from 4/F up are visible along University Street.
export const engineeringSites = [
  { name: 'Chow Yei Ching Building', surveyId: '3199616023T20050430', x: -142.55, z: 32.5, w: 21.3 },
  { name: 'Simon K.Y. Lee Hall', surveyId: '3203816019T20050430', x: -115.4, z: 32.5, w: 24.5 },
  { name: 'Haking Wong Building', surveyId: '3209316015T20050430', x: -82.7, z: 32.5, w: 39.8 },
] as const;

function doors(k: GeometryBuilder, w: number, title: string, level: string) {
  const panel = fac(hex('#383b39'), 0.87, 0.38, 3, 1.5, 3.3, 1.42, 3.1);
  k.box(panel, 0, 0, 9.08, w - 1.5, 3.23, 0.21, 'tbnew');
  k.box(glass, 0, 0, 9.22, w - 1.5, 3.22, 0.045, 'tbnew');
  for (const side of [-1, 1]) {
    k.box(cream, side * 2.48, 0, 9.21, 0.38, 3.26, 0.48);
  }
  block(k, bronze, 0, 0, 9.15, 4.52, 3.3, 0.34);
  k.box(panel, 0, 0, 9.36, 4.48, 2.34, 0.1, 'tbnew');
  if (title === '李國賢堂') {
    const frost = paint('#d6d2bd', 0.51, 0.05, 0.12);
    k.box(frost, 0, 0.12, 9.43, 4.37, 0.83, 0.027, 'tbnew');
    for (const y of [1.1, 1.22, 1.34]) k.box(frost, 0, y, 9.43, 4.37, 0.051, 0.027, 'tbnew');
  }
  for (const side of [-1, 1]) k.box(rail, side * 0.12, 0.91, 9.47, 0.05, 0.62, 0.1);
  label(k, title, 0, 2.31, 9.445, 3.73);
  if (level) label(k, level, 4.37, 1.4, 9.27, 2.91);
  k.box(lamp, 0, 3.07, 9.44, 4.26, 0.05, 0.18);
}

function academic(k: GeometryBuilder, site: (typeof engineeringSites)[number]) {
  const { w, name } = site;
  const hall = name === 'Simon K.Y. Lee Hall',
    chow = name === 'Chow Yei Ching Building';
  const title = hall ? '李國賢堂' : chow ? '周亦卿樓' : '黃克競樓';
  const base = 7.1;
  block(k, brown, 0, -1, 0, w, base + 1, 18);
  const rear = fac(hex('#654e4a'), 0.44, 0.38, 3, 2.66, 3.55, 2.35, 1.61);
  k.box(rear, 0, 0, -9.08, w - 1.92, base, 0.18, 'tbsew');
  for (const y of [0.4, 3.96, 6.79]) k.box(bronze, 0, y, -9.19, w - 1.64, 0.18, 0.45, 's');
  doors(k, w, chow ? '周亦卿樓上落貨區' : hall ? '徐朗星文娛中心' : '黃克競樓', hall || chow ? '' : '4/F');
  k.at(0, upper - lower, 0, 0, () => doors(k, w, title, hall || chow ? '' : '5/F'));
  // From the original podium sill to the parapet. The Lee residence
  // stands on an amenities centre, with the narrow return at its east end.
  const h = chow ? 57.1 : hall ? 34.3 : 31.78;
  const n = chow ? 12 : hall ? 9 : 6,
    pitch = (h - base - 1.2) / n;
  const depth = chow ? 18 : hall ? 10.2 : 13.7;
  const offset = chow ? 0 : hall ? -0.6 : -0.7;
  const wall = chow ? terracotta : brown;
  block(k, wall, 0, base, offset, w, h - base - 1.2, depth);
  block(k, bronze, 0, h - 1.2, offset, w + 0.14, 0.32, depth + 0.14);
  block(k, brown, w / 4, h - 0.88, offset, 5.3, 0.88, 4.26);
  for (let side = 0; side < 4; side++) {
    const width = side % 2 === 0 ? w : depth;
    const z = (side % 2 === 0 ? depth : w) / 2;
    const cols = Math.round((width - 1.3) / (hall ? 2 : chow ? 2.47 : 2.96));
    const cw = (width - 1.3) / cols;
    const strip = fac(
      hex(chow ? '#7a4534' : '#514340'),
      0.32 + side * 0.36,
      hall ? 0.65 : 0.42,
      3,
      cw,
      pitch,
      cw - 0.18,
      hall ? 1.38 : 1.84,
    );
    k.at(0, base, offset, (side * Math.PI) / 2, () => {
      k.box(strip, 0, 0, z + 0.03, width - 1.3, pitch * n, 0.1, 'tbnew');
      if (chow) {
        for (let i = 0; i <= cols; i++)
          k.box(frame, (i - cols / 2) * cw, 0, z + 0.28, 0.32, pitch * n + (i % 3 === 1 ? 0.62 : 1.16), 0.68, 'n');
        for (let i = 0; i <= n; i++) k.box(frame, 0, i * pitch, z + 0.28, width - 1.02, 0.34, 0.63, 'n');
      } else {
        for (let i = 0; i < n; i++) {
          k.box(brown, 0, i * pitch, z + 0.17, width - 1.2, hall ? 0.68 : 0.9, 0.38, 'n');
          if (!hall || side % 2) continue;
          for (let j = 0; j < cols; j++) {
            const x = (j + 0.25 - cols / 2) * cw,
              y = i * pitch + 0.67;
            k.box(cream, x, y, z + 0.18, 0.62, 0.44, 0.56, 'n');
            k.box(dark, x, y + 0.07, z + 0.47, 0.46, 0.28, 0.03, 'tbnew');
          }
        }
      }
    });
  }
  if (hall) {
    // A dark glazed staircase breaks the banks of room windows.
    block(k, fac(hex('#36494f'), 0.61, 0.22, 3, 1.1, pitch, 1.05, 1.54), -w / 2 + 2.5, base, 5.37, 4.91, h - base, 1.8);
    block(k, brown, w / 2 - 2.6, base, 5.52, 4.4, h - base + 0.91, 2.1);
  }
}

function plantedEdge(k: GeometryBuilder, x: number, y: number, z: number, w: number) {
  block(k, bronze, x, y, z, w, 0.53, 0.7);
  block(k, leaves, x, y + 0.53, z, w - 0.04, 0.28, 0.64);
  for (const d of [-0.94, 0.12, 0.73]) k.box(paint('#587d35'), x + d, y + 0.81, z, 0.67, 0.065, 0.55, 'b');
}
function balustrade(k: GeometryBuilder, x: number, z: number, w: number, ry = 0) {
  k.at(x, upper, z, ry, () => {
    k.box(rail, w / 2, 1.04, 0, w, 0.07, 0.09);
    k.box(glass, w / 2, 0.16, 0, w, 0.81, 0.04);
    const n = Math.ceil(w / 2.6);
    for (let i = 0; i <= n; i++) k.box(rail, (w * i) / n, 0, 0, 0.055, 1.06, 0.055);
    railing(k.world(0, 0, 0), k.world(w, 0, 0));
  });
}
export function buildEngineering(k: GeometryBuilder) {
  for (const site of engineeringSites) k.at(site.x, lower, site.z, Math.PI, () => academic(k, site));
  // Visible face of the walkway and the two public stair flights.
  // Carry the path on its own slab. The terrain collider dips below
  // the level pad between the end of the A2 bridge and the first tread.
  block(k, paving, -60, 55.34, -9.12, 4.18, 0.68, 33.76);
  block(k, paving, -105.5, lower - 0.68, 20.35, 99, 0.68, 6.3);
  block(k, paving, -59, lower - 0.68, 27.25, 6, 0.68, 7.5);
  block(k, terracotta, -105.5, upper - 0.4, 20.35, 99, 0.3, 6.3);
  block(k, paving, -105.5, upper - 0.1, 20.35, 99, 0.1, 6.3);
  for (const x of [-151, -60]) k.at(x, upper, 17.2, Math.PI, () => approach(k, 0, 3.64, 9.2, false, { landing: 0 }));
  for (const [a, b] of [
    [-155, -152.88],
    [-149.12, -61.88],
    [-58.12, -56],
  ])
    balustrade(k, a, 17.3, b - a);
  for (const x of [-154.9, -56.1]) balustrade(k, x, 17.29, 6.14, -Math.PI / 2);
  for (const [a, b] of [
    [-155, -153.2],
    [-131.9, -127.65],
    [-103.15, -102.6],
    [-62.8, -56],
  ])
    balustrade(k, a, 23.4, b - a);
  // The upper walk is lit below the glass strip. The lower restaurant
  // terrace remains open underneath it, with planted beds on its outer edge.
  block(k, cream, -105.5, upper + 3.39, 21.2, 98.96, 0.23, 4.65);
  block(k, glass, -105.5, upper + 3.39, 18.03, 98.96, 0.16, 1.69);
  for (let i = 0; i <= 18; i++) {
    const x = -154.3 + i * 5.42;
    for (const y of [lower, upper]) {
      if (y === upper && Math.min(Math.abs(x + 151), Math.abs(x + 60)) < 2.6) continue;
      block(k, cream, x, y, 17.92, 0.42, y === upper ? 3.44 : 3.13, 0.44);
      k.box(lamp, x + 0.28, y + 3.06, 20.18, 0.21, 0.05, 2.83);
      if (i < 18 && (y === lower || (i > 0 && i < 17))) plantedEdge(k, x + 2.71, y, 17.91, 3.27);
    }
    k.box(cream, x, upper + 3.16, 20.35, 0.24, 0.24, 6.27);
    if (i % 2 === 0) addLight(x, 20.1, 9, '#ffefce', 0.48);
  }
}
