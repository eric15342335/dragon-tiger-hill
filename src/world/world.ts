/** Assembles every static part of the world. */
import type { Nd } from 'three/tsl';
import {
  DirectionalLight,
  Group,
  InstancedMesh,
  type Material,
  Mesh,
  type Scene,
  type Texture,
  Vector3,
} from 'three/webgpu';

import { GeometryBuilder } from '../core/geometry/geometry-builder';
import { Detail } from '../core/rendering/detail';
import type { Suit } from '../core/rendering/dress';
import type { Quality } from '../core/rendering/quality';
import type { Graphics } from '../core/rendering/renderer';
import { settle } from '../core/rendering/still';
import { m } from '../i18n';
import type { Label } from '../state/observable-traits';
import { commitLights, commitRoofs } from './atmosphere/lightmap';
import { Sky } from './atmosphere/sky';
import { Weather } from './atmosphere/weather';
import { buildCampus, SPOTS } from './buildings/campus';
import { buildCity, FOOTPRINTS } from './buildings/city';
import { Harbour } from './landscape/harbour';
import { buildNature, Grove } from './landscape/nature';
import { buildTerrain } from './landscape/terrain';
import { createContactShadowMaterial, createLiteMaterials } from './material-factory/lite-material-factory';
import { createStandardMaterials } from './material-factory/standard-material-factory';
import { buildBins } from './streets/bins';
import { buildClosures } from './streets/closures';
import { buildFences } from './streets/fences';
import { buildLamps } from './streets/lamps';
import { buildLitter } from './streets/litter';
import { pressTerrain } from './streets/press';
import { buildEdge, buildRoads, buildVerges } from './streets/roads';

export interface World {
  mats: Record<string, Material>;
  sky: Sky;
  weather: Weather;
  harbour: Harbour;
  person: (map: Texture, normal: Texture, suit: Suit, layer: Nd) => Material;
  /** Hides what is too far away to see and swaps trees for pictures of trees. */
  focus(eye: Vector3): void;
  /** The ground and everything built on it, without trees, water or boats. */
  scenery(): Mesh[];
}
const NO_CAST = new Set(['road', 'walk', 'decal', 'neon', 'glass', 'terrain', 'tile', 'paver', 'sign']);
/** Lets the browser paint the loading screen before the next long piece of work. */
export const breathe = () =>
  new Promise<void>((done) => {
    // unlike a timer, a posted message is not held back for a second in a hidden tab
    const { port1, port2 } = new MessageChannel();
    port1.addEventListener('message', () => {
      port1.close();
      done();
    });
    port1.start();
    const go = () => {
      port2.postMessage(null);
    };
    if (document.hidden) {
      go();
      return;
    }
    // asked for from inside the frame, so it arrives once that frame is on the screen
    requestAnimationFrame(go);
    // the tab may be hidden before the frame comes, and then none does
    setTimeout(go, 250);
  });

export async function buildWorld(
  scene: Scene,
  gfx: Graphics,
  q: Quality,
  progress: (label: Label, amount: number) => void,
): Promise<World> {
  progress(m.load_bricks, 0.1);
  await breathe();
  const sun = new DirectionalLight(0xffffff, 3);
  const lamps = { sun, wide: new DirectionalLight(), movers: q.movers ? new DirectionalLight() : null };
  const lite = q.lite ? await createLiteMaterials(lamps, q.tex, q.msaa > 0) : null;
  const { mats, noise, person } =
    lite ??
    (await createStandardMaterials({
      reflectSamples: q.reflect,
      interiors: q.interiors,
      texSize: q.tex,
      smooth: q.msaa > 0,
    }));
  const root = new Group();
  const builder = new GeometryBuilder();
  progress(m.load_roads, 0.17);
  await breathe();
  buildRoads(builder);
  progress(m.load_city, 0.22);
  await breathe();
  buildCity(builder, q.trees > 0.5 ? 1 : 0);
  await breathe();
  buildVerges(builder);
  buildLitter(builder);
  buildEdge(builder);
  buildClosures(builder);
  progress(m.load_main, 0.4);
  await breathe();
  buildCampus(builder);
  await breathe();
  pressTerrain(builder.drawn());
  await breathe();
  commitRoofs(builder.drawn());
  await breathe();
  const town = builder.finish(mats, {
    cast: (name) => q.shadows > 0 && !NO_CAST.has(name),
    reach: lite ? { 0: 55, 1: 190 } : { 0: 160, 1: 520 },
    ...(lite ? { packingStrategy: lite.packingStrategy, cell: 1.6 } : { cell: 1.1 }),
  });
  await breathe();
  const loose = lite ? { packingStrategy: lite.packingStrategy } : {};
  const bins = buildBins(mats, loose, q.shadows > 0);
  const fences = buildFences(mats, loose, q.shadows > 0);
  root.add(buildLamps(mats, loose, q.shadows > 0), bins, fences);
  const detail = new Detail();
  detail.collect(town);
  await breathe();
  const land = buildTerrain(mats['terrain']);
  root.add(town, land);
  // eight hundred things that never move need not be asked where they are in every frame
  for (const still of [town, land]) {
    still.updateMatrixWorld(true);
    Object.assign(still, { updateMatrixWorld: () => undefined });
    settle(still);
  }
  progress(m.load_hill, 0.41);
  await breathe();
  const grove = lite ? new Grove(gfx.renderer, mats, q.trees, lite.leaves, lite.impostor) : null;
  root.add(grove ? grove.group : buildNature(mats, q.trees));
  progress(m.load_harbour, 0.45);
  await breathe();
  commitLights(FOOTPRINTS);
  await breathe();
  const harbour = new Harbour(mats, noise, lite);
  const weather = new Weather({ rain: q.rain, splash: q.splash, debris: q.debris });
  root.add(harbour.group, weather.group);
  scene.add(root);
  await breathe();
  const sky = new Sky(gfx.renderer, lamps, scene, noise, q);
  sky.update(new Vector3(SPOTS.forecourt.x, SPOTS.forecourt.y, SPOTS.forecourt.z), true);
  const focus = (eye: Vector3) => {
    if (detail.update(eye, gfx.reach)) sky.shadows.expire();
    grove?.update(eye);
  };
  const scenery = () =>
    [...town.children, ...land.children, ...bins.children, ...fences.children]
      .filter((o) => o instanceof Mesh)
      // the pool of litter is empty until a bin has been knocked over
      .filter((o) => !(o instanceof InstancedMesh && o.count === 0));
  return {
    mats: { ...mats, contactShadow: createContactShadowMaterial() },
    sky,
    weather,
    harbour,
    person,
    focus,
    scenery,
  };
}
