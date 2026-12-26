/**
 * Script, cast and missions. People, crimes and story businesses are invented. Real shops are scenery. Cannabis cases in the
 * Hong Kong news supplied the setting, and nobody from any of them appears here.
 */
import { m } from '../i18n';
import type { Mission, Text } from '../logic/mission-machine';
import { SPOTS } from '../world/buildings/campus';
import { shawPoint } from '../world/buildings/campus-centennial';
import { CAFE } from '../world/buildings/city';
import { COURT, GALLERY, HHY, MAIN, MAIN_PLAN, MUSEUM } from '../world/buildings/main-levels';

export interface Line {
  who: keyof typeof CAST;
  text: Text;
  /** Said down a phone line by someone who is not there. */
  phone?: boolean;
}
export const CAST = {
  kit: { name: 'Kit Mak', zh: '麥傑', color: '#2fd6a3' },
  dot: { name: 'Dot Chan', zh: '陳點點', color: '#ffb454' },
  lin: { name: 'Auntie Lin', zh: '蓮姐', color: '#f59ac0' },
  bing: { name: 'Uncle Bing', zh: '炳叔', color: '#7ad3ff' },
  sung: { name: 'Victor Sung', zh: '宋維克', color: '#d8a0ff' },
  wat: { name: 'AP Wat', zh: 'AP Wat', color: '#e6d3a3' },
  ho: { name: 'Inspector Ho', zh: '何督察', color: '#ff7b6b' },
} as const;

const L = (who: Line['who'], text: Text): Line => ({ who, text });
const P = (who: Line['who'], text: Text): Line => ({ who, text, phone: true });

/** Dialogue scenes, referenced by id from mission steps. */
export const SCENES: Record<string, readonly Line[]> = {
  m1a: [L('lin', m.m1a_1), L('kit', m.m1a_2), L('lin', m.m1a_3)],
  m1b: [L('kit', m.m1b_1)],
  m1c: [L('dot', m.m1c_1), L('kit', m.m1c_2), L('dot', m.m1c_3), L('dot', m.m1c_4)],
  m1d: [P('ho', m.m1d_1), L('kit', m.m1d_2), P('ho', m.m1d_3)],
  m2a: [L('dot', m.m2a_1), L('kit', m.m2a_2), L('dot', m.m2a_3)],
  m2b: [L('kit', m.m2b_1)],
  m2c: [L('kit', m.m2c_1), P('ho', m.m2c_2), L('kit', m.m2c_3)],
  m2d: [P('dot', m.m2d_1), P('dot', m.m2d_2), L('kit', m.m2d_3), P('dot', m.m2d_4)],
  m3a: [L('bing', m.m3a_1), L('kit', m.m3a_2), L('bing', m.m3a_3)],
  m3b: [L('bing', m.m3b_1)],
  m3c: [L('bing', m.m3c_1), P('dot', m.m3c_2)],
  m4a: [P('dot', m.m4a_1), L('kit', m.m4a_2), P('dot', m.m4a_3)],
  m4b: [L('kit', m.m4b_1)],
  m4c: [P('sung', m.m4c_1), L('kit', m.m4c_2), P('sung', m.m4c_3)],
  m5a: [P('ho', m.m5a_1), L('kit', m.m5a_2), P('ho', m.m5a_3)],
  m5b: [P('sung', m.m5b_1), P('dot', m.m5b_2), L('kit', m.m5b_3)],
  m5c: [L('kit', m.m5c_1)],
  m5d: [L('sung', m.m5d_1), L('dot', m.m5d_2), L('kit', m.m5d_3)],
  wat: [L('wat', m.wat_1), L('kit', m.wat_2), L('wat', m.wat_3)],
  court: [L('ho', m.court_1), L('ho', m.court_4), L('dot', m.court_2), L('kit', m.court_3)],
  harbour: [L('kit', m.harbour_1), L('dot', m.harbour_2), L('kit', m.harbour_3)],
};

/** World positions used by missions. */
export const TARGETS: Record<string, { x: number; y: number; z: number }> = {
  cafe: { x: 60, y: 12.2, z: -199 },
  forecourt: SPOTS.forecourt,
  courtyard: SPOTS.courtyard,
  lift: SPOTS.liftBase,
  roof: SPOTS.liftRoof,
  pier: SPOTS.pier,
  stone: SPOTS.stone,
  minibus: { x: 74, y: 12.2, z: -200 },
  farm: SPOTS.farm,
  yard: { x: 118, y: 3.4, z: -322 },
  /** Moves to wherever the van comes to a halt. */
  van: { x: 0, y: 47, z: -58 },
  battery: { x: -97, y: 162, z: 391 },
};
export const syncTargets = () => {
  Object.assign(TARGETS['cafe'], { x: CAFE.x, z: CAFE.z });
};

export const COURSES: Record<string, readonly (readonly [number, number, number])[]> = {
  drops: [
    [72, 6.9, -225],
    [-144, 4.4, -216],
    [-318, 4.4, -250],
    [-430, 6.5, -222],
    [-414, 40, -50],
    [-300, 50, 8],
    [-100, 47, -51],
    [160, 41.6, -41],
    [178, 24, -143],
    [273, 7.4, -224],
    [275, 4.4, -284],
    [188, 3.6, -312],
  ],
  // follow the gap between the Belcher’s terrace and Phase I, then pass west of the estate
  sky: [
    [-213, 98, -64],
    [-217, 92, -92],
    [-229, 85, -126],
    [-241, 77, -160],
    [-261, 62, -226],
    [-261, 47, -292],
  ],
};

/** Where the pier crew waits for you: behind the crane, the parked van and the red coupe, seen from the west. */
const PIER = [
  { x: 31.3, y: 3.2, z: -338.3 },
  { x: 31.5, y: 3.2, z: -339.9 },
  { x: 32.2, y: 3.2, z: -331.4 },
  { x: 32.4, y: 3.2, z: -329.4 },
  { x: 34.2, y: 3.2, z: -330.4 },
  { x: 65.5, y: 3.2, z: -331.7 },
  { x: 65.6, y: 3.2, z: -330.4 },
  { x: 67.3, y: 3.2, z: -331.1 },
];

export const MISSIONS: readonly Mission[] = [
  {
    id: 'm1',
    title: m.m1_title,
    reward: 600,
    intro: 'm1a',
    outro: 'm1d',
    steps: [
      { kind: 'enter', vehicle: 'scooter', text: m.m1_ride, minutes: 17 * 60 + 44 },
      { kind: 'reach', at: 'forecourt', radius: 13, by: 'vehicle', text: m.m1_up, say: 'm1b' },
      { kind: 'reach', at: 'courtyard', radius: 5, by: 'foot', text: m.m1_walk },
      {
        kind: 'clear',
        at: 'courtyard',
        count: 3,
        radius: 17,
        armed: ['pistol'],
        gives: 'pistol',
        text: m.m1_fight,
        say: 'm1c',
      },
    ],
  },
  {
    id: 'm2',
    title: m.m2_title,
    reward: 1200,
    intro: 'm2a',
    outro: 'm2d',
    steps: [
      { kind: 'enter', vehicle: 'any', text: m.m2_vehicle, minutes: 18 * 60 + 22, storm: 0.1 },
      { kind: 'chase', health: 100, limit: 260, text: m.m2_ram, storm: 0.22 },
      {
        kind: 'clear',
        at: 'van',
        count: 3,
        radius: 7,
        armed: ['pistol', 'smg'],
        gives: 'smg',
        text: m.m2_fight,
        say: 'm2b',
      },
      { kind: 'cool', text: m.m2_hide, say: 'm2c', storm: 0.38 },
    ],
  },
  {
    id: 'm3',
    title: m.m3_title,
    reward: 2000,
    intro: 'm3a',
    outro: 'm3c',
    steps: [
      { kind: 'enter', vehicle: 'minibus', text: m.m3_wheel, minutes: 19 * 60 + 40, storm: 0.3 },
      { kind: 'rings', course: 'drops', count: 12, by: 'vehicle', limit: 270, text: m.m3_drops, storm: 0.42 },
      {
        kind: 'clear',
        at: 'yard',
        count: 5,
        radius: 15,
        armed: ['smg', 'pistol', 'shotgun'],
        text: m.m3_fight,
        say: 'm3b',
      },
    ],
  },
  {
    id: 'm4',
    title: m.m4_title,
    reward: 2800,
    intro: 'm4a',
    outro: 'm4c',
    steps: [
      { kind: 'use', at: 'lift', prompt: m.m4_prompt, text: m.m4_lift, minutes: 21 * 60 + 5, storm: 0.45 },
      {
        kind: 'clear',
        at: 'farm',
        count: 4,
        radius: 12,
        armed: ['shotgun', 'smg', 'pistol'],
        gives: 'shotgun',
        text: m.m4_fight,
        storm: 0.55,
      },
      { kind: 'photo', at: 'farm', text: m.m4_photo },
      { kind: 'rings', course: 'sky', count: 6, by: 'glide', text: m.m4_glide, say: 'm4b', storm: 0.66 },
    ],
  },
  {
    id: 'm5',
    title: m.m5_title,
    reward: 5000,
    intro: 'm5a',
    outro: '',
    steps: [
      {
        kind: 'clear',
        at: 'pier',
        count: PIER.length,
        posts: PIER,
        radius: 20,
        armed: ['smg', 'shotgun', 'rifle'],
        gives: 'rifle',
        text: m.m5_fight,
        minutes: 23 * 60 + 30,
        storm: 0.86,
      },
      { kind: 'enter', vehicle: 'coupe', text: m.m5_steal },
      { kind: 'reach', at: 'stone', radius: 46, text: m.m5_climb, say: 'm5b', storm: 1 },
      {
        kind: 'clear',
        at: 'battery',
        count: 6,
        radius: 16,
        armed: ['smg', 'rifle', 'shotgun'],
        boss: true,
        text: m.m5_boss,
        say: 'm5c',
      },
      {
        kind: 'choose',
        text: m.m5_choose,
        say: 'm5d',
        storm: 0.04,
        minutes: 5 * 60 + 52,
        options: [
          { id: 'court', label: m.choose_court },
          { id: 'harbour', label: m.choose_harbour },
        ],
      },
    ],
  },
];

/** Landmark photo spots with a line of real history each. */
export const LANDMARKS: readonly {
  id: string;
  name: string;
  zh: string;
  x: number;
  y: number;
  z: number;
  r: number;
  fact: Text;
}[] = [
  {
    id: 'main',
    name: 'Main Building',
    zh: '本部大樓',
    x: MAIN.x,
    y: MAIN.y + 17,
    z: MAIN.z,
    r: 95,
    fact: m.fact_main,
  },
  {
    id: 'hhy',
    name: 'Hung Hing Ying Building',
    zh: '孔慶熒樓',
    x: HHY.x,
    y: HHY.y + 8,
    z: HHY.z,
    r: 60,
    fact: m.fact_hhy,
  },
  {
    id: 'museum',
    name: 'Fung Ping Shan Building',
    zh: '馮平山樓',
    x: MUSEUM.x,
    y: MUSEUM.y + 7,
    z: MUSEUM.z,
    r: 55,
    fact: m.fact_museum,
  },
  {
    id: 'lily',
    name: 'Lily Pond',
    zh: '荷花池',
    x: 22,
    y: 60,
    z: 100,
    r: 45,
    fact: m.fact_lily,
  },
  {
    id: 'centennial',
    name: 'Centennial Campus',
    zh: '百周年校園',
    x: -209,
    y: 80,
    z: 8,
    r: 110,
    fact: m.fact_centennial,
  },
  {
    id: 'flyover',
    name: 'Hill Road Flyover',
    zh: '山道天橋',
    x: -170,
    y: 33,
    z: -140,
    r: 90,
    fact: m.fact_flyover,
  },
  {
    id: 'battery',
    name: 'Pinewood Battery',
    zh: '松林炮台',
    x: -93,
    y: 163,
    z: 395,
    r: 60,
    fact: m.fact_battery,
  },
  {
    id: 'harbour',
    name: 'Victoria Harbour',
    zh: '維多利亞港',
    x: 0,
    y: 6,
    z: -520,
    r: 260,
    fact: m.fact_harbour,
  },
];
/** Hidden jade tigers. */
const shawTiger = shawPoint(-11, 106, 2);
export const TIGERS: readonly (readonly [number, number, number])[] = [
  [MAIN.x - 19.3 * MAIN_PLAN, GALLERY + 1, MAIN.z + 45.5 * MAIN_PLAN],
  [-22, 61, 100],
  [shawTiger.x, shawTiger.y, shawTiger.z],
  [-99, 163, 399],
  [150, 4.4, -331],
  [-150.12, 25.6, -191.26],
  [204, 25, -142],
  [-414, 41, -42],
  [271, 18, -173],
  [-52, 146.5, 286],
  [-90, 57, 57],
  [COURT.x + 9, COURT.y + 1, COURT.z - 3],
];
