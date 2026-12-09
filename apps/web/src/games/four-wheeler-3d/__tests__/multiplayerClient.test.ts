import { afterEach, describe, expect, it } from "vitest";
import { DELAY_MS, SnapshotBuffer } from "../multiplayer/interpolation";
import { bumpImpulse, MAX_FOOT_SHOVE, MAX_RIDE_SHOVE, STUMBLE_MS, stumblePose, touching } from "../multiplayer/bump";
import {
  ALL_FIRE_WEAPONS,
  DO_NOT_SHOOT,
  guardFire,
  remoteTargets,
  setFireHint,
  shotWouldHitPlayer,
} from "../multiplayer/fireGuard";
import { WEAPONS, impactRule } from "../lib/armyWeapons";
import { RIDE_TYPES, isRideType, parseClientMessage } from "../multiplayer/protocol";
import { VEHICLE_IDS } from "../lib/vehicles";
import { AIR_VEHICLES, OFFERS, WATER_VEHICLES, isTrailer } from "../lib/catalog";
import { MILITARY_TYPES } from "../lib/armyCatalog";
import { handleServerMessage, stopMultiplayer, toggleMute, useMultiplayerStore } from "../multiplayer/session";

afterEach(() => {
  remoteTargets.clear();
  setFireHint(() => {});
  stopMultiplayer();
});

describe("smooth remote players", () => {
  const sample = (at: number, x: number, h = 0) => ({ at, x, y: 0, z: 0, h, v: 5, a: "walk" as const });

  it("draws a little in the past, between two snapshots", () => {
    const b = new SnapshotBuffer();
    b.push(sample(1000, 0));
    b.push(sample(1100, 10));
    expect(b.sample(1050 + DELAY_MS)!.x).toBeCloseTo(5);
    expect(b.sample(1000 + DELAY_MS)!.x).toBeCloseTo(0);
  });

  it("turns the short way round", () => {
    const b = new SnapshotBuffer();
    b.push(sample(0, 0, 3.0));
    b.push(sample(100, 0, -3.0));
    const h = b.sample(50 + DELAY_MS)!.h;
    expect(Math.abs(h)).toBeGreaterThan(3.0);
  });

  it("holds the newest pose instead of guessing, and snaps a teleport", () => {
    const b = new SnapshotBuffer();
    b.push(sample(0, 0));
    b.push(sample(100, 1));
    expect(b.sample(10_000)!.x).toBe(1);
    b.push(sample(200, 500));
    expect(b.size).toBe(1);
    expect(b.sample(250 + DELAY_MS)!.x).toBe(500);
  });

  it("ignores out-of-order snapshots", () => {
    const b = new SnapshotBuffer();
    b.push(sample(100, 1));
    b.push(sample(50, 99));
    expect(b.size).toBe(1);
  });
});

describe("bumps are cartoony and harmless", () => {
  it("a stumble tips over, sits a beat, and pops back up", () => {
    const s = { startedAt: 0, strength: 1 };
    expect(stumblePose(s, 100).phase).toBe("fall");
    expect(stumblePose(s, 500)).toMatchObject({ phase: "down", stars: true });
    expect(stumblePose(s, 500).tilt).toBeLessThanOrEqual(1.4);
    expect(stumblePose(s, 1200).phase).toBe("up");
    expect(stumblePose(s, STUMBLE_MS)).toEqual({ active: false, tilt: 0, stars: false, phase: "done" });
    expect(stumblePose(null, 0).active).toBe(false);
  });

  it("shoves gently and never past the caps, whatever the server says", () => {
    const foot = bumpImpulse("foot", { dx: 3, dz: 4, s: 999 })!;
    expect(Math.hypot(foot.x, foot.z)).toBeCloseTo(MAX_FOOT_SHOVE);
    const ride = bumpImpulse("vehicle", { dx: 1, dz: 0, s: 999 })!;
    expect(Math.hypot(ride.x, ride.z)).toBeCloseTo(MAX_RIDE_SHOVE);
    expect(bumpImpulse("aircraft", { dx: 1, dz: 0, s: 1 })).toBeNull();
    expect(bumpImpulse("foot", { dx: 0, dz: 0, s: 1 })).toBeNull();
  });

  it("only touching players bump", () => {
    expect(touching({ x: 0, y: 0, z: 0, radius: 1 }, { x: 1.5, y: 0, z: 0, radius: 1 })).toBe(true);
    expect(touching({ x: 0, y: 0, z: 0, radius: 1 }, { x: 5, y: 0, z: 0, radius: 1 })).toBe(false);
    expect(touching({ x: 0, y: 0, z: 0, radius: 1 }, { x: 0, y: 30, z: 0, radius: 1 })).toBe(false);
  });

  it("applies a bump from a player right next to you, and shows the Bonk", async () => {
    const { setMultiplayerHooks, localPose, remoteBuffers } = await import("../multiplayer/session");
    const { SnapshotBuffer } = await import("../multiplayer/interpolation");
    const pushes: unknown[] = [];
    setMultiplayerHooks({ applyImpulse: (i) => pushes.push(i), mode: () => "foot", remoteHorn: () => {}, hint: () => {} });
    Object.assign(localPose, { x: 0, y: 0, z: 0 });
    const near = new SnapshotBuffer();
    near.push({ at: 0, x: 2, y: 0, z: 0, h: 0, v: 5, a: "ride" });
    remoteBuffers.set("abcdefghij", near);
    const far = new SnapshotBuffer();
    far.push({ at: 0, x: 40, y: 0, z: 0, h: 0, v: 5, a: "ride" });
    remoteBuffers.set("farfarfarf", far);
    const ghost = new SnapshotBuffer();
    ghost.push({ at: 0, x: 1, y: 0, z: 0, h: 0, v: 0, a: "hidden" });
    remoteBuffers.set("hiddenhidd", ghost);

    handleServerMessage({ t: "b", from: "farfarfarf", dx: 1, dz: 0, s: 1 }, 1000);
    handleServerMessage({ t: "b", from: "hiddenhidd", dx: 1, dz: 0, s: 1 }, 1000);
    handleServerMessage({ t: "b", from: "nobodyyyyy", dx: 1, dz: 0, s: 1 }, 1000);
    expect(pushes).toHaveLength(0);

    handleServerMessage({ t: "b", from: "abcdefghij", dx: 1, dz: 0, s: 0.5 }, 1000);
    expect(pushes).toHaveLength(1);
    expect(useMultiplayerStore.getState().bonk).toMatchObject({ startedAt: 1000, onFoot: true });
    // Still seeing stars: no second shove.
    handleServerMessage({ t: "b", from: "abcdefghij", dx: 1, dz: 0, s: 0.5 }, 1500);
    expect(pushes).toHaveLength(1);
    // Muted players cannot bump you either.
    useMultiplayerStore.setState({ bonk: null });
    toggleMute("abcdefghij");
    handleServerMessage({ t: "b", from: "abcdefghij", dx: 1, dz: 0, s: 0.5 }, 5000);
    expect(pushes).toHaveLength(1);
  });
});

describe("never shoot another player", () => {
  const player = { x: 0, y: 0, z: 20, radius: 0.45, height: 1.8 };
  const muzzle = { x: 0, y: 1.4, z: 0 };

  it.each(ALL_FIRE_WEAPONS)("%s will not fire with a player in the line of fire", (weapon) => {
    expect(shotWouldHitPlayer(weapon, muzzle, { x: 0, y: 1, z: 60 }, [player])).toBe(true);
  });

  it.each(ALL_FIRE_WEAPONS)("%s still fires when nobody is in the way", (weapon) => {
    expect(shotWouldHitPlayer(weapon, muzzle, { x: 0, y: 1, z: 60 }, [{ ...player, x: 40 }])).toBe(false);
  });

  it("covers every army weapon in the game, plus the rifle, bow and foot rifle", () => {
    for (const kind of Object.keys(WEAPONS)) expect(ALL_FIRE_WEAPONS).toContain(kind);
    expect(ALL_FIRE_WEAPONS).toEqual(expect.arrayContaining(["rifle", "bow", "foot-rifle", "toy-bomb", "cannon", "jetguns", "missiles", "mg", "flak", "mortar", "howitzer"]));
  });

  it("blocks a shell that would land next to a player (the blast)", () => {
    const beside = { ...player, x: 5, z: 60 };
    expect(shotWouldHitPlayer("cannon", muzzle, { x: 0, y: 0, z: 60 }, [beside])).toBe(true);
    expect(shotWouldHitPlayer("rifle", muzzle, { x: 0, y: 0, z: 60 }, [beside])).toBe(false);
  });

  it("blocks a toy bomb that would land on a player below the plane", () => {
    const plane = { x: 0, y: 80, z: 0 };
    expect(shotWouldHitPlayer("toy-bomb", plane, { x: 0, y: 0, z: 4 }, [{ ...player, z: 0 }])).toBe(true);
    expect(shotWouldHitPlayer("toy-bomb", plane, { x: 0, y: 0, z: 4 }, [{ ...player, z: 60 }])).toBe(false);
  });

  it("blocks shooting at a ride with a player in it", () => {
    const truck = { x: 0, y: 0, z: 30, radius: 2.6, height: 3.2 };
    expect(shotWouldHitPlayer("mg", muzzle, { x: 1.5, y: 1, z: 80 }, [truck])).toBe(true);
  });

  it("tells the kid why, and does not fire", () => {
    const hints: string[] = [];
    setFireHint((t) => hints.push(t));
    remoteTargets.set("abcdefghij", player);
    expect(guardFire("rifle", muzzle, { x: 0, y: 1, z: 60 })).toBe(false);
    expect(hints).toEqual([DO_NOT_SHOOT]);
    expect(DO_NOT_SHOOT).toBe("🛑 Do not shoot other people.");
    remoteTargets.clear();
    expect(guardFire("rifle", muzzle, { x: 0, y: 1, z: 60 })).toBe(true);
  });

  it("shots in flight pass through other players", () => {
    expect(impactRule("remotePlayer")).toBe("pass");
    expect(impactRule("person")).toBe("pass");
  });

  it("has no way to say 'hit a player' on the wire", () => {
    for (const t of ["hit", "damage", "shoot", "kill", "fire"]) expect(parseClientMessage(JSON.stringify({ t, to: "abcdefghij" }))).toBeNull();
  });
});

describe("mute", () => {
  it("hides a muted player's chat, emotes and horn, and takes their lines out of the log", () => {
    let honks = 0;
    return import("../multiplayer/session").then(({ setMultiplayerHooks }) => {
      setMultiplayerHooks({ applyImpulse: () => {}, mode: () => "foot", remoteHorn: () => void honks++, hint: () => {} });
      handleServerMessage({ t: "hi", host: null, locked: false, back: null, remove: false, id: "meeeeeeeee", room: "friends", pin: "123456", freeChat: true, name: "Me", players: [{ id: "otherrrrrr", name: "Happy Otter 7", r: "foot", p: "#ffffff" }] }, 0);
      handleServerMessage({ t: "c", id: "otherrrrrr", text: "hello" }, 0);
      expect(useMultiplayerStore.getState().chat.map((c) => c.text)).toEqual(["hello"]);
      toggleMute("otherrrrrr");
      expect(useMultiplayerStore.getState().chat).toEqual([]);
      handleServerMessage({ t: "c", id: "otherrrrrr", text: "hello again" }, 0);
      handleServerMessage({ t: "e", id: "otherrrrrr", e: "wave" }, 0);
      handleServerMessage({ t: "h", id: "otherrrrrr" }, 0);
      expect(useMultiplayerStore.getState().chat).toEqual([]);
      expect(useMultiplayerStore.getState().bubbles.otherrrrrr).toBeUndefined();
      expect(honks).toBe(0);
      toggleMute("otherrrrrr");
      handleServerMessage({ t: "e", id: "otherrrrrr", e: "wave" }, 0);
      expect(useMultiplayerStore.getState().bubbles.otherrrrrr?.text).toBe("👋");
    });
  });

  it("shows a blocked line only to the sender, as a kind note", () => {
    handleServerMessage({ t: "hi", host: null, locked: false, back: null, remove: false, id: "meeeeeeeee", room: "everybody", pin: null, freeChat: true, name: "Me", players: [] }, 0);
    handleServerMessage({ t: "no", code: "chat_blocked" }, 0);
    expect(useMultiplayerStore.getState().chat.at(-1)).toMatchObject({ system: true, text: "That message isn't allowed. Keep personal stuff private! 🛡️" });
  });
});

describe("ride types on the wire", () => {
  it("knows every ride the game can put you on, and nothing else", () => {
    const rides = new Set<string>([
      ...VEHICLE_IDS,
      ...WATER_VEHICLES,
      ...AIR_VEHICLES,
      ...MILITARY_TYPES,
      ...OFFERS.filter((o) => o.kind === "vehicle").map((o) => o.rideType ?? o.key).filter((t) => !isTrailer(t)),
    ]);
    expect(new Set(RIDE_TYPES)).toEqual(rides);
    expect(isRideType("deathstar")).toBe(false);
  });
});
