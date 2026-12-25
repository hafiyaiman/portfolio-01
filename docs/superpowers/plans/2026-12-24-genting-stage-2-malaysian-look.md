# Genting Stage 2: Malaysian Genting Look Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. The user chose building here with multi-agent workflows.

**Goal:** Make the existing 10 km loop read as Malaysian highland rainforest and the real Genting Highlands, without losing stage 1's smoothness.

**Architecture:** Repeatable Node scripts author the new models, textures, placements and ridgelines. Static roadside and resort geometry goes into the existing streamed cells. Trees stay instanced. Ground, sky and mist are light shader work at runtime.

**Tech Stack:** Three.js 0.182, React Three Fiber 9, meshoptimizer, sharp, Node 22 test runner, Blender 5.1 for previews only.

**Spec:** [2026-12-24-genting-full-climb-design.md](../specs/2026-12-24-genting-full-climb-design.md), section 5.3 and stage 2 of section 9.

## Art direction

References: photos of the real road (rwgenting.com "We love our roads", Wikimedia Commons "Genting Highlands") and Berkelana for mood. Nothing is copied from either.

- **Canopy:** closed, lumpy, rounded crowns packed together like broccoli, deep green in the gaps and yellow-green on sunlit tops. Clear shapes, slightly stylised. A few taller emergent trees with pale trunks, tree ferns at the road edge, some feathery highland conifers near the resort.
- **Ground:** never flat green. Leaf litter and ferns in the forest, grass and moss on the verge, red-orange laterite where the slope is steep.
- **Depth:** blue-green ridgelines from real heights, paler with distance, with a sea of cloud in the valleys.
- **Mist:** thicker with altitude. The next corner stays readable.
- **Light:** warm high sun, cool soft fill, white-blue haze.
- **Roadside:** W-beam rails, black-and-white kerbs, black-and-yellow chevrons, yellow diamond warnings on black-and-white posts, green and blue Malay signs, kilometre posts, concrete grid slopes with moss and drains.
- **Resort:** white and cream slab towers with balcony bands, First World's rainbow, rain streaks, rooftop plant.

| Use | sRGB |
|---|---|
| Foliage deep / mid / sunlit / young | `#1c4022` `#35682c` `#7ba03c` `#a8a24a` |
| Trunk pale / dark | `#9a9182` `#5b4c3c` |
| Laterite / dry soil | `#a4542e` `#7d5a3a` |
| Haze near / high altitude | `#bfd3d6` `#d3dddd` |
| Sky zenith / horizon | `#5b97c4` `#d9e6e6` |
| Ridges near / far | `#4f7476` `#a7c0c9` |
| Concrete clean / stained | `#b3b3a6` `#6d7264` |

## Global Constraints

- Do not commit or push. No emoji anywhere. Few comments, only for what the code cannot say.
- Do not edit source exports (`course.glb`, `tropical-trees.glb`, `forest.json`, car files), physics, the route or handling.
- Do not change collision: every `Col_*` mesh in the cells stays byte-for-byte the same.
- Whole-frame budgets, all passes: Potato 0.3 M triangles / 100 draws, Low 0.7 M / 150, Medium 1.5 M / 220, High 3 M / 300, Ultra 5 M / 400.
- Initial download stays under 24 MB plus the car. All new files together: at most 6 MB.
- No frame over 50 ms caused by loading.
- New textures are authored by scripts in this repository or are CC0. Output must be repeatable: seeded random, no dates.
- World units are metres. +X east, +Y up, +Z north. `roadFrame(t)` gives point, right and tangent.
- A test-covered module imports local files with a `.ts` extension.

## Interfaces

**Tree models** `public/maps/genting/scenery/rainforest.glb`, one material `Rainforest` (one texture with bark and foliage areas, vertex colours, alpha MASK), attributes POSITION, NORMAL, TEXCOORD_0, COLOR_0, base at y = 0, one mesh per node:

| Variant | Plant | Height at scale 1 | Nodes |
|---|---|---|---|
| 0-3 | Rainforest trees, 1 is an emergent | 14, 19, 12, 16 m | `Near_n`, `Mid_n`, `Far_n` |
| 4-5 | Tree ferns | 4.2, 6 m | `Near_n`, `Mid_n`, `Far_n` |
| 6-7 | Shrubs | 2.4, 3.5 m | `Near_n`, `Mid_n`, `Far_n` |
| 8-9 | Canopy clumps, 10-14 m wide, 9-12 m tall, to close the forest behind the first rows | | `Mid_n`, `Far_n` |
| 10 | Highland conifer | 15 m | `Near_10`, `Mid_10`, `Far_10` |
| 11 | Verge plants: grass, fern and leaf clump 2.5 m wide | 0.7 m | `Near_11`, `Mid_11` |

Triangles at most: trees near 2600, mid 700, far 130; ferns and shrubs near 900, mid 260, far 60; clumps mid 260, far 70; verge near 160, mid 40.

**Placement** `public/maps/genting/scenery/plants.bin`: little-endian Float32 rows `x, y, z, scale, yaw, variant`, new plants only. `forest.json` still supplies the original trees.

**Cell sources.** `scripts/build-world-cells.mjs` leaves out every `Detail_*`, `building_*` and `Landmark_*` node of `course.glb` and adds what these return:

```js
// scripts/scenery/roadside.mjs
export async function buildRoadside() // -> CellSource
// scripts/scenery/resort.mjs
export async function buildResort({ gltf, views, readPrimitive }) // -> CellSource
// CellSource = { material: { name, texture: Buffer, mimeType, roughness, doubleSided }, meshes: [{ positions, normals, uvs, colors, indices }] }
```

Material names are `Roadside` and `Resort`; meshes appear in the cells as `Mat_Roadside` and `Mat_Resort`. Colours are linear 0-1 RGB multiplied with the texture. The verge becomes `Mat_Verge`.

**Runtime materials** `components/game/world/worldMaterials.ts`: `createWorldMaterials(library: Record<string, Material>, ground: Texture): Record<string, Material>` and `disposeWorldMaterials(materials)`. Replaces `Terrain`, `Verge` and `Pavement`; passes the rest through.

**Atmosphere** `components/game/graphics/Sky.tsx` and `Mist.tsx`, mounted by `Lighting.tsx`; ridges in `public/maps/genting/scenery/ridges.json`.

## Review Focus

1. Changing preset or pausing: sky, mist and plants update without a resumed run, and nothing leaks.
2. Turning round and looking back or down into the valley: no hole, seam or hard edge between terrain, ridges and sky.
3. Mist at the highest point on Potato (250 m view): the next corner is still visible.
4. Signs near a road overlap or hairpin: none stands on pavement, faces the wrong way or shows mirrored text.
5. New plants and walls: none sits on the road, in a building or in front of a sign.

## Tasks

Each task: write the named tests and watch them fail, build, run them again, then look at rendered previews and improve.

### Task 1: Cell build hooks (main session)
Files: `scripts/build-world-cells.mjs`, `scripts/world-cells.test.mjs`, `StreamedWorld.tsx`.
Kerbs alternate black and white every 1.5 m segment. `Mat_Roadside` is drawn only at terrain detail 0, like rails. Tests: collision equals the source; each kept source triangle appears once; no `Detail_*`, `building_*` or `Landmark_*` triangle survives.

### Task 2: Rainforest models
Files: `scripts/build-rainforest.mjs`, `scripts/rainforest.test.mjs`, `scenery/rainforest.glb`.
Tests: every node and attribute exists; heights within 10% of the table; triangle limits; one material; crown silhouettes keep at least 75% of the near model's side area at mid and far; under 1.8 MB.

### Task 3: Closed canopy placement and drawing
Files: `scripts/build-plants.mjs`, `scenery/plants.bin`, `Forest.tsx`, `forestCells.ts`, `forestCells.test.mjs`.
Forest budgets, including shadow and reflection passes: Potato 0.13 M / 20 draws, Low 0.35 M / 28, Medium 0.85 M / 40, High 1.9 M / 50, Ultra 3.2 M / 55. Tests: budgets at 40 stops; nothing within 10.5 m of any road centreline (verge plants) or 19 m (clumps); none in a building; all on terrain; canopy covers at least 70% of the ground 25-150 m from the road, outside buildings.

### Task 4: Ground and road surface
Files: `worldMaterials.ts` (+test), `scripts/build-ground-texture.mjs`, `scenery/ground.webp`.
Ground reads world position, slope and distance; no visible tiling. Asphalt is worn and patched with darker tyre lines. No extra draw calls.

### Task 5: Sky, ridgelines, mist and light
Files: `graphics/Sky.tsx`, `graphics/Mist.tsx`, `graphics/Lighting.tsx`, `graphics/lightingSettings.ts` (+tests), `scripts/build-ridgelines.mjs`, `scenery/ridges.json`.
At most 3 draw calls. Tests: ridge bearing and elevation match the height data; haze rises with altitude; an object 120 m away at the highest point keeps at least 35% contrast on every preset.

### Task 6: Roadside
Files: `scripts/scenery/roadside.mjs`, `scripts/scenery/roadside.test.mjs`, `scripts/scenery/signs.mjs`.
Tests: every sign faces oncoming traffic and its text is not mirrored; nothing over the pavement; every part touches the ground or its post; lamps, chevrons and posts keep their mapped positions; one texture atlas; visible within 350 m at most 120,000 triangles.

### Task 7: Resort
Files: `scripts/scenery/resort.mjs`, `scripts/scenery/resort.test.mjs`.
Tests: every mapped building keeps its footprint and height; road corridor stays clear; landmarks remain at their positions; at most 250,000 triangles; one texture atlas.

### Task 8: Integrate, compare, refine (main session)
Build cells, look at eight fixed views in the game against the references, and correct. Measure every preset at the four stage 1 stops.

### Task 9: Review and record
Full checks, a fresh adversarial review, fixes test-first, then README, credits, references and measurements.
