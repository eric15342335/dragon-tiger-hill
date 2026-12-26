/** Lands Department polygons and heights. Keep actual survey rings, including holes. */
import { z as zod } from 'zod';

import { type Survey, toGame } from './references';

export interface Point {
  x: number;
  z: number;
}

export interface Outline extends Point {
  id: string;
  name: string;
  kind: string;
  base: number | null;
  top: number | null;
  storeys: number | null;
  rings: Point[][];
  /** Full footprint in square game metres, including any area beyond the edge. */
  area: number;
}

interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const ring = zod.array(zod.tuple([zod.number(), zod.number()])).min(4);
const dataset = zod.object({
  crs: zod.object({ properties: zod.object({ name: zod.literal('EPSG:4326') }) }),
  features: zod
    .array(
      zod.object({
        properties: zod.object({
          BuildingCSUID: zod.string().min(1),
          BuildingNameEN: zod.string().nullable(),
          BuildingNameTC: zod.string().nullable(),
          BuildingBlockType: zod.string(),
          BaseHeight: zod.number().nullable(),
          TopHeight: zod.number().nullable(),
          Storeys: zod.number().nullable(),
        }),
        geometry: zod.object({
          type: zod.literal('MultiPolygon'),
          coordinates: zod.array(zod.array(ring).min(1)).min(1),
        }),
      }),
    )
    .min(1),
});

/** Area centroid by shoelace sums. GeoJSON holes subtract regardless of winding. */
export function measure(rings: Point[][]) {
  let twice = 0,
    x = 0,
    z = 0;
  for (const [i, points] of rings.entries()) {
    let sum = 0,
      sx = 0,
      sz = 0;
    let a = points.at(-1);
    if (!a) continue;
    for (const b of points) {
      const cross = a.x * b.z - b.x * a.z;
      sum += cross;
      sx += (a.x + b.x) * cross;
      sz += (a.z + b.z) * cross;
      a = b;
    }
    const sign = Math.sign(sum) * (i === 0 ? 1 : -1);
    twice += sign * sum;
    x += sign * sx;
    z += sign * sz;
  }
  return { x: twice ? x / (3 * twice) : 0, z: twice ? z / (3 * twice) : 0, area: twice / 2 };
}

// Keep the half-plane with nonnegative signed distance. The signed area also
// handles a concave outline split into several pieces by the clipping line.
function clip(points: Point[], distance: (point: Point) => number) {
  const kept: Point[] = [];
  let a = points.at(-1);
  if (!a) return kept;
  let from = distance(a);
  for (const b of points) {
    const to = distance(b);
    if (from < 0 !== to < 0) {
      const t = from / (from - to);
      kept.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
    if (to >= 0) kept.push(b);
    a = b;
    from = to;
  }
  return kept;
}

/** Count slivers crossing the boundary even if all vertices are outside. */
export function areaInside(rings: Point[][], bounds: Bounds) {
  return measure(
    rings.map((points) => {
      let p = clip(points, (a) => a.x - bounds.minX);
      p = clip(p, (a) => bounds.maxX - a.x);
      p = clip(p, (a) => a.z - bounds.minZ);
      return clip(p, (a) => bounds.maxZ - a.z);
    }),
  ).area;
}

export async function readOutlines(survey: Survey, bounds: Bounds): Promise<Outline[]> {
  const source = Bun.file('references/files/map/government-buildings.geojson');
  if (!(await source.exists()))
    throw new Error('Run bun run references first to download the Lands Department building outlines.');
  const { features } = dataset.parse(await source.json());
  const result: Outline[] = [];
  const ids = new Set<string>();
  for (const { properties: p, geometry } of features) {
    for (const [part, polygon] of geometry.coordinates.entries()) {
      const id = part ? `${p.BuildingCSUID}:${part}` : p.BuildingCSUID;
      if (ids.has(id)) throw new Error(`Duplicate building identifier ${id}`);
      ids.add(id);
      const rings = polygon.map((coords) => {
        const [lon0, lat0] = coords[0];
        const [lon1, lat1] = coords[coords.length - 1];
        if (lon0 !== lon1 || lat0 !== lat1) throw new Error(`Unclosed building outline ${id}`);
        return coords.slice(0, -1).map(([lon, lat]) => toGame({ lon, lat }, survey));
      });
      const shape = measure(rings);
      if (shape.area <= 0) throw new Error(`Invalid building area ${id}`);
      if (areaInside(rings, bounds) <= 1e-8) continue;
      result.push({
        id,
        name: p.BuildingNameEN ?? p.BuildingNameTC ?? '',
        kind: p.BuildingBlockType,
        base: p.BaseHeight,
        top: p.TopHeight,
        storeys: p.Storeys,
        rings,
        ...shape,
      });
    }
  }
  if (!result.length)
    throw new Error('No outlines intersect the playable area. Check the projection and survey extent.');
  return result;
}
