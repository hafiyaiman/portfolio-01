# Height data

`genting-heights.bin.br` holds ground heights around the Genting course for `scripts/build-ridgelines.mjs`.

- Source: Terrain Tiles on AWS (https://registry.opendata.aws/terrain-tiles/), Terrarium format, zoom 11, tiles x 1601-1605 and y 1002-1006. The dataset combines SRTM and other public elevation sources; keep its attribution in the credits.
- Content: Brotli-compressed little-endian Int16 metres above sea level, each stored as the difference from the value before it. Two square grids centred on the route origin (3.410412 N, 101.783831 E), rows from south to north: 201 x 201 at 70 m, then 421 x 421 at 200 m.
- To renew: `node --experimental-strip-types scripts/build-ridgelines.mjs <folder of x_y.png tiles>`. Without a folder the script builds from this copy.

# Climb data

`climb-map.json` and `climb-heights.bin.br` describe the climb from Genting Sempah. `scripts/climb/sources.mjs` reads them.

- `climb-map.json`: the uphill carriageway (`road`), the downhill carriageway with its roundabout ways (`down`) and nearby building outlines as [latitude, longitude], from OpenStreetMap contributors, downloaded 2026-12-24 and 2026-12-25. Licence: Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright.
- `climb-heights.bin.br`: Terrain Tiles on AWS (as above), Terrarium format, zoom 13, tiles x 6410-6413 and y 4017-4021. Brotli-compressed little-endian Int16 decimetres above sea level, each stored as the difference from the value before it: 251 x 351 values, 24 m apart, starting at x -3600, z -8400 in game metres, rows from south to north.
- To renew: `node scripts/climb/import-sources.mjs <roads.json> <buildings.json> <folder of x_y.png tiles>`.

# Cable cars

`cable-cars.json` holds the lines and towers of the Awana Skyway (way 175769603) and the Genting Skyway (way 175769613) as [latitude, longitude], from OpenStreetMap contributors, downloaded 2026-12-26. Licence: Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright. Tower heights are not in the map: `scripts/build-cable-cars.mjs` makes each tower high enough to carry the cabins over the ground, trees and buildings of the game.
