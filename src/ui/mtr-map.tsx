/** Interactive Hong Kong MTR system map with crossed-off unbuilt stations and a station exit picker. */
import { useTrait } from 'koota/react';
import { type PointerEvent, useRef, useState } from 'react';

import { m, nameOf } from '../i18n';
import { builtStations, MTR_STATIONS, MTR_VIEWBOX, mtrStation, type MtrStation } from '../logic/mtr';
import { Transit, world } from '../state/observable-traits';
import { useGame } from './context';
import { isTouch } from './fullscreen';
import { Key } from './key';
import systemMap from './mtr/system-map.webp';

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

interface View {
  zoom: number;
  x: number;
  y: number;
}

const DEFAULT_VIEW: View = { zoom: 1, x: MTR_VIEWBOX.width / 2, y: MTR_VIEWBOX.height / 2 };

function clampView(v: View): View {
  const zoom = clamp(v.zoom, MIN_ZOOM, MAX_ZOOM);
  const hw = MTR_VIEWBOX.width / (2 * zoom);
  const hh = MTR_VIEWBOX.height / (2 * zoom);
  return {
    zoom,
    x: clamp(v.x, hw, MTR_VIEWBOX.width - hw),
    y: clamp(v.y, hh, MTR_VIEWBOX.height - hh),
  };
}

function MtrRoundel() {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 28" className="size-7 shrink-0">
      <circle cx="14" cy="14" r="13" fill="#9e1744" stroke="#15120f" strokeWidth="1.5" />
      <rect x="12.7" y="6.2" width="2.6" height="15.6" fill="#ffffff" />
      <path d="M 8.5 7.5 A 6.5 6.5 0 0 0 19.5 7.5" fill="none" stroke="#ffffff" strokeWidth="2.4" />
      <path d="M 8.5 20.5 A 6.5 6.5 0 0 1 19.5 20.5" fill="none" stroke="#ffffff" strokeWidth="2.4" />
    </svg>
  );
}

function ExitPicker({ station }: { readonly station: MtrStation }) {
  const game = useGame();
  return (
    <section
      aria-label={`${nameOf(station)}: ${m.mtr_choose_exit()}`}
      className="plate pointer-events-auto absolute top-1/2 left-1/2 flex max-h-[90dvh] w-[min(42rem,94vw)] flex-col -translate-1/2 overflow-hidden p-0"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-soot bg-[#0071CE] px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-3">
          <MtrRoundel />
          <h2 className="min-w-0 text-2xl leading-tight font-bold">{nameOf(station)}</h2>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              game.selectMtrStation('');
            }}
            className="flex min-h-12 items-center gap-2 rounded-[3px] border-[3px] border-soot bg-enamel px-3 text-sm font-bold text-soot pointer-fine:min-h-9"
          >
            {m.mtr_back()}
          </button>
          <button
            type="button"
            onClick={() => {
              game.closeMtr();
            }}
            className="flex min-h-12 items-center gap-2 rounded-[3px] border-[3px] border-soot bg-enamel px-3 text-sm font-bold text-soot pointer-fine:min-h-9"
          >
            {m.mtr_close()}
          </button>
        </div>
      </header>
      <ul className="grid min-h-0 grid-cols-1 gap-2.5 overflow-y-auto bg-enamel p-3 sm:grid-cols-2">
        {station.exits.map((exit) => (
          <li key={exit.code}>
            <button
              type="button"
              data-exit={exit.code}
              onClick={() => {
                game.travelMtr(station.id, exit.code);
              }}
              className="flex min-h-14 w-full items-center gap-3 rounded-[3px] border-[3px] border-soot bg-white px-3 py-2 text-left text-soot hover:bg-sodium focus-visible:bg-sodium focus-visible:outline-none"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[3px] border-[3px] border-soot bg-[#ffd344] font-display text-lg leading-none font-bold text-soot">
                {exit.code}
              </span>
              <span className="min-w-0 leading-tight">
                <span className="block text-sm font-bold text-[#005aa8]">{m.mtr_exit_badge({ code: exit.code })}</span>
                <span className="block text-base font-bold text-soot">{nameOf(exit)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SystemMap({ from }: { readonly from: string }) {
  const game = useGame();
  const [view, setView] = useState<View>(DEFAULT_VIEW);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const open = builtStations();
  const unbuilt = MTR_STATIONS.filter((s) => !s.built);

  const vw = MTR_VIEWBOX.width / view.zoom;
  const vh = MTR_VIEWBOX.height / view.zoom;
  const vx = view.x - vw / 2;
  const vy = view.y - vh / 2;

  const zoomBy = (factor: number) => {
    setView((cur) => clampView({ ...cur, zoom: cur.zoom * factor }));
  };

  const down = (e: PointerEvent<SVGSVGElement>) => {
    if (view.zoom <= 1) return;
    const target = e.target;
    if (target instanceof Element && target.closest('[data-station]')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current || drag.current.id !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = Math.max(vw / rect.width, vh / rect.height);
    const dx = (e.clientX - drag.current.x) * scale;
    const dy = (e.clientY - drag.current.y) * scale;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    setView((cur) => clampView({ ...cur, x: cur.x - dx, y: cur.y - dy }));
  };
  const up = () => {
    drag.current = null;
  };

  return (
    <section
      aria-label={m.mtr_title()}
      className="plate pointer-events-auto absolute top-1/2 left-1/2 flex h-[min(92dvh,48rem)] w-[min(96vw,74rem)] flex-col -translate-1/2 overflow-hidden p-0"
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b-[3px] border-soot bg-enamel px-3 py-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <MtrRoundel />
          <h2 className="text-lg font-bold text-soot">{m.mtr_title()}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-1 text-xs font-bold text-soot sm:flex">
            <span aria-hidden="true" className="text-sm leading-none font-bold text-taxi">
              {'✕'}
            </span>
            {m.mtr_legend_unbuilt()}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label={m.mtr_zoom_out()}
              onClick={() => {
                zoomBy(0.75);
              }}
              className="flex size-10 items-center justify-center rounded-[3px] border-2 border-soot bg-white text-base font-bold text-soot pointer-fine:size-8"
            >
              {'−'}
            </button>
            <button
              type="button"
              aria-label={m.mtr_zoom_in()}
              onClick={() => {
                zoomBy(1.35);
              }}
              className="flex size-10 items-center justify-center rounded-[3px] border-2 border-soot bg-white text-base font-bold text-soot pointer-fine:size-8"
            >
              {'+'}
            </button>
            <button
              type="button"
              onClick={() => {
                setView(DEFAULT_VIEW);
              }}
              className="flex min-h-10 items-center rounded-[3px] border-2 border-soot bg-white px-2 text-xs font-bold text-soot pointer-fine:min-h-8"
            >
              {m.mtr_zoom_reset()}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              game.closeMtr();
            }}
            className="flex min-h-10 items-center gap-1.5 rounded-[3px] border-[3px] border-soot bg-white px-3 text-sm font-bold text-soot pointer-fine:min-h-8"
          >
            {m.mtr_close()}
            {!isTouch && (
              <span aria-hidden="true">
                <Key>Q</Key>
              </span>
            )}
          </button>
        </div>
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#cae4f2]">
        <svg
          viewBox={`${vx} ${vy} ${vw} ${vh}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          className={`size-full touch-none select-none ${view.zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''}`}
        >
          <image href={systemMap} x="0" y="0" width={MTR_VIEWBOX.width} height={MTR_VIEWBOX.height} />

          {unbuilt.map((s) => (
            <g key={s.id} data-unbuilt={s.id} aria-hidden="true">
              <path
                d={`M ${s.x - 10} ${s.y - 10} L ${s.x + 10} ${s.y + 10} M ${s.x + 10} ${s.y - 10} L ${s.x - 10} ${s.y + 10}`}
                stroke="#ffffff"
                strokeWidth="6.5"
                strokeLinecap="round"
              />
              <path
                d={`M ${s.x - 10} ${s.y - 10} L ${s.x + 10} ${s.y + 10} M ${s.x + 10} ${s.y - 10} L ${s.x - 10} ${s.y + 10}`}
                stroke="#c3201a"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
            </g>
          ))}

          {open.map((s) => {
            const isHere = s.id === from;
            return (
              <g key={s.id}>
                {isHere && (
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r="20"
                    fill="none"
                    stroke="#ffb454"
                    strokeWidth="4.5"
                    className="pointer-events-none"
                  />
                )}
                <circle
                  cx={s.x}
                  cy={s.y}
                  r="14.5"
                  fill="none"
                  stroke="#0071CE"
                  strokeWidth="4.5"
                  className="pointer-events-none"
                />
                <foreignObject x={s.x - 44} y={s.y - 24} width={88} height={82}>
                  <button
                    type="button"
                    data-station={s.id}
                    aria-label={isHere ? `${nameOf(s)} (${m.mtr_here()})` : nameOf(s)}
                    onClick={() => {
                      game.selectMtrStation(s.id);
                    }}
                    className="size-full cursor-pointer rounded-md bg-transparent focus-visible:outline-4 focus-visible:outline-sodium"
                  />
                </foreignObject>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}

/** Mounted overlay for the interactive MTR map and station exit selector. */
export function MtrMap() {
  const transit = useTrait(world, Transit);
  if (!transit?.open) return null;
  const selected = transit.station ? mtrStation(transit.station) : undefined;
  if (selected) return <ExitPicker station={selected} />;
  return <SystemMap from={transit.from} />;
}
