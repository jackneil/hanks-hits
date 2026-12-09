"use client";
import { RvExtrasModel } from "./RvExtrasModel";
import { hasRvExtras } from "../../lib/rvExtras";
import { hasBack } from "../../lib/backDoors";
import { BackDoorModel } from "./BackDoorModel";
import { isPassenger, useCarSeats } from "../../lib/carSeats";
import { buildClassABody, buildClassBBody } from "./rvBodies";
import { useMemo, useRef, useState, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { bar, combine, ellipsoid, rounded, type Point } from "./modelGeometry";
import { BIKES } from "../../lib/catalog";
import { RiderModel } from "./RiderModel";
import { helmetFor } from "./helmets";
import { BicycleCrankAndRider, SeatedDriver, SteeringWheel } from "./People";
import { parkedPose, tuningFor, type VehicleTuning } from "../../lib/vehicles";
import type { VehicleModelProps } from "./AtvModel";
import { bodyLift, hasPart } from "../../lib/parts";
import {
  coilRings,
  MeterKit,
  wheelsOf,
  type DriverSeat,
} from "./carBodies";
import { bucketMaterial, collapseBuckets, mergeBuckets, PartMeshes, type Buckets } from "./vehicleParts";
import { snorkel } from "./accessories";
import { buildF250Body } from "./f250Body";
import { buildMaverickBody, maverickAnchors } from "./utvBody";
import { buildRamMonsterBody } from "./monsterBody";
import { buildChallengerBody, buildCupCarBody, buildHuracanBody } from "./realCars";
import { buildCybertruckBody } from "./cybertruckBody";
import { detailLevel, setBodyResolution } from "./realBody";
import { bikeRiderOffset, buildBicycle, buildMotorcycle } from "./bikeBodies";
import {
  buildFireTruckBody,
  buildRvBody,
  buildSemiBody,
  HEAVY_OVERHANG,
  heavyAnchorMeters,
} from "./heavyBodies";
import {
  buildCombineBody,
  buildTractorBody,
  farmAnchorMeters,
} from "./farmBodies";
import {
  buildFarmMachine,
  farmAccent,
  farmRoofY,
  isFarmMachine,
} from "./FarmMachineModel";

type Parts = Record<string, THREE.BufferGeometry[]>;
// Geometry passed by prop stays cached; child materials retain normal R3F disposal.
const CACHE = new Map<string, Record<string, THREE.BufferGeometry>>();
/** Longitudinal coachwork sections: z, half-width, sill, roof. */
function body(sections: number[][]) {
  const vertices: number[] = [],
    indices: number[] = [];
  for (const [z, w, b, t] of sections)
    vertices.push(-w, b, z, w, b, z, w, t, z, -w, t, z);
  for (let i = 0; i < sections.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const a = i * 4 + j,
        b = i * 4 + ((j + 1) % 4);
      indices.push(a, b, b + 4, a, b + 4, a + 4);
    }
  indices.push(0, 2, 1, 0, 3, 2);
  const n = vertices.length / 3 - 4;
  indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.setAttribute(
    "uv",
    new THREE.Float32BufferAttribute(
      new Float32Array((vertices.length / 3) * 2),
      2,
    ),
  );
  return g;
}
export type Kit = {
  box: (m: string, s: Point, a: Point, radius?: number, rot?: Point) => void;
  tube: (m: string, a: Point, b: Point, r?: number) => void;
  loft: (m: string, sections: number[][]) => void;
  /** Mirror a detail onto both flanks: -1 is the left side, 1 the right. */
  sides: (each: (side: number) => void) => void;
};
function kitFor(p: Parts): Kit {
  return {
    box: (m, s, a, radius = 0, rot) =>
      p[m].push(
        radius || rot
          ? rounded(s, a, radius || 0.008, rot)
          : new THREE.BoxGeometry(...s).translate(...a),
      ),
    tube: (m, a, b, r = 0.015) => p[m].push(bar(a, b, r)),
    loft: (m, sections) => p[m].push(body(sections)),
    sides: (each) => {
      each(-1);
      each(1);
    },
  };
}

/** Where the wheels sit inside the normalized body box, so fenders land on the tires. */
export type Mounts = {
  fz: number;
  rz: number;
  x: number;
  y: number;
  /** Tire radius measured in height units and in length units. */
  r: number;
  lz: number;
};
function mounts(id: string): Mounts {
  const t = tuningFor(id),
    pose = parkedPose(t);
  return {
    fz: t.wheelPositions[0][2] / t.chassis.length,
    rz: t.wheelPositions[2][2] / t.chassis.length,
    x: t.wheelPositions[0][0] / t.chassis.width,
    y: (t.wheelRadius - pose.chassisY) / t.chassis.height,
    r: t.wheelRadius / t.chassis.height,
    lz: t.wheelRadius / t.chassis.length,
  };
}

/** Flared arch over one wheel, sized off that tire so it hugs the tread. */
function fender(k: Kit, m: Mounts, z: number, out = 0.5) {
  const long = m.lz * 2.4;
  k.sides((s) => {
    k.box(
      "paint",
      [0.08, m.r * 0.6, long],
      [s * (out - 0.03), m.y + m.r * 0.68, z],
      0.025,
    );
    k.box(
      "dark",
      [0.06, m.r * 0.5, long * 0.85],
      [s * (out - 0.06), m.y + m.r * 0.45, z],
      0.02,
    );
  });
}

/** Conventional 18-wheeler: long hood, chrome everywhere, sleeper behind the cab. */
function buildSemi(k: Kit, m: Mounts) {
  const roof = roofY("semi");
  // Frame rails and the fifth wheel plate a trailer drops onto.
  k.box("dark", [0.5, 0.08, 0.94], [0, -0.42, -0.02]);
  k.box("dark", [0.58, 0.05, 0.3], [0, -0.35, -0.32], 0.02);
  k.box("metal", [0.26, 0.05, 0.2], [0, -0.31, -0.32], 0.02);
  // Long hood dropping away to a tall barred grille.
  k.loft("paint", [
    [0.14, 0.46, -0.3, -0.01],
    [0.34, 0.45, -0.3, -0.03],
    [0.5, 0.43, -0.28, -0.07],
  ]);
  k.box("dark", [0.7, 0.24, 0.05], [0, -0.2, 0.505], 0.015);
  for (let i = 0; i < 9; i++)
    k.box("metal", [0.045, 0.22, 0.035], [-0.32 + i * 0.08, -0.2, 0.52], 0.006);
  k.box("metal", [0.8, 0.05, 0.07], [0, -0.05, 0.49], 0.018);
  k.box("metal", [0.99, 0.1, 0.09], [0, -0.34, 0.51], 0.03);
  // Cab: painted below the beltline, glass above it, sleeper box behind.
  k.box("paint", [0.94, 0.32, 0.26], [0, -0.16, 0.02], 0.03);
  k.loft("glass", [
    [-0.11, 0.44, -0.01, 0.3],
    [0.05, 0.44, -0.01, 0.32],
    [0.15, 0.45, -0.01, 0.18],
  ]);
  k.box("paint", [0.94, 0.64, 0.4], [0, 0.0, -0.24], 0.04);
  k.box("paint", [0.92, 0.05, 0.56], [0, roof, -0.16], 0.02);
  k.box("paint", [0.86, 0.16, 0.09], [0, roof - 0.03, 0.12], 0.03);
  // Five amber marker lights over the windshield, like every real rig has.
  for (let i = 0; i < 5; i++)
    k.box("lamp", [0.05, 0.03, 0.04], [-0.2 + i * 0.1, roof + 0.03, 0.09], 0.01);
  k.sides((s) => {
    k.box("glass", [0.03, 0.14, 0.13], [s * 0.478, 0.08, -0.13], 0.02);
    k.box("metal", [0.02, 0.03, 0.1], [s * 0.482, -0.13, 0.07], 0.006);
    k.box("lamp", [0.18, 0.09, 0.03], [s * 0.35, -0.14, 0.515], 0.012);
    k.box("red", [0.08, 0.18, 0.03], [s * 0.41, -0.3, -0.49], 0.012);
    // Big west coast mirrors on stalks.
    k.tube("dark", [s * 0.46, 0.02, 0.14], [s * 0.6, 0.06, 0.14], 0.012);
    k.box("dark", [0.04, 0.28, 0.06], [s * 0.62, 0.02, 0.14], 0.012);
    // Chrome fuel tank, twin stack and a step up to the door.
    k.tube("metal", [s * 0.47, -0.34, 0.16], [s * 0.47, -0.34, -0.1], 0.065);
    k.tube("metal", [s * 0.47, -0.3, -0.06], [s * 0.47, 0.52, -0.06], 0.028);
    k.box("metal", [0.08, 0.05, 0.08], [s * 0.47, 0.54, -0.06], 0.02);
    for (let i = 0; i < 2; i++)
      k.box("metal", [0.11, 0.02, 0.16], [s * 0.45, -0.31 - i * 0.08, 0.04], 0.008);
    // Mud flaps hanging behind the drive axle.
    k.box("dark", [0.17, 0.22, 0.02], [s * 0.36, m.y - 0.05, m.rz - 0.11], 0.01);
  });
  fender(k, m, m.fz, 0.49);
}

/** Pumper: crew cab, roll-up compartments, a roof ladder and a hose reel. */
function buildFireTruck(k: Kit, m: Mounts) {
  const roof = roofY("firetruck");
  k.box("dark", [0.52, 0.08, 0.96], [0, -0.42, 0]);
  // Crew cab with a deep windshield and a chrome nose.
  k.box("paint", [0.96, 0.28, 0.32], [0, -0.16, 0.32], 0.04);
  k.loft("glass", [
    [0.19, 0.45, -0.02, 0.24],
    [0.31, 0.46, -0.02, 0.26],
    [0.44, 0.47, -0.02, 0.1],
  ]);
  k.box("paint", [0.94, 0.05, 0.32], [0, roof, 0.3], 0.02);
  k.box("dark", [0.6, 0.16, 0.05], [0, -0.16, 0.495], 0.015);
  for (let i = 0; i < 7; i++)
    k.box("metal", [0.05, 0.14, 0.03], [-0.24 + i * 0.08, -0.16, 0.508], 0.006);
  k.box("metal", [0.99, 0.1, 0.1], [0, -0.33, 0.49], 0.03);
  // Pump and hose body: one tall box with roll-up doors down both flanks.
  k.box("paint", [0.96, 0.54, 0.66], [0, -0.05, -0.18], 0.03);
  k.box("dark", [0.8, 0.05, 0.6], [0, 0.23, -0.18]);
  k.sides((s) => {
    for (let bay = 0; bay < 3; bay++) {
      const z = -0.44 + bay * 0.2;
      k.box("metal", [0.016, 0.34, 0.16], [s * 0.482, -0.07, z], 0.01);
      for (let slat = 0; slat < 8; slat++)
        k.box("dark", [0.02, 0.008, 0.15], [s * 0.487, -0.21 + slat * 0.04, z]);
    }
    // The white belt stripe every fire engine wears.
    k.box("trim", [0.02, 0.06, 0.96], [s * 0.487, -0.26, 0.0], 0.01);
    k.box("lamp", [0.2, 0.1, 0.03], [s * 0.33, -0.14, 0.505], 0.012);
    k.box("red", [0.07, 0.2, 0.03], [s * 0.42, -0.16, -0.505], 0.012);
    k.tube("dark", [s * 0.46, -0.02, 0.42], [s * 0.58, 0.02, 0.42], 0.012);
    k.box("dark", [0.04, 0.22, 0.05], [s * 0.6, -0.01, 0.42], 0.012);
  });
  // Roof ladder on its rails.
  for (const x of [-0.26, 0.26])
    k.tube("metal", [x, roof + 0.07, -0.5], [x, roof + 0.07, 0.16], 0.034);
  for (let i = 0; i < 14; i++)
    k.tube(
      "metal",
      [-0.26, roof + 0.07, -0.46 + i * 0.045],
      [0.26, roof + 0.07, -0.46 + i * 0.045],
      0.016,
    );
  // Hose reel across the tail, with the flat hose wound on it.
  k.tube("metal", [-0.3, 0.06, -0.46], [0.3, 0.06, -0.46], 0.02);
  k.tube("red", [-0.24, 0.06, -0.46], [0.24, 0.06, -0.46], 0.085);
  k.sides((s) => k.box("metal", [0.03, 0.14, 0.14], [s * 0.28, 0.06, -0.46], 0.02));
  k.box("metal", [0.98, 0.08, 0.1], [0, -0.36, -0.5], 0.03);
  // Light bar and two beacons on the cab roof.
  k.box("red", [0.66, 0.07, 0.07], [0, roof + 0.05, 0.36], 0.02);
  k.sides((s) => k.box("red", [0.09, 0.09, 0.09], [s * 0.36, roof + 0.06, 0.1], 0.03));
  fender(k, m, m.fz, 0.49);
  fender(k, m, m.rz, 0.49);
}

/** Class C camper: cab-over bunk, a window band, roof air and a back ladder. */
function buildRV(k: Kit, m: Mounts) {
  const roof = roofY("rv"),
    floor = -0.34;
  // Van cab up front, then the big box that makes it a camper.
  k.box("paint", [0.92, 0.28, 0.24], [0, -0.18, 0.38], 0.04);
  k.loft("glass", [
    [0.28, 0.44, -0.03, 0.14],
    [0.4, 0.45, -0.03, 0.1],
    [0.48, 0.44, -0.03, 0.0],
  ]);
  k.loft("paint", [
    [-0.5, 0.47, floor, roof - 0.04],
    [-0.44, 0.5, floor, roof],
    [0.3, 0.5, floor, roof],
    [0.42, 0.48, 0.1, roof - 0.02],
    [0.5, 0.44, 0.16, roof - 0.08],
  ]);
  // Window band down both sides, plus storage bays under the floor line.
  k.sides((s) => {
    for (let i = 0; i < 3; i++)
      k.box("glass", [0.03, 0.2, 0.22], [s * 0.492, 0.14, -0.34 + i * 0.24], 0.03);
    k.box("glass", [0.03, 0.13, 0.14], [s * 0.492, 0.3, 0.42], 0.02);
    for (let i = 0; i < 2; i++)
      k.box("dark", [0.02, 0.14, 0.26], [s * 0.492, -0.25, -0.32 + i * 0.32], 0.02);
    // One long swoosh stripe, the way every rental camper is painted.
    k.box("trim", [0.02, 0.05, 0.84], [s * 0.492, -0.08, -0.04], 0.01);
    k.box("lamp", [0.18, 0.09, 0.03], [s * 0.33, -0.2, 0.498], 0.012);
    k.box("red", [0.09, 0.2, 0.03], [s * 0.4, -0.2, -0.505], 0.012);
    k.tube("dark", [s * 0.46, -0.04, 0.4], [s * 0.57, 0.0, 0.4], 0.012);
    k.box("dark", [0.04, 0.2, 0.05], [s * 0.59, -0.03, 0.4], 0.012);
  });
  // Door with a fold-out step.
  k.box("dark", [0.02, 0.4, 0.18], [0.494, 0.0, 0.16], 0.02);
  k.box("metal", [0.1, 0.03, 0.16], [0.52, -0.36, 0.16], 0.01);
  // Awning tube and the fabric rolled out over it.
  k.tube("metal", [0.52, 0.3, -0.36], [0.52, 0.3, 0.16], 0.028);
  k.box("trim", [0.2, 0.02, 0.52], [0.6, 0.28, -0.1], 0.01, [0, 0, -0.18]);
  // Roof air conditioner, a vent and the ladder up the back.
  k.box("metal", [0.32, 0.1, 0.26], [0, roof + 0.06, -0.14], 0.03);
  k.box("trim", [0.2, 0.05, 0.18], [0, roof + 0.04, 0.18], 0.02);
  for (const x of [-0.12, 0.12])
    k.tube("metal", [x, floor + 0.1, -0.52], [x, roof, -0.52], 0.018);
  for (let i = 0; i < 6; i++)
    k.tube("metal", [-0.12, floor + 0.16 + i * 0.14, -0.52], [0.12, floor + 0.16 + i * 0.14, -0.52], 0.014);
  k.box("metal", [0.9, 0.08, 0.06], [0, -0.34, 0.49], 0.02);
  fender(k, m, m.fz, 0.5);
  fender(k, m, m.rz, 0.5);
}

/** Farm tractor: narrow nose, glass cab, a stack up front and fat rear fenders. */
function buildTractor(k: Kit, m: Mounts) {
  const roof = roofY("tractor");
  // Narrow hood with a barred grille and a stack of front weights.
  k.loft("paint", [
    [0.08, 0.28, -0.2, 0.06],
    [0.3, 0.27, -0.2, 0.05],
    [0.5, 0.24, -0.16, -0.02],
  ]);
  k.box("dark", [0.34, 0.16, 0.04], [0, -0.1, 0.5], 0.012);
  for (let i = 0; i < 5; i++)
    k.box("metal", [0.04, 0.14, 0.03], [-0.12 + i * 0.06, -0.1, 0.512], 0.006);
  for (let i = 0; i < 4; i++)
    k.box("dark", [0.4, 0.05, 0.08], [0, -0.26 - i * 0.06, 0.49], 0.012);
  k.sides((s) => {
    k.box("lamp", [0.09, 0.07, 0.03], [s * 0.19, 0.0, 0.505], 0.012);
    k.box("red", [0.08, 0.07, 0.03], [s * 0.22, 0.3, -0.36], 0.012);
  });
  // Exhaust stack beside the hood, with a rain cap on top.
  k.tube("metal", [0.3, -0.06, 0.26], [0.3, roof + 0.06, 0.26], 0.03);
  k.box("metal", [0.1, 0.035, 0.1], [0.3, roof + 0.09, 0.26], 0.015);
  // Glass cab on four posts, with a roof and two work lights.
  k.box("paint", [0.66, 0.12, 0.5], [0, -0.16, -0.14], 0.03);
  k.loft("glass", [
    [-0.36, 0.32, -0.1, roof - 0.04],
    [-0.3, 0.34, -0.1, roof - 0.02],
    [0.02, 0.34, -0.1, roof - 0.02],
    [0.08, 0.31, -0.1, roof - 0.08],
  ]);
  k.sides((s) => {
    k.tube("paint", [s * 0.33, -0.1, 0.06], [s * 0.32, roof, 0.02], 0.026);
    k.tube("paint", [s * 0.33, -0.1, -0.36], [s * 0.32, roof, -0.32], 0.026);
    k.tube("paint", [s * 0.32, roof, 0.02], [s * 0.32, roof, -0.32], 0.024);
    k.box("lamp", [0.08, 0.06, 0.05], [s * 0.24, roof + 0.03, 0.04], 0.012);
    // Steps up to the cab door.
    for (let i = 0; i < 2; i++)
      k.box("metal", [0.12, 0.02, 0.14], [s * 0.36, -0.24 - i * 0.1, -0.1], 0.008);
  });
  k.box("paint", [0.72, 0.05, 0.46], [0, roof + 0.02, -0.15], 0.02);
  k.box("seat", [0.22, 0.08, 0.22], [0, -0.06, -0.16], 0.03);
  k.box("seat", [0.22, 0.26, 0.07], [0, 0.06, -0.26], 0.03);
  // Fat arches over the drive wheels, the part that says "tractor".
  k.sides((s) => {
    k.box("paint", [0.14, 0.1, 0.62], [s * 0.42, m.y + m.r * 0.92, m.rz], 0.04);
    k.box("paint", [0.13, 0.44, 0.1], [s * 0.42, m.y + m.r * 0.6, m.rz + 0.28], 0.04);
    k.box("paint", [0.13, 0.44, 0.1], [s * 0.42, m.y + m.r * 0.6, m.rz - 0.28], 0.04);
  });
  // Three point hitch, drawbar and the power take off stub.
  k.box("dark", [0.5, 0.16, 0.14], [0, -0.16, -0.46], 0.03);
  k.sides((s) => k.tube("metal", [s * 0.2, -0.12, -0.4], [s * 0.26, -0.3, -0.56], 0.026));
  k.tube("metal", [0, -0.02, -0.44], [0, -0.12, -0.58], 0.02);
  k.tube("metal", [0, -0.3, -0.46], [0, -0.3, -0.6], 0.025);
  fender(k, m, m.fz, 0.34);
}

/** Pickup body specs in meters (see carBodies.ts). */
/** Monster truck running gear: frame, solid axles, coil-overs, links, a cage. */
function monsterChassis(k: MeterKit) {
  const w = wheelsOf("monster");
  // Open tube chassis under the body: upper and lower rails tied by a
  // truss, so daylight shows between the body and the axles.
  k.sides((s) => {
    k.tube("frame", [s * 0.36, -0.55, 2.25], [s * 0.36, -0.55, -1.75], 0.05);
    k.tube("frame", [s * 0.28, -0.95, 1.6], [s * 0.28, -0.95, -1.6], 0.05);
    for (const z of [-1.6, -0.8, 0, 0.8, 1.6]) k.tube("frame", [s * 0.28, -0.95, z], [s * 0.36, -0.55, z + 0.4], 0.035);
  });
  for (const z of [-1.6, 0, 1.6]) k.tube("frame", [-0.28, -0.95, z], [0.28, -0.95, z], 0.04);
  for (const z of [w.fz, w.rz]) {
    k.tube("metal", [-w.x + 0.15, w.y, z], [w.x - 0.15, w.y, z], 0.1);
    k.add("metal", ellipsoid([0.26, 0.24, 0.24], [0, w.y, z]));
    k.sides((s) => {
      for (const dz of [-0.22, 0.22]) {
        const top: Point = [s * 0.3, -0.6, z + dz];
        const bottom: Point = [s * 0.4, w.y + 0.12, z + dz * 0.6];
        k.tube("metal", top, bottom, 0.045);
        // Far away the coil-overs are plain struts.
        if (detailLevel() >= 1) k.add("spring", ...coilRings(top, bottom, 0.09, detailLevel() >= 2 ? 9 : 5));
      }
      k.tube("frame", [s * 0.28, -0.9, 0], [s * 0.38, w.y, z], 0.045);
    });
  }
  k.tube("metal", [0, w.y + 0.05, w.fz - 0.25], [0, w.y + 0.05, w.rz + 0.25], 0.06);
}

/** Hitch balls for the big rigs and tractors, on the frame end or drawbar. */
function rigBalls(): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {};
  for (const id of ["semi", "firetruck", "rv"]) {
    const w = wheelsOf(id);
    const [, ro] = HEAVY_OVERHANG[id];
    const y = id === "semi" ? 1.1 : id === "firetruck" ? 0.72 : 0.62;
    out[id] = [w.ground + y, w.rz - ro - 0.12];
  }
  for (const id of ["tractor", "midtractor"]) {
    const w = wheelsOf(id, 0.42);
    const s = w.rr / 0.95;
    out[id] = [w.ground + 0.58 * s, w.rz - w.rr * 0.65 - 0.4 * s];
  }
  return out;
}

/** Hitch ball just behind each meter-built rear bumper, as [y, z] in meters. */
const BALL_AT: Record<string, [number, number]> = {
  truck: [wheelsOf("truck").ground + 0.52, wheelsOf("truck").rz - 1.53],
  monster: [-0.45, -1.88],
  lambo: [wheelsOf("lambo").ground + 0.3, wheelsOf("lambo").rz - 1.0],
  muscle: [wheelsOf("muscle").ground + 0.3, wheelsOf("muscle").rz - 1.28],
  racecar: [wheelsOf("racecar").ground + 0.24, wheelsOf("racecar").rz - 1.2],
  utv: [wheelsOf("utv").ground + 0.5, wheelsOf("utv").rz - 0.52],
  ...rigBalls(),
};

/**
 * Snorkel routes in meters, from the intake at the fender up the right-hand
 * windshield pillar to the ram head above the roof line (see accessories.ts).
 */
function tractorSnorkel(id: string): [number, Point[]] {
  const w = wheelsOf(id, 0.42);
  const s = w.rr / 0.95;
  const up = (h: number) => w.ground + h * s;
  const cabFront = w.rz + 0.55 * s;
  const half = Math.min(0.62 * s, w.rx - w.rr * 0.48 + 0.08);
  return [
    0.06 * s,
    [
      [-(0.42 * s + 0.04), up(1.55), cabFront + 0.45 * s],
      [-(half + 0.08), up(1.75), cabFront + 0.06],
      [-(half + 0.04), up(3.15), cabFront + 0.06],
    ],
  ];
}
/** Bolt-on anchors on the F-250 (f250Body.ts), in meters. */
function truckAnchorMeters(): Anchors {
  const w = wheelsOf("truck");
  const up = (h: number) => w.ground + h;
  return { roof: up(2.03), flank: up(1.05), flankX: 1.02, floor: up(0.5), deck: up(1.49), nose: w.fz + 0.94, grille: up(1.1), bumper: up(0.68) };
}
/**
 * Anchors for the real-car bodies (realCars.ts): heights from the ground,
 * `nose` as the overhang ahead of the front axle.
 */
function carAnchorMeters(id: string, a: Anchors): Anchors {
  const w = wheelsOf(id);
  const up = (h: number) => w.ground + h;
  return { roof: up(a.roof), flank: up(a.flank), flankX: a.flankX, floor: up(a.floor), deck: up(a.deck), nose: w.fz + a.nose, grille: up(a.grille), bumper: up(a.bumper) };
}
/** A car snorkel from the front fender up the passenger A-pillar. */
function carSnorkel(id: string, r: number, fender: number, belt: number, roof: number, cowlBack: number): [number, Point[]] {
  const w = wheelsOf(id);
  const up = (h: number) => w.ground + h;
  const cowl = w.fz - cowlBack;
  return [r, [[-0.97, up(fender), cowl + 0.6], [-0.97, up(belt), cowl + 0.15], [-0.7, up(roof - 0.05), cowl - 0.6], [-0.68, up(roof + 0.15), cowl - 0.6]]];
}
/** F-250 snorkel: up the passenger A-pillar from the fender (meters). */
function truckSnorkel(): [number, Point[]] {
  const w = wheelsOf("truck");
  const up = (h: number) => w.ground + h;
  const cowl = w.fz - 0.78;
  return [0.055, [[-1.03, up(1.15), cowl + 0.55], [-1.05, up(1.4), cowl + 0.12], [-0.93, up(1.95), cowl - 0.4], [-0.91, up(2.2), cowl - 0.4]]];
}
/** The X3's intake snorkel climbs the driver-side cage behind the seat. */
function utvSnorkel(): [number, Point[]] {
  const w = wheelsOf("utv");
  const up = (h: number) => w.ground + h;
  return [0.045, [[-0.84, up(1.1), -0.86], [-0.86, up(1.28), -0.84], [-0.74, up(1.62), -0.74], [-0.73, up(1.8), -0.74]]];
}
const SNORKEL_PATHS: Record<string, [number, Point[]]> = {
  truck: truckSnorkel(),
  monster: [0.06, [[-1.0, 0.1, 1.6], [-1.03, 0.35, 1.17], [-0.93, 0.92, 0.7], [-0.91, 1.18, 0.7]]],
  utv: utvSnorkel(),
  lambo: carSnorkel("lambo", 0.045, 0.62, 0.78, 1.165, 0.42),
  muscle: carSnorkel("muscle", 0.05, 0.75, 0.97, 1.43, 1.25),
  racecar: carSnorkel("racecar", 0.05, 0.65, 0.86, 1.27, 0.95),
  semi: [0.08, [[-1.22, -0.7, 2.6], [-1.24, -0.12, 1.9], [-1.17, 0.62, 1.45], [-1.15, 0.92, 1.45]]],
  firetruck: [0.08, [[-1.28, -1.0, 4.2], [-1.3, 0.3, 4.35], [-1.3, 0.87, 4.35]]],
  rv: [0.07, [[-1.03, -1.2, 3.7], [-1.04, -0.78, 3.3], [-0.97, -0.1, 2.85], [-0.96, 0.12, 2.85]]],
  tractor: tractorSnorkel("tractor"),
  midtractor: tractorSnorkel("midtractor"),
};
const SNORKEL_CACHE = new Map<string, Record<string, THREE.BufferGeometry>>();
function snorkelGeometry(id: string) {
  let g = SNORKEL_CACHE.get(id);
  if (!g) {
    const [radius, path] = SNORKEL_PATHS[id];
    const b: Buckets = {};
    snorkel(new MeterKit(b), path, radius, 1);
    const { width, height, length } = tuningFor(id).chassis;
    for (const list of Object.values(b))
      list.forEach((piece) => piece.scale(1 / width, 1 / height, 1 / length));
    g = mergeBuckets(b);
    SNORKEL_CACHE.set(id, g);
  }
  return g;
}

/** Rides built in meters with real proportions (carBodies.ts). */
/** Driver seats found while building each body (see MeterKit.driverSeat). */
const SEATS = new Map<string, DriverSeat>([
  // The giant 4WD tractor is still drawn in the normalized box: its seat and
  // wheel in meters, read off FarmMachineModel's cab (6.2 x 2.3 m chassis).
  [
    "bigtractor",
    { pelvis: [0, -0.47, -0.3], wheel: [0, -0.2, 0.3], tilt: -0.8, radius: 0.2, lean: -0.12, floorDrop: 0.36 },
  ],
]);
/** The driver's seat for a ride with a cab or cockpit, if it has one. */
export function driverSeatFor(id: string): DriverSeat | undefined {
  partsFor(id);
  return SEATS.get(id);
}

const METER_BODIES: Record<string, (k: MeterKit) => void> = {
  truck: (k) => buildF250Body(k, wheelsOf("truck")),
  monster: (k) => {
    buildRamMonsterBody(k, wheelsOf("monster"));
    monsterChassis(k);
  },
  lambo: (k) => buildHuracanBody(k, wheelsOf("lambo", 0.4)),
  muscle: (k) => buildChallengerBody(k, wheelsOf("muscle", 0.4)),
  racecar: (k) => buildCupCarBody(k, wheelsOf("racecar", 0.4)),
  // The Tesla Cybertruck: flat brushed-steel facets (cybertruckBody.ts).
  cybertruck: (k) => buildCybertruckBody(k, wheelsOf("cybertruck", 0.4)),
  utv: (k) => buildMaverickBody(k, wheelsOf("utv")),
  tractor: (k) => buildTractorBody(k, wheelsOf("tractor", 0.42)),
  midtractor: (k) => buildTractorBody(k, wheelsOf("midtractor", 0.42)),
  combine: (k) => buildCombineBody(k, wheelsOf("combine", 0.42), false),
  bigcombine: (k) => buildCombineBody(k, wheelsOf("bigcombine", 0.42), true),
  semi: (k) => buildSemiBody(k, wheelsOf("semi")),
  firetruck: (k) => buildFireTruckBody(k, wheelsOf("firetruck")),
  rv: (k) => buildRvBody(k, wheelsOf("rv")),
  // RV Town's 40-foot Class A coach and the Class B camper van (rvBodies.ts).
  classa: (k) => buildClassABody(k, wheelsOf("classa")),
  classb: (k) => buildClassBBody(k, wheelsOf("classb")),
};

/**
 * Anchor points for bolt-ons on the meter-built bodies, in the normalized
 * box: roof top, flank height, flank X, underside, rear deck, nose Z and the
 * grille / bumper heights. Rides not listed use the old shape helpers.
 */
type Anchors = {
  roof: number;
  flank: number;
  flankX: number;
  floor: number;
  deck: number;
  nose: number;
  grille: number;
  bumper: number;
};
function metersToAnchors(id: string, a: Anchors): Anchors {
  const { length: L, height: H, width: W } = tuningFor(id).chassis;
  return {
    roof: a.roof / H,
    flank: a.flank / H,
    flankX: a.flankX / W,
    floor: a.floor / H,
    deck: a.deck / H,
    nose: a.nose / L,
    grille: a.grille / H,
    bumper: a.bumper / H,
  };
}
const ANCHORS: Record<string, Anchors> = {
  truck: metersToAnchors("truck", truckAnchorMeters()),
  monster: metersToAnchors("monster", { roof: 0.98, flank: -0.05, flankX: 0.99, floor: -0.6, deck: 0.33, nose: 2.47, grille: 0.0, bumper: -0.38 }),
  lambo: metersToAnchors("lambo", carAnchorMeters("lambo", { roof: 1.165, flank: 0.55, flankX: 0.97, floor: 0.11, deck: 0.96, nose: 1.0, grille: 0.24, bumper: 0.2 })),
  muscle: metersToAnchors("muscle", carAnchorMeters("muscle", { roof: 1.45, flank: 0.6, flankX: 0.96, floor: 0.2, deck: 0.99, nose: 0.92, grille: 0.7, bumper: 0.34 })),
  racecar: metersToAnchors("racecar", carAnchorMeters("racecar", { roof: 1.28, flank: 0.5, flankX: 0.99, floor: 0.1, deck: 0.93, nose: 1.0, grille: 0.36, bumper: 0.2 })),
  utv: metersToAnchors("utv", maverickAnchors(wheelsOf("utv"))),
  ...Object.fromEntries(
    ["tractor", "midtractor", "combine", "bigcombine"].map((id) => [
      id,
      metersToAnchors(id, farmAnchorMeters(id, wheelsOf(id, 0.42))),
    ]),
  ),
  ...Object.fromEntries(
    ["semi", "firetruck", "rv"].map((id) => [
      id,
      metersToAnchors(id, heavyAnchorMeters(id, wheelsOf(id))),
    ]),
  ),
};

/**
 * Rides drawn with the smooth real-car surfaces (realBody.ts). Parked ones
 * far from the camera swap to a coarser build of the same surface.
 */
export const REAL_BODIES = new Set(["truck", "lambo", "muscle", "racecar", "utv", "cybertruck", "tractor", "midtractor", "monster", "semi", "combine", "bigcombine", "rv", "classa", "classb"]);
/** Beyond this many meters a parked real body draws its far version. */
export const FAR_LOD_METERS = 60;
/** Surface detail: the ride you drive, a parked one nearby, a far one. */
export type BodyDetail = "full" | "parked" | "far";
const RESOLUTION: Record<BodyDetail, number> = { full: 0.6, parked: 0.3, far: 0.15 };
const RAW = new Map<string, Record<string, THREE.BufferGeometry>>();
function partsFor(id: string, level: BodyDetail = "full") {
  const key = `${id}|${level}`;
  let parts = CACHE.get(key);
  if (!parts) {
    // Only the smooth real bodies rebuild per level; the rest share one build.
    const rawKey = REAL_BODIES.has(id) ? key : id;
    let raw = RAW.get(rawKey);
    if (!raw) {
      raw = build(id, REAL_BODIES.has(id) ? RESOLUTION[level] : 1);
      RAW.set(rawKey, raw);
    }
    // Few draw calls per ride: finishes folded into vertex-colored meshes.
    parts = collapseBuckets(raw, level === "full");
    CACHE.set(key, parts);
  }
  return parts;
}
const lodPoint = new THREE.Vector3();
/** True while this parked ride is far from the camera (with some slack). */
/** Rides whose inside is worth drawing when you walk right up to them parked. */
const WALK_UP_INTERIORS = new Set(["rv"]);
/** Within this many meters a parked walk-up ride draws its full inside. */
const CLOSE_LOD_METERS = 14;
/** Which version a parked ride draws: far away, normal, or right beside it. */
function useParkedLod(enabled: boolean, walkUp: boolean, ref: RefObject<THREE.Group | null>) {
  const [band, setBand] = useState<"far" | "parked" | "close">("parked");
  const wait = useRef(0);
  useFrame(({ camera }, dt) => {
    if (!enabled || !ref.current) return;
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.5;
    const d = ref.current.getWorldPosition(lodPoint).distanceTo(camera.position);
    // A little slack either way so a ride on the line does not flicker.
    const next =
      d > (band === "far" ? FAR_LOD_METERS - 8 : FAR_LOD_METERS)
        ? "far"
        : walkUp && d < (band === "close" ? CLOSE_LOD_METERS + 4 : CLOSE_LOD_METERS)
          ? "close"
          : "parked";
    if (next !== band) setBand(next);
  });
  return enabled ? band : "parked";
}

function build(id: string, res = 1) {
  setBodyResolution(res);
  try {
    return buildAt(id);
  } finally {
    setBodyResolution(1);
  }
}

function buildAt(id: string) {
  const p: Parts = {
    paint: [],
    dark: [],
    metal: [],
    glass: [],
    lamp: [],
    red: [],
    seat: [],
    trim: [],
    // Second color for farm machine stripes and reels (FarmMachineModel.tsx).
    accent: [],
  };
  const box = (m: string, s: Point, a: Point, radius = 0, rot?: Point) =>
    p[m].push(
      radius || rot
        ? rounded(s, a, radius || 0.008, rot)
        : new THREE.BoxGeometry(...s).translate(...a),
    );
  const tube = (m: string, a: Point, b: Point, r = 0.015) =>
    p[m].push(bar(a, b, r));
  const bicycle = id === "bike" || BIKES.some(([key]) => key === id);
  const meterBody = METER_BODIES[id];
  if (meterBody) {
    const mb: Buckets = {};
    const kit = new MeterKit(mb);
    meterBody(kit);
    if (kit.seat) SEATS.set(id, kit.seat);
    const { width, height, length } = tuningFor(id).chassis;
    for (const [key, list] of Object.entries(mb))
      for (const g of list) (p[key] ??= []).push(g.scale(1 / width, 1 / height, 1 / length));
  } else if (bicycle || id === "moto") {
    // Real-proportioned frames in meters (bikeBodies.ts). The bike group only
    // stretches Z (by chassis length / 1.7), so undo that here.
    const mb: Buckets = {};
    const kit = new MeterKit(mb);
    if (id === "moto") buildMotorcycle(kit);
    else buildBicycle(kit, id);
    const zScale = tuningFor(id).chassis.length / 1.7;
    for (const [key, list] of Object.entries(mb))
      for (const g of list) (p[key] ??= []).push(g.scale(1, 1, 1 / zScale));
  } else if (id === "semi") {
    buildSemi(kitFor(p), mounts(id));
  } else if (id === "firetruck") {
    buildFireTruck(kitFor(p), mounts(id));
  } else if (id === "rv") {
    buildRV(kitFor(p), mounts(id));
  } else if (id === "tractor") {
    buildTractor(kitFor(p), mounts(id));
  } else if (isFarmMachine(id)) {
    buildFarmMachine(id, kitFor(p), mounts(id));
  } else {
    // Fallback shell for any ride without its own builder.
    const sport = false;
    // Normalized chassis envelope X +/- .5, Z +/- .5. Heights are relative to chassis height.
    p.paint.push(
      body([
        [-0.49, 0.44, -0.35, -0.04],
        [-0.33, 0.5, -0.42, 0.02],
        [0.29, 0.49, -0.42, 0.06],
        [0.49, 0.4, -0.32, sport ? -0.03 : 0.02],
      ]),
    );
    box("dark", [0.83, 0.12, 0.88], [0, -0.4, 0]);
    const cabBack = -0.26,
      cabFront = 0.17,
      cabHeight = sport ? 0.35 : 0.61;
    p.glass.push(
      body([
        [cabBack, 0.38, 0.02, cabHeight * 0.82],
        [cabBack + 0.065, 0.35, 0.03, cabHeight],
        [cabFront - 0.09, 0.34, 0.035, cabHeight],
        [cabFront, 0.41, 0.02, 0.07],
      ]),
    );
    box(
      "paint",
      [0.7, 0.045, Math.max(0.08, cabFront - cabBack - 0.14)],
      [0, cabHeight + 0.02, (cabFront + cabBack) / 2 - 0.015],
    );
    for (const s of [-1, 1]) {
      tube(
        "paint",
        [s * 0.4, 0.02, cabBack],
        [s * 0.35, cabHeight, cabBack + 0.065],
        0.022,
      );
      tube(
        "paint",
        [s * 0.35, cabHeight, cabBack + 0.065],
        [s * 0.34, cabHeight, cabFront - 0.09],
        0.021,
      );
      tube(
        "paint",
        [s * 0.34, cabHeight, cabFront - 0.09],
        [s * 0.41, 0.02, cabFront],
        0.023,
      );
      box(
        "dark",
        [0.018, 0.016, 0.18],
        [s * 0.49, -0.08, (cabBack + cabFront) / 2],
      );
      box("metal", [0.018, 0.025, 0.065], [s * 0.5, -0.01, cabBack + 0.09]);
      tube(
        "dark",
        [s * 0.41, 0.19, cabFront - 0.02],
        [s * 0.55, 0.2, cabFront - 0.02],
        0.014,
      );
      box("paint", [0.1, 0.065, 0.065], [s * 0.56, 0.2, cabFront - 0.02]);
      box("lamp", [0.2, 0.055, 0.027], [s * 0.29, -0.085, 0.493]);
      box("red", [0.15, 0.055, 0.024], [s * 0.32, -0.08, -0.492]);
      box("seat", [0.24, 0.1, 0.2], [s * 0.2, 0.015, (cabBack + cabFront) / 2]);
      box("seat", [0.24, 0.23, 0.06], [s * 0.2, 0.12, cabBack + 0.065]);
    }
    for (let i = 0; i < 7; i++)
      box("metal", [0.42, 0.012, 0.012], [0, -0.23 + i * 0.022, 0.496]);
    box("dark", [0.85, 0.05, 0.03], [0, -0.3, 0.49]);
  }
  return mergeBuckets(p, id === "utv" ? 0.7 : 0.5);
}
/** The merged body geometry per material for one ride, exposed for model tests. */
export { build as buildLandVehicleParts };
/** The drawn (folded) parts of one ride at one detail level, for model tests. */
export { partsFor as landVehiclePartsAt };
// One shared canvas number for the stock car's doors.
let raceNumber: THREE.CanvasTexture | null = null;
function raceNumberTexture() {
  if (raceNumber || typeof document === "undefined") return raceNumber;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#f3efe2";
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#1b2430";
  ctx.font = "800 92px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("3", 64, 70);
  raceNumber = new THREE.CanvasTexture(c);
  raceNumber.colorSpace = THREE.SRGBColorSpace;
  return raceNumber;
}
/** Race number on both doors, kept round inside the stretched body group. */
function RaceNumbers({ tuning }: { tuning: VehicleTuning }) {
  const map = raceNumberTexture();
  if (!map) return null;
  const tall = 0.4,
    long = (tall * tuning.chassis.height) / tuning.chassis.length;
  return (
    <>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * 0.51, flankY("racecar"), -0.02]}
          rotation={[0, (side * Math.PI) / 2, 0]}
        >
          <planeGeometry args={[long, tall]} />
          <meshStandardMaterial
            map={map}
            transparent
            alphaTest={0.5}
            roughness={0.4}
          />
        </mesh>
      ))}
    </>
  );
}
/** Roof height of each cab built above, so bolt-ons sit on top and not through it. */
function roofY(id: string) {
  if (ANCHORS[id]) return ANCHORS[id].roof;
  const farm = farmRoofY(id);
  if (farm !== undefined) return farm;
  if (id === "semi") return 0.38;
  if (id === "firetruck") return 0.3;
  if (id === "rv") return 0.42;
  if (id === "tractor") return 0.62;
  if (id === "utv") return 0.95;
  if (id === "lambo") return 0.11;
  if (["racecar", "muscle"].includes(id)) return 0.35;
  if (id === "truck" || id === "monster") return 0.52;
  return 0.61;
}

// One knobby ring per wheel radius, shared by every ride running mud tires.
const RING_CACHE = new Map<number, THREE.BufferGeometry>();
function ringGeometry(radius: number) {
  const cached = RING_CACHE.get(radius);
  if (cached) return cached;
  const pieces: THREE.BufferGeometry[] = [];
  const carcass = new THREE.TorusGeometry(radius * 0.9, radius * 0.3, 8, 20);
  pieces.push(carcass.rotateY(Math.PI / 2));
  for (let i = 0; i < 12; i++)
    pieces.push(
      new THREE.BoxGeometry(radius * 0.95, radius * 0.18, radius * 0.34)
        .translate(0, radius * 1.15, 0)
        .rotateX((i * Math.PI) / 6),
    );
  const merged = combine(pieces);
  RING_CACHE.set(radius, merged);
  return merged;
}

/**
 * Fat mud tires slipped over the stock wheels. Rendered outside the stretched
 * body group so the rings stay round and sit exactly where the wheels sit.
 */
export function MudTireRings({
  tuning,
  twoWheels = false,
}: {
  tuning: VehicleTuning;
  twoWheels?: boolean;
}) {
  const geometry = ringGeometry(tuning.wheelRadius);
  return (
    <group name="mud-tires">
      {tuning.wheelPositions.map((mount, i) =>
        twoWheels && i % 2 ? null : (
          <mesh
            key={i}
            geometry={geometry}
            position={[
              twoWheels ? 0 : mount[0],
              mount[1] - tuning.suspension.restLength,
              mount[2],
            ]}
            castShadow
          >
            <meshStandardMaterial color="#151814" roughness={0.97} />
          </mesh>
        ),
      )}
    </group>
  );
}

// One rim face per radius and style, shared by every wheel running them.
const RIM_CACHE = new Map<string, THREE.BufferGeometry>();
function rimGeometry(radius: number, style: "chrome" | "black") {
  const key = `${radius}:${style}`;
  const cached = RIM_CACHE.get(key);
  if (cached) return cached;
  const pieces: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const x = side * radius * 0.34;
    const lip = new THREE.TorusGeometry(radius * 0.74, radius * 0.06, 8, 24);
    pieces.push(lip.rotateY(Math.PI / 2).translate(x, 0, 0));
    const hub = new THREE.CylinderGeometry(
      radius * 0.22,
      radius * 0.22,
      radius * 0.1,
      16,
    );
    pieces.push(hub.rotateZ(Math.PI / 2).translate(x, 0, 0));
    if (style === "chrome") {
      // Five tapered spokes: the shape a kid reads instantly as a fancy wheel.
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        pieces.push(
          bar(
            [x, 0, 0],
            [x, Math.sin(a) * radius * 0.72, Math.cos(a) * radius * 0.72],
            radius * 0.11,
            radius * 0.06,
          ),
        );
      }
    } else {
      // Blackout wheels are a solid dish with five bolt heads.
      const dish = new THREE.CylinderGeometry(
        radius * 0.72,
        radius * 0.64,
        radius * 0.08,
        22,
      );
      pieces.push(dish.rotateZ(Math.PI / 2).translate(x * 0.86, 0, 0));
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        const bolt = new THREE.CylinderGeometry(
          radius * 0.045,
          radius * 0.045,
          radius * 0.06,
          8,
        );
        pieces.push(
          bolt
            .rotateZ(Math.PI / 2)
            .translate(
              x * 1.1,
              Math.sin(a) * radius * 0.24,
              Math.cos(a) * radius * 0.24,
            ),
        );
      }
    }
  }
  const merged = combine(pieces);
  RIM_CACHE.set(key, merged);
  return merged;
}

/**
 * Upgraded wheel faces slipped over the stock rims. Like the mud tires these
 * live outside the stretched body group so they stay round.
 */
export function RimUpgrade({
  tuning,
  style,
  twoWheels = false,
}: {
  tuning: VehicleTuning;
  style: "chrome" | "black";
  twoWheels?: boolean;
}) {
  const geometry = rimGeometry(tuning.wheelRadius, style);
  return (
    <group name={`rims-${style}`}>
      {tuning.wheelPositions.map((mount, i) =>
        twoWheels && i % 2 ? null : (
          <mesh
            key={i}
            geometry={geometry}
            position={[
              twoWheels ? 0 : mount[0],
              mount[1] - tuning.suspension.restLength,
              mount[2],
            ]}
            castShadow
          >
            <meshStandardMaterial
              color={style === "chrome" ? "#e9eef0" : "#16181a"}
              metalness={style === "chrome" ? 0.95 : 0.45}
              roughness={style === "chrome" ? 0.12 : 0.5}
            />
          </mesh>
        ),
      )}
    </group>
  );
}

/** Which rim upgrade is bolted on, if any. Chrome wins when both are owned. */
export function rimStyle(parts: string[]): "chrome" | "black" | null {
  if (parts.includes("rims-chrome")) return "chrome";
  if (parts.includes("rims-black")) return "black";
  return null;
}

// One shared flame sticker, drawn once onto a transparent canvas.
let flameMap: THREE.CanvasTexture | null = null;
function flameTexture() {
  if (flameMap || typeof document === "undefined") return flameMap;
  const c = document.createElement("canvas");
  c.width = 384;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  // Three licking tongues, drawn twice so a yellow core sits inside orange.
  const tongue = (scale: number, color: string) => {
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 110;
      ctx.beginPath();
      ctx.moveTo(x - 46 * scale, 118);
      ctx.quadraticCurveTo(x - 20 * scale, 40, x + 60 * scale, 14);
      ctx.quadraticCurveTo(x + 6 * scale, 54, x + 40 * scale, 62);
      ctx.quadraticCurveTo(x - 4 * scale, 76, x + 24 * scale, 104);
      ctx.quadraticCurveTo(x + 4 * scale, 96, x + 20 * scale, 118);
      ctx.closePath();
      ctx.fill();
    }
  };
  tongue(1, "#ff6a12");
  tongue(0.62, "#ffd14a");
  flameMap = new THREE.CanvasTexture(c);
  flameMap.colorSpace = THREE.SRGBColorSpace;
  return flameMap;
}

/**
 * Flame stickers down both flanks. `ratio` is world height per Y unit divided
 * by world length per Z unit, so the flames stay the right shape on a body
 * group that is stretched differently in each direction.
 */
export function FlameDecals({
  x,
  y,
  z,
  height,
  ratio,
}: {
  x: number;
  y: number;
  z: number;
  height: number;
  ratio: number;
}) {
  const map = flameTexture();
  if (!map) return null;
  // The canvas is three times as wide as it is tall.
  const long = height * ratio * 3;
  return (
    <>
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          position={[side * x, y, z]}
          rotation={[0, (side * Math.PI) / 2, 0]}
        >
          <planeGeometry args={[long, height]} />
          <meshStandardMaterial
            map={map}
            transparent
            alphaTest={0.35}
            roughness={0.5}
            side={THREE.DoubleSide}
          />
        </mesh>
      ))}
    </>
  );
}

/** The underside of each body, so an underglow strip sits just below it. */
function floorY(id: string) {
  if (ANCHORS[id]) return ANCHORS[id].floor;
  if (id === "lambo") return -0.9;
  if (id === "utv") return -0.42;
  return -0.5;
}

/**
 * Height of the flat flank on each body, so stripes and flame stickers land on
 * sheet metal instead of disappearing inside it.
 */
function flankY(id: string) {
  if (ANCHORS[id]) return ANCHORS[id].flank;
  if (id === "lambo") return -0.33;
  if (id === "semi") return -0.18;
  if (id === "firetruck") return -0.14;
  if (id === "rv") return 0.0;
  if (id === "tractor") return -0.1;
  if (id === "utv") return -0.08;
  if (id === "truck" || id === "monster") return -0.12;
  return -0.04;
}

/** Rear deck height, so a spoiler stands on the trunk and not through the roof. */
function deckY(id: string) {
  if (ANCHORS[id]) return ANCHORS[id].deck;
  return id === "lambo" ? -0.04 : 0.12;
}

/** Simple primitive bolt-ons in the normalized chassis box (X and Z are +/- 0.5). */
function CarAttachments({
  id,
  parts,
  tuning,
}: {
  id: string;
  parts: string[];
  tuning: VehicleTuning;
}) {
  const roof = roofY(id);
  const anchor = ANCHORS[id];
  const noseZ = anchor?.nose ?? 0.5,
    noseY = anchor?.grille ?? -0.11,
    bumperY = anchor?.bumper ?? -0.26,
    flankX = anchor?.flankX ?? 0.507;
  const has = (part: string) => hasPart({ parts }, part);
  return (
    <group name="bolt-ons">
      {has("radiator") && (
        <>
          <mesh position={[0, noseY, noseZ]}>
            <boxGeometry args={[0.54, 0.26, 0.05]} />
            <meshStandardMaterial
              color="#ff8a2b"
              emissive="#ff6a00"
              emissiveIntensity={2}
              roughness={0.4}
            />
          </mesh>
          <pointLight
            position={[0, noseY, noseZ + 0.12]}
            color="#ff8b3d"
            intensity={6}
            distance={4}
            decay={2}
          />
        </>
      )}
      {has("bumper-guard") && (
        <mesh position={[0, bumperY, noseZ + 0.05]} castShadow>
          <boxGeometry args={[0.95, 0.11, 0.07]} />
          <meshStandardMaterial
            color="#8d9496"
            metalness={0.8}
            roughness={0.3}
          />
        </mesh>
      )}
      {has("winch") && (
        <mesh
          position={[0, (bumperY + noseY) / 2, noseZ + 0.04]}
          rotation={[0, 0, Math.PI / 2]}
          castShadow
        >
          <cylinderGeometry args={[0.07, 0.07, 0.3, 10]} />
          <meshStandardMaterial
            color="#3a4245"
            metalness={0.7}
            roughness={0.4}
          />
        </mesh>
      )}
      {has("snorkel") &&
        (SNORKEL_PATHS[id] ? (
          <PartMeshes parts={snorkelGeometry(id)} paint="#1d2124" />
        ) : (
          <>
            <mesh position={[0.47, (roof + 0.05) / 2, 0.2]} castShadow>
              <cylinderGeometry args={[0.045, 0.045, roof + 0.35, 8]} />
              <meshStandardMaterial color="#171b1c" roughness={0.7} />
            </mesh>
            <mesh position={[0.47, roof + 0.24, 0.24]} castShadow>
              <cylinderGeometry args={[0.075, 0.055, 0.12, 8]} />
              <meshStandardMaterial color="#171b1c" roughness={0.7} />
            </mesh>
          </>
        ))}
      {has("light-bar") && (
        <group position={[0, roof + 0.1, 0.02]}>
          <mesh castShadow>
            <boxGeometry args={[0.62, 0.07, 0.09]} />
            <meshStandardMaterial color="#20272a" roughness={0.6} />
          </mesh>
          <mesh position={[0, 0, 0.05]}>
            <boxGeometry args={[0.56, 0.045, 0.02]} />
            <meshStandardMaterial
              color="#fffbe8"
              emissive="#fff3c4"
              emissiveIntensity={2}
            />
          </mesh>
        </group>
      )}
      {has("roof-rack") && (
        <group position={[0, roof + 0.09, -0.18]}>
          <mesh castShadow>
            <boxGeometry args={[0.66, 0.03, 0.44]} />
            <meshStandardMaterial
              color="#4a5153"
              metalness={0.6}
              roughness={0.5}
            />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.32, 0.06, 0]}>
              <boxGeometry args={[0.03, 0.1, 0.44]} />
              <meshStandardMaterial
                color="#4a5153"
                metalness={0.6}
                roughness={0.5}
              />
            </mesh>
          ))}
        </group>
      )}
      {has("exhaust-stack") &&
        [-1, 1].map((side) => (
          <mesh
            key={side}
            position={[side * 0.37, roof * 0.55, -0.1]}
            castShadow
          >
            <cylinderGeometry args={[0.045, 0.05, roof + 0.55, 8]} />
            <meshStandardMaterial
              color="#b9c0c1"
              metalness={0.85}
              roughness={0.28}
            />
          </mesh>
        ))}
      {has("racing-stripes") &&
        [-1, 1].map((side) =>
          [0.06, -0.06].map((offset) => (
            <mesh
              key={`${side}${offset}`}
              position={[side * flankX, flankY(id) + offset, 0]}
            >
              <boxGeometry args={[0.012, 0.045, 0.94]} />
              <meshStandardMaterial
                color="#f4f1e6"
                roughness={0.35}
                metalness={0.1}
              />
            </mesh>
          )),
        )}
      {has("flame-decals") && (
        <FlameDecals
          x={flankX + 0.018}
          y={flankY(id)}
          z={-0.02}
          height={0.34}
          ratio={tuning.chassis.height / tuning.chassis.length}
        />
      )}
      {has("spoiler") && (
        <group position={[0, deckY(id), -0.43]}>
          {[-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.26, 0.07, 0.02]} castShadow>
              <boxGeometry args={[0.05, 0.16, 0.06]} />
              <meshStandardMaterial color="#20272a" roughness={0.5} />
            </mesh>
          ))}
          <mesh position={[0, 0.16, 0]} rotation={[0.16, 0, 0]} castShadow>
            <boxGeometry args={[0.78, 0.035, 0.14]} />
            <meshStandardMaterial
              color="#2a3134"
              metalness={0.4}
              roughness={0.35}
            />
          </mesh>
        </group>
      )}
      {has("roof-lights") &&
        [-2, -1, 0, 1, 2].map((i) => (
          <mesh key={i} position={[i * 0.1, roof + 0.045, 0.12]}>
            <boxGeometry args={[0.055, 0.035, 0.05]} />
            <meshStandardMaterial
              color="#ffb347"
              emissive="#ff9d16"
              emissiveIntensity={1.8}
            />
          </mesh>
        ))}
      {has("horn-train") &&
        [0, 1, 2].map((i) => (
          <mesh
            key={i}
            position={[(i - 1) * 0.13, roof + 0.09, -0.12]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.035, 0.075 - i * 0.012, 0.3, 10]} />
            <meshStandardMaterial
              color="#dfe6e8"
              metalness={0.92}
              roughness={0.14}
            />
          </mesh>
        ))}
      {/* Mudfest Mud Shop armor (lib/parts.ts). */}
      {has("skid-plate") && (
        <mesh position={[0, floorY(id) - 0.03, 0.12]} castShadow>
          <boxGeometry args={[0.78, 0.035, 0.62]} />
          <meshStandardMaterial color="#5d6366" metalness={0.75} roughness={0.35} />
        </mesh>
      )}
      {has("rock-sliders") &&
        [-1, 1].map((s) => (
          <mesh
            key={s}
            position={[s * (flankX + 0.03), floorY(id) + 0.02, -0.02]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <cylinderGeometry args={[0.03, 0.03, 0.5, 10]} />
            <meshStandardMaterial color="#1f2326" metalness={0.6} roughness={0.45} />
          </mesh>
        ))}
      {has("mud-flaps") &&
        [-1, 1].flatMap((s) =>
          [-0.49, 0.2].map((z) => (
            <mesh key={`${s}:${z}`} position={[s * 0.4, floorY(id) - 0.08, z]} castShadow>
              <boxGeometry args={[0.16, 0.2, 0.012]} />
              <meshStandardMaterial color="#141414" roughness={0.9} />
            </mesh>
          )),
        )}
      {has("winch-heavy") && (
        <group position={[0, (bumperY + noseY) / 2, noseZ + 0.06]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.1, 0.1, 0.42, 12]} />
            <meshStandardMaterial color="#c9a227" metalness={0.5} roughness={0.45} />
          </mesh>
          <mesh position={[0, 0, 0.08]}>
            <boxGeometry args={[0.2, 0.08, 0.04]} />
            <meshStandardMaterial color="#2b2d2f" metalness={0.7} roughness={0.35} />
          </mesh>
        </group>
      )}
      {has("underglow") && (
        <group position={[0, floorY(id), 0]}>
          <mesh>
            <boxGeometry args={[0.84, 0.02, 0.9]} />
            <meshStandardMaterial
              color="#c79bff"
              emissive="#8a2bff"
              emissiveIntensity={2.6}
              toneMapped={false}
            />
          </mesh>
          <pointLight
            color="#a259ff"
            intensity={14}
            distance={7}
            decay={2}
            position={[0, -0.12, 0]}
          />
        </group>
      )}
    </group>
  );
}

/**
 * The little chrome ball at the back, on every land vehicle but the two-wheelers.
 *
 * Hank asked for it on "every single vehicle", so it lives outside the body
 * group: that group is scaled to the chassis, and a scaled ball would stretch
 * into an egg on a long truck.
 */
export function TowBall({
  tuning,
  at,
}: {
  tuning: VehicleTuning;
  /** Optional [y, z] in meters, for bodies whose bumper sits past the chassis box. */
  at?: [number, number];
}) {
  const z = at?.[1] ?? -(tuning.chassis.length / 2 + 0.1),
    y = at?.[0] ?? -tuning.chassis.height * 0.22;
  // Ball, shank and receiver in one mesh (one draw call per ride).
  return (
    <group name="tow-ball" position={[0, y, z]}>
      <mesh geometry={towBallGeometry()} material={bucketMaterial("shiny", { paint: "#ffffff" })} castShadow />
    </group>
  );
}
let towBall: THREE.BufferGeometry | null = null;
function towBallGeometry() {
  if (!towBall) {
    const parts = collapseBuckets(
      {
        chrome: new THREE.SphereGeometry(0.075, 10, 8).toNonIndexed(),
        metal: combine([
          new THREE.CylinderGeometry(0.035, 0.045, 0.09, 8).translate(0, -0.07, 0),
          new THREE.BoxGeometry(0.22, 0.05, 0.2).translate(0, -0.13, 0.07),
        ]),
      },
      false,
    );
    towBall = parts.shiny;
  }
  return towBall;
}

export function LandVehicleModel({
  id,
  tuning,
  paint,
  lightsEnabled = true,
  detail = "full",
  mud = 0,
  parts: bolted = [],
  rvId,
}: VehicleModelProps & { id: string }) {
  const lodRef = useRef<THREE.Group>(null);
  const band = useParkedLod(detail === "parked" && REAL_BODIES.has(id), WALK_UP_INTERIORS.has(id), lodRef);
  const level: BodyDetail = detail === "full" || band === "close" ? "full" : band === "far" ? "far" : "parked";
  const parts = useMemo(() => partsFor(id, level), [id, level]);
  const bike =
    id === "bike" || id === "moto" || BIKES.some(([key]) => key === id);
  const scale: Point = bike
    ? [
        id === "kids" ? 0.8 : 1,
        id === "kids" ? 0.8 : 1,
        tuning.chassis.length / 1.7,
      ]
    : [tuning.chassis.width, tuning.chassis.height, tuning.chassis.length];
  // Springs and tires jack the whole body up; wheels stay where physics put them.
  const lift = bodyLift({ parts: bolted }, tuning.wheelRadius);
  const seat = driverSeatFor(id);
  const ball = BALL_AT[id];
  // Riding as a passenger (lib/carSeats.ts): the driver's seat stays empty.
  const passenger = useCarSeats((s) => isPassenger(id, rvId, s));
  return (
    <>
      {/* Bicycles, the dirt bike and the Sur-Ron have no hitch to show. */}
      {!bike && (
        <TowBall
          tuning={tuning}
          at={ball ? [ball[0] + lift, ball[1]] : undefined}
        />
      )}
      {/* Tires live outside the body group: a lift kit raises the body, not the wheels. */}
      {hasPart({ parts: bolted }, "tires-mud") && (
        <MudTireRings tuning={tuning} twoWheels={bike} />
      )}
      {rimStyle(bolted) && (
        <RimUpgrade
          tuning={tuning}
          style={rimStyle(bolted)!}
          twoWheels={bike}
        />
      )}
      <group ref={lodRef} name={`land-vehicle-${id}`} scale={scale} position={[0, lift, 0]}>
        {!bike && (
          <CarAttachments id={id} parts={bolted} tuning={tuning} />
        )}
        {id === "moto" && (
          <>
            {bolted.includes("racing-stripes") &&
              [-1, 1].map((side) => (
                <mesh key={side} position={[side * 0.06, 0.46, 0.05]}>
                  <boxGeometry args={[0.05, 0.02, 0.82]} />
                  <meshStandardMaterial color="#f4f1e6" roughness={0.35} />
                </mesh>
              ))}
            {bolted.includes("flame-decals") && (
              <FlameDecals x={0.2} y={0.22} z={0.06} height={0.3} ratio={0.81} />
            )}
            {bolted.includes("underglow") && (
              <group position={[0, -0.34, 0]}>
                <mesh>
                  <boxGeometry args={[0.2, 0.02, 0.9]} />
                  <meshStandardMaterial
                    color="#c79bff"
                    emissive="#8a2bff"
                    emissiveIntensity={2.6}
                    toneMapped={false}
                  />
                </mesh>
                <pointLight
                  color="#a259ff"
                  intensity={10}
                  distance={6}
                  decay={2}
                  position={[0, -0.12, 0]}
                />
              </group>
            )}
          </>
        )}
        <PartMeshes
          parts={parts}
          paint={paint}
          mud={mud}
          lights={lightsEnabled}
          accent={farmAccent(id)}
          // Tinted windows go almost black, which is the whole point of the part.
          tint={bolted.includes("window-tint")}
          shadows={detail === "full" ? "all" : "body"}
        />
        {id === "racecar" && <RaceNumbers tuning={tuning} />}
        {id === "moto" && detail === "full" && (
          <group position={bikeRiderOffset(id)}>
            <RiderModel paint={paint} helmet={helmetFor(id)} />
          </group>
        )}
        {bike && id !== "moto" && (
          // Cranks and cyclist in true meters, like the frame (undo the Z stretch).
          <group scale={[1, 1, 1.7 / tuning.chassis.length]}>
            <BicycleCrankAndRider
              id={id}
              paint={paint}
              helmet={helmetFor(id)}
              rider={detail === "full"}
              live={detail === "full"}
            />
          </group>
        )}
      </group>
      {/* A motorhome's slide-outs and awnings, in true meters (lib/rvExtras.ts). */}
      {hasRvExtras(id) && (
        <group position={[0, lift, 0]}>
          <RvExtrasModel type={id} id={rvId} paint={paint} mud={mud} />
        </group>
      )}
      {/* A tailgate or rear door that opens (lib/backDoors.ts), in true meters. */}
      {hasBack(id) && (
        <group position={[0, lift, 0]}>
          <BackDoorModel type={id} id={rvId} paint={paint} mud={mud} />
        </group>
      )}
      {seat && (
        <group position={[0, lift, 0]}>
          <SteeringWheel seat={seat} live={detail === "full"} />
          {detail === "full" && !passenger && <SeatedDriver id={id} seat={seat} />}
        </group>
      )}
    </>
  );
}
