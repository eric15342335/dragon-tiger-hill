/** Game flow as a statechart: the only place that decides what may happen when. */
import { assign, createActor, setup } from 'xstate';

type Downfall = 'nicked' | 'wiped';
type FlowEvent =
  | { type: 'READY' }
  | { type: 'START' }
  | { type: 'SCHOOL' }
  | { type: 'TITLE' }
  | { type: 'REJOIN' }
  | { type: 'PAUSE' }
  | { type: 'RESUME' }
  | { type: 'SCENE'; id: string; lines: number }
  | { type: 'NEXT' }
  | { type: 'SKIP' }
  | { type: 'CHOOSE' }
  | { type: 'PICKED' }
  | { type: 'DOWN'; how: Downfall }
  | { type: 'RESPAWN' }
  | { type: 'ENDING' }
  | { type: 'LOST' };

interface FlowContext {
  scene: string;
  line: number;
  lines: number;
  how: Downfall;
}
/** XState reads only the types of these; the values are never used. */
const TYPES: { context: FlowContext; events: FlowEvent } = {
  context: { scene: '', line: 0, lines: 0, how: 'nicked' },
  events: { type: 'READY' },
};

const flowMachine = setup({
  types: TYPES,
  guards: { more: ({ context }) => context.line + 1 < context.lines },
  actions: {
    open: assign(({ event }) => (event.type === 'SCENE' ? { scene: event.id, line: 0, lines: event.lines } : {})),
    advance: assign(({ context }) => ({ line: context.line + 1 })),
    fall: assign(({ event }) => (event.type === 'DOWN' ? { how: event.how } : {})),
  },
}).createMachine({
  id: 'flow',
  context: { scene: '', line: 0, lines: 0, how: 'nicked' },
  initial: 'loading',
  on: { LOST: '.lost' },
  states: {
    loading: { on: { READY: 'title' } },
    title: { on: { START: 'playing', SCHOOL: 'school' } },
    school: { on: { TITLE: 'title', REJOIN: 'scene' } },
    playing: {
      on: {
        PAUSE: 'paused',
        SCENE: { target: 'scene', actions: 'open' },
        CHOOSE: 'choice',
        DOWN: { target: 'down', actions: 'fall' },
        ENDING: 'ending',
      },
    },
    paused: { on: { RESUME: 'playing' } },
    scene: {
      on: { SCHOOL: 'school', NEXT: [{ guard: 'more', actions: 'advance' }, { target: 'playing' }], SKIP: 'playing' },
    },
    choice: { on: { PICKED: 'playing' } },
    down: { on: { RESPAWN: 'playing' } },
    ending: { on: { RESUME: 'playing' } },
    /** The graphics chip has dropped everything it held. Only loading the page again brings the picture back. */
    lost: { type: 'final' },
  },
});
export const flow = createActor(flowMachine);
export type Phase = ReturnType<typeof flow.getSnapshot>['value'];
export const phase = () => flow.getSnapshot().value;
