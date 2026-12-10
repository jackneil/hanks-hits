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
 *
 * Safety, besides the text filter: blocked chat lines count as strikes (3 in
 * 5 minutes pause typed chat for 10; two pauses take a player out of "Play
 * with everybody"), PIN guessing is limited per socket, per IP and
 * server-wide (past the server-wide limit every PIN join waits in one slow
 * line), the host of a PIN game can remove players and lock the game, idle
 * and old sockets are closed, a hidden player sees no one and cannot chat,
 * and bumps need two players who really were next to each other.
 */
import { randomBytes, randomInt } from "node:crypto";
import {
  clampBump,
  clampFleetEntry,
  clampState,
  type FleetEntry,
  LIMITS,
  stateChanged,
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
  /** Parked rides this player shares with the room (and when they last sent them). */
  fleet: FleetEntry[];
  lastFleet: number;
  /** The pose before `state`, for the bump check. */
  prevState: PlayerState | null;
  /** The pose each other member last got from us (delta snapshots). */
  needsFull: boolean;
  connectedAt: number;
  /** This socket is closed (and the game reconnects) after this long: an hour, give or take. */
  lifeMs: number;
  joinedAt: number;
  /** The rejoin key sent in "hi", and the one this socket came back with. */
  back: string | null;
  backWith: string | null;
  tokens: number;
  tokensAt: number;
  strikes: number[];
  lastState: number;
  lastChat: number;
  lastEmote: number;
  lastHorn: number;
  lastBump: number;
  /** When anyone last bumped this player. */
  lastBumped: number;
  pinFailures: number;
  /** Waiting in the slow PIN line. */
  pinWaiting: boolean;
  /** Digits sent in chat lately (a phone number split up over several lines). */
  digits: { at: number; n: number }[];
  /** Blocked chat lines lately, and the chat pause they caused. */
  chatBlocks: number[];
  chatPausedUntil: number;
  chatPauses: number;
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
  /** PIN games: who may remove players and lock it; the address that made it. */
  host: string | null;
  creatorIp: string | null;
  locked: boolean;
  /** Rejoin keys the host removed: those players cannot come back with them. */
  bannedKeys: Set<string>;
  /** Rejoin keys of everyone who was in this game (a dropped phone comes back, even when locked). */
  backKeys: Set<string>;
  /** The maker's rejoin key: coming back with it makes you host again. */
  hostBack: string | null;
  /** When the maker last dropped (null while they are in): a stand-in host cannot remove for a while. */
  makerLeftAt: number | null;
  /** The last "may remove" the room was told. */
  removeSent: boolean;
  /** What each player's pose was when it was last sent to the room. */
  sent: Map<string, PlayerState>;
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

/** Close codes the game knows: reconnect quietly after these. */
export const CLOSE_REFRESH = 4000;

export class PlayHub {
  private readonly members = new Map<string, Member>();
  private readonly rooms = new Map<string, Room>();
  private readonly pins = new Map<string, Room>();
  private readonly ipSockets = new Map<string, number>();
  private readonly ipCreates = new Map<string, number[]>();
  private readonly ipPinFailures = new Map<string, number[]>();
  private readonly publicBans = new Map<string, number>();
  private globalPinFailures: number[] = [];
  /** The slow PIN line, used only while the server-wide wrong-PIN limit is hit. */
  private pinQueue: { m: Member; pin: string; due: number }[] = [];
  /** The fast line: addresses with no wrong PIN lately. */
  private pinFastQueue: { m: Member; pin: string; due: number }[] = [];
  private readonly pinQueueIps = new Set<string>();
  private pinTokens = 0;
  private pinFastTokens = 0;
  private pinTokensAt = 0;
  private lastReap = 0;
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
      id, conn, ip, room: null, name: "", r: "foot", p: "#e0241f", state: null, prevState: null, needsFull: true, fleet: [], lastFleet: -Infinity,
      connectedAt: now, lifeMs: this.limits.socketLifeMs * (0.9 + Math.random() * 0.2), joinedAt: 0, back: null, backWith: null, tokens: this.limits.messageBurst, tokensAt: now, strikes: [],
      lastState: -Infinity, lastChat: -Infinity, lastEmote: -Infinity, lastHorn: -Infinity,
      lastBump: -Infinity, lastBumped: -Infinity, pinFailures: 0, pinWaiting: false, digits: [],
      chatBlocks: [], chatPausedUntil: 0, chatPauses: 0,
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
      if (m.room || m.pinWaiting) return;
      const name = checkName(msg.name);
      if (!name.ok) return this.refuse(m, "name");
      m.name = name.name;
      m.r = msg.ride as RideType;
      m.p = msg.paint.toLowerCase();
      m.backWith = msg.back ?? null;
      if (msg.how === "new") return this.createRoom(m, now);
      if (msg.how === "pin") return this.joinPin(m, msg.pin ?? "", now);
      return this.joinEverybody(m, now);
    }
    const room = m.room;
    if (!room) return;
    // A hidden player (off in space) is not in the world: no chat, no horn, no bumps.
    const hidden = m.state?.a === "hidden";
    switch (msg.t) {
      case "s": {
        if (now - m.lastState < 1000 / this.limits.stateHz) return;
        m.lastState = now;
        m.r = msg.r as RideType;
        m.p = msg.p.toLowerCase();
        const wasHidden = m.state?.a === "hidden";
        m.prevState = m.state;
        m.state = { id: m.id, ...clampState(msg), a: msg.a as Anim, r: m.r, p: m.p, ...(msg.m ? { m: msg.m } : {}) };
        // Back from hiding: this player gets everyone's pose again.
        if (wasHidden && m.state.a !== "hidden") m.needsFull = true;
        room.dirty = true;
        return;
      }
      case "f": {
        if (now - m.lastFleet < this.limits.fleetMs) return;
        m.lastFleet = now;
        const fleet = msg.f.map(clampFleetEntry);
        // Keys are per player and must not repeat.
        if (new Set(fleet.map((e) => e.k)).size !== fleet.length) return;
        if (JSON.stringify(fleet) === JSON.stringify(m.fleet)) return;
        m.fleet = fleet;
        return this.broadcastSeeing(room, { t: "F", id: m.id, f: fleet }, m.id);
      }
      case "e":
        if (hidden || now - m.lastEmote < this.limits.emoteMs) return;
        m.lastEmote = now;
        return this.broadcast(room, { t: "e", id: m.id, e: msg.e });
      case "h":
        if (hidden || now - m.lastHorn < this.limits.hornMs) return;
        m.lastHorn = now;
        return this.broadcast(room, { t: "h", id: m.id }, m.id);
      case "q":
        if (hidden || now - m.lastChat < this.limits.chatMs) return;
        m.lastChat = now;
        return this.broadcast(room, { t: "q", id: m.id, q: msg.q });
      case "c":
        if (hidden || now - m.lastChat < this.limits.chatMs) return;
        m.lastChat = now;
        return this.chat(m, room, msg.text, now);
      case "b":
        if (hidden) return;
        return this.bump(m, room, msg, now);
      case "k":
        return this.removePlayer(m, room, msg.to, now);
      case "l":
        if (room.kind !== "friends" || room.host !== m.id) return;
        room.locked = msg.on;
        return this.broadcast(room, this.roomInfo(room));
    }
  }

  /** The 10 Hz beat: send what changed, expire empty PINs, run the slow PIN line, close idle sockets. */
  tick(): void {
    const now = this.now();
    this.runPinQueue(now);
    if (now - this.lastReap >= 1000) {
      this.lastReap = now;
      this.reap(now);
    }
    for (const room of this.rooms.values()) {
      if (room.members.size === 0) {
        const expired = room.kind === "everybody" || now - (room.emptySince ?? now) >= this.limits.emptyRoomGraceMs;
        if (expired) this.deleteRoom(room);
        continue;
      }
      const fresh = [...room.members.values()].some((m) => m.needsFull);
      if (!room.dirty && !fresh) continue;
      room.dirty = false;
      // Only poses that changed since they were last sent (5 cm, 0.01 rad).
      const changed: PlayerState[] = [];
      const all: PlayerState[] = [];
      for (const member of room.members.values()) {
        if (!member.state) continue;
        all.push(member.state);
        if (stateChanged(member.state, room.sent.get(member.id))) {
          changed.push(member.state);
          room.sent.set(member.id, member.state);
        }
      }
      const deltaFrame = changed.length ? JSON.stringify({ t: "w", s: changed } satisfies ServerMessage) : null;
      for (const member of room.members.values()) {
        if (member.conn.buffered() >= 64 * 1024) {
          member.needsFull = true; // skipped: catch up with everything next time
          continue;
        }
        // A hidden player sees only themselves.
        if (member.state?.a === "hidden") {
          member.needsFull = true;
          continue;
        }
        if (member.needsFull) {
          member.needsFull = false;
          const others = all.filter((st) => st.a !== "hidden" || st.id === member.id);
          if (others.length) member.conn.send(JSON.stringify({ t: "w", s: others } satisfies ServerMessage));
          // Everyone's parked rides too (a newcomer, or back from hiding).
          for (const other of room.members.values())
            if (other !== member && other.fleet.length) this.sendTo(member, { t: "F", id: other.id, f: other.fleet });
        } else if (deltaFrame) member.conn.send(deltaFrame);
      }
    }
  }

  /** Forget old limit counters so the maps cannot grow forever. */
  sweep(): void {
    const now = this.now();
    const cutoff = now - this.limits.windowMs;
    for (const map of [this.ipCreates, this.ipPinFailures])
      for (const [ip, times] of map) {
        const kept = times.filter((t) => t > cutoff);
        if (kept.length) map.set(ip, kept);
        else map.delete(ip);
      }
    this.globalPinFailures = this.globalPinFailures.filter((t) => t > cutoff);
    for (const [ip, until] of this.publicBans) if (until <= now) this.publicBans.delete(ip);
  }

  stats() {
    return { sockets: this.members.size, rooms: this.rooms.size, pins: this.pins.size, pinQueue: this.pinQueue.length, pinFastQueue: this.pinFastQueue.length };
  }

  /** Test and operator view of one room, by PIN. */
  roomByPin(pin: string) {
    const room = this.pins.get(pin);
    return room ? { kind: room.kind, size: room.members.size, emptySince: room.emptySince, host: room.host, locked: room.locked } : null;
  }

  shardSizes(): number[] {
    return [...this.rooms.values()].filter((r) => r.kind === "everybody").sort((a, b) => a.shard - b.shard).map((r) => r.members.size);
  }

  close(): void {
    for (const m of this.members.values()) m.conn.close(1001, "Server restarting");
    this.members.clear();
    this.rooms.clear();
    this.pins.clear();
    this.pinQueue = [];
    this.pinFastQueue = [];
    this.pinQueueIps.clear();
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

  private chat(m: Member, room: Room, text: string, now: number) {
    if (!this.freeChat(room)) return this.refuse(m, "chat_off");
    if (now < m.chatPausedUntil) return this.refuse(m, "chat_paused");
    const checked = checkChat(text);
    // Only the sender hears about a blocked line. Its words go nowhere.
    if (!checked.ok) {
      if (checked.reason === "empty") return;
      return this.chatStrike(m, room, now);
    }
    // A phone number sent a few digits at a time ("555", "then 123", "4567"):
    // every digit and number word counts, for a few minutes.
    const digits = numberDigits(text);
    if (digits) {
      m.digits = m.digits.filter((d) => now - d.at < 3 * 60_000);
      if (m.digits.reduce((sum, d) => sum + d.n, 0) + digits >= 7) return this.refuse(m, "chat_blocked");
      m.digits.push({ at: now, n: digits });
    }
    return this.broadcast(room, { t: "c", id: m.id, text: checked.text });
  }

  /** A blocked line. Three in five minutes pause typed chat; two pauses end "everybody". */
  private chatStrike(m: Member, room: Room, now: number) {
    m.chatBlocks = m.chatBlocks.filter((t) => now - t < this.limits.chatStrikeWindowMs);
    m.chatBlocks.push(now);
    if (m.chatBlocks.length < this.limits.chatStrikes) return this.refuse(m, "chat_blocked");
    m.chatBlocks = [];
    m.chatPausedUntil = now + this.limits.chatPauseMs;
    m.chatPauses += 1;
    this.refuse(m, "chat_paused");
    if (room.kind === "everybody" && m.chatPauses >= this.limits.pausesBeforeRemoval) {
      this.publicBans.set(m.ip, now + this.limits.publicBanMs);
      this.leave(m);
      this.refuse(m, "removed");
    }
  }

  private bump(m: Member, room: Room, msg: { to: string; dx: number; dz: number; s: number }, now: number) {
    if (now - m.lastBump < this.limits.bumpMs) return;
    const target = room.members.get(msg.to);
    if (!target || target === m || !m.state || !target.state || target.state.a === "hidden") return;
    // Anyone bumps one player at most every 1.5 s, all together.
    if (now - target.lastBumped < this.limits.bumpTargetMs) return;
    // Anti-cheat: only players actually next to each other can bump, now and
    // one pose earlier (a teleport right onto someone does not count).
    const gap = (a: PlayerState, b: PlayerState) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
    if (gap(m.state, target.state) > this.limits.bumpRange) return;
    if (!m.prevState || gap(m.prevState, target.state) > this.limits.bumpRange * 2) return;
    const push = clampBump(msg);
    if (!push) return;
    m.lastBump = now;
    target.lastBumped = now;
    return this.sendTo(target, { t: "b", from: m.id, ...push });
  }

  /**
   * The host takes a player out of their PIN game. Their rejoin key stops
   * working (not their address: a brother on the same Wi-Fi is not punished)
   * and the game locks, so they cannot simply type the PIN again.
   * A stand-in host (the maker dropped a moment ago) cannot remove anyone,
   * and nobody can ever remove the maker.
   */
  private removePlayer(m: Member, room: Room, to: string, now: number) {
    if (room.kind !== "friends" || room.host !== m.id || to === m.id) return;
    const target = room.members.get(to);
    if (!target) return;
    if (target.back !== null && target.back === room.hostBack) return;
    if (!this.canRemove(room, now)) return;
    if (target.back) {
      room.bannedKeys.add(target.back);
      room.backKeys.delete(target.back);
    }
    this.leave(target);
    this.refuse(target, "removed");
    if (!room.locked) {
      room.locked = true;
      this.broadcast(room, this.roomInfo(room));
    }
  }

  /** May the host remove players now? Not a stand-in while the maker may come back. */
  private canRemove(room: Room, now: number) {
    if (room.kind !== "friends" || !room.host) return false;
    const host = room.members.get(room.host);
    if (host && host.back !== null && host.back === room.hostBack) return true;
    return room.makerLeftAt === null || now - room.makerLeftAt >= this.limits.makerGraceMs;
  }

  private roomInfo(room: Room): ServerMessage {
    const remove = this.canRemove(room, this.now());
    room.removeSent = remove;
    return { t: "room", host: room.host, locked: room.locked, remove };
  }

  /** Close sockets that never joined, went quiet, or are simply old (the game reconnects). */
  private reap(now: number) {
    // A stand-in host's wait is over: tell the room they may remove now.
    for (const room of this.rooms.values())
      if (room.kind === "friends" && room.members.size && room.removeSent !== this.canRemove(room, now))
        this.broadcast(room, this.roomInfo(room));
    for (const m of this.members.values()) {
      if (!m.room && !m.pinWaiting && now - m.connectedAt > this.limits.joinTimeoutMs) m.conn.close(1008, "Join a game first");
      else if (m.room && now - Math.max(m.joinedAt, m.lastState) > this.limits.idleMs) m.conn.close(CLOSE_REFRESH, "Idle");
      else if (now - m.connectedAt > m.lifeMs) m.conn.close(CLOSE_REFRESH, "Refresh");
    }
  }

  private createRoom(m: Member, now: number) {
    const creates = this.recent(this.ipCreates, m.ip, now);
    if (creates.length >= this.limits.roomsPerIpPerWindow) return this.refuse(m, "slow");
    // PIN rooms one address keeps open at once, the empty ones waiting for a friend included.
    let live = 0;
    for (const room of this.pins.values()) if (room.creatorIp === m.ip) live++;
    if (live >= this.limits.roomsPerIpLive) return this.refuse(m, "slow");
    if (this.rooms.size >= this.limits.roomsTotal) return this.refuse(m, "busy");
    let pin = "";
    for (let tries = 0; tries < 64 && (!pin || this.pins.has(pin)); tries++)
      pin = String(this.pinNumber() % 1_000_000).padStart(6, "0");
    if (this.pins.has(pin)) return this.refuse(m, "busy");
    creates.push(now);
    const room = this.newRoom("friends", pin, 0, now);
    room.creatorIp = m.ip; // enter() makes the maker the host
    this.pins.set(pin, room);
    this.enter(m, room, now);
  }

  private joinPin(m: Member, pin: string, now: number) {
    const fails = this.recent(this.ipPinFailures, m.ip, now);
    if (fails.length >= this.limits.pinFailuresPerIpPerWindow) return this.refuse(m, "slow");
    this.globalPinFailures = this.globalPinFailures.filter((t) => now - t < this.limits.windowMs);
    if (this.globalPinFailures.length < this.limits.pinFailuresGlobalPerWindow) return this.checkPin(m, pin, now);
    // Coming back with a real rejoin key (a dropped phone, the hourly
    // refresh) never waits: nobody can guess a key.
    if (m.backWith !== null && this.pins.get(pin)?.backKeys.has(m.backWith)) return this.checkPin(m, pin, now);
    // Someone is guessing PINs from many addresses: every PIN join now waits
    // a few seconds in a line. Addresses with no wrong PIN lately (a friend
    // typing the right PIN) get a faster line of their own, so guessers who
    // keep the slow line full do not lock friends out; a guesser's address
    // drops to the slow line after its first miss.
    if (this.pinQueueIps.has(m.ip)) return this.refuse(m, "slow");
    const entry = { m, pin, due: now + this.limits.pinSlowMs };
    if (fails.length === 0 && this.pinFastQueue.length < this.limits.pinFastQueueMax) this.pinFastQueue.push(entry);
    else if (fails.length > 0 && this.pinQueue.length < this.limits.pinQueueMax) this.pinQueue.push(entry);
    else return this.refuse(m, "busy");
    m.pinWaiting = true;
    this.pinQueueIps.add(m.ip);
  }

  private runPinQueue(now: number) {
    const elapsed = (now - this.pinTokensAt) / 1000;
    this.pinTokensAt = now;
    const slow = this.limits.pinChecksPerSecondBusy, fast = this.limits.pinFastPerSecond;
    this.pinTokens = Math.min(slow, this.pinTokens + elapsed * slow);
    this.pinFastTokens = Math.min(fast, this.pinFastTokens + elapsed * fast);
    const drain = (queue: { m: Member; pin: string; due: number }[], tokens: "pinTokens" | "pinFastTokens") => {
      while (queue.length && queue[0].due <= now && this[tokens] >= 1) {
        const { m, pin } = queue.shift()!;
        this.pinQueueIps.delete(m.ip);
        m.pinWaiting = false;
        if (!this.members.has(m.id) || m.room) continue;
        this[tokens] -= 1;
        this.checkPin(m, pin, now);
      }
    };
    drain(this.pinQueue, "pinTokens");
    drain(this.pinFastQueue, "pinFastTokens");
  }

  private checkPin(m: Member, pin: string, now: number) {
    const room = this.pins.get(pin);
    if (!room || now - room.createdAt > this.limits.pinTtlMs) {
      this.recent(this.ipPinFailures, m.ip, now).push(now);
      this.globalPinFailures.push(now);
      m.pinFailures += 1;
      this.refuse(m, "bad_pin");
      if (m.pinFailures >= this.limits.pinFailuresPerSocket) m.conn.close(1008, "Too many tries");
      return;
    }
    // A real rejoin key first: it gets you back in, locked or not.
    const comingBack = m.backWith !== null && room.backKeys.has(m.backWith);
    if (!comingBack && m.backWith !== null && room.bannedKeys.has(m.backWith)) return this.refuse(m, "removed");
    if (room.locked && !comingBack) return this.refuse(m, "locked");
    if (room.members.size >= this.limits.friendsRoomSize) return this.refuse(m, "full");
    this.enter(m, room, now);
  }

  private joinEverybody(m: Member, now: number) {
    if ((this.publicBans.get(m.ip) ?? 0) > now) return this.refuse(m, "removed");
    // Fill the lowest-numbered shard with room, so players meet each other.
    const shards = [...this.rooms.values()].filter((r) => r.kind === "everybody").sort((a, b) => a.shard - b.shard);
    let room = shards.find((r) => r.members.size < this.limits.publicRoomSize);
    if (!room) {
      if (this.rooms.size >= this.limits.roomsTotal) return this.refuse(m, "busy");
      let shard = 1;
      for (const r of shards) if (r.shard === shard) shard++;
      room = this.newRoom("everybody", null, shard, now);
    }
    this.enter(m, room, now);
  }

  private newRoom(kind: RoomKind, pin: string | null, shard: number, now: number): Room {
    const room: Room = {
      id: `r${++this.roomCounter}`, kind, pin, shard, members: new Map(), createdAt: now, emptySince: null, dirty: false,
      host: null, creatorIp: null, locked: false, bannedKeys: new Set(), sent: new Map(), backKeys: new Set(), hostBack: null,
      makerLeftAt: null, removeSent: false,
    };
    this.rooms.set(room.id, room);
    return room;
  }

  private enter(m: Member, room: Room, now: number) {
    const others: PublicPlayer[] = [...room.members.values()].map((o) => this.publicPlayer(o));
    room.members.set(m.id, m);
    room.emptySince = null;
    m.back = null;
    if (room.kind === "friends") {
      // Keep your rejoin key if you came back with one; otherwise a new one.
      m.back = m.backWith !== null && room.backKeys.has(m.backWith) ? m.backWith : randomBytes(12).toString("base64url");
      room.backKeys.add(m.back);
      // The host coming back (a dropped phone, the hourly refresh) is host again;
      // a PIN game whose host left gets the next player as host.
      const hostReturns = room.hostBack !== null && m.back === room.hostBack;
      if (hostReturns) room.makerLeftAt = null;
      if (hostReturns || !room.host || !room.members.has(room.host)) {
        const changed = room.host !== m.id && others.length > 0;
        room.host = m.id;
        // The game's maker keeps the host key for good.
        if (room.hostBack === null) room.hostBack = m.back;
        if (changed) this.broadcast(room, this.roomInfo(room), m.id);
      }
    }
    m.room = room;
    m.joinedAt = now;
    m.needsFull = true;
    this.sendTo(m, {
      t: "hi", id: m.id, room: room.kind, pin: room.pin, freeChat: this.freeChat(room), name: m.name, players: others,
      host: room.host, locked: room.locked, back: m.back, remove: (room.removeSent = this.canRemove(room, now)),
    });
    this.broadcast(room, { t: "add", p: this.publicPlayer(m) }, m.id);
    room.dirty = true;
  }

  private leave(m: Member) {
    const room = m.room;
    if (!room) return;
    room.members.delete(m.id);
    room.sent.delete(m.id);
    m.room = null;
    m.state = null;
    m.prevState = null;
    m.fleet = [];
    this.broadcast(room, { t: "rm", id: m.id });
    if (m.back !== null && m.back === room.hostBack) room.makerLeftAt = this.now();
    if (room.host === m.id) {
      const next = room.members.values().next().value;
      room.host = next?.id ?? null;
      // Someone else is host for now; the maker coming back is host again.
      if (next) {
        this.broadcast(room, this.roomInfo(room));
      }
    }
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

  /** To everyone in the room who is in the world (a hidden player sees no one's things). */
  private broadcastSeeing(room: Room, msg: ServerMessage, except?: string) {
    const frame = JSON.stringify(msg);
    for (const member of room.members.values())
      if (member.id !== except && member.state?.a !== "hidden" && !member.needsFull) member.conn.send(frame);
  }

  private broadcast(room: Room, msg: ServerMessage, except?: string) {
    const frame = JSON.stringify(msg);
    for (const member of room.members.values()) if (member.id !== except) member.conn.send(frame);
  }
}
