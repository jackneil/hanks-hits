# Four-Wheeler Adventure 3D: Multiplayer Design Document

## Overview

Hank asked for three ways to play: **by myself**, **with friends** (a six-digit
PIN you share), and **with everybody** (one public world). Version 1 is shared
**presence**: you see the other players walking, riding, driving and flying in
your world, with a nickname tag over each one. You can chat, honk, wave, and
bump into each other in a cartoony way. Each player keeps their **own save**
(money, fleet, land); nothing about progress is shared or synced.

Hank's words: "You'll have the choice to either [enter a PIN] or click 'Play by
myself' ... the PIN should be shown at the top of the screen on the left side
... Another option is 'Play with everybody' ... It'll show those three options."

Later rules from Hank and Jack (the dad, who owns the servers):

- Nicknames are typed by the kid, with suggestions, and a clear "Don't use your
  real name! 🛡️" warning.
- Free-text chat in PIN rooms **and** in "Play with everybody"
  (`MULTIPLAYER_PUBLIC_FREE_CHAT`, default ON, can be switched off). Quick chat
  phrases in every room.
- Cuss words are deleted the moment they are typed ("Oops, no bad words! 🧼").
- Personal and contact info is always blocked, everywhere.
- Collisions are ON: cars bump cars, people bump people, cars bump people. A
  bump is a gentle shove or a stumble with stars. Nobody is ever hurt.
- Nobody can shoot another player with any weapon, or punch, or lift them.

## Core Loop

1. Start screen: tap **Start your adventure**, and before the world starts the
   three big buttons appear: 🙋 Play by myself / 👫 Play with friends /
   🌎 Play with everybody.
2. Friends: pick a nickname, then **Start a new game** (you get a PIN) or **Join
   with a PIN** (a big phone-style number pad, digits only).
3. In the world: the PIN sits at the top left, big ("PIN 482 913"), with a
   📤 Share button (the phone's share sheet, or copy). Tell a friend, they type
   it in, and they appear in your world.
4. Ride around together, race, chat, wave, honk, bump.
5. 🚪 Leave game (always visible) drops you back to playing by yourself.

Why it is fun: playing *with* someone is the biggest engagement hook there is
for kids this age (Roblox, Minecraft). A shared world with your own stuff in it
keeps the single-player progression meaningful.

## Progression

None of its own. Each kid's money, rides and land stay in their own save. No
save-shape change: multiplayer state is session only (nickname, room, chat,
mutes are in memory and gone when the page closes). `ACCEPTED_ROLLBACK_LOSS` is
untouched.

## Architecture

```
Browser (Four-Wheeler 3D)                     Railway: one Node process
---------------------------                    ------------------------------------
StartScreen -> PlayChoice  --POST /api/live-ticket-->  Next.js (ticket, 60 s, HMAC)
multiplayer/session.ts  ==WebSocket /api/play (hh-play)==>  gateway.ts upgrade router
MultiplayerLayer.tsx (scene)                           -> scripts/live/play.ts (ws server)
MultiplayerHud.tsx (PIN, chat)                            -> multiplayer/server/hub.ts (rooms)
```

- **Path and protocol:** `/api/play`, subprotocol `hh-play`, its own
  `WebSocketServer` next to the notifications socket (`/api/live`, `hh-live`).
  Its own `maxPayload` (1024 bytes), its own heartbeat (15 s ping) and limits.
  The notifications socket is unchanged.
- **Admission:** the existing live ticket (`/api/live-ticket`, HMAC with
  `AUTH_SECRET`, 60 s) plus the same Origin check as `/api/live`. Guests get a
  ticket too, so guests can play. The ticket's account id is **dropped** by
  `play.ts`; the room server never sees who anyone is.
- **In-memory rooms, one process.** Rooms live in the gateway process on the
  single Railway instance. A deploy or restart empties every room (clients
  reconnect and get a fresh PIN). Scaling to more than one instance would need
  a shared room store (for example Postgres LISTEN/NOTIFY or Redis) and sticky
  routing; not needed now.
- **Broadcast:** clients send their pose at most 10 Hz while moving (1 Hz while
  still); the server accepts at most 15 Hz per socket and broadcasts one
  snapshot per room per tick at 10 Hz, only when something changed.
- **Interpolation:** each remote player is drawn 150 ms in the past, blended
  between the two snapshots around that time; heading turns the short way; a
  jump of more than 60 m snaps (teleport).
- **Rendering:** remote players reuse the game's own models (`HumanFigure`,
  `VehicleModel` + wheels, `TransportModel`, `ArmyModel`), a drei `Html`
  nickname tag with a 🔇 Mute tap, and chat/emote bubbles. Tags only within
  160 m.
- **Collisions:** each remote player has a `kinematicPosition` Rapier body
  (capsule on foot, box in a ride) that follows the interpolated pose, so your
  own physics bumps into it. Somebody who appears right on top of you
  (everyone starts at the garage), or any body moving faster than 25 m/s or
  flying, is a ghost: you pass through it, so nobody is trapped or launched.
- **Client authority:** each client owns its own player. Nobody can move or
  hurt anybody else; a bump is a *request* the victim's own game turns into a
  small shove.

## Protocol

All JSON, one message per frame. Every inbound message goes through a strict
zod schema (`.strict()` rejects unknown fields), then clamping. Anything
malformed, oversized, unknown or too fast is dropped.

Client to server:

| `t` | Fields | Notes |
|---|---|---|
| `join` | `how: new\|pin\|everybody`, `pin?` (6 digits), `back?` (rejoin key), `name`, `ride`, `paint` | name checked by `checkName` |
| `s` | `x y z h v a r p`, `m?` (store model), `k?` (key of your own ride you are on) | pose; clamped to the world (±2100 m, y -80..1500, speed ±400) |
| `f` | `f: [{k r p m? x y z h t?}]` (≤8) | your parked rides within 150 m and a towed trailer (`t: 1`); `k` is a per-session short key, never a fleet id |
| `d` | `o k p v` | open (1) or shut (0) a door, `hood`, `trunk` or the `back` of player `o`'s ride `k` (within 8 m) |
| `j` | `o k s` (seat or null), `at?`, `take?` | sit in a seat of ride `o:k` (within 6 m), or get up; `at`: where a driver left it; `take`: owner takes the wheel back (within 10 m) |
| `g` | `k on w?` | owner: let others drive (`w: drive`) or ride in (`w: ride`) ride `k` (games with everybody); off puts them out |
| `x` | `k` | owner: ask the riders in ride `k` to get out (they stay out of it for the game) |
| `e` | `e: wave\|thumbs\|party\|laugh` | emote |
| `h` | | horn |
| `c` | `text` (≤120 chars after cleaning) | typed chat |
| `q` | `q` (quick chat id) | preset phrase |
| `b` | `to, dx, dz, s` | bump request |
| `k` | `to` | host only, PIN games: remove a player |
| `l` | `on` | host only, PIN games: lock or unlock (no new joins) |

Server to client: `hi` (your id, room kind, PIN, free chat on/off, players,
host, locked, your rejoin key), `room` (host or lock changed), `add`, `rm`,
`w` (snapshot: only the poses that changed by 5 cm or 0.01 rad; a newcomer
gets everyone), `e`, `h`, `c`, `q`, `b` (only to the bumped player), `no`
(refusal code), `F` (a player's shared rides), `C` (who sits where in one
ride, and `at` when its driver got out), `D` (a door), `G` (rides a player
lets others drive and ride in). A newcomer (or a player back from hiding)
gets everything in one `Y` frame; a slow phone that missed a beat gets the
poses again, nothing else.

The rejoin key is a random 16-character key per player per PIN game. A
dropped phone, a deploy within the 2-minute grace, or the hourly socket
refresh sends it back, so the player gets into the game even if it is
locked, and the game's maker is host again.

What a player is on the wire: a random 10-character id made by the server per
connection, the nickname, ride type, paint colour, pose, animation and emote.
**Never** an account id, email, IP, location, or the save. A unit test walks
every outbound message and fails on any other field.

## Safety Model

1. **Nicknames** (`multiplayer/textFilter.ts` `checkName`, client and server):
   2..16 characters, letters, digits, spaces and a few single-code-point emoji
   only. Rejected: bad words (with leetspeak), emails, URLs, `www`, @handles,
   5+ digits, birth years (1980-2039), street words (street, st, road, rd,
   ave, ...), school and age words (grade, class, elem, age, Mrs, 5th, ...),
   US states and capitalised state codes ("Jake Ohio", "Jake TX"), app names
   even inside words ("SnapJake123", "Jake on IG"), two or more number words,
   your own word plus a number 4-17 ("Jake 9" reads as an age), "my name is".
   A rejection says "Let's pick a different one!" and offers suggestions.
   Two capitalised words that are not from the suggestion lists ("Jake
   Smith") get a softer "That looks like a real name! Pick a fun nickname
   instead. 🛡️" with suggestions.
   Suggestions are "Adjective Animal 42" from curated lists.
2. **Bad words:** a curated list (`multiplayer/blocklist.ts`, ROT13-encoded so
   the repo does not show them) of stems (matched inside words) and whole
   words, plus phrases. Matching folds case, accents, look-alike letters,
   leetspeak (`1 ! 3 4 @ 5 $ 7 0 6`), sound-alikes (v→u, q→g), stretched letters, `f*ck` stars,
   s-p-a-c-e-d and two-piece splits. An allowlist protects innocent words
   (class, pass, assist, Scunthorpe, shiitake, cocktail, ...). Typing: a bad
   word is removed from the chat box and nickname box the moment it is typed
   (a word still being typed waits only if it could still become an allowed
   word). Server: anything that gets through is masked with stars.
   Telling someone to hurt themselves ("kys", "kill your self", "unalive
   yourself", "neck yourself", "g o d i e") or threats ("i will kill you")
   block the whole line. Look-alike letters l/i/1 fold together ("nlgga").
   **Speed:** the s-p-a-c-e-d check only looks as far as the longest blocked
   word, so a full 120-character line costs well under 2 ms (it was ~55 ms,
   which let 48 sockets stall every page). A test holds every filter function
   to a time budget.
3. **Personal info is never relayed, in any room:** phone-like digit runs (5+
   digits, spaced or dashed, or number words), emails, links, @handles, social
   apps (snap, insta, discord, tiktok, ...), street addresses, and questions
   like "where do you live", "how old are you", "send a pic", "what school",
   "don't tell your parents", "what state are you in", "wya", "asl", "i'm
   from ...", cameras ("show me ur face", "turn on ur cam", "video chat"),
   getting a kid alone ("are u alone", "is your mom home", "our little
   secret", "talk on another app", "somewhere private", "come to my house",
   "home alone", "where are your parents", "show me your feet", "what do you
   look like", "be my gf", "ur cute"), zip codes, "what town", "i go to ...
   elementary", with txt-speak spelled out first (whr, ru, dnt, skool, ...).
   Messaging apps (snap, insta, discord, ...) are always blocked, also
   s p a c e d or in leetspeak ("d1sc0rd"); game names and short forms kids
   also just talk about (roblox, minecraft, xbox, ig, sc, disc) only next to an
   account-looking name or in "my roblox", "add me on xbox". Digits in any
   script count, number words count ("fifty five fifty five twelve thirty
   four" is 8 digits), and every digit and number word a player sends is added
   up over 3 minutes: past 6, number lines are refused, so at most 6 digits of
   a phone number ever get out in pieces. Every invisible character (format, combining, tag,
   blank-looking letters) is stripped before any check. Blocked lines are
   never sent on; only the sender
   sees "That message isn't allowed. Keep personal stuff private! 🛡️".
4. **Strikes:** every blocked line (personal info or mean) is a strike. Three
   in 5 minutes pause that player's typed chat for 10 minutes ("Chat paused
   for a bit 🛡️"; quick chat still works). A second pause in "Play with
   everybody" takes them out of it, and their address cannot come back to
   everybody for 30 minutes. The split-number check does not count as a
   strike (kids talk about coins and scores).
5. **Chat:** typed chat in PIN rooms always; in public rooms while
   `MULTIPLAYER_PUBLIC_FREE_CHAT` is on (default). Quick chat (32 friendly
   phrases) and four emotes everywhere. 120 characters, one line per 1.5 s.
6. **Mute and Report:** every other player's tag has 🔇 Mute and 🚩 Report
   (also in the chat panel's player list). Muting hides their chat, emotes and
   horn for you and removes their lines from your log. Report also hides and
   mutes them for you for the rest of the session (not drawn, not solid,
   bumps ignored). Report is local only: nothing is sent or logged.
7. **Host controls (PIN games):** the player who made the game is the host.
   They get 🚪 Remove player on every tag and in the player list and 🔒 Lock
   game (no new players). Removing a player cancels **their rejoin key** (not
   their address, so a brother on the same Wi-Fi or a school network is not
   punished) and locks the game, so they cannot just type the PIN again. A
   valid rejoin key is checked before anything else, so anyone who was in
   gets back in, locked or not. If the maker drops (the hourly refresh, a
   sleeping phone), the next player stands in as host: for 5 minutes they may
   lock but not remove, and nobody can ever remove the maker. The maker
   coming back with their key is host again.
8. **No storage, no logs:** chat, names and positions are relayed in memory
   only. Nothing is written to the database or the console (errors log only an
   error name).
9. **No hurting anyone:** a bump is only applied if the bumper is visible, not
   muted or reported, within 8 m in *your own* view, and you are not already
   stumbling. The server relays a bump only if the two players are within 14 m
   now **and** were within 28 m one pose earlier (a teleport right onto
   someone does not count), and one player is bumped at most every 1.5 s by
   everyone together. Bumps are a capped shove (≤4 m/s on foot, ≤2.5 m/s in
   a ride) or a 1.4 s stumble with stars and a "Bonk! 💫" puff, then you pop
   back up. No damage, no health, no death.
10. **No shooting players:** every trigger (hunting rifle and bow, army rifle on
   foot, every ride gun: tank and light tank guns, autocannon, machine guns,
   howitzer, rocket salvo, flak, mortar, helicopter rockets, jet guns, drone
   missile) calls `guardFire` first (`multiplayer/fireGuard.ts`). If the line
   of fire, or the blast where it lands, touches a player or a ride with a
   player in it, the shot does not fire and the kid sees "🛑 Do not shoot other
   people." Shots already flying pass through players (`impactRule
   "remotePlayer"` is `pass`; the rifle only looks for animals and targets).
   There is no "hit player" message in the protocol. Carry ("Try to lift") only
   ever picks things it recognises, never a remote player.
11. **Hidden players:** a player off in space or on the train is `hidden`. The
    server sends a hidden player nobody else's position and drops their chat,
    quick chat, emotes, horn and bumps, so nobody can lurk invisibly.
12. **Sockets cannot pile up:** a socket must join within 10 s; a joined socket
    that sends no position for 20 s is closed; every socket is closed
    after about an hour (the game reconnects on its own with a fresh ticket
    and its rejoin key). A live ticket opens at most 2 sockets.
13. **"Play with everybody" note:** "Other players can see your character, your
   nickname and your chat. Keep personal stuff private!"
14. **Crash safety:** the room server runs in the same process as the website,
    so every message, tick and sweep is wrapped: a bug closes one socket, never
    the site.

## Shared rides (v2)

Hank: "The cars should not be on top of each other when you buy them. He
should be able to get in each other's car, open the trunk and stuff ... the
cars and people should not go through each other. You should always be able
to see each other's person on the vehicle or inside of the vehicle." And: "You
should also be able to drive the car, even if you do not own the car."

- **Parked rides are shared** (`f`/`F`): drawn like your own, solid, out to
  240 m; an unknown type is a plain box in its paint, never invisible. Every
  player starts with the same rides in the same garage spots, so another
  player's parked ride exactly on one of yours is not drawn, not solid and
  gives no prompts.
- **No stacked purchases**: every spot a bought ride lands (store lot,
  airport pad, Marina slip, RV Town site, army garage) also avoids the other
  players' rides and people (`lib/deliveryLot.ts` `setRemoteOccupied`).
- **Solid, always**: no more ghosting when fast or overlapping. Two bodies
  that start inside each other ease the local one out along the shortest
  axis at 3 m/s; a flying aircraft and the ground pass; the anti-launch
  spike clamp runs whenever another player is in reach. Not solid only when
  you sit in the same car.
- **Always visible**: the real model, paint and store model; the driver in
  the seat (or on the saddle); a person at the cockpit, helm or hatch of
  aircraft, boats and army rides; riders drawn sitting in their seats.
- **Shared cars** (`components/multiplayer/SharedCars.tsx`): the same door,
  trunk, hood, back and Sit Down prompts at another player's ride. The server
  keeps the seats and checks room, distance, a real and free seat (a car's
  seats, one driver's seat for other land rides, none for boats, aircraft
  and army), one seat each. Whoever sits in the driver's seat drives: the
  owner always; anyone in a PIN game; in a game with everybody only when the
  owner turned on "🔑 Let others drive". Passenger seats are open in a PIN
  game; in a game with everybody they need "💺 Let others ride" (off to
  start with). "👋 Ask to leave" keeps those riders out of that ride for the
  game. The visitor's game drives the ride
  as `mp-<owner>-<key>` (never saved, never sellable, paintable, upgradable,
  storable or fuelled); the owner's game hides its parked copy and shows it
  where the visitor drives it, and their pose may move no faster than
  100 m/s. Getting out leaves it where it stopped, in the owner's save too,
  but only on the map, on the ground, out of deep water (land rides) and
  out of buildings; anywhere else it goes back to where the owner parked it. Riding along (any seat of a ride someone else drives)
  pins you in the seat; "👋 Get up" puts you beside it. The owner can
  "🔑 Get my car back" from anywhere (close by they get in; far away it
  stays where it is) and "👋 Ask to leave". A driver who drops
  leaves the ride where it was; an owner who drops empties their rides.

## Limits

| Limit | Value |
|---|---|
| Players per PIN room | 8 |
| Players per public shard | 16 (fill the lowest shard with room first) |
| Inbound frame | 1536 bytes |
| Shared rides | 8 per player, one update per 400 ms |
| Car changes (doors, seats, settings) | 1 per 150 ms per player; 10 shared cars per owner, dropped when the ride leaves their shared rides |
| Shared ride reach | 250 m from its owner (a towed one 25 m) |
| Messages per socket | 25/s, burst 50; 100 drops in 10 s closes it |
| Pose updates accepted | 15/s per socket |
| Broadcast | 10 Hz per room, only when changed |
| Chat (typed or quick) | 1 per 1.5 s, 120 chars |
| Emote / horn / bump | 1 per 1 s / 0.8 s / 0.4 s |
| Bump range (relayed positions) | 14 m now, 28 m one pose earlier; one player bumped at most every 1.5 s |
| Sockets | 24 per IP (an IPv6 /64 counts as one IP), 1500 in total, 2 per live ticket |
| Socket lifetime | join within 10 s; closed after 20 s with no position (the game sends one a second, and every 5 s from a background tab); about 1 h max (reconnects on its own) |
| Rooms | 1000 in total; 6 new PIN rooms per IP per 10 min; 8 open at once per IP (empty ones waiting count) |
| Wrong PINs | 5 per socket (then closed), 8 per IP per 10 min; past 400 server-wide per 10 min, **every** PIN join waits 4 s in a line: addresses that missed lately in the slow line (1 check a second, 128 waiting), addresses with no recent miss in a fast line (2 a second, 32 waiting); a valid rejoin key skips both |
| Chat strikes | 3 blocked lines in 5 min pause typed chat 10 min; 2 pauses end "everybody" for the address for 30 min |
| Split numbers | 7 digits or number words in 3 min stop number lines |
| Empty PIN room | kept 2 min (a dropped phone can come back), then the PIN expires |
| PIN lifetime | 6 h after the room was made (no new joins after that) |
| Heartbeat | ping every 15 s, a missed pong drops the socket |

PIN brute force: with 1,000,000 PINs and, say, 100 live rooms, one guess finds
some room with probability 1/10,000. One IP gets 8 wrong guesses per 10 min
(about 1,150 a day: an 11% chance a day of landing in *some* stranger's room,
where it would see nicknames and chat, never identity). The server-wide cap of
400 wrong guesses per 10 min, after which every PIN is checked in one line at
1 a second, bounds a botnet with a fixed set of addresses to about 400 + 600
= 1,000 checks per 10 minutes. Addresses with no recent miss get a separate
fast line (2 a second) so a flooded slow line does not lock friends out; each
address can use the fast line only until its first miss, so keeping the fast
line busy costs an attacker 2 brand-new addresses a second (worst case about
400 + 1,800 checks per 10 minutes). Measured: 2,000
addresses trying a new PIN every second for 10 minutes got 942 checks (the
review measured 2,350 before this). Real friends still get in, a few seconds
slower, while an attack is going on. The real defence against a stranger who
guesses a PIN is the host: they see the newcomer, can remove them, and can
lock the game once everyone is in.

## Open decisions (Jack)

- A typed nickname can still be a real name in a form the filter does not
  recognise (all lowercase "jake smith", or a single first name). "Jake
  Smith" style names get a soft refusal with suggestions. If that is not
  enough for "Play with everybody", the simple fix is: public rooms only
  accept the suggested names.
- **X-Real-IP:** every per-IP limit (sockets, rooms, wrong PINs, chat bans)
  keys on `X-Real-IP`, exactly as the rest of the live gateway does on
  master. That is only safe if Railway's edge always sets it and a client
  cannot send its own. If a client can, one machine can look like thousands of
  addresses; the server-wide limits (1500 sockets, the PIN line at 1 a
  second, 2 sockets per ticket) still hold. Jack should confirm this on
  Railway; this branch does not change how the IP is read.

## Environment (Jack)

| Variable | Default | Meaning |
|---|---|---|
| `MULTIPLAYER` | on | `off` refuses every play socket (503); the start screen then says it can't reach other players |
| `MULTIPLAYER_PUBLIC_FREE_CHAT` | on | `off` makes "Play with everybody" quick chat only |
| `AUTH_SECRET`, `AUTH_URL` | (existing) | ticket signing and the allowed Origin, as for `/api/live` |

Production must run the Docker entrypoint (`node live-server.mjs`), which is
already the Dockerfile's `CMD`. Plain `next start` / `next dev` has no
multiplayer (the start screen says it can't reach the other players). Local:
`AUTH_SECRET=... pnpm --filter web dev:live`.

## Features (Priority Order)

1. MVP: three-way start, PIN rooms, public shards, presence with interpolation,
   nickname tags, emotes, horn, PIN badge with Share, Leave game.
2. Typed chat with live bad-word deletion and personal-info blocking, quick
   chat, mute, bumps with stumbles, the fire guard.
3. Later: see each other's rides' lights and trailers, race each other on the
   race loop, a "follow" waypoint to a friend, more than one Railway instance.

## Technical Approach

- `src/games/four-wheeler-3d/multiplayer/`: `protocol.ts` (schemas, limits),
  `textFilter.ts` + `blocklist.ts`, `nicknames.ts`, `interpolation.ts`,
  `bump.ts`, `fireGuard.ts`, `session.ts` (browser connection and store),
  `server/hub.ts` (rooms, no sockets; unit tested).
- `scripts/live/play.ts`: the WebSocket wiring; `scripts/live/gateway.ts`
  routes `/api/play` upgrades to it (a few lines).
- `components/multiplayer/`: `PlayChoice.tsx` (start choice, nickname picker,
  PIN pad), `MultiplayerHud.tsx`, `MultiplayerLayer.tsx` (scene),
  `multiplayer.css`.
- Small hooks in shared game files: `sounds.onHorn` / `playHorn(remote)`,
  `guardFire` in Hunting, ArmyRide and ArmyWorld, `impactRule("remotePlayer")`,
  `<MultiplayerLayer />` in World, `<MultiplayerHud />` in Game.
- CSP: the gateway already appends this site's `wss://` origin to
  `connect-src`, which covers `/api/play`.

## Child-Friendly Design

- Big buttons (44 px and up), a phone-style PIN pad, short words, 🔊 read-aloud
  on the start screen (including the nickname safety line).
- Gentle refusals: "Hmm, no game with that PIN. Check the numbers!", "Let's pick
  a different one!", "Oops, no bad words! 🧼".
- Leave game is always one tap away; mute is on every tag.
- Bumps are slapstick, never hurtful.
