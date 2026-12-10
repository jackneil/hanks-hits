/**
 * Four-Wheeler Adventure 3D multiplayer: the wire protocol.
 *
 * Shared by the browser and the live gateway (scripts/live/play.ts), so it is
 * pure TypeScript plus zod: no React, no three, no game state. Everything a
 * client sends is parsed with these strict schemas and then clamped. Nothing
 * here can carry an account id, an email, an IP or a location: the only
 * identity is a random per-connection id the server makes up.
 *
 * Design: design/games/four-wheeler-3d-multiplayer.md
 */
import { z } from "zod";

/** The WebSocket path and subprotocol, separate from the notifications socket. */
export const PLAY_PATH = "/api/play";
export const PLAY_PROTOCOL = "hh-play";

/** Hard limits. The design doc explains each number. */
export const LIMITS = {
  /** Largest inbound frame, bytes. A 120 character emoji chat fits easily. */
  maxPayload: 1536,
  /** Players in one PIN room. */
  friendsRoomSize: 8,
  /** Players in one "Play with everybody" shard. */
  publicRoomSize: 16,
  /** Server broadcast rate, per second. */
  tickHz: 10,
  /** Client state messages the server accepts per second (extra are dropped). */
  stateHz: 15,
  /** Every inbound message, any kind: a token bucket of this rate and burst. */
  messagesPerSecond: 25,
  messageBurst: 50,
  /** Dropped messages in a 10 s window before the socket is closed. */
  floodStrikes: 100,
  /** One chat (typed or quick) per this many ms. */
  chatMs: 1500,
  emoteMs: 1000,
  hornMs: 800,
  /** At most this many bumps a second from one player. */
  bumpMs: 400,
  /** Bumps only count between players this close (relayed positions), meters. */
  bumpRange: 14,
  /** Free-text chat, characters. */
  chatChars: 120,
  /** Nickname, characters (emoji count as one). */
  nameChars: 16,
  /** Sockets per IP, and in total. */
  socketsPerIp: 24,
  socketsTotal: 1500,
  /** Rooms in total. */
  roomsTotal: 1000,
  /** New PIN rooms one IP may start per window. */
  roomsPerIpPerWindow: 6,
  /** Wrong PINs one IP may try per window, then it must wait. */
  pinFailuresPerIpPerWindow: 8,
  /** Wrong PINs one socket may try before it is closed. */
  pinFailuresPerSocket: 5,
  /** Wrong PINs across the whole server per window (slows a botnet down). */
  pinFailuresGlobalPerWindow: 400,
  /** The window for the three limits above, ms. */
  windowMs: 10 * 60_000,
  /** An empty PIN room lives this long so a dropped phone can come back, ms. */
  emptyRoomGraceMs: 2 * 60_000,
  /** A PIN stops working this long after the room was made, ms. */
  pinTtlMs: 6 * 60 * 60_000,
  /** Server ping interval, ms; a socket that misses one pong is dropped. */
  heartbeatMs: 15_000,
  /** When wrong PINs pass the server-wide limit, every PIN join waits this long, ms... */
  pinSlowMs: 4000,
  /** ...and PINs are checked at most this many a second, server-wide, in order. */
  pinChecksPerSecondBusy: 1,
  /** PIN joins waiting in that line at most (then "busy"); one per IP. */
  pinQueueMax: 128,
  /**
   * A second, faster line for addresses with no wrong PIN lately (a friend
   * typing the right PIN): checked this many a second, this many waiting.
   */
  pinFastPerSecond: 2,
  pinFastQueueMax: 32,
  /** The game's maker dropped: for this long a stand-in host may lock but not remove, ms. */
  makerGraceMs: 5 * 60_000,
  /** PIN rooms one IP may have open at once (empty ones waiting for a friend count). */
  roomsPerIpLive: 8,
  /** A socket must join a room this soon after connecting, ms. */
  joinTimeoutMs: 10_000,
  /** A joined socket that sends no position this long is closed, ms (the game sends one a second). */
  idleMs: 20_000,
  /** Every socket is closed after this long; the game reconnects on its own, ms. */
  socketLifeMs: 60 * 60_000,
  /** Sockets one live ticket may open (a reconnect fetches a new ticket). */
  socketsPerTicket: 2,
  /** One player can be bumped at most this often, by anyone, ms. */
  bumpTargetMs: 1500,
  /** Parked and towed rides a player shares with the room (nearest first). */
  fleetShared: 8,
  /** One fleet update per this many ms (they change slowly; a towed trailer moves). */
  fleetMs: 400,
  /** Shared cars: one door, seat or setting change per this many ms per player. */
  carMs: 150,
  /** Sit in a car from this close to its middle, meters (about 4 m from its side). */
  seatReach: 6,
  /** Open a door or trunk from this close to the car's middle. */
  doorReach: 8,
  /** The owner can ask riders to leave from this close (taking the wheel back works from anywhere). */
  takeBackReach: 10,
  /** Shared rides a player keeps in a room (8 parked, the one they ride, one lent out). */
  carsPerOwner: 10,
  /** A shared parked ride is this close to its owner, meters (a towed one much closer). */
  fleetReach: 250,
  towReach: 25,
  /** Driving someone else's ride, a pose may move this fast at most, m/s (faster is cut back). */
  borrowSpeed: 100,
  /** Blocked chat lines in this window... */
  chatStrikeWindowMs: 5 * 60_000,
  /** ...this many of them pause that player's typed chat... */
  chatStrikes: 3,
  /** ...for this long, ms. */
  chatPauseMs: 10 * 60_000,
  /** Chat pauses before a player is taken out of "Play with everybody". */
  pausesBeforeRemoval: 2,
  /** How long that removal lasts for the address, ms. */
  publicBanMs: 30 * 60_000,
} as const;

/** The world is 4000 m square around the origin (lib/constants.ts WORLD). */
export const BOUNDS = { half: 2100, minY: -80, maxY: 1500, maxSpeed: 400 } as const;

/** What a player is doing, for the remote avatar's animation. */
export const ANIMS = ["idle", "walk", "run", "ride", "fly", "swim", "bonk", "hidden"] as const;
export type Anim = (typeof ANIMS)[number];

/** Fixed emotes: shown as bubbles over the head. */
export const EMOTES = { wave: "👋", thumbs: "👍", party: "🎉", laugh: "😂" } as const;
export type EmoteId = keyof typeof EMOTES;
export const EMOTE_IDS = Object.keys(EMOTES) as [EmoteId, ...EmoteId[]];

/** Quick chat: friendly preset phrases, in every room. Ids are stable. */
export const QUICK_CHAT = {
  hi: "Hi! 👋",
  race: "Race me! 🏁",
  nicejump: "Nice jump! 🤩",
  follow: "Follow me!",
  farm: "Let's go to the farm! 🚜",
  lake: "Let's go to the lake! 🎣",
  town: "Meet at town! 🏪",
  stunt: "Stunt park! 🛹",
  mud: "Let's get muddy! 🟤",
  fly: "Let's fly! ✈️",
  boat: "Boat ride! 🚤",
  hunt: "Want to hunt? 🦌",
  wait: "Wait for me!",
  hurry: "Hurry up! ⏩",
  cool: "So cool! 😎",
  wow: "Wow! 😮",
  lol: "LOL 😂",
  gg: "GG! 🤝",
  good: "Good game!",
  yes: "Yes! 👍",
  no: "No thanks 🙅",
  ok: "OK!",
  thanks: "Thanks! 🙏",
  sorry: "Oops, sorry! 😅",
  help: "Help! 🆘",
  stuck: "I'm stuck! 😵",
  lost: "I'm lost! 🗺️",
  here: "Over here! 📍",
  bye: "Bye! 👋",
  brb: "Be right back!",
  fun: "This is fun! 🎉",
  truck: "Cool truck! 🛻",
} as const;
export type QuickChatId = keyof typeof QUICK_CHAT;
export const QUICK_CHAT_IDS = Object.keys(QUICK_CHAT) as [QuickChatId, ...QuickChatId[]];

/**
 * Every ride the game can put you on (not trailers). A unit test keeps this
 * in step with lib/vehicles.ts, lib/catalog.ts and lib/armyCatalog.ts; the
 * gateway does not import the game's catalog, so it stays small.
 */
export const RIDE_TYPES = [
  "foot",
  // Land (lib/vehicles.ts VEHICLE_IDS).
  "atv", "utv", "truck", "moto", "lambo", "semi", "firetruck", "monster", "racecar", "muscle",
  "tractor", "rv", "classa", "classb", "bike", "kids", "bmx", "cruiser", "mtb", "road", "ebike",
  "emtb", "supere", "midtractor", "bigtractor", "combine", "bigcombine", "tesla", "teslas",
  "teslax", "teslay", "cybertruck", "kingofsea",
  // Water and air (lib/catalog.ts).
  "boat", "pontoon", "jetski", "canoe", "sailboat", "tugboat", "minifishingboat", "fishingboat",
  "yacht", "plane", "heli", "biplane", "chopper", "jet", "airliner",
  // Army (lib/armyCatalog.ts MILITARY).
  "army-tank", "army-lighttank", "army-ifv", "army-apc", "army-humvee", "army-truck", "army-mrap",
  "army-artillery", "army-missiletruck", "army-aaturret", "army-mortar", "army-attackheli",
  "army-transportheli", "army-fighterjet", "army-attackjet", "army-drone", "army-patrolboat",
] as const;
export type RideType = (typeof RIDE_TYPES)[number];
const RIDE_SET: ReadonlySet<string> = new Set(RIDE_TYPES);
export const isRideType = (value: string): value is RideType => RIDE_SET.has(value);

const finite = z.number().finite();

const paint = z.string().regex(/^#[0-9a-f]{6}$/i);
const ride = z.string().max(24).refine(isRideType);
const pin = z.string().regex(/^\d{6}$/);
const name = z.string().min(1).max(64); // the text filter enforces the real limit
const playerId = z.string().regex(/^[a-z0-9]{10}$/);
/** A store model id (lib/farmModels.ts) or a parked ride's type: plain ids only. */
const MODEL_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** A parked ride's short key, per player (the game maps it to its fleet id; nothing else leaves). */
const FLEET_KEY_RE = /^[a-z0-9]{1,6}$/;
const fleetEntry = z.object({
  k: z.string().regex(FLEET_KEY_RE),
  // Any ride, trailer, implement or camper type. The browser draws types it
  // knows; anything else shows as a plain box (never invisible).
  r: z.string().regex(MODEL_RE),
  p: paint,
  m: z.string().regex(MODEL_RE).optional(),
  x: finite, y: finite, z: finite, h: finite,
  // 1 while it is hitched and moving behind the player's ride.
  t: z.literal(1).optional(),
}).strict();
export type FleetEntry = z.infer<typeof fleetEntry>;

// ---------------------------------------------------------------------------
// Shared cars: doors, seats, who drives (components/multiplayer/SharedCars.tsx).
// ---------------------------------------------------------------------------

/** The driver's seat of every ride. */
export const DRIVER_SEAT = "fl";
const TWO = ["fl", "fr"] as const;
const FIVE = ["fl", "fr", "rl", "rm", "rr"] as const;
/** The seats of every car with doors (a test keeps it in step with lib/carDoors.ts). */
export const CAR_SEATS: Readonly<Record<string, readonly string[]>> = {
  tesla: TWO, teslas: TWO, teslax: TWO, teslay: TWO, kingofsea: TWO, lambo: TWO, semi: TWO,
  truck: FIVE, cybertruck: FIVE, muscle: FIVE, firetruck: FIVE,
};
/** The seats of a ride: a car's seats, the one driver's seat of any other land ride, or none. */
export function seatsFor(type: string): readonly string[] {
  if (Object.hasOwn(CAR_SEATS, type)) return CAR_SEATS[type];
  const i = (RIDE_TYPES as readonly string[]).indexOf(type);
  return i > 0 && i < RIDE_TYPES.indexOf("boat") ? [DRIVER_SEAT] : [];
}
/** A door, the hood, the trunk or frunk, or the back (tailgate, ramp...). */
const CAR_PART_RE = /^(fl|fr|rl|rr|hood|trunk|back)$/;
const SEAT_RE = /^(fl|fr|rl|rm|rr)$/;
const pose = z.object({ x: finite, y: finite, z: finite, h: finite }).strict();
export type CarPose = z.infer<typeof pose>;
/** One shared car in a catch-up: who sits where, and which doors are open. */
export type CarSync = { o: string; k: string; s: Record<string, string>; d?: string[] };

/** Everything a browser may send. `.strict()` drops unknown fields. */
export const clientMessage = z.discriminatedUnion("t", [
  // A PIN only (and always) with "pin".
  // `back`: the rejoin key from "hi", so a dropped player gets back into a locked game.
  z.object({ t: z.literal("join"), how: z.enum(["new", "pin", "everybody"]), pin: pin.optional(), back: z.string().regex(/^[A-Za-z0-9_-]{16}$/).optional(), name, ride, paint })
    .strict()
    .refine((m) => (m.how === "pin") === (m.pin !== undefined)),
  z.object({
    t: z.literal("s"),
    x: finite, y: finite, z: finite, h: finite, v: finite,
    a: z.enum(ANIMS), r: ride, p: paint,
    // A Farm Equipment store model on the ride (lib/farmModels.ts), so it looks right.
    m: z.string().regex(MODEL_RE).optional(),
    // The key of your own ride you are on (so friends can sit in it while you drive).
    k: z.string().regex(FLEET_KEY_RE).optional(),
  }).strict(),
  z.object({ t: z.literal("e"), e: z.enum(EMOTE_IDS) }).strict(),
  // Shared cars. `o` owns the ride, `k` is its key. A door or lid open (1) or shut (0).
  z.object({ t: z.literal("d"), o: playerId, k: z.string().regex(FLEET_KEY_RE), p: z.string().regex(CAR_PART_RE), v: z.union([z.literal(0), z.literal(1)]) }).strict(),
  // Sit in a seat (null: get up). `at`: where the ride stopped, when its driver gets out.
  // `take`: the owner takes the driver's seat back.
  z.object({ t: z.literal("j"), o: playerId, k: z.string().regex(FLEET_KEY_RE), s: z.string().regex(SEAT_RE).nullable(), at: pose.optional(), take: z.literal(1).optional() }).strict(),
  // Owner: let others drive (or, `w: "ride"`, ride in) this ride (everybody games), or ask its riders to leave.
  z.object({ t: z.literal("g"), k: z.string().regex(FLEET_KEY_RE), on: z.boolean(), w: z.enum(["drive", "ride"]).optional() }).strict(),
  z.object({ t: z.literal("x"), k: z.string().regex(FLEET_KEY_RE) }).strict(),
  // Your parked rides nearby and a towed trailer, so others see them, bump into them and never get a new ride parked on them.
  z.object({ t: z.literal("f"), f: z.array(fleetEntry).max(LIMITS.fleetShared) }).strict(),
  z.object({ t: z.literal("h") }).strict(),
  z.object({ t: z.literal("c"), text: z.string().min(1).max(LIMITS.chatChars * 2) }).strict(),
  z.object({ t: z.literal("q"), q: z.enum(QUICK_CHAT_IDS) }).strict(),
  z.object({ t: z.literal("b"), to: playerId, dx: finite, dz: finite, s: finite }).strict(),
  // Host only, PIN games: remove a player, lock the game.
  z.object({ t: z.literal("k"), to: playerId }).strict(),
  z.object({ t: z.literal("l"), on: z.boolean() }).strict(),
]);
export type ClientMessage = z.infer<typeof clientMessage>;

/** A player as everyone else sees them. Nothing else about them exists here. */
export type PublicPlayer = { id: string; name: string; r: RideType; p: string };
export type PlayerState = { id: string; x: number; y: number; z: number; h: number; v: number; a: Anim; r: RideType; p: string; m?: string; k?: string };

export type RoomKind = "friends" | "everybody";
export type RefusalCode =
  | "bad_pin" // no game with that PIN
  | "full" // the room is full
  | "slow" // too many tries, wait a bit
  | "busy" // the server is full
  | "name" // the nickname is not allowed
  | "chat_blocked" // that chat message is not allowed (only the sender sees this)
  | "chat_off" // typed chat is switched off in this room
  | "chat_paused" // too many blocked lines: typed chat is paused for a while
  | "removed" // the host took you out of their game, or you were taken out of everybody
  | "locked"; // the host locked this game

/** Everything the server sends. */
export type ServerMessage =
  | { t: "hi"; id: string; room: RoomKind; pin: string | null; freeChat: boolean; name: string; players: PublicPlayer[]; host: string | null; locked: boolean; back: string | null; remove: boolean }
  // `remove`: the host may remove players right now (not a stand-in while the maker may come back).
  | { t: "room"; host: string | null; locked: boolean; remove: boolean }
  | { t: "add"; p: PublicPlayer }
  | { t: "rm"; id: string }
  | { t: "w"; s: PlayerState[] }
  | { t: "F"; id: string; f: FleetEntry[] }
  // Who sits where in one ride (seat -> player). `at`: the driver got out, and the ride stopped there.
  | { t: "C"; o: string; k: string; s: Record<string, string>; at?: CarPose }
  | { t: "D"; o: string; k: string; p: string; v: 0 | 1 }
  // The rides a player lets others drive (`k`) and ride in (`r`) (everybody games).
  | { t: "G"; id: string; k: string[]; r: string[] }
  // Catching up in one frame (joining, back from hiding): every shared ride,
  // every car (seats, and `d` its open doors) and every "let others" list.
  | { t: "Y"; f: { id: string; f: FleetEntry[] }[]; c: CarSync[]; g: { id: string; k: string[]; r: string[] }[] }
  | { t: "e"; id: string; e: EmoteId }
  | { t: "h"; id: string }
  | { t: "c"; id: string; text: string }
  | { t: "q"; id: string; q: QuickChatId }
  | { t: "b"; from: string; dx: number; dz: number; s: number }
  | { t: "no"; code: RefusalCode };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round = (v: number, places = 2) => Math.round(v * 10 ** places) / 10 ** places;

/** Wrap an angle into -PI..PI. */
export function wrapAngle(a: number): number {
  const t = Math.PI * 2;
  return ((((a + Math.PI) % t) + t) % t) - Math.PI;
}

/** Snap to a step (5 cm for positions): fewer digits on the wire, and tiny jitter is no change. */
const step = (v: number, size: number) => round(Math.round(v / size) * size, 2);

/** Keep a reported pose inside the world, snapped to 5 cm and 0.01 rad. */
export function clampState(m: { x: number; y: number; z: number; h: number; v: number }) {
  return {
    x: step(clamp(m.x, -BOUNDS.half, BOUNDS.half), 0.05),
    y: step(clamp(m.y, BOUNDS.minY, BOUNDS.maxY), 0.05),
    z: step(clamp(m.z, -BOUNDS.half, BOUNDS.half), 0.05),
    h: round(wrapAngle(m.h), 2),
    v: step(clamp(m.v, -BOUNDS.maxSpeed, BOUNDS.maxSpeed), 0.5),
  };
}

/** Keep a shared parked ride inside the world, like a pose. */
export function clampFleetEntry(e: FleetEntry): FleetEntry {
  const at = clampState({ ...e, v: 0 });
  return { k: e.k, r: e.r, p: e.p.toLowerCase(), ...(e.m ? { m: e.m } : {}), x: at.x, y: at.y, z: at.z, h: at.h, ...(e.t ? { t: 1 as const } : {}) };
}

/** Did a pose change enough to be worth sending again? */
export function stateChanged(a: Omit<PlayerState, "id">, b: Omit<PlayerState, "id"> | undefined): boolean {
  if (!b) return true;
  return a.a !== b.a || a.r !== b.r || a.p !== b.p || a.m !== b.m || a.k !== b.k || Math.abs(a.x - b.x) >= 0.05 || Math.abs(a.y - b.y) >= 0.05 ||
    Math.abs(a.z - b.z) >= 0.05 || Math.abs(wrapAngle(a.h - b.h)) >= 0.01 || Math.abs(a.v - b.v) >= 0.5;
}

/** A bump's push: a unit direction on the ground and a strength 0..1. */
export function clampBump(m: { dx: number; dz: number; s: number }) {
  const len = Math.hypot(m.dx, m.dz);
  if (!(len > 1e-6)) return null;
  return { dx: round(m.dx / len, 3), dz: round(m.dz / len, 3), s: round(clamp(m.s, 0, 1), 2) };
}

/** Parse one raw frame. Anything malformed, oversized or unknown is null. */
export function parseClientMessage(raw: unknown): ClientMessage | null {
  if (typeof raw !== "string" || raw.length > LIMITS.maxPayload) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  try {
    const parsed = clientMessage.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** "482913" -> "482 913", the way the badge shows it. */
export const formatPin = (value: string) => `${value.slice(0, 3)} ${value.slice(3)}`;
