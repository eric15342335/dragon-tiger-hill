/** Where people can walk, and how they get past one another. Recast and Detour do the work; this is the game's side of it. */
import { Crowd, type CrowdAgent, importNavMesh, init, NavMeshQuery } from 'recast-navigation';
import type { Vector3 } from 'three/webgpu';

import type { Person } from '../../actors/people/person';
import { attachment } from '../../core/attachment';
import { castWorld, type PhysicsWorld } from '../../core/physics';
import { damp } from '../../logic/math';
import { closed } from '../../world/layout';

export interface Spot {
  x: number;
  y: number;
  z: number;
}
/** The ground around someone, taken as flat but tilted: its height, and how much it rises per metre along x and z. */
export interface Footing extends Spot {
  readonly alongX: number;
  readonly alongZ: number;
}
/** How far someone gets, in metres, before the ground under them is looked at again. */
const PACE = 0.2;
/** What the baked map calls a carriageway away from any crossing. */
export const ROAD_AREA = 1;
export const ROAD_FLAG = 3;
/** How many times further a metre of carriageway seems to someone who would sooner cross at the bars. */
const DREAD = 12;
/** The crowd's filters: one for whoever goes the shortest way, one for people out walking, one for choosing where to. */
export const ANYWHERE = 0;
export const ON_FOOT = 1;
const OFF_ROAD = 2;
const REACH = { x: 2.5, y: 3, z: 2.5 };
const DOWN = { x: 0, y: -1, z: 0 };

export class NavigationFacade {
  private readonly crowd: Crowd;
  private readonly query: NavMeshQuery;

  private constructor(
    mesh: ConstructorParameters<typeof Crowd>[0],
    private readonly world: PhysicsWorld,
  ) {
    this.query = new NavMeshQuery(mesh);
    this.crowd = new Crowd(mesh, { maxAgents: 160, maxAgentRadius: 0.6 });
    this.crowd.getFilter(ON_FOOT).setAreaCost(ROAD_AREA, DREAD);
    // shares no bit with a pavement, which has flag 1 only
    this.crowd.getFilter(OFF_ROAD).excludeFlags = 2;
  }
  static async load(world: PhysicsWorld): Promise<NavigationFacade> {
    const [data] = await Promise.all([attachment('navigation/mesh.bin').then((b) => b.arrayBuffer()), init()]);
    return new NavigationFacade(importNavMesh(new Uint8Array(data)).navMesh, world);
  }

  /** The closest place to stand, or null if there is none within a couple of metres. `paved` leaves out the carriageway. */
  stand(p: Spot, paved = false): Spot | null {
    const filter = paved ? this.crowd.getFilter(OFF_ROAD) : undefined;
    const { success, point } = this.query.findClosestPoint(p, { halfExtents: REACH, ...(filter && { filter }) });
    return success ? point : null;
  }
  /** Whether there is room to stand right there, and not only somewhere near. */
  open(p: Spot): boolean {
    const at = this.stand(p);
    return at !== null && Math.hypot(at.x - p.x, at.z - p.z) < 0.25;
  }
  /** The height of the ground itself. The walking map is only roughly right: on slopes it runs up to 0.7 m above. */
  floor({ x, y, z }: Spot): number {
    const drop = castWorld(this.world, { x, y: y + 1, z }, DOWN, 3);
    // 0 is the inside of something solid
    return drop ? y + 1 - drop : y;
  }
  private readonly footings = new WeakMap<object, Footing & { even: boolean }>();
  /**
   * The ground under someone who is asked about in every frame. On even ground the height follows from the slope until
   * they are a pace further on. Beside a kerb or a step it is measured every time.
   */
  footing(who: object, { x, y, z }: Spot): Footing {
    const known = this.footings.get(who);
    if (known && Math.hypot(x - known.x, z - known.z) < PACE && Math.abs(y - known.y) < 0.9)
      return known.even
        ? { ...known, x, y: known.y + (x - known.x) * known.alongX + (z - known.z) * known.alongZ, z }
        : { ...known, x, y: this.floor({ x, y, z }), z };
    const ground = this.floor({ x, y, z });
    let even = true;
    const rise = (dx: number, dz: number) => {
      const ahead = this.floor({ x: x + dx, y: ground, z: z + dz });
      const behind = this.floor({ x: x - dx, y: ground, z: z - dz });
      const straight = Math.abs(ahead + behind - 2 * ground) < 0.02;
      even &&= straight;
      // a big difference is a step, unless it is a steep bank
      return straight || Math.abs(ahead - behind) < 0.4 ? (ahead - behind) / 0.6 : 0;
    };
    const [alongX, alongZ] = [rise(0.3, 0), rise(0, 0.3)];
    const fresh = { x, y: ground, z, alongX, alongZ, even };
    this.footings.set(who, fresh);
    return fresh;
  }
  /**
   * Moves a body to where its walker is now, with the feet on the ground. A slope is followed exactly, at any speed: only
   * a kerb or a step takes a moment.
   */
  walk(person: Person, to: Spot, dt: number) {
    const { position } = person.root;
    const { y, alongX, alongZ } = this.footing(person, to);
    const [dx, dz] = [to.x - position.x, to.z - position.z];
    const near = Math.hypot(dx, dz) < 1;
    position.set(to.x, near ? damp(position.y + dx * alongX + dz * alongZ, y, 14, dt) : y, to.z);
  }
  /** The closest place to stand however far off it is, for getting someone out of a hole. */
  rescue(p: Spot): Spot | null {
    for (const x of [6, 15, 40]) {
      const { success, point } = this.query.findClosestPoint(p, { halfExtents: { x, y: 25, z: x } });
      if (success) return point;
    }
    return null;
  }
  /** Somewhere reachable within `radius` metres. Detour may answer with a spot further off, so it is asked again. */
  wander(p: Spot, radius: number, paved = false): Spot | null {
    const filter = paved ? this.crowd.getFilter(OFF_ROAD) : undefined;
    for (let tries = 0; tries < 6; tries++) {
      const { success, randomPoint: q } = this.query.findRandomPointAroundCircle(p, radius, {
        halfExtents: REACH,
        ...(filter && { filter }),
      });
      if (success && Math.hypot(q.x - p.x, q.z - p.z) <= radius && closed(q.x, q.z) < -1) return q;
    }
    const near = this.stand(p);
    return near && closed(near.x, near.z) < -1 ? near : null;
  }
  /** The corners to turn on the way from one place to another, or an empty list. */
  path(from: Spot, to: Spot): Spot[] {
    const { success, path } = this.query.computePath(from, to, { halfExtents: REACH });
    return success ? path : [];
  }
  /** Whether there is a way on foot from one place to another, no longer than `most` metres. */
  reaches(from: Spot, to: Spot, most = Infinity): boolean {
    const way = this.path(from, to);
    const end = way.at(-1);
    const far = way.slice(1).reduce((sum, q, i) => sum + Math.hypot(q.x - way[i].x, q.z - way[i].z), 0);
    // a road straight below a bridge is not the end of the way to it
    return (
      end !== undefined && far <= most && Math.hypot(end.x - to.x, end.z - to.z) < 2.5 && Math.abs(end.y - to.y) < 3
    );
  }
  enter(p: Spot, speed: number, radius = 0.34, filter = ANYWHERE): CrowdAgent | null {
    const at = this.stand(p);
    return at
      ? this.crowd.addAgent(at, {
          radius,
          height: 1.8,
          maxAcceleration: 7,
          maxSpeed: speed,
          collisionQueryRange: 4,
          pathOptimizationRange: 14,
          separationWeight: 1.1,
          queryFilterType: filter,
        })
      : null;
  }
  leave(agent: CrowdAgent) {
    this.crowd.removeAgent(agent);
  }
  update(dt: number) {
    this.crowd.update(dt);
  }
  /** Lets the crowd know about the player, so that people step around them. */
  shadow(agent: CrowdAgent | null, p: Vector3): CrowdAgent | null {
    const at = this.stand(p);
    if (!at) {
      if (agent) this.leave(agent);
      return null;
    }
    if (!agent) return this.enter(p, 0.01, 0.45);
    agent.teleport(at);
    return agent;
  }
}
