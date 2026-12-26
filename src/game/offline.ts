/** Saves the web build on this device, once the game has loaded. The worker that does it is in vite.offline.ts. */
import { brief, trace } from '../core/trace';

export async function keep() {
  try {
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    const installed =
      matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches ||
      ('standalone' in navigator && navigator.standalone === true);
    // a phone's browser tab downloads nothing extra: it saves only once the game is installed
    const phone = matchMedia('(pointer: coarse)').matches;
    if ((phone && !installed) || connection?.saveData) return;
    // only the web build has a manifest
    if (!document.querySelector('link[rel=manifest]') || !('serviceWorker' in navigator)) return;
    await navigator.serviceWorker.register('./sw.js');
    // installed: ask the browser not to throw the copy and the saved story away
    if (installed) await navigator.storage.persist();
  } catch (fault) {
    trace('no offline copy', brief(fault));
  }
}

/** Throws away the copy on this device, so that everything comes from the network again. */
export async function forget() {
  // without a network the copy is all there is
  if (!navigator.onLine) return;
  try {
    const worker = await navigator.serviceWorker.getRegistration();
    await worker?.unregister();
    // other sites on this origin share the cache storage: only ours go
    const ours = (await caches.keys()).filter((key) => key.startsWith('dth-'));
    await Promise.all(ours.map((key) => caches.delete(key)));
  } catch (fault) {
    trace('the offline copy stays', brief(fault));
  }
}
