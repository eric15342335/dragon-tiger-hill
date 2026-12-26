/**
 * The ground floors along the streets. Every building first records its bays, because the shops of the survey can only be
 * fitted when all of them are known. Then each bay gets its window, and a sign and an awning if somebody trades there.
 */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import type { Rng } from '../../core/rng';
import { along, clearOfStory, displayFor, displayIndex, type Front, matchFronts, SHUTTER } from '../../logic/shops';
import { addLight } from '../atmosphere/lightmap';
import { solid } from '../colliders';
import { groundY, type Road, roadsNear } from '../layout';
import { driedGoods } from './dried-goods';
import { con, fac, metal } from './facade';
import { CAFE_SIGN, COPY_SHOP_SIGN, HORIZONTAL, signUV, NEIGHBOURS, TENANTS, VERTICAL, verticalIndex } from './signs';

type Tenant = (typeof TENANTS)[number];
type Neighbour = (typeof NEIGHBOURS)[number];
/** The shop fitting districts split at Water Street. Keep the same pool of
 * bays for the campus copy shop even where the public name is Bonham Road. */
export const shopDistrict = (r: Road, i: number) => (r.id === 'PFL' && r.x[i] > 86 ? 'BON' : r.id);
/** A sign that sticks out over the pavement. */
interface Blade {
  h: number;
  low: number;
  /** How far the building juts out over the bay, and how far the sign hangs in front of that. */
  depth: number;
  out: number;
  flick: number;
}
/** One shopfront, facing its street. */
interface Bay extends Front {
  x: number;
  y: number;
  z: number;
  ry: number;
  width: number;
  paint: string;
  awning?: string;
  blade?: Blade;
  /** How high its wall goes above `y`, where that is lower than a hanging sign. */
  roof?: number;
  /** The sign of an invented shop, which keeps its place whatever the survey says. */
  invented?: number;
}
export const bays: Bay[] = [];
/** Where the real shops ended up, for the large map. */
export const fronts: { x: number; z: number; name: string; zh: string; opens: number; duration: number }[] = [];
const corners: Bay[] = [];
/** Use the side wall of an existing corner building, just proud of the masonry. */
function sideWindows(k: GeometryBuilder, w: number, d: number, ry: number, paint: string) {
  if (Math.abs(Math.sin(ry)) > 0.1) return;
  const n = Math.floor(d / 5);
  const width = (d - 1) / n;
  for (const side of [-1, 1])
    for (let i = 0; i < n; i++) {
      const [x, y, z] = k.world(side * (w / 2 + 0.04), 0, (i - (n - 1) / 2) * width);
      const facing = ry + (side * Math.PI) / 2;
      const street = roadsNear(x, z, 12).find(
        (p) => (p.road.id === 'WAT' || p.road.id === 'CEN') && p.side * Math.sin(facing) > 0,
      );
      if (!street) continue;
      const heights = [-0.5, 0, 0.5].map((t) => groundY(x + 0.4 * Math.sin(facing), z + t * width) - y);
      if (Math.max(...heights) > 0.1 || Math.min(...heights) < -0.65) continue;
      corners.push({ road: street.road.id, side: street.side, at: z, x, y, z, ry: facing, width, paint });
    }
}

/** Height of the ground floor. */
const STOREY = 4.3;
/** A bay is a wall instead of a shop where the street buries this much of it. */
const BURIED = 0.9;
/** Least height of a hanging sign above the pavement. */
const HEADROOM = 3.1;
const AWNINGS = ['#1f6e54', '#b23a26', '#d9b13b', '#2b5f94', '#e6e0d0'];
/** How far the street has climbed above a building's doorstep, at a spot in front of it. */
function climb(k: GeometryBuilder, x: number, z: number) {
  const p = k.world(x, 0, z);
  return groundY(p[0], p[2]) - p[1];
}
/** Takes numbers nobody needs any more, because every building after this one depends on how many were taken. */
const skip = (r: Rng, times: number) => {
  for (let i = 0; i < times; i++) r();
};

/** Records the bays of a building, and draws the walls between and beside them. `first` is the sign of an invented shop. */
export function shopfront(k: GeometryBuilder, r: Rng, w: number, d: number, first?: number) {
  const n = Math.max(1, Math.round(w / 5.5));
  const width = w / n;
  const ry = Math.atan2(k.m.elements[8], k.m.elements[10]);
  const paint = r.pick(['#cec7b3', '#aba99f', '#ddcaae', '#c1cdc4']);
  sideWindows(k, w, d, ry, paint);
  k.box({ ...con, c: hex(paint) }, 0, 0, 0, w, STOREY, d, 'tbs');
  for (let i = 0; i < n; i++) {
    const middle = -w / 2 + width * (i + 0.5);
    const [x, y, z] = k.world(middle, 0, d / 2);
    const street = roadsNear(x, z, 22).find(
      ({ road, i: at }) => Math.abs(Math.sin(ry) * road.tx[at] + Math.cos(ry) * road.tz[at]) < 0.2,
    );
    const rise = Math.max(...[-width / 2, width / 2].map((e) => climb(k, middle + e, d / 2 + 0.5)));
    skip(r, 2);
    const awning = r.chance(0.55) ? r.pick(AWNINGS) : undefined;
    if (r.chance(0.6)) skip(r, 4 * r.int(1, 3));
    if (!street || rise > BURIED) {
      k.box(con, middle, 0, d / 2, width, STOREY, 0.2);
      continue;
    }
    const id = shopDistrict(street.road, street.i);
    const invented = i === 0 ? first : undefined;
    bays.push({ road: id, side: street.side, at: along(id, x, z), x, y, z, ry, width, paint, awning, invented });
  }
}

/** Hangs a sign on the nearest bay of the building that has just been recorded. */
export function verticalSign(k: GeometryBuilder, r: Rng, x: number, low: number, z: number, invented?: number) {
  const h = r.range(4.2, 6.6);
  const out = r.range(1, 1.5);
  const flick = r.chance(0.12) ? 0.3 : 0;
  skip(r, 1);
  const [px, , pz] = k.world(x, 0, z);
  const away = (b: Bay) => Math.hypot(b.x - px, b.z - pz);
  const [bay] = bays
    .slice(-4)
    .filter((b) => b.invented === invented)
    .toSorted((a, b) => away(a) - away(b));
  if (!bay || away(bay) > 7) return;
  const depth = Math.max(0.9, (px - bay.x) * Math.sin(bay.ry) + (pz - bay.z) * Math.cos(bay.ry));
  bay.blade = { h, out, flick, low, depth };
}

/** Hours as the shaders read them, from 0 to 1. An invented shop has no closing time. */
interface Hours {
  opens: number;
  duration: number;
}
function hang(k: GeometryBuilder, ry: number, id: number, { opens, duration }: Hours, b: Blade, roof = Infinity) {
  const index = verticalIndex(id);
  if (index < 0) return;
  const { bg, c, style } = VERTICAL[index];
  const box = style === 'box';
  const square = VERTICAL[index].mark !== undefined;
  const w = square ? 1.12 : b.h / 4;
  const h = square ? w : b.h;
  // Keep the square lightboxes outside the outer rail of the bamboo scaffold.
  const reach = square ? 2.85 : b.depth + b.out;
  const z = reach + w / 2;
  const y = Math.max(b.low, climb(k, 0, z) + HEADROOM);
  const lit: Style = { mat: 'sign', a: [opens, b.flick, box ? 1.6 : 2.5, duration] };
  for (const s of [-1, 1]) {
    const [x, e] = [s * 0.13, (s * w) / 2];
    k.quad(lit, [x, y, z + e], [x, y, z - e], [x, y + h, z - e], [x, y + h, z + e], signUV('v', index));
  }
  k.box(metal('#2a2d2d'), 0, y - 0.05, z, 0.24, h + 0.1, w + 0.06, 'ew');
  for (const q of [0.2, 0.85]) k.box(metal('#3a3f3e'), 0, y + h * q, reach / 2, 0.08, 0.08, reach + 0.2);
  // a single storey has no wall up there for the brackets, so a post on its roof carries them
  const top = y + h * 0.85 + 0.04;
  if (top > roof) k.box(metal('#3a3f3e'), 0, roof, 0, 0.1, top - roof, 0.1);
  const p = k.world(0, 0, z);
  addLight(p[0], p[2], 10, box ? bg : c, 0.44, { dx: Math.sin(ry), dz: Math.cos(ry), w: w / 2 });
}

const INVENTED = new Map([
  [CAFE_SIGN, displayIndex('teahouse')],
  [COPY_SHOP_SIGN, displayIndex('convenience')],
]);
/** Shallow stacks against the jamb, leaving two metres between the display and the kerb. */
function stock(k: GeometryBuilder, b: Bay, tenant: Tenant | Neighbour) {
  const { category, en, id } = tenant;
  if (!('osm' in tenant) && (category === 'seafood' || category === 'chinese-medicine')) {
    driedGoods(k, b.width, category, id);
    return;
  }
  const produce = category === 'fruit' || en === 'Wellcome' || en === 'PARKnSHOP';
  const dried = category === 'seafood';
  if (!produce && !dried && !['7-Eleven', 'Circle K', '759 Store'].includes(en)) return;
  const x = (id % 2 ? 1 : -1) * (b.width / 2 - 0.72);
  const [wx, , wz] = k.world(x, 0, 0.48);
  const near = roadsNear(wx, wz, 14);
  if (!near.some((p) => p.road.id === b.road && p.road.walk >= 2.5) || near.some((p) => p.d - p.road.hw < 2)) return;
  const floor = climb(k, x, 0.28);
  if (Math.abs(floor) > 0.14 || [-0.44, 0.44].some((dx) => Math.abs(climb(k, x + dx, 0.48) - floor) > 0.04)) return;
  // The crates project from the jamb. Match the stack, leaving the clear lane in front.
  solid(k, x, floor, 0.26, 0.78, 0.87, 0.4);
  if (produce || dried) {
    k.box(metal('#39352c'), x, floor, 0.26, 0.78, 0.53, 0.4, 'bn');
    k.box(metal(dried ? '#d34e1c' : '#226744'), x, floor + 0.53, 0.26, 0.88, 0.24, 0.44, 'bn');
    for (let i = 0; i < 3; i++)
      k.box(
        metal(dried ? '#c88c4d' : ['#cc3626', '#efab37', '#9eb944'][i]),
        x + (i - 1) * 0.27,
        floor + 0.77,
        0.26,
        0.25,
        0.1,
        0.36,
        'bn',
      );
  } else {
    for (let i = 0; i < 3; i++) {
      const y = floor + i * 0.29;
      k.box(metal(i % 2 ? '#b47942' : '#e6c692'), x, y, 0.26, 0.78, 0.29, 0.4, 'bn');
      k.box(metal('#f5ecd3'), x, y + 0.07, 0.469, 0.32, 0.14, 0.015, 'tbenw');
    }
  }
}
/** Salt of maimai DX, on a lightbox against the glass of a game centre. */
function poster(k: GeometryBuilder, b: Bay, { en }: Tenant, { opens, duration }: Hours) {
  const w = en === 'GAMEZONE' ? 1.4 : 1;
  const [low, high, z] = [2.85 - 1.5 * w, 2.85, 0.08];
  const left = 0.3 - b.width / 2;
  const right = left + w;
  k.box(metal('#dfe6f5'), left + w / 2, low - 0.04, z / 2 - 0.01, w + 0.08, high - low + 0.08, z, 'n');
  // the picture lies on its side in the atlas
  k.quad(
    { mat: 'sign', a: [opens, 0, 0.45, duration] },
    [right, low, z],
    [right, high, z],
    [left, high, z],
    [left, low, z],
    signUV('poster'),
  );
  const [x, , y] = k.world(left + w / 2, 0, 0.8);
  addLight(x, y, 5, '#b9c8ff', 0.15);
}
/** Draws one bay in its own frame, with the glass at z = 0. */
function dress(k: GeometryBuilder, b: Bay, display: number, shop?: Tenant | Neighbour) {
  const id = b.invented ?? shop?.id;
  const { width: w, ry } = b;
  const real = shop && 'osm' in shop;
  const [opens, duration] = real ? [shop.opens / 255, shop.duration / 255] : [0, 96 / 255];
  // On a slope, put a shorter window above a solid plinth, clear of the uphill pavement.
  const width = w - 0.45;
  const rise = Math.max(...[-width / 2, 0, width / 2].map((x) => climb(k, x, 0.4)));
  const base = rise > 0.1 ? rise : 0;
  const height = STOREY - base;
  if (base) k.quad(con, [-w / 2, 0, 0], [w / 2, 0, 0], [w / 2, base, 0], [-w / 2, base, 0], [0, 0, w, base]);
  const wall: Style = {
    ...fac(hex(b.paint), opens, duration, 2, w, height, width, 3.12 - base),
    a: [opens, duration, 2, display],
  };
  k.quad(wall, [-w / 2, base, 0], [w / 2, base, 0], [w / 2, STOREY, 0], [-w / 2, STOREY, 0], [0, 0, w, height]);
  k.box(metal('#555b59'), 0, 3.21, 0.088, w - 0.24, 0.13, 0.18, 'n');
  if (id === undefined) return;

  const edge = w / 2 - 0.15;
  const hours = { opens, duration: real ? duration : 0 };
  const fascia: Style = { mat: 'sign', a: [opens, 0, 1.18, hours.duration] };
  const branded = HORIZONTAL[id].mark !== undefined;
  const half = branded ? Math.min(edge, 2.59) : edge;
  const dh = branded ? half / 4.8 : 0.54;
  k.quad(
    fascia,
    [-half, 3.89 - dh, 0.36],
    [half, 3.89 - dh, 0.36],
    [half, 3.89 + dh, 0.36],
    [-half, 3.89 + dh, 0.36],
    signUV('h', id),
  );
  k.box(metal('#33302c'), 0, 3.32, 0.17, w - 0.24, 1.14, 0.34, 'n');
  // up a steep street the next fascia is at head height
  solid(k, 0, 3.32, 0.17, w - 0.24, 1.14, 0.34);
  // the door jambs stand out from the glass and leave the pavement free
  for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.box({ ...con, c: hex(b.paint) }, x, 0, 0.065, 0.2, 3.31, 0.14, 'tbn');
  if (!branded && b.awning && climb(k, 0, 1.35) < 0.23) {
    const cloth: Style = { mat: 'prop', c: hex(b.awning), a: [0.8, 0, 0.02, 0] };
    k.sheet(cloth, [-edge, 2.85, 1.35], [edge, 2.85, 1.35], [edge, 3.28, 0.23], [-edge, 3.28, 0.23]);
  }
  if (shop) stock(k, b, shop);
  if (real && shop.category === 'amusement') poster(k, b, shop, hours);
  const blade =
    b.blade ?? (!branded && (!real || id % 2) ? undefined : { h: 4.4, out: 0.8, flick: 0, low: 5, depth: 1.4 });
  if (blade) hang(k, ry, id, hours, blade, b.roof);
  const p = k.world(0, 0, 1.25);
  addLight(p[0], p[2], 8, '#ffe4b4', 0.32);
  addLight(b.x, b.z, 4, HORIZONTAL[id].bg, 0.33, { dx: Math.cos(ry), dz: -Math.sin(ry), w: edge - 0.15 });
}

/** The copy shop of the story takes the first bay on Pok Fu Lam Road near the campus. */
export function placeCopyShop() {
  const bay = bays.find((b) => b.road === 'PFL' && b.at > -120);
  if (bay) bay.invented = COPY_SHOP_SIGN;
}
const fit = (free: readonly Bay[], tenants = TENANTS) =>
  matchFronts(
    free.filter((b) => clearOfStory(b.x, b.z)),
    tenants,
  );
/** The shops of the survey that no bay is left for. */
export function homeless() {
  // Only the original survey determines the solid shophouses and the navigation mesh.
  const survey = TENANTS.filter((s) => !s.osm.startsWith('licence/'));
  const housed = new Set(fit(bays, survey).values());
  return survey.filter((shop) => !housed.has(shop));
}
/** Moves the shops in and draws every bay. */
export function dressShopfronts(k: GeometryBuilder) {
  bays.push(...corners);
  corners.length = 0;
  const free = bays.filter((b) => b.invented === undefined);
  const shops = new Map<Bay, Tenant | Neighbour>(fit(free));
  const views = new Map<Bay, number>();
  const available = [...NEIGHBOURS];
  for (const row of Map.groupBy(free, (b) => b.road + b.side).values()) {
    row.sort((a, b) => a.at - b.at);
    for (const [i, b] of row.entries()) {
      // a game centre stands where an invented shop was, so the shops after it stay the same
      if (shops.get(b)?.category === 'amusement') available.shift();
      if (shops.has(b)) continue;
      const next = shops.get(row[i + 1]),
        prev = shops.get(row[i - 1]);
      const distinct = (s: Neighbour) =>
        [prev, next].every((n) => !n || displayFor(n.category) !== displayFor(s.category));
      const trade = i % 2 === 0 ? 'seafood' : 'chinese-medicine';
      const market =
        b.road === 'DVR' && b.x > 0 && i % 3 === 0
          ? available.findIndex((s) => s.category === trade && distinct(s))
          : -1;
      const at = market < 0 ? available.findIndex(distinct) : market;
      if (at < 0) throw new Error('No shopfront left');
      const [neighbour] = available.splice(at, 1);
      shops.set(b, neighbour);
    }
    let previous = -1;
    for (const b of row) {
      const tenant = shops.get(b);
      if (!tenant) continue;
      const name = tenant.en || tenant.zh;
      const base = displayFor(tenant.category, name);
      const alternate = displayFor(tenant.category, name, 1);
      const view = previous === base ? alternate : previous === alternate ? base : tenant.id % 2 ? alternate : base;
      views.set(b, view);
      previous = view;
    }
  }
  fronts.length = 0;
  for (const b of bays) {
    const shop = shops.get(b);
    if (shop && 'osm' in shop && views.get(b) !== SHUTTER) {
      const { en, zh, opens, duration } = shop;
      fronts.push({ x: b.x, z: b.z, name: en || zh, zh: zh || en, opens, duration });
    }
    k.at(b.x, b.y, b.z, b.ry, () => dress(k, b, views.get(b) ?? INVENTED.get(b.invented ?? -1) ?? SHUTTER, shop));
  }
  bays.length = 0;
}
