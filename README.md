# Dragon Tiger Hill 龍虎山

港大學生麥傑，幫人畫咗幾張水耕菜房嘅通風圖，點知係大麻場。毒販要佢收聲，警察要佢做證人，仲打緊風。

An open-world crime story on and around the University of Hong Kong. Kit Mak is an architecture student who drew ventilation plans for a lettuce farm. It turns out to grow cannabis. The dealers want him quiet, the police want him as a witness, and a typhoon is coming. Trouble makes the storm worse. It is spoken in Cantonese, with English in the settings.

![The Main Building from the air](docs/media/title.jpg)

|                                                                   |                                                               |
| ----------------------------------------------------------------- | ------------------------------------------------------------- |
| ![Riding past the Main Building at sunset](docs/media/campus.jpg) | ![A green minibus on Queen's Road West](docs/media/night.jpg) |

## Play

Open `Dragon Tiger Hill.html` in a current browser. It is one file and works without a connection. It uses WebGPU if the browser has it, and WebGL 2 if not. Add `?webgl` to the address to force WebGL 2.

|                                | Keyboard and mouse      | Gamepad                              |
| ------------------------------ | ----------------------- | ------------------------------------ |
| Move or steer                  | W A S D                 | Left stick                           |
| Look                           | Mouse                   | Right stick                          |
| Shoot                          | Left mouse button or J  | Right trigger, right bumper in a car |
| Aim                            | Right mouse button or K | Left trigger                         |
| Reload                         | R                       | B                                    |
| Change gun                     | X                       | D-pad up                             |
| Get in, get out, use           | E                       | Y                                    |
| Jump, open umbrella, handbrake | Space                   | A                                    |
| Sprint                         | Shift                   | Right bumper                         |
| Kick                           | Q                       | X                                    |
| Camera                         | C                       | Left bumper                          |
| Get unstuck                    | T                       | Select                               |
| Map, settings and pause        | M or Esc                | Start                                |
| Show or hide the key guide     | G                       | D-pad down                           |
| Next line of dialogue          | E, Enter or a click     | Y                                    |
| Skip a scene                   | X                       | D-pad up                             |

Phones get on-screen controls, Start fills the screen where the browser allows it, and the sights settle on the nearest gunman by themselves. Walk over someone you have beaten to take their ammunition.

If something goes wrong, Settings and the error screens have a button that copies a problem report as text. Nothing is sent by itself.

### Ride to Class · 騎牛返學

Kingsley suggested a bonus story. Pick **Ride to Class** on the title screen or during the phone call at the end of chapter four. The title shortcut reveals a plot point from that chapter.

The ox runs along University Street. Steer with **A / D**, the arrow keys, a left stick or the two touch buttons. Follow the stream chat to catch three windblown plans and reach Dot within 36 seconds. A missed page stops the ox until you line up with it. You can retry or go back to the same conversation. A win adds a line to either ending without changing the main story or your completion percentage.

[Bonus ride preview](docs/ride-to-class/ride.webp)

## Build

You need [Bun](https://bun.sh).

```sh
bun install
bun run dev          # http://localhost:5173
bun run check        # the fast checks
bun run verify       # those, plus a build and the browser tests
bun run playthrough  # a bot plays the whole story
bun run package      # writes release/
```

`bunx playwright install chromium` fetches the browser for the tests, and `bun run hooks` adds the checks to git.

[Architecture](docs/architecture.md), [performance](docs/performance.md), [library decisions](docs/decisions.md), [quality gates](docs/quality.md) and [design](DESIGN.md) are written down. Coding agents should start at [AGENTS.md](AGENTS.md).

## Put it on the web

There are two builds:

| Command             | Result                                       | For                                |
| ------------------- | -------------------------------------------- | ---------------------------------- |
| `bun run build`     | `dist/index.html`, one file of about 60 MB   | Your own computer: open or copy it |
| `bun run build:web` | `dist-web/`, separate files of 17 MB at most | Web hosts                          |

Cloudflare refuses any file over 25 MiB, so it cannot host the single file.

- **Cloudflare Workers:** build command `bun run build:web`, deploy command `npx wrangler deploy`. `wrangler.jsonc` holds the rest. On Cloudflare's machines `bun run build` also makes `dist-web/`.
- **Cloudflare Pages:** build command `bun run build:web`, output directory `dist-web`, no deploy command.
- **GitHub Pages:** set Settings > Pages > Source to "GitHub Actions". `.github/workflows/pages.yml` then runs every check on each push to `main`, and publishes it if they pass.

## Licence

AGPL-3.0-or-later. Assets by other people are listed in [CREDITS.md](CREDITS.md).

This is a personal, non-commercial project. It is not connected with the University of Hong Kong or with any other game. The story borrows its subject from Hong Kong news about cannabis cases. The people and events in it are made up.
