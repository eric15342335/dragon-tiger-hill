import { areaInside, type Outline, type Point } from './outlines';

export interface Model extends Point {
  source: 'city' | 'campus';
  surveyId?: string;
  w: number;
  d: number;
  ry: number;
}

// Compare each measured polygon with the rotated building rectangle in the
// building's own frame. An iou of 1 means exactly the same footprint.
function overlap(outline: Outline, model: Model) {
  const { ry, w, d } = model;
  const c = Math.cos(ry),
    s = Math.sin(ry);
  const rings = outline.rings.map((ring) =>
    ring.map((point) => {
      const x = point.x - model.x,
        z = point.z - model.z;
      return { x: x * c - z * s, z: x * s + z * c };
    }),
  );
  const common = areaInside(rings, { minX: -w / 2, maxX: w / 2, minZ: -d / 2, maxZ: d / 2 });
  return common / (outline.area + w * d - common);
}

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const round = (value: number) => Number(value.toFixed(3));

/**
 * A surveyed ID represents the same building even if it moved. A generic
 * block that occupies the right plot is a proxy only. Allocate those in
 * descending overlap order to avoid counting a single slab for half a street.
 */
export function coverage(outlines: Outline[], models: Model[], omissions: ReadonlyMap<string, string> = new Map()) {
  const chosen = new Map<string, Model>();
  const anonymous: Model[] = [];
  for (const model of models) {
    const id = model.surveyId;
    if (!id) {
      anonymous.push(model);
      continue;
    }
    if (chosen.has(id)) throw new Error(`Two buildings claim the same outline ${id}`);
    if (omissions.has(id)) throw new Error(`Outline ${id} is both built and omitted`);
    chosen.set(id, model);
  }
  const candidates: { id: string; model: Model; iou: number }[] = [];
  const reasons = new Map(omissions);
  const proxies = new Map<Model, string>();
  const alternatives = new Map<string, { model: Model; iou: number }>();
  // A quarter of the joint area is a deliberately generous lower bound on
  // shape agreement. Do not count these guesses in the identified share.
  const minOverlap = 0.25;
  for (const outline of outlines) {
    const { id } = outline;
    if (chosen.has(id) || reasons.has(id)) continue;
    if (outline.kind !== 'Tower' && outline.kind !== 'Podium') {
      reasons.set(id, `No tagged ${outline.kind.toLowerCase()} in the building inventory`);
      continue;
    }
    const radius = Math.max(...outline.rings[0].map((p) => distance(p, outline)));
    for (const model of anonymous) {
      if (distance(outline, model) > radius + Math.hypot(model.w, model.d) / 2) continue;
      const iou = overlap(outline, model);
      if (iou > (alternatives.get(id)?.iou ?? 0)) alternatives.set(id, { model, iou });
      if (iou >= minOverlap) candidates.push({ id, model, iou });
    }
    if (!alternatives.has(id)) reasons.set(id, 'No anonymous building overlaps this plot');
  }
  for (const { id, model } of candidates.toSorted((a, b) => b.iou - a.iou)) {
    if (chosen.has(id) || proxies.has(model)) continue;
    chosen.set(id, model);
    proxies.set(model, id);
  }
  return outlines.map((outline) => {
    const { id, name, kind, base, top, storeys, x, z, area } = outline;
    const model = chosen.get(id);
    const status = model ? (model.surveyId ? 'identified' : 'proxy') : 'missing';
    const alternative = !model && alternatives.get(id);
    let reason = reasons.get(id) ?? null;
    if (status === 'proxy') reason = 'Anonymous block overlaps this plot but has no survey identifier';
    if (alternative) {
      const { model: block, iou } = alternative;
      const where = 'Anonymous ' + block.source + ' block at (' + round(block.x) + ', ' + round(block.z) + ')';
      reason =
        iou < minOverlap
          ? where + ' has footprint IoU below ' + minOverlap
          : where + ' already assigned to outline ' + proxies.get(block);
    }
    return {
      id,
      name,
      kind,
      base,
      top,
      storeys,
      x: round(x),
      z: round(z),
      area: round(area),
      status,
      source: model?.source ?? null,
      gameX: model ? round(model.x) : null,
      gameZ: model ? round(model.z) : null,
      distance: model ? round(distance(outline, model)) : null,
      iou: model ? round(overlap(outline, model)) : null,
      reason,
    };
  });
}
