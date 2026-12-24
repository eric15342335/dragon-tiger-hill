/** Assembles every static part of the world. */
import type { Nd } from 'three/tsl';
import { DirectionalLight, Group, type Material, Mesh, type Scene, type Texture, Vector3 } from 'three/webgpu';

import { GeometryBuilder } from '../core/geometry/geometry-builder';
import { Detail } from '../core/rendering/detail';
import type { Quality } from '../core/rendering/quality';
import type { Graphics } from '../core/rendering/renderer';
import { settle } from '../core/rendering/still';
import { m } from '../i18n';
import type { Text } from '../logic/mission-machine';
import { commitLights, commitRoofs } from './atmosphere/lightmap';
import { Sky } from './atmosphere/sky';
import { Weather } from './atmosphere/weather';
import { buildCampus } from './buildings/campus';
import { buildCity, FOOTPRINTS } from './buildings/city';
import { Harbour } from './landscape/harbour';
import { buildNature, Grove } from './landscape/nature';
import { buildTerrain } from './landscape/terrain';
import { createContactShadowMaterial, createLiteMaterials } from './material-factory/lite-material-factory';
import { createStandardMaterials } from './material-factory/standard-material-factory';
import { pressTerrain } from './streets/press';
import { buildEdge, buildRoads, buildVerges } from './streets/roads';

export interface World {
  mats: Record<string, Material>;
  sky: Sky;
  weather: Weather;
  harbour: Harbour;
  person: (map: Texture, normal: Texture, crew: boolean, layer: Nd) => Material;
  /** Hides what is too far away to see and swaps trees for pictures of trees. */
  focus(eye: Vector3): void;
  /** The ground and everything built on it, without trees, water or boats. */
  scenery(): Mesh[];
}
const NO_CAST = new Set(['road', 'walk', 'decal', 'neon', 'glass', 'terrain', 'tile', 'paver', 'sign']);
/** Lets the browser draw the loading bar. */
export const breathe = () =>
  new Promise<void>((done) => {
    setTimeout(done, 0);
  });

export async function buildWorld(
  scene: Scene,
  gfx: Graphics,
  q: Quality,
  progress: (label: Text, amount: number) => void,
): Promise<World> {
  progress(m.load_bricks, 0.08);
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
  progress(m.load_roads, 0.22);
  await breathe();
  buildRoads(builder);
  progress(m.load_city, 0.36);
  await breathe();
  buildCity(builder, q.trees > 0.5 ? 1 : 0);
  buildVerges(builder);
  buildEdge(builder);
  progress(m.load_main, 0.5);
  await breathe();
  buildCampus(builder);
  pressTerrain(builder.drawn());
  commitRoofs(builder.drawn());
  const town = builder.finish(mats, {
    cast: (name) => q.shadows > 0 && !NO_CAST.has(name),
    reach: lite ? { 0: 55, 1: 190 } : { 0: 160, 1: 520 },
    ...(lite ? { packingStrategy: lite.packingStrategy, cell: 1.6 } : { cell: 1.1 }),
  });
  const detail = new Detail();
  detail.collect(town);
  const land = buildTerrain(mats['terrain']);
  root.add(town, land);
  // eight hundred things that never move need not be asked where they are in every frame
  for (const still of [town, land]) {
    still.updateMatrixWorld(true);
    Object.assign(still, { updateMatrixWorld: () => undefined });
    settle(still);
  }
  progress(m.load_hill, 0.64);
  await breathe();
  const grove = lite ? new Grove(gfx.renderer, mats, q.trees, lite.leaves, lite.impostor) : null;
  root.add(grove ? grove.group : buildNature(mats, q.trees));
  progress(m.load_harbour, 0.74);
  await breathe();
  commitLights(FOOTPRINTS);
  const harbour = new Harbour(mats, noise, lite);
  const weather = new Weather({ rain: q.rain, splash: q.splash, debris: q.debris });
  root.add(harbour.group, weather.group);
  scene.add(root);
  const sky = new Sky(gfx.renderer, lamps, scene, noise, q);
  sky.update(new Vector3(98, 55, -40), true);
  const focus = (eye: Vector3) => {
    if (detail.update(eye, gfx.reach)) sky.shadows.expire();
    grove?.update(eye);
  };
  const scenery = () => [...town.children, ...land.children].filter((o) => o instanceof Mesh);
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
