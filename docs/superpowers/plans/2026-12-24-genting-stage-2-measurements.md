# Stage 2 measurements

Machine: RTX 5060 Ti, Windows 11. Production build, canvas 1920x1080, adaptive resolution off.

## Frame rate: not measured

The browser pane was hidden for the whole of stage 2, and a hidden page draws about one frame a second. Stage 1 in a visible pane ran at 144 FPS on Medium (p99 7.1 ms), 129 on High (p99 14.1 ms) and 92 on Ultra (p99 21.1 ms). Stage 2 still needs the same runs: `record` and `glide` at `/game?perf` with the page visible.

## Whole-frame worst case

Calculated from the shipped files with the game's own cell and forest selection, at 450 stops along the lap in both directions. All passes are included. This is a calculation, not a renderer reading.

| Preset | Limit | Most triangles | Most draw calls |
| --- | --- | --- | --- |
| Potato | 0.30 M / 100 | 0.302 M | 100 |
| Low | 0.70 M / 150 | 0.520 M | 135 |
| Medium | 1.50 M / 220 | 1.056 M | 220 |
| High | 3.00 M / 300 | 2.520 M | 296 |
| Ultra | 5.00 M / 400 | 3.836 M | 394 |

Potato is 0.7% over its triangle limit at 2 of the 450 stops.

Renderer readings on High with everything loaded: 1.67 M / 191 at 5000 m, 1.87 M / 224 at 4060 m.

## Download

| Files | Bytes |
| --- | --- |
| World cells, materials and manifest | 25,120,884 (stage 1: 20,979,951) |
| `scenery/` | 3,979,032 |

Stage 2 adds 8.1 MB in total, against the 6 MB the plan set. The world loads around the car, so the default start does not fetch all of it: an earlier stage 2 build measured 12.6 MB on first load. On Ultra, everything wanted at the start point is about 26 MB, above the 24 MB target, but the car can drive before the distant cells arrive.

## Loading

Long tasks while loading, in the hidden pane: 168, 129, 146, 600 and 274 ms. They happen behind the loading message. The cause of the 600 ms one is not established.

## Collision

All 450 collision meshes are identical to stage 1.
