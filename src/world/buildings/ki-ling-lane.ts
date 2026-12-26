/** Ki Ling Lane, OSM way 763914523. A narrow public playground between
 * the tram and Queen's Road, with a clear route between both ends. */
import { hex, type GeometryBuilder, type Style } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import { metal } from './facade';

export function kiLingLane(k: GeometryBuilder) {
  const stone: Style = { mat: 'concrete', c: hex('#d5c7ae') };
  const rubber = metal('#3c9089', 0.95, 0),
    bench = metal('#a46537', 0.82, 0);
  const yellow = metal('#efaf3b'),
    red = metal('#bb3f37');
  function part(m: Style, x: number, y: number, z: number, w: number, h: number, d: number) {
    k.box(m, x, y, z, w, h, d, 'b');
    solid(k, x, y, z, w, h, d);
  }
  k.at(227, 5.76, -256, 0.032, () => {
    part(rubber, 0, -1.8, 0, 10, 1.8, 25);
    for (const s of [-1, 1]) {
      part(stone, s * 4.9, 0, 0, 0.2, 0.51, 25);
      for (const z of [-7, 4]) {
        part(bench, s * 4, 0, z, 0.55, 0.45, 2.5);
        part(bench, s * 4.24, 0.45, z, 0.1, 0.48, 2.5);
      }
    }
    // Climbing frame with overhead rungs, and a second set of low bars.
    for (const z of [-4, 3]) {
      const top = z === 3 ? 1.3 : 2.36;
      for (const dx of [-0.7, 0.7]) for (const dz of [-1.25, 1.25]) part(red, 1.7 + dx, 0, z + dz, 0.1, top, 0.1);
      for (let n = -3; n <= 3; n++) part(yellow, 1.7, top, z + n * 0.4, 1.5, 0.07, 0.07);
      for (const dx of [-0.7, 0.7]) part(red, 1.7 + dx, top, z, 0.12, 0.11, 2.6);
    }
  });
}
