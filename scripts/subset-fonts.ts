/** Downloads open fonts from google/fonts and subsets them to the glyphs the game actually prints. */
import { mkdir } from 'node:fs/promises';

import { Glob } from 'bun';
import subsetFont from 'subset-font';

const BASE = 'https://raw.githubusercontent.com/google/fonts/main/ofl';
const CACHE = 'node_modules/.cache/fonts';
await mkdir(CACHE, { recursive: true });
await mkdir('src/assets/fonts', { recursive: true });

async function download(path: string) {
  const file = Bun.file(`${CACHE}/${path.replaceAll(/[^\w.]+/g, '-')}`);
  if (await file.exists()) return Buffer.from(await file.arrayBuffer());
  const reply = await fetch(`${BASE}/${path}`);
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  const font = Buffer.from(await reply.arrayBuffer());
  await Bun.write(file, font);
  return font;
}
/** Some jobs share a file, and none of them may read it while another is still writing it. */
const sources = new Map<string, Promise<Buffer>>();
function source(path: string) {
  const known = sources.get(path) ?? download(path);
  sources.set(path, known);
  return known;
}
const globs = ['src/**/*.{ts,tsx,css}', 'messages/*.json', 'src/assets/shops.json'].map((g) => new Glob(g).scan('.'));
const files = (await Promise.all(globs.map((g) => Array.fromAsync(g)))).flat().filter((f) => !f.includes('paraglide'));
const text = (await Promise.all(files.map((f) => Bun.file(f).text()))).join('');
const han = [...new Set(text.match(/[\u25A0-\u25FF\u2E80-\u9FFF\uFF00-\uFFEF\u{20000}-\u{2FFFF}]/gu))].join('');
if (!han.includes('嘅')) throw new Error('No Cantonese found in messages/. Refusing to ship empty fonts.');
const latin = Array.from({ length: 95 }, (_, i) => String.fromCodePoint(32 + i)).join('') + '“”‘’–—…·×→←↑↓°$éÉí©•✓';

const jobs: { out: string; path: string; text: string; weight?: number }[] = [
  { out: 'hei-black', path: 'chironheihk/ChironHeiHK%5Bwght%5D.ttf', text: han, weight: 900 },
  { out: 'hei-medium', path: 'chironheihk/ChironHeiHK%5Bwght%5D.ttf', text: han, weight: 600 },
  { out: 'dela', path: 'delagothicone/DelaGothicOne-Regular.ttf', text: latin },
  { out: 'dela-title', path: 'delagothicone/DelaGothicOne-Regular.ttf', text: '龍虎山' },
  { out: 'barlow-500', path: 'barlowsemicondensed/BarlowSemiCondensed-Medium.ttf', text: latin },
  { out: 'barlow-600', path: 'barlowsemicondensed/BarlowSemiCondensed-SemiBold.ttf', text: latin },
  { out: 'barlow-700', path: 'barlowsemicondensed/BarlowSemiCondensed-Bold.ttf', text: latin },
];
const make = async (j: (typeof jobs)[number]) => {
  const out = await subsetFont(await source(j.path), j.text, {
    targetFormat: 'woff2',
    ...(j.weight ? { variationAxes: { wght: j.weight } } : {}),
  });
  return { file: `${j.out}.woff2`, out };
};
// nothing is replaced unless every font worked
const fonts = await Promise.all(jobs.map(make));
await Promise.all(fonts.map(({ file, out }) => Bun.write(`src/assets/fonts/${file}`, out)));
for (const { file, out } of fonts) process.stdout.write(`${file} ${(out.length / 1024).toFixed(1)} KB\n`);
