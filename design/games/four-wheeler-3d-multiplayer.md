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
| `join` | `how: new\|pin\|everybody`, `pin?` (6 digits), `name`, `ride`, `paint` | name checked by `checkName` |
| `s` | `x y z h v a r p` | pose; clamped to the world (±2100 m, y -80..1500, speed ±400) |
| `e` | `e: wave\|thumbs\|party\|laugh` | emote |
| `h` | | horn |
| `c` | `text` (≤120 chars after cleaning) | typed chat |
| `q` | `q` (quick chat id) | preset phrase |
| `b` | `to, dx, dz, s` | bump request |

Server to client: `hi` (your id, room kind, PIN, free chat on/off, players),
`add`, `rm`, `w` (snapshot), `e`, `h`, `c`, `q`, `b` (only to the bumped
player), `no` (refusal code).

What a player is on the wire: a random 10-character id made by the server per
connection, the nickname, ride type, paint colour, pose, animation and emote.
**Never** an account id, email, IP, location, or the save. A unit test walks
every outbound message and fails on any other field.

## Safety Model

1. **Nicknames** (`multiplayer/textFilter.ts` `checkName`, client and server):
   2..16 characters, letters, digits, spaces and a few single-code-point emoji
   only. Rejected: bad words (with leetspeak), emails, URLs, `www`, @handles,
   5+ digits, birth years (1980-2039), street words (street, st, road, rd,
   ave, ...), "my name is". A
   rejection says "Let's pick a different one!" and offers suggestions.
   Suggestions are "Adjective Animal 42" from curated lists.
2. **Bad words:** a curated list (`multiplayer/blocklist.ts`, ROT13-encoded so
   the repo does not show them) of stems (matched inside words) and whole
   words, plus phrases. Matching folds case, accents, look-alike letters,
   leetspeak (`1 ! 3 4 @ 5 $ 7 0`), stretched letters, `f*ck` stars,
   s-p-a-c-e-d and two-piece splits. An allowlist protects innocent words
   (class, pass, assist, Scunthorpe, shiitake, cocktail, ...). Typing: a bad
   word is removed from the chat box and nickname box the moment it is typed
   (a word still being typed waits only if it could still become an allowed
   word). Server: anything that gets through is masked with stars.
3. **Personal info is never relayed, in any room:** phone-like digit runs (5+
   digits, spaced or dashed, or number words), emails, links, @handles, social
   apps (snap, insta, discord, tiktok, ...), street addresses, and questions
   like "where do you live", "how old are you", "send a pic", "what school",
   "don't tell your parents", gaming handles (roblox, fortnite, xbox, ...),
   "what state are you in", "wya". Digits in any script count as digits, and
   number-only lines are added up over a minute, so a phone number sent in
   pieces is caught. Every invisible character (format, combining, tag,
   blank-looking letters) is stripped before any check. Blocked lines are
   never sent on; only the sender
   sees "That message isn't allowed. Keep personal stuff private! 🛡️".
4. **Chat:** typed chat in PIN rooms always; in public rooms while
   `MULTIPLAYER_PUBLIC_FREE_CHAT` is on (default). Quick chat (32 friendly
   phrases) and four emotes everywhere. 120 characters, one line per 1.5 s.
5. **Mute:** every other player's tag has 🔇 Mute (also in the chat panel's
   player list). Muting hides their chat, emotes and horn for you and removes
   their lines from your log.
6. **No storage, no logs:** chat, names and positions are relayed in memory
   only. Nothing is written to the database or the console (errors log only an
   error name).
7. **No hurting anyone:** a bump is only applied if the bumper is visible, not
   muted, within 8 m in *your own* view, and you are not already stumbling;
   the server also checks 14 m between relayed positions. Bumps are a capped shove (≤4 m/s on foot, ≤2.5 m/s in
   a ride) or a 1.4 s stumble with stars and a "Bonk! 💫" puff, then you pop
   back up. No damage, no health, no death.
8. **No shooting players:** every trigger (hunting rifle and bow, army rifle on
   foot, every ride gun: tank and light tank guns, autocannon, machine guns,
   howitzer, rocket salvo, flak, mortar, helicopter rockets, jet guns, drone
   missile) calls `guardFire` first (`multiplayer/fireGuard.ts`). If the line
   of fire, or the blast where it lands, touches a player or a ride with a
   player in it, the shot does not fire and the kid sees "🛑 Do not shoot other
   people." Shots already flying pass through players (`impactRule
   "remotePlayer"` is `pass`; the rifle only looks for animals and targets).
   There is no "hit player" message in the protocol. Carry ("Try to lift") only
   ever picks things it recognises, never a remote player.
9. **"Play with everybody" note:** "Other players can see your character, your
   nickname and your chat. Keep personal stuff private!"
10. **Crash safety:** the room server runs in the same process as the website,
    so every message, tick and sweep is wrapped: a bug closes one socket, never
    the site.

## Limits

| Limit | Value |
|---|---|
| Players per PIN room | 8 |
| Players per public shard | 16 (fill the lowest shard with room first) |
| Inbound frame | 1024 bytes |
| Messages per socket | 25/s, burst 50; 100 drops in 10 s closes it |
| Pose updates accepted | 15/s per socket |
| Broadcast | 10 Hz per room, only when changed |
| Chat (typed or quick) | 1 per 1.5 s, 120 chars |
| Emote / horn / bump | 1 per 1 s / 0.8 s / 0.4 s |
| Bump range (relayed positions) | 14 m |
| Sockets | 24 per IP (an IPv6 /64 counts as one IP), 1500 in total |
| Rooms | 1000 in total; 6 new PIN rooms per IP per 10 min |
| Wrong PINs | 5 per socket (then closed), 8 per IP per 10 min; past 400 server-wide per 10 min, only addresses that already missed are slowed |
| Empty PIN room | kept 2 min (a dropped phone can come back), then the PIN expires |
| PIN lifetime | 6 h after the room was made (no new joins after that) |
| Heartbeat | ping every 15 s, a missed pong drops the socket |

PIN brute force: with 1,000,000 PINs and, say, 100 live rooms, one guess finds
some room with probability 1/10,000. One IP gets 8 wrong guesses per 10 min
(about 1,150 a day: an 11% chance a day of landing in *some* stranger's room,
where it would see nicknames and chat, never identity). The server-wide cap of
400 wrong guesses per 10 min bounds a botnet to about 58,000 guesses a day.

## Open decision (Jack)

A typed nickname can still be a real first and last name ("Sam Smith"); the
filter cannot tell. The warning says not to, birth years and "my name is" are
blocked. If that is not enough for "Play with everybody", the simple fix is:
public rooms only accept the suggested names (or one word plus a number).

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
