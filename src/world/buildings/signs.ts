/** Every shop sign, street plate and road legend in the game, painted onto one atlas. All businesses are invented. */
import { canvas } from '../../core/rendering/textures';

export interface SignDef {
  zh: string;
  en?: string;
  c: string;
  bg: string;
  v?: boolean;
  style?: 'neon' | 'box' | 'plate';
}
export const VERTICAL: SignDef[] = [
  { zh: '永發冰室', c: '#ff5a4a', bg: '#0d2a26', v: true },
  { zh: '龍記燒臘', c: '#ffb638', bg: '#3a0d0d', v: true },
  { zh: '大押', c: '#4dffb0', bg: '#0b1f1a', v: true },
  { zh: '虎山藥行', c: '#66f0ff', bg: '#101b36', v: true },
  { zh: '海味參茸', c: '#ffd76a', bg: '#5a1010', v: true, style: 'box' },
  { zh: '雀館', c: '#ff4fa3', bg: '#1a0f33', v: true },
  { zh: '書店', c: '#fff3d0', bg: '#17424a', v: true, style: 'box' },
  { zh: '影印釘裝', c: '#1a1a1a', bg: '#ffe14d', v: true, style: 'box' },
  { zh: '補習天地', c: '#ffffff', bg: '#d2341f', v: true, style: 'box' },
  { zh: '眼鏡', c: '#7fd4ff', bg: '#0a1a2c', v: true },
  { zh: '涼茶舖', c: '#8dff7a', bg: '#122a12', v: true },
  { zh: '髮型屋', c: '#ff7ad9', bg: '#210f2c', v: true },
  { zh: '跌打醫館', c: '#c21f1f', bg: '#f4ead6', v: true, style: 'box' },
  { zh: '雲吞麵家', c: '#ff8a3c', bg: '#241207', v: true },
  { zh: '五金電器', c: '#f4f4f4', bg: '#14508c', v: true, style: 'box' },
  { zh: '西環酒樓', c: '#ff3d3d', bg: '#2a0a12', v: true },
];
export const HORIZONTAL: SignDef[] = [
  { zh: '永發冰室', en: 'WING FAT CAFE', c: '#fff4dc', bg: '#0f5a4c' },
  { zh: '山道士多', en: 'HILL ROAD STORE', c: '#ffffff', bg: '#c8321f' },
  { zh: '龍記燒臘飯店', en: 'LUNG KEE ROAST', c: '#ffd35a', bg: '#7a1212' },
  { zh: '海味大王', en: 'DRIED SEAFOOD', c: '#7a1010', bg: '#f0c24a' },
  { zh: '港大影印', en: 'THESIS BINDING', c: '#101010', bg: '#ffd91a' },
  { zh: '麵包西餅', en: 'BAKERY & CAKE SHOP', c: '#6a3410', bg: '#ffe9b8' },
  { zh: '珍珠奶茶', en: 'BUBBLE TEA', c: '#ffffff', bg: '#7a4bd0' },
  { zh: '洗衣', en: 'LAUNDRY', c: '#ffffff', bg: '#1687c9' },
  { zh: '便利店', en: 'CONVENIENCE STORE', c: '#ffffff', bg: '#0b8a4a' },
  { zh: '地產代理', en: 'PROPERTY AGENCY', c: '#ffffff', bg: '#d05512' },
  { zh: '魚蛋粉', en: 'FISHBALL NOODLE', c: '#fff', bg: '#174b8f' },
  { zh: '藥房', en: 'DISPENSARY', c: '#d01f1f', bg: '#ffffff' },
  { zh: '花店', en: 'FLORIST', c: '#ffe4f3', bg: '#a02468' },
  { zh: '車房', en: 'MOTOR REPAIR', c: '#ffe14d', bg: '#23272b' },
  { zh: '茶餐廳', en: 'CAFE & RESTAURANT', c: '#ffefd2', bg: '#b03a14' },
  { zh: '唱片店', en: 'RECORD SHOP', c: '#6cf5e4', bg: '#1c1433' },
];
/** Blue-and-white style plates and one-off boards. */
const PLATES: SignDef[] = [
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
];
const ATLAS = 2048;
/** Atlas cells: 16 vertical (256×768), 16 horizontal (512×128 in two columns), 8 plates, road legends and 2 transport plates. */
export function signUV(kind: 'v' | 'h' | 'p' | 'look' | 'clock' | 'slow', i = 0): [number, number, number, number] {
  let x = 0,
    y = 0,
    w = 0,
    h = 0;
  if (kind === 'v') {
    w = 128;
    h = 512;
    x = (i % 16) * 128;
    y = 0;
  }
  if (kind === 'h') {
    w = 512;
    h = 128;
    x = (i % 4) * 512;
    y = 512 + Math.floor(i / 4) * 128;
  }
  if (kind === 'p') {
    w = 512;
    h = 128;
    // The last column beside LOOK and SLOW fits two more plates.
    x = i < 8 ? (i % 4) * 512 : 1536;
    y = i < 8 ? 1024 + Math.floor(i / 4) * 128 : 1280 + (i - 8) * 128;
  }
  if (kind === 'look') {
    w = 512;
    h = 256;
    x = (i % 2) * 512;
    y = 1280;
  }
  if (kind === 'slow') {
    w = 512;
    h = 256;
    x = 1024;
    y = 1280;
  }
  if (kind === 'clock') {
    w = 512;
    h = 512;
    x = 0;
    y = 1536;
  }
  const p = 1.5;
  return [(x + p) / ATLAS, (y + h - p) / ATLAS, (x + w - p) / ATLAS, (y + p) / ATLAS];
}
const rect = (uv: number[]) => [uv[0] * ATLAS, uv[3] * ATLAS, (uv[2] - uv[0]) * ATLAS, (uv[1] - uv[3]) * ATLAS];
export function signAtlas() {
  return canvas(ATLAS, ATLAS, (g) => {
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
    VERTICAL.forEach((s, i) => {
      const [x, y, w, h] = rect(signUV('v', i));
      g.fillStyle = s.bg;
      g.fillRect(x, y, w, h);
      const n = Array.from(s.zh),
        step = (h - 44) / n.length,
        px = Math.min(96, step * 0.9);
      g.font = `900 ${px}px "Chiron Hei HK", sans-serif`;
      if (s.style === 'box') {
        g.strokeStyle = s.c;
        g.lineWidth = 5;
        g.strokeRect(x + 7, y + 7, w - 14, h - 14);
        g.fillStyle = s.c;
        n.forEach((ch, k) => g.fillText(ch, x + w / 2, y + 26 + step * (k + 0.5)));
      } else {
        g.strokeStyle = s.c;
        g.shadowColor = s.c;
        g.shadowBlur = 14;
        g.lineWidth = 5;
        g.strokeRect(x + 9, y + 9, w - 18, h - 18);
        g.shadowBlur = 0;
        n.forEach((ch, k) => glow(ch, x + w / 2, y + 26 + step * (k + 0.5), s.c, px));
      }
    });
    const board = (s: SignDef, r: number[], serif = false) => {
      const [x, y, w, h] = r;
      g.fillStyle = s.bg;
      g.fillRect(x, y, w, h);
      g.fillStyle = s.c;
      g.font = `900 72px "Chiron Hei HK", sans-serif`;
      const zw = Math.min(w - 40, g.measureText(s.zh).width);
      if (s.en) {
        g.fillText(s.zh, x + w / 2, y + h * 0.4, w - 40);
        g.font = `${serif ? 600 : 700} 30px "Barlow Semi Condensed", sans-serif`;
        g.fillText(s.en, x + w / 2, y + h * 0.84, w - 40);
      } else g.fillText(s.zh, x + w / 2, y + h / 2, zw);
    };
    HORIZONTAL.forEach((s, i) => board(s, rect(signUV('h', i))));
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
    const legends = [
      { zh: '望右', en: 'LOOK RIGHT', dir: 1 },
      { zh: '望左', en: 'LOOK LEFT', dir: -1 },
    ];
    for (const [i, { zh, en, dir }] of legends.entries()) {
      const [x, y, w, h] = rect(signUV('look', i));
      g.clearRect(x, y, w, h);
      g.fillStyle = '#e9e7dd';
      g.font = `900 120px "Chiron Hei HK", sans-serif`;
      g.fillText(zh, x + w / 2, y + 74);
      g.font = `700 62px "Barlow Semi Condensed", sans-serif`;
      g.fillText(en, x + w / 2, y + 166);
      g.save();
      g.translate(x + w / 2, y + 222);
      g.scale(dir, 1);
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
}
