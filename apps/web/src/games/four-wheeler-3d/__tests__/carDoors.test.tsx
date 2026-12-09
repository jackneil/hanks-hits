import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import {
  acceptDoorPress,
  CAR_DOOR_TYPES,
  carDoorInteraction,
  carDoorSpec,
  clearDoorPresses,
  DOOR_GRACE_MS,
  DOOR_SECONDS,
  doorEdge,
  doorHinge,
  doorLabel,
  isPartOpen,
  lidLabel,
  lidPart,
  NO_CAR_DOORS,
  parseCarDoorId,
  partAmount,
  partOf,
  partsOf,
  resetCarDoors,
  setPart,
  shutAll,
  SIT_LABEL,
  STOP_FIRST,
  toggleCarPart,
  type CarDoorSpec,
} from "../lib/carDoors";
import {
  clampLook,
  dragLook,
  freeSeats,
  INSIDE_PITCH_DOWN,
  INSIDE_PITCH_UP,
  INSIDE_YAW_MAX,
  inviteRider,
  isPassenger,
  myEye,
  resetCarSeats,
  ridersIn,
  ridersOut,
  seatEye,
  seatTaken,
  sitPlayer,
  snapBack,
  standPlayer,
  useCarSeats,
} from "../lib/carSeats";
import { holeBoxes } from "../components/models/CarDoorModel";
import { CarSheet, doorName } from "../components/ui/CarDoorButtons";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { rideLabel } from "../lib/rideNames";
import { contextAction } from "../lib/carry";

const ride = (id: string, type: string, x = 0, z = 0, heading = 0) =>
  ({ id, type, position: { x, y: 0, z }, heading, hitch: null, cargo: [], capacity: 1 }) as unknown as FleetVehicle;

/** The real cars: how many doors and seats each has (lib/carDoors.ts table). */
const EXPECTED: Record<string, { doors: number; seats: number; front: "hood" | "frunk"; trunk: boolean }> = {
  tesla: { doors: 2, seats: 2, front: "frunk", trunk: true },
  teslas: { doors: 2, seats: 2, front: "frunk", trunk: true },
  teslax: { doors: 2, seats: 2, front: "frunk", trunk: true },
  teslay: { doors: 2, seats: 2, front: "frunk", trunk: true },
  kingofsea: { doors: 2, seats: 2, front: "frunk", trunk: true },
  cybertruck: { doors: 4, seats: 5, front: "frunk", trunk: false },
  truck: { doors: 4, seats: 5, front: "hood", trunk: false },
  lambo: { doors: 2, seats: 2, front: "frunk", trunk: false },
  muscle: { doors: 2, seats: 5, front: "hood", trunk: true },
  semi: { doors: 2, seats: 2, front: "hood", trunk: false },
  firetruck: { doors: 4, seats: 5, front: "hood", trunk: false },
};

const spec = (type: string) => carDoorSpec(type) as CarDoorSpec;

beforeEach(() => {
  resetCarDoors();
  clearDoorPresses();
  resetCarSeats();
});

describe("every car with doors", () => {
  it("covers exactly the cars in the table", () => {
    expect([...CAR_DOOR_TYPES].sort()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))("%s has its real doors, seats, hood and interior", (type, want) => {
    const s = spec(type);
    expect(s.type).toBe(type);
    expect(s.doors).toHaveLength(want.doors);
    expect(s.seats).toHaveLength(want.seats);
    // One driver, on the driver's side, with a door of its own.
    const drivers = s.seats.filter((x) => x.driver);
    expect(drivers).toHaveLength(1);
    expect(drivers[0].x).toBeGreaterThan(0);
    expect(drivers[0].door).toBe("fl");
    // Every door lets you into a real seat on its own side.
    const ids = new Set<string>();
    for (const d of s.doors) {
      expect(ids.has(d.id)).toBe(false);
      ids.add(d.id);
      const seat = s.seats.find((x) => x.id === d.seat);
      expect(seat, `${type} ${d.id}`).toBeTruthy();
      expect(Math.sign(seat!.x)).toBe(d.side);
      expect(d.z0).toBeLessThan(d.z1);
      expect(d.bottom).toBeLessThan(d.belt);
      expect(d.belt).toBeLessThan(d.top);
      expect(d.inner).toBeLessThan(d.x);
      // Swings like a real door: about 65 to 70 degrees.
      expect((d.open * 180) / Math.PI).toBeGreaterThanOrEqual(65);
      expect((d.open * 180) / Math.PI).toBeLessThanOrEqual(70);
      expect(d.hinge).toBe("front");
    }
    // Both sides have the same doors.
    expect(s.doors.filter((d) => d.side === 1)).toHaveLength(want.doors / 2);
    // A hood (or a frunk) at the front of every one; a trunk where real.
    expect(s.hood?.kind).toBe(want.front);
    expect(!!s.trunk).toBe(want.trunk);
    if (s.trunk) expect(s.trunk.kind).toBe("trunk");
    // An interior to draw: colors, a screen and a wheel.
    expect(s.look.seat).toMatch(/^#/);
    expect(["tesla", "cyber", "portrait", "tunnel", "uconnect", "gauges"]).toContain(s.look.screen);
    expect(["yoke", "squircle", "round"]).toContain(s.look.wheel);
    expect(s.cabinHalf).toBeGreaterThan(drivers[0].x);
    // Eyes inside the cabin, under the roof.
    const eye = seatEye(s, drivers[0].id);
    expect(eye[1]).toBeLessThan(s.roofY);
    expect(eye[1]).toBeGreaterThan(drivers[0].y);
  });

  it("gives the hero cars their real look", () => {
    expect(spec("tesla").look.wheel).toBe("yoke");
    expect(spec("tesla").look.cluster).toBe("none");
    expect(spec("cybertruck").look.wheel).toBe("squircle");
    expect(spec("truck").look.screen).toBe("portrait");
    expect(spec("lambo").look.startCover).toBe(true);
  });

  it("leaves rides with no real doors alone", () => {
    for (const type of Object.keys(NO_CAR_DOORS)) expect(carDoorSpec(type), type).toBeNull();
    expect(carDoorSpec("atv")).toBeNull();
  });

  it("swings every door out from the body, never into it", () => {
    for (const type of CAR_DOOR_TYPES)
      for (const d of spec(type).doors) {
        const shut = doorEdge(d, 0),
          open = doorEdge(d, 1);
        expect(shut.x * d.side).toBeCloseTo(d.x, 5);
        expect(open.x * d.side, `${type} ${d.id}`).toBeGreaterThan(d.x + 0.5);
        expect(doorHinge(d).z).toBe(d.z1);
      }
  });

  it("cuts a hole in the body for every door and lid", () => {
    for (const type of CAR_DOOR_TYPES)
      for (const part of partsOf(spec(type))) {
        const boxes = holeBoxes(spec(type), part);
        expect(boxes.length, `${type} ${part}`).toBeGreaterThan(0);
        for (const b of boxes) for (const v of b.size) expect(v).toBeGreaterThan(0);
      }
  });
});

describe("opening and shutting", () => {
  it("opens and shuts a door over about 0.6 s", () => {
    const v = ride("c1", "truck");
    expect(DOOR_SECONDS).toBeCloseTo(0.6);
    const r = toggleCarPart(v, "fl", 0, 10);
    expect(r).toMatchObject({ ok: true, open: true });
    expect(isPartOpen("c1", "fl")).toBe(true);
    expect(partAmount("c1", "fl", 10.3)).toBeGreaterThan(0.3);
    expect(partAmount("c1", "fl", 10.3)).toBeLessThan(0.8);
    expect(partAmount("c1", "fl", 10.7)).toBe(1);
    expect(toggleCarPart(v, "fl", 0, 11)).toMatchObject({ ok: true, open: false });
    expect(partAmount("c1", "fl", 11.7)).toBe(0);
    // The other doors never moved.
    expect(isPartOpen("c1", "fr")).toBe(false);
  });

  it("opens the trunk and the hood with their own words", () => {
    expect(toggleCarPart(ride("m", "muscle"), "trunk").message).toMatch(/trunk is open/);
    expect(toggleCarPart(ride("m", "muscle"), "hood").message).toMatch(/Hood up/);
    expect(toggleCarPart(ride("t", "tesla"), "hood").message).toMatch(/frunk is open/);
    expect(lidLabel("trunk", false)).toBe("\u{1F9F3} Open Trunk");
    expect(lidLabel("frunk", true)).toBe("\u{1F9F3} Close Frunk");
    expect(lidLabel("hood", false)).toBe("\u{1F527} Open Hood");
    expect(doorLabel(false)).toBe("\u{1F6AA} Open Door");
    expect(doorLabel(true)).toBe("\u{1F6AA} Close Door");
  });

  it("will not open a door on the move", () => {
    const r = toggleCarPart(ride("c1", "lambo"), "fl", 6);
    expect(r).toMatchObject({ ok: false, message: STOP_FIRST });
    expect(STOP_FIRST).toBe("Stop first! \u{1F6D1}");
    expect(isPartOpen("c1", "fl")).toBe(false);
    // Shutting one is always fine.
    setPart("c1", "fl", true);
    expect(toggleCarPart(ride("c1", "lambo"), "fl", 6)).toMatchObject({ ok: true, open: false });
  });

  it("shuts everything at once when you drive off", () => {
    setPart("c1", "fl", true);
    setPart("c1", "hood", true);
    setPart("c2", "fl", true);
    expect(shutAll("c1")).toBe(2);
    expect(isPartOpen("c1", "fl")).toBe(false);
    expect(isPartOpen("c1", "hood")).toBe(false);
    expect(isPartOpen("c2", "fl")).toBe(true);
  });

  it("folds a double tap (E plus a tap) into one press", () => {
    expect(acceptDoorPress("cardoor:toggle|c1:fl", 1000)).toBe(true);
    expect(acceptDoorPress("cardoor:toggle|c1:fl", 1000 + DOOR_GRACE_MS - 1)).toBe(false);
    // Another door is its own press.
    expect(acceptDoorPress("cardoor:toggle|c1:fr", 1100)).toBe(true);
    expect(acceptDoorPress("cardoor:toggle|c1:fr", 1100 + DOOR_GRACE_MS)).toBe(true);
  });

  it("reads prompt ids back, even with colons in the fleet id", () => {
    expect(parseCarDoorId("cardoor:sit:vehicle:7:fl")).toEqual({ what: "sit", fleetId: "vehicle:7", part: "fl" });
    expect(parseCarDoorId("cardoor:toggle:c1:trunk")).toEqual({ what: "toggle", fleetId: "c1", part: "trunk" });
    expect(parseCarDoorId("back:toggle:c1")).toBeNull();
  });
});

describe("the prompts on foot", () => {
  const a = (v: FleetVehicle) => ({ fleet: { [v.id]: v } }) as never;

  it("says Open Door beside a shut door, and only for that door", () => {
    const s = spec("truck");
    const v = ride("t", "truck");
    const rear = s.doors.find((d) => d.id === "rr")!;
    const i = carDoorInteraction(a(v), { x: -(s.halfWidth + 0.6), z: (rear.z0 + rear.z1) / 2 }, "foot");
    expect(i).toMatchObject({ id: "cardoor:toggle:t:rr", label: doorLabel(false), kind: "cardoor" });
    // Nothing when you are not on foot, or far away.
    expect(carDoorInteraction(a(v), { x: -(s.halfWidth + 0.6), z: 0 }, "vehicle")).toBeNull();
    expect(carDoorInteraction(a(v), { x: 20, z: 0 }, "foot")).toBeNull();
  });

  it("only offers Sit Down once that door is open and its seat is free", () => {
    const s = spec("cybertruck");
    const v = ride("c", "cybertruck", 10, 5, 0.7);
    const fl = s.doors.find((d) => d.id === "fl")!;
    // A spot beside the driver's door, in the world (the ride is turned).
    const lx = s.halfWidth + 0.5,
      lz = (fl.z0 + fl.z1) / 2;
    const p = { x: 10 + lx * Math.cos(0.7) + lz * Math.sin(0.7), z: 5 - lx * Math.sin(0.7) + lz * Math.cos(0.7) };
    expect(carDoorInteraction(a(v), p, "foot")?.label).toBe(doorLabel(false));
    setPart("c", "fl", true);
    expect(carDoorInteraction(a(v), p, "foot")).toMatchObject({ id: "cardoor:sit:c:fl", label: SIT_LABEL });
    // Somebody already sits there: close the door instead.
    const taken = carDoorInteraction(a(v), p, "foot", (_id, seat) => seat === "fl");
    expect(taken?.label).toBe(doorLabel(true));
    // Another door, still shut, says Open Door, not Sit Down.
    expect(carDoorInteraction(a(v), { x: 10 - lx * Math.cos(0.7), z: 5 + lx * Math.sin(0.7) }, "foot")?.label).not.toBe(SIT_LABEL);
  });

  it("says Open Trunk at the back and Open Hood (or Frunk) at the front", () => {
    const s = spec("muscle");
    const v = ride("m", "muscle");
    expect(carDoorInteraction(a(v), { x: 0, z: s.zRear - 0.8 }, "foot")?.label).toBe(lidLabel("trunk", false));
    expect(carDoorInteraction(a(v), { x: 0, z: s.zFront + 0.8 }, "foot")?.label).toBe(lidLabel("hood", false));
    const t = spec("tesla");
    expect(carDoorInteraction(a(ride("x", "tesla")), { x: 0, z: t.zFront + 0.8 }, "foot")?.label).toBe(lidLabel("frunk", false));
    // A pickup's back is its vault (lib/backDoors.ts), not a second trunk.
    expect(partOf(spec("truck"), "trunk")).toBeNull();
    expect(lidPart(spec("truck").hood!)).toBe("hood");
  });
});

describe("seats and riders", () => {
  it("sits you in the seat behind the door, and only the driver's seat drives", () => {
    sitPlayer("t", "fl");
    expect(isPassenger("truck", "t")).toBe(false);
    sitPlayer("t", "rl");
    expect(isPassenger("truck", "t")).toBe(true);
    expect(seatTaken(useCarSeats.getState(), "t", "rl")).toBe(true);
    standPlayer();
    expect(useCarSeats.getState().player).toBeNull();
    expect(isPassenger("truck", "t")).toBe(false);
  });

  it("invites riders into every empty seat but the driver's, then says it is full", () => {
    sitPlayer("t", "fl");
    const s = spec("truck");
    const names: string[] = [];
    for (let i = 0; i < s.seats.length - 1; i++) {
      const r = inviteRider("t", "truck");
      expect(r.ok).toBe(true);
      expect(r.seat).not.toBe("fl");
      names.push(r.kind!);
    }
    // Friendly game names, never real ones.
    expect(names).toEqual(["friend", "grandpa", "grandma", "cousin"]);
    expect(freeSeats(useCarSeats.getState(), "t", s)).toHaveLength(0);
    expect(inviteRider("t", "truck")).toMatchObject({ ok: false });
    expect(ridersOut("t")).toBe(4);
    expect(ridersIn(useCarSeats.getState(), "t")).toBe(0);
  });

  it("lets the dog take a free seat once", () => {
    sitPlayer("r", "fl");
    expect(inviteRider("r", "tesla", "dog")).toMatchObject({ ok: true, kind: "dog", seat: "fr" });
    expect(inviteRider("r", "tesla", "dog").ok).toBe(false);
    // The Roadster has two seats: now it is full.
    expect(inviteRider("r", "tesla").ok).toBe(false);
  });

  it("never seats a rider in the driver's seat, even when you sit in the back", () => {
    sitPlayer("t", "rr");
    for (let i = 0; i < 6; i++) inviteRider("t", "truck");
    expect(useCarSeats.getState().riders.t.fl).toBeUndefined();
  });

  it("puts your eyes at your own seat", () => {
    sitPlayer("t", "fr");
    const eye = myEye("truck", "t")!;
    expect(eye[0]).toBeLessThan(0);
    expect(myEye("atv", "t")).toBeNull();
  });
});

describe("the inside view", () => {
  it("turns the head about 150 degrees each way and no further", () => {
    expect((INSIDE_YAW_MAX * 180) / Math.PI).toBeCloseTo(150);
    expect(clampLook(10, 0).yaw).toBe(INSIDE_YAW_MAX);
    expect(clampLook(-10, 0).yaw).toBe(-INSIDE_YAW_MAX);
    expect(clampLook(0, 5).pitch).toBe(INSIDE_PITCH_UP);
    expect(clampLook(0, -5).pitch).toBe(-INSIDE_PITCH_DOWN);
    expect(clampLook(0.3, -0.2)).toEqual({ yaw: 0.3, pitch: -0.2 });
  });

  it("drags the world: drag left to look right, and stops at the clamp", () => {
    const look = { yaw: 0, pitch: 0 };
    dragLook(look, -200, 0, 1000, 800);
    expect(look.yaw).toBeLessThan(0);
    dragLook(look, -100000, 100000, 1000, 800);
    expect(look.yaw).toBe(-INSIDE_YAW_MAX);
    expect(look.pitch).toBe(INSIDE_PITCH_UP);
  });

  it("eases back to the road only while driving and left alone", () => {
    const parked = { yaw: 1, pitch: 0.2, idle: 10 };
    snapBack(parked, 0.5, false);
    expect(parked.yaw).toBe(1);
    const moving = { yaw: 1, pitch: 0.2, idle: 0 };
    snapBack(moving, 0.5, true);
    expect(moving.yaw).toBe(1);
    const alone = { yaw: 1, pitch: 0.2, idle: 10 };
    snapBack(alone, 0.5, true);
    expect(alone.yaw).toBeLessThan(1);
    expect(alone.yaw).toBeGreaterThan(0);
  });
});

describe("the car controls while seated", () => {
  afterEach(() => {
    cleanup();
  });

  it("names the doors by their seats", () => {
    expect(["fl", "fr", "rl", "rr"].map(doorName)).toEqual(["Driver door", "Passenger door", "Back left door", "Back right door"]);
  });

  it("shows a toggle for every door, the hood and the trunk, each pressing its own part", () => {
    useFourWheeler3dStore.setState({ progress: { ...defaultProgress, adventure: createAdventureProgress() } });
    const pressed: (string | undefined)[] = [];
    const unsub = useAdventureSession.subscribe((s, old) => {
      if (s.action && s.action.id !== old.action?.id) pressed.push(`${s.action.name} ${s.action.payload}`);
    });
    sitPlayer("m1", "fl");
    render(<CarSheet rideId="m1" spec={spec("muscle")} passenger={false} stopped onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: /Open Driver door/ }));
    fireEvent.click(screen.getByRole("button", { name: /Open Passenger door/ }));
    fireEvent.click(screen.getByRole("button", { name: /Open Hood/ }));
    fireEvent.click(screen.getByRole("button", { name: /Open Trunk/ }));
    unsub();
    expect(pressed).toEqual(["cardoor:toggle m1:fl", "cardoor:toggle m1:fr", "cardoor:toggle m1:hood", "cardoor:toggle m1:trunk"]);
    expect(screen.getByRole("button", { name: /Invite a rider/ })).toBeTruthy();
  });

  it("has all four doors on a four-door, and a Frunk on a Tesla", () => {
    render(<CarSheet rideId="c" spec={spec("cybertruck")} passenger stopped={false} onClose={() => {}} />);
    for (const n of ["Driver door", "Passenger door", "Back left door", "Back right door"]) expect(screen.getByRole("button", { name: new RegExp(n) })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Open Frunk/ })).toBeTruthy();
    // A passenger can't invite people, and nobody gets in or out on the move.
    expect(screen.queryByRole("button", { name: /Invite a rider/ })).toBeNull();
    cleanup();
    setPart("t", "fl", true);
    render(<CarSheet rideId="t" spec={spec("tesla")} passenger={false} stopped onClose={() => {}} />);
    expect(screen.getByRole("button", { name: /Close Driver door/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Open Frunk/ })).toBeTruthy();
  });
});

describe("ride names", () => {
  it("calls army rides by their names, not their ids", () => {
    expect(rideLabel("army-humvee")).not.toMatch(/army-humvee/i);
    expect(rideLabel("army-humvee")).toMatch(/Humvee/);
    const a = contextAction({ kind: "heavy", name: rideLabel("army-humvee"), kg: 4000, body: 1, vehicleId: "h" }, null);
    expect(a?.label).toBe(`Try to lift ${rideLabel("army-humvee")}`);
  });
});
