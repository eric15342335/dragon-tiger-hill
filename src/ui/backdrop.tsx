/** The pictures behind the loading screen and the title, painted by `bun run title-art`, with weather moving over them. */
import { useSelector } from '@xstate/react';

import { flow } from '../state/flow-machine';
import chase from './title/chase.webp';
import main from './title/main.webp';
import neon from './title/neon.webp';
import skyline from './title/skyline.webp';
import tram from './title/tram.webp';

export function Backdrop() {
  const shown = useSelector(flow, (s) => s.value === 'loading' || s.value === 'title');
  if (!shown) return null;
  return (
    <div aria-hidden="true" className="backdrop">
      {[skyline, main, tram, neon, chase].map((src) => (
        <img key={src} src={src} alt="" />
      ))}
      <div className="backdrop-rain" />
      <div className="backdrop-flash" />
      <div className="backdrop-shade" />
    </div>
  );
}
