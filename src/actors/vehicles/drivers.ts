/** Somebody at the wheel of every car that one can see into and on every scooter, drawn together with the people on the street. */
import type { Vector3 } from 'three/webgpu';

import type { PedestrianBatch } from '../people/pedestrian-batch';
import { type CharacterFlyweight, CROWD, OFFICERS, Person } from '../people/person';
import type { Vehicle } from './vehicle';

export class Drivers {
  private readonly crowd: readonly Person[];
  private readonly officers: readonly Person[];
  private readonly riders: readonly Person[];

  constructor(cast: ReadonlyMap<string, CharacterFlyweight>) {
    // they sit still, so everybody with the same face can share one body, which is moved from car to car while drawing
    const seated = (names: readonly string[], clip: 'drive' | 'ride') =>
      names.flatMap((name) => {
        const look = cast.get(name);
        if (!look) return [];
        const person = new Person(look);
        person.play(clip, 1, 0);
        person.update(0);
        return person;
      });
    [this.crowd, this.officers, this.riders] = [
      seated(CROWD, 'drive'),
      seated(OFFICERS, 'drive'),
      seated(CROWD, 'ride'),
    ];
  }

  /** `own` is the car that the player sits in. */
  show(cars: readonly Vehicle[], own: Vehicle | null, eye: Vector3, share: number, batch: PedestrianBatch) {
    for (const car of cars) {
      // the windows of the others are painted on
      const rides = car.kind === 'scooter';
      const open = car.mesh.visible && (rides || car.mesh.children.some((pane) => pane.visible));
      if (!open || !car.occupied || car === own) continue;
      const looks = rides ? this.riders : car.kind === 'patrol' ? this.officers : this.crowd;
      // by its plate, so that a car keeps its driver
      const person = looks[car.plateIndex % looks.length];
      person.seen(car.position.distanceTo(eye), share, false);
      car.carry(person.root);
      person.root.updateMatrixWorld(true);
      batch.add(person);
    }
  }
}
