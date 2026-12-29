/** What the player has done so far, in numbers. */
import { useId } from 'react';

import { amount, distance, duration, gunName, m, money, nameOf, percent } from '../i18n';
import { ORDER } from '../logic/arms';
import { SIGNALS } from '../logic/heat';
import type { Text } from '../logic/mission-machine';
import { EXPENSES, type Expense, type Records, RIDES, type Source, SOURCES, total, VICTIMS } from '../logic/records';
import { useStore } from '../state/settings';
import { useGame } from './context';

type Row = readonly [label: string, value: string, sum?: true];
const VICTIM: Record<(typeof VICTIMS)[number], Text> = {
  officer: m.rec_officer,
  wat: m.rec_wat,
  sung: m.rec_sung,
  crew: m.rec_crew,
  bystander: m.rec_bystander,
};
const FROM: Record<Source, Text> = {
  mission: m.rec_from_mission,
  job: m.rec_from_job,
  robbery: m.rec_from_robbery,
  loot: m.rec_from_loot,
  tiger: m.rec_from_tiger,
  photo: m.rec_from_photo,
};
const ON: Record<Expense, Text> = {
  arms: m.rec_on_arms,
  doctor: m.rec_on_doctor,
  drugs: m.rec_on_drugs,
  food: m.rec_on_food,
  bribe: m.rec_on_bribe,
  fine: m.rec_on_fine,
  claim: m.rec_on_claim,
  tram: m.tram_ride,
};

/** A row for something with many kinds, which is left out while there is none of it. */
const some = (label: string, n: number | undefined, show = amount): Row[] => (n ? [[label, show(n)]] : []);

function Group({ title, rows }: { readonly title: string; readonly rows: readonly Row[] }) {
  const id = useId();
  if (!rows.length) return null;
  return (
    <section aria-labelledby={id} className="mb-8 break-inside-avoid">
      <h3 id={id} className="text-xl font-bold">
        {title}
      </h3>
      <dl>
        {rows.map(([label, value, sum]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 border-b border-soot/20 py-1.5">
            <dt className={sum && 'font-bold'}>{label}</dt>
            <dd className="shrink-0 font-bold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const killed = (r: Records): Row[] => [
  [m.rec_total(), amount(total(r, 'killed')), true],
  ...VICTIMS.map((who): Row => [VICTIM[who](), amount(r[`killed.${who}`] ?? 0)]),
];
const weapons = (r: Records): Row[] => [
  ...ORDER.flatMap((gun) => some(gunName(gun), r[`weapon.${gun}`])),
  ...some(gunName('claypot'), r['weapon.claypot']),
  ...some(m.rec_vehicle(), r['weapon.vehicle']),
  ...some(m.rec_kick(), r['weapon.kick']),
  ...some(m.gun_umbrella(), r['weapon.umbrella']),
];
const fighting = (r: Records): Row[] => [
  [m.rec_fired(), amount(r.fired ?? 0)],
  [m.rec_hit(), amount(r.hit ?? 0)],
  ...some(m.rec_accuracy(), (r.hit ?? 0) / (r.fired ?? 1), percent),
  [m.rec_head(), amount(r.head ?? 0)],
  [m.rec_threw(), amount(r.threw ?? 0)],
  [m.rec_kicked(), amount(r['struck.kick'] ?? 0)],
  [m.rec_beaten(), amount(r['struck.umbrella'] ?? 0)],
  [m.rec_arrested(), amount(r.arrested ?? 0)],
  [m.rec_downed(), amount(r.downed ?? 0)],
  ...SIGNALS.flatMap((n) => some(m.rec_signal({ n }), r[`signal.${n}`])),
];
const earnings = (r: Records): Row[] => [
  [m.rec_earned(), money(total(r, 'earned')), true],
  ...SOURCES.flatMap((from) => some(FROM[from](), r[`earned.${from}`], money)),
  [m.rec_spent(), money(total(r, 'spent')), true],
  ...EXPENSES.flatMap((on) => some(ON[on](), r[`spent.${on}`], money)),
  [m.rec_bought(), amount(r.bought ?? 0)],
  [m.rec_robbed(), amount(r.robbed ?? 0)],
  [m.rec_bribe_taken(), amount(r['bribe.taken'] ?? 0)],
  [m.rec_bribe_refused(), amount(r['bribe.refused'] ?? 0)],
];
const exploring = (r: Records): Row[] => [
  [m.rec_time(), duration(r.seconds ?? 0)],
  [m.rec_foot(), distance(r['metres.foot'] ?? 0)],
  [m.rec_umbrella(), distance(r['metres.umbrella'] ?? 0)],
  [m.rec_fell(), amount(r.fell ?? 0)],
  [m.rec_passed(), amount(r.passed ?? 0)],
  [m.rec_job_food(), amount(r['job.food'] ?? 0)],
  [m.rec_job_race(), amount(r['job.race'] ?? 0)],
  [m.rec_job_fare(), amount(r['job.fare'] ?? 0)],
  [m.rec_found(), amount(r.found ?? 0)],
  [m.rec_photographed(), amount(r.photographed ?? 0)],
];

export function RecordsPage() {
  const r = useStore((s) => s.save.records);
  const { models } = useGame().vehicleRegistry;
  const driving: Row[] = [
    [m.rec_driven(), distance(RIDES.reduce((sum, kind) => sum + (r[`metres.${kind}`] ?? 0), 0)), true],
    ...RIDES.flatMap((kind) => some(nameOf(models[kind]), r[`metres.${kind}`], distance)),
    [m.rec_top(), m.rec_kmh({ n: amount((r.top ?? 0) * 3.6) })],
    [m.rec_boarded(), amount(r.boarded ?? 0)],
    [m.rec_stolen(), amount(r.stolen ?? 0)],
    [m.rec_crashed(), amount(r.crashed ?? 0)],
    [m.rec_knocked(), amount(r.knocked ?? 0)],
    [m.rec_wrecked(), amount(r.wrecked ?? 0)],
    [m.rec_honked(), amount(r.honked ?? 0)],
  ];
  return (
    <div className="gap-10 md:columns-2">
      <Group title={m.rec_killed()} rows={killed(r)} />
      <Group title={m.rec_weapon()} rows={weapons(r)} />
      <Group title={m.rec_fighting()} rows={fighting(r)} />
      <Group title={m.rec_driving()} rows={driving} />
      <Group title={m.rec_money()} rows={earnings(r)} />
      <Group title={m.rec_exploring()} rows={exploring(r)} />
    </div>
  );
}
