/** The drivable graph of the map, built once from the survey. */
import { clamp, lerp } from '../../logic/math';
import { buildNetwork, type OnStreet, route, type Stretch } from '../../logic/network';
import { openEnds, road, ROADS, roadsNear, STEP } from '../../world/layout';
import { CENTRE_MARKET } from '../../world/layout';
import { JUNCTIONS } from '../../world/streets/junctions';

interface Spot {
  x: number;
  y: number;
  z: number;
}
// The covered part of Centre Street is pedestrian-only.
const centreEnd = road('CEN').z.findIndex((z) => z >= CENTRE_MARKET);
const drivable = (id: string, i: number) => id !== 'CEN' || i <= centreEnd + 1;
export const NET = buildNetwork(
  ROADS.map((r) => ({
    id: r.id,
    n: r.n,
    step: STEP,
    oneWay: r.elevated,
    ends: r.id === 'CEN' ? ([0, centreEnd] as const) : openEnds(r),
  })),
  JUNCTIONS.map((j, i) => ({
    id: `j${i}`,
    x: j.x,
    z: j.z,
    stops: j.links.filter((l) => drivable(l.road.id, l.i)).map((l) => ({ road: l.road.id, i: l.i })),
  })),
  (id, i) => ({ x: road(id).x[i], z: road(id).z[i] }),
);
/** The spot on the streets closest to a place, minding which level it is on. */
function locate(x: number, y: number, z: number): OnStreet | null {
  const far = (n: { d: number; y: number }) => n.d + Math.abs(n.y - y) * 2;
  for (const reach of [40, 160]) {
    const [near] = [...roadsNear(x, z, reach), ...roadsNear(x, z, reach, true)]
      .filter((n) => drivable(n.road.id, n.i))
      .toSorted((a, b) => far(a) - far(b));
    if (near) return { road: near.road.id, i: clamp(near.i, ...openEnds(near.road)) };
  }
  return null;
}
/** The quickest way by road between two places. */
export function directions(a: Spot, b: Spot): Stretch[] {
  const [from, to] = [locate(a.x, a.y, a.z), locate(b.x, b.y, b.z)];
  return from && to ? route(NET, from, to) : [];
}
/** Point on a road at fractional sample `s`, offset sideways by `o` metres. */
export function onRoad(id: string, s: number, o: number) {
  const r = road(id);
  const i = Math.max(0, Math.min(r.n - 2, Math.floor(s)));
  const t = Math.max(0, Math.min(1, s - i));
  const [tx, tz] = [lerp(r.tx[i], r.tx[i + 1], t), lerp(r.tz[i], r.tz[i + 1], t)];
  return {
    x: lerp(r.x[i], r.x[i + 1], t) - tz * o,
    z: lerp(r.z[i], r.z[i + 1], t) + tx * o,
    y: lerp(r.y[i], r.y[i + 1], t),
    tx,
    tz,
  };
}
