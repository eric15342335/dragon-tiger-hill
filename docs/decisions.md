# Library decisions

What each part uses and what it was weighed against, as of December 2026.

| Need                   | Chosen                                             | Also considered                                                                                              |
| ---------------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Rendering              | three.js WebGPURenderer with TSL, WebGL 2 fallback | Babylon.js, PlayCanvas. TSL lets one shader source serve both backends                                       |
| Physics, cars, walking | Rapier                                             | Jolt. ecctrl needs React Three Fiber                                                                         |
| Live state             | koota                                              | miniplex has no reactive React hooks of the same kind. bitECS is lower level than a game this size needs     |
| Flow                   | XState 5                                           | robot, hand-written reducers                                                                                 |
| Settings               | Zustand with Zod                                   | Jotai, Valtio, TanStack Store                                                                                |
| Translation            | Paraglide JS 3.5                                   | See below                                                                                                    |
| Camera                 | camera-controls                                    | OrbitControls, a hand-written rig                                                                            |
| Keyboard and gamepad   | ritmo                                              | tinykeys has no gamepad support                                                                              |
| Touch stick            | nipplejs                                           |                                                                                                              |
| Music and effects      | Tone.js                                            | Howler plays files but does not synthesise, and engines and weather are still made in code                   |
| Interface sounds       | cuelume                                            |                                                                                                              |
| Failed downloads       | p-retry                                            | A manual retry loop. On a web host the game is many files, and one lost download would stop it from starting |
| Offline play           | A service worker of our own (vite.offline.ts)      | vite-plugin-pwa and Serwist need more setup, and we want the page from the network first                     |
| Walking and crowds     | recast-navigation                                  | yuka steers without knowing where the walls are, so people drifted                                           |
| Fewer triangles        | meshoptimizer                                      | three's SimplifyModifier, which has no WebAssembly                                                           |
| Clipping checks        | three-mesh-bvh                                     | Rapier queries see collision shapes only, not what is drawn                                                  |
| Road graph and GPS     | graphology                                         | ngraph                                                                                                       |
| Menus                  | Radix                                              | Base UI, Ark UI                                                                                              |
| Trees                  | EZ-Tree, baked                                     |                                                                                                              |
| Sun position           | suncalc                                            |                                                                                                              |

## Translation

Most text in the game is written by the mission director and the frame loop, outside React. Paraglide gives plain typed functions, needs no provider, and fails the build on a missing key. Lingui also compiles its messages, but its macros are designed for text inside JSX. i18next and use-intl look keys up at run time. Intlayer's per-component dictionaries solve a loading problem that a single-file build does not have. wuchale was still young.

## Ready-made assets

Recordings, photographed surfaces, guns, people and their motion are other people's work under CC0 or MIT. Ready-made car packs were looked at and left out. The free ones are stylised low-poly sets with no Hong Kong taxis, green minibuses or trams, and they look like toys next to photographed stone. The one ready-made car is the Harbour GT, under CC BY 4.0.

## Tried and dropped

- Takram's atmosphere and clouds. They work at planet scale and the clouds need WebGL.
- three's WaterMesh draws the scene a second time.
- webgpu-grass does not run on WebGL.
- tsl-textures costs too much per pixel for surfaces this large.
