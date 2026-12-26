/**
 * Residual plots on the Lands survey. Run bun scripts/bake-blocks.ts when
 * the projection, road reservations or individually modelled buildings move.
 * Keep the survey polygons and unsuccessful placement attempts out of play.
 */
import blocks from '../../assets/blocks.json';
import { type GeometryBuilder, hex, type RGB } from '../../core/geometry/geometry-builder';
import { solid } from '../colliders';
import type { Footprint } from './city';
import { fac, roofHut } from './facade';

export interface Block extends Footprint {
  surveyId: string;
  storeys: number;
  /** Highest and lowest samples of the site, rounded outwards. */
  high: number;
  low: number;
}

const paints = ['#e8d9c7', '#c7c5ae', '#d7c1b3', '#c7d1c5', '#c2b4a5', '#e1d1b6', '#d1bebe', '#cccec7'].map(hex);
const sill = hex('#b2aa9c');
const shell = hex('#cdc3b7');
const concrete = (c: RGB) => ({ mat: 'concrete', c });

/** @returns the height of its roof, which the lift overrun stands on */
export function draw(k: GeometryBuilder, b: Block) {
  const { w, d, h, storeys, low, high } = b;
  const id = Number.parseInt(b.surveyId, 10);
  const tint = paints[id % paints.length];
  const roof = h > 16 ? Math.min(2.75, Math.max(2.2, h * 0.045)) : 0;
  const top = h - roof,
    y = low - high - 1.2;
  // The foundation continues under the slope. All windows clear the
  // highest corner. The roof cap and lift overrun have matching solids.
  k.box(concrete(sill), 0, y, 0, w, -y, d, 'tb');
  solid(k, 0, y, 0, w, top - y, d);
  const fh = (top - 0.18) / storeys;
  const office = b.surveyId.includes('P') || fh > 3.75;
  const seed = (id % 997) / 997;
  const facade = (span: number) => {
    const cell = span / Math.max(1, Math.round(span / (office ? 2.3 : 3.05)));
    return fac(
      tint,
      seed,
      office ? 0.37 : 0.56,
      office ? 1 : 0,
      cell,
      fh,
      cell * (office ? 0.82 : 0.64),
      Math.min(office ? 2.2 : 1.58, fh * 0.51),
    );
  };
  k.box(facade(w), 0, 0, 0, w, top - 0.18, d, 'tbew');
  k.box(facade(d), 0, 0, 0, w, top - 0.18, d, 'tbns');
  k.box(concrete(shell), 0, top - 0.18, 0, w, 0.18, d, 'b');
  if (roof) {
    const sw = w * 0.43,
      sd = d * 0.4;
    k.box(roofHut, 0, top, 0, sw, roof, sd, 'b');
    // A shaded louvre on the lift overrun breaks up the bare rooftop.
    if (sw > 2.1) k.box(concrete(hex('#586166')), 0, top + 1.15, sd / 2 + 0.015, sw * 0.67, 0.71, 0.04, 'tbnew');
    solid(k, 0, top, 0, sw, roof, sd);
  }
  return top;
}

/** The city's grid samples every 1.5 m. Claim a clear margin around each
 * model even when the source edge falls just between two samples. */
export type Claim = (x: number, z: number, ry: number, w: number, d: number) => boolean;
const sweep = (w: number) => Math.ceil((w + 0.2) / 1.5) * 1.5 + 0.001;
export const reserveBlock = (claim: Claim, p: Footprint) => claim(p.x, p.z, p.ry, sweep(p.w), sweep(p.d));

export function fillBlocks(k: GeometryBuilder, houses: Footprint[], claim: Claim) {
  for (const block of blocks) {
    if (!reserveBlock(claim, block)) continue;
    k.at(block.x, block.high, block.z, block.ry, () => draw(k, block));
    houses.push(block);
  }
}
