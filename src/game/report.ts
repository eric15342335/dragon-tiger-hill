/** The problem report: what this device is, how the game is doing and what happened lately, as text for a chat. */
import { chipName, detectTier } from '../core/rendering/quality';
import { U } from '../core/rendering/shared-uniforms';
import { brief, fit, scrub, stamp, trace, traced } from '../core/trace';
import { signalFor } from '../logic/heat';
import { flow, phase } from '../state/flow-machine';
import { HeatState, Ride, world as state } from '../state/observable-traits';
import { useStore } from '../state/settings';
import type { Game } from './game';

/** Characters for this visit, and for what is kept of it for the next one. Every character is a single byte. */
const NOW = 2700;
const LATER = 1700;
const KEY = 'dragon-tiger-hill-report';
/** Seconds between looks at the game, between copies kept for later, and at first between two measurements of memory. */
const LOOK = 0.5;
const KEEP = 15;
const SAMPLE = 60;
const SAMPLES = 12;

const now = () => performance.now() / 1000;
const mb = (bytes: number) => Math.round(bytes / 2 ** 20);
const heap = () => {
  const memory: unknown = 'memory' in performance ? performance.memory : null;
  return memory instanceof Object && 'usedJSHeapSize' in memory ? `${mb(Number(memory.usedJSHeapSize))}` : '-';
};
/** Storage may be full, switched off or out of bounds, and a report is never worth an error. */
function recall(): string {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
function keep(text: string) {
  try {
    localStorage.setItem(KEY, text);
  } catch {
    // then there is nothing about this visit next time
  }
}
const before = recall();

let game: Game | null = null;
let started = '';
let limits = '';
/** When the game last drew the display, how often each frame rate was seen, and the longest frame so far. */
let seen = 0;
const rates = Array.from({ length: 241 }, () => 0);
let longest = 0;

/** The frame rate that half of the readings stayed below. */
function median() {
  const half = rates.reduce((a, b) => a + b, 0) / 2;
  if (!half) return '-';
  let sum = 0;
  return rates.findIndex((n) => (sum += n) > half);
}

let samples: string[] = [];
let every = SAMPLE;
/** Every reading of a long visit would not fit, so when there are too many, every other one goes. */
function sample({ gfx, vehicleRegistry, crowd }: Game) {
  const { textures, geometries, renderTargets, total } = gfx.renderer.info.memory;
  const things = `${vehicleRegistry.all.length}/${crowd.walks.length}`;
  samples.push(
    `${stamp(now())} ${gfx.pace.fps} ${textures} ${geometries} ${renderTargets} ${mb(total)} ${heap()} ${things}`,
  );
  if (samples.length <= SAMPLES) return;
  samples = samples.filter((_, i) => i % 2 === 0);
  every *= 2;
}

/** Six spots of the picture, to tell a blank screen from a broken display. Reading them takes time, so only on request. */
function colours({ gfx, camera }: Game): string {
  try {
    // a canvas can only be read in the same breath as it was drawn
    gfx.render();
    const g = new OffscreenCanvas(3, 2).getContext('2d');
    if (!g) return '-';
    g.drawImage(gfx.renderer.domElement, 0, 0, 3, 2);
    const { data } = g.getImageData(0, 0, 3, 2);
    const hex = Array.from({ length: 6 }, (_, i) =>
      Array.from(data.slice(i * 4, i * 4 + 3), (v) => v.toString(16).padStart(2, '0')).join(''),
    );
    const { drawCalls, triangles } = gfx.renderer.info.render;
    const eye = camera.position.toArray().map(Math.round).join(',');
    return `${hex.join(' ')} calls ${drawCalls} tris ${triangles} eye ${eye}`;
  } catch (fault) {
    return scrub(brief(fault));
  }
}

function device(): string[] {
  const { width, height } = screen;
  return [
    `Dragon Tiger Hill ${import.meta.env.BUILD} up ${stamp(now())}`,
    `gpu ${chipName()} ${limits}`,
    `screen ${width}x${height} window ${innerWidth}x${innerHeight} dpr ${devicePixelRatio.toFixed(2)} touch ${navigator.maxTouchPoints} full ${document.fullscreenElement ? 1 : 0} app ${matchMedia('(display-mode: browser)').matches ? 0 : 1}`,
    `ua ${navigator.userAgent} cores ${navigator.hardwareConcurrency}`,
  ];
}
function play({ gfx, player, director, world, veil, audio }: Game): string[] {
  const { fps, ms, worst } = gfx.pace;
  const { x, y, z } = player.position;
  const heat = state.get(HeatState);
  const { settings, save } = useStore.getState();
  const { tier, music, effects, sensitivity, invert, locale, shake } = settings;
  const ratio = gfx.renderer.getPixelRatio();
  return [
    `quality ${started} saved ${tier} ${gfx.backend} ratio ${ratio.toFixed(2)} reach ${gfx.reach}`,
    `fps ${fps} median ${median()} ms ${ms.toFixed(1)} worst ${worst.toFixed(0)} ever ${longest.toFixed(0)} last look ${(now() - seen).toFixed(1)}s ago`,
    `at ${phase()} chapter ${save.chapter} ${director.mission?.id ?? 'roam'} step ${director.run?.step ?? '-'} xyz ${[x, y, z].map(Math.round).join(',')} heading ${Math.round((player.heading * 180) / Math.PI)} ${player.vehicle?.kind ?? player.mode} ${Math.round(player.speed * 3.6)}km/h`,
    `clock ${stamp(world.sky.minutes)} storm ${world.sky.storm.toFixed(2)} wet ${U.wet.value.toFixed(2)} hurt ${U.hurt.value.toFixed(2)} veil ${veil.toFixed(2)} signal ${signalFor(heat?.points ?? 0)} sound ${audio.state}`,
    `set music ${music} effects ${effects} look ${sensitivity} invert ${invert ? 1 : 0} shake ${shake ? 1 : 0} ${locale}`,
    'time fps textures geometries targets MB heap cars/people',
    ...samples,
  ];
}

/** What the button copies: this visit, then the end of the one before it, which may be the one that crashed. */
export function report(): string {
  const facts = [...device(), ...(game ? [`picture ${colours(game)}`, ...play(game)] : []), 'events'];
  return `${fit(facts, traced(), NOW)}${before && `\n--- visit before this\n${before}`}`;
}
/** The next visit is most likely on the same device, so only the first line about it is kept. */
const save = () => {
  keep(fit([device()[0], ...(game ? play(game) : []), 'events'], traced(), LATER));
};

/** Listens for trouble from the very start, before there is a game. */
export function listen() {
  window.addEventListener('error', (e) => {
    trace('error', e.error instanceof Error ? brief(e.error) : `${e.message} ${e.filename}:${e.lineno}`);
    save();
  });
  window.addEventListener('unhandledrejection', (e) => {
    trace('rejection', brief(e.reason));
    save();
  });
  document.addEventListener('visibilitychange', () => {
    trace(document.hidden ? 'hidden' : 'shown');
    if (document.hidden) save();
  });
  document.addEventListener('fullscreenchange', () => {
    trace('fullscreen', document.fullscreenElement ? 'on' : 'off');
  });
  // a visit without this line at the end did not end by itself
  window.addEventListener('pagehide', () => {
    trace('left');
    save();
  });
  // three.js, React and the browser's own checks report here, and nobody has a console open on a phone
  for (const level of ['warn', 'error'] as const) {
    const print = window.console[level].bind(window.console);
    Object.assign(window.console, {
      [level]: (...said: unknown[]) => {
        trace(level, said.map(brief).join(' '));
        print(...said);
      },
    });
  }
}

/** Follows a running game: notes what changes, and measures memory now and then so that a leak shows. */
export function follow(running: Game) {
  game = running;
  const { gfx, director } = running;
  const { tier } = useStore.getState().settings;
  started = tier === 'auto' ? `auto>${detectTier()}` : tier;
  trace('ready', `${started} ${gfx.backend}`);
  const canvas = gfx.renderer.domElement;
  for (const event of ['webglcontextlost', 'webglcontextrestored'] as const)
    canvas.addEventListener(event, () => {
      trace(event);
      save();
    });
  let mode = phase();
  flow.subscribe(({ value }) => {
    if (value !== mode) trace('phase', value);
    mode = value;
    if (value === 'lost') save();
  });
  useStore.subscribe(({ settings }, { settings: old }) => {
    if (settings.tier !== old.tier) trace('quality', settings.tier);
  });
  // compared twice a second: what it was the last time, by name
  const last = new Map<string, string>();
  const watch = (name: string, value: string) => {
    if (last.has(name) && last.get(name) !== value) trace(name, value);
    last.set(name, value);
  };
  let { ms } = gfx.pace;
  let kept = 0;
  let sampled = -Infinity;
  running.onDisplay(() => {
    seen = now();
    watch('step', `${director.mission?.id ?? 'roam'}:${director.run?.step ?? '-'}`);
    watch('window', `${innerWidth}x${innerHeight}`);
    watch('sharp', gfx.renderer.getPixelRatio().toFixed(2));
    watch('reach', String(gfx.reach));
    const ride = state.get(Ride);
    watch('ride', `${ride?.kind ?? ''}:${ride?.role ?? ''}:${ride?.at ?? ''}`);
    watch('sound', running.audio.state);
    // a new reading of the frame rate
    if (gfx.pace.ms !== ms) {
      ({ ms } = gfx.pace);
      const { fps, worst } = gfx.pace;
      rates[Math.min(240, fps)] += 1;
      longest = Math.max(longest, worst);
      const late = [1000, 500, 250].find((slow) => worst > slow);
      if (late) trace('long frame', `over ${late} ms`);
    }
    if (seen - sampled > every) {
      sampled = seen;
      sample(running);
    }
    if (seen - kept > KEEP) {
      kept = seen;
      save();
    }
  }, 1 / LOOK);
  void adapter(running);
}
/** What the graphics chip allows. */
async function adapter({ gfx }: Game) {
  const gl = gfx.renderer.domElement.getContext('webgl2');
  if (gl) limits = `texture ${gl.getParameter(gl.MAX_TEXTURE_SIZE)}`;
  if (gl || !('gpu' in navigator)) return;
  const chip = await navigator.gpu.requestAdapter().catch(() => null);
  if (!chip) return;
  const { info, limits: most } = chip;
  limits = `${info.vendor} ${info.architecture} texture ${most.maxTextureDimension2D} buffer ${mb(most.maxBufferSize)}MB`;
}
