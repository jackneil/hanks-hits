// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PlayHub, randomPlayerId, type Conn } from "../multiplayer/server/hub";
import { LIMITS, parseClientMessage, type ServerMessage } from "../multiplayer/protocol";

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

  it("past the server-wide wrong-PIN limit, every PIN join waits in one slow line; friends still get in", () => {
    const { hub, join, advance } = setup({ limits: { pinFailuresGlobalPerWindow: 3 } });
    const host = join("7.7.7.7");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const wrong = pin === "111111" ? "222222" : "111111";
    for (let i = 0; i < 3; i++) join(`7.0.0.${i}`).send({ t: "join", how: "pin", pin: wrong, ...me });
    // Fresh addresses are no longer exempt: nobody gets an instant answer.
    const guesser = join("7.1.1.1");
    guesser.send({ t: "join", how: "pin", pin: wrong, ...me });
    const friend = join("7.9.9.9");
    friend.send({ t: "join", how: "pin", pin, ...me });
    expect(guesser.conn.got).toEqual([]);
    expect(friend.conn.got).toEqual([]);
    // Neither address has missed lately: both wait in the fast line.
    expect(hub.stats()).toMatchObject({ pinQueue: 0, pinFastQueue: 2 });
    // One waiting join per address.
    const twin = join("7.1.1.1");
    twin.send({ t: "join", how: "pin", pin: wrong, ...me });
    expect(last(twin.conn, "no")!.code).toBe("slow");
    // After the wait, checked in order.
    advance(LIMITS.pinSlowMs);
    hub.tick();
    expect(last(guesser.conn, "no")!.code).toBe("bad_pin");
    expect(last(friend.conn, "hi")!.pin).toBe(pin);
    // An address that just missed goes to the slow line next time.
    const again = join("7.1.1.1");
    again.send({ t: "join", how: "pin", pin: wrong, ...me });
    expect(hub.stats()).toMatchObject({ pinQueue: 1, pinFastQueue: 0 });
  });

  it("a flooded PIN line does not lock out friends or players coming back", () => {
    const { hub, join, advance } = setup({ limits: { pinFailuresGlobalPerWindow: 200 } });
    const host = join("100.0.0.1");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const friend = join("100.0.0.2");
    friend.send({ t: "join", how: "pin", pin, ...me });
    const back = last(friend.conn, "hi")!.back!;
    const wrong = (n: number) => String(n).padStart(6, "0") === pin ? "999999" : String(n).padStart(6, "0");
    // 130 guessing addresses each miss once, then 70 more misses trip the server-wide limit.
    let n = 0;
    const attackers = Array.from({ length: 130 }, (_, i) => join(`20.0.${i >> 8}.${i & 255}`));
    for (const a of attackers) a.send({ t: "join", how: "pin", pin: wrong(n++), ...me });
    for (let ip = 0; ip < 10; ip++) for (let k = 0; k < 7; k++) join(`10.0.0.${ip}`).send({ t: "join", how: "pin", pin: wrong(n++), ...me });
    // Now they keep the slow line full.
    for (const a of attackers) a.send({ t: "join", how: "pin", pin: wrong(n++), ...me });
    advance(LIMITS.pinSlowMs); hub.tick();
    let friendsIn = 0;
    for (let sec = 0; sec < 120; sec++) {
      for (const a of attackers) a.send({ t: "join", how: "pin", pin: wrong(n++), ...me });
      expect(hub.stats().pinQueue).toBeGreaterThan(100);
      if (sec % 20 === 0) {
        // A new friend typing the right PIN, from a fresh address.
        const f = join(`30.0.0.${sec}`);
        f.send({ t: "join", how: "pin", pin, ...me });
        for (let k = 0; k < 60; k++) { advance(100); hub.tick(); }
        if (last(f.conn, "hi")) friendsIn++;
        sec += 6;
      } else { advance(1000); hub.tick(); }
    }
    expect(friendsIn).toBe(6);
    // A player coming back with their key skips the line entirely.
    hub.disconnect(friend.id);
    const returning = join("100.0.0.2");
    returning.send({ t: "join", how: "pin", pin, back, ...me });
    expect(last(returning.conn, "hi")!.pin).toBe(pin);
  });

  it("many addresses guessing at once get about one check a second past the limit", () => {
    // Scaled down to run fast: 300 addresses, a 1-minute window, a limit of 50.
    const limits = { windowMs: 60_000, pinFailuresGlobalPerWindow: 50 };
    const { hub, join, advance } = setup({ limits });
    let next = 100000;
    const sockets = Array.from({ length: 300 }, (_, ip) => join(`10.0.${ip >> 8}.${ip & 255}`));
    for (let t = 0; t < limits.windowMs; t += 1000) {
      for (const s of sockets) s.send({ t: "join", how: "pin", pin: String(next++), ...me });
      advance(1000);
      hub.tick();
    }
    const guesses = sockets.reduce((sum, s) => sum + s.conn.got.filter((m) => m.t === "no" && m.code === "bad_pin").length, 0);
    // About 1 a second in the slow line, plus 2 a second for fresh addresses' first try.
    expect(guesses).toBeLessThanOrEqual(limits.pinFailuresGlobalPerWindow + (3 * limits.windowMs) / 1000 + 2);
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

  it("blocks a phone number sent a few digits at a time, in digits or words", () => {
    for (const lines of [["call 555", "then 123", "then 4567"], ["five five five", "one two three four"], ["555 12", "and 34", "and 56"]]) {
      const { join, advance } = setup();
      const a = join("1.0.0.1"), b = join("1.0.0.2");
      a.send({ t: "join", how: "new", ...me });
      b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
      for (const text of lines) {
        a.send({ t: "c", text });
        advance(2000);
      }
      const heard = b.conn.got.filter((m) => m.t === "c").map((m) => (m as { text: string }).text);
      const digits = heard.join(" ").replace(/five|one|two|three|four/g, "1").replace(/\D/g, "");
      expect(digits.length, lines.join(" / ")).toBeLessThan(7);
      expect(last(a.conn, "no")!.code).toBe("chat_blocked");
    }
  });

  it("lets numbers through again after a few minutes", () => {
    const { join, advance } = setup();
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    a.send({ t: "c", text: "I got 1500 coins" });
    advance(2000);
    a.send({ t: "c", text: "now 2500!" });
    expect(last(a.conn, "no")!.code).toBe("chat_blocked");
    advance(3 * 60_000 + 1);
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
    a.send(state(-1, 0));
    advance(100);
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
    a.send(state(-1, 0));
    advance(100);
    a.send(state(0, 0));
    advance(100);
    b.send(state(1, 0));
    for (let i = 0; i < 5; i++) a.send({ t: "b", to: b.id, dx: 1, dz: 0, s: 0.5 });
    expect(b.conn.got.filter((m) => m.t === "b")).toHaveLength(1);
  });
});

describe("bumps, anti-cheat", () => {
  it("ignores a bump right after teleporting next to someone", () => {
    const ctx = setup();
    const a = ctx.join("1.0.0.1"), b = ctx.join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    b.send(state(1000, 1000));
    a.send(state(-2000, -2000));
    ctx.advance(100);
    a.send(state(1000.5, 1000));
    a.send({ t: "b", to: b.id, dx: 1, dz: 0, s: 1 });
    expect(last(b.conn, "b")).toBeUndefined();
  });

  it("bumps one player at most every 1.5 s, from everyone together", () => {
    const ctx = setup();
    const host = ctx.join("1.0.0.1");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const others = [ctx.join("1.0.0.2"), ctx.join("1.0.0.3"), ctx.join("1.0.0.4")];
    for (const o of others) o.send({ t: "join", how: "pin", pin, ...me });
    host.send(state(0, 0));
    for (const o of others) o.send(state(1, 0));
    ctx.advance(100);
    for (const o of others) o.send(state(1, 0.5));
    for (const o of others) o.send({ t: "b", to: host.id, dx: 1, dz: 0, s: 1 });
    expect(host.conn.got.filter((m) => m.t === "b")).toHaveLength(1);
    ctx.advance(LIMITS.bumpTargetMs);
    for (const o of others) o.send(state(1, 0));
    others[1].send({ t: "b", to: host.id, dx: 1, dz: 0, s: 1 });
    expect(host.conn.got.filter((m) => m.t === "b")).toHaveLength(2);
  });
});

describe("hidden players", () => {
  it("a hidden player sees no one, and their chat, horn and bumps go nowhere", () => {
    const ctx = setup();
    const a = ctx.join("1.0.0.1"), b = ctx.join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    a.send(state(0, 0));
    b.send({ ...state(1, 0), a: "hidden" });
    ctx.hub.tick();
    const seen = b.conn.got.filter((m) => m.t === "w").flatMap((m) => (m as { s: { id: string }[] }).s.map((p) => p.id));
    expect(seen).not.toContain(a.id);
    ctx.advance(2000);
    b.send({ t: "c", text: "hello" });
    b.send({ t: "h" });
    b.send({ t: "q", q: "hi" });
    b.send({ t: "b", to: a.id, dx: 1, dz: 0, s: 1 });
    expect(a.conn.got.some((m) => ["c", "h", "q", "b"].includes(m.t))).toBe(false);
    // Back in the world: they get everyone's pose again.
    ctx.advance(100);
    b.send(state(1, 0));
    ctx.hub.tick();
    const after = b.conn.got.filter((m) => m.t === "w").flatMap((m) => (m as { s: { id: string }[] }).s.map((p) => p.id));
    expect(after).toContain(a.id);
  });
});

describe("snapshots", () => {
  it("sends only poses that changed, and a newcomer gets everyone", () => {
    const ctx = setup();
    const a = ctx.join("1.0.0.1"), b = ctx.join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    const pin = last(a.conn, "hi")!.pin!;
    b.send({ t: "join", how: "pin", pin, ...me });
    a.send(state(0, 0));
    b.send(state(5, 0));
    ctx.hub.tick();
    const count = () => b.conn.got.filter((m) => m.t === "w").length;
    const before = count();
    ctx.advance(100);
    a.send(state(0.01, 0)); // under 5 cm: not a change
    b.send(state(5, 0));
    ctx.hub.tick();
    expect(count()).toBe(before);
    ctx.advance(100);
    a.send(state(1, 0));
    ctx.hub.tick();
    const lastW = last(b.conn, "w")!;
    expect(lastW.s.map((p) => p.id)).toEqual([a.id]);
    const c = ctx.join("1.0.0.3");
    c.send({ t: "join", how: "pin", pin, ...me });
    ctx.hub.tick();
    expect(last(c.conn, "w")!.s.map((p) => p.id).sort()).toEqual([a.id, b.id].sort());
  });
});

describe("host controls (PIN games)", () => {
  function game() {
    const ctx = setup();
    const host = ctx.join("1.0.0.1");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const friend = ctx.join("1.0.0.2");
    friend.send({ t: "join", how: "pin", pin, ...me });
    return { ...ctx, host, friend, pin };
  }

  it("tells everyone who the host is", () => {
    const { host, friend } = game();
    expect(last(host.conn, "hi")!.host).toBe(host.id);
    expect(last(friend.conn, "hi")!.host).toBe(host.id);
  });

  it("the host can remove a player: the game locks and their rejoin key stops working", () => {
    const { host, friend, join, pin, hub } = game();
    const back = last(friend.conn, "hi")!.back!;
    host.send({ t: "k", to: friend.id });
    expect(last(friend.conn, "no")!.code).toBe("removed");
    expect(last(host.conn, "rm")!.id).toBe(friend.id);
    expect(hub.roomByPin(pin)).toMatchObject({ size: 1, locked: true });
    const withKey = join("1.0.0.2");
    withKey.send({ t: "join", how: "pin", pin, back, ...me });
    expect(last(withKey.conn, "no")!.code).toBe("removed");
    const withoutKey = join("5.5.5.5");
    withoutKey.send({ t: "join", how: "pin", pin, ...me });
    expect(last(withoutKey.conn, "no")!.code).toBe("locked");
  });

  it("review scenario A: a stranger who becomes stand-in host cannot remove, and the maker gets host back", () => {
    const { hub, join } = setup();
    const HOME = "100.0.0.1";
    const maker = join(HOME);
    maker.send({ t: "join", how: "new", ...me });
    const hi = last(maker.conn, "hi")!;
    const pin = hi.pin!, makerBack = hi.back!;
    const stranger = join("66.6.6.6");
    stranger.send({ t: "join", how: "pin", pin, ...me });
    const sibling = join(HOME);
    sibling.send({ t: "join", how: "pin", pin, ...me });
    const siblingBack = last(sibling.conn, "hi")!.back!;
    // A forged key gets nothing special.
    const forger = join("77.7.7.7");
    forger.send({ t: "join", how: "pin", pin, back: "AAAAAAAAAAAAAAAA", ...me });
    expect(hub.roomByPin(pin)!.host).toBe(maker.id);
    hub.disconnect(forger.id);
    // The hourly refresh drops the maker: the stranger stands in.
    hub.disconnect(maker.id);
    expect(hub.roomByPin(pin)!.host).toBe(stranger.id);
    stranger.send({ t: "k", to: sibling.id });
    expect(sibling.conn.got.some((m) => m.t === "no" && m.code === "removed")).toBe(false);
    stranger.send({ t: "l", on: true }); // locking is allowed
    expect(hub.roomByPin(pin)!.locked).toBe(true);
    // The maker comes back with their key: in, and host again.
    const back = join(HOME);
    back.send({ t: "join", how: "pin", pin, back: makerBack, ...me });
    expect(last(back.conn, "hi")!.host).toBe(back.id);
    expect(hub.roomByPin(pin)!.host).toBe(back.id);
    // The sibling's own reconnect works too.
    hub.disconnect(sibling.id);
    const sib = join(HOME);
    sib.send({ t: "join", how: "pin", pin, back: siblingBack, ...me });
    expect(last(sib.conn, "hi")!.pin).toBe(pin);
  });

  it("tells a stand-in host they cannot remove yet, then that they can", () => {
    const { hub, join, advance } = setup();
    const maker = join("1.0.0.1");
    maker.send({ t: "join", how: "new", ...me });
    expect(last(maker.conn, "hi")!.remove).toBe(true);
    const pin = last(maker.conn, "hi")!.pin!;
    const a = join("2.0.0.1");
    a.send({ t: "join", how: "pin", pin, ...me });
    hub.disconnect(maker.id);
    expect(last(a.conn, "room")).toMatchObject({ host: a.id, remove: false });
    advance(LIMITS.makerGraceMs + 1);
    hub.tick();
    expect(last(a.conn, "room")).toMatchObject({ host: a.id, remove: true });
  });

  it("a stand-in host can remove after the grace period, but never the maker", () => {
    const { hub, join, advance } = setup();
    const maker = join("1.0.0.1");
    maker.send({ t: "join", how: "new", ...me });
    const { pin, back: makerBack } = last(maker.conn, "hi")!;
    const a = join("2.0.0.1"), b = join("3.0.0.1");
    a.send({ t: "join", how: "pin", pin, ...me });
    b.send({ t: "join", how: "pin", pin, ...me });
    hub.disconnect(maker.id);
    advance(LIMITS.makerGraceMs + 1);
    a.send({ t: "k", to: b.id });
    expect(last(b.conn, "no")!.code).toBe("removed");
    const returned = join("1.0.0.1");
    returned.send({ t: "join", how: "pin", pin: pin!, back: makerBack!, ...me });
    expect(last(returned.conn, "hi")!.host).toBe(returned.id);
    // Even if host passed to a stand-in again, the maker cannot be removed.
    a.send({ t: "k", to: returned.id });
    expect(returned.conn.got.some((m) => m.t === "no")).toBe(false);
  });

  it("review scenario B: removing one player does not lock out others on the same address", () => {
    const { hub, join } = setup();
    const host = join("1.2.3.4");
    host.send({ t: "join", how: "new", ...me });
    const pin = last(host.conn, "hi")!.pin!;
    const friendA = join("50.0.0.1");
    friendA.send({ t: "join", how: "pin", pin, ...me });
    const backA = last(friendA.conn, "hi")!.back!;
    const friendB = join("50.0.0.1");
    friendB.send({ t: "join", how: "pin", pin, ...me });
    host.send({ t: "k", to: friendB.id });
    hub.disconnect(friendA.id);
    const again = join("50.0.0.1");
    again.send({ t: "join", how: "pin", pin, back: backA, ...me });
    expect(last(again.conn, "hi")!.pin).toBe(pin);
  });

  it("only the host can remove or lock", () => {
    const { host, friend, hub, pin } = game();
    friend.send({ t: "k", to: host.id });
    friend.send({ t: "l", on: true });
    expect(hub.roomByPin(pin)).toMatchObject({ size: 2, locked: false });
  });

  it("a locked game takes no new players, but a dropped player comes back", () => {
    const { host, friend, join, pin, hub } = game();
    const back = last(friend.conn, "hi")!.back!;
    host.send({ t: "l", on: true });
    expect(last(friend.conn, "room")).toEqual({ t: "room", host: host.id, locked: true, remove: true });
    const stranger = join("9.9.9.9");
    stranger.send({ t: "join", how: "pin", pin, ...me });
    expect(last(stranger.conn, "no")!.code).toBe("locked");
    hub.disconnect(friend.id);
    const returning = join("1.0.0.2");
    returning.send({ t: "join", how: "pin", pin, back, ...me });
    expect(last(returning.conn, "hi")!.pin).toBe(pin);
    host.send({ t: "l", on: false });
    stranger.send({ t: "join", how: "pin", pin, ...me });
    expect(last(stranger.conn, "hi")!.pin).toBe(pin);
  });

  it("the maker is host again after a reconnect", () => {
    const { host, friend, join, pin, hub } = game();
    const back = last(host.conn, "hi")!.back!;
    hub.disconnect(host.id);
    expect(last(friend.conn, "room")!.host).toBe(friend.id);
    const again = join("1.0.0.1");
    again.send({ t: "join", how: "pin", pin, back, ...me });
    expect(last(again.conn, "hi")!.host).toBe(again.id);
    expect(last(friend.conn, "room")!.host).toBe(again.id);
  });

  it("limits the PIN games one address keeps open", () => {
    const { join, advance } = setup({ limits: { roomsPerIpLive: 2, roomsPerIpPerWindow: 50 } });
    const made = [0, 1, 2].map(() => {
      const s = join("4.4.4.4");
      s.send({ t: "join", how: "new", ...me });
      advance(1000);
      return s;
    });
    expect(last(made[2].conn, "no")!.code).toBe("slow");
  });
});

describe("idle and old sockets", () => {
  it("closes a socket that never joins, one that goes quiet, and every socket after about an hour", () => {
    const { hub, join, advance } = setup();
    const lurker = join("1.0.0.1");
    const quiet = join("1.0.0.2");
    quiet.send({ t: "join", how: "everybody", ...me });
    const busy = join("1.0.0.3");
    busy.send({ t: "join", how: "everybody", ...me });
    advance(LIMITS.joinTimeoutMs + 1);
    hub.tick();
    expect(lurker.conn.closed?.code).toBe(1008);
    expect(quiet.conn.closed).toBeNull();
    for (let t = 0; t < LIMITS.idleMs + 1000; t += 5000) {
      advance(5000);
      busy.send(state(t / 1000, 0));
      hub.tick();
    }
    expect(quiet.conn.closed?.code).toBe(4000);
    expect(busy.conn.closed).toBeNull();
    for (let t = 0; t < LIMITS.socketLifeMs * 1.2; t += 10_000) {
      advance(10_000);
      busy.send(state(t / 1000, 1));
      hub.tick();
    }
    expect(busy.conn.closed?.code).toBe(4000);
  });
});

describe("chat strikes", () => {
  it("three blocked lines in five minutes pause typed chat for ten; quick chat still works", () => {
    const { join, advance } = setup();
    const a = join("1.0.0.1"), b = join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    for (const text of ["what is your address", "send me a pic", "are u alone"]) {
      a.send({ t: "c", text });
      advance(2000);
    }
    expect(last(a.conn, "no")!.code).toBe("chat_paused");
    a.send({ t: "c", text: "hello friend" });
    expect(last(a.conn, "no")!.code).toBe("chat_paused");
    expect(b.conn.got.some((m) => m.t === "c")).toBe(false);
    advance(2000);
    a.send({ t: "q", q: "hi" });
    expect(last(b.conn, "q")!.q).toBe("hi");
    advance(LIMITS.chatPauseMs);
    a.send({ t: "c", text: "hello friend" });
    expect(last(b.conn, "c")!.text).toBe("hello friend");
  });

  it("a second pause takes a player out of Play with everybody for a while", () => {
    const { join, advance } = setup();
    const kid = join("1.0.0.1"), bad = join("2.2.2.2");
    kid.send({ t: "join", how: "everybody", ...me });
    bad.send({ t: "join", how: "everybody", ...me });
    for (let round = 0; round < 2; round++) {
      for (let i = 0; i < 3; i++) {
        bad.send({ t: "c", text: "whats your snap" });
        advance(2000);
      }
      advance(LIMITS.chatPauseMs);
    }
    expect(last(bad.conn, "no")!.code).toBe("removed");
    expect(last(kid.conn, "rm")!.id).toBe(bad.id);
    const again = join("2.2.2.2");
    again.send({ t: "join", how: "everybody", ...me });
    expect(last(again.conn, "no")!.code).toBe("removed");
  });
});

describe("shared parked rides", () => {
  const entry = (k: string, x: number, extra: Record<string, unknown> = {}) => ({ k, r: "teslay", p: "#AABBCC", x, y: 2, z: 5, h: 0.5, ...extra });
  function room() {
    const ctx = setup();
    const a = ctx.join("1.0.0.1"), b = ctx.join("1.0.0.2");
    a.send({ t: "join", how: "new", ...me });
    b.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    // Both have had their first full update (a newcomer gets fleets with it).
    a.send(state(0, 0));
    ctx.hub.tick();
    return { ...ctx, a, b };
  }
  const synced = (c: { got: ServerMessage[] }) => c.got.flatMap((m) => (m.t === "Y" ? m.f : []));

  it("relays a player's parked rides to the room, and only when they change", () => {
    const { a, b, advance } = room();
    a.send({ t: "f", f: [entry("1", 40, { m: "deere-8r" }), entry("2", 10, { t: 1 })] });
    const f = last(b.conn, "F")!;
    expect(f.id).toBe(a.id);
    expect(f.f[0]).toMatchObject({ k: "1", x: 40, p: "#aabbcc", m: "deere-8r" });
    expect(f.f[1]).toMatchObject({ k: "2", t: 1 });
    expect(last(a.conn, "F")).toBeUndefined();
    advance(LIMITS.fleetMs);
    a.send({ t: "f", f: [entry("1", 40, { m: "deere-8r" }), entry("2", 10, { t: 1 })] });
    expect(b.conn.got.filter((m) => m.t === "F")).toHaveLength(1);
  });

  it("keeps only rides near their owner (a towed one right behind), none before a pose", () => {
    const { a, b, advance, join } = room();
    a.send({ t: "f", f: [entry("1", 99999), entry("2", LIMITS.fleetReach - 5), entry("3", LIMITS.towReach + 5, { t: 1 }), entry("4", 3, { t: 1 })] });
    expect(last(b.conn, "F")!.f.map((e) => e.k)).toEqual(["2", "4"]);
    const c = join("1.0.0.9");
    c.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    advance(LIMITS.fleetMs);
    c.send({ t: "f", f: [entry("1", 0)] });
    expect(b.conn.got.filter((m) => m.t === "F" && m.id === c.id)).toHaveLength(0);
  });

  it("refuses too many, repeated keys, bad types and junk", () => {
    const { a, b, advance } = room();
    const many = Array.from({ length: LIMITS.fleetShared + 1 }, (_, i) => entry(String(i), i));
    for (const f of [many, [entry("1", 0), entry("1", 5)], [entry("1", 0, { r: "Death Star" })], [entry("1", 0, { userId: "x" })], [entry("1", 0, { t: 2 })]]) {
      advance(LIMITS.fleetMs);
      a.send({ t: "f", f });
    }
    expect(b.conn.got.some((m) => m.t === "F")).toBe(false);
  });

  it("rate-limits fleet updates", () => {
    const { a, b } = room();
    for (let i = 0; i < 5; i++) a.send({ t: "f", f: [entry("1", i * 10)] });
    expect(b.conn.got.filter((m) => m.t === "F")).toHaveLength(1);
  });

  it("a newcomer gets everyone's parked rides; a hidden player gets none", () => {
    const { a, b, join, hub, advance } = room();
    a.send({ t: "f", f: [entry("1", 10)] });
    const c = join("1.0.0.3");
    c.send({ t: "join", how: "pin", pin: last(a.conn, "hi")!.pin!, ...me });
    hub.tick();
    // One catch-up frame with everything.
    expect(synced(c.conn)).toMatchObject([{ id: a.id, f: [{ k: "1" }] }]);
    b.send({ ...state(0, 0), a: "hidden" });
    hub.tick();
    const before = b.conn.got.filter((m) => m.t === "F").length;
    advance(LIMITS.fleetMs);
    a.send({ t: "f", f: [entry("1", 20)] });
    expect(b.conn.got.filter((m) => m.t === "F")).toHaveLength(before);
  });

  it("relays the store model of the ride you are on", () => {
    const { a, b, hub, advance } = room();
    advance(200);
    a.send({ ...state(0, 0), a: "ride", r: "tractor", m: "deere-8r" });
    hub.tick();
    expect(last(b.conn, "w")!.s.find((p) => p.id === a.id)).toMatchObject({ r: "tractor", m: "deere-8r" });
    a.send({ ...state(0, 0), m: "Bad Model!" });
    expect(parseClientMessage(JSON.stringify({ ...state(0, 0), m: "Bad Model!" }))).toBeNull();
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
    const allowed = new Set(["t", "id", "room", "pin", "freeChat", "name", "players", "p", "r", "s", "x", "y", "z", "h", "v", "a", "e", "text", "q", "from", "dx", "dz", "code", "host", "locked", "back", "remove", "f", "k", "m", "t", "c", "g"]);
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
