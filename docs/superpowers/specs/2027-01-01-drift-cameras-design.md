# Drift cameras

Status: approved by the user on 2027-01-01. Size: a project. The cockpit view is a separate project that follows this one.

## Why

Sliding is the heart of the game, but the camera shows it from straight behind, at one distance and with one lens. The user wants it to feel like footage from Formula Drift or D1 Grand Prix: the car sideways in the frame, smoke and rear wheels visible, a camera with weight.

## Decided by the user

- Five selectable styles: Cinematic Drift Chase, Sideways Action, Low-Angle Motorsport, Orbit Drift, Professional Replay.
- A chosen style **stays on until the player switches**, also while the car drives straight.
- Normal driving cameras (Follow and Free) behave as they do today.
- Lens in the drift styles: 65 degrees in normal driving, 75 at the start of a drift, up to 85 in a fast one.
- Damped springs, no snapping. The camera follows the direction of travel, not the nose.
- Roll from sideways acceleration; shake from road, speed and car; a light knock on a hard change of direction; motion blur in fast moves. The car stays readable.
- It does not pass through the car, the ground or things around it, and does not lose sight of the car.
- Everything works with keyboard, controller and touch.
- Built as **one shared rig** (see Approaches).
- Cockpit: wanted for every car, its interior downloaded separately. Not in this project.

Everything else here is a proposal. The ones worth checking are under "My calls".

## What would make it a failure

- Follow or Free changes in any way.
- The player feels sick, or cannot read where the road goes in Chase, Sideways or Low.
- The picture jumps when a slide starts, ends or changes sides.
- Frames drop: the rig must stay cheap enough for phones.

## Not included

Cockpit and bonnet views, recording and watching a drive again, a photo mode, a camera editor, other players' cameras, changes to scoring or physics, new smoke.

## Approaches

1. **One shared rig, five shot descriptions. Chosen.** Springs, lens, roll, shake and clearance exist once; a style only says where to stand and what to frame. Styles glide into each other. More work at the start.
2. Styles inside `CarOrbitCamera.tsx`. Quickest, but that file also runs look-back, tunnels, falls and the hunt, so normal driving would be at risk.
3. Five separate cameras. Each could be more distinct, but all spring and wall code would exist five times and every switch would be a hard cut.

## How it behaves

### What the rig reads

Each drawn frame: the drawn position and rotation of the car (as Follow does), and from `carBody.current` its velocity and turning speed. From these:

- **way**: the heading of the velocity, smoothed. Below 4 m/s it blends to the heading of the nose, so a standing car has a steady camera. In reverse it stays with the nose.
- **slide**: the signed angle between way and nose, at most 90 degrees.
- **sideways acceleration**: turning speed of the way times speed, smoothed and limited to 1.2 g.
- **drift amount**, 0 to 1: rises from 10 to 35 degrees of slide, only above 8 m/s and with at least three wheels down. It is computed for every car, and does not use `drifting` from the store, which only the S15 sets.
- **cornering amount**, 0 to 0.4: from 0.4 to 0.9 g of sideways acceleration. Cars with driven front wheels hardly slide, so hard cornering moves the camera part of the way for them. The place uses the larger of the two amounts; the lens and Orbit use only the drift amount.

State: **driving** (amount near 0), **drifting**, **recovery**. They are not separate modes with switches; the amount rises with a time of about 0.25 s and falls with about 0.7 s, so recovery is slow and smooth. A **change of side** is a slide that passes through zero from more than 12 degrees to more than 12 degrees within 1 s.

The side the camera stands on follows the sign of the slide. It changes by swinging round behind the car, never through or over it, and only after the slide has held its new side for 0.2 s.

### The five styles

The camera stands on the side the nose points to, the inside of the bend. From behind the direction of travel that is the flank that shows, and moving further round to that side shows more of it. On the other side the same angle would hide it.

**View angle** is how far round from the car's own tail the camera stands: 0 is dead astern, 90 is the full side. Its place is therefore the view angle minus the slide, measured from straight behind the way, never below 0 and never past the limit in the table, so the road ahead stays in the picture. With little or no slide the camera stands straight behind. Distances are from the middle of the car; two figures are calm driving and full drift. All are starting values for tuning on screen.

| Style | View angle in a full drift | Limit from behind the way | Distance | Height | Frames |
|---|---|---|---|---|---|
| **Chase** | 45 | 25 | 7.5 to 9.5 m | 2.4 to 2.0 m | the car, leading along the way |
| **Sideways** | 85 | 60 | 6.5 to 8 m | 1.5 to 1.2 m | the whole side, rear wheel and smoke |
| **Low** | 50 | 30 | 5 to 6.5 m | 0.55 to 0.45 m | wheels and body, sky behind |
| **Orbit** | as Chase, then round the car | none | 8 to 9 m | 2.2 m, rising and falling by 0.6 m | the middle of the car |
| **Replay** | a series of shots, below | none | per shot | per shot | the car, a little off centre |

**Orbit** begins once a drift has lasted 1.2 s. It eases up to 45 degrees per second, on towards the front on the side where it stands, so a long drift gets a full turn in about 8 s. When the slide ends it returns to the rear the shorter way round.

**Replay** is live. It changes between two kinds of shot:

- *Roadside*: a fixed place 30 to 60 m ahead, 1.5 m outside the edge of the road and 1.8 to 4 m up, taken from the stored frames of the route. It turns with the car on a spring and zooms in to keep the car about a third of the picture wide. Its lens runs from 20 to 65 degrees, the only place outside the 65 to 85 range.
- *Tracking*: beside or before the car, moving with it, 65 to 85 degrees.

A shot lasts at least 3.5 s and at most 9 s. It ends when the car is 45 m past, or is hidden for 0.4 s, which may cut it shorter. Changes between shots are clean cuts, like broadcast footage. A roadside place is used only if nothing solid lies between it and the car, and never the same side three times in a row. Where there is no good place, as in tunnels, the car park and off the route, tracking shots continue.

### Camera feel

- **Movement**: critically damped springs on angle, distance, height and point of aim, integrated in fixed small steps so 30 and 144 frames per second look alike. Angles are sprung round the car, so the camera never cuts through it. Aim is stiffer than place, which gives the lag without losing the car.
- **Lens**: 65 to 75 with the drift amount, and on to 85 as speed goes from 60 to 120 km/h in a drift.
- **Roll**: into the turn, at most 4 degrees; 2.5 in Chase.
- **Shake**: smooth noise, not random jumps. It grows with speed, kerbs and rough ground, read from the vertical movement of the car. At most 3 cm and 0.3 degrees; Low gets the most, roadside shots none.
- **Knock**: on a change of side, one damped push of up to 6 cm, sized by the change in turning speed.
- **Motion blur**: the picture already blurs by camera movement at the highest effects setting, and masks the car. That is used as it is, nothing is added at lower settings. A cut must clear its memory of the last frame, or the first frame smears.

### Staying clear and in sight

Checked on the wanted place and again on the sprung one:

1. **Never inside the car.** At least 0.8 m from its body, always. No other rule may break this.
2. **Above ground**: a ray straight down, 0.35 m clearance. The fixed 2.3 m of `liftOverRoad` is too high for Low, so the rig does not use it.
3. **Nothing solid between** the car and the camera: `keepInTunnel`, as now, and a ray from the roof of the car against fixed colliders.
4. **In the picture**: the middle of the car stays within the inner 70%; beyond that the aim spring is overruled smoothly.

The rails along the road do not count as solid here. `Col_Rail` also holds tunnel roofs and solid buildings, so a hit on something slippery counts only if a second ray, 3.2 m above the ground under the car, is stopped too. They are low or invisible, and would pull the camera in at every bend. So it may hang over the edge of the road. Ground, walls and buildings do count.

When there is no room, in this order: turn back towards straight behind, come nearer, rise to at most 2.5 m. It gives way quickly and returns slowly. If rule 1 still cannot be kept, Follow takes over until there is room again.

Trees and bushes have no colliders and can briefly cover the car. Roadside places are chosen close to the road because of this.

### When something else has the camera

- **Look back** works in every style as in Follow, then returns to the style.
- **Recentre (C)** puts the camera at its calm place at once, with springs at rest.
- **Recovering, restarting or any other reset** does the same.
- **Falling off the mountain, a hunt and being spun by a pack** use Follow until over. The chosen style then comes back with a glide of about 0.8 s.
- **Pause** freezes the rig.
- **Dragging** turns the camera only in Free, and in Follow at a stand, as now.
- **The lens** goes back to 58 degrees whenever Follow or Free is in charge.

### Less motion

With the system setting for reduced motion: no roll, shake, knock or orbit (Orbit acts as Chase), the lens stays at 65, angles are limited to half, and Replay uses only slow tracking shots without cuts.

## Choosing a camera

V, Y or Triangle, and a touch button all step through: Behind the car, Drift chase, Sideways, Low angle, Orbit, Replay, Free. Settings, Driving, Camera moves both ways and has a line of help for each.

- On a change during a drive the name shows for about 1.5 s, and is announced to screen readers once.
- The choice is saved in the browser. Free is not restored: after a reload it becomes Behind the car, so nobody starts with a camera that does not follow.
- There are no new keys. `toggleCamera` keeps its name and saved bindings; its label stays "Switch camera".
- **Touch needs a new button.** The driving screen is `SimpleGameHUD.tsx`, which has no camera button; the one in `GameHUD.tsx` is not shown anywhere. The new one, `camera`, joins `CONTROLS` in `touchLayout.ts`, so the player can move and resize it. It is optional in saved layouts, like `pack`, or every layout saved so far would be thrown away.

## Parts

- `camera/cameraModes.ts`: list of modes, names, help, order.
- `camera/useCameraStore.ts`: mode, step forwards and back, saving.
- `camera/driftRig.ts`: springs, state, lens, roll, shake. No React and no scene, so Node can test it.
- `camera/driftShots.ts`: the five styles as data and small functions.
- `camera/roadsideShots.ts`: places for Replay.
- `camera/clearView.ts`: the clearance steps, given ray functions.
- `camera/DriftCamera.tsx`: joins it to the game. `CarOrbitCamera.tsx` changes only to hand over and take back.
- The camera lines of `components/game/README.md`, which describe the old button.

## How it is checked

Node tests beside the files, as elsewhere in the game:

- calm driving gives no roll and a 65 degree lens; a fast drift reaches 85 and never more;
- left and right slides mirror each other;
- a change of side never moves the camera faster than a set limit, nor through the car;
- 30, 60 and 144 frames per second end within a small distance of each other;
- clearance holds with a wall, a slope and a roof;
- Orbit completes a turn in a long drift and comes back;
- Replay respects shot lengths and never picks a hidden place;
- reduced motion has no roll, shake, orbit or cuts;
- cars that corner without sliding move the camera but leave the lens at 65;
- modes step both ways, and an unknown saved mode falls back to Behind the car.

Then one short drive in the browser with a screenshot of each style in a slide. Whether it looks cinematic is for the user to judge by driving.

## My calls

- "Normal 65 degrees" applies only to the drift styles; Follow keeps its 58.
- Replay is live, not a recording.
- Orbit and Replay sometimes show the car from the front, where left and right look swapped. They are for show; Chase, Sideways and Low are the ones to drive hard with.
- Replay cuts between shots; "no snapping" is read as being about camera movement.
- Motion blur stays limited to the highest effects setting, because of its cost.
- The camera stands on the flank that shows, the inside of the bend. The brief says "outward", which I read as away from straight behind; on the outside the tail would hide the side profile.
- It may hang over the edge of the road, rather than squeeze in behind the rails.
- All cars get the styles, not only the S15. The others hardly slide, so they get a milder version from hard cornering, and Orbit rarely starts.

## Left to the builder

Spring strengths, the noise, the exact figures in the table, file splits, and how the name on screen looks within the present HUD style.
