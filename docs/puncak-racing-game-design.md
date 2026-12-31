# Puncak Racing: game design

Date: 2026-12-28. A proposal. Nothing here is built or decided yet.

**How to read the labels**

- **Easy**: uses mechanics the game already has.
- **Medium**: needs new gameplay logic on top of them.
- **Hard**: needs a substantial new system.
- Numbers marked *measured* come from the game's own road data or its automatic test driver. All other numbers (points, limits, levels) are starting values to tune by playing.

---

## 1. What I would challenge first

**1. The problem is not too few modes. It is that one try takes too long.**
The automatic test driver, which is careful, needs 11:45 for the full climb in the S15 and 13:04 in the Axia (*measured*, dry). A fast player may take 7 to 9 minutes. Nobody says "one more go" to nine minutes. Games that people replay all evening have tries of 30 to 120 seconds and a restart that takes no time. Keep the full climb as the weekly exam, and make the daily habit short.

**2. The best road in the game is never raced.**
All five race routes stop where the resort loop begins, at 13.2 km. The loop after it is 10.2 km long and holds 35 of the 58 tight bends (*measured*: a change of direction of about 45 degrees or more, tighter than a 100 m radius). Between KM 19.7 and 20.6 there are **seven hairpins in about 900 metres**. That is your signature corner sequence, and it is only used for free driving.

**3. Drift Mode shuts out five of your six cars.**
Only the S15 scores. New modes should reward something every car can do: smoothness, precision, nerve or timing.

**4. "Cars pass through each other" is a gift.**
Most racing games would treat this as a missing feature. It allows modes that solid cars make impossible, such as driving *inside* a ghost, or dodging your own past selves. Don't spend months on car-to-car collisions.

**5. Traffic is the obvious idea and a poor first one.**
It needs solid cars, believable AI and a fair way to compare results, and it makes a lap depend on luck. Use a few deliberate cars with a role instead of a flow of random ones.

**6. Live multiplayer cannot be the main hook yet.**
Rooms hold eight, and the server admits 40 people in total. At that size an online lobby often looks empty. Competing against *recordings* works with ten players or ten thousand.

**7. Your real unfair advantage is the live mountain.**
The game already shows the actual weather in Genting: rain, kabus, haze, storms, sunset, the same for everyone. No other racing game can say "it is raining on the real mountain right now, so tonight's race is wet". Build the daily habit on that.

### What the engine already gives you

| Already there | What it makes cheap |
|---|---|
| 48-byte car state, sent about 15 times a second and played back smoothly | Ghosts: a 90-second run at 10 samples a second is about 43 KB |
| Test for "this car overlaps yours" (used to fade friends' cars) | Every ghost-touching mode |
| Test driver that follows the road on the real physics | Rival recordings, made offline |
| Live weather, night, kabus that thickens with height, wet grip | Daily conditions, survival modes |
| Headlights low, high, flash and off; horn; both visible or audible to friends | Light and signalling modes |
| Two moving cable cars, same place for everyone | A race against a cabin |
| Kilometre posts, 33 billboards, the toll with nine lanes, eight gaps in the dividing wall | Targets, rewards, choices, turning points |
| Leaderboards per route and per car, with the server checking that a run is possible | Honest rankings for the climb. The loop needs its own table of fastest possible times |

---

## 2. Cut the mountain into stages

Do this before any mode. It turns one map into eight tracks without new scenery.

| Stage (working name) | Place | Bends (*measured*) | Character |
|---|---|---|---|
| Sempah Twist | KM 0.5 to 1.9 | 7 | Quick left-right rhythm |
| Tol | KM 2.4 to 4.0 | 3 | Choose a lane, brake late, launch again |
| The Long Pull | KM 4.0 to 8.2 | 1 | Speed, lines, slipstream |
| Gohtong Four | KM 9.5 to 11.1 | 4 | Four big hairpins with straights between |
| Awana Ladder | KM 11.5 to 13.2 | 7 | Steep, tightening, often in kabus |
| Resort Approach | KM 13.3 to 15.3 | 10 | Technical, three lanes |
| Temple Steps | KM 15.5 to 17.4 | 9 | Alternating hairpins near the middle cable station |
| **Tujuh Selekoh** (seven bends) | KM 19.6 to 20.7 | 7 | The signature stage |

Eight stages, up or down, dry or wet, six cars: **192 different contests** before a single special rule. Check first that the loop drives well in both directions.

**Instant restart is part of this.** One button, no menu, back on the start line in about a second. The ground is already loaded because the stage is short. This does more for replay than any mode in this document.

---

## 3. Sixteen game modes

### 1. Tujuh Bayang (Seven Selves)
*You are the traffic.*

- **Concept:** Drive a short stage. Then drive it again with your last run on the road as a ghost. Then with both. Every good lap you make fills the road with obstacles for the next.
- **How it plays:** (1) Drive Tujuh Selekoh alone. (2) The next round starts at once, from another grid place, with your ghost beside you. (3) Don't touch it, and beat the round's time limit. (4) Continue until seven of your past selves are out there with you.
- **Win / lose:** Survive round eight to win. Touching a former self costs one of three lives. Missing the time limit ends the run, so you cannot wait for the ghosts to leave.
- **Scoring:** Rounds survived first, then total time. A bonus for passing a ghost within a metre.
- **Difficulty:** The limit tightens each round. Later levels use wet road, night, then two directions of travel.
- **Why replay:** Every failure is your own doing. If you used the perfect line in round one, you blocked it for round five. Players start planning: "I'll go wide early and save the inside."
- **Motivation:** Mastery and regret. "I know exactly what I should have done."
- **Reuse:** Map, physics, car playback, overlap test. New: recorder, rounds, lives.
- **Effort:** Medium.

### 2. Kabin Terakhir (The Last Cabin)
*Race the cable car.*

- **Concept:** A cabin leaves the Awana station. You must reach the middle station before it does. It never brakes, never makes mistakes, and you can see it above you.
- **How it plays:** (1) The start light goes as a marked cabin leaves. (2) Drive the road while it flies straight over the forest. (3) Glance up at the bends to see who leads. (4) Arrive first.
- **Win / lose:** Before the cabin or after it.
- **Scoring:** Your lead, counted in cabins. They pass 8.8 seconds apart (*measured*), so "I beat it by three cabins" is a real, visible score.
- **Difficulty:** Each level gives the cabin one more cabin of head start. Awana to the middle station takes a cabin 202 seconds for about 4 km of road, close to what a careful driver needs at the test driver's average speed. The long version, Gohtong Jaya to the top on the other line, takes a cabin 9:27 for about 8.3 km of road.
- **Why replay:** The rival is perfectly fair and always visible. The levels climb one small step at a time.
- **Motivation:** Near misses. Losing by half a cabin is unbearable.
- **Reuse:** Both cable cars and their timing. New: a finish on the loop, one marked cabin, a lead indicator.
- **Effort:** Medium, at the low end.

### 3. Kereta Kuning (The Yellow Car)
*Do not overtake it. Do not trust it.*

> **Built differently.** The owner found this idea too tame. The car now hunts the player up the mountain, over three nights. See `docs/superpowers/specs/2026-12-28-yellow-car-three-nights-design.md`. The text below is the first idea.

- **Concept:** Based on the old Karak Highway legend of a driverless yellow car. At night in thick kabus you can hardly see the road, but you can see its tail lamps. It is your only guide, and sometimes it lies.
- **How it plays:** (1) Drive in fog until yellow paint appears ahead. (2) Stay close enough to see its lamps. (3) At most bends it shows the right line. At a few it drives straight through the barrier. (4) Spot the lie from the kilometre posts, the kerbs and small tells, such as a lamp that flickers beforehand.
- **Win / lose:** Reach the resort. Overtake it and it is ahead of you again, closer, and the fog is thicker. The third time, the run ends.
- **Scoring:** Metres driven within sight of it, multiplied by lies survived.
- **Difficulty:** More lies, weaker tells, then a second yellow car that disagrees with the first.
- **Why replay:** The lies move every run, so it cannot be memorised. It is also the clip people will share.
- **Motivation:** Curiosity and dread, and a story to retell.
- **Reuse:** Night, kabus, remote-car drawing, a recorded line. New: when it lies, its behaviour, sound. Use an existing car body with its own worn yellow paint.
- **Effort:** Medium.

### 4. Simpan atau Teruskan (Bank or Push)
*Stop now and keep it, or risk one more bend.*

- **Concept:** Each clean bend adds to a pot, and the pot grows faster the longer you go. Touch anything and it is gone. To keep it, you must come to a full stop in a marked box.
- **How it plays:** (1) Start with an empty pot. (2) Each clean bend adds more than the last. (3) Boxes wait at the gaps in the dividing wall. (4) Stop fully inside to bank, then set off again with the growth reset to one.
- **Win / lose:** A run is three crashes or five minutes. Only banked points count.
- **Scoring:** 100 for the first bend, half as much again for each one after it, times a pace factor so that crawling earns little.
- **Difficulty:** Boxes become smaller and rarer. Wet or dark roads raise the growth.
- **Why replay:** It creates one honest dilemma every minute, and every lost pot has an obvious culprit.
- **Motivation:** Loss aversion and the pull of "one more".
- **Reuse:** Route distance, wall gaps, drift and speed data. New: contact detection, boxes, the pot.
- **Effort:** Medium.
- **Tone:** Keep it about nerve. No casino look, chips or real-money link, however tempting the location is.

### 5. Jangan Tumpah (Don't Spill)
*Deliver teh tarik to the hotel.*

- **Concept:** There is a full glass on your dashboard. Braking, steering and bumps slosh it. A nod to the tofu cup in *Initial D*, with a Malaysian drink.
- **How it plays:** (1) Collect the order at Gohtong Jaya. (2) Drive to the resort. (3) Watch the glass, not only the road. (4) Hand over what is left.
- **Win / lose:** Below a quarter of a glass, the customer refuses it. Too slow, it goes cold.
- **Scoring:** Share left, multiplied by a time factor. A full glass at a slow pace and half a glass at a wild pace should come out nearly equal, so there are two ways to be good.
- **Difficulty:** Teh tarik, then a tray of three, then a bowl of curry laksa, then a wedding cake.
- **Why replay:** It reverses the skill. A drift master can be terrible at it, and an Axia can beat an S15.
- **Motivation:** Competence in something new, plus comedy.
- **Reuse:** Acceleration from the car physics. New: a simple liquid model and a properly textured glass.
- **Effort:** Easy.

### 6. Brek Panas (Hot Brakes)
*Going down is the hard part.*

- **Concept:** On the full downhill, brakes heat up and lose bite. Players must use low gears, lift early and choose which bends deserve the brakes.
- **How it plays:** (1) Start at the top with cold brakes. (2) A temperature glow sits beside the speed. (3) Hold a lower gear to slow the car. (4) Arrive at Sempah with brakes that still work.
- **Win / lose:** Finish, or run out of brakes and end in the escape area.
- **Scoring:** Time, with a bonus for the coolest finish.
- **Difficulty:** Heavier car, warmer day, then rain, which cools the brakes but takes the grip.
- **Why replay:** It adds a second resource to racing. The fastest sector may ruin the next three.
- **Motivation:** Planning, then being proved right five bends later.
- **Reuse:** The downhill route, the cars' real weights. New: heat model, manual gear hold, smoke.
- **Effort:** Medium.
- **Tone:** Real people have died on this descent. Keep it mechanical, never use buses or accident imagery.

### 7. Lampu Mati (Lights Out)
*Every dark metre is worth more.*

- **Concept:** A night run where you score only while your headlights are off.
- **How it plays:** (1) Flash the high beam to memorise the road ahead. (2) Switch off and drive from memory. (3) The multiplier grows while it is dark. (4) Flash again when your nerve goes, which resets it.
- **Win / lose:** Reach the end of the stage. A crash empties the multiplier and costs time.
- **Scoring:** Speed × dark time × multiplier.
- **Difficulty:** Street lamps lit, then out, then kabus, then only five flashes.
- **Why replay:** It turns knowing the map into a super power. Your single map becomes the *reason* the mode works.
- **Motivation:** Fear under your own control, and visible expertise.
- **Reuse:** All the light controls exist. New: scoring, and a check that dark is dark but readable on phones.
- **Effort:** Easy.

### 8. Tepat (Dead On)
*Not fast. Exact.*

- **Concept:** Each marked post shows a speed. Pass it at precisely that speed.
- **How it plays:** (1) See 87 on the next post. (2) Hit 87 as you pass it. (3) The next one says 54, and it is just after a hairpin.
- **Win / lose:** Three misses of more than 10 km/h end the run.
- **Scoring:** 100 for exact, falling with each km/h of error. Perfect passes in a row multiply.
- **Difficulty:** Posts come closer together. Then the speed number disappears, and you judge by engine note and gear.
- **Why replay:** Instant, exact feedback ("off by 2") invites a correction.
- **Motivation:** Precision, like closing the last piece of a puzzle.
- **Reuse:** Post positions, speed. New: numbers on posts, scoring.
- **Effort:** Easy.

### 9. Berani Sebut (Call It)
*Say your time before you drive it.*

- **Concept:** You name the time you will do. Only then do you drive. A bold call pays, but only if you keep it.
- **How it plays:** (1) See the stage, the car and the weather. (2) Set your time on a dial that shows what each call is worth. (3) Drive. (4) Beat your call and be paid for how bold it was, not how much you beat it by.
- **Win / lose:** Slower than your call scores nothing. Five calls make a match.
- **Scoring:** Based on how your call compares with a reference time for that car and stage. In a room, everyone calls in secret and all the calls are revealed at the start line.
- **Difficulty:** You set it yourself. Later rounds are on a stage you have not practised, or in the wet.
- **Why replay:** Missing by two tenths hurts more than losing a race, and a slower driver who knows their own limits can beat a faster one.
- **Motivation:** Commitment. People try harder to keep a promise they made.
- **Reuse:** The whole time attack. New: a dial and a formula.
- **Effort:** Easy. The best ratio of fun to work in this document.

### 10. Rasuk (Possession)
*Drive inside someone else's car.*

- **Concept:** A ghost runs the stage. You score only while your car overlaps it. Not behind it, but inside it.
- **How it plays:** (1) Start in the ghost. (2) Match its line, braking and drift angle. (3) Slip out and the score stops. (4) Your own best run becomes a ghost for others.
- **Win / lose:** Stay within the ghost for 60 percent of the stage to "possess" it.
- **Scoring:** Seconds of overlap, more for matching the angle in a slide.
- **Difficulty:** Slow ghosts, then a friend's, then the record holder's.
- **Why replay:** It is a driving school in disguise. Following the best line teaches it, so players become faster everywhere else.
- **Motivation:** Flow, and learning by imitation.
- **Reuse:** Playback and overlap test. Impossible with solid cars, natural here.
- **Effort:** Medium first, then Easy once mode 1 has built the recorder.

### 11. Oper Kunci (Pass the Keys)
*One climb, many drivers, never online together.*

- **Concept:** A relay across time. You drive one stage and hand the car on **exactly as you left it**: same speed, angle and place on the road.
- **How it plays:** (1) Take the keys from a link or from an open chain. (2) The game begins mid-corner, with the car as the last driver left it. (3) Drive your stage. (4) Send the keys on.
- **Win / lose:** The chain ends when a driver misses the stage's limit. The complete climb is the finished work.
- **Scoring:** Total time of the team. Handovers are rated: arriving fast and straight is a gift, arriving sideways is revenge.
- **Difficulty:** Tighter limits as the chain grows. A second lap in the rain.
- **Why replay:** Somebody is waiting for you, and you want to see what happened to the car you passed on.
- **Motivation:** Obligation and shared ownership. It also brings in new players by itself, because the next driver needs an invitation.
- **Reuse:** Stages, car state, server storage. New: stored chains, links, starting a moving car while the ground loads.
- **Effort:** Hard.

### 12. Kejar Kabus (Outrun the Fog)
*The mountain is swallowing the road.*

- **Concept:** Survival. A wall of kabus climbs behind you and speeds up. There is no finish.
- **How it plays:** (1) Two seconds' head start. (2) Mistakes let it closer; the mirror and the sound tell you how close. (3) Inside it you see almost nothing, but you can still fight your way out. (4) The loop repeats, so the run has no end.
- **Win / lose:** Five seconds inside ends the run.
- **Scoring:** Distance, with a multiplier for staying just ahead of it.
- **Difficulty:** Rises by itself, with every kilometre.
- **Why replay:** A single number to beat, a clear cause of death and an instant restart.
- **Motivation:** Urgency. Being hunted focuses people more than a clock does.
- **Reuse:** Fog and the closed loop. New: a front that moves along the road, and its sound.
- **Effort:** Medium.

### 13. Satu Nyawa (One Life)
*The roguelike. Build a run, not a car.*

- **Concept:** Climb eight stages on one life. Between stages the road splits into three lanes, and the lane you drive through is your choice: each gives something and takes something.
- **How it plays:** (1) Pick a car. (2) Survive a stage with its own goal. (3) Choose a lane, at speed, without stopping. (4) Combine choices into something absurd. (5) Reach the top, or start over.
- **Example lanes:**

| Lane | Gives | Takes |
|---|---|---|
| Tyres of glass | A third more grip | One contact ends the run |
| Night owl | Double points in the dark | One headlight |
| Borrowed time | 20 seconds now | 30 seconds in stage eight |
| Heavy boot | More power | The throttle has only on and off |
| Old friend | Your best ghost shows the line | You may not touch it |
| Insurance | One crash forgiven | No points this stage |

- **Win / lose:** Clear stage eight. Your condition bar falls with every knock and does not refill unless you choose a repair lane.
- **Scoring:** Stages cleared × risks carried.
- **Difficulty:** After a win, a "height" setting adds one permanent handicap, up to ten.
- **Why replay:** No two runs are alike, and every loss suggests another combination.
- **Motivation:** Discovery and self-expression.
- **Reuse:** Every other mode becomes a stage goal, so it is best built late. New: run state, modifiers, balance work.
- **Effort:** Hard.

### 14. Penumpang (Passengers)
*Three people in the car. Three different opinions.*

- **Concept:** Your passengers want contradictory things and complain about it, in the voice of your crash jokes and billboards.
- **How it plays:** (1) Pick up two or three passengers. (2) Each has a mood. The auntie wants smooth, the nephew wants sideways, the tourist wants slow past the billboards. (3) Satisfy them in turn. (4) Get paid by mood at the top.
- **Win / lose:** Someone whose mood reaches zero asks to get out, and takes their fare.
- **Scoring:** Sum of moods, with a large bonus if everyone arrives happy.
- **Difficulty:** Odder passengers: one who is carsick, one who only speaks when you are lost, one who does not appear in the mirror.
- **Why replay:** Collecting characters and hearing new lines.
- **Motivation:** Humour and collection. This gives the game a personality no rival can copy.
- **Reuse:** Smoothness, drift, speed, place. New: moods, writing, small portraits.
- **Effort:** Medium. The work is mostly in the writing.

### 15. Macam Robot (Act Natural)
*Hide among the machines.*

- **Concept:** A room mode. Eight cars climb. Most are robots, two or three are players pretending to be robots. One player is the hunter.
- **How it plays:** (1) Everyone looks alike. (2) Hidden players have secret tasks: flash twice, touch the kerb at KM 10, be last at the toll. (3) The hunter drives among them and watches. (4) A horn beside a car is an accusation.
- **Win / lose:** The hunter has three accusations. Hidden players win by completing their tasks.
- **Scoring:** Per task done or player found. Roles rotate.
- **Difficulty:** Cleverer robots that make human mistakes.
- **Why replay:** People are the content. Accusing a robot, loudly, is funny every time.
- **Motivation:** Bluffing and social play.
- **Reuse:** Rooms, horn, lights, playback for robots. New: believable robots shared by the room, roles, tasks.
- **Effort:** Hard.

### 16. Golf Drift
*Nine bends. Par is three.*

- **Concept:** Golf rules for sliding. Each hole is a bend with a box at its exit. Bring the car to rest inside it, facing the way the flag asks.
- **How it plays:** (1) Look at the hole. (2) Take the run-up, pull the handbrake, slide. (3) Stop. In the box is done. Outside, play on from where you lie. (4) Fewest strokes over nine holes.
- **Win / lose:** Lowest card wins.
- **Scoring:** One stroke for each handbrake pull. Under par for a first-try stop.
- **Difficulty:** Smaller boxes, backwards parking, wet greens.
- **Why replay:** Slow, silly and precise. A break from racing that still trains car control.
- **Motivation:** "I can do that hole in one."
- **Reuse:** S15, handbrake, wide loop road. New: boxes, strokes. Front-drive cars could get their own card, because they can slide with the handbrake too.
- **Effort:** Medium.

---

## 4. Twists to drop into any mode

Small rules that can be switched on in races, dailies and One Life.

| Twist | What happens | Why it works | Effort |
|---|---|---|---|
| **Patah Balik** (turn back) | In a room race a siren sounds at a hidden moment. Everyone must turn at the next gap in the wall and race the other way. The last driver now leads. | Nobody can relax or give up. The best party twist here. | Medium |
| **Lying boards** | One speed target or arrow in ten is false, and its paint is slightly wrong. | Rewards attention | Easy |
| **Toll choice** | Nine lanes, each with a different small effect, shown only on approach | A decision at 100 km/h | Medium |
| **Silent car** | No speed or rev display. Drive by ear. | Makes a known road new | Easy |
| **Black out** | Every street lamp dies for ten seconds | A shock everyone shares | Easy |
| **Handcuffs** | One restriction: no brake, no left steering beyond half, one gear | A puzzle made from a car you know | Easy |
| **Weather front** | Dry below Awana, wet above it | Changes the plan mid-run | Medium |
| **Double or nothing** | After a personal best, a prompt: do it again within 1 percent for double | Catches players at their happiest | Easy |
| **Rubber memory** | The room's skid marks stay all evening and the clean line grips slightly more | A shared history | Medium |
| **Swap** | Halfway, each driver changes to the car of the one behind | Breaks a runaway lead | Medium |

---

## 5. Raja Selekoh: the system that ties it together

**Every bend on the mountain has an owner.**

The road has about 58 tight bends. In *any* mode, each clean bend is timed. Be the fastest through one and your name stands there. Bend records are kept per car, so the Axia crown is as real as the S15 crown.

Why it matters:

- A nine-minute climb now holds dozens of small chances to win. A ruined lap can still take a crown.
- It gives a place to weaker players: someone who can never win the climb can own *one hairpin*.
- Losing a crown is the best reason to return. "Someone took your bend" is specific, personal and quick to answer.
- It works with few players. A room of four friends has its own kings.

Needs: bend boundaries, timing, server records, and possible-time limits for each bend. **Medium**, and it is worth doing early, because every later mode feeds it.

---

## 6. Daily and weekly loops

| Rhythm | What | Rules | Effort |
|---|---|---|---|
| **Anytime** | Own bests, ghosts, crowns | Unlimited | Medium |
| **Daily: Puncak Hari Ini** | One stage, car, mode and twist, the same for everybody | Practise freely. Three counted tries. | Easy without ghosts |
| **Live: Amaran Ribut** (storm warning) | When it truly storms in Genting, a special event opens for as long as the storm lasts | Rare rewards, never announced ahead | Easy, the weather feed exists |
| **Weekly: Piala Puncak** | Five rounds, best four count, last round is the full climb | Results from the whole week | Medium |
| **Season**, eight weeks | A theme, such as monsoon or haze, and one new passenger or twist | Crowns reset, history stays | Medium |

**How they connect**

```text
Daily (three tries)
   -> improves a stage time -> takes a bend crown -> friend is told
   -> records a ghost       -> friend possesses it, or beats it
   -> stamps the logbook    -> opens a rank exam
                                    -> rank opens new rules and rivals
Weekly cup <- the best ghosts of the week become next week's rivals
```

**Leagues without a crowd.** A classic league with promotion needs hundreds of active players, or it looks dead. Start with a **ghost ladder**: you always face the recorded run just above yours. Fill it with your own runs and test-driver runs, clearly marked as such. Change to groups of 20, with five going up and five down, once about 200 people play each week.

**Rules that keep it healthy.** No punishment for a missed day. A streak bends but does not break: five days of seven keeps it. Nothing expires that a player has already earned.

### Hidden challenges

Never listed, only shown as an empty stamp with a hint.

1. Finish the full climb without touching the brake.
2. Pass the toll, turn at the next gap, and come back within a minute.
3. Reach the top at the moment of the real sunset.
4. Follow the yellow car to the end without passing it once.
5. Read all the billboards in one drive, below 40 km/h past each.
6. Drive the whole climb in the Axia faster than your own best in the S15.

---

## 7. Making one map feel like many

| Lever | Do this | Effort |
|---|---|---|
| **Weather** | Same rain for all in ranked events. Let it change with height. | Easy |
| **Time of day** | Four named slots: Subuh, Tengahari, Senja, Malam. Boards of their own only for Malam. | Easy |
| **Road condition** | Damp, wet, leaves on the inside of a bend, a closed lane | Easy to Medium |
| **Traffic** | Three to five placed cars with fixed timing, the same for every player. A slow lorry becomes a moving chicane that can be learned. | Medium, more if they are solid |
| **Objective** | Exact, smooth, dark, sideways or first. Changes the feel more than scenery does. | Easy |
| **Checkpoints** | Place gates off the ideal line, so that the known line is wrong | Easy |
| **Direction** | Uphill is about momentum, downhill about restraint. Treat them as different sports. | Easy |
| **Rivals** | Ghosts with a character: one brakes late, one is perfect in the wet and poor in the dry | Medium |
| **Events** | Black out, siren, fog front, cable car arrival | Easy to Medium |
| **Restrictions** | One car for all, no display, limited flashes | Easy |

Work in this order: **objective, direction, light, then weather.** The first two change what the player's hands do. The rest changes what they see.

**Keep the rule of one new thing.** A daily has one twist, not four. Players should be able to say in a sentence what is special about today.

---

## 8. Progression: from L plate to Legenda

**Principle: the driver improves, not the car.** No power upgrades. They would ruin the leaderboards and make old records meaningless. Players unlock *rules, rivals and recognition*.

**Don't lock what is free today.** All six cars stay open to everyone.

| Rank | Shown on the car | How to reach it | What it opens |
|---|---|---|---|
| **Lesen L** | Red L plate | Start here | Stages, Call It, Don't Spill |
| **Lesen P** | P plate | Exam: three stages without contact | Daily, Dead On, Seven Selves |
| **Budak Bukit** | Club sticker | Beat two rival ghosts, own a bend in a room | Lights Out, Hot Brakes, weekly cup |
| **Pelumba** | Number plate of choice | Exam in the wet, plus one stage in each of four cars | Yellow Car, Bank or Push |
| **Raja Selekoh** | Crown for your best bend | Hold five crowns, or finish a cup in the top quarter | One Life, making a daily for your room |
| **Legenda Puncak** | Gold badge | The full climb under a hard limit, up and down, dry and wet | Your ghost becomes a rival for everybody |

- **Ranks come from exams, not points.** An exam is short, can be retried at once, and proves something. A number that grows by itself does not.
- **Reputation** decides which exam you may take. It comes from *variety*: the first daily, a new car, a new stage. The tenth repeat earns almost nothing, so grinding does not pay and no one is pushed to play for hours.
- **Buku Log** (logbook) is the home of progress: stamps for stages, a page for each car with its kilometres, crowns, hidden challenges.
- **Car bond.** Kilometres in one car earn small visible marks: a faded sticker, a toll tag, road dust. Looks only.

**Missions**

- *Three a day*, of different kinds: one of skill, one of variety, one that is social or funny. For example: "Four perfect posts in Dead On", "Drive the Saga in the rain", "Possess a friend's ghost".
- *One a week*, larger: "Bring the wedding cake to the hotel".

**The best reward you can give: a billboard.** The road has 33 of them. The cup winner's name and car stand on one for a week, and everyone drives past it. Your own medals can hang on others, visible only to you. It costs one texture, and players will want it more than any coin. Public names need a filter and a way for you to remove them.

---

## 9. Priorities

Replay value is my judgement, not a measurement.

| Feature | Replay value | Effort | Order |
|---|---|---|---|
| Stages with instant restart | Very high | Easy on the climb, Medium on the loop | 1 |
| Ghost recorder | Very high | Medium | 1 |
| Seven Selves | Very high | Medium | 1 |
| Call It | High | Easy | 2 |
| Don't Spill | High | Easy | 2 |
| Dead On | Medium | Easy | 2 |
| Daily, three tries | Very high | Easy | 2 |
| Lights Out | High | Easy | 2 |
| Bend crowns | Very high | Medium | 3 |
| Possession | High | Easy after the recorder | 3 |
| Last Cabin | High | Medium | 3 |
| Ranks, exams, logbook | High | Medium | 3 |
| Storm warning event | Medium | Easy | 3 |
| Yellow Car | High | Medium | 4 |
| Bank or Push | High | Medium | 4 |
| Outrun the Fog | High | Medium | 4 |
| Weekly cup, billboard prize | High | Medium | 4 |
| Turn Back race twist | Medium | Medium | 4 |
| Hot Brakes, Passengers, Golf Drift | Medium | Medium | 5 |
| One Life | Very high | Hard | 5 |
| Pass the Keys | High | Hard | 6 |
| Act Natural | High with friends | Hard | 6 |

**Ambitious, and honestly labelled so:** One Life, Pass the Keys and Act Natural. Everything else can be made with the present engine.

---

## 10. Recommendations

### The five most innovative modes

1. **Seven Selves**: your own skill becomes the obstacle.
2. **The Yellow Car**: a guide you need and cannot trust, from a legend of this very highway.
3. **Pass the Keys**: a relay in which you inherit the previous driver's mess.
4. **Possession**: only possible because your cars are not solid.
5. **The Last Cabin**: only possible on this mountain.

### The three easiest to build

1. **Call It**: a dial and a formula on top of time attack.
2. **Dead On**: speed at a known place.
3. **Don't Spill**: acceleration the physics already knows.

### The one to build first: Seven Selves

On Tujuh Selekoh, with instant restart.

- A try lasts about a minute, and the next one starts by itself.
- It needs no other players, so it is fun on the first day with an audience of one.
- It explains itself in one sentence and in one video clip.
- It uses your best, unraced piece of road.
- It forces you to build the stage system and the ghost recorder, and those two make Possession, Last Cabin rivals, the ghost ladder and the daily far cheaper.

**The main risk:** the road may be too narrow for seven ghosts, so late rounds feel like luck. Test exactly that first, with a rough version and no menus. If it is too crowded, let the oldest ghost leave after five rounds. If friends do not restart at least five times without being asked, stop and build Call It with the daily instead.

### Game structure and menu

Keep Home as short as it is now. One card leads: today's mountain.

```text
HOME
  Tonight on the mountain        [the lead card: live weather + today's challenge]
      Try it (3 left) | Practise | Results
  Play
      Race         Time attack, Drift            routes or stages, solo or room
      Challenge    Call It, Dead On, Don't Spill, Lights Out, Golf Drift
      Survive      Seven Selves, Outrun the Fog, Bank or Push, One Life
      Legends      The Last Cabin, The Yellow Car, Hot Brakes, Passengers
  Free drive
  Friends          Room, Possess a ghost, Pass the Keys, Act Natural
  Logbook          Rank and exam, crowns, stamps, cars, hidden challenges
  Leaderboard      Mountain, stage, bend | all cars or one | everyone or room
  Workshop, Settings
```

New players see only Race, Call It and Don't Spill. The rest appears with rank, so the menu never frightens anyone.

After each run, one large button: **Again**. Beside it, one specific reason: "0.4 s from Ali's crown at bend 5".

### Roadmap

| Phase | Build | Move on when |
|---|---|---|
| **0. Now** | Time attack, drift, five routes, rooms, boards | |
| **1. One more go** | Tujuh Selekoh as the first stage, instant restart, ghost recorder, rough Seven Selves | Friends restart five times unasked |
| **2. A reason for today** | The other stages, Call It, Dead On, Don't Spill, Lights Out, the daily with three tries | People return the next day without a reminder |
| **3. A name on the mountain** | Bend crowns, Possession, Last Cabin, logbook, ranks and exams, storm warning | Lost crowns are won back |
| **4. Legends** | Yellow Car, Bank or Push, Outrun the Fog, weekly cup, billboard prize, Turn Back | The cup has a steady field |
| **5. Depth** | Passengers, Hot Brakes, Golf Drift, then One Life from all the parts | One Life is played again after a win |
| **6. Together** | Pass the Keys, ghost ladder into leagues, Act Natural, more server capacity | |

Measure three things from phase 1: tries per visit, share who return the next day, and which mode people start second. Decide by those, not by this document.

### Before it can be sold

You asked me to think commercially, so these need answers before money is involved. They need proper legal advice.

- **Names:** the Genting name, and the Nissan, Proton and Perodua names and designs, belong to others.
- **Car models:** the S15 is under CC BY 4.0, which allows commercial use with credit. The other five are converted from files kept outside the repository. Check that their licences allow it.
- **Radio:** your README notes that no station has given permission.
- **The real road:** it is a public highway where people race illegally. Say clearly that this is a game, and never reward copying it.

---

## Questions only you can answer

1. Is this mainly a showcase for your portfolio, or a product you want to grow? A showcase should lead with the Yellow Car and the Last Cabin. A product should lead with Seven Selves and the daily.
2. May ghosts of players be public, or only visible to friends?
3. Malay names with English beneath them, as here, or English only?
