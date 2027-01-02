# Working on Dragon Tiger Hill

Use Bun. Do not add another lockfile.

| When                                              | Run                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| After every change (about 5 seconds)              | `bun run check`                                                           |
| Before you say you are finished (about 2 minutes) | `bun run verify`                                                          |
| One unit test file                                | `bunx vitest run tests/unit/heat.test.ts`                                 |
| One browser test                                  | `bunx playwright test -g "finale"`                                        |
| To see the game                                   | `bun run build && bun run shot --chapter 2`, then open `reports/shot.jpg` |

CI runs these same scripts. If Playwright cannot download a browser, set `CHROMIUM_PATH` in `.env.local`.

## Tools that already exist

Use these before you write another one. All of them except `bun run references` need a build first and write to `reports/`. On Windows with a graphics card, put `GPU=fast` in front of these and of Playwright to finish sooner. CI draws on the processor, so run once without it before you push.

| To find out                                                           | Run                                                                |
| --------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Whether the story can be finished, and how long each step takes       | `bun run playthrough`, or `--chapters 3 --verbose` for one chapter |
| Whether scenery clips, floats, leaves gaps or steps, or blocks a lane | `bun run clipping`                                                 |
| How many draw calls, triangles and milliseconds a phone frame takes   | `bun run bench --tier medium --label mine`                         |
| How smooth a ride is on this computer's own graphics chip             | `GPU=1 bun run drive --webgpu`, and `--throttle 4` for a slow one  |
| How Firefox compares with Chromium on the same scenes                 | `GPU=1 bun run bench --browser chromium,firefox --runs 3`          |
| Which material costs the most                                         | `bun run profile --spot campus`                                    |
| How eight places look at once, at any hour and weather                | `bun run tour --tier medium --minutes 1200 --storm 0.5`            |
| How one place or chapter looks                                        | `bun run shot`, see `.claude/skills/playtest`                      |
| Whether hands hold their guns, clear of the face and aimed straight   | `bun run poses`                                                    |
| Whether pedestrians jump, get lost or pace up and down                | `bun run crowd`                                                    |
| What the real places look like, to compare the map with them          | `bun run references`, see `references/README.md`                   |

To compare with an older version, build it in a `git worktree` and pass its page with `--page`. How to measure, the known limits and what was tried are in [performance](docs/performance.md).

After changing streets, buildings or anything solid, rebuild the map that people walk on: `bun run build && bun run navigation && bun run build`. A browser test fails if you forget.

After that, or after any change to the scenery, also run `GPU=fast bun run sight && bun run build`. It works out what can be seen from where, takes about five minutes on a fast graphics card, and has a test of its own. Without it every player gets a lower frame rate. [Changing the map](docs/map-changes.md) explains both.

## Things the code will not tell you

- The players are from Hong Kong. Dialogue is spoken Cantonese (係, 嘅, 唔, 喺), never written Chinese (是, 的, 不, 在). Write the Cantonese line first and the English one from it. A test rejects the common mistakes, but it cannot judge tone, so read lines aloud.
- Trouble is weather. The wanted level is the Observatory's typhoon signal: 1, 3, 8, 9, 10. There is no signal 2 or 5. Keep new systems tied to the storm.
- Places and street shops are real. Check a source before adding a fact about HKU.
- The story is about a cannabis ring, told from the side of someone who gets caught up in it. Do not explain how to grow, sell or hide drugs, and do not make using them look good.
- This is a violent action game for adults. Everyone on the street can be shot, blown up, run over and killed; the others scream and run, and a death is a serious crime that raises the signal. The one exception is the President's car: whoever it runs over on the HKU campus is no crime. The dead stay down until they are removed out of view. Story characters cannot be hit. Keep the gore stylised: no torture, nothing sexual, no children, and nothing that teaches how to make a weapon.
- There are two renderers. The low and medium tiers use `src/world/material-factory/lite-material-factory.ts`, with one short shader per surface and no lights except one movable lantern. High and ultra use `src/world/material-factory/standard-material-factory.ts`. Look at both after changing how something is lit.
- Every asset needs an entry in `CREDITS.md`, including the credits text in `messages/`.
- WebGPU canvases come out blank in headless screenshots. Tests use `?webgl`. Shaders are written in TSL and must work on both backends.
- `?e2e` stops the frame loop and puts `game` and `flow` on `window`. Step time with `game.tick(1 / 30)`.

## Rules with teeth

A failing check is a problem in the code. Do not add disable comments, skip tests, cast through `unknown`, lower a threshold or widen an ignore list to get past one. If a rule is wrong for this project, say so in your summary and leave it failing. The few exceptions that exist are explained in `docs/quality.md`.

Never edit these by hand:

| Path                                      | Comes from                                                       |
| ----------------------------------------- | ---------------------------------------------------------------- |
| `src/paraglide/`                          | `bun run messages`, from `messages/*.json`                       |
| `src/assets/fonts/`                       | `bun run fonts`. Run it whenever you add a new Chinese character |
| `src/assets/*.json`, `src/assets/people/` | `bun run assets`                                                 |
| `src/assets/audio/`                       | `bun scripts/bake-audio.ts`, needs ffmpeg                        |
| `src/assets/surfaces/`                    | `bun scripts/bake-surfaces.ts`                                   |
| `src/assets/navigation/`                  | `bun run navigation`                                             |
| `src/world/sight/*.bin`                   | `bun run sight`                                                  |
| `.claude/skills/` except `playtest`       | Other people's skills, pinned in `skills-lock.json`              |

## Finishing

Asked to merge or review a pull request? Follow [CONTRIBUTING.md](CONTRIBUTING.md), all eight parts, without being asked for each.

Show evidence. For a change to rules, that is a test that failed before and passes now. For anything visible, take a shot at desktop size and at 844x390 and look at both.

More: [changing the map](docs/map-changes.md), [performance](docs/performance.md), [architecture](docs/architecture.md), [library decisions](docs/decisions.md), [quality gates](docs/quality.md), [interface design](DESIGN.md), [product](PRODUCT.md).
