// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PlayHub, randomPlayerId, type Conn } from "../multiplayer/server/hub";
import { LIMITS, type ServerMessage } from "../multiplayer/protocol";

type Fake = Conn & { got: ServerMessage[]; closed: { code: number; reason: string } | null; raw: string[] };
function fakeConn(): Fake {
  const conn: Fake = {
    got: [],
    raw: [],
    closed: null,
    send(data) {
      conn.raw.push(data);
      conn.got.push(JSON.parse(data));
    },
    close(code, reason) {
      conn.closed = { code, reason };
    },
    buffered: () => 0,
  };
  return conn;
}

function setup(options: Partial<ConstructorParameters<typeof PlayHub>[0]> = {}) {
  let now = 1_000_000;
  const hub = new PlayHub({ publicFreeChat: true, now: () => now, ...options });
  const join = (ip = "1.1.1.1") => {
    const conn = fakeConn();
    const id = hub.connect(conn, ip);
    return { id, conn, send: (msg: unknown) => hub.message(id, typeof msg === "string" ? msg : JSON.stringify(msg)) };
  };
  return { hub, join, advance: (ms: number) => (now += ms), at: () => now };
}
const me = { name: "Speedy Moose 42", ride: "atv", paint: "#e0241f" };
const last = <T extends ServerMessage["t"]>(c: Fake, t: T) =>
  [...c.got].reverse().find((m) => m.t === t) as Extract<ServerMessage, { t: T }> | undefined;
const state = (x = 0, z = 0) => ({ t: "s", x, y: 2, z, h: 0, v: 3, a: "walk", r: "foot", p: "#d3c6a3" });

describe("PINs", () => {
  it("makes a 6-digit PIN and shows it to the host", () => {
    const { join } = setup();
    const host = join();
    host.send({ t: "join", how: "new", ...me });
    const hi = last(host.conn, "hi")!;
    expect(hi.pin).toMatch(/^\d{6}$/);
    expect(hi.room).toBe("friends");
  });

  it("keeps PINs unique among live rooms, even when the dice repeat", () => {
    const rolls = [42, 42, 42, 7];
    const { join } = setup({ pinNumber: () => rolls.shift() ?? 99 });
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "new", ...me });
    expect(last(a.conn, "hi")!.pin).toBe("000042");
    expect(last(b.conn, "hi")!.pin).toBe("000007");
  });

  it("lets a friend join with the PIN and both see each other", () => {
    const { join } = setup();
    const host = join("1.0.0.1"), friend = join("1.0.0.2");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    friend.send({ t: "join", how: "pin", pin, ...me, name: "Happy Otter 7" });
    const hi = last(friend.conn, "hi")!;
    expect(hi.pin).toBe(pin);
    expect(hi.players.map((p) => p.name)).toEqual(["Speedy Moose 42"]);
    expect(last(host.conn, "add")!.p.name).toBe("Happy Otter 7");
  });

  it("says no to a wrong PIN, and caps a full room", () => {
    const { join } = setup();
    const host = join();
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const wrong = join("2.2.2.2");
    wrong.send({ t: "join", how: "pin", pin: pin === "123456" ? "654321" : "123456", ...me });
    expect(last(wrong.conn, "no")!.code).toBe("bad_pin");
    for (let i = 1; i < LIMITS.friendsRoomSize; i++) join(`3.0.0.${i}`).send({ t: "join", how: "pin", pin, ...me });
    const late = join("4.4.4.4");
    late.send({ t: "join", how: "pin", pin, ...me });
    expect(last(late.conn, "no")!.code).toBe("full");
  });

  it("expires a PIN once its room has been empty for the grace period", () => {
    const { hub, join, advance } = setup();
    const host = join();
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    hub.disconnect(host.id);
    hub.tick();
    expect(hub.roomByPin(pin)).not.toBeNull(); // a dropped phone can come back
    const back = join();
    back.send({ t: "join", how: "pin", pin, ...me });
    expect(last(back.conn, "hi")!.pin).toBe(pin);
    hub.disconnect(back.id);
    advance(LIMITS.emptyRoomGraceMs);
    hub.tick();
    expect(hub.roomByPin(pin)).toBeNull();
    const late = join("9.9.9.9");
    late.send({ t: "join", how: "pin", pin, ...me });
    expect(last(late.conn, "no")!.code).toBe("bad_pin");
  });

  it("stops a PIN working after its time to live", () => {
    const { join, advance } = setup();
    const host = join();
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    advance(LIMITS.pinTtlMs + 1);
    const late = join("5.5.5.5");
    late.send({ t: "join", how: "pin", pin, ...me });
    expect(last(late.conn, "no")!.code).toBe("bad_pin");
  });

  it("removes the avatar when a player leaves", () => {
    const { hub, join } = setup();
    const host = join("1.0.0.1"), friend = join("1.0.0.2");
    host.send({ t: "join", how: "new", ...me });
    friend.send({ t: "join", how: "pin", pin: last(host.conn, "hi")!.pin!, ...me });
    hub.disconnect(friend.id);
    expect(last(host.conn, "rm")!.id).toBe(friend.id);
  });
});

describe("brute force and rate limits", () => {
  it("closes a socket after a few wrong PINs, then locks the IP out for a while", () => {
    const { join, advance } = setup();
    const guesser = join("6.6.6.6");
    for (let i = 0; i < LIMITS.pinFailuresPerSocket; i++) guesser.send({ t: "join", how: "pin", pin: String(100000 + i), ...me });
    expect(guesser.conn.closed?.code).toBe(1008);
    const again = join("6.6.6.6");
    for (let i = 0; i < 3; i++) again.send({ t: "join", how: "pin", pin: String(200000 + i), ...me });
    // 5 + 3 = 8 failures from this IP in the window: now even a real PIN waits.
    const next = join("6.6.6.6");
    next.send({ t: "join", how: "pin", pin: "300000", ...me });
    expect(last(next.conn, "no")!.code).toBe("slow");
    advance(LIMITS.windowMs + 1);
    const later = join("6.6.6.6");
    later.send({ t: "join", how: "pin", pin: "300001", ...me });
    expect(last(later.conn, "no")!.code).toBe("bad_pin");
  });

  it("slows guessers down when the whole server sees too many wrong PINs, but never locks out real players", () => {
    const { join } = setup({ limits: { pinFailuresGlobalPerWindow: 3 } });
    const host = join("7.7.7.7");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const wrong = pin === "111111" ? "222222" : "111111";
    for (let i = 0; i < 3; i++) join(`7.0.0.${i}`).send({ t: "join", how: "pin", pin: wrong, ...me });
    // A guesser who already missed waits...
    const again = join("7.0.0.0");
    again.send({ t: "join", how: "pin", pin: wrong, ...me });
    expect(last(again.conn, "no")!.code).toBe("slow");
    // ...but a kid with the right PIN and no misses still gets in.
    const friend = join("7.9.9.9");
    friend.send({ t: "join", how: "pin", pin, ...me });
    expect(last(friend.conn, "hi")!.pin).toBe(pin);
  });

  it("counts a whole IPv6 /64 as one address", async () => {
    const { ipKey } = await import("../multiplayer/server/hub");
    expect(ipKey("2001:db8:1:2:aaaa::1")).toBe(ipKey("2001:0db8:0001:0002:ffff:ffff:ffff:ffff"));
    expect(ipKey("2001:db8:1:2::1")).not.toBe(ipKey("2001:db8:1:3::1"));
    expect(ipKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    const { hub, join } = setup({ limits: { socketsPerIp: 2 } });
    join("2001:db8:1:2::1");
    join("2001:db8:1:2::2");
    expect(hub.admit("2001:db8:1:2::3")).toBe(false);
    expect(hub.admit("2001:db8:1:3::1")).toBe(true);
  });

  it("limits new rooms per IP", () => {
    const { join } = setup();
    for (let i = 0; i < LIMITS.roomsPerIpPerWindow; i++) join("8.8.8.8").send({ t: "join", how: "new", ...me });
    const extra = join("8.8.8.8");
    extra.send({ t: "join", how: "new", ...me });
    expect(last(extra.conn, "no")!.code).toBe("slow");
  });

  it("limits sockets per IP and in total", () => {
    const { hub, join } = setup({ limits: { socketsPerIp: 2, socketsTotal: 3 } });
    join("9.0.0.1");
    join("9.0.0.1");
    expect(hub.admit("9.0.0.1")).toBe(false);
    expect(hub.admit("9.0.0.2")).toBe(true);
    join("9.0.0.2");
    expect(hub.admit("9.0.0.3")).toBe(false);
  });

  it("drops messages over the per-socket rate and closes a flood", () => {
    const { join } = setup({ limits: { floodStrikes: 10 } });
    const spammer = join();
    spammer.send({ t: "join", how: "everybody", ...me });
    for (let i = 0; i < LIMITS.messageBurst + 20; i++) spammer.send({ t: "e", e: "wave" });
    expect(spammer.conn.closed?.code).toBe(1008);
  });

  it("allows one chat every 1.5 seconds", () => {
    const { join, advance } = setup();
    const a = join();
    a.send({ t: "join", how: "new", ...me });
    a.send({ t: "c", text: "hi there" });
    a.send({ t: "c", text: "again" });
    expect(a.conn.got.filter((m) => m.t === "c")).toHaveLength(1);
    advance(LIMITS.chatMs);
    a.send({ t: "c", text: "again" });
    expect(a.conn.got.filter((m) => m.t === "c")).toHaveLength(2);
  });
});

describe("shards for Play with everybody", () => {
  it("fills one shard up to its cap, then opens the next", () => {
    const { hub, join } = setup();
    for (let i = 0; i < LIMITS.publicRoomSize + 3; i++) join(`10.0.${i >> 4}.${i}`).send({ t: "join", how: "everybody", ...me });
    expect(hub.shardSizes()).toEqual([LIMITS.publicRoomSize, 3]);
  });

  it("refills the gap in an earlier shard first", () => {
    const { hub, join } = setup();
    const players = Array.from({ length: LIMITS.publicRoomSize + 1 }, (_, i) => join(`11.0.0.${i}`));
    for (const p of players) p.send({ t: "join", how: "everybody", ...me });
    hub.disconnect(players[0].id);
    join("11.1.1.1").send({ t: "join", how: "everybody", ...me });
    expect(hub.shardSizes()).toEqual([LIMITS.publicRoomSize, 1]);
  });
});

describe("validation", () => {
  it("clamps positions to the world and keeps known rides only", () => {
    const { hub, join } = setup();
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    a.send({ t: "s", x: 1e9, y: -1e9, z: -5000, h: 100, v: 99999, a: "ride", r: "atv", p: "#ABCDEF" });
    hub.tick();
    const s = last(b.conn, "w")!.s.find((p) => p.id === a.id)!;
    expect(s.x).toBe(2100);
    expect(s.y).toBe(-80);
    expect(s.z).toBe(-2100);
    expect(Math.abs(s.h)).toBeLessThanOrEqual(Math.PI);
    expect(s.v).toBe(400);
    expect(s.p).toBe("#abcdef");
  });

  it("drops unknown fields, unknown rides, unknown emotes, NaN and junk", () => {
    const { hub, join } = setup();
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    const before = b.conn.got.length;
    for (const bad of [
      { ...state(), userId: "x" },
      { ...state(), r: "deathstar" },
      { ...state(), p: "red" },
      { t: "e", e: "rude" },
      { t: "q", q: "made-up" },
      { t: "s", x: "1", y: 0, z: 0, h: 0, v: 0, a: "walk", r: "foot", p: "#000000" },
      "{not json",
      "x".repeat(5000),
      { t: "hack" },
    ])
      a.send(bad);
    a.send('{"t":"s","x":NaN}');
    hub.tick();
    expect(b.conn.got.slice(before).filter((m) => m.t !== "w")).toEqual([]);
  });

  it("refuses a nickname that breaks the rules", () => {
    const { join } = setup();
    const a = join();
    a.send({ t: "join", how: "new", ...me, name: "call 555 123 4567" });
    expect(last(a.conn, "no")!.code).toBe("name");
    expect(last(a.conn, "hi")).toBeUndefined();
  });

  it("validates quick chat ids and relays known ones", () => {
    const { join } = setup();
    const a = join();
    a.send({ t: "join", how: "everybody", ...me });
    a.send({ t: "q", q: "nope" });
    expect(last(a.conn, "q")).toBeUndefined();
    a.send({ t: "q", q: "race" });
    expect(last(a.conn, "q")!.q).toBe("race");
  });
});

describe("chat", () => {
  it("allows typed chat in a PIN room, filtered", () => {
    const { join, advance } = setup({ publicFreeChat: false });
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    a.send({ t: "c", text: "Race me to the farm!" });
    expect(last(b.conn, "c")!.text).toBe("Race me to the farm!");
    advance(2000);
    a.send({ t: "c", text: "call me 555 123 4567" });
    // Blocked lines go nowhere; only the sender is told.
    expect(last(b.conn, "c")!.text).toBe("Race me to the farm!");
    expect(last(a.conn, "no")!.code).toBe("chat_blocked");
    expect(b.conn.got.some((m) => m.t === "no")).toBe(false);
  });

  it("blocks a phone number sent a few digits at a time", () => {
    const { join, advance } = setup();
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    a.send({ t: "c", text: "555" });
    advance(2000);
    a.send({ t: "c", text: "123-4" });
    expect(b.conn.got.filter((m) => m.t === "c").map((m) => (m as { text: string }).text)).toEqual(["555"]);
    expect(last(a.conn, "no")!.code).toBe("chat_blocked");
    advance(61_000);
    a.send({ t: "c", text: "I have 3 trucks" });
    expect(last(b.conn, "c")!.text).toBe("I have 3 trucks");
  });

  it("allows typed chat in public rooms by default (flag ON)", () => {
    const { join } = setup({ publicFreeChat: true });
    const a = join();
    a.send({ t: "join", how: "everybody", ...me });
    expect(last(a.conn, "hi")!.freeChat).toBe(true);
    a.send({ t: "c", text: "hello everybody" });
    expect(last(a.conn, "c")!.text).toBe("hello everybody");
  });

  it("turns typed chat off in public rooms when the flag is off; quick chat still works", () => {
    const { join, advance } = setup({ publicFreeChat: false });
    const a = join();
    a.send({ t: "join", how: "everybody", ...me });
    expect(last(a.conn, "hi")!.freeChat).toBe(false);
    a.send({ t: "c", text: "hello everybody" });
    expect(last(a.conn, "c")).toBeUndefined();
    expect(last(a.conn, "no")!.code).toBe("chat_off");
    advance(2000);
    a.send({ t: "q", q: "gg" });
    expect(last(a.conn, "q")!.q).toBe("gg");
  });

  it("masks a bad word that got past the browser", () => {
    const { join } = setup();
    const a = join();
    a.send({ t: "join", how: "new", ...me });
    const rot = (s: string) => s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
    a.send({ t: "c", text: `this is ${rot("fuvg")} fun` });
    const text = last(a.conn, "c")!.text;
    expect(text).toMatch(/^this is \*+ fun$/);
  });
});

describe("bumps", () => {
  function pair() {
    const ctx = setup();
    const a = ctx.join("1.0.0.1"), b = ctx.join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    return { ...ctx, a, b };
  }

  it("relays a nearby bump to the other player only, clamped", () => {
    const { a, b, advance } = pair();
    a.send(state(0, 0));
    advance(100);
    b.send(state(2, 0));
    a.send({ t: "b", to: b.id, dx: 30, dz: 40, s: 50 });
    const bump = last(b.conn, "b")!;
    expect(bump).toEqual({ t: "b", from: a.id, dx: 0.6, dz: 0.8, s: 1 });
    expect(last(a.conn, "b")).toBeUndefined();
  });

  it("ignores a bump from far away (anti-cheat), to yourself, or to nobody", () => {
    const { a, b, advance } = pair();
    a.send(state(0, 0));
    advance(100);
    b.send(state(LIMITS.bumpRange + 5, 0));
    a.send({ t: "b", to: b.id, dx: 1, dz: 0, s: 1 });
    advance(1000);
    a.send({ t: "b", to: a.id, dx: 1, dz: 0, s: 1 });
    advance(1000);
    a.send({ t: "b", to: "zzzzzzzzzz", dx: 1, dz: 0, s: 1 });
    advance(1000);
    a.send({ t: "b", to: b.id, dx: 0, dz: 0, s: 1 });
    expect(last(b.conn, "b")).toBeUndefined();
  });

  it("rate-limits bumps", () => {
    const { a, b, advance } = pair();
    a.send(state(0, 0));
    advance(100);
    b.send(state(1, 0));
    for (let i = 0; i < 5; i++) a.send({ t: "b", to: b.id, dx: 1, dz: 0, s: 0.5 });
    expect(b.conn.got.filter((m) => m.t === "b")).toHaveLength(1);
  });
});

describe("privacy on the wire", () => {
  it("never sends anything but the public fields", () => {
    const { hub, join, advance } = setup();
    const a = join("203.0.113.9"), b = join("198.51.100.7");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me, name: "Happy Otter 7" });
    a.send(state(1, 1));
    advance(200);
    b.send(state(2, 2));
    a.send({ t: "e", e: "wave" });
    a.send({ t: "h" });
    a.send({ t: "c", text: "hi" });
    a.send({ t: "b", to: b.id, dx: 1, dz: 0, s: 0.4 });
    hub.tick();
    hub.disconnect(b.id);
    const allowed = new Set(["t", "id", "room", "pin", "freeChat", "name", "players", "p", "r", "s", "x", "y", "z", "h", "v", "a", "e", "text", "q", "from", "dx", "dz", "code"]);
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) return value.forEach(walk);
      if (value && typeof value === "object")
        for (const [k, v] of Object.entries(value)) {
          expect(allowed.has(k), `field ${k}`).toBe(true);
          walk(v);
        }
    };
    for (const raw of [...a.conn.raw, ...b.conn.raw]) {
      expect(raw).not.toMatch(/203\.0\.113|198\.51\.100|userId|email|user/i);
      walk(JSON.parse(raw));
    }
  });

  it("makes random 10-character player ids", () => {
    const ids = new Set(Array.from({ length: 200 }, randomPlayerId));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]{10}$/);
  });
});
