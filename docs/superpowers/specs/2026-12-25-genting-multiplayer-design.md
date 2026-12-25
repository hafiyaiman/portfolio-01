# Genting Multiplayer: Drift Together

Date: 2026-12-25
Status: awaiting the user's review

## Intent

Friends open a link, land on the same mountain and drift together in real time. They see each other's cars slide, countersteer, smoke and brake as it happens. It must feel like driving with someone, not like watching a recording.

## Decided by the user

- Real-time drifting with others.
- Private rooms joined by link.
- Cars pass through each other. No contact.

## My calls

- **8 players per room.** No accounts, no public room list.
- **No blocking lobby.** An invite link opens the game with the menu on a new "Friends" page: Join room, Name, Drive alone. Joining never needs typing, because a name is generated ("Driver 4821"). This works with a controller and on a phone.
- **Every browser simulates its own car.** The server only passes messages on. This keeps your own car free of lag, and accepts that a modified client can cheat. There is nothing competitive to protect.
- **Close cars are predicted to the present.** Far cars are shown 150 ms late, which is smooth. Within 60 m that delay shrinks, and it reaches zero at 20 m, so a tandem partner is drawn where they are now, estimated from their speed and acceleration. A sudden flick shows as a short correction.
- **The menu does not stop the world.** Your own car freezes, others keep moving. Others see you marked "paused".
- **Workshop:** your car disappears for others and your place in the room is kept.
- **Remote cars use the low-detail model**, with your friend's parts and paint, but no real headlight beams.
- **Overlapping cars turn see-through**, as does a car that is right in front of the camera.
- **Teleport** puts you 12 m behind the friend on the road centre. Your score stays.
- **Solo play is untouched.** No room, no connection, no extra cost per frame.

Not included: collisions, races, tandem score, chat, voice, spectating, public matchmaking. A tandem score is the natural next step and needs no change to the messages.

## Server

PartyKit, suggested earlier in the conversation, closed its hosted platform in October 2026. Its replacement is Cloudflare Workers with one Durable Object per room, which is what PartyKit ran on. We use that directly.

- It lives in `realtime/`, is deployed separately with `wrangler`, and needs a free Cloudflare account that the user creates.
- Vercel cannot hold a room by itself: connections close after 300 s on the free plan, and players in one room may reach different instances.
- Supabase and Ably count every delivered message. Eight players would use up a free month within two hours.

**Cost.** Only incoming messages count, 20 to one request, and 100,000 requests a day are free. At 15 updates a second a full room uses 21,600 requests an hour, so about **4.6 hours a day of a full room, or 37 player-hours, shared by all rooms**. The paid plan is $5 a month and covers about 46 full-room hours before small extra charges. That the free daily limit really counts 20 to one is our reading of the price list. If it does not, a full room would last only about 14 minutes a day for free, so this is checked on the real account before inviting many people.

When the server is unreachable or the limit is reached, the game says so and carries on solo.

## What stands in the way today

1. `paused` means three things at once: menu open, physics stopped, drawing stopped.
2. The workshop removes the whole canvas, so the connection cannot live inside it.
3. The car model keeps one shared copy and throws away every other build. A second car would take the first one's parts.
4. Brake lights, smoke, skid marks and the contact shadow know only one car.
5. Draw calls are nearly used up: Medium has none to spare, High 4, Ultra 6. A second car built the current way costs 26, so seven cost 182.

Point 5 decides how remote cars are built: four meshes per body, and all wheels in one instanced mesh.

## Performance allowance

A full room, seven remote cars in view, may add **40 draw calls and 0.34M triangles** to each quality level's solo budget. Potato draws only the nearest four cars. The real test is unchanged: High at 1080p on the reference PC, 99% of frames within 16.7 ms, no frame over 50 ms when someone joins.

## Privacy and safety

- The room code is 12 random characters (60 bits) and the link is the only way in.
- The server stores nothing permanently. Names and builds last as long as the connection.
- Names are shown as plain text, 16 characters at most. Every number received is checked before use.
- The server accepts browsers only from the game's own addresses, and drops connections that send too much.

## Checked before writing the plan

- The motion method was simulated with the game's own car physics at 60-90 ms delay. The largest error against the true position was 14 cm, and 7 degrees in a handbrake turn. It was still smooth at 200 ms, the longest delay tried.
- A throwaway room server ran locally with nine clients: eight joined, the ninth was refused, and packets reached exactly the other seven.
- Clock error between two players shifts a close car along the road, about 0.4 m at 72 km/h for 20 ms. It looks smooth but is not removed.

## Unknown until tried

- Real delay between Malaysian home connections. Singapore is the nearest place that hosts rooms, and the location is a request, not a guarantee.
- Whether the prediction looks right door to door. This can only be judged by driving it, so the plan reaches that test early.
- The current solo frame cost on the new climb, which was never recorded.
