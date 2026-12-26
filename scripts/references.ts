/**
 * Downloads the photos, plans, maps and terrain behind the game's map into references/files/, one folder a place, so that
 * the map can be compared with the real one. The list is references/places.json, and references/README.md explains it.
 *
 *   bun run references                      everything that is not there yet
 *   bun run references --place lily-pond    one place
 *   bun run references --check              only ask whether every page and file still answers
 *   bun run references --shots              also photograph the game at each place, which needs a build
 */
import { mkdir, readdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import manifest from '../references/places.json';
import { ask, upstream } from './lib/fetch';
import { fileName, Manifest, toGame, type Reference } from './lib/references';

const { values } = parseArgs({
  options: {
    place: { type: 'string' },
    check: { type: 'boolean', default: false },
    shots: { type: 'boolean', default: false },
  },
});
const FILES = 'references/files';
const say = (line: string) => process.stdout.write(`${line}\n`);
const { map, places, missing } = Manifest.parse(manifest);
const folders: { id: string; lat?: number; lon?: number; references: Reference[] }[] = [
  { id: 'map', references: map.references },
  ...places,
  ...missing,
];
const chosen = folders.filter((f) => !values.place || f.id === values.place);
if (chosen.length === 0) throw new Error(`No place called ${values.place}. Try ${folders.map((f) => f.id).join(', ')}`);

const failed: string[] = [];
const tally = { new: 0, kept: 0, bytes: 0, answered: 0 };
const attempt = async (what: string, job: () => Promise<unknown>) => {
  try {
    await job();
  } catch (error) {
    failed.push(`${what}: ${error instanceof Error ? error.message : String(error)}`);
  }
};

async function fetchOne(id: string, r: Reference) {
  if (!r.download) return;
  const path = `${FILES}/${id}/${fileName(r)}`;
  if (await Bun.file(path).exists()) {
    tally.kept++;
    return;
  }
  const body = await upstream(r.download);
  // Wikimedia blocks scripts that take many pictures without a break
  await Bun.sleep(2000);
  // some servers answer a missing file with a friendly page
  if (/^\s*<(!doctype )?html/i.test(new TextDecoder().decode(body.slice(0, 100))))
    throw new Error('a web page came back');
  await Bun.write(path, body);
  tally.new++;
  tally.bytes += body.byteLength;
  say(`${path}  ${(body.byteLength / 1e6).toFixed(1)} MB`);
}

const jobs: (() => Promise<void>)[] = values.check
  ? Array.from(
      new Set(chosen.flatMap((f) => f.references.flatMap((r) => (r.download ? [r.page, r.download] : [r.page])))),
      (url) => () =>
        attempt(url, async () => {
          await ask(url, 'HEAD');
          tally.answered++;
        }),
    )
  : chosen.flatMap((f) => f.references.map((r) => () => attempt(`${f.id}: ${r.download}`, () => fetchOne(f.id, r))));
async function work(queue: Iterator<() => Promise<void>>): Promise<void> {
  const next = queue.next();
  if (next.done) return;
  await next.value();
  await work(queue);
}
// three workers take jobs from one queue
const queue = jobs.values();
await Promise.all([work(queue), work(queue), work(queue)]);

async function photograph() {
  const [{ openGame }, { groundY }, { GALLERY }] = await Promise.all([
    import('./lib/game'),
    import('../src/world/layout'),
    import('../src/world/buildings/main-levels'),
  ]);
  const game = await openGame({ size: '960x540' });
  const pictures = places
    .filter((p) => chosen.some((f) => f.id === p.id))
    .map(({ id, game: { x, z, from } }) => {
      const heading = Math.atan2(x - from[0], z - from[1]);
      return () =>
        attempt(`${id}: picture of the game`, async () => {
          await game.stand(
            [from[0], (id === 'courtyards' ? GALLERY : groundY(...from)) + 0.3, from[1], heading],
            720,
            0,
          );
          await Bun.write(`${FILES}/${id}/game.jpg`, await game.picture());
        });
    });
  await work(pictures.values());
  await game.close();
}
if (values.shots) await attempt('pictures of the game', photograph);

if (!values.check) {
  const index = await Promise.all(
    folders.map(async (f) => {
      const place = places.find((p) => p.id === f.id);
      await mkdir(`${FILES}/${f.id}`, { recursive: true });
      const there = await readdir(`${FILES}/${f.id}`);
      return Object.assign({}, f, {
        // where the real place would be if the game kept its position, next to where the game has it
        expected: f.lat && f.lon ? toGame({ lat: f.lat, lon: f.lon }, map) : undefined,
        // for a person to open: Google does not allow scripts to download from it
        streetView:
          f.lat && f.lon
            ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${f.lat},${f.lon}`
            : undefined,
        picture: place && there.includes('game.jpg') ? `${f.id}/game.jpg` : undefined,
        references: f.references.map((r) =>
          Object.assign({}, r, { file: r.download && there.includes(fileName(r)) ? `${f.id}/${fileName(r)}` : null }),
        ),
      });
    }),
  );
  await Bun.write(`${FILES}/index.json`, `${JSON.stringify(index, null, 2)}\n`);
}
say(
  values.check
    ? `${tally.answered} addresses answer, ${failed.length} do not.`
    : `${tally.new} new files (${(tally.bytes / 1e6).toFixed(1)} MB), ${tally.kept} already there, ${failed.length} failed. See ${FILES}/index.json`,
);
for (const line of failed) say(`  ${line}`);
process.exitCode = failed.length > 0 ? 1 : 0;
