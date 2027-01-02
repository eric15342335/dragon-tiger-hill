/**
 * Every shop sign, street plate and road legend in the game, painted onto one atlas. Surveyed businesses only appear as
 * scenery. The two businesses that the story uses are invented.
 */
import shopData from '../../assets/shops.json';
import marks from '../../assets/shops/marks.json';
import { attachment } from '../../core/attachment';
import { canvas } from '../../core/rendering/textures';

interface SignDef {
  zh: string;
  en?: string;
  c: string;
  bg: string;
  accent?: string;
  mark?: number;
  style?: 'box';
}
/** The colours of a fascia: the board, its letters and the stripes along its edges. */
type Livery = readonly [bg: string, c: string, accent: string];
const PAINT: Partial<Record<string, Livery>> = {
  山道冰室: ['#13392f', '#fff7d9', '#b1dad0'],
  群記茶檔: ['#fffbeb', '#ba2522', '#19724c'],
  "Tang's Roast": ['#ff7928', '#4b2019', '#753215'],
  明星海鮮酒家: ['#ae7143', '#ffd999', '#502923'],
  錢大媽: ['#ed67a5', '#ffffff', '#9e1545'],
};
const INDEPENDENTS: readonly Livery[] = [
  ['#f0e9d8', '#211e1c', '#c03824'],
  ['#122e28', '#ffdc91', '#e9ab4a'],
  ['#ebeee9', '#145465', '#188c9c'],
  ['#962021', '#ffdf9f', '#e5bc52'],
  ['#2a282a', '#f9f4e4', '#b7894d'],
  ['#155d86', '#f6f6f0', '#b7d7e4'],
];
/** Where the two invented shops are in `HORIZONTAL`. The real ones follow them. */
export const CAFE_SIGN = 0;
export const COPY_SHOP_SIGN = 1;
export const TENANTS = shopData.shops.map((s, i) => Object.assign({ id: i + 2 }, s));
/** Fictional, one-off neighbours. The full names are checked against the survey. */
const TRADES = [
  ['果欄', 'fruit'],
  ['茶檔', 'cha-chaan-teng'],
  ['五金', 'hardware'],
  ['餅家', 'bakery'],
  ['海味行', 'seafood'],
  ['髮廊', 'hair'],
  ['燒味', 'roast-meat'],
  ['辦館', 'general'],
  ['參茸藥材', 'chinese-medicine'],
  ['時裝', 'clothes'],
  ['冰室', 'cha-chaan-teng'],
  ['電器', 'electronics'],
  ['麵包店', 'bakery'],
  ['士多', 'convenience'],
  ['咖啡', 'coffee'],
];
const NAMES =
  '晴渡 岩仔 棠灣 銅雀 汐記 榕巷 朗坡 松仔 藍灣 喜棠 橋仔 柚記 南堤 榕尾 月帆 樂埠 西窗 橙巷 柏浪 星井 藍榕 燕渡'.split(
    ' ',
  );
export const NEIGHBOURS = NAMES.flatMap((_, i) =>
  TRADES.map(([trade, category], j) => ({
    id: 2 + TENANTS.length + i * TRADES.length + j,
    zh: NAMES[(i + j * 7) % NAMES.length] + trade,
    en: '',
    category,
  })),
);
function branch(zh: string, name: string): SignDef {
  const mark = marks.findIndex((m) => m.name === name);
  if (mark < 0) throw new Error('Missing shop mark for ' + name);
  return { zh, mark, bg: marks[mark].bg, c: '#fff' };
}
export const HORIZONTAL: SignDef[] = [
  { zh: '永發冰室', en: 'WING FAT CAFE', c: '#fff4dc', bg: '#0f5a4c' },
  { zh: '港大影印', en: 'THESIS BINDING', c: '#101010', bg: '#ffd91a' },
  ...[...TENANTS, ...NEIGHBOURS].map(({ zh, en, id }) => {
    const mark = marks.findIndex((m) => m.name === en);
    if (mark >= 0) return { zh: zh || en, mark, bg: marks[mark].bg, c: '#fff' };
    const [bg, c, accent] = PAINT[zh || en] ?? INDEPENDENTS[id % INDEPENDENTS.length];
    return { zh: zh || en, en: zh && zh !== en ? en : '', bg, c, accent };
  }),
  { zh: '正街街市', en: 'CENTRE STREET MARKET', c: '#214a3d', bg: '#e9dcbf' },
  { zh: '西營盤街市', en: 'SAI YING PUN MARKET', c: '#f4efe1', bg: '#226057' },
  { zh: '西區警署', en: 'WESTERN POLICE STATION', c: '#ffffff', bg: '#244681' },
  { zh: '均益大廈第一期', c: '#f7ece8', bg: '#95655e' },
  { zh: '均益大廈第二期', c: '#f7ece8', bg: '#95655e' },
  { zh: '均益大廈第三期', en: 'KWAN YICK BUILDING PHASE III', c: '#ffeab3', bg: '#374e60' },
  { zh: "KING'S COLLEGE", c: '#252427', bg: '#d8d1c2' },
  { zh: '西寶城', en: 'THE WESTWOOD', c: '#fff9df', bg: '#cc906b' },
  ...[
    'THE SHAW BUILDINGS',
    'ELIOT HALL',
    'MAY HALL',
    '鄧志昂樓',
    'TANG CHI NGONG SCHOOL OF CHINESE',
    '1 UNIVERSITY DRIVE',
    'STARR HALL',
    'LADY HO TUNG HALL',
  ].map((zh) => ({ zh, c: '#fff2d2', bg: '#462f26' })),
  { zh: '許愛周科學館', en: 'HUI OI CHOW SCIENCE BUILDING', c: '#ebe2cb', bg: '#413037' },
  { zh: '厲樹雄科學館', en: 'JAMES HSIOUNG LEE SCIENCE BUILDING', c: '#ebe2cb', bg: '#413037' },
  { zh: '許士芬地質博物館', en: 'STEPHEN HUI GEOLOGICAL MUSEUM', c: '#16272b', bg: '#e3dcca' },
  { zh: '譚榮芬創科翼', en: 'TAM WING FAN INNOVATION WING', c: '#263135', bg: '#c4d3d3' },
  { zh: '譚榮芬創科翼二期', en: 'TAM WING FAN INNOVATION WING TWO', c: '#f6f1dd', bg: '#272524' },
  { zh: '李國賢堂', en: 'SIMON K.Y. LEE HALL', c: '#46372e', bg: '#ede6d7' },
  { zh: '周亦卿樓', en: 'CHOW YEI CHING BUILDING', c: '#f6ead7', bg: '#70392b' },
  { zh: '周亦卿樓上落貨區', en: 'CHOW YEI CHING LOADING BAY', c: '#f6ead7', bg: '#70392b' },
  { zh: '徐朗星文娛中心', en: 'HSU LONG SING AMENITIES CENTRE', c: '#f6ead7', bg: '#594336' },
  { zh: '黃克競樓', en: 'HAKING WONG BUILDING', c: '#f6ead7', bg: '#594336' },
  { zh: '4/F', en: 'LOWER UNIVERSITY STREET', c: '#ffffff', bg: '#28534b' },
  { zh: 'B1', c: '#ffffff', bg: '#151e28' },
  { zh: 'B2', c: '#ffffff', bg: '#151e28' },
  { zh: '5/F', en: 'UPPER UNIVERSITY STREET', c: '#ffffff', bg: '#28534b' },
  { zh: 'LG/F', en: 'LOWER UNIVERSITY STREET', c: '#ffffff', bg: '#28534b' },
  { zh: 'G/F', en: 'UPPER UNIVERSITY STREET', c: '#ffffff', bg: '#28534b' },
  { zh: '鄭裕彤教學樓', en: 'CHENG YU TUNG TOWER', c: '#ffffff', bg: '#583b32' },
  { zh: '逸夫教學樓', en: 'RUN RUN SHAW TOWER', c: '#ffffff', bg: '#583b32' },
  { zh: '賽馬會教學樓', en: 'THE JOCKEY CLUB TOWER', c: '#ffffff', bg: '#583b32' },
  { zh: '香港大學校園', en: 'THE UNIVERSITY OF HONG KONG', c: '#503b2d', bg: '#eee6d9' },
  { zh: '香港大學', en: 'The University of Hong Kong', c: '#fbf4dd', bg: '#322c28' },
  { zh: '徐展堂樓', en: 'T.T. TSUI BUILDING', c: '#302927', bg: '#ded7c8' },
  { zh: '明華綜合大樓', en: 'MENG WAH COMPLEX', c: '#fff0c7', bg: '#592c22' },
  { zh: '1/F  儀禮堂', en: 'T4 / T5    ELIOT HALL', c: '#ffffff', bg: '#244e40' },
  { zh: '3/F  梅堂', en: 'MAY HALL', c: '#ffffff', bg: '#244e40' },
  { zh: '太古樓', en: 'SWIRE BUILDING', c: '#41392f', bg: '#efe9da' },
  { zh: '太古堂', en: 'SWIRE HALL', c: '#efe9da', bg: '#50332e' },
  { zh: '方樹泉文娛中心', en: 'FONG SHU CHUEN AMENITIES CENTRE', c: '#41392f', bg: '#efe9da' },
  { zh: '莊月明化學樓', en: 'CHONG YUET MING CHEMISTRY BUILDING', c: '#fff1d9', bg: '#95203f' },
  { zh: '莊月明物理樓', en: 'CHONG YUET MING PHYSICS BUILDING', c: '#224553', bg: '#e1eced' },
  { zh: '第一街', en: 'First Street', c: '#111', bg: '#f3f3ee' },
  { zh: '第二街', en: 'Second Street', c: '#111', bg: '#f3f3ee' },
  { zh: '第三街', en: 'Third Street', c: '#111', bg: '#f3f3ee' },
  { zh: '高街', en: 'High Street', c: '#111', bg: '#f3f3ee' },
  { zh: '西區軍營', en: 'WESTERN BARRACKS', c: '#fff6e0', bg: '#263830' },
  { zh: '禮賢會堂', c: '#f2d272', bg: '#182538' },
  { zh: '禮賢會香港堂', en: 'CHINESE RHENISH CHURCH', c: '#f2d272', bg: '#5a2120' },
  { zh: '卑路乍灣公園', en: 'BELCHER BAY PARK', bg: '#137447', c: '#ffffff' },
  { zh: '堅尼地城游泳池', en: 'KENNEDY TOWN SWIMMING POOL', bg: '#13566a', c: '#f7faf6' },
  { zh: '順安大廈', en: 'SHUN ON BUILDING', bg: '#815b4c', c: '#fff4d4' },
  { zh: '海傍大廈', en: 'SEA VIEW MANSION', bg: '#e3d3b1', c: '#463426' },
  { zh: '翡翠閣', en: 'JADE COURT', bg: '#255f55', c: '#f9de9d' },
  { zh: '南海商場', en: 'NAN HAI PLAZA', bg: '#972e28', c: '#ffe395' },
  { zh: '堅城中心', en: 'KENNEDY TOWN CENTRE', bg: '#36454a', c: '#e8cd92' },
  { zh: '建益大樓', en: 'KIN YICK MANSION', bg: '#9f655d', c: '#fff9e4' },
  { zh: "ALVY'S", en: 'PIZZA & BEER', bg: '#ad322c', c: '#fff8df' },
  { zh: '串燒堂', en: 'BBQ KITCHEN', bg: '#292021', c: '#ffd886', accent: '#a42122' },
  { zh: 'CHICKEES', bg: '#f8ba42', c: '#36291a', accent: '#bf3528' },
  { zh: '十二味', en: 'TWELVE FLAVORS', bg: '#a92f26', c: '#fff3dd' },
  { zh: '西環街坊福利會', en: 'KENNEDY TOWN KAI-FONG WELFARE ASSOCIATION', bg: '#ede4cb', c: '#942f2c' },
  { zh: '益豐花園', en: 'YICK FUNG GARDEN', bg: '#934733', c: '#fff3d6' },
  { zh: '大新閣', en: 'SUN COURT', bg: '#325954', c: '#ffdaa4' },
  { zh: '曉暉大廈', en: 'SUNGLOW BUILDING', bg: '#ebe1c5', c: '#8e3a24' },
  { zh: '澤安閣', en: 'CHESTER COURT', bg: '#4b5974', c: '#fff1c4' },
  { zh: '三匯大廈', en: 'SUM WAY MANSION', bg: '#7b3039', c: '#ffe1ba' },
  { zh: '新城大樓', en: 'SUN SHING BUILDING', bg: '#505d52', c: '#ffebbf' },
  { zh: '中原地產 西寶城分行', en: 'CENTALINE PROPERTY', bg: '#ba2226', c: '#ffffff', accent: '#ecc74d' },
  { zh: '英藝幼稚園', en: 'ZENITH KINDERGARTEN', bg: '#376590', c: '#fff4bb', accent: '#d28d26' },
  { zh: '太康大廈', en: 'TAI HONG BUILDING', bg: '#225474', c: '#fff1ca' },
  { zh: '珍珠閣', en: 'PEARL COURT', bg: '#dbd1ba', c: '#9e302e' },
  { zh: '明珠閣', en: 'BRILLIANT COURT', bg: '#6c3c2e', c: '#ffeac3' },
  { zh: '城暉大廈', en: 'KENNEDY TOWN BUILDING', bg: '#ecdfcc', c: '#573528' },
  { zh: '龍翔花園', en: 'LUNG CHEUNG GARDEN', bg: '#3b5155', c: '#ffdb90' },
  { zh: '文偉電單車中心', en: 'MAN WAI MOTORCYCLE CENTRE', bg: '#b41e1f', c: '#fffafa', accent: '#242528' },
  { zh: 'CHAMPION', en: 'AUTOMOBILE SERVICES', bg: '#193860', c: '#ffffff', accent: '#e4932b' },
  { zh: 'WHEAT AND WOOD', bg: '#163e3c', c: '#fce3bd' },
  { zh: 'KUMON', bg: '#74ceef', c: '#172933' },
  { zh: '百佳超級市場', en: 'PARKnSHOP', bg: '#0d509f', c: '#fff', accent: '#e84922' },
  { zh: '翡翠商場', en: 'JADE COURT', bg: '#245457', c: '#fff1d5' },
  { zh: '寶翠閣', en: 'BELCHER COURT', bg: '#205a60', c: '#f3dfbc' },
  { zh: '南雄大廈', en: 'NAM HUNG MANSION', bg: '#774536', c: '#fff6da' },
  { zh: 'LIFESTYLE', en: 'AUTO DETAILING', bg: '#27282a', c: '#f7f3e8' },
  { zh: 'TRYBE', bg: '#172229', c: '#f0efe5', accent: '#91be6c' },
  { zh: '珍珠閣 B座', en: 'PEARL COURT BLOCK B', bg: '#183932', c: '#ffe2a0' },
  { zh: '海都樓', en: 'HOI TAO BUILDING', bg: '#bca17b', c: '#422b23' },
  { zh: 'M. CAKE', en: 'TAIWAN BAKERY', bg: '#fbce70', c: '#66291f' },
  { zh: 'TIN FAT', en: 'MARINATED FOOD', bg: '#8a2525', c: '#fff1b3' },
  { zh: '錢大媽 卑路乍街', en: 'QIAN DAMA', bg: '#bf3027', c: '#fff6e1' },
  { zh: '茶星人', en: 'E.TEA', bg: '#294e50', c: '#ffebaf' },
  { zh: '保良局陳區碧茵頤養院', en: 'PO LEUNG KUK CHAN AU BIG YAN HOME FOR THE ELDERLY', bg: '#eee5c4', c: '#7a2b23' },
  { zh: '卑路乍街休憩處', en: "BELCHER'S STREET SITTING-OUT AREA", bg: '#125b45', c: '#f5f5d7' },
  { zh: 'A ONE', en: 'PORK CHOP NOODLES • SINCE 1989', bg: '#ffecbc', c: '#a52017', accent: '#bb2917' },
  { zh: '阿一豬扒酸辣米線', en: 'A ONE PORK CHOP SPICY RICE NOODLE', bg: '#ffecbc', c: '#a52017', accent: '#bb2917' },
  { zh: '智高物業', en: 'WISDOM BRIGHT REALTY', bg: '#b42921', c: '#fff7de', accent: '#f4b234' },
  { zh: '利豐行洗衣專門店', en: 'LAUNDRY', bg: '#e3f5ff', c: '#18698a', accent: '#00a3a4' },
  { zh: '順豐站', en: 'SF EXPRESS', bg: '#202632', c: '#ffffff', accent: '#db3522' },
  { zh: '黃文雄醫生', en: 'DR WONG MAN HUNG', bg: '#e4f6e7', c: '#185747', accent: '#1d867a' },
  { zh: '龍翔花園停車場', en: 'LUNG CHEUNG GARDEN CAR PARK', bg: '#145954', c: '#fff7db' },
  { zh: '仁濟醫院方江輝幼稚園', en: 'YCH FONG KONG FAI KINDERGARTEN', bg: '#ffeaab', c: '#174a6c' },
  { zh: 'TAI YUEN', en: 'ELECTRICAL', bg: '#233e67', c: '#fdfae4', accent: '#e5482b' },
  { zh: '西祥街', en: 'Sai Cheung Street', bg: '#f3f3ee', c: '#131817' },
  { zh: '英皇書院', c: '#d8ceb6', bg: '#612720' },
  { zh: '祥香茶餐廳', en: 'CHEUNG HEUNG', bg: '#fbf4d5', c: '#14533d' },
  { zh: '農場冰室', en: 'THE FARM CAFE', bg: '#426450', c: '#fff4e2' },
  { zh: '泰興泰國菜館', en: 'THAI HENG', bg: '#783124', c: '#ffce55' },
  { zh: '紅興港式懷舊小食', en: 'HUNG HING', bg: '#ee3122', c: '#fff4ba' },
  { zh: '招商永隆銀行', en: 'CMB WING LUNG BANK', bg: '#b5222c', c: '#ffffff' },
  { zh: '本舍', en: 'TOWNPLACE', bg: '#333638', c: '#f8f8f2' },
  { zh: '吉席街18號', en: '18 CATCHICK STREET', bg: '#c8cac7', c: '#252d3d' },
  { zh: 'THE SEAFOOD KITCHEN', bg: '#173753', c: '#fcf8e9' },
  { zh: '海怡花園', en: 'HARBOUR VIEW GARDEN', bg: '#2c5750', c: '#ffe7a4' },
  { zh: '嚐囍煲仔小菜', en: 'SHEUNG HEI', bg: '#952419', c: '#f6dd9e' },
  { zh: '同興樓', en: 'TUNG HING BUILDING', bg: '#ddcaa7', c: '#91212c' },
  { zh: '豪景茶餐廳', en: 'HO KING', bg: '#e5e2bb', c: '#b11f21' },
  { zh: '西環中西大藥房', en: 'KENNEDY TOWN DISPENSARY', bg: '#bd251c', c: '#ffffff' },
  { zh: '金寶大藥房', en: 'KAM PO DISPENSARY', bg: '#fef5bf', c: '#bc2112' },
  { zh: '香港仔君豪魚蛋王', bg: '#dba62d', c: '#77201a' },
  { zh: '交通銀行', en: 'BANK OF COMMUNICATIONS', bg: '#174e96', c: '#fffafa' },
  { zh: '輝豪酒店', en: 'MIA CASA', bg: '#302c2e', c: '#ffdfbb' },
  { zh: '佳記餐廳', en: 'KAI KEE RESTAURANT', bg: '#89241c', c: '#fffbd7' },
  { zh: '大新銀行', en: 'DAH SING BANK', bg: '#16529e', c: '#ffffff' },
  { zh: '點點心', en: 'DIMDIMSUM', bg: '#c73545', c: '#fff8ed' },
  { zh: '大家樂', en: 'CAFE DE CORAL', bg: '#f8b733', c: '#26292b' },
  { zh: '上海姥姥', en: 'SHANGHAI LAO LAO', bg: '#781924', c: '#fff1dd' },
  { zh: '阿元來了', en: 'YUAN IS HERE', bg: '#f1deb3', c: '#40372a' },
  { zh: '富豐大藥房', en: 'FORTUNE PHARMACY', bg: '#be262a', c: '#ffffff' },
  { zh: '富邦銀行', en: 'FUBON BANK', bg: '#064488', c: '#ffffff' },
  { zh: 'LEXINGTON HILL', bg: '#3e4c4b', c: '#e4c488' },
  { zh: '寶雅山', en: "BELCHER'S HILL", bg: '#40302b', c: '#fee7aa' },
  { zh: '吉喆', en: 'THE HIGHLINE', bg: '#334847', c: '#ffe3b1' },
  { zh: '五福大廈', en: 'NEW FORTUNE HOUSE', bg: '#9e4236', c: '#fff9cd' },
  { zh: 'DOUGH BROS.', bg: '#296458', c: '#fff3e5' },
  { zh: 'WAFFLING BEANS', bg: '#eedabe', c: '#47372f' },
  { zh: 'CRAFT BREW & CO.', bg: '#343435', c: '#efd9a4' },
  { zh: '想甜嚐甜', en: 'SWEET DREAMER DESSERT', bg: '#f9ead3', c: '#9b4b2d' },
  { zh: '美菲閣', en: 'SMITHFIELD COURT', bg: '#254b42', c: '#faf1ce' },
  { zh: '維記', en: 'WAI KEE CAFE', bg: '#f7d793', c: '#b62024' },
  { zh: '元氣壽司', en: 'GENKI SUSHI', bg: '#ffc431', c: '#221e1b' },
  { zh: 'SUBWAY', bg: '#166941', c: '#fff3af' },
  { zh: '熟食中心', en: 'COOKED FOOD CENTRE', bg: '#bc3424', c: '#ffffdd' },
  { zh: '士美菲路', en: 'Smithfield', bg: '#f7f6eb', c: '#18191a' },
  { zh: '北街', en: 'North Street', bg: '#f7f6eb', c: '#18191a' },
  { zh: '吉席街', en: 'Catchick Street', bg: '#f7f6eb', c: '#18191a' },
  { zh: '石山街', en: 'Rock Hill Street', bg: '#f7f6eb', c: '#18191a' },
  { zh: '科士街', en: 'Forbes Street', bg: '#f7f6eb', c: '#18191a' },
  { zh: '堅尼地城站', en: 'Kennedy Town Station', bg: '#192331', c: '#ffffff' },
  { zh: '太興', en: 'TAI HING', bg: '#85232b', c: '#ffedc6' },
  { zh: '出口 A', en: 'EXIT A', bg: '#192331', c: '#ffffff' },
  { zh: '出口 B', en: 'EXIT B', bg: '#192331', c: '#ffffff' },
  { zh: '出口 C', en: 'EXIT C', bg: '#192331', c: '#ffffff' },
  { zh: '專線小巴', en: 'GREEN MINIBUS', bg: '#0c6945', c: '#ffffff' },
  // Surveyed North Street building boards and ground-floor shop fascias.
  { zh: '五福大廈Ａ座', en: 'NEW FORTUNE HOUSE BLOCK A', bg: '#262426', c: '#f2dfb3' },
  { zh: '錦興大廈', en: 'KAM HING BUILDING', bg: '#3e332e', c: '#f7e6c4' },
  { zh: '同發大樓', en: 'TUNG FAT BUILDING', bg: '#3c5254', c: '#f7ecd3' },
  { zh: '昌裕大廈', en: 'CHEONG YUE MANSION', bg: '#7b3e34', c: '#fff0cf' },
  { zh: '采逸軒', en: 'LA MAISON DU NORD', bg: '#45313a', c: '#f5e2ba' },
  { zh: '福安大廈', en: 'FOOK ON BUILDING', bg: '#6e363c', c: '#fae7c8' },
  { zh: '嘉明大廈', en: 'KA MING BUILDING', bg: '#29292b', c: '#f3d8a3' },
  { zh: '建隆樓', en: 'KIN LIONG MANSION', bg: '#6c322c', c: '#fce8c0' },
  { zh: '鴻利樓', en: 'HUNG LEE BUILDING', bg: '#2e3438', c: '#f2dfb5' },
  { zh: '五福地產', en: 'NEW FORTUNE PROPERTY', bg: '#155c47', c: '#fff6d6', accent: '#d8b454' },
  { zh: '文博教育', en: 'MAN POK EDUCATION', bg: '#1f7a91', c: '#ffffff', accent: '#9ae2f2' },
  { zh: '利百嘉', en: 'REBECCA', bg: '#201e20', c: '#f2cf7e', accent: '#b8322c' },
  { zh: '華泰電器行', en: 'WAH TAI ELECTRICAL', bg: '#f5f1e4', c: '#be2622', accent: '#c92e28' },
  { zh: '金鷹乾洗', en: 'GOLDEN EAGLE LAUNDRY', bg: '#1c4c7d', c: '#ffe38d', accent: '#5da6d6' },
  { zh: 'JUNELS', en: 'STUDIO', bg: '#5a3f2d', c: '#f7ead6' },
  { zh: '梧桐館', en: 'WUTONG KITCHEN', bg: '#1f2c27', c: '#e8d7ae', accent: '#4f7a63' },
  { zh: '愛心寵物醫院', en: 'LOVE PET CLINIC', bg: '#f4f7fa', c: '#1c5a8a', accent: '#3c96c9' },
  { zh: 'HKDR', en: 'HONG KONG DOG RESCUE', bg: '#f5f8f7', c: '#1c6b69', accent: '#2fa09b' },
  { zh: '禮頓琴行', en: 'LEIGHTON PIANO STUDIO', bg: '#b8a892', c: '#1c5a34', accent: '#9c2824' },
  {
    zh: '恩悅綜合家庭服務中心',
    en: 'GRACE INTEGRATED FAMILY SERVICE CENTRE',
    bg: '#1b6c6d',
    c: '#ffffff',
    accent: '#7bc7be',
  },
  { zh: '正斗滷鵝', en: 'TASTY MARINATED GOOSE', bg: '#3b241d', c: '#f7d586', accent: '#9e3b2e' },
  { zh: '家農優質果菜', en: 'FRESH PRODUCE', bg: '#1b6b3a', c: '#fff8d4', accent: '#f0c43a' },
  { zh: '悅點居', en: 'YUE DIM SUM', bg: '#f3e9d6', c: '#9e2629', accent: '#c44b43' },
  { zh: '優鮮時光', en: 'FRESH TIME MARKET', bg: '#1b5f9e', c: '#ffffff', accent: '#6ec0f0' },
  { zh: '中原地產 北街分行', en: 'CENTALINE PROPERTY', bg: '#ba2226', c: '#ffffff', accent: '#ecc74d' },
  { zh: '陳永泰', en: 'CHAN WING TAI', bg: '#221f20', c: '#f6d47c', accent: '#a87d32' },
  { zh: '專誠物業', en: 'SINCERE PROPERTY', bg: '#1b3863', c: '#ffffff', accent: '#e0a938' },
  { zh: '萍姐花店', en: 'PING FLORIST', bg: '#f7f3eb', c: '#b82534', accent: '#3b8054' },
  { zh: '營多市場', en: 'INDO MARKET', bg: '#f2c324', c: '#1a5c32', accent: '#237a42' },
  { zh: '粉麵世家', en: 'NOODLE HOUSE', bg: '#b02422', c: '#ffea9e', accent: '#e3b246' },
  { zh: '卓記', en: 'CHEUK KEE', bg: '#1b5e3f', c: '#ffe085', accent: '#c72c28' },
  { zh: 'SOFT THUNDER', en: 'BAKERY', bg: '#4e5052', c: '#f5f2eb' },
  { zh: '冠豐參茸藥業', en: 'KWUN FUNG GINSENG', bg: '#f5f0e2', c: '#b52420', accent: '#c88d32' },
  { zh: '東興食品', en: 'TUNG HING FOOD', bg: '#c72b24', c: '#fff8e1', accent: '#f5f2e6' },
  { zh: '美聯物業', en: 'MIDLAND REALTY', bg: '#f4c524', c: '#1c1b1a', accent: '#242322' },
  { zh: '麥蛋糕', en: 'MAK CAKE', bg: '#5e3926', c: '#ffd48a', accent: '#d97634' },
  { zh: '功夫茶', en: 'KUNG FU TEA', bg: '#212422', c: '#8ad48a', accent: '#3d8f53' },
  // Surveyed Catchick Street shopfronts and building boards (North St to Sands St).
  { zh: 'GOLDEN SCENE', en: '高先電影院', bg: '#e6e2d5', c: '#1b1d1f', accent: '#222426' },
  { zh: '24/7 FITNESS', bg: '#0c758a', c: '#ffffff', accent: '#42b8cc' },
  { zh: '日本城 JHC', en: 'JAPAN HOME CENTRE', bg: '#f5cc1b', c: '#c81c24', accent: '#d82028' },
  { zh: '家豐地產', en: 'KA FUNG PROPERTY', bg: '#9a1e24', c: '#fbe05c', accent: '#f0c434' },
  { zh: 'LMS 僱傭中心', en: 'LMS EMPLOYMENT AGENCY', bg: '#ebe5d8', c: '#2a241e', accent: '#287d48' },
  { zh: '求知文具', en: 'KNOWLEDGE STATIONERY', bg: '#eceae2', c: '#182438', accent: '#2660a8' },
  { zh: '維珍時尚坊', en: 'VIRGINIA FASHION', bg: '#8a1b38', c: '#fff7f4', accent: '#d9899e' },
  { zh: '青目眼鏡', en: 'CLEAR VISION OPTICAL', bg: '#165a9e', c: '#ffffff', accent: '#187c4b' },
  { zh: '麗明手袋皮具公司', en: 'LAI MING LEATHER GOODS', bg: '#eceae4', c: '#6e1e3a', accent: '#9c2d52' },
  { zh: 'CE boutique', bg: '#c8347a', c: '#fff8fc', accent: '#f48ec0' },
  { zh: '靚靚玉器水晶店', en: 'JADE & CRYSTAL', bg: '#f2ca24', c: '#c41e22', accent: '#d42428' },
  { zh: '海怡花園第一座', en: 'HARBOUR VIEW GARDEN 1', bg: '#ede8dc', c: '#23201c' },
  { zh: '佳景物業', en: 'KA KING PROPERTY', bg: '#1f2124', c: '#f5d028', accent: '#f2c424' },
  { zh: "SMASH'D BURGERS", bg: '#1d1e20', c: '#f4eee2', accent: '#c89b54' },
  { zh: 'OASIS', en: 'BISTRO & CAFE', bg: '#f2efe8', c: '#2c6848', accent: '#c89862' },
  { zh: 'cyclingtown', en: 'BICYCLE SHOP', bg: '#1c1e20', c: '#ffffff', accent: '#e8e6e0' },
  { zh: '何國偉中醫', en: 'DR HO KWOK WAI TCM', bg: '#e8e5dc', c: '#1c1d1f', accent: '#548278' },
  { zh: 'Salon Ziwei', bg: '#1c1b1d', c: '#e2bd64', accent: '#9c7e38' },
  { zh: 'APEX hair', bg: '#232428', c: '#f0ece4', accent: '#848890' },
  { zh: 'pawsbuddy', en: 'PET SHOP', bg: '#2d2f30', c: '#46a852', accent: '#c29d6a' },
  { zh: 'APPS', en: 'BOUTIQUE', bg: '#382a22', c: '#f8f5ee', accent: '#2a2c2e' },
  { zh: '和記玻璃鏡業公司', en: 'WO KEE GLASS', bg: '#2f9440', c: '#fae448', accent: '#1f6e2d' },
  { zh: '學研社', en: 'STEM ACADEMY', bg: '#ece6da', c: '#224c78', accent: '#d67828' },
  { zh: 'GO24 FITNESS', en: 'OPEN 24 HOURS', bg: '#f2f1ed', c: '#181a1d', accent: '#d92838' },
  { zh: '新興食家', en: 'SUN HING RESTAURANT', bg: '#eee2b8', c: '#be2822' },
  { zh: '美暉大廈', en: 'MARKFIELD BUILDING', bg: '#374745', c: '#ffe6ae' },
  { zh: '公眾休憩用地', en: 'PUBLIC OPEN SPACE', bg: '#175a45', c: '#f2f6de' },
  { zh: '香港西區浸信會長者鄰里中心', en: 'WEST POINT BAPTIST ELDERLY CENTRE', bg: '#eedac0', c: '#453535' },
  { zh: '明愛賽馬會石塘咀青少年綜合服務', en: 'CARITAS JOCKEY CLUB   SHEK TONG TSUI', bg: '#f2eddd', c: '#96362d' },
  { zh: '譚杜佩珍日託嬰兒園', en: 'JESSIE TAM DAY CRECHE', bg: '#e9dc9a', c: '#1c5952' },
  { zh: '聖安多尼院', en: "ST. ANTHONY'S HOUSE", bg: '#e6d6b3', c: '#674031' },
  { zh: '聖士提反堂小學', en: "ST. STEPHEN'S CHURCH PRIMARY SCHOOL", bg: '#793c31', c: '#ffead5' },
  { zh: '聖類斯中學', en: 'ST. LOUIS SCHOOL', bg: '#e5dcc3', c: '#273e35' },
  { zh: '毓明閣', en: 'YUK MING TOWERS', bg: '#425453', c: '#eee0b3' },
  { zh: '曉譽', en: 'HIGH WEST', bg: '#262e32', c: '#ddd3be' },
  { zh: '景輝大廈', en: 'KINGSFIELD TOWER', bg: '#482b21', c: '#f3e4c8' },
  { zh: 'SoulFree', en: 'COFFEE', bg: '#dce1d9', c: '#262429' },
  { zh: '暢和麵家', en: 'CHEUNG WO NOODLES', bg: '#941723', c: '#fff2bd' },
  { zh: '山道冰室', en: 'MOUNTAIN ROAD CAFE', bg: '#13392f', c: '#fff7d9' },
  { zh: '759阿信屋', en: '759 STORE', bg: '#912263', c: '#ffffff' },
  { zh: '東海堂', en: 'arome', bg: '#eeeae8', c: '#4b2426' },
  { zh: '薄扶林道', en: 'Pok Fu Lam Road', bg: '#1f604a', c: '#ffffff' },
  { zh: '九龍（西）', en: 'Kowloon (W)', bg: '#1a5350', c: '#ffffff' },
  { zh: 'Paper Max', en: 'PAPER MAX CORP.', bg: '#f3ece2', c: '#193b73' },
  { zh: 'Yan Ngai', en: '', bg: '#812119', c: '#ffdaa0' },
  { zh: '聖安多尼堂', en: 'ST. ANTHONY’S CHURCH', bg: '#eeebd8', c: '#463829' },
  { zh: '香港潮商學校', en: 'CHIU SHEUNG SCHOOL, HONG KONG', bg: '#106459', c: '#faf6df' },
  { zh: '聖保羅書院', en: 'ST. PAUL’S COLLEGE', bg: '#edede5', c: '#222628' },
  { zh: '聖士提反堂中學', en: 'S.K.H. ST. STEPHEN’S CHURCH COLLEGE', bg: '#894936', c: '#efe4cb' },
  { zh: '聖安多尼學校', en: 'ST. ANTHONY’S SCHOOL', bg: '#ebd6b2', c: '#504331' },
  { zh: '聖公會聖彼得小學', en: 'S.K.H. ST. PETER’S PRIMARY SCHOOL', bg: '#c16f4b', c: '#fff3d8' },
  { zh: '石塘咀市政大廈', en: 'SHEK TONG TSUI MUNICIPAL SERVICES BUILDING', bg: '#bcb4a2', c: '#3c3329' },
  { zh: '石塘咀街市', en: 'SHEK TONG TSUI MARKET', bg: '#177257', c: '#ffffff' },
  { zh: '魯班先師廟', en: '', bg: '#591e16', c: '#ffcf55' },
  { zh: '香港商業中心', en: 'HONG KONG PLAZA', bg: '#dce9cf', c: '#14695d' },
  { zh: '太平洋廣場', en: 'PACIFIC PLAZA', bg: '#273434', c: '#f1cc93' },
  { zh: '維壹', en: 'HARBOUR ONE', bg: '#202c36', c: '#d7cbaa' },
  { zh: '翰林峰', en: 'NOVUM WEST', bg: '#26383c', c: '#c7b693' },
  { zh: '山景園', en: 'HILLVIEW GARDEN', bg: '#564d3c', c: '#e6dfa8' },
  { zh: '學士臺', en: 'ACADEMIC TERRACE', bg: '#a08372', c: '#ffffff' },
  { zh: '翰林軒', en: 'UNIVERSITY HEIGHTS', bg: '#2c4644', c: '#decd98' },
  { zh: '羲皇臺', en: 'HEE WONG TERRACE', bg: '#ece6d5', c: '#21392a' },
  { zh: '山市樓', en: 'SANDS HOUSE', bg: '#965741', c: '#fff9ce' },
  { zh: '清深洗衣專門店', en: 'LAUNDRY', bg: '#30708b', c: '#fafaf8' },
  { zh: '堅城商業大廈', en: 'KENNEDY TOWN COMMERCIAL CENTRE', bg: '#4b4740', c: '#efe6cb' },
  { zh: '言語及聽覺診所', en: 'SPEECH & HEARING CLINIC', bg: '#286950', c: '#ffffff' },
  { zh: '南海大廈', en: 'NAN HAI MANSION', bg: '#8b4734', c: '#eee3c9' },
  { zh: '海傍大廈 37A', en: 'SEA VIEW MANSION', bg: '#d8d4c2', c: '#567974' },
  { zh: 'OK便利店 山市樓', en: 'CIRCLE K', bg: '#ef5130', c: '#ffffff' },
  { zh: '卑路乍灣海濱長廊', en: 'BELCHER BAY PROMENADE', bg: '#223f50', c: '#f5efe7' },
  { zh: '西區副食品批發市場', en: 'WESTERN WHOLESALE FOOD MARKET', bg: '#27758b', c: '#ffffff' },
  { zh: '嘉安大廈', en: 'KA ON BUILDING', bg: '#736457', c: '#ffe4bd' },
  { zh: '加多近街', en: 'Cadogan Street', bg: '#f7f4e9', c: '#121212' },
  { zh: '爹核士街', en: 'Davis Street', bg: '#f7f4e9', c: '#121212' },
  { zh: '加多近街臨時花園', en: 'CADOGAN STREET TEMPORARY GARDEN', bg: '#1e5444', c: '#ffffff' },
  { zh: '高逸華軒', en: 'MANHATTAN HEIGHTS', bg: '#2c3232', c: '#f7dfae' },
  { zh: '泓都', en: 'THE MERTON', bg: '#255555', c: '#f0ebdb' },
  { zh: '加多近山', en: 'CADOGAN', bg: '#2b323c', c: '#e8d8be' },
  { zh: '嘉融酒店', en: 'CONCORD HOTEL', bg: '#303740', c: '#ede8c4' },
  { zh: '匯豐銀行理財易中心', en: 'HSBC EXPRESS BANKING', bg: '#ececea', c: '#ab1825' },
  { zh: '裕福大廈', en: 'YUE FUK BUILDING', bg: '#7e6551', c: '#f3dfc1' },
  { zh: '持平大廈', en: 'CHI PING BUILDING', bg: '#e3d9c8', c: '#852b23' },
  { zh: '誠泰大樓', en: 'SHING TAI BUILDING', bg: '#e5e2d5', c: '#872b24' },
  { zh: 'FUSION', en: 'BY PARKNSHOP', bg: '#33463c', c: '#f5edcb' },
  { zh: 'OOLAA', en: '', bg: '#2d3936', c: '#eeede3' },
  { zh: '% ARABICA', en: '', bg: '#f7f6f0', c: '#242927' },
  { zh: 'PICI', en: '', bg: '#8b1924', c: '#fffaf4' },
  { zh: '厚興瑜記', en: 'HANDMADE FISH BALLS', bg: '#b2211e', c: '#f7da8c' },
  { zh: 'ERIC KAYSER', en: 'ARTISAN BOULANGER', bg: '#4d3728', c: '#e8c088' },
  { zh: 'CANADIAN PIZZA', en: '', bg: '#bb2520', c: '#fffdf4' },
  { zh: "Fish 'n' Chick", en: '', bg: '#37454a', c: '#fffefe' },
  { zh: 'TEQUILA ON DAVIS', en: '', bg: '#936031', c: '#f8edd2' },
  { zh: 'PICCOLO', en: '', bg: '#395577', c: '#fffefe' },
  { zh: 'BISTRONOMIQUE', en: '', bg: '#37454a', c: '#f8edd2' },
  { zh: 'HARBOUR RESTAURANT', en: '', bg: '#27584c', c: '#fffefe' },
  { zh: 'MAMA MALOUM', en: '', bg: '#433742', c: '#fffefe' },
  { zh: '添利閣', en: '', bg: '#20292f', c: '#f8edd2' },
  { zh: '志豐樓', en: '', bg: '#395577', c: '#f8edd2' },
  { zh: 'THE COFFTEA SHOP', en: '', bg: '#37454a', c: '#fffefe' },
  { zh: 'BRESOLA', en: '', bg: '#752f2a', c: '#fffefe' },
  { zh: 'FALAFEL HUT', en: '', bg: '#433742', c: '#f8edd2' },
  { zh: 'KEFI', en: '', bg: '#936031', c: '#f8edd2' },
  { zh: '聚賢逸居', en: '', bg: '#395577', c: '#fffefe' },
  { zh: 'WAH FUNG', en: '', bg: '#37454a', c: '#f8edd2' },
  { zh: 'LE GOUTER', en: '', bg: '#27584c', c: '#fffefe' },
  { zh: 'DENTADA', en: '', bg: '#752f2a', c: '#f8edd2' },
  { zh: '昌吉大廈', en: '', bg: '#433742', c: '#fffefe' },
  { zh: '聯威新樓', en: '', bg: '#20292f', c: '#f8edd2' },
  { zh: 'CHICKEN FACTORY', en: '', bg: '#395577', c: '#f8edd2' },
  { zh: 'PIZZERIA ITALIA', en: '', bg: '#27584c', c: '#f8edd2' },
  { zh: '堅尼地大廈', en: '', bg: '#433742', c: '#f8edd2' },
  { zh: '西環新樓', en: '', bg: '#20292f', c: '#fffefe' },
  { zh: 'MANGZANE', en: '', bg: '#395577', c: '#fffefe' },
  { zh: '42 DAVIS', en: '', bg: '#752f2a', c: '#f8edd2' },
  { zh: 'COMPTOIR', en: '', bg: '#433742', c: '#fffefe' },
  { zh: "MISSY HO'S", en: '', bg: '#20292f', c: '#f8edd2' },
  { zh: '安發大廈', en: '', bg: '#936031', c: '#fffefe' },
  { zh: 'CHILL AND GRILL', en: '', bg: '#37454a', c: '#fffefe' },
  { zh: 'KTM BAR KITCHEN', en: '', bg: '#27584c', c: '#f8edd2' },
  { zh: 'KTOWN BAR & GRILL', en: '', bg: '#752f2a', c: '#fffefe' },
  { zh: '泓都一座', en: 'THE MERTON 1', bg: '#285958', c: '#f7efdf' },
  { zh: '泓都三座', en: 'THE MERTON 3', bg: '#285958', c: '#f7efdf' },
  { zh: '西港城', en: 'WESTERN MARKET', bg: '#773529', c: '#ffe4ad' },
  { zh: 'WESTERN MARKET', en: '西港城', bg: '#365450', c: '#f6e8cd' },
  { zh: '1906', en: '', bg: '#ddd0b7', c: '#492f22' },
  { zh: '啟德商業大廈', en: 'KAI TAK COMMERCIAL BUILDING', bg: '#765240', c: '#fff1cc' },
  { zh: '308 CENTRAL DES VOEUX', en: '', bg: '#192637', c: '#fff1d8' },
  // Sheung Wan landmarks, parks, and verified street shop fascias east of Eastern Street.
  { zh: '西營盤社區綜合大樓', en: 'SAI YING PUN COMMUNITY COMPLEX', bg: '#4e4842', c: '#f6ecd6' },
  { zh: '帝后華庭', en: "QUEEN'S TERRACE", bg: '#3e352d', c: '#f2dfb3' },
  { zh: '皇后街熟食市場', en: 'QUEEN STREET COOKED FOOD MARKET', bg: '#9b3526', c: '#fff3d4' },
  { zh: '上環市政大廈', en: 'SHEUNG WAN MUNICIPAL SERVICES BUILDING', bg: '#8a3c2a', c: '#fff5e4' },
  { zh: '上環文娛中心', en: 'SHEUNG WAN CIVIC CENTRE', bg: '#264f5a', c: '#f5f2e6' },
  { zh: '文武廟', en: 'MAN MO TEMPLE', bg: '#5a1d17', c: '#ffd464' },
  { zh: '善德宮', en: 'LIT SHING KUNG', bg: '#5a1d17', c: '#ffd464' },
  { zh: '佐治五世紀念公園', en: 'KING GEORGE V MEMORIAL PARK', bg: '#18543d', c: '#f7f3df' },
  { zh: '荷李活道公園', en: 'HOLLYWOOD ROAD PARK', bg: '#18543d', c: '#f7f3df' },
  { zh: '皇后街休憩花園', en: 'QUEEN STREET REST GARDEN', bg: '#18543d', c: '#f7f3df' },
  { zh: '惠康 普頓臺', en: 'WELLCOME', bg: '#c8102e', c: '#ffffff', accent: '#f5cc2c' },
  { zh: '7-Eleven 皇后街', en: '7-ELEVEN', bg: '#f6f6f2', c: '#0d7042', accent: '#e85222' },
  { zh: '平記餐廳', en: 'PING KEE RESTAURANT', bg: '#f4ead2', c: '#a8221e', accent: '#23684a' },
  { zh: '林奇苑茶行', en: 'LAM KIE YUEN TEA CO.', bg: '#1d4c3b', c: '#f9de8e', accent: '#c9973b' },
  { zh: '裕生海味', en: 'YUE SANG DRIED SEAFOOD', bg: '#9b221d', c: '#ffe38f', accent: '#e2a93b' },
  { zh: '上海商業銀行 上環', en: 'SHANGHAI COMMERCIAL BANK', bg: '#164b7d', c: '#ffffff', accent: '#d6a43c' },
  { zh: '中國銀行(香港) 皇后大道西', en: 'BANK OF CHINA (HONG KONG)', bg: '#9e1b28', c: '#ffffff', accent: '#d6a444' },
  { zh: '恒生銀行 上環', en: 'HANG SENG BANK', bg: '#0c6b4d', c: '#ffffff', accent: '#89c4a8' },
  { zh: '滙豐銀行 上環', en: 'HSBC', bg: '#f5f4f0', c: '#b81d24', accent: '#d42029' },
  { zh: '海味街參茸行', en: 'DRIED SEAFOOD & GINSENG', bg: '#7f241c', c: '#ffdf8c', accent: '#d69d3a' },
  { zh: '南貨雜貨號', en: 'NAM PAK HONG PROVISIONS', bg: '#28453d', c: '#f7e5b4', accent: '#b8883e' },
  { zh: '文華藥行', en: 'MAN WAH DISPENSARY', bg: '#f2ece0', c: '#9f2321', accent: '#1e694d' },
  // Waterfront, PCWA, Western Harbour Crossing & Sai Ying Pun landmarks.
  { zh: '西區公眾貨物裝卸區', en: 'WESTERN DISTRICT PUBLIC CARGO WORKING AREA', bg: '#164672', c: '#ffffff' },
  { zh: '水務署西營盤淡水抽水站', en: 'WSD SAI YING PUN FRESH WATER PUMPING STATION', bg: '#1c5368', c: '#f4f7f8' },
  { zh: '西區海底隧道', en: 'WESTERN HARBOUR CROSSING', bg: '#125c3e', c: '#ffffff', accent: '#f0f4f0' },
  { zh: '西區海底隧道 九龍', en: 'WESTERN HARBOUR CROSSING • KOWLOON', bg: '#125c3e', c: '#ffffff', accent: '#e7f0ea' },
  { zh: '西隧西營盤通風大樓', en: 'WHC SAI YING PUN VENTILATION BUILDING', bg: '#3e474b', c: '#f0efe9' },
  { zh: '中聯辦', en: 'LIAISON OFFICE OF THE CPG', bg: '#263a4c', c: '#f6e7bd' },
  { zh: '香港萬怡酒店', en: 'COURTYARD BY MARRIOTT HONG KONG', bg: '#3a322d', c: '#f7ead2' },
  { zh: '干諾豪庭', en: 'CONNAUGHT GARDEN', bg: '#5a4337', c: '#f8edd8' },
  { zh: '港島太平洋酒店', en: 'ISLAND PACIFIC HOTEL', bg: '#1c4c5c', c: '#f7ebd2' },
  { zh: '星光商業中心', en: 'SINGGA COMMERCIAL CENTRE', bg: '#253948', c: '#f2f5f7' },
  { zh: '保柏中心', en: 'BUPA CENTRE', bg: '#124a78', c: '#ffffff' },
  { zh: 'THE CONNAUGHT', en: '138 CONNAUGHT ROAD WEST', bg: '#2d2825', c: '#e8d4ad' },
  { zh: '香港華大盛品酒店', en: 'BEST WESTERN PLUS HOTEL HONG KONG', bg: '#1f4168', c: '#f6e8c8' },
  { zh: '臻蓺', en: 'BOHEMIAN HOUSE', bg: '#362e29', c: '#ebd6b0' },
  { zh: '藝里坊‧1號', en: 'ONE ARTLANE', bg: '#2c3d46', c: '#ffd98a', accent: '#d9613c' },
  { zh: '藝里坊‧2號', en: 'TWO ARTLANE', bg: '#2c3d46', c: '#ffd98a', accent: '#4ea88f' },
  { zh: '瑧蓺', en: 'ARTISAN HOUSE', bg: '#3e332c', c: '#f4e3c1' },
  { zh: '華美達海景酒店', en: 'RAMADA HARBOUR VIEW', bg: '#7d2224', c: '#fff3dc' },
  // Hill Road / Queen's Road West / Third Street / Water Street landmarks.
  { zh: '香港JEN酒店', en: 'HOTEL JEN HONG KONG', bg: '#263c48', c: '#f7ecd4' },
  { zh: '香港大學站 B1', en: 'HKU Station • Whitty Street', bg: '#141c26', c: '#ffffff', accent: '#75a644' },
  { zh: '香港大學站 B2', en: 'HKU Station • Hill Road', bg: '#141c26', c: '#ffffff', accent: '#75a644' },
  { zh: '廣豐臺', en: 'KWONG FUNG TERRACE', bg: '#4e4238', c: '#f6ecd7' },
  { zh: '學林雅軒', en: 'GRAND SCHOLAR', bg: '#374852', c: '#f6eedc' },
  { zh: '怡景花園', en: 'ELEGANT GARDEN', bg: '#4d5c4e', c: '#f6efe0' },
  { zh: '聖類斯中學', en: 'ST. LOUIS SCHOOL', bg: '#1e3554', c: '#f4e9cf' },
  { zh: '聖士提反堂', en: "ST. STEPHEN'S CHURCH", bg: '#5a382c', c: '#f7ecd4' },
  { zh: '尚瓏', en: 'THE BONHAM', bg: '#2a3338', c: '#ebd6b0' },
  { zh: '中山紀念公園', en: 'SUN YAT SEN MEMORIAL PARK', bg: '#1f4f3c', c: '#f2d675' },
  { zh: '天下為公', en: 'THE WORLD IS FOR ALL', bg: '#4a4b49', c: '#f0cc66' },
  { zh: '中山紀念公園游泳池', en: 'SUN YAT SEN MEMORIAL PARK SWIMMING POOL', bg: '#2c3236', c: '#f2f2ee' },
  { zh: '中山紀念公園體育館', en: 'SUN YAT SEN MEMORIAL PARK SPORTS CENTRE', bg: '#eeece6', c: '#b8322a' },
  { zh: '香港電車有限公司', en: 'HONGKONG TRAMWAYS LIMITED', bg: '#f0efe9', c: '#1a523c' },
  { zh: '聖巴拿巴之家', en: "ST. BARNABAS' SOCIETY AND HOME", bg: '#f2f0e8', c: '#1e4268' },
  { zh: '中區 [4] 九龍(西) [3]', en: 'CENTRAL [4]  KOWLOON (W) [3]', bg: '#0b589c', c: '#ffffff' },
  { zh: '上環消防局', en: 'SHEUNG WAN FIRE STATION', bg: '#a82420', c: '#ffffff' },
  { zh: '中區警區總部', en: 'CENTRAL POLICE DISTRICT HQ', bg: '#18345e', c: '#ffffff' },
  { zh: '一田超市', en: 'YATA', bg: '#f5f4f0', c: '#c9242b' },
  { zh: '豐物道休憩處', en: 'FUNG MAT ROAD SITTING-OUT AREA', bg: '#1f533c', c: '#f4f0e0' },
  { zh: 'NOC COFFEE', en: '321 DES VOEUX ROAD WEST', bg: '#f2f1ed', c: '#222426' },
  // East of Eastern Street: Shun Tak Centre, Rumsey St Flyover, bespoke landmarks & verified Sheung Wan shops.
  { zh: '信德中心', en: 'SHUN TAK CENTRE', bg: '#8c2426', c: '#fff3dc', accent: '#d8b468' },
  { zh: '港澳客輪碼頭', en: 'HONG KONG - MACAU FERRY TERMINAL', bg: '#16476a', c: '#ffffff', accent: '#e3b84c' },
  { zh: '招商局大廈', en: 'CHINA MERCHANTS TOWER', bg: '#22364c', c: '#f5e8cc', accent: '#c9a452' },
  { zh: '無限極廣場', en: 'INFINITUS PLAZA', bg: '#243949', c: '#f2e5c6', accent: '#9bc2d4' },
  { zh: '上環站', en: 'Sheung Wan Station', bg: '#141c26', c: '#ffffff', accent: '#1c69a8' },
  { zh: '宜必思香港中上環酒店', en: 'IBIS HONG KONG CENTRAL & SHEUNG WAN', bg: '#c81e24', c: '#ffffff' },
  {
    zh: '香港蘇豪希爾頓摩庭酒店',
    en: 'MOTTO BY HILTON HONG KONG SOHO',
    bg: '#322c2b',
    c: '#f2d9b8',
    accent: '#b99479',
  },
  { zh: '中源廣場', en: 'MIDLAND PLAZA', bg: '#2f4052', c: '#f7e6c4', accent: '#5ba4a8' },
  { zh: '匯倫工商業大廈', en: 'WAYLAND C&I BUILDING', bg: '#4c3f34', c: '#f6ebd5' },
  { zh: '會達中心', en: 'WUI TAT CENTRE', bg: '#1d4b5a', c: '#f5f2e8', accent: '#78b0bf' },
  { zh: '摩羅上街', en: 'UPPER LASCAR ROW • CAT STREET', bg: '#5a231c', c: '#f6d884', accent: '#235e46' },
  { zh: '林士街天橋 [4] 中區', en: 'RUMSEY ST FLYOVER [4] CENTRAL', bg: '#0b589c', c: '#ffffff' },
  { zh: '同興泰記海味', en: 'TUNG HING TAI KEE DRIED SEAFOOD', bg: '#91201d', c: '#ffe494', accent: '#d89b38' },
  { zh: '友棧海味', en: 'YAU CHAN SEAFOOD', bg: '#1a4b3c', c: '#fae096', accent: '#c9933c' },
  { zh: '海昌號', en: 'HOI CHEONG HO', bg: '#87241e', c: '#fff0c4', accent: '#dfb04f' },
  { zh: '華興海味', en: 'WAH HING DRIED SEAFOOD', bg: '#a32b22', c: '#ffe699', accent: '#e0a93e' },
  { zh: '同德海味', en: 'TUNG TAK SEAFOOD', bg: '#244c44', c: '#f8e5b3', accent: '#c5913c' },
  { zh: '恒昌海味', en: 'HANG CHEONG DRIED SEAFOOD', bg: '#9e2420', c: '#ffe18a', accent: '#d89f3a' },
  { zh: '元成行', en: 'YUEN SHING HONG', bg: '#6f2c1f', c: '#ffdf8c', accent: '#d49d46' },
  { zh: '均成辦館', en: 'KWAN SHING STORE', bg: '#1c4a6b', c: '#fff4d6', accent: '#e5b94c' },
  { zh: '裕和臘味', en: 'YUE WO PRESERVED MEATS', bg: '#8c1e1b', c: '#ffe291', accent: '#d8a23f' },
  { zh: '星巴克咖啡', en: 'STARBUCKS COFFEE', bg: '#006241', c: '#ffffff' },
  { zh: '永利威', en: 'WING LEE WAI', bg: '#6e1e1c', c: '#f7d87c', accent: '#c9963a' },
  { zh: '恆昌隆參茸行', en: 'HANG CHEONG LUNG GINSENG', bg: '#234739', c: '#ffe08a', accent: '#cb993e' },
  { zh: '高陞藥材行', en: 'KO SHING HERBAL MEDICINE', bg: '#f3ead6', c: '#9c1f1c', accent: '#1d6146' },
  { zh: '源吉林甘和茶', en: 'YUEN KUT LAM KAM WO TEA', bg: '#1d4b37', c: '#f7dd8d', accent: '#b98d3c' },
  { zh: '余仁生 上環', en: 'EU YAN SANG', bg: '#8f201d', c: '#f8df94', accent: '#d8a244' },
  { zh: '位元堂 上環', en: 'WAI YUEN TONG', bg: '#7b1c1a', c: '#fae18e', accent: '#cfa042' },
  { zh: '生記粥品專家', en: 'SANG KEE CONGEE SHOP', bg: '#f4ebd4', c: '#a6201c', accent: '#275f44' },
  { zh: '蓮香居', en: 'LIN HEUNG KUI', bg: '#7a221c', c: '#ffdf8e', accent: '#d9a444' },
  { zh: '瑞記咖啡', en: 'SHUI KEE COFFEE', bg: '#1e523f', c: '#fff1cc', accent: '#d4a342' },
  { zh: '海安咖啡室', en: 'HOI ON CAFE', bg: '#1b473a', c: '#ffe49c', accent: '#bf3426' },
  { zh: '永合成茶餐廳', en: 'WING HOP SING CAFE', bg: '#f5ecda', c: '#b02420', accent: '#246648' },
  { zh: '摩羅街古玩行', en: 'CAT STREET ANTIQUES', bg: '#3c2b22', c: '#f4d582', accent: '#8e5a32' },
  { zh: '荷李活古董坊', en: 'HOLLYWOOD RD ANTIQUES', bg: '#2c3734', c: '#f2d896', accent: '#a86b3a' },
  // Keep the longest landmark names and branded shopfronts in the larger cells.
  { zh: 'IMPERIAL KENNEDY', bg: '#382c26', c: '#fff2cd' },
  branch('OK便利店', 'Circle K'),
  branch('中國銀行(香港)', 'Bank of China (Hong Kong)'),
  { zh: '高先電影院', en: 'GOLDEN SCENE CINEMA', bg: '#211f24', c: '#ffe6a0' },
  branch('恒生銀行', 'Hang Seng Bank'),
  { zh: '堅尼地城消防局', en: 'KENNEDY TOWN FIRE STATION', bg: '#f8f1da', c: '#b41b26' },
  { zh: '旺旺至尊燒鵝冰室', en: 'ONE ONE ROAST GOOSE', bg: '#a8211b', c: '#ffeb9a' },
  { zh: '堅尼地城社區綜合大樓', en: 'KENNEDY TOWN COMMUNITY COMPLEX', bg: '#a78a75', c: '#fff5e8' },
  { zh: '堅尼地城郵政局', en: 'KENNEDY TOWN POST OFFICE', bg: '#167669', c: '#ffffff' },
  { zh: '士美非路市政大廈', en: 'SMITHFIELD MUNICIPAL SERVICES BUILDING', bg: '#c78b72', c: '#fff8e9' },
  { zh: '士美非路街市', en: 'SMITHFIELD MARKET', bg: '#b2382b', c: '#fff6cd' },
  { zh: '士美非路公共圖書館', en: 'SMITHFIELD PUBLIC LIBRARY', bg: '#166580', c: '#ffffff' },
  { zh: '科士街臨時遊樂場', en: 'FORBES STREET TEMPORARY PLAYGROUND', bg: '#256659', c: '#ffffff' },
  { zh: '堅尼地城站 A', en: 'Kennedy Town • Smithfield', bg: '#192331', c: '#ffffff' },
  { zh: '堅尼地城站 B', en: 'Kennedy Town • Rock Hill Street', bg: '#192331', c: '#ffffff' },
  { zh: '堅尼地城站 C', en: 'Kennedy Town • Forbes Street', bg: '#192331', c: '#ffffff' },
  branch('STARBUCKS', 'Starbucks'),
  branch("McDonald's", "McDonald's"),
  branch('Mannings', 'Mannings'),
  { zh: '嘉輝花園', en: 'SMITHFIELD TERRACE   71-77 SMITHFIELD', bg: '#d9c8ae', c: '#2a2723' },
  { zh: '南洋商業銀行 南生大廈', en: 'NANYANG COMMERCIAL BANK', bg: '#155d86', c: '#ffffff' },
];
const HAN = /[\u3400-\u9fff]/u;
/** A name that reads well from top to bottom: Chinese throughout, and neither one character nor a whole sentence. */
const SHORT_HAN = /^[\u3400-\u9fff]{2,7}$/u;
/** Which shops also have a sign over the pavement, by their place in `HORIZONTAL`. */
const HANGING = [
  CAFE_SIGN,
  COPY_SHOP_SIGN,
  ...TENANTS.filter((s) => SHORT_HAN.test(s.zh) || HORIZONTAL[s.id].mark !== undefined).map((s) => s.id),
];
const NIGHT = ['#112829', '#26141d', '#20152a'];
const NEON = ['#ff6555', '#ffca64', '#5fead6', '#ff8ccd'];
/** Every third one is a lit box in the colours of the shop, and the others are neon on a dark board. */
export const VERTICAL: SignDef[] = HANGING.map((id, i) => {
  const sign = HORIZONTAL[id];
  if (sign.mark !== undefined || i % 3 === 1) return { ...sign, style: 'box' };
  return { ...sign, bg: NIGHT[i % NIGHT.length], c: NEON[i % NEON.length] };
});
/** The place of a shop in `VERTICAL`, or -1 if it only has a fascia. */
export function verticalIndex(id: number) {
  const index = HANGING.indexOf(id);
  const mark = HORIZONTAL[id].mark;
  // A fixed branch shares its square lightbox with the same chain elsewhere.
  return index < 0 && mark !== undefined ? VERTICAL.findIndex((s) => s.mark === mark) : index;
}
/** Cells kept for each kind of sign. */
// Eight landmarks have their own larger boards. Their original cells are free for local shop signs.
// Ten columns of 200×50 cells fill the right half of the atlas. Some phones take no texture larger than 4096×4096.
const SMALL_COLS = 10;
const FASCIAS = 128 + SMALL_COLS * 80;
const LANDMARKS = 8;
const STRIP = 8;
// Local fascias, eight to a row, where the small boards used to be.
const LOCAL_COLS = 8;
const LOCAL_ROWS = 8;
const LOCAL = LOCAL_COLS * LOCAL_ROWS;
const ROOM = { fascias: FASCIAS + LANDMARKS + STRIP + LOCAL, hanging: 144 - 16 };
if (HORIZONTAL.length > ROOM.fascias || VERTICAL.length > ROOM.hanging) throw new Error('Sign atlas full');

export const PRICES = ['魷魚 $180', '瑤柱 $220', '杞子 $60', '花旗參 $280'];

export const PLATES: SignDef[] = [
  { zh: '香港大學站', en: 'HKU Station', c: '#ffffff', bg: '#141c26' },
  { zh: '本部大樓', en: 'Main Building', c: '#f4ecd8', bg: '#3b1f18' },
  { zh: '陸佑堂', en: 'Loke Yew Hall', c: '#f4ecd8', bg: '#3b1f18' },
  { zh: '前面封路', en: 'ROAD CLOSED AHEAD', c: '#111', bg: '#ffb400' },
  { zh: '山道', en: 'Hill Road', c: '#111', bg: '#f3f3ee' },
  { zh: '克頓道', en: 'Hatton Road', c: '#111', bg: '#f3f3ee' },
  { zh: '松林炮台', en: 'Pinewood Battery', c: '#f7edd2', bg: '#4a3a24' },
  { zh: '大學美術博物館', en: 'University Museum and Art Gallery', c: '#f4ecd8', bg: '#3b1f18' },
  { zh: '西營盤站', en: 'Sai Ying Pun Station', c: '#ffffff', bg: '#141c26' },
  { zh: '西環海旁', en: 'Harbourfront', c: '#ffffff', bg: '#25637e' },
  { zh: '圖書館', en: 'MAIN LIBRARY', c: '#242626', bg: '#f5f1eb' },
  { zh: 'THINK TANK', c: '#172437', bg: '#fcfaf4' },
  { zh: '屈地街', en: 'Whitty Street', c: '#111', bg: '#f3f3ee' },
  { zh: '歌連臣街', en: 'Collinson Street', c: '#111', bg: '#f3f3ee' },
  { zh: '荷蘭街', en: 'Holland Street', c: '#111', bg: '#f3f3ee' },
  { zh: '西邊街', en: 'Western Street', c: '#111', bg: '#f3f3ee' },
];
const WIDTH = 4096;
const HEIGHT = 4096;
/**
 * The part of the atlas a sign is painted on, as a UV rectangle. On the left, from the top: 128 fascias, plates and road
 * legends, clock and 48 blades, then local fascias, the remaining blades and a poster. On the right the small fascias.
 */
export function signUV(
  kind: 'v' | 'h' | 'p' | 'look' | 'clock' | 'slow' | 'poster' | 'price',
  i = 0,
): [number, number, number, number] {
  let x = 0,
    y = 0,
    w = 0,
    h = 0;
  // Eight larger boards fit beside the poster below the price cards. The
  // Westwood's two scripts share one board almost eight metres across.
  const landmark = i - (2 + TENANTS.length + NEIGHBOURS.length);
  if (kind === 'h' && landmark >= 0 && landmark < LANDMARKS) {
    w = 384;
    h = 96;
    x = 384 + (landmark % 4) * w;
    y = 3904 + Math.floor(landmark / 4) * h;
  } else if (kind === 'h' && i >= HORIZONTAL.length - LOCAL) {
    const j = i - HORIZONTAL.length + LOCAL;
    w = 256;
    h = 64;
    x = (j % LOCAL_COLS) * w;
    y = 2048 + Math.floor(j / LOCAL_COLS) * h;
  } else if (kind === 'h' && i >= FASCIAS + LANDMARKS) {
    // A row of their own below the local ones.
    w = 256;
    h = 64;
    x = (i - FASCIAS - LANDMARKS) * w;
    y = 2048 + LOCAL_ROWS * h;
  } else if (kind === 'h') {
    if (i >= FASCIAS) i = 2 + TENANTS.length + NEIGHBOURS.length + (i - FASCIAS);
    w = i < 128 ? 256 : 200;
    h = w / 4;
    x = i < 128 ? (i % 8) * w : 2048 + ((i - 128) % SMALL_COLS) * w;
    y = i < 128 ? Math.floor(i / 8) * h : Math.floor((i - 128) / SMALL_COLS) * h;
  }
  if (kind === 'v') {
    w = 64;
    h = 256;
    x = i < 48 ? 512 + (i % 24) * w : ((i - 48) % 32) * w;
    y = i < 48 ? 1536 + Math.floor(i / 24) * h : 3072 + Math.floor((i - 48) / 32) * h;
  }
  if (kind === 'p' && i >= 12) {
    // Short street names fit beside the four price cards without enlarging the atlas.
    w = 192;
    h = 64;
    x = 1152 + (i - 12) * w;
    y = 3840;
  } else if (kind === 'p') {
    w = 512;
    h = 128;
    // The two free cells between LOOK RIGHT and SLOW hold the library plates.
    x = i < 8 ? (i % 4) * 512 : i < 10 ? 1536 : 512;
    y = i < 8 ? 1024 + Math.floor(i / 4) * 128 : 1280 + (i % 2) * 128;
  }
  if (kind === 'look') {
    w = 512;
    h = 256;
    y = 1280;
  }
  if (kind === 'slow') {
    w = 512;
    h = 256;
    x = 1024;
    y = 1280;
  }
  if (kind === 'price') {
    w = 192;
    h = 64;
    x = 384 + i * w;
    y = 3840;
  }
  if (kind === 'poster') {
    w = 384;
    h = 256;
    y = 3840;
  }
  if (kind === 'clock') {
    w = 512;
    h = 512;
    x = 0;
    y = 1536;
  }
  const p = 1.5;
  return [(x + p) / WIDTH, (y + h - p) / HEIGHT, (x + w - p) / WIDTH, (y + p) / HEIGHT];
}
const rect = (uv: number[]) => [uv[0] * WIDTH, uv[3] * HEIGHT, (uv[2] - uv[0]) * WIDTH, (uv[1] - uv[3]) * HEIGHT];
export async function signAtlas() {
  const sheet = await createImageBitmap(await attachment('shops/marks.webp'));
  const poster = await createImageBitmap(await attachment('shops/poster.webp'));
  const atlas = canvas(WIDTH, HEIGHT, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const glow = (t: string, x: number, y: number, c: string, px: number) => {
      g.lineWidth = px * 0.1;
      g.strokeStyle = c;
      g.shadowColor = c;
      g.shadowBlur = px * 0.34;
      g.strokeText(t, x, y);
      g.strokeText(t, x, y);
      g.shadowBlur = 0;
      g.lineWidth = px * 0.035;
      g.strokeStyle = '#fffdf5';
      g.strokeText(t, x, y);
    };
    g.drawImage(poster, 0, 3840);
    VERTICAL.forEach((s, i) => {
      const [x, y, w, h] = rect(signUV('v', i));
      g.fillStyle = s.bg;
      g.fillRect(x, y, w, h);
      if (s.mark !== undefined) {
        g.drawImage(sheet, 384, s.mark * 80, 80, 80, x, y, w, h);
        return;
      }
      const n = Array.from(s.zh),
        step = (h - 44) / n.length,
        px = Math.min(w - 16, step * 0.9);
      g.font = `900 ${px}px "Chiron Hei HK", sans-serif`;
      if (s.style === 'box') {
        g.strokeStyle = s.c;
        g.lineWidth = 2;
        g.strokeRect(x + 7, y + 7, w - 14, h - 14);
        g.fillStyle = s.c;
        n.forEach((ch, k) => g.fillText(ch, x + w / 2, y + 26 + step * (k + 0.5)));
      } else {
        g.strokeStyle = s.c;
        g.shadowColor = s.c;
        g.shadowBlur = 6;
        g.lineWidth = 2;
        g.strokeRect(x + 9, y + 9, w - 18, h - 18);
        g.shadowBlur = 0;
        n.forEach((ch, k) => glow(ch, x + w / 2, y + 26 + step * (k + 0.5), s.c, px));
      }
    });
    const board = (s: SignDef, r: number[], serif = false, variant = 0) => {
      const [x, y, w, h] = r;
      g.fillStyle = s.bg;
      g.fillRect(x, y, w, h);
      if (s.mark !== undefined) {
        g.drawImage(sheet, 0, s.mark * 80, 384, 80, x, y, w, h);
        return;
      }
      if (s.zh === '西寶城') {
        g.fillStyle = '#643d2c';
        for (let i = 0; i < w; i += w / 35) g.fillRect(x + i, y, w / 110, h);
        g.fillStyle = s.c;
        g.font = `600 ${h * 0.46}px Georgia, serif`;
        g.fillText(s.en ?? '', x + w / 2, y + h * 0.27, w * 0.96);
        g.font = `700 ${h * 0.44}px "Chiron Hei HK", sans-serif`;
        g.fillText('西　寶　城', x + w / 2, y + h * 0.74, w * 0.88);
        return;
      }
      if (s.accent && variant === 1) {
        g.strokeStyle = s.accent;
        g.lineWidth = 1.4;
        g.strokeRect(x + 3, y + 3, w - 6, h - 6);
      } else if (s.accent) {
        g.fillStyle = s.accent;
        // thinner on the small boards, where it would run through the second line
        const edge = Math.min(3, h * 0.047);
        g.fillRect(x, y, w, edge);
        g.fillRect(x, y + h - edge, w, edge);
      }
      g.fillStyle = s.c;
      const face =
        variant === 2
          ? 'KaiTi, "Chiron Hei HK", serif'
          : HAN.test(s.zh)
            ? '"Chiron Hei HK"'
            : '"Barlow Semi Condensed"';
      g.font = `${variant === 3 ? 600 : 900} ${h * (s.en ? 0.56 : 0.67)}px ${face}, sans-serif`;
      const room = w * 0.92;
      g.fillText(s.zh, x + w / 2, y + h * (s.en ? 0.39 : 0.5), room);
      if (s.en) {
        g.font = `${serif ? 600 : 700} ${h * 0.24}px "Barlow Semi Condensed", sans-serif`;
        g.fillText(s.en, x + w / 2, y + h * 0.83, room);
      }
    };
    PRICES.forEach((zh, i) => board({ zh, c: '#8b1d18', bg: '#ffd269' }, rect(signUV('price', i))));
    HORIZONTAL.forEach((s, i) => board(s, rect(signUV('h', i)), false, i % 4));
    PLATES.forEach((s, i) => {
      const r = rect(signUV('p', i));
      board(s, r, true);
      if (s.bg === '#f3f3ee') {
        g.strokeStyle = '#111';
        const edge = r[2] / 100;
        g.lineWidth = edge;
        g.strokeRect(r[0] + edge, r[1] + edge, r[2] - edge * 2, r[3] - edge * 2);
      }
    });
    // road legends — the pavement still tells you which way to look
    {
      const [x, y, w, h] = rect(signUV('look'));
      g.clearRect(x, y, w, h);
      g.fillStyle = '#e9e7dd';
      g.font = `900 120px "Chiron Hei HK", sans-serif`;
      g.fillText('望右', x + w / 2, y + 74);
      g.font = `700 62px "Barlow Semi Condensed", sans-serif`;
      g.fillText('LOOK RIGHT', x + w / 2, y + 166);
      g.save();
      g.translate(x + w / 2, y + 222);
      g.fillRect(-150, -8, 260, 16);
      g.beginPath();
      g.moveTo(150, 0);
      g.lineTo(100, -26);
      g.lineTo(100, 26);
      g.fill();
      g.restore();
    }
    {
      const [x, y, w, h] = rect(signUV('slow'));
      g.clearRect(x, y, w, h);
      g.fillStyle = '#e9e7dd';
      g.font = `900 130px "Chiron Hei HK", sans-serif`;
      g.fillText('慢駛', x + w / 2, y + 80);
      g.font = `700 100px "Barlow Semi Condensed", sans-serif`;
      g.fillText('SLOW', x + w / 2, y + 196);
    }
    {
      // clock dial
      const [x, y, w] = rect(signUV('clock')),
        c = w / 2;
      g.save();
      g.translate(x + c, y + c);
      g.fillStyle = '#20140f';
      g.fillRect(-c, -c, w, w);
      g.fillStyle = '#fff6dc';
      g.beginPath();
      g.arc(0, 0, c * 0.94, 0, 7);
      g.fill();
      g.strokeStyle = '#1b130e';
      g.lineWidth = 12;
      g.beginPath();
      g.arc(0, 0, c * 0.86, 0, 7);
      g.stroke();
      g.fillStyle = '#1b130e';
      g.font = `700 58px "Barlow Semi Condensed", serif`;
      ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
        g.save();
        g.rotate((i * Math.PI) / 6);
        g.fillText(n, 0, -c * 0.68);
        g.restore();
      });
      g.restore();
    }
  });
  sheet.close();
  poster.close();
  return atlas;
}
