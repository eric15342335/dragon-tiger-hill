# Comparing the map with the real place

This folder is for whoever corrects the map later: positions, routes, terrain, the look of buildings, and buildings that are missing. Nothing here is loaded by the game.

[`map-task.md`](map-task.md) is a complete task for a coding agent that corrects the map, and `research/` holds the reports it builds on.

`places.json` lists each real place in the game, where it is, which code builds it, and photos, plans and maps of it. The files themselves are not in Git. A script downloads them.

```sh
bun run references                     # everything into references/files/, about 160 MB
bun run references --place main-library
bun run references --check             # only ask whether the addresses still answer
bun run build && bun run references --shots   # also a picture of the game at each place
```

Then read `references/files/index.json`. It joins every file with its place, its position in the game, the code that builds it and, with `--shots`, `game.jpg` from the same place.

## What is in places.json

| Part                                | Meaning                                                                                                                |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `map`                               | The conversion between the game and the real world, the points it comes from, and maps of the whole area               |
| `places`                            | Places the game has. `game` is its position there, and `from` is a spot to look at it. `source` is the file and symbol |
| `missing`                           | Notable real places inside the same area that the game does not have. The list is not complete                         |
| `used`                              | Whether the game was built from this reference. It needs `evidence`                                                    |
| `checked`                           | Somebody opened the file and it shows what `side` and `use` say                                                        |
| `download` is null                  | The site needs a choice on a page, or does not allow scripts. Open the page yourself                                   |
| `streetView` in the generated index | A link for a person to open. Do not download from it                                                                   |

Photographs are comparison material and are not redistributed.

Photos come from Wikimedia Commons at up to 1920 pixels, because Wikimedia blocks scripts that take many originals. If it still asks for a break, the script says so, and running it again later fetches the rest. If it refuses because of its robot policy, open the pages by hand. That policy asks for a contact in the User-Agent, which `scripts/lib/fetch.ts` sends to Wikimedia. Remove `/thumb/` and the last part of the address for the original. Every photo has its own author and licence, so look at both before copying anything from one into the game. `CREDITS.md` lists what the game itself uses.

## The maps

- `openstreetmap.json`: roads, steps, tram, coast, and building outlines, many with `building:levels`.
- `government-buildings.geojson`: every building outline with `BaseHeight` and `TopHeight` in metres and `Storeys`. This is the best source for heights and for finding missing buildings.
- `historic-buildings.geojson`: historic buildings and their grades. The layer name in the address holds a date. If the address stops working, ask the same service for `GetCapabilities` and use the new name.
- `whole_hk_dtm_5m.zip`: ground height every 5 metres, without buildings, in the HK 1980 grid. It is one text file of 300 MB, rows from north to south, so read it line by line. `https://www.geodetic.gov.hk/transform/v2/?inSys=wgsgeog&outSys=hkgrid&lat=22.28405&long=114.137858` converts a point.

## Coordinates

The game is in metres, x to the east, z to the south (north is negative z), y up.

The fifteen points in `map.points` retain the original calibration. Use `bun scripts/road-coverage.ts` to evaluate the current junctions on that grid. See `controls` and `controlRms` in `reports/road-coverage.json`. The Main Building and Pinewood Battery anchors remain fixed.

Run `bun scripts/bake-blocks.ts` after moving a road, terrace or reserved building. It fits compact blocks to residual plots and writes the excluded survey IDs and reasons to `reports/block-exclusions.json`. Run `bun scripts/outline-coverage.ts` next for the per-outline inventory. The extent, simplification tolerances and gaps matter. A collision with a reservation is a reason to flag a plot for review, not proof that its building exists.

The game is a compressed cross-section and not a scale map. Buildings are about life size, but the distances between them are shorter, and by different amounts. No single conversion fits. `map` holds the best one made of a shift, a turn and one scale, by least squares over 15 points: 13 street corners, the Main Building and Pinewood Battery.

| Value             | Result                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------ |
| Origin (x 0, z 0) | 22.2835266, 114.1377906                                                                    |
| Scale             | 1.69419 real metres for one metre in the game                                              |
| Turn              | The game's axes point 0.2293 degrees clockwise of true east and south                      |
| Error             | 65.7 game metres RMS, from 24.7 (Western Street and Third Street) to 101.2 (Main Building) |

The error of each point is in `map.points`.

`toGame` and `toReal` in `scripts/lib/references.ts` convert both ways, and `fit` finds the values again when points change. A unit test fails when the recorded values no longer match the points.

`expected` in the index is where a place would stand if the game followed the conversion. Use the difference from `game` to see what is out of order, such as a building on the wrong side of another. A difference smaller than the fitted RMS error alone says little. For real distances, measure on the maps.

## How to compare

1. Run with `--shots`, and open the photos of one place next to its `game.jpg`. For another angle use `bun run shot --at x,y,z,heading`.
2. Compare what is countable first: floors, bays, towers, roof shape, colours, then what stands on each side.
3. For routes, compare the order of side streets and junctions with `openstreetmap.json`.
4. For terrain, compare height differences between two places, not absolute heights.
5. For a small correction, preserve the compressed scale: missions, traffic and the walking map depend on today's positions. `map-task.md` replaces the scale as a whole.

## Compromises

`tests/unit/geography.test.ts` and `tests/unit/references.test.ts` check landmark bearings, road order and the projection. This is a survey of relative positions, not GPS navigation.

- The new museum frontage approximates the curve with three faces. The four additional campus blocks and the blocks on the Haking Wong terrace are simplified masses, not matched to real buildings one by one.
- The included stretch of Third Street ends short of the full real street network.
- Upper Centre Street has steps and a covered escalator over a continuous walkable incline. The traffic graph ends there at Queen’s Road West. The deck over Connaught Road and the depot sidings are scenery. Through trams follow the curved main line.
- The connection to the pier is a fictional shuttle.
- The game keeps 55 m and 162 m terraces for the campus and battery, against roughly 61 m and 309 m in the terrain model, because the compressed approach must be rideable. The boundary stone and its two fictional sockets stay at the battery for the finale.

## After changing the map

1. `bun run build && bun run navigation && bun run build`, because people walk on a baked map.
2. `bun run clipping`, `bun run crowd` and `bun run playthrough`.
3. Update `game`, `from` and `source` in `places.json`, and the points in `map`. The unit test prints the values it expects.
4. `bun run references --shots` for new pictures, then `bun run verify`.

## Measuring what is missing

Use the same downloaded survey and projection when comparing two builds. Run these after `bun run references --place map`.

```sh
bun scripts/outline-coverage.ts --label before
bun scripts/road-coverage.ts
```

The first command writes `reports/outlines-before.json`. Each row keeps the Lands Department identifier, position, base and top, overlap, distance to the model and any reason for a miss. Survey IDs establish identity even if a building is misplaced. An unlabelled building that overlaps a tower or podium by at least 25% intersection over union can be a proxy for one outline only. Look at the distances and shapes before relying on a match. A podium and the towers above it count separately.

The second command writes `reports/road-coverage.json` and a north-up `reports/road-coverage.png`. Copy both before repeating it. It clips OpenStreetMap ways at the playable boundary. It checks each piece against corridors of the appropriate type, name and level. The length fraction counts the part inside the corridor. A road split into several ways contributes several rows, so use length when comparing districts. This measures alignment. It cannot tell you whether a crossing can be used safely or whether a path is connected.

On main at `4028e94`, using the 24 December 2026 snapshot, 8 of 1,855 outlines had IDs (0.43%, RMS offset 112.37 game metres), 55 more had overlapping proxies and 1,792 were unmatched. Of 2,574 ways, 25 matched fully, 100 in part and 2,449 missed. The game covered 1,713.6 of 69,294.4 game metres (2.47%). These are conservative inventory counts. Unlabelled scenery and displaced routes can look plausible while failing these checks.
