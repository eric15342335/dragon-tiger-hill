/** Audits the built page. Accessibility, best practices and SEO must pass; speed is reported, since CI has no GPU. */
import { mkdir } from 'node:fs/promises';

import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';

import { PROCESSOR, serveBuild } from './lib/site';

const FLOORS: Record<string, number> = { accessibility: 1, 'best-practices': 1, seo: 1 };
const DEBUG_PORT = 9333;

const site = serveBuild();
const browser = await chromium.launch({
  executablePath: process.env['CHROMIUM_PATH'] || undefined,
  args: [`--remote-debugging-port=${DEBUG_PORT}`, ...PROCESSOR],
});
const result = await lighthouse(`${site.url.href}?webgl&e2e`, {
  port: DEBUG_PORT,
  output: 'html',
  formFactor: 'desktop',
  screenEmulation: { mobile: false, width: 1280, height: 720, deviceScaleFactor: 1, disabled: false },
  throttlingMethod: 'provided',
  maxWaitForLoad: 120_000,
  // some audits need five quiet seconds in the recording, which the usual 5.25 can miss on a slow machine
  cpuQuietThresholdMs: 10_000,
});
await browser.close();
await site.stop(true);
if (!result) throw new Error('Lighthouse returned nothing');

await mkdir('reports/lighthouse', { recursive: true });
await Bun.write('reports/lighthouse/result.json', JSON.stringify(result.lhr));
await Bun.write('reports/lighthouse/index.html', [result.report].flat().join(''));
/**
 * Averages the audits that could run. Lighthouse gives a whole category no score when one audit errors, and the character
 * set audit cannot read a page of this size back from Chrome.
 */
const scoreOf = (id: string) => {
  const ran = result.lhr.categories[id].auditRefs
    .map(({ id: audit, weight }) => ({ weight, score: result.lhr.audits[audit].score }))
    .filter((a) => a.weight > 0 && a.score !== null);
  const total = ran.reduce((sum, a) => sum + a.weight, 0);
  return total ? ran.reduce((sum, a) => sum + a.weight * (a.score ?? 0), 0) / total : 0;
};
// any other audit that breaks would drop out of the average unseen
const broken = Object.values(result.lhr.audits).filter((a) => a.scoreDisplayMode === 'error' && a.id !== 'charset');
for (const { id, errorMessage } of broken) process.stdout.write(`${id} did not run: ${errorMessage}\n`);
let failed = broken.length > 0;
for (const [id, { auditRefs }] of Object.entries(result.lhr.categories)) {
  const [score, floor] = [scoreOf(id), FLOORS[id] ?? 0];
  const low = score < floor;
  failed ||= low;
  process.stdout.write(`${id}: ${Math.round(score * 100)}${low ? `, below the floor of ${floor * 100}` : ''}\n`);
  for (const { id: audit, weight } of low ? auditRefs : [])
    if (weight && result.lhr.audits[audit].score === 0) process.stdout.write(`  ${result.lhr.audits[audit].title}\n`);
}
process.exit(failed ? 1 : 0);
