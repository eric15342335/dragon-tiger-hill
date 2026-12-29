import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  type Arms,
  blastHuman,
  blastVehicle,
  damage,
  dry,
  fallBack,
  GRAZE,
  GUNS,
  isThrowable,
  KICK,
  lob,
  lean,
  ORDER,
  pull,
  recoil,
  reload,
  room,
  rocketDrop,
  rounds,
  RPG,
  settle,
  spread,
  steady,
  stray,
  strike,
  swap,
  take,
  THROWABLES,
  threat,
  tracer,
  UMBRELLA,
  UNARMED,
} from '../../src/logic/arms';

const pistol = take(UNARMED, 'pistol', 30);
const both = take(pistol, 'smg', 40);
const total = (a: Arms) => [...Object.values(a.loaded), ...Object.values(a.spare)].reduce((n, count) => n + count, 0);
const level = (y: number) => ({ x: 0, y, z: 0, dx: 0, dy: 0, dz: 1 });

describe('picking up guns', () => {
  it('loads a new gun first and pockets the rest', () => {
    expect(pistol).toMatchObject({ held: 'pistol', loaded: { pistol: 12 }, spare: { pistol: 18 } });
    expect(take(UNARMED, 'shotgun', 4)).toMatchObject({ loaded: { shotgun: 4 }, spare: { shotgun: 0 } });
  });
  it('adds to the pockets when you own the gun already, up to what they hold', () => {
    expect(take(pistol, 'pistol', 10)).toMatchObject({ loaded: { pistol: 12 }, spare: { pistol: 28 } });
    expect(take(pistol, 'pistol', 9999).spare.pistol).toBe(96);
  });
  it.each(THROWABLES)('fills an emptied pocket of %s as full as a new one', (gun) => {
    const full = take(UNARMED, gun, 99);
    let a = full;
    while (rounds(a, gun)) a = { ...(lob(a, gun) ?? a), wait: 0 };
    expect(rounds(take(a, gun, 99), gun)).toBe(rounds(full, gun));
  });
  it('keeps the gun in your hand', () => {
    expect(both).toMatchObject({ held: 'pistol', loaded: { pistol: 12, smg: 30 }, spare: { smg: 10 } });
  });
});

describe('swapping', () => {
  it('goes through what you own, then the umbrella and empty hands, then round again', () => {
    const seen = [1, 2, 3, 4].reduce<Arms[]>((list) => [...list, swap(list[list.length - 1])], [both]);
    expect(seen.map((a) => a.held)).toEqual(['pistol', 'smg', 'umbrella', null, 'pistol']);
    expect(seen[1].wait).toBeCloseTo(0.25);
  });
  it('is no way round the wait after a shot', () => {
    const fired = pull(take(UNARMED, 'sniper', 10), true).arms;
    const back = swap(swap(swap(fired)));
    expect(back.held).toBe('sniper');
    expect(pull(settle(back, 0.3), true).result).toBe('wait');
  });
  it('drops a reload that was under way', () => {
    expect(swap({ ...both, reloading: 1 }).reloading).toBe(0);
    expect(swap(UNARMED).held).toBe('umbrella');
    expect(swap(swap(UNARMED)).held).toBeNull();
  });
});

describe('reloading', () => {
  const low: Arms = { ...pistol, loaded: { pistol: 2 } };
  it('needs a gun, room in the magazine and rounds to put there', () => {
    expect(reload(UNARMED)).toBe(UNARMED);
    expect(reload(pistol)).toBe(pistol);
    const bare: Arms = { ...low, spare: { pistol: 0 } };
    expect(reload(bare)).toBe(bare);
    const busy: Arms = { ...low, reloading: 0.5 };
    expect(reload(busy)).toBe(busy);
    expect(reload(low).reloading).toBe(GUNS.pistol.reload);
  });
  it('moves rounds across only when the time is up', () => {
    const going = settle(reload(low), 1);
    expect(going).toMatchObject({ loaded: { pistol: 2 }, spare: { pistol: 18 } });
    expect(going.reloading).toBeCloseTo(0.35);
    expect(settle(going, 0.36)).toMatchObject({ reloading: 0, loaded: { pistol: 12 }, spare: { pistol: 8 } });
  });
  it('takes what there is when the pockets are nearly empty', () => {
    const last = settle(reload({ ...low, spare: { pistol: 3 } }), 9);
    expect(last).toMatchObject({ loaded: { pistol: 5 }, spare: { pistol: 0 } });
  });
  it('never makes or loses a round', async () => {
    const move = fc.constantFrom('reload', 'swap', 'wait', 'fire');
    await fc.assert(
      fc.property(fc.array(move, { maxLength: 80 }), (moves) => {
        let [arms, fired] = [both, 0];
        for (const m of moves) {
          if (m === 'reload') arms = reload(arms);
          else if (m === 'swap') arms = swap(arms);
          else if (m === 'wait') arms = settle(arms, 0.7);
          else {
            const shot = pull(arms, true);
            if (shot.result === 'fire') fired += 1;
            ({ arms } = shot);
          }
        }
        return total(arms) + fired === total(both);
      }),
    );
  });
});

describe('Tec-9', () => {
  it('fires one round per tap, at most 500 times a minute', () => {
    const shot = pull(take(UNARMED, 'tec9', 36), true);
    expect(shot.result).toBe('fire');
    expect(shot.arms).toMatchObject({ loaded: { tec9: 17 }, wait: 60 / 500 });
    expect(pull(settle(shot.arms, 0.119), true).result).toBe('wait');
    expect(pull(settle(shot.arms, 1), false).result).toBe('wait');
    expect(pull(settle(shot.arms, 0.12), true).arms.loaded.tec9).toBe(16);
  });
  it('hits for 20 and shoots less accurately than a rifle', () => {
    expect(GUNS.tec9.pellets).toBe(1);
    expect(damage('tec9', 10, false)).toBe(25);
    for (const aiming of [true, false])
      for (const kick of [0, 1]) {
        const how = { aiming, kick, speed: 0 };
        expect(spread('tec9', how)).toBeGreaterThan(spread('rifle', how));
      }
  });
  it('takes its reload time to refill its own magazine from the shared pistol reserve', () => {
    const guns = swap(take(pistol, 'tec9', 18));
    const loading = reload({ ...guns, loaded: { pistol: 9, tec9: 2 } });
    expect(loading.reloading).toBe(GUNS.tec9.reload);
    expect(settle(loading, GUNS.tec9.reload - 0.01).loaded.tec9).toBe(2);
    const full = settle(loading, GUNS.tec9.reload);
    expect(full.loaded).toEqual({ pistol: 9, tec9: 18 });
    expect(full.spare).toEqual({ pistol: 2 });
    expect(rounds(full, 'tec9')).toBe(20);
    expect(room(full, 'tec9')).toBe(room(full, 'pistol'));
    const last = settle(reload({ ...full, held: 'pistol' }), 2);
    expect(last.loaded).toEqual({ pistol: 11, tec9: 18 });
    expect(rounds(last, 'tec9')).toBe(18);
  });
});

describe('the trigger', () => {
  it('fires, kicks and waits before the next shot', () => {
    const { arms, result } = pull(pistol, true);
    expect(result).toBe('fire');
    expect(arms).toMatchObject({ loaded: { pistol: 11 }, wait: 0.2, kick: 0.3 });
    expect(pull(arms, true).result).toBe('wait');
    expect(pull(settle(arms, 0.2), true).result).toBe('fire');
  });
  it('fires again while held only if the gun is automatic', () => {
    expect(pull(pistol, false).result).toBe('wait');
    const smg = pull({ ...both, held: 'smg' }, false);
    expect(smg.result).toBe('fire');
    expect(smg.arms.kick).toBeCloseTo(GUNS.smg.bloom);
  });
  it('clicks when empty, and does nothing with no gun or in the middle of a reload', () => {
    const empty = pull({ ...pistol, loaded: { pistol: 0 } }, true);
    expect(empty.result).toBe('empty');
    expect(empty.arms.wait).toBeCloseTo(0.25);
    expect(pull(UNARMED, true).result).toBe('wait');
    expect(pull({ ...pistol, reloading: 0.1 }, true).result).toBe('wait');
  });
  it('settles between shots', () => {
    expect(settle({ ...pistol, kick: 1 }, 0.25).kick).toBeCloseTo(0.35);
    expect(settle({ ...pistol, kick: 0.1, wait: 0.1 }, 1)).toMatchObject({ kick: 0, wait: 0 });
  });
});

describe('where shots go', () => {
  it('an SMG sprays better on the run than aimed from afar, and a rifle the other way round', () => {
    const run = { aiming: false, speed: 6, kick: 1 };
    const wide = (gun: 'smg' | 'rifle', how: typeof run) => spread(gun, how) / GUNS[gun].spread;
    expect(wide('smg', run)).toBeLessThan(wide('rifle', run) * 0.85);
    expect(wide('smg', { aiming: true, speed: 0, kick: 0 })).toBeCloseTo(0.46);
    expect(wide('rifle', { aiming: true, speed: 0, kick: 0 })).toBeCloseTo(0.34);
  });
  it('spread tightens when aiming and opens up when moving or firing fast', () => {
    const still = { aiming: true, speed: 0, kick: 0 };
    expect(spread('pistol', still)).toBeCloseTo(0.0048);
    expect(spread('pistol', { ...still, aiming: false })).toBeCloseTo(0.0144);
    expect(spread('pistol', { ...still, speed: 5 })).toBeCloseTo(0.0048 * 1.5);
    expect(spread('pistol', { ...still, kick: 0.5 })).toBeCloseTo(0.0048 * 1.7);
  });
  it('the sniper rifle is fine through the scope, wild from the hip, and stops a man with one shot', () => {
    const still = { aiming: true, speed: 0, kick: 0 };
    expect(spread('sniper', still)).toBeCloseTo(0.0004);
    expect(spread('sniper', { ...still, aiming: false })).toBeGreaterThan(spread('smg', { ...still, aiming: false }));
    expect(damage('sniper', 130, false)).toBeGreaterThanOrEqual(100);
    expect(damage('sniper', 250, true)).toBeGreaterThanOrEqual(100);
  });
  it('damage holds to half the range, then fades to under a third', () => {
    expect(damage('pistol', 45, false)).toBe(34);
    expect(damage('pistol', 67.5, false)).toBeCloseTo(34 * 0.65);
    expect(damage('pistol', 500, false)).toBeCloseTo(34 * 0.3);
  });
  it('a bullet in the head kills with any gun, from any distance', () => {
    for (const gun of ['pistol', 'tec9', 'smg', 'shotgun', 'rifle', 'sniper'] as const)
      for (const far of [1, 40, 400]) expect(damage(gun, far, true)).toBe(Infinity);
  });
  it('gunmen miss more when you are far off, moving, newly seen or behind cover', () => {
    const easy = { distance: 6, speed: 0, seconds: 3, skill: 0.5, exposed: 1 };
    expect(threat(easy)).toBeCloseTo((1.05 - 6 / 46) * 0.5);
    expect(threat({ ...easy, distance: 30 })).toBeLessThan(threat(easy) * 0.5);
    expect(threat({ ...easy, speed: 6 })).toBeCloseTo(threat(easy) / 2.8);
    expect(threat({ ...easy, seconds: 1.9 })).toBeCloseTo(threat(easy) / 2);
    expect(threat({ ...easy, exposed: 1 / 3 })).toBeCloseTo(threat(easy) / 3);
    expect(threat({ ...easy, distance: 60 })).toBe(0);
    expect(threat({ ...easy, distance: 0, skill: 9 })).toBe(0.6);
  });
  it('gunmen never hit with the shots they fire before they have settled', () => {
    expect(threat({ distance: 2, speed: 0, seconds: 0.9, skill: 1, exposed: 1 })).toBe(0);
  });
  it('a miss passes beside you from whatever side it is fired', async () => {
    const angle = fc.double({ min: 0, max: 6.28, noNaN: true });
    const side = fc.double({ min: 0.5, max: 1.5, noNaN: true });
    await fc.assert(
      fc.property(angle, fc.double({ min: 2, max: 60, noNaN: true }), side, fc.boolean(), (a, far, off, left) => {
        const from = { x: Math.sin(a) * far, y: 1.4, z: Math.cos(a) * far };
        const past = stray(from, { x: 0, y: 1.1, z: 0 }, left ? -off : off, 0.2);
        const [dx, dy, dz] = [past.x - from.x, past.y - from.y, past.z - from.z];
        const long = Math.hypot(dx, dy, dz);
        const line = { ...from, dx: dx / long, dy: dy / long, dz: dz / long };
        const near = (dx * -from.x + dz * -from.z) / Math.hypot(dx, dz);
        return (
          strike(line, { x: 0, y: 0, z: 0, height: 1.8, radius: 0.36 }, 99) === null &&
          Math.sqrt(Math.max(0, far * far - near * near)) < 1.6
        );
      }),
    );
    expect(stray({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 9 }, 0.5, 0.2)).toEqual({ x: 0.5, y: 1.2, z: 9 });
    expect(stray({ x: 0, y: 1, z: 0 }, { x: 0, y: 1, z: 0 }, 0.5, 0)).toEqual({ x: 0, y: 1, z: 0 });
  });
});

describe('tracers', () => {
  it('are short, fly, and end where the shot lands', () => {
    expect(tracer(0.01, 30)).toEqual({ tail: 0, head: 2.6 });
    const flying = tracer(0.05, 30);
    expect(flying?.head).toBeCloseTo(13);
    expect(flying?.tail).toBeCloseTo(9.8);
    expect(tracer(0.12, 30)?.head).toBe(30);
    expect(tracer(0.13, 30)).toBeNull();
  });
});

describe('help with aiming', () => {
  const man = { x: 0, y: 10, z: 20, height: 2, radius: 0.4 };
  it('bends a near miss onto the person, at the height you point at', () => {
    expect(lean({ ...level(11), x: 0.9 }, man, 0.04)).toEqual({ x: 0, y: 11, z: 20, off: 0.9 });
    expect(lean({ ...level(11.8), x: 0.2 }, man, 0.04)?.y).toBe(11.8);
    expect(lean(level(12.5), man, 0.04)?.y).toBeCloseTo(11.9);
  });
  it('leaves anything wider, higher, lower or behind you alone', () => {
    expect(lean({ ...level(11), x: 1.3 }, man, 0.04)).toBeNull();
    expect(lean(level(12.8), man, 0.04)).toBeNull();
    expect(lean(level(9.4), man, 0.04)).toBeNull();
    expect(lean({ ...level(11), z: 30 }, man, 0.04)).toBeNull();
    expect(lean({ x: 0, y: 0, z: 20, dx: 0, dy: 1, dz: 0 }, man, 0.04)).toBeNull();
  });
  it('slows the view while aiming, and more on a target', () => {
    expect([steady(false, false), steady(false, true), steady(true, false)]).toEqual([1, 1, 0.65]);
    expect(steady(true, true)).toBeCloseTo(0.455);
  });
});

describe('hitting someone', () => {
  const man = { x: 0, y: 10, z: 10, height: 1.8, radius: 0.4 };
  it('stops at the near side of the body', () => {
    expect(strike(level(11), man, 50)?.distance).toBeCloseTo(9.6);
    expect(strike(level(11), man, 50)?.head).toBe(false);
  });
  it('knows a head from a chest, and misses over the top and under the feet', () => {
    expect(strike(level(11.7), man, 50)?.head).toBe(true);
    expect(strike(level(11.5), man, 50)?.head).toBe(false);
    expect(strike(level(11.9), man, 50)).toBeNull();
    expect(strike(level(9.9), man, 50)).toBeNull();
  });
  it('misses to the side, behind the gun and out of range', () => {
    expect(strike({ ...level(11), x: 0.5 }, man, 50)).toBeNull();
    expect(strike({ ...level(11), x: 0.3 }, man, 50)).not.toBeNull();
    expect(strike({ ...level(11), z: 20 }, man, 50)).toBeNull();
    expect(strike(level(11), man, 9)).toBeNull();
  });
  it('allows for a shot that climbs, and ignores one straight up', () => {
    const up = { x: 0, y: 10, z: 0, dx: 0, dy: 0.1, dz: Math.sqrt(0.99) };
    expect(strike(up, man, 50)?.head).toBe(false);
    expect(strike({ ...up, y: 11 }, man, 50)).toBeNull();
    expect(strike({ x: 0, y: 0, z: 10, dx: 0, dy: 1, dz: 0 }, man, 50)).toBeNull();
  });
  it('never reports a distance below zero from inside the body', () => {
    expect(strike({ ...level(11), z: 9.8 }, man, 50)?.distance).toBe(0);
  });
});

const blows = (health: number, pain: number) => Math.ceil(health / pain);

describe('close combat', () => {
  it('takes four to six kicks to kill a bystander, and more for a gunman and his boss', () => {
    expect([60, 100, 420].map((health) => blows(health, KICK.pain))).toEqual([4, 7, 28]);
  });
  it('takes two or three blows of the umbrella, which beats kicking and loses to a pistol', () => {
    expect([60, 100, 420].map((health) => blows(health, UMBRELLA.pain))).toEqual([2, 3, 13]);
    expect(UMBRELLA.reach).toBeGreaterThan(KICK.reach);
    expect(UMBRELLA.pain / UMBRELLA.interval).toBeLessThan(GUNS.pistol.damage / GUNS.pistol.interval);
    expect(UMBRELLA.lands).toBeLessThan(UMBRELLA.interval);
  });
  it('never shoots, loads or runs out of umbrella', () => {
    const held: Arms = { ...both, held: 'umbrella' };
    expect(pull(held, true)).toEqual({ arms: held, result: 'wait' });
    expect(reload(held)).toBe(held);
    expect(settle({ ...held, reloading: 1 }, 2).loaded).toEqual(held.loaded);
    expect(fallBack(held, held)).toBe(held);
    expect(dry(held)).toBe(false);
  });
});

describe('running out', () => {
  const spent: Arms = { ...both, loaded: { pistol: 0, smg: 0 }, spare: { pistol: 0, smg: 0 } };
  it('counts loaded and spare rounds', () => {
    expect([rounds(both, 'pistol'), rounds(both, 'smg'), rounds(both, 'rifle')]).toEqual([30, 40, 0]);
  });
  it('is only dry when a gun is owned and none has a round', () => {
    expect([dry(spent), dry(UNARMED), dry(both)]).toEqual([true, false, false]);
    expect(dry({ ...spent, spare: { pistol: 1 } })).toBe(false);
  });
  it('draws the next gun with rounds, going round, and only when it has to', () => {
    const all = take(take(both, 'shotgun', 9), 'rifle', 9);
    const without = (gun: 'pistol' | 'shotgun' | 'rifle'): Arms => ({
      ...all,
      held: gun,
      reloading: 1,
      loaded: { ...all.loaded, [gun]: 0 },
      spare: { ...all.spare, [gun]: 0 },
    });
    const drew = (gun: 'pistol' | 'shotgun' | 'rifle') => fallBack({ ...all, held: gun }, without(gun));
    expect(drew('shotgun')).toMatchObject({ held: 'rifle', reloading: 0, wait: 0.25 });
    expect(drew('rifle').held).toBe('pistol');
    expect(drew('pistol').held).toBe('smg');
    expect(fallBack(both, both)).toBe(both);
    expect(fallBack(both, spent)).toMatchObject({ held: 'umbrella', reloading: 0 });
    expect(fallBack(UNARMED, UNARMED)).toBe(UNARMED);
  });
  it('leaves an empty gun in your hand when you pick it on purpose', () => {
    const picked = swap({ ...both, loaded: { pistol: 12, smg: 0 }, spare: { pistol: 18, smg: 0 } });
    expect(picked.held).toBe('smg');
    expect(fallBack(picked, picked).held).toBe('smg');
  });
  it('brings out the gun that gets rounds while the one you hold is empty', () => {
    const empty: Arms = { ...spent, held: 'smg' };
    expect(take(empty, 'pistol', 12)).toMatchObject({ held: 'pistol', spare: { pistol: 12 } });
    expect(take(empty, 'rifle', 24).held).toBe('rifle');
    expect(take(empty, 'grenade', 2).held).toBe('smg');
    expect(take({ ...spent, held: 'umbrella' }, 'pistol', 12).held).toBe('pistol');
    expect(take({ ...both, held: 'umbrella' }, 'pistol', 12).held).toBe('umbrella');
    expect(take({ ...both, held: 'smg' }, 'pistol', 12).held).toBe('smg');
  });
});

describe('grenades', () => {
  it('are thrown from the pocket without being drawn, and never drawn by themselves', () => {
    const armed = take(take(UNARMED, 'pistol', 0), 'grenade', 2);
    const after = lob(armed);
    expect(after && rounds(after, 'grenade')).toBe(1);
    expect(after?.held).toBe('pistol');
    expect(lob(UNARMED)).toBeNull();
    expect(fallBack(armed, armed).held).toBe('pistol');
    expect(dry(armed)).toBe(true);
  });
});

describe('throwables', () => {
  it('list all throwables, keeping the two canisters out of the drawn order', () => {
    expect(GUNS.smoke).toMatchObject({
      damage: 0,
      pellets: 0,
      interval: 1,
      magazine: 1,
      reload: 0.6,
      spread: 0,
      range: 30,
      auto: false,
      bloom: 0,
      climb: 0,
    });
    expect([...THROWABLES]).toEqual(['grenade', 'smoke', 'flashbang', 'claypot']);
    expect(THROWABLES.every((gun) => isThrowable(gun))).toBe(true);
    expect(isThrowable('smoke')).toBe(true);
    expect(isThrowable('grenade')).toBe(true);
    expect(isThrowable('claypot')).toBe(true);
    expect(isThrowable('pistol')).toBe(false);
    expect(ORDER).not.toContain('smoke');
    expect(ORDER).not.toContain('flashbang');
    expect(ORDER).not.toContain('claypot');
    expect(GRAZE.flashbang).toBe(0);
    expect(GRAZE.smoke).toBe(0);
    expect(GRAZE.claypot).toBe(0);
  });
  it('never draws a throwable, even into empty hands, but still draws a firearm', () => {
    expect(take(UNARMED, 'smoke', 2)).toMatchObject({ held: null, loaded: { smoke: 1 }, spare: { smoke: 1 } });
    expect(take(UNARMED, 'grenade', 2)).toMatchObject({ held: null, loaded: { grenade: 1 }, spare: { grenade: 1 } });
    expect(take(take(UNARMED, 'pistol', 0), 'smoke', 2)).toMatchObject({ held: 'pistol', loaded: { pistol: 0 } });
    // a firearm picked up when the hand is empty is still drawn
    expect(take(take(UNARMED, 'smoke', 2), 'pistol', 6).held).toBe('pistol');
    expect(take(take(take(UNARMED, 'pistol', 0), 'smoke', 2), 'smg', 30).held).toBe('smg');
  });
  it('throws a flashbang without spending other ordnance or switching guns', () => {
    const armed = take(take(take(take(UNARMED, 'pistol', 12), 'grenade', 1), 'smoke', 2), 'flashbang', 1);
    const thrown = lob(armed, 'flashbang');
    expect(thrown).toMatchObject({ held: 'pistol', loaded: { pistol: 12, flashbang: 0, grenade: 1, smoke: 1 } });
    expect(thrown && lob(settle(thrown, 1), 'flashbang')).toBeNull();
  });
  it('throws takeaway clay pot rice independently with its own pocket of eight', () => {
    const armed = take(take(take(UNARMED, 'pistol', 12), 'grenade', 1), 'claypot', 2);
    expect(room(armed, 'claypot')).toBe(7);
    expect(room(take(armed, 'claypot', 7), 'claypot')).toBe(0);
    const thrown = lob(armed, 'claypot');
    expect(thrown).toMatchObject({
      held: 'pistol',
      loaded: { pistol: 12, grenade: 1, claypot: 1 },
      spare: { claypot: 0 },
    });
    expect(thrown && rounds(thrown, 'claypot')).toBe(1);
    expect(thrown && rounds(thrown, 'grenade')).toBe(1);
    expect(thrown && lob(thrown, 'claypot')).toBeNull();
  });
  it('keeps smoke and grenades in separate pockets, and lobs each separately', () => {
    const armed = take(take(take(UNARMED, 'pistol', 24), 'grenade', 2), 'smoke', 2);
    const thrown = lob(armed, 'smoke');
    if (thrown === null) throw new Error('expected the first smoke grenade to be thrown');
    expect(rounds(thrown, 'smoke')).toBe(1);
    expect(rounds(thrown, 'grenade')).toBe(2);
    expect(thrown).toMatchObject({ held: 'pistol', wait: GUNS.smoke.interval, spare: { smoke: 0, grenade: 1 } });
    // the hand is busy until the throw is over
    expect(lob(thrown, 'smoke')).toBeNull();
    const second = lob(settle(thrown, GUNS.smoke.interval), 'smoke');
    if (second === null) throw new Error('expected the second smoke grenade to be thrown');
    expect(second).toMatchObject({ loaded: { smoke: 0 }, spare: { smoke: 0 } });
    expect(rounds(second, 'grenade')).toBe(2);
    // nothing left in the smoke pocket, and the default is still a grenade
    const rested = settle(second, GUNS.smoke.interval);
    expect(lob(rested, 'smoke')).toBeNull();
    const grenade = lob(rested);
    if (grenade === null) throw new Error('expected a grenade to be thrown by default');
    expect(rounds(grenade, 'grenade')).toBe(1);
    expect(rounds(grenade, 'smoke')).toBe(0);
    // smoke has its own pocket of eight, like grenades
    expect(room(armed, 'smoke')).toBe(7);
    expect(room(take(armed, 'smoke', 6), 'smoke')).toBe(1);
    expect(room(take(armed, 'smoke', 7), 'smoke')).toBe(0);
    expect(rounds(thrown, 'grenade')).toBe(2);
  });
  it('keeps throwables out of swapping, dry and the firearm fallback', () => {
    const armed = take(take(UNARMED, 'pistol', 24), 'smoke', 8);
    const seen: (string | null)[] = [];
    let a = armed;
    for (let i = 0; i < 8; i++) {
      a = swap(a);
      seen.push(a.held);
    }
    expect(seen).toEqual(['umbrella', null, 'pistol', 'umbrella', null, 'pistol', 'umbrella', null]);
    expect(seen).not.toContain('smoke');
    expect(dry(take(UNARMED, 'smoke', 2))).toBe(false);
    expect(dry(take(take(UNARMED, 'smoke', 2), 'grenade', 2))).toBe(false);
    expect(dry(take(take(UNARMED, 'pistol', 0), 'smoke', 2))).toBe(true);
    // only smoke is left, so the hand falls back to the umbrella rather than smoke
    const started = take(take(UNARMED, 'pistol', 1), 'smoke', 4);
    const emptyPistol: Arms = {
      ...started,
      loaded: { ...started.loaded, pistol: 0 },
      spare: { ...started.spare, pistol: 0 },
    };
    expect(fallBack(started, emptyPistol)).toMatchObject({ held: 'umbrella', reloading: 0 });
    // and smoke is never picked ahead of a firearm that still has rounds
    const withSmg = { ...take(take(emptyPistol, 'smg', 30), 'smoke', 1), held: 'pistol' as const };
    expect(fallBack(started, withSmg).held).toBe('smg');
  });
});

/** How wide the cone is after holding the trigger, or tapping three times and pausing, for a while. */
const wild = (gun: 'smg' | 'rifle', shots: number) => {
  let a: Arms = take(UNARMED, gun, GUNS[gun].magazine);
  let cone = 0;
  for (let i = 0; i < shots; i++) {
    cone = spread(gun, { aiming: true, speed: 0, kick: a.kick });
    a = settle(pull(a, true).arms, GUNS[gun].interval);
  }
  return cone;
};
describe('recoil', () => {
  it('makes a long burst from an automatic far wider than a short one', () => {
    for (const gun of ['smg', 'rifle'] as const) expect(wild(gun, 20)).toBeGreaterThan(wild(gun, 3) * 2);
  });
  it('throws the view up, less when aiming', () => {
    const hip = recoil('rifle', { aiming: false, kick: 0.5 }, 1);
    expect(hip.up).toBeCloseTo(GUNS.rifle.climb * 1.5);
    expect(recoil('rifle', { aiming: false, kick: 0.5 }, -0.5).side).toBeCloseTo(GUNS.rifle.climb * 1.5 * -0.3);
    expect(hip.up).toBeGreaterThan(recoil('rifle', { aiming: true, kick: 0.5 }, 1).up);
    expect(hip.side).toBeGreaterThan(0);
  });
});

describe('the edges of a body', () => {
  const man = { x: 5, y: 10, z: -7, height: 1.8, radius: 0.4 };
  /** A level shot from `far` metres away on the bearing `a`, straight at him. */
  const at = (a: number, far: number) => ({
    x: man.x + Math.sin(a) * far,
    y: 11,
    z: man.z + Math.cos(a) * far,
    dx: -Math.sin(a),
    dy: 0,
    dz: -Math.cos(a),
  });
  it('is hit on its near side, and leant onto, from any bearing', async () => {
    const bearing = fc.double({ min: 0, max: 6.28, noNaN: true });
    await fc.assert(
      fc.property(bearing, fc.double({ min: 2, max: 60, noNaN: true }), (a, far) => {
        const shot = strike(at(a, far), man, 99);
        const aim = lean(at(a, far), man, 0.04);
        expect(shot?.distance).toBeCloseTo(far - man.radius);
        expect([aim?.x, aim?.y, aim?.z]).toEqual([5, 11, -7]);
        expect(aim?.off).toBeCloseTo(0);
      }),
    );
  });
  it('counts its edges: the side, the soles, the crown and the very end of the reach', () => {
    const near = { x: 0, y: 10, z: 10, height: 1.8, radius: 0.4 };
    for (const shot of [{ ...level(11), x: 0.4 }, level(10), level(10 + 1.8)])
      expect(strike(shot, near, 50)).not.toBeNull();
    expect(strike(level(11), near, strike(level(11), near, 50)?.distance ?? 0)).not.toBeNull();
    expect(strike(level(10 + 1.8 * 0.86), near, 50)?.head).toBe(false);
    expect(lean({ ...level(11), x: -(0.4 + 10 * 0.04) }, near, 0.04)).not.toBeNull();
  });
  it('keeps the height of a climbing shot', () => {
    const up = { x: 0, y: 10, z: 0, dx: 0, dy: 0.06, dz: Math.sqrt(1 - 0.06 ** 2) };
    expect(lean(up, { x: 0, y: 10, z: 20, height: 2, radius: 0.4 }, 0.04)?.y).toBeCloseTo(11.2, 1);
  });
});

describe('small print', () => {
  it('does not reload by waiting', () => {
    expect(settle({ ...pistol, loaded: { pistol: 2 } }, 9)).toMatchObject({ loaded: { pistol: 2 } });
  });
  it('spreads half as wide again at five metres a second', () => {
    const still = spread('pistol', { aiming: true, speed: 0, kick: 0 });
    expect(spread('pistol', { aiming: true, speed: 5, kick: 0 }) / still).toBeCloseTo(1.5);
  });
  it('puts a miss beside its target wherever both stand', () => {
    expect(stray({ x: 5, y: 1, z: 5 }, { x: 5, y: 1, z: 9 }, 0.5, 0)).toEqual({ x: 5.5, y: 1, z: 9 });
    expect(stray({ x: 3, y: 1, z: 2 }, { x: 9, y: 1, z: 2 }, 0.5, 0)).toEqual({ x: 9, y: 1, z: 1.5 });
  });
  it('drops a tracer the moment its tail lands', () => {
    expect(tracer(0.1, 26 - 3.2)).toBeNull();
  });
  it('does not call someone with only grenades out of bullets', () => {
    expect(dry(take(UNARMED, 'grenade', 2))).toBe(false);
  });
  it('throws the last grenade, and none while the hand is busy', () => {
    const one = take(UNARMED, 'grenade', 1);
    const after = lob(one);
    expect(after && rounds(after, 'grenade')).toBe(0);
    expect(lob({ ...one, wait: 0.1 })).toBeNull();
  });
});

describe('rpg', () => {
  it('carries one loaded warhead and up to four spare in the pockets', () => {
    const fresh = take(UNARMED, 'rpg', 2);
    expect(fresh).toMatchObject({ held: 'rpg', loaded: { rpg: 1 }, spare: { rpg: 1 } });
    expect(take(fresh, 'rpg', 99).spare.rpg).toBe(4);
  });
  it('reloads one warhead at a time after firing and orders right after sniper', () => {
    expect(ORDER.indexOf('rpg')).toBe(ORDER.indexOf('sniper') + 1);
    const fired = pull(take(UNARMED, 'rpg', 2), true);
    expect(fired.result).toBe('fire');
    expect(fired.arms).toMatchObject({ loaded: { rpg: 0 }, spare: { rpg: 1 } });
    expect(dry(fired.arms)).toBe(false);
    const reloaded = settle(reload(settle(fired.arms, GUNS.rpg.interval)), GUNS.rpg.reload);
    expect(reloaded).toMatchObject({ loaded: { rpg: 1 }, spare: { rpg: 0 }, reloading: 0 });
    expect(dry(pull(reloaded, true).arms)).toBe(true);
  });
  it('uses a 7 m blast radius and deals 100 raw vehicle damage with linear falloff', () => {
    expect(RPG.radius).toBe(7);
    expect(blastVehicle(0, true)).toBe(100);
    expect(blastVehicle(3.5, false)).toBe(50);
    expect(blastVehicle(7, false)).toBe(0);
  });
  it('instant-kills humans within 7 m, takes 50% at 9 m, tapers smoothly, and deals 0 from 12 m', () => {
    for (const max of [60, 100, 600]) {
      for (const d of [0, 5, 7]) expect(blastHuman(d, max)).toBe(Infinity);
      expect(blastHuman(9, max)).toBeCloseTo(max * 0.5);
      expect(blastHuman(12, max)).toBe(0);
      expect(blastHuman(15, max)).toBe(0);
    }
    const samples = [7.5, 8, 9, 10, 11, 11.5].map((d) => blastHuman(d, 100));
    for (let i = 1; i < samples.length; i++) expect(samples[i]).toBeLessThan(samples[i - 1]);
  });
  it('flies flat for 80 m then drops 10 cm per 3 m horizontal after fuel runs out', () => {
    expect(rocketDrop(0, 80, 80)).toBe(0);
    expect(rocketDrop(79, 1, 1)).toBe(0);
    expect(rocketDrop(80, 3, 3)).toBeCloseTo(0.1);
    expect(rocketDrop(110, 30, 30)).toBeCloseTo(1);
    expect(rocketDrop(79, 4, 4)).toBeCloseTo(0.1);
    let dropAt80 = 0;
    let dropped = 0;
    for (let i = 0; i < 110; i++) {
      dropped += rocketDrop(i, 1, 1);
      if (i === 79) dropAt80 = dropped;
    }
    expect(dropAt80).toBe(0);
    expect(dropped).toBeCloseTo(1);
  });
});
