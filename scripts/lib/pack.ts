/** Writes geometry in the form `unpack` in src/core/geometry/baked.ts reads: positions, then normal, colour and surface per vertex. */
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;
/** Cuts off what nobody could see, a quarter of a millimetre at most, because it is what compresses worst. */
const rounded = (list: Float32Array, parts: (i: number) => number) =>
  list.map((v, i) => Math.round(v * parts(i)) / parts(i));
const b64 = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');

export function pack(
  g: { pos: Float32Array; extra: Float32Array; idx: Uint32Array },
  tris: number,
  label: string,
  error = 0.012,
) {
  const [lod] = MeshoptSimplifier.simplifyWithAttributes(
    g.idx,
    g.pos,
    3,
    g.extra,
    10,
    [0.5, 0.5, 0.5, 1, 1, 1, 0.2, 0.2, 0.2, 0.2],
    null,
    tris * 3,
    error,
    [],
  );
  const map = new Map<number, number>();
  const i = Uint32Array.from(lod, (q) => {
    const seen = map.get(q);
    if (seen !== undefined) return seen;
    map.set(q, map.size);
    return map.size - 1;
  });
  const [p, a] = [new Float32Array(map.size * 3), new Float32Array(map.size * 10)];
  for (const [from, to] of map) {
    p.set(g.pos.subarray(from * 3, from * 3 + 3), to * 3);
    a.set(g.extra.subarray(from * 10, from * 10 + 10), to * 10);
  }
  process.stdout.write(`${label}: ${g.idx.length / 3} → ${i.length / 3} tris\n`);
  return {
    p: b64(rounded(p, () => 4096)),
    // a polished surface shows a smaller change in its normal than in its colour
    a: b64(rounded(a, (k) => (k % 10 < 3 ? 512 : 256))),
    i: b64(i),
  };
}
