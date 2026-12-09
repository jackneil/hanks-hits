# Hank's Stunt Park: Design Document

## Overview

Hank: *"Put the Tesla Roadster Speed Strip closer to all the jumps... make there be more
area by all of it, and put some more things you could do... that area should just be the
stunt area, and add tons of cool ramps and all kinds of stunts, for all the cars and bikes
and stuff in the game, make it a pretty big area."* Then: *"very big, not too big: a little
bit smaller than the city"* and *"put stunts all around the area."*

Hank's Stunt Park grows out of the Tesla stunt half circle into a fenced, graded park packed
with ramps you can hit in ANY land ride (cars, trucks, Teslas, the monster truck, ATVs, UTVs,
dirt bikes, the F-250...). Every big air, flip, spin, loop, bus jump, crushed car and long
launch scores on a stunt meter, pays cash, and fills in stars on a Stunt Challenges board.

He picked all four headline stunts (Mega ramp 🚀, Half-pipe + bowls 🛹, Dirt bike track 🏍️,
Loop-the-loop 🔄) and added the Long Launch 🎯 and a Monster Truck Zone 🚙.

## Size and place

- **The city** (the town rectangle the game already uses, `noSignAreas` "town" = the hub
  plus its 30 m apron): x -550..-325, z -140..44 = **225 x 184 m = 41,400 m²**.
- **The park**: x -600..-340, z -640..-435 = **260 x 205 m = 53,300 m² (1.29x the city)**.
  It started at 190 x 180 m (83% of the city, "a little bit smaller than the city"), then
  grew to about 1.3x on the coordinator's call that fun, safe spacing beats the exact
  number. It keeps the Tesla half circle and its parked Tesla
  row along the north edge (they stay exactly where they are).
- Chosen by a scan of the world (roads, fields, mud pits, lake, town, runway, Bucky's,
  army base, Mudfest, train line, every landmark, plot, cabin, treestand and GPS place):
  no road, building or landmark is cut. The lone countryside jump ramps that fell inside
  the park or on the Long Launch are left out (lib/jumpRamps.ts).
- Graded flat at the stunt field height (16 m) by the terrain height function, so the
  physics heightfield and the drawn ground always agree; the grading also clears every tree
  and rock (trees never grow on a graded pad).
- **Road**: a new dirt spoke from the ring road to the east gate, an entrance arch
  "HANK'S STUNT PARK", and a fence with gaps all round.
- **GPS / map / help**: a "Hank's Stunt Park" GPS place at the gate, a map label, and a help
  topic ("where can I do stunts?").

## Long corridors that start at the park

The park is smaller than a 2 km strip, so the two long, straight features start at the
park's south edge and run out across open ground (both graded flat, both scanned clear):

- **Tesla Speed Strip** (moved): start line at the park, 1,800 m long, heading south-west.
  Same start lights, quarter-mile markers to 1 mile, timing and 199+ mph runs. (No clear
  2 km straight exists from the park, so the run-off past the 1-mile marker is shorter.)
- **The Long Launch**: a 350 m paved run-up with two glowing boost pads, a big launch ramp
  that "shoots you far", then a 400 m flat landing field with distance markers every 25 m.

## Core loop

Drive in → pick something to hit (there is always something within a few seconds) → get
air / flip / loop / crush → land → the stunt meter pops a celebration with the score and
cash ("🔥 Double flip! +$500") → a challenge star fills in → try a bigger one, or a
different ride.

## Features (priority order)

### Must-have (MVP)
1. **Park area**: grading, fence, arch, road, GPS, map label, help, trees and rocks cleared.
2. **Speed Strip move** with every reference updated (GPS, Autopilot destinations, sim
   starts, road graph test, tests).
3. **Stunt meter** for every land ride: airtime, flips (front/back), barrel rolls, spins,
   distance; cash with a per-landing cap; celebration popups.
4. **Mega ramp 🚀**: a tall roll-in tower drops into a huge kicker over a gap lined with a
   row of school buses and big trucks, then a long downhill landing. Bus counter.
5. **Loop-the-loop 🔄**: a full vertical loop with a stick-to-track assist above a minimum
   speed (the same forgiving trick as the Tesla half circle). Too slow: it lets go gently,
   auto-recovers, and says "Go faster for the loop! 🔄". Strong springs while on the loop
   so nothing clips (the King of the Sea lesson).
6. **Half-pipe + 2 bowls 🛹**: one big half-pipe, a deep bowl and a shallow bowl with smooth
   coping, so bikes and ATVs air out and spin.
7. **Dirt bike track 🏍️**: a looping motocross track with whoops, berms, tabletops,
   step-ups, a double, a finish line, a lap timer and a best lap.
8. **Long Launch 🎯** with 2 boost pads (strong forward burst, whoosh + flash, capped, once
   per pass, every ride class incl. bikes), distance markers every 25 m, best launch saved.
9. **Monster Truck Zone 🚙**: rows of crushable junk cars (squash flat with a crunch under a
   monster / big-tire ride, pop back later; they act as little ramps until crushed), dirt
   mounds and a big dirt hill, a rock-crawl, giant tire stacks, a log pile, a steep climb
   wall with a top platform. Crush counter.
10. **Stunt Challenges board** with stars and cash, saved bests.

### Important for fun
11. Extras so it feels full: kickers in 3 sizes, a wall-ride, a spine ramp, a long-jump
    with distance markers, a car stack to jump over.
12. "Stunts all around the area": rollers, small kickers and fun props scattered between
    the big features so there are no empty zones.

### Nice to have
13. Leaderboard for stunt bests (only if it fits the existing extractor pattern).

## Progression system

- **Bests** (saved): best stunt score, best airtime, most flips in one jump, buses cleared,
  longest launch, longest jump, best lap, loops completed, cars crushed.
- **Stunt Challenges** (each gives a star and a one-time cash prize), for example:
  - Clear 5 buses on the Mega Ramp
  - Complete the loop (any ride), and complete it on a dirt bike
  - Do a backflip, a barrel roll, a 360 spin
  - 3 seconds of airtime
  - Beat a 45 s lap on the dirt track
  - Launch 300 m!
  - Crush 10 cars!
  - Climb the monster wall!
- The board shows every challenge, filled or empty stars, and "X of Y stars".

## Engagement hooks

- **Immediate, juicy feedback**: big popups with emoji and cash on every landing; the
  number goes up (kids love numbers going up, like Cookie Clicker).
- **Clear goals with visible progress**: the challenge board with stars (a completion
  collection hook).
- **Personal bests**: "NEW BEST!" when a record breaks, the classic beat-your-own-score loop.
- **Variety and discovery**: six different headline areas plus scattered toys; every ride
  feels different on the same ramp (bike vs monster truck vs Tesla).
- **Forgiving failure**: bad landings auto-recover; nothing costs money.

## Scoring (sensible payouts)

Per landing (pure function, `lib/stuntScore.ts`):
- Airtime: 100 points per second over 0.6 s
- Flip: 300 each, barrel roll: 300 each, spin: 150 per 360°
- Distance: 4 points per meter over 15 m
- Buses cleared: 200 each
- Clean landing (wheels down, upright): x1.25
- Cash = points / 4, rounded to $5, capped at $1,500 per landing; loop completion $250,
  crushed car $25, challenges $1,000 to $5,000 once each.

## Technical approach

- `lib/stuntPark.ts`: pure layout (park bounds, every feature's place and size), the
  park/launch grading weights for the terrain, and the dirt hills, all in plain numbers so
  the terrain, the 3D park, the GPS and tests read one layout.
- `lib/stuntParkGeometry.ts`: builds every ramp, loop, half-pipe, bowl, berm, whoop and
  tabletop as plain vertex/index arrays from parametric surfaces. The SAME arrays feed the
  drawn mesh and a fixed Rapier trimesh collider, so physics and visuals can't disagree.
  Built once, merged per material.
- `lib/stuntScore.ts`: the stunt meter (airtime, rotations, distance, buses, loop progress)
  as a pure state machine fed one pose per physics step; no allocation per frame.
- `lib/stuntChallenges.ts`: challenge list, star checks, payouts.
- `lib/stuntPark.ts` boost pads and crushable cars: pure "once per pass" and
  "crushed until" logic.
- `components/StuntPark.tsx`: the park scene (merged meshes, instanced props: buses, junk
  cars, tires, logs, fence posts, markers), colliders, LOD by distance.
- `components/StuntParkRuntime.ts`: called from Vehicle.tsx each physics step (beside the
  Roadster step): feeds the meter, the loop assist, boost pads, crushing.
- Progress: an optional `stuntPark` block in the adventure save (bests, stars, counters);
  additive and optional, so old saves load unchanged; bounded in the Zod schema.
- Autopilot: drive-over ramps are not route blockers; the loop, buses, walls and props
  are (worldSolids).

## Child-friendly design

- Cartoony, bright colors; our own art for buses, junk cars and trucks (no logos).
- Big buttons (44 px+) for the challenge board and the popups; read-aloud on the board.
- Everything is forgiving: auto-recover after a crash, gentle fall-off on the loop, boost
  pads capped so nothing flies out of the world, crushed cars pop back.
- No real violence: cars get squashed flat like a cartoon and pop back.
- Short, simple popups with emoji ("🚌 x5 buses! +$400").
