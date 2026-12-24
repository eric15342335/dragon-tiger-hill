/** Typeset street signs. OSM names are scenery only. Wing Fat Cafe and the copy shop remain fictional. */
import shopData from '../../assets/shops.json';
import { canvas } from '../../core/rendering/textures';

interface SignDef {
  zh: string;
  en?: string;
  c: string;
  bg: string;
  accent?: string;
  style?: 'box';
}
const chains: Record<string, string[]> = {
  '7-Eleven': ['#f6f4e9', '#006b4a', '#ef6524'],
  'Circle K': ['#c91a2d', '#fff8e7', '#ffa628'],
  Mannings: ['#ee621c', '#ffffec', '#f6e1ae'],
  Wellcome: ['#c0141d', '#fff3dc', '#ffc400'],
  Watsons: ['#007f85', '#ffffff', '#aadb4b'],
  PARKnSHOP: ['#00538b', '#ffffff', '#ffcd29'],
  "McDonald's": ['#193f33', '#ffc849', '#ffc849'],
  'Centaline Property': ['#b91024', '#ffeccd', '#ebcb8a'],
  'Midland Realty': ['#103d81', '#ffd239', '#ffd239'],
  Fairwood: ['#ed5915', '#fff8ed', '#fdd025'],
  Starbucks: ['#174733', '#fff6e0', '#ecdfbb'],
};
const colours = [
  ['#f0e9d8', '#211e1c', '#c03824'],
  ['#122e28', '#ffdc91', '#e9ab4a'],
  ['#ebeee9', '#145465', '#188c9c'],
  ['#962021', '#ffdf9f', '#e5bc52'],
  ['#2a282a', '#f9f4e4', '#b7894d'],
  ['#155d86', '#f6f6f0', '#b7d7e4'],
];
export const TENANTS = shopData.shops.map((s, i) => Object.assign({ id: i + 2 }, s));
export const HORIZONTAL: SignDef[] = [
  { zh: '永發冰室', en: 'WING FAT CAFE', c: '#fff4dc', bg: '#0f5a4c' },
  { zh: '港大影印', en: 'THESIS BINDING', c: '#101010', bg: '#ffd91a' },
  ...TENANTS.map(({ zh, en, id }) => {
    const [bg, c, accent] = chains[en] ?? colours[id % colours.length];
    return { zh: zh || en, en: zh && zh !== en ? en : '', bg, c, accent };
  }),
];
const verticalIds = [0, 1, ...TENANTS.filter((s) => /^[\u3400-\u9fff]{2,7}$/u.test(s.zh)).map((s) => s.id)];
export const VERTICAL: SignDef[] = verticalIds.map((id, i) => {
  const sign = HORIZONTAL[id];
  if (i % 3 === 1) return { ...sign, style: 'box' };
  return {
    ...sign,
    bg: ['#112829', '#26141d', '#20152a'][i % 3],
    c: ['#ff6555', '#ffca64', '#5fead6', '#ff8ccd'][i % 4],
  };
});
export const verticalIndex = (id: number) => verticalIds.indexOf(id);
if (HORIZONTAL.length > 224 || VERTICAL.length > 80) throw new Error('Sign atlas full');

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
const ATLAS = 2048,
  HEIGHT = 3072;
/** 224 fascia cells and 80 vertical ones leave the plates, clock and pavement legends at their existing pixels. */
export function signUV(kind: 'v' | 'h' | 'p' | 'look' | 'clock' | 'slow', i = 0): [number, number, number, number] {
  let x = 0,
    y = 0,
    w = 0,
    h = 0;
  if (kind === 'h') {
    w = 256;
    h = 64;
    x = (i % 8) * w;
    y = Math.floor(i / 8) * h + (i >= 128 ? 1024 : 0);
  }
  if (kind === 'v') {
    w = 64;
    h = 256;
    x = i < 48 ? 512 + (i % 24) * w : (i - 48) * w;
    y = i < 48 ? 1536 + Math.floor(i / 24) * h : 2816;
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
  return [(x + p) / ATLAS, (y + h - p) / HEIGHT, (x + w - p) / ATLAS, (y + p) / HEIGHT];
}
const rect = (uv: number[]) => [uv[0] * ATLAS, uv[3] * HEIGHT, (uv[2] - uv[0]) * ATLAS, (uv[1] - uv[3]) * HEIGHT];
export function signAtlas() {
  return canvas(ATLAS, HEIGHT, (g) => {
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
    const board = (s: SignDef, r: number[], serif = false) => {
      const [x, y, w, h] = r;
      g.fillStyle = s.bg;
      g.fillRect(x, y, w, h);
      if (s.accent) {
        g.fillStyle = s.accent;
        g.fillRect(x, y, w, 3);
        g.fillRect(x, y + h - 3, w, 3);
      }
      g.fillStyle = s.c;
      const face = /[\u3400-\u9fff]/u.test(s.zh) ? '"Chiron Hei HK"' : '"Barlow Semi Condensed"';
      g.font = `900 ${h * 0.6}px ${face}, sans-serif`;
      const room = w * 0.92;
      g.fillText(s.zh, x + w / 2, y + h * (s.en ? 0.39 : 0.5), room);
      if (s.en) {
        g.font = `${serif ? 600 : 700} ${h * 0.24}px "Barlow Semi Condensed", sans-serif`;
        g.fillText(s.en, x + w / 2, y + h * 0.83, room);
      }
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
