/** Pavement counters and the tills of the convenience stores. */
import {
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  type Material,
  Vector3,
} from 'three/webgpu';

import { GeometryBuilder, hex, type Style } from '../../core/geometry/geometry-builder';
import { canvas } from '../../core/rendering/textures';
import { blank, gunName, m, money, nameOf } from '../../i18n';
import { type Arms, type Gun, isThrowable } from '../../logic/arms';
import { expected, type Haul, HOLDUP, type Offer, offers, SHUT, takings, type Trade } from '../../logic/economy';
import type { Text } from '../../logic/mission-machine';
import { announce } from '../../state/events';
import { Counter, notify, world as state } from '../../state/observable-traits';
import { earn, spend } from '../../state/purse';
import { fronts } from '../../world/buildings/shopfronts';
import { groundY } from '../../world/layout';
import { BUTTONS, type Intent } from '../input/input-adapter';

export interface Business {
  id: string;
  trade: Trade;
  /** What there is to rob. */
  haul?: Haul;
  name: Text;
  zh: string;
  en: string;
  /** Where the counter stands, at the back of a pavement. */
  x: number;
  y: number;
  z: number;
  /** Which way it faces: towards the road. */
  ry: number;
}
const RIGHT = Math.PI / 2;
export const BUSINESSES: readonly Business[] = [
  {
    id: 'dealer',
    trade: 'dealer',
    name: m.biz_dealer,
    zh: '蝦叔後巷檔',
    en: 'UNCLE HA',
    x: -27.7,
    y: 35.16,
    z: -106.7,
    ry: RIGHT - 0.19,
  },
  {
    id: 'clinic',
    trade: 'clinic',
    name: m.biz_clinic,
    zh: '平安夜診',
    en: 'PING ON CLINIC',
    x: 125.5,
    y: 24.2,
    z: -150.2,
    ry: 0,
  },
  {
    id: 'claypot',
    trade: 'claypot',
    name: m.biz_claypot,
    zh: '蕭活煲仔飯',
    en: 'SIUWOO CLAY POT RICE',
    x: -63.87,
    y: 4.56,
    z: -208.32,
    ry: -2.76,
  },
  {
    id: 'exchange',
    trade: 'shop',
    haul: 'vault',
    name: m.biz_exchange,
    zh: '金豬找換',
    en: 'GOLDEN PIG FX',
    x: 323.9,
    y: 32.16,
    z: -111.85,
    ry: 0,
  },
  {
    id: 'mahjong',
    trade: 'shop',
    haul: 'till',
    name: m.biz_mahjong,
    zh: '四喜耍樂',
    en: 'FOUR JOYS MAHJONG',
    x: 144,
    y: 8.85,
    z: -225.6,
    ry: 0.33,
  },
  {
    id: 'pawn',
    trade: 'shop',
    haul: 'safe',
    name: m.biz_pawn,
    zh: '旺記當舖',
    en: 'WONG KEE PAWN',
    x: 327.75,
    y: 7.6,
    z: -214.7,
    ry: Math.PI,
  },
];
/** Metres from the counter at which you are served. */
const REACH = 2.6;
const NEAR = 60;

const paint = (c: string): Style => ({ mat: 'body', c: hex(c), a: [0.7, 0, 0, 0] });
const CANOPY: Record<Trade, string> = { dealer: '#3a3f2c', clinic: '#e8efe9', claypot: '#b85020', shop: '#8e2a1f' };

function stall(b: Business, body: Material) {
  const k = new GeometryBuilder(0);
  // level on the highest paving under it, with a base that reaches the lowest
  const [x, z] = [Math.cos(b.ry) * 0.95, -Math.sin(b.ry) * 0.95];
  const ends = [groundY(b.x - x, b.z - z), groundY(b.x, b.z), groundY(b.x + x, b.z + z)];
  const top = Math.max(...ends);
  const drop = top - Math.min(...ends) + 0.15;
  k.box(paint('#3b2d22'), 0, -drop, 0, 1.8, drop, 0.45);
  for (const s of [-0.9, 0.9]) k.box(paint('#23262a'), s, -drop, -0.2, 0.07, drop, 0.07);
  k.box(paint('#5a4332'), 0, 0, 0, 1.8, 0.95, 0.45);
  k.box(paint('#d8cdb4'), 0, 0.95, 0, 1.9, 0.07, 0.55);
  if (b.trade === 'claypot') {
    const soot = paint('#2b211b');
    const clay = paint('#a85c38');
    const lid = paint('#b86840');
    for (const px of [-0.52, 0, 0.52]) {
      k.add(soot, new CylinderGeometry(0.11, 0.095, 0.04, 10), new Matrix4().makeTranslation(px, 1.04, 0.02));
      k.add(clay, new CylinderGeometry(0.125, 0.11, 0.09, 10), new Matrix4().makeTranslation(px, 1.105, 0.02));
      k.add(lid, new CylinderGeometry(0.12, 0.13, 0.03, 10), new Matrix4().makeTranslation(px, 1.165, 0.02));
      k.add(lid, new CylinderGeometry(0.03, 0.035, 0.025, 8), new Matrix4().makeTranslation(px, 1.19, 0.02));
    }
  }
  for (const s of [-0.9, 0.9]) k.box(paint('#23262a'), s, 0, -0.2, 0.07, 2.35, 0.07);
  k.box(paint(CANOPY[b.trade]), 0, 2.35, 0.05, 2.05, 0.1, 0.75);
  const group = new Group();
  group.add(new Mesh(k.geo('body', 0, 0).build(), body));
  const plate = canvas(512, 144, (g, w, h) => {
    g.fillStyle = '#f3f3ee';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#15120f';
    g.lineWidth = 10;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#15120f';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 68px "Chiron Hei HK"';
    g.fillText(b.zh, w / 2, 58);
    g.font = '700 30px "Barlow Semi Condensed"';
    g.fillText(b.en, w / 2, 112);
  });
  plate.flipY = true;
  const sign = new Mesh(new PlaneGeometry(1.8, 0.5), new MeshBasicNodeMaterial({ map: plate }));
  sign.position.set(0, 2.7, 0.42);
  group.add(sign);
  group.position.set(b.x, top, b.z);
  group.rotation.y = b.ry;
  return group;
}

export interface Customer {
  position: Vector3;
  riding(): boolean;
  arms(): Arms;
  health(): number;
  armour(): number;
  cash(): number;
  give(gun: Gun, rounds: number): void;
  heal(): void;
  /** Puts on new body armour. */
  protect(): void;
  /** A pill has just been bought and taken. */
  dose(): void;
  /** A menu has opened or closed. */
  browsing(): void;
  /** A gun is up and pointed this way. */
  threatening(at: Vector3): boolean;
  /** How many notches the signal is up. */
  level(): number;
  robbery(haul: Haul): void;
}

export class Businesses {
  readonly group = new Group();
  /** Seconds each robbed shop stays shut. */
  readonly shut = new Map<string, number>();
  private target: Business | null = null;
  private meter = 0;
  private pushed = 0;
  private readonly to = new Vector3();

  constructor(
    body: Material,
    private readonly customer: Customer,
  ) {
    for (const b of BUSINESSES) this.group.add(stall(b, body));
    state.set(Counter, { id: '', at: 0, sold: 0 });
  }

  near(): Business | null {
    if (this.customer.riding()) return null;
    const p = this.customer.position;
    return this.places.find((b) => Math.abs(p.y - b.y) < 2 && Math.hypot(p.x - b.x, p.z - b.z) < REACH) ?? null;
  }
  // Shopfronts are fitted before the counters open. Each branch has its own persistent ID.
  readonly places: readonly Business[] = [
    ...BUSINESSES,
    ...fronts
      .filter((s) => s.name === '7-Eleven' || s.name === 'Circle K')
      .map((s): Business => ({
        id: s.osm,
        trade: 'shop',
        haul: 'till',
        name: () => nameOf(s),
        zh: s.zh,
        en: s.name,
        x: s.x,
        y: s.y,
        z: s.z,
        ry: s.ry,
      })),
  ];
  get cash() {
    return this.customer.cash();
  }
  /** What the counter in front of you lists. The menu passes its state in, or the React Compiler keeps the first list. */
  list(open = state.get(Counter)): Offer[] {
    const b = BUSINESSES.find((o) => o.id === open?.id);
    const { customer: c } = this;
    return b ? offers(b.trade, { arms: c.arms(), health: c.health(), armour: c.armour(), cash: c.cash() }) : [];
  }
  close() {
    state.set(Counter, { id: '', at: 0 });
    this.customer.browsing();
  }
  buy(at: number) {
    const offer = this.list().at(at);
    if (!offer?.ok) return;
    const expense =
      offer.kind === 'heal'
        ? 'doctor'
        : offer.kind === 'pill'
          ? 'drugs'
          : 'gun' in offer && offer.gun === 'claypot'
            ? 'food'
            : 'arms';
    spend(offer.price, expense);
    announce({ type: 'bought', what: offer.kind });
    if (offer.kind === 'heal') this.customer.heal();
    else if (offer.kind === 'armour') this.customer.protect();
    else if (offer.kind === 'pill') this.customer.dose();
    else this.customer.give(offer.gun, offer.count);
    state.set(Counter, { sold: (state.get(Counter)?.sold ?? 0) + 1 });
    const what =
      offer.kind === 'heal'
        ? m.counter_healed
        : offer.kind === 'armour'
          ? m.counter_armoured
          : offer.kind === 'pill'
            ? m.pill_taken
            : offer.kind === 'rounds' && !isThrowable(offer.gun)
              ? () => m.picked_rounds({ count: offer.count })
              : isThrowable(offer.gun)
                ? () => m.picked_throwable({ gun: gunName(offer.gun).toLowerCase() })
                : () => m.picked_up({ gun: gunName(offer.gun) });
    notify(what, () => money(-offer.price), offer.kind === 'pill' ? 'info' : 'good');
  }

  /** Runs the open menu, which takes over the controls, and any hold-up. */
  update(dt: number, intent: Intent) {
    for (const [id, left] of this.shut)
      if (left > dt) this.shut.set(id, left - dt);
      else this.shut.delete(id);
    const eye = this.customer.position;
    for (const o of this.group.children) o.visible = o.position.distanceTo(eye) < NEAR;
    const open = state.get(Counter)?.id;
    const near = this.near();
    if (this.target !== near) {
      this.target = near;
      this.meter = 0;
    }
    if (open) {
      if (near?.id === open) this.steer(intent);
      else this.close();
      return;
    }
    if (!near) return;
    if (!near.haul) {
      if (!intent.pressed.enter) return;
      intent.pressed.enter = false;
      state.set(Counter, { id: near.id, at: 0 });
      this.customer.browsing();
      return;
    }
    if (this.shut.has(near.id)) return;
    const threat = intent.held.enter || this.customer.threatening(this.to.set(near.x, near.y + 1, near.z));
    this.meter = threat ? this.meter + dt : 0;
    if (this.meter < HOLDUP) return;
    this.meter = 0;
    this.shut.set(near.id, SHUT);
    const taken = takings(near.haul, this.customer.level(), Math.random(), Math.random());
    earn(taken, 'robbery');
    announce({ type: 'robbed', shop: near.id, haul: near.haul });
    this.customer.robbery(near.haul);
    notify(m.robbed_title, () => m.robbed_body({ sum: money(taken) }), 'bad');
  }

  /** Stick or W and S, or the D-pad, choose; E or Space buys; Q, R or Esc closes. */
  private steer(intent: Intent) {
    const { pressed } = intent;
    const lean = Math.abs(intent.y) > 0.5 ? Math.sign(intent.y) : 0;
    const step = lean !== this.pushed ? lean : Number(pressed.guide) - Number(pressed.swap);
    this.pushed = lean;
    const count = this.list().length;
    const at = ((state.get(Counter)?.at ?? 0) + step + count) % count;
    state.set(Counter, { at });
    if (pressed.enter || pressed.jump) this.buy(at);
    if (pressed.kick || pressed.radio || pressed.map) this.close();
    // nothing else gets through while the menu is up
    Object.assign(intent, { x: 0, y: 0, lookX: 0, lookY: 0, gas: 0 });
    for (const key of BUTTONS) if (key !== 'map') intent.held[key] = intent.pressed[key] = false;
  }

  /** What the key on screen would do here, or null away from any counter. */
  prompt(): Text | null {
    const b = this.near();
    if (!b || state.get(Counter)?.id) return null;
    const { haul } = b;
    if (!haul) return b.trade === 'clinic' ? m.see_doctor : b.trade === 'claypot' ? m.order_claypot : m.deal;
    if (this.shut.has(b.id)) return null;
    if (this.meter <= 0) return () => m.rob({ sum: money(expected(haul, this.customer.level())) });
    const left = Math.ceil(HOLDUP - this.meter);
    return () => m.robbing({ seconds: left });
  }
  /** What to say at a robbed shop, where the key is free for something else. */
  notice(): Text {
    const b = this.near();
    if (!b || !this.shut.has(b.id)) return blank;
    // a real shop has no shutter to bring down
    return BUSINESSES.includes(b) ? m.shop_shut : m.till_empty;
  }
}
