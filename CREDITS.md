# Credits

## Western District survey

The streets, track alignments and shop locations use © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The derived address and frontage data in `references/research/shops/` and `src/assets/shops.json` retain this licence. Run `bun run shops` to rebuild from the recorded survey. Hours are condensed for the game and estimated by category where missing. Place names and business names are used for identification. Their owners have no involvement in the story.

Building outlines, storeys and terrain were checked against [Hong Kong government open data](https://data.gov.hk/en/terms-and-conditions), © The Government of the Hong Kong Special Administrative Region. Exact layer addresses and photo authors are in [the reference catalogue](references/places.json). Photos are used for comparison only. New architecture, shop displays, street props, vehicle details and lighting are original procedural work under the project's AGPL-3.0-or-later licence.

## Assets

| What                                                       | Who                                                                                                                                | Licence     | Changes                                      |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------- | -------------------------------------------- |
| People, and walking, idle, talking and phone motion        | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)                                                            | MIT         | Simplified, retargeted, textures packed      |
| Sprinting, jumping, driving, aiming, crouching and falling | [Mesh2Motion](https://github.com/Mesh2Motion/mesh2motion-app) and Quaternius                                                       | CC0 1.0     | Retargeted                                   |
| Harbour GT                                                 | [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets) by Unity Fan and Eric Chadwick, Khronos Group                    | CC BY 4.0   | Simplified, repainted, Khronos marks removed |
| Guns                                                       | [Quaternius](https://quaternius.com), from the [shooter asset library](https://github.com/Touhid-HZ/shooter-asset-library)         | CC0 1.0     | Simplified, repainted                        |
| Brick, stone, asphalt, paving, concrete and grass          | [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com)                                                         | CC0 1.0     | Resized, colour adjusted                     |
| Music                                                      | section31, Komiku, Of Far Different Nature, R0B B3RY, Fupi, omfgdude and congusbongus, from [OpenGameArt](https://opengameart.org) | CC0 1.0     | Shortened, levelled                          |
| Gunfire                                                    | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library)                                   | CC0 1.0     | Cut, levelled                                |
| Footsteps, impacts, doors and other sounds                 | SpringySpringo, BMacZero, zer0_sol, qubodup, Joth and looneybits, from OpenGameArt                                                 | CC0 1.0     | Cut, levelled                                |
| Trees                                                      | [EZ-Tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck                                                               | MIT         | Baked and simplified                         |
| Dela Gothic One, Chiron Hei HK, Barlow Semi Condensed      | [Google Fonts](https://github.com/google/fonts)                                                                                    | SIL OFL 1.1 | Subset                                       |
| GitHub and Cloudflare marks on the credits screen          | [Simple Icons](https://simple-icons.org); the marks are trademarks of their owners                                                 | CC0 1.0     | None                                         |

Everything else was made for this game: the city, the Main Building, other vehicles, shaders, signs, engine and weather sounds, and the story. That part is AGPL-3.0-or-later, like the code.

The University of Hong Kong had no part in this project. Its buildings appear because the story happens there.

The agent skills under `.claude/skills/`, except `playtest`, are other people's work, copied from the repositories listed in `skills-lock.json`. They help with development and are not part of the game.
