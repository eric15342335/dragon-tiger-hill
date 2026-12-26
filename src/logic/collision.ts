/** What a moving vehicle means to somebody on foot, worked out in the vehicle's own space. */

/** From this speed on, in m/s, a vehicle knocks people over. Slower than that it only nudges them out of the way. */
const KNOCK = 5;
/** How far beyond the bumper people notice a vehicle at most. Whoever drives fast enough arrives before they are clear. */
const NOTICE = 4.5;
/** A vehicle faster than this, in m/s, kills whoever it hits. */
export const DEADLY = 9;

/**
 * `along` and `across` say how far the person is in front of and beside the middle of the vehicle, `speed` is negative in
 * reverse, and `half` is half the vehicle's size.
 */
export function meet(
  along: number,
  across: number,
  speed: number,
  [width, , length]: readonly [number, number, number],
  notice = NOTICE,
): 'hit' | 'dodge' | null {
  const v = Math.abs(speed);
  const side = Math.abs(across) - width;
  if (Math.abs(along) < length + 0.4 && side < 0.35) return v > KNOCK ? 'hit' : 'dodge';
  if (along * speed <= 0 || Math.hypot(along, across) > length + Math.min(notice, 0.6 + v * 1.1)) return null;
  // a crawling car worries only those in its way
  return v > KNOCK || side < 0.6 ? 'dodge' : null;
}

/** Whether somebody your vehicle comes at cries out: right in its way, and it is fast enough to kill. */
export const dreads = (across: number, speed: number, [width]: readonly [number, number, number]) =>
  Math.abs(speed) > DEADLY && Math.abs(across) - width < 0.6;

/**
 * Where somebody `margin` metres thick goes who is inside a vehicle's outline: out by the nearest side with room to stand
 * at, which `open` knows, or the nearest of all.
 */
export function pushOut(
  along: number,
  across: number,
  [width, , length]: readonly [number, number, number],
  margin: number,
  open: (place: Local) => boolean = () => true,
): Local | null {
  const [side, end] = [width + margin - Math.abs(across), length + margin - Math.abs(along)];
  if (side <= 0 || end <= 0) return null;
  // and a little further, or rounding would have them inside again, and stopped again, in every frame
  const [wide, long] = [width + margin + 0.05, length + margin + 0.05];
  const [x, z] = [Math.sign(across) || 1, Math.sign(along) || 1];
  const ways = [
    { far: side, to: { along, across: x * wide } },
    { far: end, to: { along: z * long, across } },
    { far: 2 * wide - side, to: { along, across: -x * wide } },
    { far: 2 * long - end, to: { along: -z * long, across } },
  ].toSorted((a, b) => a.far - b.far);
  return (ways.find(({ to }) => open(to)) ?? ways[0]).to;
}

interface Local {
  along: number;
  across: number;
}
/**
 * The same for whoever a vehicle is up against now. One that is moving would push them along in front of it for ever, so
 * they also get out of its way sideways, at a run.
 */
export function shove(
  along: number,
  across: number,
  speed: number,
  half: readonly [number, number, number],
  margin: number,
  dt: number,
  open?: (place: Local) => boolean,
) {
  const out = pushOut(along, across, half, margin, open);
  if (!out || out.across !== across || Math.abs(speed) < 0.3) return out;
  return { along: out.along, across: across + (Math.sign(across) || 1) * 4 * dt };
}

/**
 * The corner of a vehicle to make for first, when the straight way from `from` to `goal` goes through it. Null when the
 * way is clear, or when there is none. `open` says whether there is room to stand at a corner, which may be in a wall. All
 * in the vehicle's own space.
 */
export function cornerRound(
  from: Local,
  goal: Local,
  [width, , length]: readonly [number, number, number],
  open: (corner: Local) => boolean = () => true,
): Local | null {
  const apart = (a: Local, b: Local) => Math.hypot(a.along - b.along, a.across - b.across);
  const clear = (a: Local, b: Local) => {
    // the part of the way from a to b that lies between each pair of faces
    let [enter, leave] = [0, 1];
    for (const [at, to, half] of [
      [a.along, b.along, length + 0.35],
      [a.across, b.across, width + 0.35],
    ]) {
      if (at === to) {
        if (Math.abs(at) >= half) return true;
        continue;
      }
      const [first, second] = [(-half - at) / (to - at), (half - at) / (to - at)];
      enter = Math.max(enter, Math.min(first, second));
      leave = Math.min(leave, Math.max(first, second));
    }
    return enter >= leave;
  };
  if (clear(from, goal)) return null;
  const corners = [-1, 1]
    .flatMap((end) => [-1, 1].map((side) => ({ along: end * (length + 0.9), across: side * (width + 0.9) })))
    .filter(open);
  const onward = (c: Local) =>
    clear(c, goal)
      ? apart(c, goal)
      : Math.min(
          ...corners.filter((d) => d !== c && clear(c, d) && clear(d, goal)).map((d) => apart(c, d) + apart(d, goal)),
        );
  const [best] = corners
    .filter((c) => apart(from, c) > 0.5 && clear(from, c) && onward(c) < Infinity)
    .map((c) => ({ c, far: apart(from, c) + onward(c) }))
    .toSorted((a, b) => a.far - b.far);
  return best?.c ?? null;
}
