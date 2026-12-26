interface Point {
  x: number;
  z: number;
}
interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
type Kind = 'road' | 'walk' | 'steps' | 'crossing';
export interface Trace {
  kind: Kind;
  name?: string;
  zh?: string;
  raised?: boolean;
  /** Half of the usable corridor, in game metres. */
  tolerance: number;
  points: Point[];
}
type Tags = Record<string, string>;
const paths = new Set(['footway', 'pedestrian', 'path', 'corridor', 'cycleway', 'bridleway']);
function kindOf(t: Tags): Kind {
  if (t.footway === 'crossing') return 'crossing';
  if (t.highway === 'steps' || t.highway === 'ladder') return 'steps';
  return paths.has(t.highway) ? 'walk' : 'road';
}
const clean = (s: string) => s.toLowerCase().replaceAll(/[^\p{Letter}\p{Number}]/gu, '');
function names(tags: Tags) {
  const labels = [tags['name:en'], tags['name:zh'], tags.name];
  if (tags.name)
    labels.push(tags.name.replaceAll(/\p{Script=Han}/gu, ''), tags.name.replaceAll(/[^\p{Script=Han}]/gu, ''));
  return new Set(labels.filter(Boolean).map(clean).filter(Boolean));
}
const towards = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
/** Clip each segment separately so a path can leave and re-enter the playable area. */
function clip(a: Point, b: Point, bounds: Bounds) {
  let start = 0,
    end = 1;
  for (const [origin, delta, min, max] of [
    [a.x, b.x - a.x, bounds.minX, bounds.maxX],
    [a.z, b.z - a.z, bounds.minZ, bounds.maxZ],
  ]) {
    if (delta === 0) {
      if (origin < min || origin > max) return null;
      continue;
    }
    const lo = (min - origin) / delta,
      hi = (max - origin) / delta;
    start = Math.max(start, Math.min(lo, hi));
    end = Math.min(end, Math.max(lo, hi));
  }
  if (start >= end) return null;
  return { from: towards(a, b, start), to: towards(a, b, end) };
}
function segmentsOf(trace: Trace) {
  const segments = [];
  for (let i = 1; i < trace.points.length; i++) {
    const a = trace.points[i - 1],
      b = trace.points[i];
    const dx = b.x - a.x,
      dz = b.z - a.z;
    const length = Math.hypot(dx, dz);
    if (length > 0) segments.push({ a, x: dx / length, z: dz / length, length, tolerance: trace.tolerance });
  }
  return segments;
}
const tenth = (x: number) => Math.round(x * 10) / 10;
/** Sample at most 2 m apart, including all vertices. Compare to finite segments, not just control points.
 * Directions are undirected (OSM often maps opposite one-way carriageways separately). A 30° turn
 * is a different heading, even at a crossing where the distance alone might be zero.
 */
export function compareWay(geometry: Point[], tags: Tags, traces: Trace[], bounds: Bounds) {
  const kind = kindOf(tags);
  const pieces = [];
  for (let i = 1; i < geometry.length; i++) {
    const part = clip(geometry[i - 1], geometry[i], bounds);
    if (part) pieces.push(part);
  }
  if (!pieces.length) return null;
  const labels = names(tags);
  const named = traces.filter((t) => {
    if (t.kind !== kind) return false;
    if (!labels.size) return kind !== 'road' || !t.name;
    return labels.has(clean(t.name ?? '')) || labels.has(clean(t.zh ?? ''));
  });
  const raised = !!(tags.bridge && tags.bridge !== 'no') || Number(tags.layer) > 0;
  const underground = !!(tags.tunnel && tags.tunnel !== 'no') || Number(tags.layer) < 0;
  const matching = named.filter((t) => !underground && Boolean(t.raised) === raised);
  const lines = matching.flatMap(segmentsOf);
  let length = 0,
    matched = 0,
    offset = 0,
    max = 0,
    first: boolean | undefined,
    last = false;
  let worst: Point | undefined;
  for (const { from, to } of pieces) {
    const dx = to.x - from.x,
      dz = to.z - from.z;
    const len = Math.hypot(dx, dz);
    if (!len) continue;
    const steps = Math.ceil(len / 2);
    for (let j = 0; j <= steps; j++) {
      const p = towards(from, to, j / steps);
      let closest = Infinity,
        covered = false;
      for (const line of lines) {
        const x = p.x - line.a.x,
          z = p.z - line.a.z;
        const forward = x * line.x + z * line.z;
        const along = Math.min(line.length, Math.max(0, forward));
        const d = (x - line.x * along) ** 2 + (z - line.z * along) ** 2;
        closest = Math.min(d, closest);
        // A wide apron does not stretch the street beyond its end.
        if (
          Math.abs(forward - along) < 0.01 &&
          d <= line.tolerance ** 2 &&
          Math.abs(dx * line.x + dz * line.z) >= Math.cos(Math.PI / 6) * len
        )
          covered = true;
      }
      const distance = Math.sqrt(closest);
      if (!worst || distance > max) {
        worst = p;
        max = distance;
      }
      const weight = (len / steps) * (j === 0 || j === steps ? 0.5 : 1);
      length += weight;
      if (covered) matched += weight;
      first ??= covered;
      last = covered;
      offset += weight * distance;
    }
  }
  if (!length || !worst) return null;
  const status = matched === length ? 'covered' : matched > 0 ? 'partial' : 'missing';
  let reason: string | null = null;
  if (status !== 'covered') {
    if (tags.area === 'yes') reason = 'area perimeter only';
    else if (underground) reason = 'below ground';
    else if (!named.length) reason = labels.size ? 'no matching name and route type' : 'no alignment of this type';
    else if (!lines.length) reason = 'different level';
    else if (!matched) reason = 'alignment displaced';
    else if (first && last) reason = 'interior deviation';
    else reason = 'incomplete alignment';
  }
  return {
    kind,
    status,
    reason,
    length: tenth(length),
    matched: tenth(matched),
    meanOffset: lines.length ? tenth(offset / length) : null,
    maxOffset: lines.length ? tenth(max) : null,
    at: { x: tenth(worst.x), z: tenth(worst.z) },
    pieces,
  };
}
