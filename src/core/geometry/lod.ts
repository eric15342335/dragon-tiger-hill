/** Fewer triangles for things that are small on screen. New index lists point into the same vertex buffers. */
import { MeshoptSimplifier } from 'meshoptimizer';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';

export const simplifierReady = MeshoptSimplifier.ready;

/** What a lost vertex costs beside its place, against drift as a share of the size. Creases, paint edges and seams survive. */
const LOOKS: Record<string, number> = { normal: 0.1, color: 1, uv: 1 };

/** Collapses edges until `ratio` of the triangles remain, or until the shape would drift by more than `error` of its size. */
export function simplify(
  g: BufferGeometry,
  ratio: number,
  error = 0.02,
  lock: Uint8Array | null = null,
): BufferGeometry {
  const { index } = g;
  const position = g.getAttribute('position');
  if (!index || !(position.array instanceof Float32Array)) return g;
  const from = Uint32Array.from(index.array);
  const goal = Math.floor((from.length * ratio) / 3) * 3;
  const looks = Object.entries(LOOKS).flatMap(([name, weight]) => {
    const a = g.attributes[name];
    return a ? Array.from({ length: a.itemSize }, (_, k) => ({ a, k, weight })) : [];
  });
  const beside = Float32Array.from({ length: position.count * looks.length }, (_, i) => {
    const { a, k } = looks[i % looks.length];
    return a.getComponent(Math.floor(i / looks.length), k);
  });
  // without `Permissive` no crease may move, and everything between the creases is crushed to reach the goal
  const [fewer] = MeshoptSimplifier.simplifyWithAttributes(
    from,
    position.array,
    3,
    beside,
    looks.length,
    looks.map((l) => l.weight),
    lock,
    goal,
    error,
    ['Permissive'],
  );
  const out = new BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) out.setAttribute(name, a);
  out.setIndex(new BufferAttribute(position.count > 65_535 ? fewer : Uint16Array.from(fewer), 1));
  return out;
}
