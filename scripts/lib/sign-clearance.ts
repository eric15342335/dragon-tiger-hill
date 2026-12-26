type Face = { y: number; normal: number };

/** The first pavement that buries a sign or leaves less than pedestrian headroom.
 * The collision mesh of a box contains its top and sides. Require both a matching solid
 * top and a drawn underside above the whole sign before counting it as another level. */
export function signObstruction(
  base: number,
  top: number,
  backed: boolean,
  ceiling: number | undefined,
  faces: Face[],
) {
  let deck = Infinity;
  if (ceiling !== undefined && faces.some((f) => f.normal > 0.5 && Math.abs(f.y - ceiling) < 0.001)) {
    for (const f of faces) if (f.normal < -0.5 && f.y > top && f.y < ceiling) deck = Math.min(deck, f.y);
  }
  return faces.find((f) => f.y < deck && (f.y > base || (!backed && base - f.y <= 2.2)))?.y;
}
