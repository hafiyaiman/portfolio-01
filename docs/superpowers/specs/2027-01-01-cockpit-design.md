# Cockpit camera, S15 first

Status: approved by the user on 2027-01-01. Size: a small project.

## Why

The user wants to drive from the driver's seat. Interiors are big, so nobody should download one that they never look at.

## Decided with the user

- The S15 first. The other seven cars each need a look at their interior and their licence before they get one.
- Cockpit comes after Bumper on the camera button, and only for cars that have one.
- The interior is a file of its own, fetched the first time Cockpit is chosen. Until it is ready, or if it fails, the view is Bonnet and the notice says so.
- The steering wheel turns. The dials work and light up at night. The centre screen shows the radio.
- The mirror shows a simple reflection at first. Since then it is live, see the end.
- The windscreen is clear. The smoked glass of the car is hidden while one sits inside.
- The dial on the screen hides, since the car's own show the same.
- Everything is textured: grained plastic, leather, fabric. No plain boxes.

## My calls

- The radio is live and sends no song titles, so the screen shows the station.
- On a screen lower than 500 px the dial on the screen stays: the car's own are too small to read there.
- The fuel and temperature needles stand still, as the game has neither.
- A hunt, a fall or a spin by a pack gives the view to the camera behind the car, as from Bonnet.
- `CarModel.tsx` stays as it is. The cockpit hides the two materials of the car that are in its way.

## Approaches

1. **A file of its own, drawn in the car's own space. Chosen.** No cost for others, and the next car is one more file and one more line in a table.
2. The cabin that is already in the car's model. No download, but without dials and textures, and merged with outside parts.
3. A flat picture of a dashboard. Cheap, but it does not turn with the head, the light or the car.

## Working mirrors (added later)

The inside mirror and both door mirrors show the road and the cars behind. The driver's eye is fixed in the car, so `mirrorView.ts` works out one camera per glass once. `cockpitMirrors.ts` draws every mirror in sight in every picture of the game. With low effects they take turns, one in every second picture. At first they shared 40 pictures a second, and players saw them lag. Which way a glass faces is worked out from its triangles, because some glass has a back. It costs about 2 ms of processor time a picture on the PC it was measured on. A car behind with its high beam on dazzles in the mirrors (`highBeams` in `friendLights.ts`).

## Download on request (added later)

Choosing Cockpit no longer fetches anything by itself. Bonnet shows with a button, "Download cockpit, 2.4 MB", and Settings has a Cockpit line that downloads or uses it. The answer is kept for each car (`useCockpitFiles.ts`).

## Other cars (added later)

Cars that were made from KN5 files share `cockpit/cabins/buildCabin.mjs`. A short file for each car says what its parts are. The Saga was the first; every car has one now. The Civic's original, for GTA V, has its wheel on the left and is mirrored. The Satria's interior comes from another Satria Neo than its body.

Dials and the screen are moved to the driver until nothing of the dashboard covers them.

With the car's lamps off at night the cabin stays dark and the dials go out (`glow` in `dials.ts`).

## Rain on the windscreen (added later)

- No rain falls inside: from the seat, falling drops are drawn from about two metres on (`Rain.tsx`).
- The wipers go by themselves, like a rain sensor: with pauses in light rain, all the time in more, and faster in heavy rain. They finish their stroke and park when it ends, and rest under a roof (`wipers.ts`).
- Behind a blade the glass is clean, and drops come back the longer ago it passed. Outside the two arcs, and on the side windows, they stay.
- Up to about 50 km/h water runs down the windscreen. Faster, the air pushes it up.
- `windscreen.ts` finds the windscreen in each cockpit by itself, bends the blades to it, and takes out the original's own wipers, which cannot move.
