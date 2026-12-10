// @vitest-environment node
/**
 * Shared cars on the server (multiplayer/server/hub.ts): seats, the driver's
 * seat handoff, doors, and the clean-up when someone leaves.
 */
import { describe, expect, it } from "vitest";
import { PlayHub, type Conn } from "../multiplayer/server/hub";
import { CAR_SEATS, DRIVER_SEAT, LIMITS, seatsFor, type ServerMessage } from "../multiplayer/protocol";
import { CAR_DOOR_TYPES, carDoorSpec } from "../lib/carDoors";

type Fake = Conn & { got: ServerMessage[] };
function fakeConn(): Fake {
  const conn: Fake = { got: [], send: (d) => void conn.got.push(JSON.parse(d)), close: () => {}, buffered: () => 0 };
  return conn;
}
const me = { name: "Speedy Moose 42", ride: "atv", paint: "#e0241f" };
const all = <T extends ServerMessage["t"]>(c: Fake, t: T) => c.got.filter((m) => m.t === t) as Extract<ServerMessage, { t: T }>[];
const last = <T extends ServerMessage["t"]>(c: Fake, t: T) => all(c, t).at(-1);
const foot = (x: number, z: number) => ({ t: "s", x, y: 2, z, h: 0, v: 0, a: "idle", r: "foot", p: "#d3c6a3" });
const truckEntry = (k: string, x = 0, z = 0) => ({ k, r: "truck", p: "#1d4e89", x, y: 2, z, h: 0 });

/** A room with the owner A (a truck parked at 0,0 under key "1") and visitor B beside it. */
function room(kind: "friends" | "everybody" = "friends", extra = 0) {
  let now = 1_000_000;
  const hub = new PlayHub({ publicFreeChat: true, now: () => now });
  const join = (ip: string) => {
    const conn = fakeConn();
    const id = hub.connect(conn, ip);
    return { id, conn, send: (msg: unknown) => hub.message(id, JSON.stringify(msg)) };
  };
  const advance = (ms = LIMITS.carMs + 1) => (now += ms);
  const A = join("1.0.0.1");
  A.send({ t: "join", how: kind === "friends" ? "new" : "everybody", ...me });
  const pin = last(A.conn, "hi")!.pin!;
  const players = [A];
  for (let i = 0; i < 1 + extra; i++) {
    const p = join(`1.0.0.${i + 2}`);
    p.send({ t: "join", ...(kind === "friends" ? { how: "pin", pin } : { how: "everybody" }), ...me });
    players.push(p);
  }
  hub.tick();
  A.send(foot(-3, 0));
  A.send({ t: "f", f: [truckEntry("1")] });
  for (const [i, p] of players.slice(1).entries()) p.send(foot(2.5, i));
  hub.tick();
  advance();
  return { hub, A, B: players[1], C: players[2], join, advance };
}

describe("the seats every ride has", () => {
  it("match the cars' seats in the game", () => {
    for (const t of CAR_DOOR_TYPES) {
      const spec = carDoorSpec(t)!;
      expect([...CAR_SEATS[t]], t).toEqual(spec.seats.map((s) => s.id));
      expect(spec.seats.find((s) => s.driver)?.id, t).toBe(DRIVER_SEAT);
    }
  });
  it("give other land rides one driver's seat, and boats, aircraft and army none", () => {
    expect(seatsFor("atv")).toEqual([DRIVER_SEAT]);
    expect(seatsFor("tractor")).toEqual([DRIVER_SEAT]);
    for (const t of ["boat", "plane", "army-tank", "foot", "trailer"]) expect(seatsFor(t), t).toEqual([]);
  });
});

describe("sitting in a friend's car", () => {
  it("seats a visitor in a passenger seat and tells everyone", () => {
    const { A, B } = room();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(last(A.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: { rl: B.id } });
    expect(last(B.conn, "C")?.s).toEqual({ rl: B.id });
  });

  it("refuses from too far, a seat the car does not have, a taken seat, and a seatless ride", () => {
    const { A, B, C, advance, hub } = room("friends", 1);
    B.send(foot(LIMITS.seatReach + 5, 0));
    hub.tick();
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(all(A.conn, "C")).toHaveLength(0);
    // Back beside it: a 2-seat Lambo has no back seat.
    B.send(foot(2, 0));
    advance(LIMITS.fleetMs);
    A.send({ t: "f", f: [{ ...truckEntry("1"), r: "lambo" }] });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(all(A.conn, "C")).toHaveLength(0);
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "fr" });
    advance();
    C.send({ t: "j", o: A.id, k: "1", s: "fr" });
    expect(last(A.conn, "C")?.s).toEqual({ fr: B.id });
    // A boat has no seats to share.
    advance(LIMITS.fleetMs);
    A.send({ t: "f", f: [{ ...truckEntry("2"), r: "boat" }] });
    advance();
    C.send({ t: "j", o: A.id, k: "2", s: DRIVER_SEAT });
    expect(all(A.conn, "C").some((m) => m.k === "2")).toBe(false);
  });

  it("gives each player one seat: sitting somewhere else frees the first", () => {
    const { A, B, advance } = room();
    advance(LIMITS.fleetMs);
    A.send({ t: "f", f: [truckEntry("1"), truckEntry("2", 0, 3)] });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    advance();
    B.send({ t: "j", o: A.id, k: "2", s: "rr" });
    const seats = all(A.conn, "C");
    expect(seats.find((m) => m.k === "1" && Object.keys(m.s).length === 0)).toBeTruthy();
    expect(last(A.conn, "C")).toMatchObject({ k: "2", s: { rr: B.id } });
  });

  it("rate-limits seat and door changes", () => {
    const { A, B } = room();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    B.send({ t: "j", o: A.id, k: "1", s: "rr" });
    expect(last(A.conn, "C")?.s).toEqual({ rl: B.id });
  });

  it("gets you up when you ask", () => {
    const { A, B, advance } = room();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: null });
    expect(last(A.conn, "C")?.s).toEqual({});
  });
});

describe("driving a friend's car", () => {
  it("friends game: anyone may take the empty driver's seat", () => {
    const { A, B } = room("friends");
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id });
  });

  it("everybody game: only when the owner said yes", () => {
    const { A, B, advance } = room("everybody");
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(all(A.conn, "C")).toHaveLength(0);
    A.send({ t: "g", k: "1", on: true });
    expect(last(B.conn, "G")).toEqual({ t: "G", id: A.id, k: ["1"], r: [] });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id });
  });

  it("never while somebody else drives, and the owner always may", () => {
    const { A, B, C, advance } = room("friends", 1);
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance();
    C.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id });
    // The owner without "take" waits too; with it, gets it back.
    advance();
    A.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id });
  });

  it("the driver's pose is the ride: a passenger's distance is checked against it", () => {
    const { A, B, C, advance, hub } = room("friends", 1);
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance();
    // B drives the truck far away; C beside the old spot can't sit in it there.
    advance(3000);
    B.send({ t: "s", x: 200, y: 2, z: 0, h: 0, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    advance();
    C.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id });
    C.send(foot(201, 2));
    hub.tick();
    advance();
    C.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: B.id, rl: C.id });
  });

  it("getting out leaves it where it stopped, for the owner's save too", () => {
    const { A, B, advance, hub } = room();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance(1000);
    B.send({ t: "s", x: 40, y: 2, z: 5, h: 1, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: null, at: { x: 40.5, y: 2, z: 5, h: 1.2 } });
    expect(last(A.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: {}, at: { x: 40.5, y: 2, z: 5, h: 1.2 } });
    // A made-up spot far from the driver is not believed: it stays where they really are.
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: null, at: { x: 900, y: 2, z: 5, h: 0 } });
    expect(last(A.conn, "C")?.at).toEqual({ x: 40, y: 2, z: 5, h: 1 });
  });

  it("the owner takes it back from anywhere: the visitor is out, the ride where it was", () => {
    const { A, B, advance, hub } = room();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance(1000);
    B.send({ t: "s", x: 30, y: 2, z: 0, h: 0.5, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    advance();
    A.send(foot(-500, 0));
    hub.tick();
    advance();
    A.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT, take: 1 });
    expect(last(B.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: { [DRIVER_SEAT]: A.id }, at: { x: 30, y: 2, z: 0, h: 0.5 } });
    // A visitor can't use "take", not even to sit in the back from farther away.
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT, take: 1 });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: A.id });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl", take: 1 });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: A.id });
  });

  it("the owner asks riders to leave (not the driver: that is Get my car back)", () => {
    const { A, B, C, advance } = room("friends", 1);
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    C.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance();
    B.send({ t: "x", k: "1" }); // not B's to ask
    expect(last(A.conn, "C")?.s).toEqual({ rl: B.id, [DRIVER_SEAT]: C.id });
    A.send({ t: "x", k: "1" });
    expect(last(A.conn, "C")?.s).toEqual({ [DRIVER_SEAT]: C.id });
  });
});

describe("leaving", () => {
  it("a driver who drops leaves the ride where it was; a rider's seat frees", () => {
    const { A, B, C, hub, advance } = room("friends", 1);
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    C.send({ t: "j", o: A.id, k: "1", s: "rl" });
    B.send({ t: "s", x: 1, y: 2, z: 1, h: 0.3, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    advance();
    hub.disconnect(B.id);
    expect(last(A.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: { rl: C.id }, at: { x: 1, y: 2, z: 1, h: 0.3 } });
    hub.disconnect(C.id);
    expect(last(A.conn, "C")?.s).toEqual({});
  });

  it("the owner leaving empties their rides (riders go on foot)", () => {
    const { A, B, C, hub } = room("friends", 1);
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    hub.disconnect(A.id);
    expect(last(B.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: {} });
    expect(last(C.conn, "C")?.s).toEqual({});
  });
});

describe("doors", () => {
  it("opens a friend's trunk for everyone, from close by only", () => {
    const { A, B, C, advance, hub } = room("friends", 1);
    B.send({ t: "d", o: A.id, k: "1", p: "trunk", v: 1 });
    expect(last(A.conn, "D")).toEqual({ t: "D", o: A.id, k: "1", p: "trunk", v: 1 });
    expect(last(C.conn, "D")).toEqual({ t: "D", o: A.id, k: "1", p: "trunk", v: 1 });
    expect(last(B.conn, "D")).toBeUndefined();
    C.send(foot(LIMITS.doorReach + 10, 0));
    hub.tick();
    advance();
    C.send({ t: "d", o: A.id, k: "1", p: "hood", v: 1 });
    expect(all(A.conn, "D")).toHaveLength(1);
    // Junk parts never pass.
    advance();
    B.send({ t: "d", o: A.id, k: "1", p: "sunroof", v: 1 });
    expect(all(A.conn, "D")).toHaveLength(1);
  });

  it("a newcomer sees the open doors and who sits where", () => {
    const { A, B, join, hub, advance } = room();
    B.send({ t: "d", o: A.id, k: "1", p: "rl", v: 1 });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    const pin = all(A.conn, "hi")[0].pin!;
    const D = join("9.9.9.9");
    D.send({ t: "join", how: "pin", pin, ...me });
    hub.tick();
    // All of it in one catch-up frame.
    const y = all(D.conn, "Y");
    expect(y).toHaveLength(1);
    expect(y[0].c).toEqual([{ o: A.id, k: "1", s: { rl: B.id }, d: ["rl"] }]);
    expect(y[0].f.map((e) => e.id)).toEqual([A.id]);
  });
});

describe("privacy", () => {
  it("car messages carry only ids, seats, doors and where a ride stopped", () => {
    const { A, B, hub, advance } = room();
    B.send({ t: "d", o: A.id, k: "1", p: "trunk", v: 1 });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: null });
    A.send({ t: "g", k: "1", on: true });
    hub.disconnect(B.id);
    const seat = /^(fl|fr|rl|rm|rr)$/;
    const allowed = new Set(["t", "o", "k", "s", "p", "v", "at", "x", "y", "z", "h", "id"]);
    for (const m of A.conn.got.filter((m) => ["C", "D", "G"].includes(m.t)))
      for (const [key, value] of Object.entries(m)) {
        expect(allowed.has(key), key).toBe(true);
        if (key === "s") for (const [sk, sv] of Object.entries(value as object)) expect(seat.test(sk) && /^[a-z0-9]{10}$/.test(String(sv))).toBe(true);
      }
  });
});

describe("review fixes", () => {
  it("everybody game: a stranger can't sit in your car until you say 'Let others ride'", () => {
    const { A, B, advance } = room("everybody");
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(all(A.conn, "C")).toHaveLength(0);
    A.send({ t: "g", k: "1", on: true, w: "ride" });
    expect(last(B.conn, "G")).toEqual({ t: "G", id: A.id, k: [], r: ["1"] });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    expect(last(A.conn, "C")?.s).toEqual({ rl: B.id });
    // Riding is not driving.
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ rl: B.id });
    // Saying no again puts them out.
    advance();
    A.send({ t: "g", k: "1", on: false, w: "ride" });
    expect(last(B.conn, "C")?.s).toEqual({});
  });

  it("switching 'Let others drive' off stops the visitor where they are", () => {
    const { A, B, advance, hub } = room("everybody");
    A.send({ t: "g", k: "1", on: true });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance(1000);
    B.send({ t: "s", x: 20, y: 2, z: 0, h: 0, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    advance();
    A.send({ t: "g", k: "1", on: false });
    expect(last(B.conn, "C")).toEqual({ t: "C", o: A.id, k: "1", s: {}, at: { x: 20, y: 2, z: 0, h: 0 } });
  });

  it("asked to leave, a rider stays out of that ride for the game", () => {
    const { A, B, advance } = room();
    B.send({ t: "j", o: A.id, k: "1", s: "rl" });
    advance();
    A.send({ t: "x", k: "1" });
    expect(last(A.conn, "C")?.s).toEqual({});
    for (const s of ["rl", "rr", DRIVER_SEAT]) {
      advance(200);
      B.send({ t: "j", o: A.id, k: "1", s });
    }
    expect(last(A.conn, "C")?.s).toEqual({});
  });

  it("the owner on their ride holds the wheel, even before their seat arrives", () => {
    const { A, B, hub, advance } = room();
    advance(200);
    A.send({ t: "s", x: 0, y: 2, z: 0, h: 0, v: 0, a: "ride", r: "truck", p: "#1d4e89", k: "1" });
    hub.tick();
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(all(A.conn, "C")).toHaveLength(0);
    // Sitting in the back of it themselves, the wheel is free.
    A.send({ t: "j", o: A.id, k: "1", s: "rl" });
    advance();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    expect(last(A.conn, "C")?.s).toEqual({ rl: A.id, [DRIVER_SEAT]: B.id });
  });

  it("a borrowed ride moves no faster than a ride can", () => {
    const { A, B, hub, advance } = room();
    B.send({ t: "j", o: A.id, k: "1", s: DRIVER_SEAT });
    advance(100);
    B.send({ t: "s", x: 2000, y: 2, z: 0, h: 0, v: 0, a: "ride", r: "truck", p: "#1d4e89" });
    hub.tick();
    const seen = last(A.conn, "w")!.s.find((p) => p.id === B.id)!;
    // Not 2 km in a blink: at most a ride's top speed since the last pose.
    expect(seen.x).toBeLessThan(60);
  });

  it("keeps a handful of cars per owner, drops cars that left their rides, and catches up in one small frame", () => {
    const { A, hub, join, advance } = room("everybody");
    // A rotates keys and opens every door it can, again and again.
    for (let r = 0; r < 20; r++) {
      advance(LIMITS.fleetMs);
      const f = Array.from({ length: 8 }, (_, i) => ({ ...truckEntry((r * 8 + i).toString(36)), x: i * 0.5 - 3 }));
      A.send({ t: "f", f });
      for (const e of f)
        for (const p of ["fl", "fr", "rl", "rr", "hood", "back"]) {
          advance();
          A.send({ t: "d", o: A.id, k: e.k, p, v: 1 });
        }
    }
    const kid = join("7.7.7.7");
    kid.send({ t: "join", how: "everybody", ...me });
    kid.conn.got.length = 0;
    hub.tick();
    const frames = kid.conn.got;
    expect(frames.length).toBeLessThanOrEqual(2);
    const y = frames.find((m) => m.t === "Y") as Extract<ServerMessage, { t: "Y" }>;
    expect(y.c.length).toBeLessThanOrEqual(LIMITS.carsPerOwner);
    // Only the 8 rides A shares now.
    expect(new Set(y.c.map((c) => c.k))).toEqual(new Set(y.f[0].f.map((e) => e.k)));
    expect(JSON.stringify(frames).length).toBeLessThan(8 * 1024);
  });

  it("a slow phone that missed a beat gets poses again, not the whole world", () => {
    let buffered = 0;
    let now = 1_000_000;
    const hub = new PlayHub({ publicFreeChat: true, now: () => now });
    const make = (ip: string) => {
      const conn: Fake = { got: [], send: (d) => void conn.got.push(JSON.parse(d)), close: () => {}, buffered: () => (ip === "2.2.2.2" ? buffered : 0) };
      const id = hub.connect(conn, ip);
      return { id, conn, send: (m: unknown) => hub.message(id, JSON.stringify(m)) };
    };
    const A = make("1.1.1.1"), slow = make("2.2.2.2");
    A.send({ t: "join", how: "everybody", ...me });
    slow.send({ t: "join", how: "everybody", ...me });
    A.send(foot(0, 0));
    A.send({ t: "f", f: [truckEntry("1")] });
    hub.tick();
    buffered = 70_000;
    now += 200;
    A.send(foot(1, 0));
    hub.tick();
    buffered = 0;
    slow.conn.got.length = 0;
    now += 200;
    hub.tick();
    expect(slow.conn.got.map((m) => m.t)).toEqual(["w"]);
  });
});
