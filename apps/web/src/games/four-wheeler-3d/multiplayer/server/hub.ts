/**
 * The multiplayer room server, without any sockets: rooms, PINs, shards,
 * validation, rate limits and the 10 Hz broadcast. scripts/live/play.ts
 * wires it to WebSockets; tests drive it directly.
 *
 * Everything lives in memory in ONE process (a single Railway instance).
 * Nothing is written to a database or a log: not names, not chat, not
 * positions. A restart simply empties every room.
 *
 * Privacy: a member is known only by a random id made here, per connection.
 * The hub never sees an account id, an email or a name from the account, and
 * it never sends anyone's IP (it keeps the IP only to count limits).
 */
import { randomBytes, randomInt } from "node:crypto";
import {
  clampBump,
  clampState,
  LIMITS,
  parseClientMessage,
  type Anim,
  type PlayerState,
  type PublicPlayer,
  type RefusalCode,
  type RideType,
  type RoomKind,
  type ServerMessage,
} from "../protocol";
import { checkChat, checkName, numberDigits } from "../textFilter";

/**
 * The key an address is counted under. An IPv6 user usually controls a whole
 * /64, so the limits count the /64, not each address in it.
 */
export function ipKey(ip: string): string {
  const raw = ip.trim().toLowerCase().replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/, "");
  if (!raw.includes(":")) return raw;
  const [head, tail = ""] = raw.split("::");
  const left = head ? head.split(":") : [];
  const right = raw.includes("::") && tail ? tail.split(":") : [];
  const groups = raw.includes("::") ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

export type Conn = {
  /** Send one already-serialized frame. */
  send(data: string): void;
  close(code: number, reason: string): void;
  /** Bytes waiting to go out; a slow phone skips a snapshot instead of piling up. */
  buffered(): number;
};

type Member = {
  id: string;
  conn: Conn;
  ip: string;
  room: Room | null;
  name: string;
  r: RideType;
  p: string;
  state: PlayerState | null;
  tokens: number;
  tokensAt: number;
  strikes: number[];
  lastState: number;
  lastChat: number;
  lastEmote: number;
  lastHorn: number;
  lastBump: number;
  pinFailures: number;
  /** Digits sent in number-only chat lines lately (a phone number split up). */
  digits: { at: number; n: number }[];
};

type Room = {
  id: string;
  kind: RoomKind;
  pin: string | null;
  shard: number;
  members: Map<string, Member>;
  createdAt: number;
  emptySince: number | null;
  dirty: boolean;
};

export type HubOptions = {
  /** Typed chat in "Play with everybody" (MULTIPLAYER_PUBLIC_FREE_CHAT). */
  publicFreeChat: boolean;
  now?: () => number;
  /** A PIN number, 0..999999. Injectable so tests can force collisions. */
  pinNumber?: () => number;
  /** A fresh random player id. */
  playerId?: () => string;
  limits?: Partial<Record<keyof typeof LIMITS, number>>;
};

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export function randomPlayerId(): string {
  const bytes = randomBytes(10);
  let id = "";
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
  return id;
}

export class PlayHub {
  private readonly members = new Map<string, Member>();
  private readonly rooms = new Map<string, Room>();
  private readonly pins = new Map<string, Room>();
  private readonly ipSockets = new Map<string, number>();
  private readonly ipCreates = new Map<string, number[]>();
  private readonly ipPinFailures = new Map<string, number[]>();
  private globalPinFailures: number[] = [];
  private roomCounter = 0;
  private readonly now: () => number;
  private readonly pinNumber: () => number;
  private readonly playerId: () => string;
  readonly limits: Record<keyof typeof LIMITS, number>;
  publicFreeChat: boolean;

  constructor(options: HubOptions) {
    this.publicFreeChat = options.publicFreeChat;
    this.now = options.now ?? Date.now;
    this.pinNumber = options.pinNumber ?? (() => randomInt(0, 1_000_000));
    this.playerId = options.playerId ?? randomPlayerId;
    this.limits = { ...LIMITS, ...options.limits };
  }

  /** May one more socket from this IP connect? */
  admit(address: string): boolean {
    const ip = ipKey(address);
    return this.members.size < this.limits.socketsTotal && (this.ipSockets.get(ip) ?? 0) < this.limits.socketsPerIp;
  }

  connect(conn: Conn, address: string): string {
    const ip = ipKey(address);
    let id = this.playerId();
    while (this.members.has(id)) id = this.playerId();
    const now = this.now();
    this.members.set(id, {
      id, conn, ip, room: null, name: "", r: "foot", p: "#e0241f", state: null,
      tokens: this.limits.messageBurst, tokensAt: now, strikes: [],
      lastState: -Infinity, lastChat: -Infinity, lastEmote: -Infinity, lastHorn: -Infinity,
      lastBump: -Infinity, pinFailures: 0, digits: [],
    });
    this.ipSockets.set(ip, (this.ipSockets.get(ip) ?? 0) + 1);
    return id;
  }

  disconnect(id: string): void {
    const m = this.members.get(id);
    if (!m) return;
    this.leave(m);
    this.members.delete(id);
    const left = (this.ipSockets.get(m.ip) ?? 1) - 1;
    if (left > 0) this.ipSockets.set(m.ip, left);
    else this.ipSockets.delete(m.ip);
  }

  /** One inbound frame. Bad or too-fast frames are dropped; a flood is closed. */
  message(id: string, raw: string): void {
    const m = this.members.get(id);
    if (!m) return;
    const now = this.now();
    m.tokens = Math.min(this.limits.messageBurst, m.tokens + ((now - m.tokensAt) / 1000) * this.limits.messagesPerSecond);
    m.tokensAt = now;
    if (m.tokens < 1) return this.strike(m, now);
    m.tokens -= 1;
    const msg = parseClientMessage(raw);
    if (!msg) return this.strike(m, now);
    if (msg.t === "join") {
      if (m.room) return;
      const name = checkName(msg.name);
      if (!name.ok) return this.refuse(m, "name");
      m.name = name.name;
      m.r = msg.ride as RideType;
      m.p = msg.paint.toLowerCase();
      if (msg.how === "new") return this.createRoom(m, now);
      if (msg.how === "pin") return this.joinPin(m, msg.pin ?? "", now);
      return this.joinEverybody(m, now);
    }
    const room = m.room;
    if (!room) return;
    switch (msg.t) {
      case "s": {
        if (now - m.lastState < 1000 / this.limits.stateHz) return;
        m.lastState = now;
        m.r = msg.r as RideType;
        m.p = msg.p.toLowerCase();
        m.state = { id: m.id, ...clampState(msg), a: msg.a as Anim, r: m.r, p: m.p };
        room.dirty = true;
        return;
      }
      case "e":
        if (now - m.lastEmote < this.limits.emoteMs) return;
        m.lastEmote = now;
        return this.broadcast(room, { t: "e", id: m.id, e: msg.e });
      case "h":
        if (now - m.lastHorn < this.limits.hornMs) return;
        m.lastHorn = now;
        return this.broadcast(room, { t: "h", id: m.id }, m.id);
      case "q":
        if (now - m.lastChat < this.limits.chatMs) return;
        m.lastChat = now;
        return this.broadcast(room, { t: "q", id: m.id, q: msg.q });
      case "c": {
        if (now - m.lastChat < this.limits.chatMs) return;
        m.lastChat = now;
        if (!this.freeChat(room)) return this.refuse(m, "chat_off");
        const checked = checkChat(msg.text);
        // Only the sender hears about a blocked line. Its words go nowhere.
        if (!checked.ok) return this.refuse(m, "chat_blocked");
        // A phone number sent a few digits at a time ("555", "123", "4567").
        const digits = numberDigits(msg.text);
        if (digits) {
          m.digits = m.digits.filter((d) => now - d.at < 60_000);
          m.digits.push({ at: now, n: digits });
          if (m.digits.reduce((sum, d) => sum + d.n, 0) >= 5) return this.refuse(m, "chat_blocked");
        }
        return this.broadcast(room, { t: "c", id: m.id, text: checked.text });
      }
      case "b": {
        if (now - m.lastBump < this.limits.bumpMs) return;
        const target = room.members.get(msg.to);
        if (!target || target === m || !m.state || !target.state) return;
        // Anti-cheat: only players actually next to each other can bump.
        const gap = Math.hypot(m.state.x - target.state.x, m.state.y - target.state.y, m.state.z - target.state.z);
        if (gap > this.limits.bumpRange) return;
        const push = clampBump(msg);
        if (!push) return;
        m.lastBump = now;
        return this.sendTo(target, { t: "b", from: m.id, ...push });
      }
    }
  }

  /** The 10 Hz beat: send changed rooms their snapshot, expire empty PINs. */
  tick(): void {
    const now = this.now();
    for (const room of this.rooms.values()) {
      if (room.members.size === 0) {
        const expired = room.kind === "everybody" || now - (room.emptySince ?? now) >= this.limits.emptyRoomGraceMs;
        if (expired) this.deleteRoom(room);
        continue;
      }
      if (!room.dirty) continue;
      room.dirty = false;
      const states: PlayerState[] = [];
      for (const member of room.members.values()) if (member.state) states.push(member.state);
      const frame = JSON.stringify({ t: "w", s: states } satisfies ServerMessage);
      for (const member of room.members.values())
        if (member.conn.buffered() < 64 * 1024) member.conn.send(frame);
    }
  }

  /** Forget old limit counters so the maps cannot grow forever. */
  sweep(): void {
    const cutoff = this.now() - this.limits.windowMs;
    for (const map of [this.ipCreates, this.ipPinFailures])
      for (const [ip, times] of map) {
        const kept = times.filter((t) => t > cutoff);
        if (kept.length) map.set(ip, kept);
        else map.delete(ip);
      }
    this.globalPinFailures = this.globalPinFailures.filter((t) => t > cutoff);
  }

  stats() {
    return { sockets: this.members.size, rooms: this.rooms.size, pins: this.pins.size };
  }

  /** Test and operator view of one room, by PIN. */
  roomByPin(pin: string) {
    const room = this.pins.get(pin);
    return room ? { kind: room.kind, size: room.members.size, emptySince: room.emptySince } : null;
  }

  shardSizes(): number[] {
    return [...this.rooms.values()].filter((r) => r.kind === "everybody").sort((a, b) => a.shard - b.shard).map((r) => r.members.size);
  }

  close(): void {
    for (const m of this.members.values()) m.conn.close(1001, "Server restarting");
    this.members.clear();
    this.rooms.clear();
    this.pins.clear();
  }

  // -------------------------------------------------------------------------

  private freeChat(room: Room) {
    return room.kind === "friends" || this.publicFreeChat;
  }

  private strike(m: Member, now: number) {
    m.strikes = m.strikes.filter((t) => now - t < 10_000);
    m.strikes.push(now);
    if (m.strikes.length > this.limits.floodStrikes) m.conn.close(1008, "Too many messages");
  }

  private recent(map: Map<string, number[]>, ip: string, now: number) {
    const kept = (map.get(ip) ?? []).filter((t) => now - t < this.limits.windowMs);
    map.set(ip, kept);
    return kept;
  }

  private createRoom(m: Member, now: number) {
    const creates = this.recent(this.ipCreates, m.ip, now);
    if (creates.length >= this.limits.roomsPerIpPerWindow) return this.refuse(m, "slow");
    if (this.rooms.size >= this.limits.roomsTotal) return this.refuse(m, "busy");
    let pin = "";
    for (let tries = 0; tries < 64 && (!pin || this.pins.has(pin)); tries++)
      pin = String(this.pinNumber() % 1_000_000).padStart(6, "0");
    if (this.pins.has(pin)) return this.refuse(m, "busy");
    creates.push(now);
    const room = this.newRoom("friends", pin, 0, now);
    this.pins.set(pin, room);
    this.enter(m, room);
  }

  private joinPin(m: Member, pin: string, now: number) {
    const fails = this.recent(this.ipPinFailures, m.ip, now);
    this.globalPinFailures = this.globalPinFailures.filter((t) => now - t < this.limits.windowMs);
    // The server-wide cap slows guessers only: an address with no wrong PIN
    // lately still gets in, so nobody can lock every kid out of PIN games.
    const guessing = fails.length > 0 || m.pinFailures > 0;
    if (fails.length >= this.limits.pinFailuresPerIpPerWindow || (guessing && this.globalPinFailures.length >= this.limits.pinFailuresGlobalPerWindow))
      return this.refuse(m, "slow");
    const room = this.pins.get(pin);
    if (!room || now - room.createdAt > this.limits.pinTtlMs) {
      fails.push(now);
      this.globalPinFailures.push(now);
      m.pinFailures += 1;
      this.refuse(m, "bad_pin");
      if (m.pinFailures >= this.limits.pinFailuresPerSocket) m.conn.close(1008, "Too many tries");
      return;
    }
    if (room.members.size >= this.limits.friendsRoomSize) return this.refuse(m, "full");
    this.enter(m, room);
  }

  private joinEverybody(m: Member, now: number) {
    // Fill the lowest-numbered shard with room, so players meet each other.
    const shards = [...this.rooms.values()].filter((r) => r.kind === "everybody").sort((a, b) => a.shard - b.shard);
    let room = shards.find((r) => r.members.size < this.limits.publicRoomSize);
    if (!room) {
      if (this.rooms.size >= this.limits.roomsTotal) return this.refuse(m, "busy");
      let shard = 1;
      for (const r of shards) if (r.shard === shard) shard++;
      room = this.newRoom("everybody", null, shard, now);
    }
    this.enter(m, room);
  }

  private newRoom(kind: RoomKind, pin: string | null, shard: number, now: number): Room {
    const room: Room = { id: `r${++this.roomCounter}`, kind, pin, shard, members: new Map(), createdAt: now, emptySince: null, dirty: false };
    this.rooms.set(room.id, room);
    return room;
  }

  private enter(m: Member, room: Room) {
    const others: PublicPlayer[] = [...room.members.values()].map((o) => this.publicPlayer(o));
    room.members.set(m.id, m);
    room.emptySince = null;
    m.room = room;
    this.sendTo(m, { t: "hi", id: m.id, room: room.kind, pin: room.pin, freeChat: this.freeChat(room), name: m.name, players: others });
    this.broadcast(room, { t: "add", p: this.publicPlayer(m) }, m.id);
    room.dirty = true;
  }

  private leave(m: Member) {
    const room = m.room;
    if (!room) return;
    room.members.delete(m.id);
    m.room = null;
    m.state = null;
    this.broadcast(room, { t: "rm", id: m.id });
    if (room.members.size === 0) {
      if (room.kind === "everybody") this.deleteRoom(room);
      else room.emptySince = this.now();
    }
  }

  private deleteRoom(room: Room) {
    this.rooms.delete(room.id);
    if (room.pin && this.pins.get(room.pin) === room) this.pins.delete(room.pin);
  }

  /** The only shape a player has on the wire. */
  private publicPlayer(m: Member): PublicPlayer {
    return { id: m.id, name: m.name, r: m.r, p: m.p };
  }

  private refuse(m: Member, code: RefusalCode) {
    this.sendTo(m, { t: "no", code });
  }

  private sendTo(m: Member, msg: ServerMessage) {
    m.conn.send(JSON.stringify(msg));
  }

  private broadcast(room: Room, msg: ServerMessage, except?: string) {
    const frame = JSON.stringify(msg);
    for (const member of room.members.values()) if (member.id !== except) member.conn.send(frame);
  }
}
