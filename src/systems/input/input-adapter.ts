/** Keyboard, mouse, gamepad and touch merged into one intent per frame. Devices come from ritmo and nipplejs. */
import { Gamepad, Keyboard } from '@typeonce/ritmo-browser';

export const BUTTONS = [
  'jump',
  'sprint',
  'enter',
  'kick',
  'photo',
  'horn',
  'radio',
  'map',
  'recover',
  'fire',
  'aim',
  'swap',
  'guide',
  'grenade',
  'smoke',
  'flashbang',
  'claypot',
  'chart',
  'bribe',
] as const;
export type Button = (typeof BUTTONS)[number];
const k = Keyboard.code;
const keys = {
  jump: [k('Space')],
  sprint: [k('ShiftLeft'), k('ShiftRight')],
  enter: [k('KeyE'), k('KeyF')],
  kick: [k('KeyQ')],
  photo: [k('KeyC')],
  horn: [k('KeyH')],
  radio: [k('KeyR')],
  map: [k('Escape')],
  chart: [k('KeyM')],
  recover: [k('KeyT')],
  fire: [k('KeyJ')],
  aim: [k('KeyK')],
  swap: [k('KeyX')],
  guide: [k('KeyG')],
  grenade: [k('KeyB')],
  smoke: [k('KeyN')],
  flashbang: [k('KeyZ')],
  claypot: [k('KeyY')],
  bribe: [k('KeyV')],
  move: Keyboard.vector({
    up: [k('KeyW'), k('ArrowUp')],
    down: [k('KeyS'), k('ArrowDown')],
    left: [k('KeyA'), k('ArrowLeft')],
    right: [k('KeyD'), k('ArrowRight')],
  }),
} as const;
const pad = {
  jump: ['south'],
  sprint: ['leftStick', 'rightBumper'],
  enter: ['north'],
  kick: ['west'],
  photo: ['leftBumper'],
  horn: ['rightStick'],
  radio: ['east'],
  map: ['start'],
  recover: ['select'],
  fire: ['rightTrigger'],
  aim: ['leftTrigger'],
  swap: ['dpadUp'],
  guide: ['dpadDown'],
  grenade: ['dpadRight'],
  smoke: ['dpadLeft'],
  flashbang: ['dpadRight'],
  claypot: ['dpadDown'],
  // every button has a job already: this one only changes weapon on foot, which the d-pad does as well
  bribe: ['rightStick'],
  chart: ['dpadLeft'],
  gas: Gamepad.analog(['rightTrigger']),
  brake: Gamepad.analog(['leftTrigger']),
  move: Gamepad.vector({ stick: 'left' }),
  look: Gamepad.vector({ stick: 'right' }),
} as const;

export interface Intent {
  x: number;
  y: number;
  /** Whether x and y come from the stick on the screen. */
  thumb: boolean;
  lookX: number;
  lookY: number;
  /** Whether a finger rests on the view, even if it is not moving. */
  steering: boolean;
  gas: number;
  held: Record<Button, boolean>;
  pressed: Record<Button, boolean>;
  /** A gamepad's press on a button of the screen. On a keyboard the browser takes care of that. */
  confirm: boolean;
}
/** Written by the on-screen controls. */
export const touch = { x: 0, y: 0, lookX: 0, lookY: 0, held: new Set<Button>(), tapped: new Set<Button>() };
const fingers = new Map<number, { x: number; y: number }>();
/** How far a finger went since it was last asked about. Browsers disagree on what movementX is for a finger: Firefox counts from where it came down. */
export function travel({ pointerId, clientX: x, clientY: y }: Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY'>) {
  const was = fingers.get(pointerId) ?? { x, y };
  fingers.set(pointerId, { x, y });
  return { x: x - was.x, y: y - was.y };
}
const each = (f: (b: Button) => boolean): Record<Button, boolean> => ({
  jump: f('jump'),
  sprint: f('sprint'),
  enter: f('enter'),
  kick: f('kick'),
  photo: f('photo'),
  horn: f('horn'),
  radio: f('radio'),
  map: f('map'),
  recover: f('recover'),
  fire: f('fire'),
  aim: f('aim'),
  swap: f('swap'),
  guide: f('guide'),
  grenade: f('grenade'),
  smoke: f('smoke'),
  flashbang: f('flashbang'),
  claypot: f('claypot'),
  chart: f('chart'),
  bribe: f('bribe'),
});

export class InputAdapter {
  private readonly keyboard = Keyboard.actions(window, keys);
  private readonly gamepad = Gamepad.actions(window, pad);
  private mouseX = 0;
  private mouseY = 0;
  private drag: number | null = null;
  private readonly mouse = { fire: false, aim: false, clicked: false, wheel: false };
  /** When the wheel last turned. One flick sends a burst of events, which counts once. */
  private rolled = -Infinity;
  /** True while a mouse is steering the view, which is steady enough to aim with unaided. */
  precise = matchMedia('(pointer: fine)').matches;
  /** Whether the game wants the mouse for looking around, or leaves it free for buttons. */
  private wanted = false;
  /** Set from when the game lets go of the mouse until the browser has done it. */
  private releasing = false;
  /** Whether the mouse was held when the browser last reported a change. */
  private held = false;
  /** Whether Esc is down. A browser can take straight back a lock that is asked for during the press that resumes. */
  private escaping = false;
  /** Called when the browser takes the mouse back. The Esc that does this never arrives as a key. */
  onLost: () => void = () => undefined;

  constructor(private readonly stage: HTMLElement) {
    stage.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') {
        this.precise = true;
        if (document.pointerLockElement !== stage) this.lock();
        else this.press(e);
      } else {
        this.precise = false;
        this.drag ??= e.pointerId;
        if (e.pointerId === this.drag) travel(e);
      }
    });
    stage.addEventListener(
      'wheel',
      (e) => {
        if (document.pointerLockElement !== stage) return;
        this.mouse.wheel ||= e.timeStamp - this.rolled > 200;
        this.rolled = e.timeStamp;
      },
      { passive: true },
    );
    stage.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    window.addEventListener('pointermove', (e) => {
      const locked = document.pointerLockElement === stage;
      // a second button going down or up while another is held arrives as a move
      if (locked && e.pointerType === 'mouse' && e.button !== -1) this.press(e);
      if (
        locked ||
        (e.pointerType === 'mouse' && e.buttons === 1 && e.target instanceof HTMLCanvasElement) ||
        e.pointerId === this.drag
      ) {
        const [by, k2] = e.pointerType === 'mouse' ? [{ x: e.movementX, y: e.movementY }, 1] : [travel(e), 1.9];
        this.mouseX += by.x * k2;
        this.mouseY += by.y * k2;
      }
    });
    document.addEventListener('pointerlockchange', () => {
      const held = document.pointerLockElement !== null;
      const [released, before] = [this.releasing, this.held];
      // a late report of the mouse being taken is not yet the answer to letting it go
      if (!held) this.releasing = false;
      this.held = held;
      if (held && !this.wanted) this.release();
      // the browser reports changes late: the mouse may be wanted again by now, or even held again
      if (!held && this.wanted) {
        if (released) this.capture();
        else if (before) {
          this.letGo();
          this.onLost();
        }
      }
    });
    const lift = (e: PointerEvent) => {
      if (e.pointerId === this.drag) this.drag = null;
      fingers.delete(e.pointerId);
      if (e.pointerType !== 'mouse') return;
      this.mouse.fire = this.mouse.aim = false;
      // unlike a finger, a mouse can slide off a key on the screen, which then never hears it lift
      touch.held.clear();
    };
    window.addEventListener('pointerup', lift);
    window.addEventListener('pointercancel', lift);
    window.addEventListener('blur', () => {
      this.escaping = false;
      this.letGo();
    });
    // a browser that refused the mouse may give it at the next key, and these run before the menu hears Esc
    window.addEventListener(
      'keydown',
      (e) => {
        this.escaping ||= e.key === 'Escape';
        if (this.wanted && !e.repeat) this.capture();
      },
      true,
    );
    window.addEventListener(
      'keyup',
      (e) => {
        if (e.key !== 'Escape') return;
        this.escaping = false;
        if (this.wanted) this.capture();
      },
      true,
    );
  }
  private lock() {
    const wait = this.stage.requestPointerLock() as Promise<void> | undefined;
    wait?.catch(() => undefined);
  }
  private press({ buttons }: PointerEvent) {
    const fire = (buttons & 1) !== 0;
    this.mouse.clicked ||= fire && !this.mouse.fire;
    this.mouse.fire = fire;
    this.mouse.aim = (buttons & 2) !== 0;
  }
  /** A button that comes up outside the page is never reported, so nothing stays held once the mouse is gone. */
  private letGo() {
    this.mouse.fire = this.mouse.aim = this.mouse.clicked = this.mouse.wheel = false;
    this.mouseX = this.mouseY = 0;
    this.drag = null;
    touch.held.clear();
  }
  /** Takes the mouse for looking around. A browser may refuse until the next click, which asks again. */
  capture() {
    this.wanted = true;
    if (this.precise && !this.escaping && !document.pointerLockElement) this.lock();
  }
  release() {
    this.wanted = false;
    this.letGo();
    if (!document.pointerLockElement) return;
    this.releasing = true;
    document.exitPointerLock();
  }

  read(riding: boolean, dt = 1 / 60): Intent {
    const [a, b] = [this.keyboard.snapshot(), this.gamepad.snapshot()];
    const move = [a.vectors.move, b.vectors.move, touch].reduce((m, v) =>
      Math.hypot(v.x, v.y) > Math.hypot(m.x, m.y) ? v : m,
    );
    if (Math.hypot(b.vectors.look.x, b.vectors.look.y) > 0.3 || b.actions.aim.held || b.actions.fire.held)
      this.precise = false;
    // a stick turns the view by time, a mouse by distance
    const turn = dt * 60;
    // on foot the triggers aim and shoot; in a car they are the pedals, so the right bumper shoots instead
    const shoot = riding ? b.actions.sprint : b.actions.fire;
    const { fire, aim, clicked, wheel } = this.mouse;
    this.mouse.clicked = this.mouse.wheel = false;
    const padded = (n: Button, how: 'held' | 'pressed') => {
      // on foot, holding LT turns the grenade's button into the flashbang's, the map's into the smoke grenade's, and guide into clay pot rice
      const aiming = !riding && b.actions.aim.held;
      if (n === 'flashbang' || n === 'smoke' || n === 'claypot') return aiming && b.actions[n][how];
      if (n === 'grenade' || n === 'chart' || n === 'guide') return !aiming && b.actions[n][how];
      return n === 'fire' ? shoot[how] : n === 'aim' && riding ? false : b.actions[n][how];
    };
    const intent: Intent = {
      x: move.x,
      y: move.y,
      thumb: move === touch,
      lookX: this.mouseX * 0.0024 + b.vectors.look.x * 0.045 * turn + touch.lookX,
      lookY: this.mouseY * 0.0024 + b.vectors.look.y * 0.03 * turn + touch.lookY,
      steering: this.drag !== null,
      gas: b.analogs.gas - b.analogs.brake,
      held: each(
        (n) =>
          a.actions[n].held || padded(n, 'held') || touch.held.has(n) || (n === 'fire' && fire) || (n === 'aim' && aim),
      ),
      pressed: each(
        (n) =>
          a.actions[n].pressed ||
          padded(n, 'pressed') ||
          touch.tapped.has(n) ||
          (n === 'fire' && clicked) ||
          (n === 'swap' && wheel),
      ),
      confirm: b.actions.jump.pressed || b.actions.enter.pressed,
    };
    this.mouseX = this.mouseY = touch.lookX = touch.lookY = 0;
    touch.tapped.clear();
    return intent;
  }
}
