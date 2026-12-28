/** Trees, palms and undergrowth. Trees were grown by ez-tree at build time; palms are swept here. */
import KDBush from 'kdbush';
import { attribute, cameraPosition, sqrt, texture, uv, varying, vec4 } from 'three/tsl';
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearMipmapLinearFilter,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  type Renderer,
  RenderTarget,
  Scene,
  type Texture,
  Vector3,
} from 'three/webgpu';

import trees from '../../assets/trees.json';
import { bytes } from '../../core/geometry/baked';
import { Geo, hex, type RGB, STILL, type V4 } from '../../core/geometry/geometry-builder';
import { dissolving } from '../../core/rendering/detail';
import { settle } from '../../core/rendering/still';
import { rng } from '../../core/rng';
import { FOOTPRINTS, isFree } from '../buildings/city';
import { GALLERY, MAIN, MAIN_PLAN } from '../buildings/main-levels';
import { posts } from '../colliders';
import { BOUNDS, groundY, PADS, road, roadsNear, terrainY, verge } from '../layout';
import { bonhamFig, roadsideBanks } from '../streets/roads';

type Part = (typeof trees)['banyan']['wood'];
type Species = 'banyan' | 'street' | 'forest' | 'shrub' | 'palm';

function decode(part: Part, leaf: boolean, tint: RGB): BufferGeometry {
  const p = Float32Array.from(new Int16Array(bytes(part.p)), (v) => v / 1000);
  const n = Float32Array.from(new Int8Array(bytes(part.n)), (v) => v / 127);
  const t = Float32Array.from(new Uint8Array(bytes(part.t)), (v, i) =>
    i % 2 ? v / 255 : leaf ? (v / 255) * 0.49 : v / 255,
  );
  const count = p.length / 3;
  const color = new Float32Array(count * 3);
  const aux = new Float32Array(count * 4);
  let top = 0;
  for (let i = 0; i < count; i++) top = Math.max(top, p[i * 3 + 1]);
  for (let i = 0; i < count; i++) {
    const h = p[i * 3 + 1] / top;
    const shade = leaf ? 0.55 + 0.6 * h : 1;
    for (let c = 0; c < 3; c++) color[i * 3 + c] = tint[c] * shade;
    aux[i * 4] = leaf ? h * h : 0.92;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(p, 3));
  g.setAttribute('normal', new BufferAttribute(n, 3));
  g.setAttribute('uv', new BufferAttribute(t, 2));
  g.setAttribute('color', new BufferAttribute(color, 3));
  g.setAttribute('aux', new BufferAttribute(aux, 4));
  g.setIndex(new BufferAttribute(new Uint16Array(bytes(part.i)), 1));
  return g;
}

/** Royal palm: ringed trunk, green crownshaft, arching fronds. */
function palm(): { wood: BufferGeometry; leaf: BufferGeometry } {
  const wood = new Geo();
  const leaf = new Geo();
  const H = 9.5;
  const rings = 9;
  const seg = 9;
  const trunk = hex('#b6aa98');
  const crown = hex('#5f8a3c');
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const r = t > 0.86 ? 0.17 : 0.25 - 0.1 * t + 0.05 * Math.exp(-((t - 0.45) ** 2) * 18) + (t === 0 ? 0.08 : 0);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      wood.vert(
        Math.cos(a) * r,
        t * H,
        Math.sin(a) * r,
        Math.cos(a),
        0,
        Math.sin(a),
        0,
        0,
        t > 0.84 ? crown : trunk,
        [0.85, 0, 0, 0],
        [0, 0, 0, 0],
      );
      if (i < rings && j < seg) {
        const o = i * (seg + 1) + j;
        wood.idx.push(o, o + seg + 1, o + 1, o + 1, o + seg + 1, o + seg + 2);
      }
    }
  }
  const r = rng(6);
  const fronds = 15;
  for (let f = 0; f < fronds; f++) {
    const a = (f / fronds) * Math.PI * 2 * 2.4;
    const lift = 1.15 - (f / fronds) * 1.5;
    const L = r.range(2.9, 3.6);
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const o = leaf.count;
    const cuts = 5;
    for (let i = 0; i <= cuts; i++) {
      const t = i / cuts;
      const out = L * t * (1 - 0.14 * t);
      const y = H + 0.1 + lift * t * 1.6 - t * t * 2.1;
      for (const s of [-1, 0, 1]) {
        const w = s * 0.62 * Math.sin(Math.PI * (0.16 + 0.8 * t));
        const tint: RGB = [0.95 + 0.25 * t, 1.05 + 0.2 * t, 0.85];
        const aux: V4 = [0.5 + t, 0, 0, 0];
        leaf.vert(
          dx * out - dz * w,
          y - Math.abs(w) * 0.45,
          dz * out + dx * w,
          dx * 0.3,
          0.9,
          dz * 0.3,
          0.505 + t * 0.48,
          0.5 + s * 0.48,
          tint,
          aux,
          [0, 0, 0, 0],
        );
      }
      if (i < cuts)
        for (const s of [0, 1]) {
          const q = o + i * 3 + s;
          leaf.idx.push(q, q + 3, q + 1, q + 1, q + 3, q + 4);
        }
    }
  }
  return { wood: wood.build(), leaf: leaf.build() };
}

interface Plant {
  x: number;
  y: number;
  z: number;
  s: number;
  r: number;
}

/** Decides where every plant stands, and grows one of each species. */
function plant(density: number) {
  const r = rng(1998);
  const plants: Record<Species, Plant[]> = { banyan: [], street: [], forest: [], shrub: [], palm: [] };
  const put = (kind: Species, x: number, z: number, s = 1, y = groundY(x, z)) =>
    plants[kind].push({ x, y: y - 0.08, z, s: s * r.range(0.86, 1.16), r: r.range(0, 6.28) });
  // palms in the four courtyards and along the Main Building forecourt
  for (const cx of [-19.1, 19.1])
    for (const cz of [19.25, 42.65])
      for (const [dx, dz] of [
        [-4.6, -3.7],
        [4.6, -3.7],
        [-4.6, 3.7],
        [4.6, 3.7],
      ])
        put('palm', MAIN.x + (cx + dx) * MAIN_PLAN, MAIN.z + (cz + dz) * MAIN_PLAN, 0.82, GALLERY + 0.93);
  for (let i = 0; i < 6; i++)
    for (const s of [-1, 1]) put('palm', MAIN.x + s * (11 + i * 3.6) * MAIN_PLAN, MAIN.z - 1.65, 0.76);
  // wall trees: banyans gripping the masonry of Bonham and Pok Fu Lam Road
  const pfl = road('PFL');
  const uphill = roadsideBanks(pfl, -1);
  for (let i = 40; i < pfl.n - 60; i += 11) {
    const o = verge(pfl) + 2.6;
    const x = pfl.x[i] - pfl.tz[i] * -o;
    const z = pfl.z[i] + pfl.tx[i] * -o;
    if (x < 215 && x > -320 && roadsNear(x, z, 14).every((n) => n.road === pfl || n.d > verge(n.road) + 3)) {
      const edge = bonhamFig(pfl, i, uphill[i]);
      const bx = edge ? edge[0] : x;
      const bz = edge ? edge[2] : z;
      if (bx > 142 && bx < 196 && bz > -48 && bz < -18) continue;
      if (edge) put('banyan', edge[0], edge[2], 0.92, edge[1]);
      else put('banyan', x, z, 0.8);
    }
  }
  // The school trees stand on the planted strip, off the pavement.
  // A smaller crown leaves the college steps and the road visible.
  put('street', 139.0, -53.2, 0.95);
  put('street', 148.2, -52.0, 0.88);
  for (const [x, z, s] of [
    [-39, 98, 0.85],
    [38, 78, 0.8],
    [48, 113, 0.84],
    [158, 8, 0.75],
    [158, 30, 0.8],
    [-124, 62, 0.8],
    [186, 42, 0.8],
    [52, 44, 0.7],
    [-292, 62, 0.9],
    [-140, 58, 0.7],
  ])
    put('banyan', x, z, s);
  for (let x = -222; x < 40; x += 13)
    for (const z of [31.4, 50]) if (r.chance(0.8) && Math.abs(x + 118) > 9) put('street', x + r.range(-2, 2), z, 0.82);
  plants.street = plants.street.filter(({ x, z }) => !(x > -157 && x < -55 && z > 27 && z < 38));
  for (const p of PADS)
    for (let i = 0; i < 34; i++) {
      const edge = r.chance(0.5);
      const x = edge ? r.range(p.x0, p.x1) : r.pick([p.x0 + 1, p.x1 - 1]);
      const z = edge ? r.pick([p.z0 + 1, p.z1 - 1]) : r.range(p.z0, p.z1);
      if (roadsNear(x, z, 12).every((n) => n.d > verge(n.road) + 1.5)) put('shrub', x, z, r.range(0.55, 0.95));
    }
  plants.street = plants.street.filter(({ x, z }) => !(x > -29 && x < 19 && z > 44 && z < 55));
  // Clear the paved approaches after planting, preserving the random sequence for the rest of the grove.
  plants.shrub = plants.shrub.filter(
    ({ x, z }) =>
      !(x > 220 && x < 234 && z > -271 && z < -242) &&
      !(x > 126 && x < 172 && z > -101 && z < -53) &&
      !(x > 141 && x < 169 && z > -30 && z < -3) &&
      !(x > 168 && x < 194 && z > -39 && z < -8) &&
      !(x > -157 && x < -55 && z > 7 && z < 43) &&
      !(x > -67 && x < 67 && z > 42 && z < 79) &&
      !(x > 43 && x < 111 && z > 102 && z < 112) &&
      !(x > 66 && x < 191 && z > 35 && z < 65) &&
      !(x > -29 && x < 46 && z > -69 && z < -10) &&
      !(x > 54 && x < 106 && z > -37 && z < -2) &&
      !(x > -28 && x < 51 && z > -12 && z < 5) &&
      !(x > 124 && x < 141 && z > -20 && z < 6) &&
      !(x > 98 && x < 142 && z > 47 && z < 92) &&
      !(x > 126 && x < 154 && z > 109 && z < 132) &&
      !(x > -241 && x < -156 && z > -5 && z < 15),
  );
  // The retaining wall drops to pavement height at Water Street. Leave the junction
  // open so low branches don't cover the pedestrian crossing or the follow camera.
  const water = road('WAT');
  plants.banyan = plants.banyan.filter(
    ({ x, z }) => Math.hypot(x - water.x[water.n - 1], z - water.z[water.n - 1]) > 15,
  );
  // street trees along the harbour road
  for (const id of ['CRW', 'QRW']) {
    const q = road(id);
    for (let i = 14; i < q.n - 10; i += 13) {
      const o = -(q.hw + 1.4);
      const x = q.x[i] - q.tz[i] * o;
      const z = q.z[i] + q.tx[i] * o;
      if (id === 'CRW' && roadsNear(x, z, 20).every((n) => n.road === q || n.d > verge(n.road) + 4))
        put('street', x, z, 0.78);
    }
  }
  put('street', 223.3, -264.9, 0.72, 5.76);
  put('street', 230.7, -246.9, 0.64, 5.76);
  put('street', 139, -244, 0.77);
  put('street', -306.95, -156.55, 0.65);
  put('street', -313.9, -139.6, 0.79);
  // Every trunk is solid. The later forest depends on quality and cannot enter the shared navigation map.
  for (const kind of ['palm', 'banyan', 'street'] as const) {
    const radius = { palm: 0.25, banyan: 0.55, street: 0.2 }[kind];
    for (const p of plants[kind])
      posts.push({ x: p.x, y: p.y + 2 * p.s, z: p.z, radius: radius * p.s, hy: 2 * p.s, soft: false });
  }
  const planted = plants.street.length;
  // forest on the slopes of Lung Fu Shan and every unbuilt bank below it
  const gap = 11.5 / Math.sqrt(density);
  for (let z = -120; z < BOUNDS.maxZ - 4; z += gap)
    for (let x = BOUNDS.minX + 6; x < BOUNDS.maxX - 6; x += gap) {
      const [px, pz] = [x + r.range(-0.45, 0.45) * gap, z + r.range(-0.45, 0.45) * gap];
      if (!isFree(px, pz) || PADS.some((p) => px > p.x0 - 3 && px < p.x1 + 3 && pz > p.z0 - 3 && pz < p.z1 + 3))
        continue;
      if (
        roadsNear(px, pz, 16).some((n) => n.d < verge(n.road) + 3.4) ||
        FOOTPRINTS.some((f) => Math.hypot(f.x - px, f.z - pz) < Math.max(f.w, f.d) * 0.72)
      )
        continue;
      if (pz < 60 && r.chance(0.35)) continue;
      put(r.chance(0.16) ? 'street' : 'forest', px, pz, r.range(0.95, 1.6), terrainY(px, pz));
      if (r.chance(0.35 * density)) put('shrub', px + 3, pz + 2, r.range(0.9, 1.5), terrainY(px + 3, pz + 2));
    }
  // The western half of the Centennial podium extends beyond the edge of
  // the Haking Wong terrace. Remove its trees after the random grove pass.
  for (const kind of ['forest', 'street', 'shrub'] as const)
    plants[kind] = plants[kind].filter(
      ({ x, z }, i) => (kind === 'street' && i < planted) || !(x > -281 && x < -230 && z > -4 && z < 31),
    );
  // The wooded edge follows Hatton Road. Keep the drop and railing visible,
  // and keep the trunks clear of vehicles on the inside of bends.
  const trail = road('HAT');
  for (const side of [-1, 1]) {
    for (let i = side < 0 ? 18 : 20; i < trail.n - 10; i += 4) {
      const offset = side * r.range(6.1, 7.7);
      const x = trail.x[i] - offset * trail.tz[i],
        z = trail.z[i] + offset * trail.tx[i];
      put('forest', x, z, r.range(0.84, 1.12), terrainY(x, z));
      for (const shift of [-1.8, 1.8]) {
        const px = x + shift * trail.tx[i],
          pz = z + shift * trail.tz[i];
        put('shrub', px, pz, r.range(0.92, 1.55), terrainY(px, pz));
      }
    }
  }
  for (const p of plants.forest.concat(plants.street.slice(planted)))
    posts.push({ x: p.x, y: p.y + 2 * p.s, z: p.z, radius: 0.22 * p.s, hy: 2 * p.s, soft: false, offMap: true });
  const bark = hex('#5b4a3a');
  const grown = (kind: Exclude<Species, 'palm'>, tint: string) => ({
    wood: decode(trees[kind].wood, false, bark),
    leaf: decode(trees[kind].leaf, true, hex(tint)),
  });
  const parts = {
    banyan: grown('banyan', '#d6e6b4'),
    street: grown('street', '#e6f2b0'),
    forest: grown('forest', '#c4dba6'),
    shrub: grown('shrub', '#d8f0a8'),
    palm: palm(),
  };
  return { plants, parts };
}

const KINDS = ['banyan', 'street', 'forest', 'shrub', 'palm'] as const;
const UP = new Vector3(0, 1, 0);
const [m4, turn, spot, size] = [new Matrix4(), new Quaternion(), new Vector3(), new Vector3()];
const stand = (p: Plant) => m4.compose(spot.set(p.x, p.y, p.z), turn.setFromAxisAngle(UP, p.r), size.setScalar(p.s));

export function buildNature(mats: Record<string, Material>, density: number): Group {
  const { plants, parts } = plant(density);
  const group = new Group();
  const SECTOR = 210;
  for (const kind of KINDS) {
    const sectors = Map.groupBy(plants[kind], (p) => `${Math.floor(p.x / SECTOR)}|${Math.floor(p.z / SECTOR)}`);
    for (const list of sectors.values())
      for (const part of ['wood', 'leaf'] as const) {
        const mesh = new InstancedMesh(parts[kind][part], part === 'wood' ? mats['prop'] : mats['leaf'], list.length);
        for (const [i, p] of list.entries()) mesh.setMatrixAt(i, stand(p));
        mesh.castShadow = kind !== 'shrub';
        if (mesh.castShadow) mesh.layers.enable(STILL);
        mesh.matrixAutoUpdate = false;
        mesh.receiveShadow = true;
        mesh.name = `${kind}-${part}`;
        group.add(mesh);
      }
  }
  settle(group);
  return group;
}

/** How close a plant has to be before it is drawn as real branches instead of a picture. */
const NEAR: Record<Species, number> = { banyan: 60, street: 44, forest: 44, shrub: 26, palm: 60 };
const POOL = 90;
/** The near trees are gone this much before they leave the list, which is made again a metre sooner than that. */
const STRIDE = 4;
const CELL = 512;

/** The same trees for phones: real ones nearby, pictures of them further away, in a dozen draws all told. */
export class Grove {
  readonly group = new Group();
  private readonly species: { near: InstancedMesh[]; plants: Plant[]; index: KDBush; reach: number }[] = [];
  private readonly last = new Vector3(1e6, 0, 0);

  constructor(
    renderer: Renderer,
    mats: Record<string, Material>,
    density: number,
    leaves: Texture,
    impostor: (t: Texture) => Material,
  ) {
    const { plants, parts } = plant(density);
    const shots = photograph(renderer, parts, leaves);
    const all = KINDS.flatMap((kind, k) => plants[kind].map((p) => ({ p, k, ...shots.sizes[k], reach: NEAR[kind] })));
    const far = new InstancedBufferGeometry();
    const card = new PlaneGeometry(1, 1).translate(0, 0.5, 0);
    far.setIndex(card.index);
    for (const [name, a] of Object.entries(card.attributes)) far.setAttribute(name, a);
    far.setAttribute(
      'root',
      new InstancedBufferAttribute(new Float32Array(all.flatMap(({ p }) => [p.x, p.y, p.z, p.s])), 4),
    );
    far.setAttribute(
      'turn',
      new InstancedBufferAttribute(
        new Float32Array(all.flatMap((t) => [t.k / 5 + 0.05, (t.reach - STRIDE) / 255, t.wide, t.tall])),
        4,
      ),
    );
    far.instanceCount = all.length;
    const cards = new Mesh(far, impostor(shots.texture));
    cards.frustumCulled = false;
    settle(cards);
    this.group.add(cards);
    // a whole tree goes at once, by the distance of its trunk, exactly as its picture comes
    const away = varying(attribute('root', 'vec2').sub(cameraPosition.xz).length());
    const solid = { wood: dissolving(mats['prop'], away), leaf: dissolving(mats['leaf'], away) };
    for (const kind of KINDS) {
      const near = (['wood', 'leaf'] as const).map((part) => {
        const roots = new InstancedBufferAttribute(new Float32Array(POOL * 2), 2);
        parts[kind][part].setAttribute('root', roots.setUsage(DynamicDrawUsage));
        const mesh = new InstancedMesh(parts[kind][part], solid[part], POOL);
        mesh.userData['reach'] = NEAR[kind] - STRIDE;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = kind !== 'shrub';
        if (mesh.castShadow) mesh.layers.enable(STILL);
        this.group.add(mesh);
        return mesh;
      });
      const index = new KDBush(plants[kind].length);
      for (const p of plants[kind]) index.add(p.x, p.z);
      index.finish();
      this.species.push({ near, plants: plants[kind], index, reach: NEAR[kind] });
    }
  }

  update(eye: Vector3) {
    if (Math.hypot(eye.x - this.last.x, eye.z - this.last.z) < STRIDE - 1) return;
    this.last.copy(eye);
    for (const s of this.species) {
      const close = s.index.within(eye.x, eye.z, s.reach).slice(0, POOL);
      for (const mesh of s.near) {
        const roots = mesh.geometry.getAttribute('root');
        for (const [i, id] of close.entries()) {
          mesh.setMatrixAt(i, stand(s.plants[id]));
          roots.setXY(i, s.plants[id].x, s.plants[id].z);
        }
        Object.assign(roots, { needsUpdate: true });
        mesh.count = close.length;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}

/** Takes one picture of each species, side by side on one texture. */
function photograph(renderer: Renderer, parts: ReturnType<typeof plant>['parts'], leaves: Texture) {
  const target = new RenderTarget(CELL * KINDS.length, CELL, { generateMipmaps: true });
  target.texture.minFilter = LinearMipmapLinearFilter;
  const scene = new Scene();
  const paint = attribute('color', 'vec3');
  const bark = Object.assign(new MeshBasicNodeMaterial(), { fragmentNode: vec4(sqrt(paint), 1) });
  const t = texture(leaves, uv());
  const foliage = Object.assign(new MeshBasicNodeMaterial({ side: DoubleSide, alphaTest: 0.42 }), {
    colorNode: vec4(sqrt(t.rgb.mul(paint)), t.a),
  });
  const sizes = KINDS.map((kind, k) => {
    const box = new Box3();
    for (const part of ['wood', 'leaf'] as const) {
      const g = parts[kind][part];
      g.computeBoundingBox();
      if (g.boundingBox) box.union(g.boundingBox);
      const mesh = new Mesh(g, part === 'wood' ? bark : foliage);
      mesh.frustumCulled = false;
      scene.add(mesh);
      mesh.userData['cell'] = k;
    }
    const half = Math.max(-box.min.x, box.max.x);
    for (const mesh of scene.children)
      if (mesh.userData['cell'] === k) {
        mesh.scale.set(0.98 / (2 * half), 1 / box.max.y, 0.01);
        mesh.position.set(k + 0.5, 0, 0);
      }
    return { wide: 2 * half, tall: box.max.y };
  });
  const camera = new OrthographicCamera(0, KINDS.length, 1, 0, -2, 2);
  renderer.setRenderTarget(target);
  renderer.setClearColor(0x000000, 0);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  return { texture: target.texture, sizes };
}
