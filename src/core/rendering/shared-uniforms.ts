import { renderGroup, uniform } from 'three/tsl';
/** Uniforms shared by every material: weather, light and time of day. */
import { Color, Vector2, Vector3, Vector4 } from 'three/webgpu';
export const U = {
  minutes: uniform(0),
  vanStop: uniform(new Vector2(10000, 10000)),
  night: uniform(0),
  wet: uniform(0),
  storm: uniform(0),
  flash: uniform(0),
  t: uniform(0),
  wind: uniform(new Vector2(1, 0.3)),
  gust: uniform(0.2),
  player: uniform(new Vector3()),
  /** Share of the usual viewing distance that small things keep. It drops when the processor is late. */
  reach: uniform(1),
  /** Where the sun or moon stands in the sky, and where its light comes from. The two differ around sunset. */
  orb: uniform(new Vector3(0.3, 0.4, 0.2)),
  sunDir: uniform(new Vector3(0.3, 0.4, 0.2)),
  sunCol: uniform(new Color(1, 0.8, 0.6)),
  /** Strength of the sun or moon, and of the sky's own light. */
  sunPower: uniform(3),
  ambient: uniform(1),
  /** One soft light for the phone renderer, which has no lamps: your surroundings, headlights or a muzzle flash. */
  lantern: uniform(new Vector4(0, 0, 0, 0.004)),
  lanternCol: uniform(new Color(0, 0, 0)),
  zenith: uniform(new Color(0x3b6fae)),
  horizon: uniform(new Color(0xffb98a)),
  glow: uniform(new Color(0xff7a4a)),
  fogDensity: uniform(0.0009),
  speed: uniform(0),
  hurt: uniform(0),
  brake: uniform(0),
  siren: uniform(0),
  exposure: uniform(1),
};
/** By default every object keeps, compares and uploads its own copy of these. One copy a frame is enough. */
for (const u of Object.values(U)) u.setGroup(renderGroup);
