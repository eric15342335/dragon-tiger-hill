# Quality gates

| Gate                      | Tool                   | Passes when                                                                                                                           |
| ------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Format                    | oxfmt                  | No changes                                                                                                                            |
| Lint                      | oxlint, type-aware     | No errors in correctness, suspicious and performance, plus the extra rules in `.oxlintrc.json`                                        |
| Types                     | TypeScript 7, strict   | No errors                                                                                                                             |
| Suppressions and layering | ast-grep, `rules/`     | No matches                                                                                                                            |
| Unused code               | knip                   | Nothing unused                                                                                                                        |
| Rules                     | Vitest and fast-check  | Lines 95%, branches 90% in `src/logic`                                                                                                |
| Are the tests any good    | Stryker                | At least 88% of mutants killed                                                                                                        |
| The game itself           | Playwright             | Story, driving, menus, touch layout, no console errors, no outside requests                                                           |
| The build for web hosts   | Playwright, `SITE=web` | It starts from a folder, survives one failed download and plays offline                                                               |
| The story                 | `bun run playthrough`  | A bot finishes all five chapters with the player's own controls                                                                       |
| The scenery               | `bun run clipping`     | No fault of its fifteen kinds, among them holes, pits, floating edges, open steps, paving that runs into a building, and buried signs |
| Hands and guns            | `bun run poses`        | Both hands on every gun, no gun in a face, and barrels point where the body aims                                                      |
| The crowd                 | `bun run crowd`        | Nobody jumps, gets lost or paces on the spot for a minute                                                                             |
| Accessibility             | axe on every screen    | No WCAG 2.2 AA violations                                                                                                             |
| The page                  | Lighthouse             | Accessibility, best practices and SEO all 100                                                                                         |
| Workflows                 | actionlint and zizmor  | No findings                                                                                                                           |

CI runs these checks on every push to any branch (for Dependabot, via its pull requests), on pull requests, when triggered manually and on Mondays. The slow ones are skipped when they have passed before for the same files, not counting Markdown files, `docs/` and `.claude/`; a manual run and the one on Mondays leave nothing out. The mutation tests only try again what has changed. A newer commit on the same branch cancels the CI and platform runs for an older commit. Earlier commits in a push only run `bun run check`, up to the newest 20. New dependencies in a pull request are also checked for known faults and for licences that AGPL-3.0 cannot include.

Lighthouse prints a performance score that is not gated. Build servers have no graphics card, so the number says nothing about a player's machine.

CodeQL also runs on pushes to any branch (Dependabot's through their pull requests), on pull requests to `main`, by hand and once a week, using the settings in `.github/codeql.yml`. Its findings appear under Security on GitHub.

## Windows and macOS

`.github/workflows/platforms.yml` is a workflow of its own, so a fault there does not stop the site or a release. On every push, each system runs `bun run check`, `bun run package`, the build for web hosts and its test, which on macOS means in Safari's engine.

The tests in this table take up to 10 hours of runners. They run on pull requests, when started by hand, and on a push whose last commit message contains `[platforms]`. Their jobs are in `platforms-long.yml`, so that any other push shows one skipped line for all of them.

| System  | Also runs                                                                                                                                 |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | Chromium and Firefox for sound, keys, clipboard, fonts, layout and drawing; the playthrough and Lighthouse                                |
| macOS   | Every test in Safari's engine (desktop, and an iPhone in landscape) and in Firefox; Chromium for sound, keys, clipboard, fonts and layout |

The Safari projects run only with `WEBKIT=1`, as in `WEBKIT=1 bun run test:e2e --project webkit`.

Chromium draws on the processor with SwiftShader, and on Windows with WARP, which comes with Direct3D.

Where a system or engine cannot do a thing, its test checks what the game asked of it instead:

| Where                           | Instead                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------- |
| Safari's engine on a Mac        | Option+Tab reaches the buttons, as Tab passes over them there                                 |
| Safari's engine, an iPhone      | A stand-in fills the screen, so a real refusal or grant of full screen is not seen            |
| Engines without a notch to fake | The rules that ask for the notch are given its size                                           |
| A server with no sound device   | The level the music is set to is read, as it does not move there, and nothing hears it played |

Left to Linux:

| Left out                             | Why the result cannot differ                                                            |
| ------------------------------------ | --------------------------------------------------------------------------------------- |
| Workflow lint, CodeQL, commit checks | They read the files of the repository                                                   |
| Mutation tests, coverage and site    | Pure calculation in `src/logic`, and one site is published                              |
| Docker build                         | It builds a Linux image                                                                 |
| Clipping, crowd, poses               | Positions and angles worked out by the same Chromium engine, whatever it draws on       |
| Bench                                | A build server has no graphics card, so its times say nothing about these systems       |
| Playthrough and Lighthouse on macOS  | The same Chromium and software renderer as on Windows, which runs both                  |
| The web build in Chromium on macOS   | The same engine, service worker and software drawing as on Linux and Windows            |
| Rules and driving, Windows and macOS | The same Chromium engine as on Linux; the playthrough finishes the story on Windows too |
| Pictures in Chromium on macOS        | The same drawing on the processor as on Linux                                           |

## Numbers

The badges in the README come from `bun run coverage`. CI runs it after the tests and publishes the badges with the site, beside `badges/summary.json`.

| Badge          | Meaning                                                                                      |
| -------------- | -------------------------------------------------------------------------------------------- |
| Unit coverage  | Lines of `src/logic` run by a unit test                                                      |
| Mutation score | Share of deliberate bugs Stryker plants in `src/logic` that a unit test catches              |
| One per folder | Lines of that `src` folder run by a unit test or a Chromium browser test on desktop or phone |

Browser coverage shows that a line ran, not that anything checked what it did. A line the minifier folds into another is left out unless a unit test runs it. Colours: 90 and above bright green, 75 green, 60 yellow-green, 40 yellow, 20 orange, below that red.

To measure locally, empty `reports/v8` first. Run `bun run build`, then run `bun run test`, `bun run test:mutation`, `COVERAGE=1 bun run test:e2e`, and `bun run coverage`.

## No suppressions

ast-grep rejects disable comments, `@ts-ignore`, skipped or focused tests, double casts, hyphen divider comments, React effects and text typed into components. oxlint also reports unused directives.

These are the exceptions. Each is configuration in one place, with a reason.

| Exception                                                     | Reason                                                                                   |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `react/react-in-jsx-scope` is off                             | The compiler inserts the import                                                          |
| The react-perf plugin is not enabled                          | React Compiler memoises, and the plugin asks for the code the compiler makes unnecessary |
| CSS and the DOM shim may be imported for their effects        | They export nothing                                                                      |
| `vitest/valid-expect` allows two arguments                    | The second is Vitest's failure message                                                   |
| `.claude/`, `src/paraglide/` and `src/assets/` are not linted | Other people's code and generated files                                                  |
| knip ignores `@inlang/plugin-message-format`                  | It is loaded by `project.inlang/settings.json`, which knip does not read                 |
| zizmor's `self-repository` audit is off                       | actionlint 1.7.12 rejects the syntax it asks for                                         |
