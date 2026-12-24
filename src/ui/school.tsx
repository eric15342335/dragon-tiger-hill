import { useCallback, useState } from 'react';

import { m } from '../i18n';
import { useGame } from './context';

function Streamer({ frame }: { readonly frame: number }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className="size-12 shrink-0">
      <rect x="1" y="1" width="62" height="62" rx="14" fill="#133338" />
      <path d="M10 31Q12 -2 38 7Q54 10 54 31" fill="none" stroke="#52edc3" strokeWidth="4" />
      <path fill="#fd9146" d="M6 64Q9 49 32 49T58 64Z" />
      <path fill="#713627" d="M25 45h14v11q-7 7-14 0Z" />
      <path fill="#a95836" d="M13 20Q13 8 32 9T51 20L49 39Q48 49 36 53H28Q16 49 15 39Z" />
      <path fill="#231c25" d="M13 28L9 13L17 15L16 6L27 10L32 3L37 8L50 6L48 12L54 14L51 28L44 18Q31 24 19 18Z" />
      <path fill="#ffb44b" d="M12 17L51 14L52 21L12 23Z" />
      <path fill="#173036" d="M11 24H53L50 34L36 35L32 29L27 35L14 34Z" />
      <path fill="#54fada" d="M15 26H26L20 32ZM36 26H48L42 32Z" />
      <path d="M28 37L32 35L36 37Z" fill="#552317" />
      <ellipse cx="32" cy="44" rx={frame % 2 ? 7 : 5} ry={frame % 2 ? 3 : 6} fill="#291728" />
      <path d="M27 41H37" stroke="#fff" strokeWidth="2" />
      <path d="M9 25V37M55 25V37" stroke="#52edc3" strokeWidth="7" />
      <path d="M54 34L49 46H41" fill="none" stroke="#163336" strokeWidth="3" />
      <circle cx="41" cy="46" r="3" fill="#163336" />
    </svg>
  );
}

export function School() {
  const game = useGame();
  const run = game.school;
  const [, refresh] = useState(0);
  const bind = useCallback(() => game.onDisplay(() => refresh((n) => n + 1), 10), [game]);
  if (!run) return null;
  const c = run.course;
  const won = c.index === 4;
  const steer = (dir: number, label: string) => (
    <button
      type="button"
      aria-label={label}
      className="plate plain min-h-16 min-w-20 touch-none text-3xl select-none"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        run.steer(dir);
      }}
      onLostPointerCapture={() => {
        if (run.turn === dir) run.steer(0);
      }}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') run.steer(dir);
      }}
      onKeyUp={() => {
        run.steer(0);
      }}
      onBlur={() => {
        run.steer(0);
      }}
    >
      {dir < 0 ? '←' : '→'}
    </button>
  );
  const direction = c.target.z - c.z;
  return (
    <main ref={bind} className="clear pointer-events-auto absolute inset-0">
      <button className="plate plain absolute top-3 right-3 min-h-12" type="button" onClick={() => game.exitSchool()}>
        {game.schoolFromScene ? m.ox_rejoin() : m.ox_back()}
      </button>
      {run.started && !c.done ? (
        <>
          <div className="plate absolute top-3 left-3 flex items-center gap-4 px-4 py-2 text-xl font-bold tabular-nums">
            <span>{m.ox_unit({ s: Math.ceil(c.seconds) })}</span>
            <span>{c.index < 3 ? m.ox_plan({ n: c.index + 1 }) : m.ox_dot()}</span>
            <span className="text-2xl">{Math.abs(direction) < 0.88 ? '↑' : direction > 0 ? '→' : '←'}</span>
          </div>
          <div className="absolute inset-x-4 bottom-4 flex items-end justify-between gap-3">
            {steer(-1, m.ox_left())}
            <div className="plate flex max-w-lg items-center gap-3 px-3 py-2 text-base leading-snug">
              <Streamer frame={Math.floor(c.elapsed * 4)} />
              <div>
                <span className="text-sm font-bold">{m.ox_air()}</span>
                <p>{[m.ox_line1, m.ox_line2, m.ox_line3, m.ox_line4][c.index]()}</p>
              </div>
            </div>
            {steer(1, m.ox_right())}
          </div>
        </>
      ) : (
        <section className="plate absolute bottom-4 left-4 max-h-[74%] w-[min(26rem,42vw)] overflow-auto p-5 text-lg leading-snug short:p-3 short:text-base">
          <p className="text-sm font-bold">
            {m.ox_by()} · {m.ox_flash()}
          </p>
          <h2 className="my-2 text-3xl font-bold short:text-xl">
            {c.done ? (won ? m.ox_win() : m.ox_late()) : m.ox_title()}
          </h2>
          <p>{c.done ? (won ? m.ox_closing() : m.ox_fail()) : m.ox_story()}</p>
          {!c.done && <p className="mt-2">{m.ox_hint()}</p>}
          <button
            className="arrow mt-4 min-h-12 short:mt-2"
            type="button"
            onClick={() => {
              run.begin();
            }}
          >
            {c.done ? m.ox_again() : m.ox_start()}
          </button>
        </section>
      )}
    </main>
  );
}
