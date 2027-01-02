/** Hong Kong MTR system map station coordinates (2000 x 1172 official map) and selection rules. */

export interface MtrExit {
  readonly code: string;
  readonly name: string;
  readonly zh: string;
}

export interface MtrStation {
  readonly id: string;
  readonly name: string;
  readonly zh: string;
  readonly x: number;
  readonly y: number;
  readonly built: boolean;
  readonly exits: readonly MtrExit[];
}

export const MTR_VIEWBOX = { width: 2000, height: 1172 } as const;

export const MTR_STATIONS: readonly MtrStation[] = [
  {
    id: 'KET',
    name: 'Kennedy Town',
    zh: '堅尼地城',
    x: 493,
    y: 887,
    built: true,
    exits: [
      { code: 'A', name: 'Smithfield', zh: '士美菲路' },
      { code: 'B', name: 'Rock Hill Street / North Street', zh: '石山街 / 北街' },
      { code: 'C', name: 'Smithfield / Forbes Street', zh: '士美菲路 / 科士街' },
    ],
  },
  {
    id: 'HKU',
    name: 'HKU',
    zh: '香港大學',
    x: 589,
    y: 887,
    built: true,
    exits: [
      { code: 'A1', name: 'Pok Fu Lam Road', zh: '薄扶林道' },
      { code: 'A2', name: 'The University of Hong Kong', zh: '香港大學' },
      { code: 'C1', name: 'Pok Fu Lam Road / Centennial Campus', zh: '薄扶林道 / 百周年校園' },
    ],
  },
  {
    id: 'SYP',
    name: 'Sai Ying Pun',
    zh: '西營盤',
    x: 686,
    y: 887,
    built: true,
    exits: [
      { code: 'A', name: "Queen's Road West / Des Voeux Road West", zh: '皇后大道西 / 德輔道西' },
      { code: 'B1', name: 'First Street', zh: '第一街' },
      { code: 'B2', name: 'Second Street', zh: '第二街' },
      { code: 'C', name: 'Bonham Road', zh: '般咸道' },
    ],
  },
  {
    id: 'SHW',
    name: 'Sheung Wan',
    zh: '上環',
    x: 780,
    y: 887,
    built: true,
    exits: [{ code: 'D', name: 'Shun Tak Centre / Macau Ferry Terminal', zh: '信德中心 / 港澳客輪碼頭' }],
  },
  { id: 'WEK', name: 'Hong Kong West Kowloon', zh: '香港西九龍', x: 834, y: 722, built: false, exits: [] },
  { id: 'HIK', name: 'Hin Keng', zh: '顯徑', x: 1321, y: 372, built: false, exits: [] },
  { id: 'STW', name: 'Sha Tin Wai', zh: '沙田圍', x: 1350, y: 197, built: false, exits: [] },
  { id: 'CKT', name: 'Che Kung Temple', zh: '車公廟', x: 1350, y: 269, built: false, exits: [] },
  { id: 'CIO', name: 'City One', zh: '第一城', x: 1400, y: 104, built: false, exits: [] },
  { id: 'SHM', name: 'Shek Mun', zh: '石門', x: 1492, y: 104, built: false, exits: [] },
  { id: 'TSH', name: 'Tai Shui Hang', zh: '大水坑', x: 1583, y: 104, built: false, exits: [] },
  { id: 'HEO', name: 'Heng On', zh: '恆安', x: 1674, y: 104, built: false, exits: [] },
  { id: 'MOS', name: 'Ma On Shan', zh: '馬鞍山', x: 1765, y: 104, built: false, exits: [] },
  { id: 'WKS', name: 'Wu Kai Sha', zh: '烏溪沙', x: 1857, y: 104, built: false, exits: [] },
  { id: 'WHA', name: 'Whampoa', zh: '黃埔', x: 1330, y: 694, built: false, exits: [] },
  { id: 'HOM', name: 'Ho Man Tin', zh: '何文田', x: 1248, y: 663, built: false, exits: [] },
  { id: 'PRE', name: 'Prince Edward', zh: '太子', x: 1036, y: 490, built: false, exits: [] },
  { id: 'SKM', name: 'Shek Kip Mei', zh: '石硤尾', x: 1089, y: 438, built: false, exits: [] },
  { id: 'KOT', name: 'Kowloon Tong', zh: '九龍塘', x: 1203, y: 441, built: false, exits: [] },
  { id: 'LOF', name: 'Lok Fu', zh: '樂富', x: 1268, y: 438, built: false, exits: [] },
  { id: 'WTS', name: 'Wong Tai Sin', zh: '黃大仙', x: 1333, y: 438, built: false, exits: [] },
  { id: 'DIH', name: 'Diamond Hill', zh: '鑽石山', x: 1463, y: 442, built: false, exits: [] },
  { id: 'CHH', name: 'Choi Hung', zh: '彩虹', x: 1529, y: 438, built: false, exits: [] },
  { id: 'KOB', name: 'Kowloon Bay', zh: '九龍灣', x: 1591, y: 450, built: false, exits: [] },
  { id: 'NTK', name: 'Ngau Tau Kok', zh: '牛頭角', x: 1603, y: 503, built: false, exits: [] },
  { id: 'KWT', name: 'Kwun Tong', zh: '觀塘', x: 1603, y: 567, built: false, exits: [] },
  { id: 'LAT', name: 'Lam Tin', zh: '藍田', x: 1603, y: 631, built: false, exits: [] },
  { id: 'YAT', name: 'Yau Tong', zh: '油塘', x: 1655, y: 687, built: false, exits: [] },
  { id: 'TIK', name: 'Tiu Keng Leng', zh: '調景嶺', x: 1731, y: 686, built: false, exits: [] },
  { id: 'TKO', name: 'Tseung Kwan O', zh: '將軍澳', x: 1815, y: 694, built: false, exits: [] },
  { id: 'POA', name: 'Po Lam', zh: '寶琳', x: 1863, y: 503, built: false, exits: [] },
  { id: 'HAH', name: 'Hang Hau', zh: '坑口', x: 1863, y: 582, built: false, exits: [] },
  { id: 'LHP', name: 'LOHAS Park', zh: '康城', x: 1863, y: 760, built: false, exits: [] },
  { id: 'SOH', name: 'South Horizons', zh: '海怡半島', x: 646, y: 1097, built: false, exits: [] },
  { id: 'LET', name: 'Lei Tung', zh: '利東', x: 772, y: 1097, built: false, exits: [] },
  { id: 'WCH', name: 'Wong Chuk Hang', zh: '黃竹坑', x: 916, y: 1038, built: false, exits: [] },
  { id: 'OCP', name: 'Ocean Park', zh: '海洋公園', x: 1032, y: 987, built: false, exits: [] },
  { id: 'AWE', name: 'AsiaWorld-Expo', zh: '博覽館', x: 362, y: 589, built: false, exits: [] },
  { id: 'AIR', name: 'Airport', zh: '機場', x: 309, y: 663, built: false, exits: [] },
  { id: 'TSY', name: 'Tsing Yi', zh: '青衣', x: 563, y: 506, built: false, exits: [] },
  { id: 'KOW', name: 'Kowloon', zh: '九龍', x: 728, y: 719, built: false, exits: [] },
  { id: 'HOK', name: 'Hong Kong', zh: '香港', x: 874, y: 854, built: false, exits: [] },
  { id: 'TUC', name: 'Tung Chung', zh: '東涌', x: 348, y: 725, built: false, exits: [] },
  { id: 'SUN', name: 'Sunny Bay', zh: '欣澳', x: 469, y: 606, built: false, exits: [] },
  { id: 'NAC', name: 'Nam Cheong', zh: '南昌', x: 736, y: 516, built: false, exits: [] },
  { id: 'OLY', name: 'Olympic', zh: '奧運', x: 732, y: 631, built: false, exits: [] },
  { id: 'DIS', name: 'Disneyland Resort', zh: '迪士尼', x: 533, y: 675, built: false, exits: [] },
  { id: 'EXC', name: 'Exhibition Centre', zh: '會展', x: 1065, y: 846, built: false, exits: [] },
  { id: 'MKK', name: 'Mong Kok East', zh: '旺角東', x: 1206, y: 557, built: false, exits: [] },
  { id: 'FOT', name: 'Fo Tan', zh: '火炭', x: 1206, y: 197, built: false, exits: [] },
  { id: 'SHT', name: 'Sha Tin', zh: '沙田', x: 1206, y: 269, built: false, exits: [] },
  { id: 'TAW', name: 'Tai Wai', zh: '大圍', x: 1211, y: 337, built: false, exits: [] },
  { id: 'RAC', name: 'Racecourse', zh: '馬場', x: 1238, y: 197, built: false, exits: [] },
  { id: 'UNI', name: 'University', zh: '大學', x: 1164, y: 104, built: false, exits: [] },
  { id: 'TAP', name: 'Tai Po Market', zh: '大埔墟', x: 1063, y: 104, built: false, exits: [] },
  { id: 'TWO', name: 'Tai Wo', zh: '太和', x: 975, y: 104, built: false, exits: [] },
  { id: 'FAN', name: 'Fanling', zh: '粉嶺', x: 886, y: 104, built: false, exits: [] },
  { id: 'SHS', name: 'Sheung Shui', zh: '上水', x: 798, y: 108, built: false, exits: [] },
  { id: 'LOW', name: 'Lo Wu', zh: '羅湖', x: 710, y: 104, built: false, exits: [] },
  { id: 'LMC', name: 'Lok Ma Chau', zh: '落馬洲', x: 651, y: 137, built: false, exits: [] },
  { id: 'KAT', name: 'Kai Tak', zh: '啟德', x: 1466, y: 503, built: false, exits: [] },
  { id: 'SUW', name: 'Sung Wong Toi', zh: '宋皇臺', x: 1430, y: 579, built: false, exits: [] },
  { id: 'TKW', name: 'To Kwa Wan', zh: '土瓜灣', x: 1378, y: 631, built: false, exits: [] },
  { id: 'HUH', name: 'Hung Hom', zh: '紅磡', x: 1166, y: 741, built: false, exits: [] },
  { id: 'ETS', name: 'East Tsim Sha Tsui', zh: '尖東', x: 1065, y: 770, built: false, exits: [] },
  { id: 'AUS', name: 'Austin', zh: '柯士甸', x: 922, y: 722, built: false, exits: [] },
  { id: 'TWW', name: 'Tsuen Wan West', zh: '荃灣西', x: 317, y: 364, built: false, exits: [] },
  { id: 'LOP', name: 'Long Ping', zh: '朗屏', x: 283, y: 157, built: false, exits: [] },
  { id: 'YUL', name: 'Yuen Long', zh: '元朗', x: 280, y: 221, built: false, exits: [] },
  { id: 'KSR', name: 'Kam Sheung Road', zh: '錦上路', x: 283, y: 286, built: false, exits: [] },
  { id: 'TIS', name: 'Tin Shui Wai', zh: '天水圍', x: 251, y: 93, built: false, exits: [] },
  { id: 'SIH', name: 'Siu Hong', zh: '兆康', x: 214, y: 221, built: false, exits: [] },
  { id: 'TUM', name: 'Tuen Mun', zh: '屯門', x: 214, y: 317, built: false, exits: [] },
  { id: 'SSP', name: 'Sham Shui Po', zh: '深水埗', x: 982, y: 438, built: false, exits: [] },
  { id: 'MOK', name: 'Mong Kok', zh: '旺角', x: 1036, y: 548, built: false, exits: [] },
  { id: 'YMT', name: 'Yau Ma Tei', zh: '油麻地', x: 1036, y: 605, built: false, exits: [] },
  { id: 'JOR', name: 'Jordan', zh: '佐敦', x: 1032, y: 672, built: false, exits: [] },
  { id: 'TST', name: 'Tsim Sha Tsui', zh: '尖沙咀', x: 1032, y: 736, built: false, exits: [] },
  { id: 'CSW', name: 'Cheung Sha Wan', zh: '長沙灣', x: 899, y: 438, built: false, exits: [] },
  { id: 'LCK', name: 'Lai Chi Kok', zh: '荔枝角', x: 817, y: 438, built: false, exits: [] },
  { id: 'MEF', name: 'Mei Foo', zh: '美孚', x: 744, y: 443, built: false, exits: [] },
  { id: 'LAK', name: 'Lai King', zh: '荔景', x: 659, y: 442, built: false, exits: [] },
  { id: 'KWF', name: 'Kwai Fong', zh: '葵芳', x: 584, y: 438, built: false, exits: [] },
  { id: 'KWH', name: 'Kwai Hing', zh: '葵興', x: 500, y: 438, built: false, exits: [] },
  { id: 'TWH', name: 'Tai Wo Hau', zh: '大窩口', x: 415, y: 438, built: false, exits: [] },
  { id: 'TSW', name: 'Tsuen Wan', zh: '荃灣', x: 317, y: 438, built: false, exits: [] },
  { id: 'CEN', name: 'Central', zh: '中環', x: 874, y: 883, built: false, exits: [] },
  { id: 'ADM', name: 'Admiralty', zh: '金鐘', x: 969, y: 891, built: false, exits: [] },
  { id: 'WAC', name: 'Wan Chai', zh: '灣仔', x: 1065, y: 887, built: false, exits: [] },
  { id: 'CAB', name: 'Causeway Bay', zh: '銅鑼灣', x: 1163, y: 887, built: false, exits: [] },
  { id: 'TIH', name: 'Tin Hau', zh: '天后', x: 1257, y: 887, built: false, exits: [] },
  { id: 'FOH', name: 'Fortress Hill', zh: '炮台山', x: 1352, y: 887, built: false, exits: [] },
  { id: 'NOP', name: 'North Point', zh: '北角', x: 1445, y: 882, built: false, exits: [] },
  { id: 'QUB', name: 'Quarry Bay', zh: '鰂魚涌', x: 1546, y: 883, built: false, exits: [] },
  { id: 'TAK', name: 'Tai Koo', zh: '太古', x: 1638, y: 887, built: false, exits: [] },
  { id: 'SWH', name: 'Sai Wan Ho', zh: '西灣河', x: 1733, y: 887, built: false, exits: [] },
  { id: 'SKW', name: 'Shau Kei Wan', zh: '筲箕灣', x: 1822, y: 954, built: false, exits: [] },
  { id: 'HFC', name: 'Heng Fa Chuen', zh: '杏花邨', x: 1862, y: 1040, built: false, exits: [] },
  { id: 'CHW', name: 'Chai Wan', zh: '柴灣', x: 1862, y: 1121, built: false, exits: [] },
];

const BY_ID = new Map(MTR_STATIONS.map((s) => [s.id, s]));

/** Looks up a station on the MTR map by its 3-letter code. */
export const mtrStation = (id: string): MtrStation | undefined => BY_ID.get(id);

/** Returns every station that is built in the game world. */
export const builtStations = (): readonly MtrStation[] => MTR_STATIONS.filter((s) => s.built && s.exits.length > 0);

/** Whether players can select and travel to `id`. */
export const canBoard = (id: string): boolean => {
  const s = BY_ID.get(id);
  return Boolean(s && s.built && s.exits.length > 0);
};

/** Looks up an exit on a built station. */
export const findExit = (stationId: string, code: string): MtrExit | undefined => {
  const s = BY_ID.get(stationId);
  if (!s || !s.built) return undefined;
  return s.exits.find((e) => e.code === code);
};

/** Steps a selection id by `delta` across `items`, wrapping at both ends. */
export function stepSelection(current: string, delta: number, items: readonly string[]): string {
  if (items.length === 0) return '';
  const i = items.indexOf(current);
  if (i < 0) return items[0];
  return items[(((i + delta) % items.length) + items.length) % items.length];
}
