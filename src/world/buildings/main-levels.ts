/** The entrance faces north. The courtyards open off the 1/F gallery on the same level as the hall. */
// The surveyed block is 49 by 45 m after projection. Fit the 78 by 62 m floor plan
// at door height, including the projecting north portico and the rear turrets.
export const MAIN = { x: 1.5, y: 55, z: -53 };
export const MAIN_PLAN = 0.64;
export const COURT = { x: MAIN.x, y: MAIN.y, z: MAIN.z - 8 };
export const HHY = { x: 2.5, y: MAIN.y, z: -72 };
export const MUSEUM = { x: 76, y: MAIN.y, z: -14 };
export const TILE = 0.07;
export const STOREY = 5.6;
export const GALLERY = MAIN.y + STOREY + TILE;
export const GRAND_STAIR = { width: 4.6, start: 2.2, end: -10.4 };
