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

The photos used when the map was first built were not written down. The code only says that the Main Building was "rebuilt from photographs". The December 2026 street survey records its sources separately. Photographs are comparison material and are not redistributed.

Photos come from Wikimedia Commons at up to 1920 pixels, because Wikimedia blocks scripts that take many originals. If it still asks for a break, the script says so, and running it again later fetches the rest. If it refuses because of its robot policy, open the pages by hand, or let the owner decide whether to add a contact to the User-Agent in `scripts/lib/fetch.ts`, which that policy asks for. Remove `/thumb/` and the last part of the address for the original. Every photo has its own author and licence, so look at both before copying anything from one into the game. `CREDITS.md` lists what the game itself uses.

## The maps

- `openstreetmap.json`: roads, steps, tram, coast, and building outlines, many with `building:levels`.
- `government-buildings.geojson`: every building outline with `BaseHeight` and `TopHeight` in metres and `Storeys`. This is the best source for heights and for finding missing buildings.
- `historic-buildings.geojson`: historic buildings and their grades. The layer name in the address holds a date. If the address stops working, ask the same service for `GetCapabilities` and use the new name.
- `whole_hk_dtm_5m.zip`: ground height every 5 metres, without buildings, in the HK 1980 grid. It is one text file of 300 MB, rows from north to south, so read it line by line. `https://www.geodetic.gov.hk/transform/v2/?inSys=wgsgeog&outSys=hkgrid&lat=22.28405&long=114.137858` converts a point.

## Coordinates

The game is in metres, x to the east, z to the south (north is negative z), y up.

The game is a compressed cross-section and not a scale map. Buildings are about life size, but the distances between them are shorter, and by different amounts. No single conversion fits. `map` holds the best one made of a shift, a turn and one scale, by least squares over 15 points: 13 street corners, the Main Building and Pinewood Battery.

| Value             | Result                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| Origin (x 0, z 0) | 22.2835266, 114.1377906                                                                                        |
| Scale             | 1.69419 real metres for one metre in the game                                                                  |
| Turn              | The game's axes point 0.2293 degrees clockwise of true east and south                                          |
| Error             | 65.7 game metres RMS, from 24.7 (Western Street and Third Street) to 101.2 (Pokfield Road and Pok Fu Lam Road) |

The error of each point is in `map.points`.

`toGame` and `toReal` in `scripts/lib/references.ts` convert both ways, and `fit` finds the values again when points change. A unit test fails when the recorded values no longer match the points.

`expected` in the index is where a place would stand if the game followed the conversion. Use the difference from `game` to see what is out of order, such as a building on the wrong side of another. A difference smaller than the fitted RMS error alone says little. For real distances, measure on the maps.

## How to compare

1. Run with `--shots`, and open the photos of one place next to its `game.jpg`. For another angle use `bun run shot --at x,y,z,heading`.
2. Compare what is countable first: floors, bays, towers, roof shape, colours, then what stands on each side.
3. For routes, compare the order of side streets and junctions with `openstreetmap.json`.
4. For terrain, compare height differences between two places, not absolute heights.
5. Preserve the compressed scale. Missions, traffic and the walking map depend on today's positions.

## Survey checks and compromises

Run `bun x vitest run tests/unit/geography.test.ts tests/unit/references.test.ts` for the landmark bearings, road order and projection. The original layout failed nine assertions. The fitted RMS was 91 m. The control points now give 65.7 m. Treat this as a survey of relative positions, not GPS navigation.

- Hung Hing Ying faces the north entrance. The library stands south of Main Building, the museum east and a little south. The new museum frontage approximates the curve with three faces. The four additional campus blocks are simplified masses.
- Water Street reaches the Bonham / Pok Fu Lam alignment. Third Street extends west of Water Street. Smithfield takes over at the inland end of Pokfield Road. The included stretch of Third Street still ends short of the full real street network.
- Upper Centre Street has steps and a covered escalator over a continuous walkable incline. The traffic graph ends there at Queen’s Road West. The deck over Connaught Road and the depot sidings are scenery. Through trams follow the curved main line.
- HKU Exit A has a tower and footbridge. Sai Ying Pun has its own sign. The connection to the pier is a fictional shuttle.
- The battery is southwest of Main Building. Keep the 55 m and 162 m game terraces for the campus and battery, against roughly 61 m and 309 m in the terrain model. The compressed approach must be rideable. The boundary stone and its two fictional sockets stay at the battery for the finale.

## Gaps

- No photo was found of `elliot-pumping-station`, so its `references` are empty.
- Only one photo each: `sai-ying-pun-station`, `boundary-stone`, `tt-tsui`, `kadoorie`, `eliot-may-halls`, `st-pauls-college`, `st-stephens-church`, `st-louis-school`, `chiu-sheung-school`, `kau-yan-church`, `western-police-station`.
- The blocks on the Haking Wong terrace are not matched to real buildings one by one.

## After changing the map

1. `bun run build && bun run navigation && bun run build`, because people walk on a baked map.
2. `bun run clipping`, `bun run crowd` and `bun run playthrough`.
3. Update `game`, `from` and `source` in `places.json`, and the points in `map`. The unit test prints the values it expects.
4. `bun run references --shots` for new pictures, then `bun run verify`.
