/**
 * Language. Paraglide compiles `messages/*.json` into the typed functions in `m`. To add a language, add its tag to
 * `project.inlang/settings.json` and drop in one JSON file.
 */
import type { Gun } from './logic/arms';
import type { Text } from './logic/mission-machine';
import { m } from './paraglide/messages';
import { getLocale, type Locale, overwriteGetLocale } from './paraglide/runtime';
import { useStore } from './state/settings';

export { m } from './paraglide/messages';
export { isLocale, type Locale, locales } from './paraglide/runtime';

/** Each language in its own name. */
export const LANGUAGES: Record<Locale, string> = { 'yue-HK': '廣東話', 'en-HK': 'English' };

overwriteGetLocale(() => useStore.getState().settings.locale);
const label = () => {
  document.documentElement.lang = getLocale() === 'yue-HK' ? 'zh-Hant-HK' : getLocale();
};
label();
useStore.subscribe(label);

/** Places and vehicles carry both names because Hong Kong prints both on the real thing. */
export const nameOf = (n: { readonly name: string; readonly zh: string }) => (getLocale() === 'yue-HK' ? n.zh : n.name);
/** What a gun is called in the player's language. */
export const gunName = (gun: Gun) =>
  ({
    pistol: m.gun_pistol,
    tec9: m.gun_tec9,
    smg: m.gun_smg,
    shotgun: m.gun_shotgun,
    rifle: m.gun_rifle,
    sniper: m.gun_sniper,
    rpg: m.gun_rpg,
    grenade: m.gun_grenade,
    smoke: m.gun_smoke,
    flashbang: m.gun_flashbang,
    claypot: m.gun_claypot,
  })[gun]();
const format = (n: number, options: Intl.NumberFormatOptions) =>
  new Intl.NumberFormat(getLocale() === 'yue-HK' ? 'zh-HK' : 'en-HK', options).format(n);
export const money = (n: number) =>
  format(n, {
    style: 'currency',
    currency: 'HKD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  });
export const amount = (n: number) => format(n, { maximumFractionDigits: 0 });
export const distance = (metres: number) =>
  m.rec_km({ n: format(metres / 1000, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) });
export const duration = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? m.rec_minutes({ minutes })
    : m.rec_hours({ hours: amount(Math.floor(minutes / 60)), minutes: minutes % 60 });
};
export const percent = (n: number) => format(n, { style: 'percent' });
/** The title is a name, so it reads the same in every language. */
export const TITLE = { name: 'Dragon Tiger Hill', zh: '龍虎山' } as const;
export const blank: Text = () => '';
