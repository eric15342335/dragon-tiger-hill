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
  { zh: '英皇書院', c: '#d8ceb6', bg: '#612720' },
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
export const verticalIndex = (id: number) => HANGING.indexOf(id);
/** Cells kept for each kind of sign. */
const ROOM = { fascias: 640, hanging: 144 };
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
  { zh: '西邊街', en: 'Western Street', c: '#111', bg: '#f3f3ee' },
];
const WIDTH = 2048;
const HEIGHT = 4096;
/**
 * The part of the atlas a sign is painted on, as a UV rectangle. From the top: 128 fascias, plates and road legends,
 * clock and 48 blades, then smaller fascias, the remaining blades and a poster.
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
  if (kind === 'h' && landmark >= 0 && landmark < 8) {
    w = 384;
    h = 96;
    x = 384 + (landmark % 4) * w;
    y = 3904 + Math.floor(landmark / 4) * h;
  } else if (kind === 'h') {
    w = i < 128 ? 256 : 128;
    h = w / 4;
    x = i < 128 ? (i % 8) * w : ((i - 128) % 16) * w;
    y = i < 128 ? Math.floor(i / 8) * h : 2048 + Math.floor((i - 128) / 16) * h;
  }
  if (kind === 'v') {
    w = 64;
    h = 256;
    x = i < 48 ? 512 + (i % 24) * w : ((i - 48) % 32) * w;
    y = i < 48 ? 1536 + Math.floor(i / 24) * h : 3072 + Math.floor((i - 48) / 32) * h;
  }
  if (kind === 'p' && i >= 12) {
    // Short street names fit beside the four price cards without enlarging the atlas.
    w = 256;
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
        g.fillRect(x, y, w, 3);
        g.fillRect(x, y + h - 3, w, 3);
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
        g.lineWidth = 8;
        g.strokeRect(r[0] + 6, r[1] + 6, r[2] - 12, r[3] - 12);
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
