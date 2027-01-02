/**
 * Play on a touch screen: a nipplejs stick under the left thumb, four keys at most under the right, and along the top left
 * what is seldom needed. The keys stay below the map however short the screen, and each is there only while it does something.
 */
import { useTrait } from 'koota/react';
import {
  Aperture,
  ArrowUp,
  Banknote,
  Bell,
  Bomb,
  Camera,
  CircleStop,
  CloudFog,
  Crosshair,
  DoorOpen,
  Flame,
  Footprints,
  type LucideIcon,
  Maximize,
  Megaphone,
  Pause,
  Radio,
  Repeat2,
  RotateCcw,
  RotateCw,
  Sun,
  Swords,
  Telescope,
  TramFront,
  Umbrella,
  X,
  Zap,
} from 'lucide-react';
import { create } from 'nipplejs';
import type { MouseEvent, PointerEvent } from 'react';

import { m } from '../i18n';
import { GUNS, ORDER } from '../logic/arms';
import { heatLevel } from '../logic/heat';
import {
  HeatState,
  Atlas,
  Camera35,
  Counter,
  Prompt,
  Ride,
  Stance,
  Transit,
  Weapon,
  world,
} from '../state/observable-traits';
import { useStore } from '../state/settings';
import { type Button, touch, travel } from '../systems/input/input-adapter';
import { canFill, fill, useFullscreen } from './fullscreen';
import {
  Announcement,
  Arrest,
  BossTags,
  Compass,
  Crosshair as Sights,
  Goal,
  NAMES,
  Pace,
  PhotoHint,
  Shouts,
  Speedometer,
  TramCard,
  Trouble,
  Viewfinder,
  Wallet,
} from './hud';
import { QuickMap } from './minimap';

interface KeyProps {
  readonly name: Button;
  readonly label: string;
  readonly icon: LucideIcon;
  /** The word on the key, if the whole label is too long for it. Empty if the icon says it all. */
  readonly tag?: string;
}
const press = (name: Button) => () => {
  touch.held.add(name);
  touch.tapped.add(name);
  navigator.vibrate?.(8);
};
/** A screen reader, a switch or a keyboard clicks without ever touching the screen. */
const activate = (name: Button) => (e: MouseEvent) => {
  if (e.detail === 0) touch.tapped.add(name);
};
const lift = (name: Button) => () => {
  touch.held.delete(name);
};
/** A key that disappears under a thumb never hears it lift. */
const gone = (name: Button) => () => lift(name);
const keyFace =
  'grid touch-none place-content-center justify-items-center rounded-full border-[3px] border-soot bg-enamel/90 text-soot select-none active:bg-sodium';
const word = 'text-[0.6875rem] leading-none font-bold';

function PadKey({ name, label, icon: Icon, tag = label }: KeyProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`${keyFace} size-(--key)`}
      ref={gone(name)}
      onPointerDown={press(name)}
      onClick={activate(name)}
      onPointerUp={lift(name)}
      onPointerCancel={lift(name)}
      onPointerLeave={lift(name)}
    >
      <Icon aria-hidden="true" size={tag ? 19 : 22} strokeWidth={2.25} />
      {tag && <span className={word}>{tag}</span>}
    </button>
  );
}
/** The key the thumb rests on. */
function ThumbKey({ name, label, icon: Icon, tag = label }: KeyProps) {
  return (
    <button
      type="button"
      aria-label={label}
      className={`${keyFace} size-(--thumb)`}
      ref={gone(name)}
      onPointerDown={press(name)}
      onClick={activate(name)}
      onPointerUp={lift(name)}
      onPointerCancel={lift(name)}
      onPointerLeave={lift(name)}
    >
      <Icon aria-hidden="true" size={28} strokeWidth={2.25} />
      <span className={word}>{tag}</span>
    </button>
  );
}

/** Holding this shoots; sliding the thumb while holding it turns the view. */
const slide = (e: PointerEvent<HTMLButtonElement>) => {
  const by = travel(e);
  touch.lookX += by.x * 0.0042;
  touch.lookY += by.y * 0.0034;
};
function Trigger() {
  return (
    <button
      type="button"
      aria-label={m.pad_fire()}
      className={`${keyFace} size-(--thumb) bg-taxi text-white active:text-soot`}
      ref={gone('fire')}
      onPointerDown={press('fire')}
      onClick={activate('fire')}
      onPointerMove={slide}
      onPointerUp={lift('fire')}
      onPointerCancel={lift('fire')}
    >
      <Crosshair aria-hidden="true" size={28} strokeWidth={2.25} />
      <span className={word}>{m.pad_fire()}</span>
    </button>
  );
}
/** The weapon in hand and its rounds. Tapping it brings out the next one. */
function WeaponKey() {
  const w = useTrait(world, Weapon);
  if (!w?.owned) return null;
  const club = w.gun === 'umbrella';
  return (
    <button
      type="button"
      className="plate flex h-12 touch-none items-center gap-1.5 px-2 text-left leading-none font-bold select-none active:bg-sodium"
      ref={gone('swap')}
      onPointerDown={press('swap')}
      onClick={activate('swap')}
      onPointerUp={lift('swap')}
      onPointerCancel={lift('swap')}
    >
      <Repeat2 aria-hidden="true" size={18} strokeWidth={2.25} />
      <span className={w.gun ? 'sr-only' : 'text-sm'}>{m.pad_swap()}</span>
      {w.gun && (
        <span>
          <span className="block text-xs max-[640px]:sr-only">{w.reloading ? m.reloading() : NAMES[w.gun]()}</span>
          {club ? (
            <Umbrella aria-hidden="true" size={20} strokeWidth={2.25} />
          ) : (
            <>
              <span className="sr-only">{m.ammo({ loaded: w.loaded, spare: w.spare })}</span>
              <span aria-hidden="true" className={w.loaded <= 3 ? 'text-taxi' : undefined}>
                <span className="font-display text-lg leading-none">{w.loaded}</span>
                <span className="ml-1 text-sm">{w.spare}</span>
              </span>
            </>
          )}
        </span>
      )}
    </button>
  );
}

/** Puts the sniper rifle to the eye until tapped again, so that one thumb can still look and shoot. */
const toggleScope = () => {
  if (!touch.held.delete('aim')) touch.held.add('aim');
};
function ScopeKey() {
  const scoped = useTrait(world, Weapon)?.scoped ?? false;
  return (
    <button
      type="button"
      aria-label={m.pad_scope()}
      aria-pressed={scoped}
      className={`${keyFace} size-(--key) ${scoped ? 'bg-sodium' : ''}`}
      ref={gone('aim')}
      onPointerDown={toggleScope}
      onClick={(e) => {
        if (e.detail === 0) toggleScope();
      }}
    >
      <Telescope aria-hidden="true" size={19} strokeWidth={2.25} />
      <span className={word}>{m.pad_scope()}</span>
    </button>
  );
}

/** Reloading while there is something to load, and otherwise a kick. */
function CloseKey() {
  const w = useTrait(world, Weapon);
  const take = useTrait(world, Prompt)?.take();
  const gun = ORDER.find((g) => g === w?.gun);
  const room = w && gun && !w.reloading && w.spare > 0 && w.loaded < GUNS[gun].magazine;
  if (take && !room) return <span />;
  return room ? (
    <PadKey key="radio" name="radio" label={m.pad_reload()} icon={RotateCw} />
  ) : (
    <PadKey key="kick" name="kick" label={m.pad_kick()} icon={Footprints} />
  );
}
/** One press jumps, the next opens the umbrella, and another folds it. */
function JumpKey() {
  const doing = useTrait(world, Stance)?.doing;
  if (doing === 'glide') return <ThumbKey name="jump" label={m.pad_fold()} tag={m.tag_fold()} icon={Umbrella} />;
  if (doing === 'air') return <ThumbKey name="jump" label={m.pad_umbrella()} icon={Umbrella} />;
  return <ThumbKey name="jump" label={m.pad_jump()} icon={ArrowUp} />;
}
function FullscreenKey() {
  const full = useFullscreen();
  if (!canFill || full) return null;
  return (
    <button
      type="button"
      aria-label={m.full_on()}
      className={`${keyFace} size-(--key)`}
      onClick={() => {
        void fill();
      }}
    >
      <Maximize aria-hidden="true" size={22} strokeWidth={2.25} />
    </button>
  );
}

/** Below this speed, in km/h, a vehicle may be stuck. */
const STUCK = 5;
/** Along the top left, out of the way of both thumbs. */
function Strip() {
  const ride = useTrait(world, Ride);
  const photo = useTrait(world, Camera35)?.active;
  const grenades = useTrait(world, Weapon)?.grenades;
  const smoke = useTrait(world, Weapon)?.smoke;
  const flashbang = useTrait(world, Weapon)?.flashbang;
  const claypot = useTrait(world, Weapon)?.claypot;
  const sniping = useTrait(world, Weapon)?.gun === 'sniper';
  const hunted = heatLevel(useTrait(world, HeatState)?.points ?? 0) > 0;
  return (
    <div className="strip flex gap-2 max-[700px]:max-w-44 max-[700px]:flex-wrap">
      <PadKey name="map" label={m.pad_pause()} tag="" icon={Pause} />
      {photo && <PadKey name="photo" label={m.pad_lower()} tag="" icon={X} />}
      {!photo && <FullscreenKey />}
      {!photo && !ride?.kind && <PadKey name="photo" label={m.pad_camera()} icon={Camera} />}
      {!photo && !ride?.kind && sniping && <ScopeKey />}
      {!photo && !ride?.kind && hunted && <PadKey name="bribe" label={m.pad_bribe()} icon={Banknote} />}
      {!photo && !ride?.kind && !!grenades && (
        <PadKey name="grenade" label={m.pad_grenade()} tag={m.gun_grenade()} icon={Bomb} />
      )}
      {!photo && !ride?.kind && !!smoke && (
        <PadKey name="smoke" label={m.pad_smoke()} tag={m.tag_smoke()} icon={CloudFog} />
      )}
      {!photo && !ride?.kind && !!flashbang && (
        <PadKey name="flashbang" label={m.pad_flashbang()} tag={m.tag_flashbang()} icon={Sun} />
      )}
      {!photo && !ride?.kind && !!claypot && (
        <PadKey name="claypot" label={m.pad_claypot()} tag={m.tag_claypot()} icon={Flame} />
      )}
      {ride?.kind && ride.kind !== 'cow' && (
        <PadKey name="radio" label={m.pad_radio()} tag={m.tag_radio()} icon={Radio} />
      )}
      {ride?.role === 'driver' && ride.kind !== 'tram' && ride.speed < STUCK && !ride.stuck && (
        <PadKey name="recover" label={m.pad_recover()} tag={m.tag_recover()} icon={RotateCcw} />
      )}
    </div>
  );
}
/** Under the right thumb: the two big keys at the edge of the screen and a small one beside each. */
function ThumbKeys() {
  const armed = useTrait(world, Weapon)?.gun;
  const ride = useTrait(world, Ride);
  const passenger = ride?.role === 'passenger';
  const tram = ride?.kind === 'tram';
  return (
    <div className="absolute right-4 bottom-3 grid grid-cols-2 place-items-center gap-2">
      {ride?.kind ? (
        <PadKey name="horn" label={tram ? m.do_bell() : m.pad_horn()} icon={tram ? Bell : Megaphone} />
      ) : (
        <CloseKey />
      )}
      {armed === 'umbrella' ? (
        <ThumbKey name="fire" label={m.do_swing()} tag={m.tag_swing()} icon={Swords} />
      ) : armed ? (
        <Trigger />
      ) : (
        <span />
      )}
      {ride?.kind ? (
        <PadKey name="enter" label={m.pad_exit()} icon={DoorOpen} />
      ) : (
        <PadKey name="sprint" label={m.pad_sprint()} icon={Zap} />
      )}
      {passenger ? (
        <PadKey name="kick" label={m.tram_take()} tag={m.tag_take()} icon={TramFront} />
      ) : ride?.kind ? (
        <ThumbKey name="jump" label={m.pad_brake()} icon={CircleStop} />
      ) : (
        <JumpKey />
      )}
    </div>
  );
}
/** The way out for a vehicle that is going nowhere, in words, between the thumbs. */
function StuckPlate() {
  const ride = useTrait(world, Ride);
  if (!ride?.stuck || ride.role === 'passenger') return null;
  return (
    <button
      type="button"
      className="arrow flex items-center gap-2 text-lg leading-tight before:bg-sodium"
      ref={gone('recover')}
      onPointerDown={press('recover')}
      onClick={activate('recover')}
      onPointerUp={lift('recover')}
      onPointerCancel={lift('recover')}
    >
      <RotateCcw aria-hidden="true" size={20} strokeWidth={2.5} />
      {m.pad_recover()}
    </button>
  );
}
function Plate({
  button,
  text,
  tone = '',
}: {
  readonly button: Button;
  readonly text: string;
  readonly tone?: string;
}) {
  return (
    <button
      type="button"
      className={`arrow text-lg leading-tight ${tone}`}
      ref={gone(button)}
      onPointerDown={press(button)}
      onClick={activate(button)}
      onPointerUp={lift(button)}
      onPointerCancel={lift(button)}
    >
      {text}
    </button>
  );
}
function ActionPlate() {
  const prompt = useTrait(world, Prompt);
  const text = prompt?.text();
  if (!text) return null;
  const take = prompt?.take();
  return (
    <>
      {take && <Plate button="kick" text={take} tone="text-white before:bg-taxi" />}
      <Plate button={prompt?.kick ? 'kick' : 'enter'} text={text} />
    </>
  );
}

const rest = () => {
  touch.x = 0;
  touch.y = 0;
};
const stick = (zone: HTMLDivElement) => {
  const s = create({
    zone,
    mode: 'dynamic',
    color: { front: '#f3f3ee', back: '#15120f' },
    size: 124,
    restOpacity: 0.3,
  });
  s.on('move', (e) => {
    const f = Math.min(1, e.data.force);
    touch.x = e.data.vector.x * f;
    touch.y = -e.data.vector.y * f;
    const { settings, set } = useStore.getState();
    if (!settings.walked) set({ walked: true });
  });
  s.on('end', rest);
  return () => {
    s.destroy();
    rest();
  };
};

/** Said until the player has walked once. Nothing else on the screen shows that a thumb can. */
function WalkHint() {
  const walked = useStore((s) => s.settings.walked);
  const riding = useTrait(world, Ride)?.kind;
  if (walked || riding) return null;
  return <p className="hint over text-center text-base font-bold">{m.walk_hint()}</p>;
}
/** Composing a picture leaves no room for anything else. */
function Photographing() {
  return (
    <>
      <Viewfinder />
      <div className="absolute right-4 bottom-3">
        <ThumbKey name="jump" label={m.pad_shutter()} tag={m.tag_shutter()} icon={Aperture} />
      </div>
    </>
  );
}
function Acting() {
  return (
    <>
      <div className="goal absolute top-17 left-4 max-w-[28vw] max-[700px]:top-34 portrait:max-w-[55vw]">
        <Goal />
      </div>
      <BossTags />
      <Shouts />
      <Sights />
      <div className="absolute top-3 right-4 flex items-start gap-2 portrait:flex-col-reverse portrait:items-end">
        <Trouble />
        <WeaponKey />
        <div className="flex flex-col items-end gap-2">
          <Wallet />
          <Compass size="size-28 short:size-24 max-[340px]:size-24" />
          <Pace short />
        </div>
      </div>
      <div className="notice absolute">
        <Announcement />
      </div>
      <div className="foot absolute flex flex-col items-center justify-end gap-2">
        <WalkHint />
        <PhotoHint />
        <Arrest />
        <StuckPlate />
        <Speedometer />
        <TramCard />
        <ActionPlate />
      </div>
      <ThumbKeys />
    </>
  );
}

export function TouchPlay() {
  const photo = useTrait(world, Camera35)?.active;
  // a counter's menu covers the keys and has its own way out
  const shopping = useTrait(world, Counter)?.id;
  const mtr = useTrait(world, Transit)?.open;
  // the keys under the map are taken away, which also lifts any that a thumb is still on
  if (useTrait(world, Atlas)?.open) return <QuickMap />;
  if (shopping || mtr) return null;
  return (
    <div className="touch">
      <div ref={stick} className="stick pointer-events-auto absolute bottom-0 left-0 h-[52%] w-[44%] touch-none">
        {/* where a thumb can go, until one does */}
        <span aria-hidden="true" className="rest" />
      </div>
      {photo ? <Photographing /> : <Acting />}
      <div className="absolute top-3 left-4">
        <Strip />
      </div>
    </div>
  );
}
