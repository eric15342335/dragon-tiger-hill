/**
 * Saves the web build on the player's device, so that it starts without a network. The page itself comes from the network
 * first, so a new release or a fix reaches everyone who is online at their next start. src/game/offline.ts decides who saves.
 */
import { createHash } from 'node:crypto';

import type { Plugin } from 'vite';

/** The kill switch: false releases a worker that removes itself and everything it saved. */
const KEEP = true;

const WORKER = `
const CACHE = 'dth-' + VERSION;
const root = new URL('./', self.location).href;
const SPARE = 'assets/audio/more/';
const urls = new Set(FILES.map((f) => new URL(f, root).href));
const songs = SONGS.map((f) => new URL(f, root).href);
// a server may vary on Origin, and module scripts ask with it
const saved = (url) => caches.match(url, { cacheName: CACHE, ignoreVary: true }).catch(() => undefined);

self.addEventListener('install', (event) => event.waitUntil((async () => {
  // the browser looks for a new release by itself, also under Data Saver: the old copy stays
  if (self.navigator.connection?.saveData) throw new Error('data saver');
  const cache = await caches.open(CACHE);
  const queue = [...urls];
  const save = async (url) => {
    const hashed = url.startsWith(root + 'assets/');
    // a hashed name means the same bytes, so a copy from an earlier try or release is as good
    let reply = hashed && await caches.match(url, { ignoreVary: true });
    if (!reply) reply = await fetch(url, { cache: hashed ? 'default' : 'reload', priority: 'low' });
    if (!reply.ok) throw new Error(url + ' ' + reply.status);
    await cache.put(url, reply);
  };
  // a few at a time, so that the game being played keeps the rest of the connection
  await Promise.all([1, 2, 3].map(async () => {
    while (queue.length) await save(queue.pop());
  }));
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  // a release still on its way is filling a cache of its own, and will tidy up when its turn comes
  if (self.registration.installing || self.registration.waiting) return;
  // a spare song that has been played moves along to the new release
  const cache = await caches.open(CACHE);
  for (const url of songs) {
    const song = await caches.match(url, { ignoreVary: true });
    if (song) await cache.put(url, song).catch(() => undefined);
  }
  // other sites on this origin share the cache storage: only ours go
  for (const key of await caches.keys()) if (key.startsWith('dth-') && key !== CACHE) await caches.delete(key);
})()));

async function page(request) {
  const copy = await saved(root);
  const network = fetch(request);
  if (!copy) return network;
  const late = new Promise((done) => setTimeout(done, 3000));
  const reply = await Promise.race([network.catch(() => undefined), late]);
  // a redirect, such as Cloudflare's answer to /index.html, has to reach the browser
  return reply && (reply.ok || reply.type === 'opaqueredirect') ? reply : copy;
}

// the spare songs are not saved ahead: one that has been played stays
async function song(request) {
  const hit = await saved(request.url);
  if (hit) return hit;
  const reply = await fetch(request);
  if (reply.ok) {
    const copy = reply.clone();
    // a full disk only means no copy
    await caches.open(CACHE).then((cache) => cache.put(request.url, copy)).catch(() => undefined);
  }
  return reply;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') {
    const url = new URL(request.url);
    url.search = '';
    if (url.href === root || url.href === root + 'index.html') event.respondWith(page(request));
  } else if (urls.has(request.url)) {
    event.respondWith(saved(request.url).then((hit) => hit ?? fetch(request)));
  } else if (request.url.startsWith(root + SPARE)) {
    event.respondWith(song(request));
  }
  // everything else, the visit counter and the badges included, goes to the network as if there were no worker
});
`;

export const KILL = `
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('dth-')) await caches.delete(key);
  await self.registration.unregister();
})()));
`;

type Out = { type: 'chunk'; code: string } | { type: 'asset'; source: string | Uint8Array };

/** The worker for one build: what to save, and a name for the cache that changes with any of it. */
export function worker(bundle: Readonly<Record<string, Out>>): string {
  const hash = createHash('sha256').update(WORKER);
  const files: string[] = [];
  const songs: string[] = [];
  for (const [name, out] of Object.entries(bundle).toSorted(([a], [b]) => a.localeCompare(b))) {
    if (name.endsWith('.map')) continue;
    // './' and not index.html: Cloudflare answers the latter with a redirect, which a navigation refuses
    (name.startsWith('assets/audio/more/') ? songs : files).push(name === 'index.html' ? './' : `./${name}`);
    hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
  }
  const lists = `const FILES = ${JSON.stringify(files)};\nconst SONGS = ${JSON.stringify(songs)};`;
  return `const VERSION = '${hash.digest('hex').slice(0, 10)}';\n${lists}\n${WORKER}`;
}

export const offline = (): Plugin => ({
  name: 'offline',
  generateBundle: {
    order: 'post', // after the page, the icons and the attachments are in the bundle
    handler(_, bundle) {
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: KEEP ? worker(bundle) : KILL });
    },
  },
});
