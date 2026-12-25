# Stage 3 measurements

The full climb from Genting Sempah joined to the resort loop, with the road narrowed to 12 m on 2026-12-25.
Machine: RTX 5060 Ti, 12 processor threads, Windows 11. Production build in headless Chrome on the real graphics card, canvas 1920x1080, adaptive resolution off.

## Frame rate

High preset, gliding the camera and car along the route with `/game?perf`. The screen refreshed at about 144 Hz.

| Stretch | Speed | Median | p99 | Longest frame |
| --- | --- | --- | --- | --- |
| Climb, 13.2 km | 120 m/s | 6.9 ms | 7.1 ms | 14.0 ms |
| Loop, 10.2 km, three runs | 120 m/s | 6.9 ms | 7.1 to 13.8 ms | 14, 21 and 421 ms |
| Sempah, no refresh limit | 40 m/s | 2.0 ms | 5.0 ms | 9.6 ms |
| Gohtong Jaya, no refresh limit | 40 m/s | 1.6 ms | 4.4 ms | 10.2 ms |
| Resort, no refresh limit | 40 m/s | 2.4 ms | 6.3 ms | 10.8 ms |

The 421 ms frame came once, near 20,200 m, and not in the two repeats; its cause is not established.
A repeatable stop of about 150 ms near 1,740 and 8,370 m was the verge shader being built mid-drive. `world/warmMaterials.ts` now builds every course shader while loading.

## Whole-frame worst case

Read from the renderer at 160 views per preset: named places, the heaviest known places and every 1.5 km, both directions.

| Preset | Limit | Most triangles | Most draw calls |
| --- | --- | --- | --- |
| Potato | 0.30 M / 100 | 0.27 M | 80 |
| Low | 0.70 M / 150 | 0.52 M | 108 |
| Medium | 1.50 M / 220 | 1.16 M | 169 |
| High | 3.00 M / 300 | 2.70 M | 216 |
| Ultra | 5.00 M / 400 | 4.27 M | 302 |

## Download and loading

| Start | Downloaded before driving | Ready after |
| --- | --- | --- |
| Medium, Sempah | 12.7 MB | 6.8 s |
| High, Sempah | 15.8 MB | 8.7 s |
| High, resort | 17.7 MB | 8.2 s |

From a local server with an empty cache. Most of the wait is work in the browser, not download: single tasks of up to 2.2 s behind the loading message. All 706 cells together are 51.5 MB and load around the car.

## Memory and physics

Measured before the last review fixes. JavaScript heap after collection: 23 to 29 MB along the whole route, 25 MB back at the start. Three seconds of full throttle: 42.4 to 42.5 km/h at 30 FPS and 42.5 to 43.3 km/h without a limit.

## Driving

A simulated car drove the climb and the loop both ways, in the middle and 4 m to either side, without a snag. The runs 4 m aside were repeated on the final road; the one in the middle was not.
421 tests pass; the long drive is skipped in the normal suite (`FULL_ROUTE=-4,0,4`).

## Known limits

- After bouncing backwards at the fork, the kilometre reading follows the nearer of the two roads, which can be the lap's end (KM 23.4).
- Some shop forecourts in Gohtong Jaya end as a concrete edge up to 1.2 m high.
- Resort towers show from the climb only at about 6,000 m. Chin Swee's pagoda shows when driving down at about 14,650 m.
- Not tested on a phone, with a gamepad, or on a weaker computer.
