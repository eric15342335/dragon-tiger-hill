/** Where streets meet, worked out from the survey. Pure, so that rules about who may be where can be tested. */
import type { Road } from '../layout';
import { CENTRE_MARKET, ROADS, roadsNear, STEP } from '../layout';

export interface Junction {
  x: number;
  z: number;
  y: number;
  r: number;
  links: { road: Road; i: number }[];
}
export const JUNCTIONS: Junction[] = [];
for (let a = 0; a < ROADS.length; a++)
  for (let b = a + 1; b < ROADS.length; b++) {
    const A = ROADS[a],
      B = ROADS[b];
    let best = 4.2,
      bi = -1,
      bj = -1;
    for (let i = 0; i < A.n; i++)
      for (let j = 0; j < B.n; j++) {
        // most are far apart, and this runs before the game can start
        if (Math.abs(A.x[i] - B.x[j]) >= best) continue;
        const d = Math.hypot(A.x[i] - B.x[j], A.z[i] - B.z[j]);
        if (d < best && Math.abs(A.y[i] - B.y[j]) < 2.6) {
          best = d;
          bi = i;
          bj = j;
        }
      }
    if (bi < 0) continue;
    const x = A.x[bi],
      z = A.z[bi],
      ex = JUNCTIONS.find((q) => Math.hypot(q.x - x, q.z - z) < 9);
    if (ex) {
      for (const l of [
        { road: A, i: bi },
        { road: B, i: bj },
      ])
        if (!ex.links.some((q) => q.road === l.road)) ex.links.push(l);
    } else
      JUNCTIONS.push({
        x,
        z,
        y: A.y[bi],
        r: Math.max(A.hw, B.hw),
        links: [
          { road: A, i: bi },
          { road: B, i: bj },
        ],
      });
  }

const arms = JUNCTIONS.flatMap((j) =>
  j.links.flatMap(({ road: r, i }) =>
    ([-1, 1] as const).map((dir) => {
      const reach = Math.max(...j.links.filter((l) => l.road !== r).map((l) => l.road.hw + l.road.walk), 0) + 2.4;
      const c = i + dir * Math.round(reach / STEP);
      const painted =
        !(r.elevated || r.hill || r.id === 'EGD') &&
        !(r.id === 'CEN' && r.z[c] > CENTRE_MARKET) &&
        c >= 3 &&
        c <= r.n - 4 &&
        !j.links.some((l) => l.road.elevated);
      return { road: r, i, c, dir, painted };
    }),
  ),
);
/** Where yellow bars are painted: across `road` at sample `c`, on the `dir` side of a junction. */
export const CROSSINGS = arms.filter((a) => a.painted);

/** Half the length of street a painted crossing takes up, with room for a shoulder, in samples. */
const BARS = 2.6 / STEP;
/** The stretches of each road where people may be on it: the bars, or the mouth of a junction that has none. */
const allowed = arms.map(({ road, i, c, painted }) => ({
  road,
  from: painted ? c - BARS : Math.min(i, c),
  to: painted ? c + BARS : Math.max(i, c),
}));
const mayCross = (road: Road, s: number) => allowed.some((a) => a.road === road && s >= a.from && s <= a.to);

/**
 * Whether a place is out on a carriageway where nobody has a reason to walk: away from every crossing, on a street that
 * has a pavement to walk on instead.
 */
export function jaywalking(x: number, y: number, z: number): boolean {
  const on = roadsNear(x, z, 12).filter((n) => n.road.walk > 0 && n.d < n.road.hw - 0.3 && Math.abs(n.y - y) < 3);
  return (
    on.length > 0 &&
    !on.some(({ road: r, i }) => mayCross(r, i + ((x - r.x[i]) * r.tx[i] + (z - r.z[i]) * r.tz[i]) / STEP))
  );
}

/** The same ground as flat pieces, four corners apiece, for the walking map to make costly. */
export function carriageways() {
  return ROADS.filter((r) => r.walk > 0 && !r.elevated).flatMap((r) =>
    Array.from({ length: r.n - 1 }, (_, i) => i)
      .filter((i) => !mayCross(r, i + 0.5))
      .map((i) => ({
        y: (r.y[i] + r.y[i + 1]) / 2,
        corners: [
          [i, -1],
          [i, 1],
          [i + 1, 1],
          [i + 1, -1],
        ].map(([k, side]) => {
          const o = side * (r.hw - 0.2);
          return [r.x[k] - r.tz[k] * o, r.z[k] + r.tx[k] * o] as const;
        }),
      })),
  );
}
