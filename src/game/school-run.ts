import { Group, Mesh, type Material, type PerspectiveCamera, Vector3 } from 'three/webgpu';

import { Person, type CharacterFlyweight } from '../actors/people/person';
import { SchoolOx } from '../actors/people/school-ox';
import { GeometryBuilder, hex, MOVING, type Style } from '../core/geometry/geometry-builder';
import { PaperChase } from './paper-chase';

const ink = (color: string): Style => ({ mat: 'body', c: hex(color), a: [0.75, 0, 0.38, 0] });
function drawing(material: Material) {
  const k = new GeometryBuilder(0);
  k.box(ink('#ffb329'), 0, -0.56, 0, 0.04, 1.12, 0.86);
  k.box(ink('#fff6d8'), -0.026, -0.5, 0, 0.02, 1, 0.74);
  const blue = ink('#164572');
  k.box(blue, -0.04, 0.31, -0.1, 0.02, 0.09, 0.4);
  for (const s of [-1, 1]) {
    k.box(blue, -0.04, -0.3, s * 0.24, 0.02, 0.49, 0.034);
    k.box(blue, -0.04, s * 0.23 - 0.07, 0, 0.02, 0.034, 0.5);
  }
  k.box(blue, -0.04, -0.3, -0.07, 0.02, 0.3, 0.034);
  const mesh = new Mesh(k.geo('body', 0, 0).build(), material);
  mesh.layers.enable(MOVING);
  mesh.castShadow = true;
  return mesh;
}

/** A title-screen detour. Keep the cast and clock separate from Kit's saved chapter. */
export class SchoolRun {
  readonly group = new Group();
  readonly ox: SchoolOx;
  readonly dot: Person;
  readonly kit: Person;
  readonly page: Mesh;
  private readonly eye = new Vector3();
  course = new PaperChase();
  turn = 0;
  started = false;
  constructor(material: Material, kit: CharacterFlyweight, dot: CharacterFlyweight) {
    this.ox = new SchoolOx(material);
    this.dot = new Person(dot);
    this.kit = new Person(kit);
    this.page = drawing(material);
    this.group.add(this.ox.root, this.dot.root, this.kit.root, this.page);
    this.dot.root.position.set(34, 56.07, 45);
    this.dot.root.rotation.y = -Math.PI / 2;
    this.dot.play('talkF');
    this.kit.play('ride', 1, 0);
  }
  begin() {
    this.reset();
    this.started = true;
  }
  steer(d: number) {
    this.turn = d;
  }
  reset() {
    this.course = new PaperChase();
    this.started = false;
    this.turn = 0;
    this.group.visible = true;
  }
  update(dt: number, camera: PerspectiveCamera, x: number, y: number) {
    const { course: c, ox, kit, page } = this;
    if (this.started) c.advance(dt, this.turn || x, -y);
    const running = this.started && !c.done;
    const yaw = Math.PI / 2 - Math.atan2(c.sideways, Math.max(2, c.speed));
    ox.root.position.set(c.x, 56.07, c.z);
    ox.root.rotation.y = yaw;
    const saddle = ox.update(dt, running ? Math.hypot(c.speed, c.sideways) : 0);
    kit.root.position.set(0, saddle, -0.2).applyQuaternion(ox.root.quaternion).add(ox.root.position);
    kit.root.quaternion.copy(ox.root.quaternion);
    kit.update(dt);
    ox.straddle(kit.bones);
    this.dot.update(dt);
    page.visible = c.index < 3;
    page.position.set(c.target.x, 57.4 + 0.17 * Math.sin(c.elapsed * 4), c.target.z);
    page.rotation.set(Math.sin(c.elapsed * 3) * 0.28, Math.sin(c.elapsed * 2) * 0.4, -0.12);
    // A side view at the start and finish shows the saddle, then follow the run from behind.
    const side = running ? 0.85 : c.index === 4 ? 5.6 : 4.6;
    this.eye.set(c.x + (running ? -5.4 : 1.8), running ? 59.15 : 57.65, c.z + side);
    camera.position.lerp(this.eye, 1 - Math.exp(-dt * 6));
    camera.fov = 55;
    camera.updateProjectionMatrix();
    camera.lookAt(c.x + (running ? 2.1 : c.index === 4 ? -0.88 : -1.32), 57.3, c.z);
    camera.updateMatrixWorld();
  }
}
