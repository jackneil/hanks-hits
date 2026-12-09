/**
 * Car doors, trunks and frunks that open like real life, and the seats
 * behind them.
 *
 * Hank: "You should be able to open each door by clicking 'Open Door'. To
 * open the trunk, you have to click 'Open Trunk', and then you can go
 * inside. You can go inside of the car if you click 'Open Door', then you
 * can click 'Sit Down'. All four doors on the car, or two, or however many
 * doors there are on the car, should be able to open... they should open
 * just like they do in real life."
 *
 * One spec per car (CAR_DOOR_TYPES), read off each body's own numbers so a
 * door sits exactly where its shut lines are drawn:
 *
 *   car                       doors              front          back           seats
 *   Tesla Roadster (+ King)   2, front-hinged    frunk          trunk          2
 *   Tesla Model S / X / Y     2 (they wear the   frunk          trunk          2
 *                             Roadster's body)
 *   Tesla Cybertruck          4, front-hinged    frunk          (the vault)    5 (2 + 3)
 *   Ford F-250 crew cab       4, front-hinged    hood, V8 bay   (tailgate)     5 (2 + 3)
 *     (and the mud pickups built on it)
 *   Lamborghini Huracan EVO   2, front-hinged    frunk          (engine lid)   2
 *   Dodge Challenger          2, front-hinged    hood, V8 bay   trunk          5 (2 + 3)
 *   Peterbilt 389             2, front-hinged    tilt hood      none           2
 *   Pierce fire engine        4 (crew cab)       grille hatch   (roll-up door) 5 (2 + 3)
 *
 * Hank: "the front of the car" opens too. Every car gets a hood: a gas car
 * has an engine bay under it (the engine, the battery and the fluid caps),
 * and the electric ones and the mid-engine Huracan a frunk to put stuff in.
 *
 * Not here (NO_CAR_DOORS says why): rides with no doors (quads, bikes, the
 * side-by-side, farm machines, boats, aircraft), the NASCAR Cup car (its
 * doors are welded shut: drivers climb in the window), the monster truck (a
 * fiberglass shell over a cage, entered from underneath), the campers (their
 * door is the house door) and the army rides.
 *
 * A pickup's "trunk" is its tailgate, which is already the vault
 * (lib/backDoors.ts), so pickups get no second trunk here.
 *
 * Open or shut is for this session only, on the global object like the
 * vault (lib/backDoors.ts), so it is never in the save.
 *
 * Every spec is in the ride model's own frame: meters, +z toward the front,
 * +x the driver's side (US left), the same frame the body is drawn in (before
 * a lift kit raises it).
 */
import { create } from "zustand";
import type { AdventureProgress, FleetVehicle } from "./adventureTypes";
import type { Interaction } from "./adventureSession";
import { ease, motionAt, nowSeconds, toLocal, type Motion } from "./rvExtras";
import { parkedPose, tuningFor } from "./vehicles";
import { wheelsOf } from "../components/models/carBodies";
import { cybertruckShape } from "../components/models/cybertruckBody";
import { HEAVY_OVERHANG } from "../components/models/heavyBodies";

/** Where a door turns: a normal door hinges at its front edge, a "suicide" door at its back. */
export type DoorHinge = "front" | "rear";

export type CarDoor = {
  /** fl, fr (front left and right), rl, rr (rear). "l" is the driver's side (+x). */
  id: string;
  /** 1 is the +x (driver's) side. */
  side: 1 | -1;
  hinge: DoorHinge;
  /** The door's span along the ride: its back edge and front edge. */
  z0: number;
  z1: number;
  /** Bottom of the door, the window line, the top of the window frame. */
  bottom: number;
  belt: number;
  top: number;
  /** The window can run further forward than the door skin (up the A pillar). */
  glassFront?: number;
  /** Outer skin and the inside (door card) across the ride, both positive. */
  x: number;
  inner: number;
  /** How far it swings, radians (about 65 to 70 degrees). */
  open: number;
  /** The seat this door lets you into. */
  seat: string;
};

export type CarLid = {
  /** A trunk at the back; at the front a hood over an engine, or a frunk (storage). */
  kind: "trunk" | "frunk" | "hood";
  /** The hinge line across the ride. */
  hingeY: number;
  hingeZ: number;
  /** The lid's far edge (it runs in a straight line from the hinge to here), and its half width. */
  edgeY: number;
  edgeZ: number;
  halfWidth: number;
  /** The floor of the space under it. */
  floorY: number;
  /** How far it lifts, radians: the sign is the way it turns. */
  open: number;
  /** A tall hood (the Peterbilt's), drawn as a box this tall instead of a flat panel. */
  tall?: number;
  /** The space under the lid, when it is not simply the hinge-to-edge span: along (z0..z1) and up to `top`. */
  bay?: { z0: number; z1: number; top: number };
};

export type CarSeat = {
  id: string;
  row: "front" | "back";
  /** Cushion middle across, cushion top height, cushion middle along. */
  x: number;
  y: number;
  z: number;
  driver?: boolean;
  /** The door you get in by (a middle rear seat has none of its own). */
  door?: string;
  /** How far the floor sits under the cushion top (for the riders' feet). */
  floorDrop: number;
  /** How far the back reclines (radians, negative leans back). */
  lean: number;
};

/** What the cabin looks like (components/models/CarCabinModel.tsx). */
export type CabinLook = {
  /** Seat leather, the dash, and a stitching or accent color. */
  seat: string;
  dash: string;
  accent: string;
  /**
   * The main screen: a wide Tesla landscape screen, the Cybertruck's 18.5 in
   * (drawn by CybertruckExtras already), the F-250's 12 in portrait SYNC
   * screen, the Huracan's small screen low in the tunnel, the Challenger's
   * 8.4 in, or a truck's CB-and-gauges dash.
   */
  screen: "tesla" | "cyber" | "portrait" | "tunnel" | "uconnect" | "gauges";
  /** The driver's display: Tesla has none (speed is on the screen). */
  cluster: "none" | "digital" | "dials";
  /** A yoke (the Roadster's steer-by-wire), a squircle or a round wheel. */
  wheel: "yoke" | "squircle" | "round";
  /** The red flip-up cover over the start button (the Huracan). */
  startCover?: boolean;
};

export type CarDoorSpec = {
  type: string;
  /** The Tesla family's doors are the real model's own door meshes (TeslaModel.tsx). */
  body: "glb" | "built";
  /** What the door skins are made of: the ride's paint, or the Cybertruck's bare steel. */
  skin?: "paint" | "steel";
  doors: CarDoor[];
  seats: CarSeat[];
  trunk: CarLid | null;
  /** The front lid: a hood over the engine, or a frunk. Every car has one. */
  hood: CarLid | null;
  /** Half width of the body and its two ends, for "standing beside it". */
  halfWidth: number;
  zFront: number;
  zRear: number;
  /** Eyes above the cushion and behind its middle, for the inside view. */
  eyeUp: number;
  eyeBack: number;
  /** The dash's back face and top, and the cabin's inside half width (for the screen and the cabin bits). */
  dashZ: number;
  dashY: number;
  cabinHalf: number;
  roofY: number;
  look: CabinLook;
};

/** How long a door or lid takes to swing, seconds. */
export const DOOR_SECONDS = 0.6;
/** A second press of the same door this soon is the same press (a phone tap or E plus a tap). */
export const DOOR_GRACE_MS = 600;
/** Driving faster than this (m/s) shuts every open door and lid. */
export const DOOR_CLOSE_SPEED = 4;
/** How far out from a door (meters past the body side) you can stand and still reach its handle. */
export const DOOR_REACH = 1.7;
/** How far behind the trunk (or in front of the hood) you can stand. */
export const LID_REACH = 2.0;
/** A normal door swings about 68 degrees. */
const SWING = (68 * Math.PI) / 180;

/** The Tesla body (conceptCar.tsx): how the model is scaled and set on its axles. */
const CONCEPT = { scale: 1.08, axleY: 0.384, axleMidZ: 0.091 } as const;

/** The rides that wear the Tesla Roadster's body (models/index.tsx roadsterBodyFor). */
export const TESLA_BODY_TYPES: readonly string[] = ["tesla", "teslas", "teslax", "teslay", "kingofsea"];

/** Every ride with doors that open. */
export const CAR_DOOR_TYPES: readonly string[] = [...TESLA_BODY_TYPES, "cybertruck", "truck", "lambo", "muscle", "semi", "firetruck"];

/** Rides that might look like they have doors but don't get them here, and why. */
export const NO_CAR_DOORS: Record<string, string> = {
  atv: "a quad: no doors",
  utv: "a side-by-side with nets and half doors",
  moto: "a dirt bike",
  monster: "a fiberglass shell over a cage: the driver climbs in from underneath",
  racecar: "a NASCAR Cup car: the doors are welded shut, drivers climb in the window",
  rv: "a motorhome: its door is the house door",
  classa: "a motorhome: its door is the house door",
  classb: "a camper van: its door is the house door",
  tractor: "a farm machine",
};

const sides = <T>(make: (s: 1 | -1) => T): T[] => [make(1), make(-1)];

/** Front-hinged doors on both sides, the driver's first. */
function pair(row: "f" | "r", d: Omit<CarDoor, "id" | "side" | "seat" | "hinge" | "open"> & { hinge?: DoorHinge; open?: number }): CarDoor[] {
  return sides((s) => ({
    hinge: "front",
    open: SWING,
    ...d,
    id: `${row}${s > 0 ? "l" : "r"}`,
    side: s,
    seat: `${row}${s > 0 ? "l" : "r"}`,
  }));
}

/** Front buckets (the driver on +x) and, when there is one, a bench across the back. */
function seatsFor(front: { x: number; y: number; z: number; drop: number; lean: number }, back?: { xs: number[]; y: number; z: number; drop: number }): CarSeat[] {
  const out: CarSeat[] = sides((s) => ({
    id: s > 0 ? "fl" : "fr",
    row: "front" as const,
    x: s * front.x,
    y: front.y,
    z: front.z,
    driver: s > 0,
    door: s > 0 ? "fl" : "fr",
    floorDrop: front.drop,
    lean: front.lean,
  }));
  if (back)
    back.xs.forEach((x, i) => {
      const edge = i === 0 || i === back.xs.length - 1;
      const id = !edge ? "rm" : x > 0 ? "rl" : "rr";
      out.push({ id, row: "back", x, y: back.y, z: back.z, door: edge ? id : undefined, floorDrop: back.drop, lean: -0.22 });
    });
  return out;
}

const TESLA_LOOK: CabinLook = { seat: "#f1f1ee", dash: "#1b1d20", accent: "#8d9197", screen: "tesla", cluster: "none", wheel: "yoke" };

function build(type: string): CarDoorSpec | null {
  if (TESLA_BODY_TYPES.includes(type)) {
    // The model's own numbers (CarConcept), scaled and set on the axles the
    // way TeslaModel.tsx draws it.
    const t = tuningFor(type);
    const pose = parkedPose(t);
    const oy = -t.chassis.height / 2 - pose.suspension - CONCEPT.axleY * CONCEPT.scale;
    const oz = -CONCEPT.axleMidZ * CONCEPT.scale;
    const Y = (y: number) => y * CONCEPT.scale + oy;
    const Z = (z: number) => z * CONCEPT.scale + oz;
    const X = (x: number) => x * CONCEPT.scale;
    return {
      type,
      body: "glb",
      doors: pair("f", { z0: Z(-0.675), z1: Z(0.998), bottom: Y(0.155), belt: Y(0.9), top: Y(1.115), x: X(1.089), inner: X(0.82) }),
      seats: seatsFor({ x: X(0.4), y: Y(0.4), z: Z(-0.05), drop: 0.22, lean: -0.6 }),
      // Both clamshells: the frunk lifts from the windshield, the trunk from the roof.
      hood: { kind: "frunk", hingeY: Y(0.86), hingeZ: Z(1.17), edgeY: Y(0.7), edgeZ: Z(2.38), halfWidth: X(0.8), floorY: Y(0.32), open: -0.95 },
      trunk: { kind: "trunk", hingeY: Y(1.13), hingeZ: Z(-0.47), edgeY: Y(0.95), edgeZ: Z(-1.9), halfWidth: X(0.85), floorY: Y(0.45), open: 0.95 },
      halfWidth: X(1.11),
      zFront: Z(2.42),
      zRear: Z(-1.94),
      eyeUp: 0.62,
      eyeBack: 0.22,
      dashZ: Z(1.25),
      dashY: Y(0.82),
      cabinHalf: X(0.8),
      roofY: Y(1.1),
      look: TESLA_LOOK,
    };
  }
  switch (type) {
    case "truck": {
      // Ford F-250 Super Duty crew cab (f250Body.ts stations).
      const w = wheelsOf("truck");
      const up = (h: number) => w.ground + h;
      const F = w.fz,
        R = w.rz;
      const zDoorF = F - 0.84,
        zB = F - 1.97,
        zCab = R + 0.93,
        zCowl = F - 0.78;
      const d = { bottom: up(0.62), belt: up(1.47), top: up(1.95), x: 0.995, inner: 0.88 };
      return {
        type,
        body: "built",
        doors: [...pair("f", { ...d, z0: zB + 0.06, z1: zDoorF, glassFront: zDoorF - 0.04 }), ...pair("r", { ...d, z0: zCab + 0.08, z1: zB - 0.06 })],
        seats: seatsFor({ x: 0.42, y: up(1.08), z: zB + 0.32, drop: 0.4, lean: -0.16 }, { xs: [0.55, 0, -0.55], y: up(1.08), z: zCab + 0.42, drop: 0.4 }),
        trunk: null,
        // The hood hinges at the windshield and lifts at the grille, over the V8.
        hood: { kind: "hood", hingeY: up(1.49), hingeZ: zCowl + 0.02, edgeY: up(1.47), edgeZ: F + 0.68, halfWidth: 0.9, floorY: up(0.75), open: -0.85 },
        halfWidth: 1.015,
        zFront: F + 0.94,
        zRear: R - 1.3,
        eyeUp: 0.7,
        eyeBack: 0.2,
        dashZ: zCowl - 0.3,
        dashY: up(1.47),
        cabinHalf: 0.9,
        roofY: up(2.0),
        look: { seat: "#2c2b2a", dash: "#24262a", accent: "#8a6a4a", screen: "portrait", cluster: "digital", wheel: "round" },
      };
    }
    case "cybertruck": {
      const s = cybertruckShape(wheelsOf("cybertruck", 0.4));
      const up = s.up;
      const d = { bottom: up(0.45), belt: up(s.belt), top: up(s.top(s.zB) - 0.1), x: s.half, inner: s.half - 0.16 };
      return {
        type,
        body: "built",
        skin: "steel",
        doors: [
          ...pair("f", { ...d, z0: s.zB + 0.02, z1: s.F - 0.55, glassFront: s.zWs - 0.1 }),
          ...pair("r", { ...d, z0: s.zRearDoor + 0.02, z1: s.zB - 0.02, top: up(s.top(s.zRearDoor) - 0.1) }),
        ],
        seats: seatsFor({ x: 0.38, y: up(0.74), z: s.zB + 0.3, drop: 0.12, lean: -0.32 }, { xs: [0.5, 0, -0.5], y: up(0.74), z: s.zB - 0.55, drop: 0.12 }),
        trunk: null,
        // The frunk: the hood from the windshield to the nose.
        hood: { kind: "frunk", hingeY: up(s.top(s.zWs - 0.06)), hingeZ: s.zWs - 0.06, edgeY: up(s.top(s.zNose - 0.06)), edgeZ: s.zNose - 0.06, halfWidth: s.half - 0.12, floorY: up(0.55), open: -0.85 },
        halfWidth: s.half,
        zFront: s.zNose,
        zRear: s.zTail,
        eyeUp: 0.7,
        eyeBack: 0.16,
        dashZ: s.zWs - 0.3,
        dashY: up(s.belt + 0.04),
        cabinHalf: s.half - 0.16,
        roofY: up(s.peakH - 0.05),
        look: { seat: "#202124", dash: "#2a2c2f", accent: "#9ea3a8", screen: "cyber", cluster: "none", wheel: "squircle" },
      };
    }
    case "lambo": {
      // Lamborghini Huracan EVO (realCars.ts buildHuracanBody stations).
      const w = wheelsOf("lambo", 0.4);
      const up = (h: number) => w.ground + h;
      const F = w.fz,
        R = w.rz;
      const zWs = F - 0.42;
      return {
        type,
        body: "built",
        doors: pair("f", { z0: R + 1.05, z1: zWs - 0.06, bottom: up(0.22), belt: up(0.76), top: up(1.08), x: 0.94, inner: 0.72, glassFront: zWs - 0.1 }),
        seats: seatsFor({ x: 0.36, y: up(0.37), z: zWs - 0.95, drop: 0.2, lean: -0.75 }),
        trunk: null,
        // The front luggage space: the hood lifts from the windshield end.
        hood: { kind: "frunk", hingeY: up(0.73), hingeZ: zWs + 0.12, edgeY: up(0.56), edgeZ: F + 0.78, halfWidth: 0.7, floorY: up(0.3), open: -0.95 },
        halfWidth: 0.96,
        zFront: F + 1.0,
        zRear: R - 0.9,
        eyeUp: 0.52,
        eyeBack: 0.36,
        dashZ: zWs - 0.25,
        dashY: up(0.77),
        cabinHalf: 0.74,
        roofY: up(1.12),
        look: { seat: "#1b1b1c", dash: "#141416", accent: "#d8b23a", screen: "tunnel", cluster: "digital", wheel: "round", startCover: true },
      };
    }
    case "muscle": {
      // Dodge Challenger (realCars.ts buildChallengerBody stations).
      const w = wheelsOf("muscle", 0.4);
      const up = (h: number) => w.ground + h;
      const F = w.fz,
        R = w.rz;
      const zWs = F - 0.8,
        zDeck = F - 3.45,
        zTail = R - 1.16,
        zNose = F + 0.92;
      return {
        type,
        body: "built",
        doors: pair("f", { z0: F - 2.45, z1: zWs - 0.12, bottom: up(0.26), belt: up(0.97), top: up(1.38), x: 0.95, inner: 0.78, glassFront: zWs - 0.14 }),
        seats: seatsFor({ x: 0.4, y: up(0.45), z: F - 2.05, drop: 0.23, lean: -0.35 }, { xs: [0.48, 0, -0.48], y: up(0.45), z: F - 2.95, drop: 0.23 }),
        // A real trunk: the deck lid lifts from its front edge by the back glass.
        trunk: { kind: "trunk", hingeY: up(1.025), hingeZ: zDeck - 0.04, edgeY: up(1.0), edgeZ: zTail + 0.06, halfWidth: 0.72, floorY: up(0.5), open: 1.05 },
        // The long hood over the HEMI V8, hinged at the windshield.
        hood: { kind: "hood", hingeY: up(1.03), hingeZ: zWs + 0.05, edgeY: up(0.86), edgeZ: zNose - 0.2, halfWidth: 0.75, floorY: up(0.45), open: -0.9 },
        halfWidth: 0.96,
        zFront: F + 0.92,
        zRear: zTail,
        eyeUp: 0.66,
        eyeBack: 0.22,
        dashZ: zWs - 0.2,
        dashY: up(0.85),
        cabinHalf: 0.8,
        roofY: up(1.41),
        look: { seat: "#1e1e20", dash: "#202226", accent: "#c8402d", screen: "uconnect", cluster: "dials", wheel: "round" },
      };
    }
    case "semi": {
      // Peterbilt 389 (heavyBodies.ts buildSemiBody stations).
      const w = wheelsOf("semi");
      const up = (h: number) => w.ground + h;
      const cowl = w.fz - 1.55,
        cabBack = cowl - 1.35,
        zF = w.fz + HEAVY_OVERHANG.semi[0];
      return {
        type,
        body: "built",
        doors: pair("f", { z0: cabBack + 0.08, z1: cowl - 0.08, bottom: up(1.0), belt: up(2.15), top: up(2.88), x: 1.18, inner: 1.06 }),
        seats: seatsFor({ x: 0.55, y: up(1.68), z: cabBack + 0.5, drop: 0.45, lean: -0.1 }),
        trunk: null,
        // A real long-nose tilt hood: hinged down at the front bumper, it
        // tips the whole hood forward over the grille.
        hood: { kind: "hood", hingeY: up(1.15), hingeZ: zF - 0.24, edgeY: up(1.15), edgeZ: cowl - 0.02, halfWidth: 0.72, floorY: up(0.9), open: 1.35, tall: 0.8 },
        halfWidth: 1.2,
        zFront: zF,
        zRear: w.rz - HEAVY_OVERHANG.semi[1],
        eyeUp: 0.78,
        eyeBack: 0.08,
        dashZ: cowl - 0.12,
        dashY: up(2.12),
        cabinHalf: 1.08,
        roofY: up(2.9),
        look: { seat: "#5a4632", dash: "#2a2a2c", accent: "#c9c9c9", screen: "gauges", cluster: "dials", wheel: "round" },
      };
    }
    case "firetruck": {
      // Cab-forward pumper (heavyBodies.ts buildFireTruckBody): two front
      // doors over the front wheels and two crew doors behind.
      const w = wheelsOf("firetruck");
      const up = (h: number) => w.ground + h;
      const zF = w.fz + HEAVY_OVERHANG.firetruck[0];
      const cabBack = w.fz - 1.6;
      const post = w.fz - 0.15 - 0.47;
      const d = { belt: up(1.9), top: up(2.72), x: 1.24, inner: 1.12 };
      return {
        type,
        body: "built",
        doors: [
          ...pair("f", { ...d, z0: post + 0.12, z1: zF - 0.17, bottom: up(1.3) }),
          ...pair("r", { ...d, z0: cabBack + 0.14, z1: post - 0.12, bottom: up(0.8) }),
        ],
        seats: seatsFor({ x: 0.6, y: up(1.55), z: w.fz - 0.35, drop: 0.45, lean: -0.1 }, { xs: [0.7, 0, -0.7], y: up(1.55), z: cabBack + 0.4, drop: 0.5 }),
        trunk: null,
        // A cab-forward engine sits under the cab: at the front, the hatch
        // under the windshield swings up to the radiator and the fluid caps.
        hood: { kind: "hood", hingeY: up(1.77), hingeZ: zF + 0.005, edgeY: up(1.0), edgeZ: zF + 0.005, halfWidth: 0.75, floorY: up(0.98), open: -1.15, bay: { z0: zF - 0.09, z1: zF + 0.03, top: up(1.79) } },
        halfWidth: 1.25,
        zFront: zF,
        zRear: w.rz - HEAVY_OVERHANG.firetruck[1],
        eyeUp: 0.78,
        eyeBack: 0.08,
        dashZ: zF - 0.18,
        dashY: up(1.9),
        cabinHalf: 1.12,
        roofY: up(2.74),
        look: { seat: "#24262a", dash: "#2a2c30", accent: "#c8241c", screen: "gauges", cluster: "dials", wheel: "round" },
      };
    }
  }
  return null;
}

const SPECS = new Map<string, CarDoorSpec | null>();
/** One ride type's doors, seats and lids, or null when it has none. */
export function carDoorSpec(type: string): CarDoorSpec | null {
  if (!SPECS.has(type)) SPECS.set(type, CAR_DOOR_TYPES.includes(type) ? build(type) : null);
  return SPECS.get(type)!;
}
export const hasCarDoors = (type: string | undefined | null) => !!type && carDoorSpec(type) !== null;

/** A door or a lid on one ride: "fl", "rr", "trunk", "hood" (the front lid, hood or frunk). */
export type PartId = string;
export const partKey = (fleetId: string, part: PartId) => `${fleetId}:${part}`;

/** The hinge of a door: front-hinged doors turn at their front edge. */
export function doorHinge(d: CarDoor): { x: number; z: number } {
  return { x: d.side * d.x, z: d.hinge === "front" ? d.z1 : d.z0 };
}
/** The door's turn about its hinge (radians about y) when `amount` open: always outward. */
export function doorYaw(d: CarDoor, amount: number): number {
  // A front hinge swings the back edge out: about +y that is negative on the +x side.
  return (d.hinge === "front" ? -d.side : d.side) * d.open * amount;
}
/** Where the free edge of a door is when it is `amount` open, in the ride frame (x, z). */
export function doorEdge(d: CarDoor, amount: number): { x: number; z: number } {
  const h = doorHinge(d);
  const len = d.z1 - d.z0;
  const along = d.hinge === "front" ? -len : len;
  const a = doorYaw(d, amount);
  // Rotating (0, along) about y by a: x = along * sin(a), z = along * cos(a).
  return { x: h.x + along * Math.sin(a), z: h.z + along * Math.cos(a) };
}

// ---------------------------------------------------------------------------
// Open or shut (this session only).
// ---------------------------------------------------------------------------

const useFreshCarDoors = create<{ parts: Record<string, Motion> }>(() => ({ parts: {} }));
type DoorStore = typeof useFreshCarDoors;
/** On the global object, so a hot reload while building never snaps an open door shut. */
const holder = globalThis as typeof globalThis & { __fw3dCarDoors?: DoorStore };
export const useCarDoors: DoorStore = (holder.__fw3dCarDoors ??= useFreshCarDoors);

/** How far open a door or lid is right now, 0 (shut) to 1 (open). */
export function partProgress(fleetId: string | undefined, part: PartId, now = nowSeconds()): number {
  const m = fleetId ? useCarDoors.getState().parts[partKey(fleetId, part)] : undefined;
  return m ? motionAt(m, now, DOOR_SECONDS) : 0;
}
/** The drawn amount, eased in and out. */
export const partAmount = (fleetId: string | undefined, part: PartId, now = nowSeconds()) => ease(partProgress(fleetId, part, now));
/** True when this door or lid is open or on its way open. */
export function isPartOpen(fleetId: string, part: PartId): boolean {
  return (useCarDoors.getState().parts[partKey(fleetId, part)]?.to ?? 0) > 0;
}
/** True while anything on this ride is open or still moving. */
export function anyPartOpen(fleetId: string | undefined, now = nowSeconds()): boolean {
  if (!fleetId) return false;
  const parts = useCarDoors.getState().parts;
  const head = `${fleetId}:`;
  for (const key in parts) if (key.startsWith(head) && (parts[key].to > 0 || motionAt(parts[key], now, DOOR_SECONDS) > 0)) return true;
  return false;
}

/** Set a door or lid moving toward open or shut from wherever it is now. */
export function setPart(fleetId: string, part: PartId, open: boolean, now = nowSeconds()) {
  const from = partProgress(fleetId, part, now);
  useCarDoors.setState((s) => ({ parts: { ...s.parts, [partKey(fleetId, part)]: { from, to: open ? 1 : 0, at: now } } }));
}
/** Everything open on one ride, shut (a door you sat behind, driving off). Returns how many moved. */
export function shutAll(fleetId: string, now = nowSeconds()): number {
  const head = `${fleetId}:`;
  let n = 0;
  for (const key of Object.keys(useCarDoors.getState().parts))
    if (key.startsWith(head) && isPartOpen(fleetId, key.slice(head.length))) {
      setPart(fleetId, key.slice(head.length), false, now);
      n++;
    }
  return n;
}
/** Everything shut (a fresh game). */
export function resetCarDoors() {
  useCarDoors.setState({ parts: {} });
}

/** The last press, to fold a double tap (or E plus a tap) into one. */
const lastPress = { key: "", at: -Infinity };
/** True for a real press; false for the same door again inside DOOR_GRACE_MS. */
export function acceptDoorPress(key: string, nowMs: number): boolean {
  if (lastPress.key === key && nowMs - lastPress.at >= 0 && nowMs - lastPress.at < DOOR_GRACE_MS) return false;
  lastPress.key = key;
  lastPress.at = nowMs;
  return true;
}
/** Forget the last press (tests). */
export function clearDoorPresses() {
  lastPress.key = "";
  lastPress.at = -Infinity;
}

/** The words on the buttons and prompts. */
export function doorLabel(open: boolean): string {
  return open ? "\u{1F6AA} Close Door" : "\u{1F6AA} Open Door";
}
/** "Hood", "Frunk" or "Trunk". */
export const lidName = (kind: CarLid["kind"]) => (kind === "frunk" ? "Frunk" : kind === "hood" ? "Hood" : "Trunk");
/** A wrench for a hood (there is an engine under it), a suitcase for a trunk or frunk. */
export const lidIcon = (kind: CarLid["kind"]) => (kind === "hood" ? "\u{1F527}" : "\u{1F9F3}");
export function lidLabel(kind: CarLid["kind"], open: boolean): string {
  return `${lidIcon(kind)} ${open ? "Close" : "Open"} ${lidName(kind)}`;
}
export const SIT_LABEL = "\u{1F4BA} Sit Down";

/** Find a door or lid of a spec by its id. */
export function partOf(spec: CarDoorSpec, part: PartId): CarDoor | CarLid | null {
  if (part === "trunk") return spec.trunk;
  if (part === "hood") return spec.hood;
  return spec.doors.find((d) => d.id === part) ?? null;
}
export const isLid = (p: CarDoor | CarLid): p is CarLid => "kind" in p;
/** The part id of a lid: "trunk" at the back, "hood" at the front. */
export const lidPart = (lid: CarLid): PartId => (lid.kind === "trunk" ? "trunk" : "hood");

// ---------------------------------------------------------------------------
// Standing beside a door, or at the trunk.
// ---------------------------------------------------------------------------

type Pose = { position: { x: number; z: number }; heading: number };

/** How far out from this door a point is (meters past the body side), or null when it is not beside it. */
export function besideDoor(spec: CarDoorSpec, d: CarDoor, local: { x: number; z: number }): number | null {
  const out = local.x * d.side - spec.halfWidth;
  // Inside the body (an open door you lean into) still counts a little.
  if (out < -0.5 || out > DOOR_REACH) return null;
  if (local.z < d.z0 - 0.35 || local.z > d.z1 + 0.25) return null;
  return Math.max(0, out);
}

/** How far from this lid's end of the ride a point is, or null when it is not there. */
export function atLid(spec: CarDoorSpec, lid: CarLid, local: { x: number; z: number }): number | null {
  if (Math.abs(local.x) > spec.halfWidth + 0.4) return null;
  if (lid.kind === "trunk") {
    const behind = spec.zRear - local.z;
    if (behind < -0.6 || behind > LID_REACH) return null;
    return Math.max(0, behind);
  }
  const ahead = local.z - spec.zFront;
  if (ahead < -0.6 || ahead > LID_REACH) return null;
  return Math.max(0, ahead);
}

export type NearPart = { v: FleetVehicle; spec: CarDoorSpec; part: PartId; d: number };

/** The nearest door or lid you are standing at, on foot. Cargo on a trailer has none. */
export function nearestCarPart(
  a: Pick<AdventureProgress, "fleet">,
  p: { x: number; z: number },
  poseOf: (v: FleetVehicle) => Pose = (v) => v,
): NearPart | null {
  let best: NearPart | null = null;
  let loaded: Set<string> | null = null;
  for (const id in a.fleet) {
    const v = a.fleet[id];
    const spec = carDoorSpec(v.type);
    if (!spec) continue;
    const pose = poseOf(v);
    if (Math.abs(pose.position.x - p.x) > 12 || Math.abs(pose.position.z - p.z) > 12) continue;
    const local = toLocal(pose as Pick<FleetVehicle, "position" | "heading">, p.x, p.z);
    const consider = (part: PartId, d: number | null) => {
      if (d === null || (best && d >= best.d)) return;
      loaded ??= new Set(Object.values(a.fleet).flatMap((o) => o.cargo ?? []));
      if (loaded.has(v.id)) return;
      best = { v, spec, part, d };
    };
    for (const door of spec.doors) consider(door.id, besideDoor(spec, door, local));
    if (spec.trunk) consider("trunk", atLid(spec, spec.trunk, local));
    if (spec.hood) consider("hood", atLid(spec, spec.hood, local));
  }
  return best;
}

/**
 * The E prompt beside a door or at a trunk, on foot. A shut door says "Open
 * Door"; once it is open (and its seat is free) it says "Sit Down", and the
 * Close Door button sits beside it (components/ui/CarDoorButtons.tsx).
 */
export function carDoorInteraction(
  a: Pick<AdventureProgress, "fleet">,
  p: { x: number; z: number },
  mode: string,
  seatTaken: (fleetId: string, seat: string) => boolean = () => false,
  poseOf?: (v: FleetVehicle) => Pose,
): Interaction | null {
  if (mode !== "foot") return null;
  const near = nearestCarPart(a, p, poseOf);
  if (!near) return null;
  const { v, spec, part } = near;
  const open = isPartOpen(v.id, part);
  const thing = partOf(spec, part)!;
  // Right beside it beats the ride's own "Get in" (measured to its middle).
  const distance = Math.max(0.25, near.d);
  if (isLid(thing))
    return { id: `cardoor:toggle:${v.id}:${part}`, label: lidLabel(thing.kind, open), icon: lidIcon(thing.kind), kind: "cardoor", distance, ready: true };
  if (open && !seatTaken(v.id, thing.seat))
    return { id: `cardoor:sit:${v.id}:${part}`, label: SIT_LABEL, icon: "\u{1F4BA}", kind: "cardoor", distance, ready: true };
  return { id: `cardoor:toggle:${v.id}:${part}`, label: doorLabel(open), icon: "\u{1F6AA}", kind: "cardoor", distance, ready: true };
}

/** Split a "cardoor:<what>:<fleet id>:<part>" prompt id. Fleet ids may hold colons, the part never does. */
export function parseCarDoorId(id: string): { what: "toggle" | "sit"; fleetId: string; part: PartId } | null {
  if (!id.startsWith("cardoor:")) return null;
  const rest = id.slice("cardoor:".length);
  const what = rest.slice(0, rest.indexOf(":"));
  const tail = rest.slice(what.length + 1);
  const cut = tail.lastIndexOf(":");
  if ((what !== "toggle" && what !== "sit") || cut < 1) return null;
  return { what, fleetId: tail.slice(0, cut), part: tail.slice(cut + 1) };
}

export type DoorToggle = { ok: boolean; open: boolean; message: string };
/** Open a shut door (or lid) or shut an open one. A moving ride keeps them shut. */
export function toggleCarPart(v: Pick<FleetVehicle, "id" | "type">, part: PartId, speed = 0, now = nowSeconds()): DoorToggle {
  const spec = carDoorSpec(v.type);
  const thing = spec && partOf(spec, part);
  if (!spec || !thing) return { ok: false, open: false, message: "That one has no door there." };
  const opening = !isPartOpen(v.id, part);
  if (opening && Math.abs(speed) > 1.5) return { ok: false, open: false, message: STOP_FIRST };
  setPart(v.id, part, opening, now);
  if (isLid(thing)) {
    const what = lidName(thing.kind);
    if (thing.kind === "hood")
      return { ok: true, open: opening, message: opening ? "\u{1F527} Hood up! Come see the engine." : "\u{1F527} Hood closed." };
    return { ok: true, open: opening, message: opening ? `\u{1F9F3} The ${what.toLowerCase()} is open! Walk up and look inside.` : `\u{1F9F3} ${what} closed.` };
  }
  return { ok: true, open: opening, message: opening ? "\u{1F6AA} Door open! Tap \u{1F4BA} Sit Down to hop in." : "\u{1F6AA} Door closed." };
}
export const STOP_FIRST = "Stop first! \u{1F6D1}";
export const DOORS_AUTO_CLOSE_HINT = "\u{1F6AA} Closed the doors so nobody falls out!";

/** The parts of a spec in drawing order: every door, then the lids. */
export function partsOf(spec: CarDoorSpec): PartId[] {
  return [...spec.doors.map((d) => d.id), ...(spec.hood ? ["hood"] : []), ...(spec.trunk ? ["trunk"] : [])];
}
