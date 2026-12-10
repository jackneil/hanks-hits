"use client";

/**
 * The browser side of multiplayer: one WebSocket, the room you are in, the
 * other players and the chat. Session only: nothing here is saved, synced
 * or put into the game's progress. Leaving the page leaves the room.
 */
import { create } from "zustand";
import {
  EMOTES,
  PLAY_PATH,
  PLAY_PROTOCOL,
  QUICK_CHAT,
  type ClientMessage,
  type EmoteId,
  type FleetEntry,
  type PublicPlayer,
  type QuickChatId,
  type RefusalCode,
  type RideType,
  type RoomKind,
  type ServerMessage,
} from "./protocol";
import { SnapshotBuffer } from "./interpolation";
import { remoteTargets } from "./fireGuard";
import { bumpImpulse, STUMBLE_MS, type Stumble } from "./bump";

/** A bump only counts from a player this close to you (your own view), meters. */
const BUMP_TOUCH_RANGE = 8;
import { suggestNickname } from "./nicknames";
import { fetchLiveTicket } from "@/shared/live/playTicket";

export type JoinHow = "new" | "pin" | "everybody";
export type ChatLine = { key: number; id: string | null; name: string; text: string; mine: boolean; system: boolean };
export type Bubble = { text: string; until: number; kind: "chat" | "emote" | "horn" };

export type MultiplayerState = {
  status: "off" | "connecting" | "in" | "error";
  /** What the kid picked last, for a retry. */
  how: JoinHow | null;
  room: RoomKind | null;
  pin: string | null;
  freeChat: boolean;
  myId: string | null;
  nickname: string;
  error: RefusalCode | "offline" | "ended" | null;
  roster: Record<string, PublicPlayer & { m?: string; k?: string }>;
  /** Each other player's shared parked rides (and a trailer they tow). */
  fleets: Record<string, FleetEntry[]>;
  /** Shared cars ("owner:key"): who sits in each seat (player ids, you included). */
  cars: Record<string, Record<string, string>>;
  /** The ride keys each player lets others drive, and ride in (everybody games). */
  lends: Record<string, string[]>;
  rideLends: Record<string, string[]>;
  muted: Record<string, true>;
  /** Players you reported: hidden and muted for you, for this session. Nothing is sent or logged. */
  reported: Record<string, true>;
  /** PIN games: who the host is (they can remove players and lock the game). */
  host: string | null;
  locked: boolean;
  /** The host may remove players now (a stand-in host waits a few minutes for the maker). */
  canRemove: boolean;
  chat: ChatLine[];
  bubbles: Record<string, Bubble>;
  /** A big, short message in the middle of the screen ("🛑 Do not shoot other people."). */
  alert: { text: string; key: number } | null;
  /** You were bumped: the stumble and the "Bonk!" puff. */
  bonk: (Stumble & { onFoot: boolean }) | null;
};

const initial: Omit<MultiplayerState, "nickname"> = {
  status: "off", how: null, room: null, pin: null, freeChat: false, myId: null, error: null,
  roster: {}, fleets: {}, cars: {}, lends: {}, rideLends: {}, muted: {}, reported: {}, chat: [], bubbles: {}, bonk: null, alert: null, host: null, locked: false, canRemove: false,
};

export const useMultiplayerStore = create<MultiplayerState>()(() => ({ ...initial, nickname: suggestNickname() }));

/** Your own pose, written every frame by the scene (MultiplayerLayer.tsx). */
export const localPose = { x: 0, y: 0, z: 0, h: 0, mode: "" };

/** Interpolation buffers, outside React: written per packet, read per frame. */
export const remoteBuffers = new Map<string, SnapshotBuffer>();

export const BLOCKED_CHAT = "That message isn't allowed. Keep personal stuff private! 🛡️";
export const REFUSALS: Record<RefusalCode | "offline" | "ended", string> = {
  bad_pin: "Hmm, no game with that PIN. Check the numbers!",
  full: "That game is full right now. Try another one!",
  slow: "Too many tries! Take a little break, then try again.",
  busy: "Lots of players right now! Try again in a minute.",
  name: "Let's pick a different one!",
  chat_blocked: BLOCKED_CHAT,
  chat_off: "Typed chat is off here. Try quick chat! 💬",
  chat_paused: "Chat paused for a bit 🛡️",
  removed: "You're out of that game. Want to play by yourself or start a new one?",
  locked: "That game is locked. Ask your friend to unlock it!",
  offline: "Can't reach the other players right now. Want to play by yourself?",
  ended: "That game ended. Start a new one!",
};

/** Hooks the game provides: the shove when bumped, sounds and hints. */
type Hooks = {
  applyImpulse: (impulse: { x: number; y: number; z: number }) => void;
  mode: () => string;
  remoteHorn: (id: string) => void;
  hint: (text: string) => void;
};
let hooks: Hooks = { applyImpulse: () => {}, mode: () => "foot", remoteHorn: () => {}, hint: () => {} };
export function setMultiplayerHooks(next: Hooks) {
  hooks = next;
}

/**
 * Shared cars: a door changed on someone's ride, or a ride's seats changed
 * (with where it stopped, when its driver got out). components/multiplayer/
 * SharedCars.tsx listens and moves the doors, seats you, and so on.
 */
export type CarEvent =
  | { kind: "part"; o: string; k: string; p: string; v: 0 | 1 }
  | { kind: "seats"; o: string; k: string; s: Record<string, string>; before: Record<string, string>; at?: { x: number; y: number; z: number; h: number } };
const carListeners = new Set<(e: CarEvent) => void>();
export function onCarEvent(listener: (e: CarEvent) => void): () => void {
  carListeners.add(listener);
  return () => carListeners.delete(listener);
}
const carEvent = (e: CarEvent) => {
  for (const l of carListeners) l(e);
};

let socket: WebSocket | null = null;
let joinRequest: { how: JoinHow; pin?: string; back?: string } | null = null;
let ride: () => { ride: RideType; paint: string } = () => ({ ride: "foot", paint: "#e0241f" });
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let chatKey = 0;
let joined = false;
/** Reconnecting by ourselves after a drop (not the kid typing a PIN). */
let rejoining = false;
/** Bumped by every open() and hang-up, so a stale ticket never opens a socket. */
let generation = 0;

export function setPresenceSource(source: () => { ride: RideType; paint: string }) {
  ride = source;
}

function addChat(line: Omit<ChatLine, "key">) {
  useMultiplayerStore.setState((s) => ({ chat: [...s.chat.slice(-29), { ...line, key: ++chatKey }] }));
}
function addBubble(id: string, bubble: Bubble) {
  useMultiplayerStore.setState((s) => ({ bubbles: { ...s.bubbles, [id]: bubble } }));
}
const nameOf = (id: string) => (id === useMultiplayerStore.getState().myId ? useMultiplayerStore.getState().nickname : useMultiplayerStore.getState().roster[id]?.name ?? "Someone");

/** Send one message, if connected. */
export function send(message: ClientMessage): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(message));
  return true;
}

function forget(id: string) {
  remoteBuffers.delete(id);
  remoteTargets.delete(id);
}

/** One message from the server. Exported for tests. */
export function handleServerMessage(msg: ServerMessage, now = performance.now()) {
  const state = useMultiplayerStore.getState();
  switch (msg.t) {
    case "hi": {
      joined = true;
      rejoining = false;
      retries = 0;
      const roster: Record<string, PublicPlayer> = {};
      for (const p of msg.players) roster[p.id] = p;
      // A rejoin keeps who you muted.
      useMultiplayerStore.setState({
        status: "in", room: msg.room, pin: msg.pin, freeChat: msg.freeChat, myId: msg.id,
        nickname: msg.name, error: null, roster, host: msg.host, locked: msg.locked, canRemove: msg.remove,
      });
      // A reconnect goes back into this game, even if the host locked it.
      if (msg.room === "friends" && msg.pin) joinRequest = { how: "pin", pin: msg.pin, back: msg.back ?? undefined };
      return;
    }
    case "room":
      useMultiplayerStore.setState({ host: msg.host, locked: msg.locked, canRemove: msg.remove });
      return;
    case "C": {
      const key = `${msg.o}:${msg.k}`;
      const before = state.cars[key] ?? {};
      useMultiplayerStore.setState((s) => {
        const cars = { ...s.cars };
        if (Object.keys(msg.s).length) cars[key] = msg.s;
        else delete cars[key];
        return { cars };
      });
      carEvent({ kind: "seats", o: msg.o, k: msg.k, s: msg.s, before, ...(msg.at ? { at: msg.at } : {}) });
      return;
    }
    case "D":
      if (state.reported[msg.o]) return;
      carEvent({ kind: "part", o: msg.o, k: msg.k, p: msg.p, v: msg.v });
      return;
    case "G":
      useMultiplayerStore.setState((s) => ({ lends: { ...s.lends, [msg.id]: msg.k }, rideLends: { ...s.rideLends, [msg.id]: msg.r } }));
      return;
    case "Y": {
      // Catching up: every shared ride, car and "let others" list at once.
      const fleets: Record<string, FleetEntry[]> = {};
      for (const e of msg.f) if (e.id !== state.myId && !state.reported[e.id] && state.roster[e.id]) fleets[e.id] = e.f;
      const cars: Record<string, Record<string, string>> = {};
      for (const c of msg.c) if (Object.keys(c.s).length) cars[`${c.o}:${c.k}`] = c.s;
      const lends: Record<string, string[]> = {},
        rideLends: Record<string, string[]> = {};
      for (const g of msg.g) {
        lends[g.id] = g.k;
        rideLends[g.id] = g.r;
      }
      const before = state.cars;
      useMultiplayerStore.setState({ fleets, cars, lends, rideLends });
      for (const c of msg.c) {
        for (const p of c.d ?? []) if (!state.reported[c.o]) carEvent({ kind: "part", o: c.o, k: c.k, p, v: 1 });
        carEvent({ kind: "seats", o: c.o, k: c.k, s: c.s, before: before[`${c.o}:${c.k}`] ?? {} });
      }
      return;
    }
    case "F":
      if (msg.id === state.myId || state.reported[msg.id] || !state.roster[msg.id]) return;
      useMultiplayerStore.setState((s) => ({ fleets: { ...s.fleets, [msg.id]: msg.f } }));
      return;
    case "add":
      useMultiplayerStore.setState((s) => ({ roster: { ...s.roster, [msg.p.id]: msg.p } }));
      return;
    case "rm": {
      forget(msg.id);
      useMultiplayerStore.setState((s) => {
        const roster = { ...s.roster };
        delete roster[msg.id];
        const bubbles = { ...s.bubbles };
        delete bubbles[msg.id];
        const fleets = { ...s.fleets };
        delete fleets[msg.id];
        const lends = { ...s.lends };
        delete lends[msg.id];
        const rideLends = { ...s.rideLends };
        delete rideLends[msg.id];
        // Their rides are gone, and any seat they had is free (the server says so too).
        const cars: Record<string, Record<string, string>> = {};
        for (const [key, seats] of Object.entries(s.cars)) {
          if (key.startsWith(`${msg.id}:`)) continue;
          const left = Object.fromEntries(Object.entries(seats).filter(([, who]) => who !== msg.id));
          if (Object.keys(left).length) cars[key] = left;
        }
        return { roster, bubbles, fleets, lends, rideLends, cars };
      });
      return;
    }
    case "w": {
      const roster = { ...state.roster };
      let changed = false;
      for (const p of msg.s) {
        if (p.id === state.myId || state.reported[p.id]) continue;
        let buffer = remoteBuffers.get(p.id);
        if (!buffer) remoteBuffers.set(p.id, (buffer = new SnapshotBuffer()));
        buffer.push({ at: now, x: p.x, y: p.y, z: p.z, h: p.h, v: p.v, a: p.a });
        const known = roster[p.id];
        if (known && (known.r !== p.r || known.p !== p.p || known.m !== p.m || known.k !== p.k)) {
          roster[p.id] = { ...known, r: p.r, p: p.p, m: p.m, k: p.k };
          changed = true;
        }
      }
      if (changed) useMultiplayerStore.setState({ roster });
      return;
    }
    case "e":
      if (state.muted[msg.id]) return;
      addBubble(msg.id, { text: EMOTES[msg.e], until: now + 3000, kind: "emote" });
      return;
    case "h":
      if (state.muted[msg.id]) return;
      addBubble(msg.id, { text: "📣", until: now + 1200, kind: "horn" });
      hooks.remoteHorn(msg.id);
      return;
    case "c":
    case "q": {
      if (state.muted[msg.id]) return;
      const text = msg.t === "c" ? msg.text : QUICK_CHAT[msg.q];
      const mine = msg.id === state.myId;
      addChat({ id: msg.id, name: nameOf(msg.id), text, mine, system: false });
      addBubble(msg.id, { text, until: now + 5000, kind: "chat" });
      return;
    }
    case "b": {
      // Checked here too, whatever the server let through: not from someone
      // you muted, not from someone you cannot see, only from someone right
      // next to you, and not again while you are still seeing stars.
      if (state.muted[msg.from]) return;
      const from = remoteBuffers.get(msg.from)?.sample(now);
      if (!from || from.a === "hidden") return;
      if (Math.hypot(from.x - localPose.x, from.z - localPose.z) > BUMP_TOUCH_RANGE) return;
      if (state.bonk && now - state.bonk.startedAt < STUMBLE_MS) return;
      const impulse = bumpImpulse(hooks.mode(), msg);
      if (!impulse) return;
      hooks.applyImpulse(impulse);
      const onFoot = hooks.mode() === "foot" || hooks.mode() === "mount";
      useMultiplayerStore.setState({ bonk: { startedAt: now, strength: msg.s, onFoot } });
      return;
    }
    case "no":
      if (msg.code === "chat_blocked" || msg.code === "chat_off" || msg.code === "chat_paused") {
        addChat({ id: null, name: "", text: REFUSALS[msg.code], mine: true, system: true });
        return;
      }
      // The host took you out (or you were taken out of everybody): you are
      // not in the room any more, so stop and say so. No coming back to it.
      if (msg.code === "removed" && joined) {
        joinRequest = null;
        joined = false;
        hangUp();
        for (const id of [...remoteBuffers.keys()]) forget(id);
        useMultiplayerStore.setState({ ...initial, nickname: state.nickname, status: "error", error: "removed" });
        return;
      }
      // Refused before getting in: show why and hang up.
      if (!joined) {
        // Coming back to a PIN game that ended meanwhile (a deploy, or the
        // room sat empty): say so, rather than "check the numbers".
        const ended = rejoining && msg.code === "bad_pin";
        if (ended) joinRequest = null;
        useMultiplayerStore.setState({ status: "error", error: ended ? "ended" : msg.code });
        hangUp();
      } else hooks.hint(REFUSALS[msg.code]);
      return;
  }
}

function hangUp() {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  const ws = socket;
  socket = null;
  if (ws) {
    ws.onclose = null;
    ws.close();
  }
}

async function open() {
  hangUp();
  const mine = ++generation;
  joined = false;
  useMultiplayerStore.setState({ status: "connecting", error: null });
  try {
    const ticket = await fetchLiveTicket();
    // Leave (or another join) happened while we waited for the ticket.
    if (!joinRequest || mine !== generation) return;
    const url = `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}${PLAY_PATH}`;
    const ws = new WebSocket(url, [PLAY_PROTOCOL, `ticket.${ticket}`]);
    socket = ws;
    ws.onopen = () => {
      if (socket !== ws || !joinRequest) return;
      const me = ride();
      const name = useMultiplayerStore.getState().nickname;
      const join: ClientMessage =
        joinRequest.how === "pin"
          ? { t: "join", how: "pin", pin: joinRequest.pin ?? "", ...(joinRequest.back ? { back: joinRequest.back } : {}), name, ride: me.ride, paint: me.paint }
          : { t: "join", how: joinRequest.how, name, ride: me.ride, paint: me.paint };
      ws.send(JSON.stringify(join));
    };
    ws.onmessage = (event) => {
      if (socket !== ws || typeof event.data !== "string" || event.data.length > 64_000) return;
      try {
        handleServerMessage(JSON.parse(event.data) as ServerMessage);
      } catch {
        /* Ignore anything malformed. */
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      lost();
    };
    ws.onerror = () => ws.close();
  } catch {
    lost();
  }
}

/** The connection dropped: try again a few times, then say so. */
function lost() {
  const wasIn = joined;
  joined = false;
  if (wasIn) rejoining = true;
  for (const id of [...remoteBuffers.keys()]) forget(id);
  if (!joinRequest) return;
  if (retries >= 5) {
    useMultiplayerStore.setState({ status: "error", error: "offline", roster: {} });
    return;
  }
  const delay = Math.min(8000, 600 * 2 ** retries++) + Math.random() * 300;
  useMultiplayerStore.setState({ status: "connecting", roster: wasIn ? {} : useMultiplayerStore.getState().roster, fleets: wasIn ? {} : useMultiplayerStore.getState().fleets, cars: {}, lends: {}, rideLends: {} });
  retryTimer = setTimeout(() => void open(), delay);
}

/** Join a room: a new PIN game, a friend's PIN, or everybody. */
export function startMultiplayer(how: JoinHow, options: { pin?: string } = {}) {
  joinRequest = { how, pin: options.pin };
  rejoining = false;
  retries = 0;
  useMultiplayerStore.setState({ ...initial, how, nickname: useMultiplayerStore.getState().nickname, status: "connecting" });
  void open();
}

/** Leave the room (Leave game, the start screen, leaving the page). */
export function stopMultiplayer() {
  joinRequest = null;
  rejoining = false;
  generation++;
  hangUp();
  for (const id of [...remoteBuffers.keys()]) forget(id);
  useMultiplayerStore.setState({ ...initial, nickname: useMultiplayerStore.getState().nickname });
}

/** Show a big message for a moment (the HUD clears it). */
export function showAlert(text: string) {
  useMultiplayerStore.setState({ alert: { text, key: Date.now() } });
}

export function setNickname(name: string) {
  useMultiplayerStore.setState({ nickname: name });
}

/** Report: hide and mute this player for you, for the rest of the session. Nothing is sent or logged. */
export function reportPlayer(id: string) {
  forget(id);
  useMultiplayerStore.setState((s) => {
    const bubbles = { ...s.bubbles };
    delete bubbles[id];
    return {
      reported: { ...s.reported, [id]: true },
      muted: { ...s.muted, [id]: true },
      bubbles,
      chat: s.chat.filter((line) => line.id !== id),
    };
  });
}

/** Host only, PIN games: take a player out. The server checks you are the host. */
export function removePlayer(id: string): boolean {
  return send({ t: "k", to: id });
}

/** Host only, PIN games: no new players can join while locked. */
export function setLocked(on: boolean): boolean {
  return send({ t: "l", on });
}

export function toggleMute(id: string) {
  useMultiplayerStore.setState((s) => {
    const muted = { ...s.muted };
    if (muted[id]) delete muted[id];
    else muted[id] = true;
    const bubbles = { ...s.bubbles };
    if (muted[id]) delete bubbles[id];
    // A muted player's lines leave your chat log too.
    const chat = muted[id] ? s.chat.filter((line) => line.id !== id) : s.chat;
    return { muted, bubbles, chat };
  });
}

let lastSent = { chat: 0, emote: 0 };
/** Send a typed line. False if it was too soon (the server limits it too). */
export function sendChat(text: string, now = Date.now()): boolean {
  if (now - lastSent.chat < 1500) return false;
  if (!send({ t: "c", text })) return false;
  lastSent = { ...lastSent, chat: now };
  return true;
}
export function sendQuickChat(q: QuickChatId, now = Date.now()): boolean {
  if (now - lastSent.chat < 1500) return false;
  if (!send({ t: "q", q })) return false;
  lastSent = { ...lastSent, chat: now };
  return true;
}
export function sendEmote(e: EmoteId, now = Date.now()): boolean {
  if (now - lastSent.emote < 1000) return false;
  if (!send({ t: "e", e })) return false;
  lastSent = { ...lastSent, emote: now };
  return true;
}
/** For tests: forget the client-side send timers. */
export function resetSendTimers() {
  lastSent = { chat: 0, emote: 0 };
}

// Back to the tab after the connection gave up (a phone that slept, a tab
// left in the background): try again, with the rejoin key.
if (typeof document !== "undefined")
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !joinRequest) return;
    const { status, error } = useMultiplayerStore.getState();
    if (status === "error" && error === "offline") {
      retries = 0;
      void open();
    }
  });

// A development-only handle for browser checks (never in a production build).
if (process.env.NODE_ENV !== "production" && typeof window !== "undefined")
  (window as unknown as { __fw3dMp?: unknown }).__fw3dMp = {
    state: () => useMultiplayerStore.getState(),
    buffers: () => [...remoteBuffers].map(([id, b]) => [id, b.size, b.latest()]),
    targets: () => [...remoteTargets],
    me: () => ({ ...localPose }),
  };
