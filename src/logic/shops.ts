/** Retail frontage. "at" increases east, or uphill on the ladder streets. Each street side is fitted separately. */
export interface Front {
  road: string;
  side: number;
  at: number;
}

export const SHUTTER = 15;
const displays: Record<string, number> = {
  convenience: 0,
  supermarket: 1,
  pharmacy: 2,
  'chinese-medicine': 3,
  'fast-food': 4,
  coffee: 5,
  'cha-chaan-teng': 6,
  restaurant: 6,
  'roast-meat': 7,
  bakery: 8,
  bank: 9,
  'estate-agent': 10,
  clinic: 11,
  hair: 11,
  clothes: 12,
  electronics: 13,
  garage: 14,
  general: 0,
  stationer: 0,
  pet: 0,
  laundry: 14,
};
export const displayFor = (category: string) => displays[category] ?? SHUTTER;

// The story's fixed sites, parked vehicles and checkpoint rings. The van can stop anywhere, so its exclusion
// zone follows the actual stop in the shader instead. Large campus and waterfront scenes get extra room.
const quiet = [
  [60, -199, 35],
  [-20, -205, 30],
  [-14, -215, 30],
  [205, -80, 30],
  [0, -58, 30],
  [98, -36, 42],
  [117, -9, 35],
  [-213, 80, 55],
  [62, -332, 55],
  [118, -322, 45],
  [-50, 370, 70],
  [-20, -222],
  [-205, -250],
  [-318, -250],
  [-430, -222],
  [-414, -50],
  [-300, 8],
  [-100, -51],
  [160, -74],
  [154, -145],
  [330, -194],
  [330, -280],
  [150, -312],
  [-212, 22],
  [-212, -34],
  [-211, -92],
  [-208, -160],
  [-204, -226],
  [-204, -292],
];
export const clearOfStory = (x: number, z: number) => quiet.every(([a, b, r = 18]) => Math.hypot(x - a, z - b) > r);

// Align each row of shops with the available bays. Reward a match, penalise displacement, forbid jumping
// more than a short block. Skipping either a bay or a shop is legal, swapping two neighbours never is.
export function matchFronts<B extends Front, S extends Front>(bays: B[], shops: S[]) {
  const blocks: Record<string, number[]> = {
    DVR: [-205, -20, 150, 330],
    QRW: [-208, -20, 151, 330],
    THI: [-20, 154],
    BON: [159, 330],
    CRW: [-205, -20, 150, 330],
    HIL: [-250, -194],
    WES: [-250, -192, -145],
    WAT: [-250, -194, -145],
    CEN: [-250, -194, -145],
  };
  const byStreet = (v: Front) => [v.road, v.side, (blocks[v.road] ?? []).filter((j) => v.at > j).length].join('/');
  const byPosition = (a: Front, b: Front) => a.at - b.at;
  const rows = Map.groupBy(bays, byStreet);
  const matched = new Map<B, S>();
  for (const [key, list] of Map.groupBy(shops, byStreet)) {
    const sites = rows.get(key);
    if (!sites) continue;
    sites.sort(byPosition);
    list.sort(byPosition);
    const score = Array.from({ length: sites.length + 1 }, () => new Float64Array(list.length + 1));
    for (let i = 1; i <= sites.length; i++)
      for (let j = 1; j <= list.length; j++) {
        const d = Math.abs(sites[i - 1].at - list[j - 1].at);
        score[i][j] = Math.max(score[i - 1][j], score[i][j - 1], d > 44 ? 0 : score[i - 1][j - 1] + 100 - d);
      }
    let i = sites.length,
      j = list.length;
    while (i && j) {
      if (score[i][j] === score[i - 1][j]) i--;
      else if (score[i][j] === score[i][j - 1]) j--;
      else matched.set(sites[--i], list[--j]);
    }
  }
  return matched;
}
