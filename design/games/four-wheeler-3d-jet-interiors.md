# Four-Wheeler Adventure 3D: walk-in jets (G700 and 737)

## Overview

Hank: "You should be able to go inside of the jet and just walk around inside of it and be able to go to sleep in it. It should be about the same size as a real jet. You should be able to do the same stuff as that same exact jet. Everything in it should look exactly like that same exact model and jet. Real life." Asked which jet: both.

This adds two things:

- The airport "Jet" is a Gulfstream G700 at its real size, and you can walk inside it.
- A new ride, a Boeing 737-800 style airliner, is sold at the Fly Store for $900,000 and has its own walk-in cabin.

Both jets use our own livery. Neither carries a real airline's logos.

## Real measurements (sources)

| | Gulfstream G700 | Boeing 737-800 |
|---|---|---|
| Length | 109 ft 10 in (33.48 m) [1][2] | 129 ft 6 in (39.47 m) [5][6] |
| Wingspan | 103 ft (31.39 m) [1] | 117 ft 10 in (35.9 m) [7] |
| Cabin length | 56 ft 11 in (17.35 m) [2][3] | 98 ft 3 in (29.95 m) [8] |
| Cabin width | 8 ft 2 in (2.49 m) [2][3] | 11 ft 7 in (3.54 m) trim to trim [6][9] |
| Cabin height | 6 ft 3 in (1.91 m) [2][3] | about 7 ft 2 in (2.2 m) [8] |
| Windows | big oval windows, 28 in (71 cm) wide [2] | small windows about every 20 in |
| Seats | 4 areas: club, divan, dining, stateroom [1] | 3-3, aisle about 20 in; economy pitch 30 to 34 in [10][11] |

Sources (found with `firecrawl search`):

1. Gulfstream, G700 product page: https://www.gulfstream.com/en/aircraft/gulfstream-g700/ (wingspan 31.39 m / 103 ft; the five-area floorplan).
2. Wikipedia, Gulfstream G650/G700/G800: https://en.wikipedia.org/wiki/Gulfstream_G650/G700/G800 (length 33.48 m, cabin 17.35 m by 2.49 m by 1.91 m, window size).
3. GlobalAir, G700 specifications: https://www.globalair.com/aircraft-specifications/gulfstream-aerospace/gulfstream-g700-specifications/1669 (cabin 56 ft 11 in by 8 ft 2 in by 6 ft 3 in).
4. Guardian Jet, G700 brochure: https://www.guardianjet.com/jet-aircraft-online-tools/aircraft-brochure.cfm?m=Gulfstream-G700-208 (cross-check: length 33.5 m).
5. Boeing, 737NG airport planning document: https://www.boeing.com/content/dam/boeing/v2/airports/acaps/737NG_REV_C.pdf (737-800 length 129 ft 6 in).
6. Jettly, length of the 737-800: https://jettly.com/post/length-of-737-800 (39.47 m; cabin 3.54 m wide).
7. Boeing, 737 family table: https://www.boeing.com/commercial/737max (wingspan 35.9 m).
8. West Palm Jet Charter, 737-800: https://westpalmjetcharter.com/private-jets/charter-airliner/boeing-737-800/ (cabin 98 ft 3 in long, about 7 ft tall).
9. AeroCorner, Boeing 737-800: https://aerocorner.com/aircraft/boeing-737-800/ (cabin 3.54 m wide inside a 3.76 m fuselage).
10. United, Boeing 737-800 seat maps: https://www.united.com/en/us/fly/company/aircraft/boeing-737-800.html (seat pitch 30 to 34 in).
11. ExpertFlyer, 737-800: https://www.expertflyer.com/info-aircraft/boeing-737-800 (economy layout 3-3).

## Core loop

1. Fly in, land, stop, then tap Hop off. You come out at the bottom of the airstair, never under a wing.
2. Stand at the bottom of the stairs and tap **🚶 Go inside**. You appear inside at the door.
3. Walk around the cabin. The walls, seats, bed and galleys are all solid.
4. Use the stations:
   - **🛏️ Go to sleep** in the G700's bed, or **😴 Take a nap** in the airliner's seat 6C. Both open the usual wake-up picker.
   - **Eat a meal** at the dining table or the galley.
   - **Change your clothes** at the wardrobe.
   - **✈️ Fly** from the cockpit: you are in the pilot seat, ready to take off.
5. **Go outside** at the door takes you back to the bottom of the stairs.

## Layouts (front to back)

**G700** (cabin 17.35 m by 2.49 m by 1.91 m, plus a 2.3 m cockpit):

- the cockpit: two seats, sidesticks, four screens, the glareshield, the overhead panel;
- the entry: the airstair door on the left, the galley on the right;
- the club: four cream leather recliners facing each other across two tables;
- the divan: a three-seat couch, with a credenza and TV across from it;
- dining: a walnut table with four recliners;
- the bedroom: a real double bed, a nightstand and a wardrobe;
- the aft lav with its shower.

Eleven oval windows run down each side. The real jet has eight to ten a side.

**737-800** (cabin 29.95 m by 3.54 m by 2.2 m, plus a 2.5 m cockpit):

- the cockpit: two seats, yokes, six screens, the overhead panel;
- the forward galley, the forward lav and the L1 door;
- 26 rows of 3-3 seats, 32 in apart, with the aisle down the middle, overhead bins and reading lights, and exit signs at the overwing rows;
- two aft lavs, the aft galley and the aft doors.

## Rules

- **Go inside**: only on foot, only at the airstair (within 3 m of its foot), and only with the jet parked on the ground.
- **Sleep**: only with the jet parked on the ground (`canSleepAboard`). Sleeping uses the house's wake-up picker and `sleepUntil`.
- **Fly**: from the cockpit, the same as climbing in from outside. A locked jet puts you back outside.
- **Airliner**: flies on the same aircraft system as the other aircraft, with the same gas gauge, Hop off and parachute rules. It is not part of the Aircraft Package.

## Technical approach

- `lib/jetCabins.ts` holds the real measurements, the room boxes, the stations, the door positions, and the rules (`nearbyJetDoor`, `canSleepAboard`, `hopOutSpot`). It is pure, and the tests read it.
- `components/architecture/jetCabins.ts` builds the two rooms with the architecture Kit, colliders included.
- `components/JetCabin.tsx` draws a room at `INTERIOR_Y`. `HomeLife` routes its stations and actions: `home:jet`, `jet:fly`, and the sleep guard.
- `components/models/airlinerBody.ts` builds the 737's outside in real meters.
- The G700's tuning is now its real size, 33.5 m. Both big jets park on level concrete aprons south of the runway (`lib/airport.ts` `BIG_JET_APRONS`, flattened in `lib/terrain.ts`), placed clear of the county roads and their signposts. The airport fuel depot covers them.
- No change to what the save holds: the airliner is a new catalog ride with the usual fleet fields.

## Child-friendly design

- Big station buttons in the context slot, and E works on a keyboard.
- You can never get stuck: anywhere away from a station, E means Go outside, and Fly from a locked jet puts you back outside.
- Sleeping is cozy and safe. It is only possible on the ground.

## Two older fixes in the same change

- **Space Launch vs. the helicopter.** The Space Launch tower stands right beside the starter helicopter's pad, and its prompt used to take E from the helicopter. Now, when you stand closer to a ride than to the tower, the ride's "Get in" wins (`rideBeatsPlace` in `lib/destinations.ts`).
- **Hopping out under the wing.** Hop off from a big jet now puts you at the bottom of its airstair (`hopOutSpot` in `lib/jetCabins.ts`), not 2.3 m beside the pilot seat, which was under the wing.
