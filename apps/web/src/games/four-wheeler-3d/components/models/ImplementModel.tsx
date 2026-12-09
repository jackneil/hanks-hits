"use client";
/**
 * Pull-behind farm tools from the Farm Equipment dealer.
 *
 * TrailerModel hands any implement id (lib/implements.ts) to this file, so
 * each one gets its own silhouette instead of a flat deck: plow shares,
 * cultivator tines, a seed hopper over coulter discs, a sprayer tank with
 * booms, a roller drum and a tipping grain trailer. The work width in
 * IMPLEMENT_SPECS sets how wide each one is drawn, so what you see is what
 * the field gets worked.
 *
 * Drawn in meters around the trailer position, +Z toward the tractor. The
 * hitch puts the trailer centre trailerLength/2 + 0.35 behind the ball, so
 * the tongue reaches exactly that far forward.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { bar, combine, rounded, type Point } from "./modelGeometry";
import { trailerLength } from "../../lib/activities";
import { implementFamily, implementSpec } from "../../lib/implements";
import { buildFarmTool, cropTub, tipperTop } from "./farmToolParts";
import { BackDoorModel } from "./BackDoorModel";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { useFourWheeler3dStore } from "../../lib/store";
import {
  HOPPER_CAPACITY,
  hopperSeed,
  spreaderLive,
} from "../../lib/grassSeed";

/** Rides that carry a spreader on a 3-point linkage instead of towing it. */
const TRACTORS = new Set(["tractor", "midtractor", "bigtractor"]);

/** Where the dirt is, measured from the trailer origin (it rides about 0.7 m up). */
const GROUND = -0.7;

type Parts = Record<
  "paint" | "frame" | "steel" | "tire" | "light",
  THREE.BufferGeometry[]
>;

/** Merged geometry per material for one farm tool. Pure, so tests can measure it. */
export function implementParts(
  type: string,
  length: number,
  /** Spreader only: a 3-point mount on a tractor, or a tow-behind on anything else. */
  towedBy: "tractor" | "truck" = "truck",
): Record<string, THREE.BufferGeometry> {
  const p: Parts = { paint: [], frame: [], steel: [], tire: [], light: [] };
  const box = (m: keyof Parts, s: Point, a: Point, r = 0.02, rot?: Point) =>
    p[m].push(rounded(s, a, r, rot));
  const tube = (m: keyof Parts, a: Point, b: Point, r = 0.04) =>
    p[m].push(bar(a, b, r));
  /** A tire on an axle along X, sitting on the ground. */
  const wheel = (x: number, z: number, radius: number, width = 0.28) => {
    p.tire.push(
      new THREE.CylinderGeometry(radius, radius, width, 20)
        .rotateZ(Math.PI / 2)
        .translate(x, GROUND + radius, z),
    );
    p.steel.push(
      new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.02, 14)
        .rotateZ(Math.PI / 2)
        .translate(x, GROUND + radius, z),
    );
  };
  /** A thin disc standing on edge, rolling along Z (coulters, crumbler rings). */
  const disc = (
    m: keyof Parts,
    x: number,
    y: number,
    z: number,
    radius: number,
  ) =>
    p[m].push(
      new THREE.CylinderGeometry(radius, radius, 0.03, 16)
        .rotateZ(Math.PI / 2)
        .translate(x, y, z),
    );
  const spec = implementSpec(type);
  if (!spec) return {};
  // The FS25-store tools draw by family (lib/farmModels.ts): the new shapes
  // live in farmToolParts.ts, the rest share the original builders below.
  const family = implementFamily(type) ?? type;
  if (buildFarmTool(p, family, spec, length))
    return Object.fromEntries(
      Object.entries(p)
        .filter(([, g]) => g.length)
        .map(([k, g]) => [k, combine(g)]),
    );
  // The spreader is small: its 12 m work width is how far it THROWS seed.
  if (type === "spreader") {
    spreaderParts(p, length, towedBy);
    return Object.fromEntries(
      Object.entries(p)
        .filter(([, g]) => g.length)
        .map(([k, g]) => [k, combine(g)]),
    );
  }
  const half = spec.workWidth / 2;
  const front = length / 2;
  const tongueTip = front + 0.35;
  // Every tool hooks up with an A-frame drawbar ending in a hitch eye.
  const aFrame = (fromZ: number, spread: number, y = 0) => {
    for (const s of [-1, 1])
      tube("frame", [s * spread, y, fromZ], [0, y, tongueTip - 0.1], 0.05);
    box("steel", [0.12, 0.06, 0.18], [0, y, tongueTip - 0.05], 0.02);
  };

  if (family === "cultivator") {
    // Two staggered toolbars of curved tines, a crumbler roller behind.
    box("paint", [spec.workWidth, 0.14, 0.14], [0, -0.05, 0.35], 0.03);
    box("paint", [spec.workWidth, 0.14, 0.14], [0, -0.05, -0.35], 0.03);
    box("paint", [0.2, 0.16, 1.0], [0, 0.0, 0], 0.03);
    for (const s of [-1, 1])
      box("paint", [0.12, 0.14, 0.9], [s * (half - 0.1), -0.05, 0], 0.03);
    for (const [row, z] of [0.35, -0.35].entries())
      for (let x = -half + 0.2 + row * 0.17; x < half - 0.1; x += 0.34) {
        tube("steel", [x, -0.08, z], [x, GROUND + 0.25, z + 0.08], 0.025);
        tube(
          "steel",
          [x, GROUND + 0.25, z + 0.08],
          [x, GROUND + 0.02, z + 0.22],
          0.022,
        );
        box("frame", [0.05, 0.03, 0.12], [x, GROUND + 0.02, z + 0.26], 0.01);
      }
    tube(
      "frame",
      [-half + 0.1, GROUND + 0.22, -0.95],
      [half - 0.1, GROUND + 0.22, -0.95],
      0.06,
    );
    for (let x = -half + 0.15; x < half - 0.1; x += 0.25)
      disc("steel", x, GROUND + 0.22, -0.95, 0.21);
    for (const s of [-1, 1])
      tube(
        "frame",
        [s * (half - 0.1), -0.05, -0.35],
        [s * (half - 0.1), GROUND + 0.22, -0.95],
        0.04,
      );
    for (const s of [-1, 1]) wheel(s * 0.55, 0.0, 0.3, 0.2);
    aFrame(0.35, 0.6, -0.05);
  } else if (family === "farmplow" || family === "plow") {
    // A diagonal beam with four moldboard bottoms that turn the soil over.
    // One bottom per ~75 cm of work width (four on the original 3 m plow).
    const bottoms = Math.max(3, Math.round(spec.workWidth / 0.75));
    // Wider plows offset further and reach further back, like a real
    // semi-mounted plow (the original 3 m one keeps its old shape).
    const wide = Math.max(0, spec.workWidth - 3);
    const start: Point = [wide ? half - 0.5 : 0.4, 0.0, 0.7],
      end: Point = [-half, 0.0, -1.3 - wide * 0.45];
    tube("paint", start, end, 0.08);
    box("paint", [1.0, 0.16, 0.18], [0, 0.0, 0.75], 0.03);
    for (let i = 0; i < bottoms; i++) {
      const t = (i + 0.5) / bottoms;
      const x = start[0] + (end[0] - start[0]) * t,
        z = start[2] + (end[2] - start[2]) * t;
      // Leg down to the share, the curved moldboard and the pointed share.
      tube("paint", [x, 0, z], [x, GROUND + 0.25, z + 0.05], 0.05);
      box(
        "steel",
        [0.7, 0.42, 0.06],
        [x - 0.2, GROUND + 0.22, z - 0.05],
        0.02,
        [0.35, 0.75, 0.25],
      );
      box(
        "frame",
        [0.4, 0.04, 0.18],
        [x + 0.05, GROUND + 0.03, z + 0.15],
        0.01,
        [0, 0.75, 0],
      );
      disc("steel", x + 0.3, GROUND + 0.22, z + 0.4, 0.2);
    }
    // Depth wheel at the back keeps the shares at the right depth.
    wheel(end[0] + 0.3, end[2] - 0.15, 0.32, 0.18);
    tube(
      "paint",
      [end[0] + 0.3, 0, end[2]],
      [end[0] + 0.3, GROUND + 0.32, end[2] - 0.15],
      0.04,
    );
    wheel(0.75, 0.55, 0.3, 0.2);
    aFrame(0.75, 0.45);
  } else if (family === "seeder") {
    // A long seed hopper up top, coulter discs and press wheels underneath.
    const hopperW = spec.workWidth * 0.92;
    box("frame", [spec.workWidth, 0.12, 0.14], [0, -0.15, 0.4], 0.03);
    box("frame", [spec.workWidth, 0.12, 0.14], [0, -0.15, -0.4], 0.03);
    box("paint", [hopperW, 0.55, 0.9], [0, 0.32, 0], 0.06);
    box("paint", [hopperW * 0.96, 0.25, 0.6], [0, -0.02, 0], 0.05);
    box("frame", [hopperW + 0.04, 0.05, 0.94], [0, 0.62, 0], 0.02);
    for (let x = -half + 0.12; x < half - 0.05; x += 0.25) {
      tube("steel", [x, -0.12, -0.05], [x, GROUND + 0.35, -0.2], 0.018);
      disc("steel", x, GROUND + 0.18, -0.25, 0.18);
      disc("tire", x, GROUND + 0.12, -0.6, 0.12);
    }
    // Row markers folded up at each end, ready to swing down.
    for (const s of [-1, 1]) {
      tube("paint", [s * half, -0.1, 0.0], [s * (half - 0.1), 1.2, 0.0], 0.035);
      disc("steel", s * (half - 0.1), 1.25, 0.0, 0.15);
      // A walkway and ladder to fill the hopper.
      tube("steel", [s * 0.4, GROUND + 0.1, 0.5], [s * 0.4, 0.6, 0.5], 0.02);
    }
    for (const s of [-1, 1]) wheel(s * 0.9, 0.0, 0.34, 0.24);
    aFrame(0.4, 0.7, -0.15);
  } else if (family === "fertilizer" || family === "sprayer") {
    // A big round tank on a chassis, with long spray booms behind.
    p.paint.push(
      new THREE.CylinderGeometry(0.62, 0.62, 2.0, 24)
        .rotateX(Math.PI / 2)
        .translate(0, 0.35, 0.05),
    );
    p.paint.push(
      new THREE.SphereGeometry(0.62, 20, 12)
        .scale(1, 1, 0.3)
        .translate(0, 0.35, 1.05),
    );
    p.paint.push(
      new THREE.SphereGeometry(0.62, 20, 12)
        .scale(1, 1, 0.3)
        .translate(0, 0.35, -0.95),
    );
    tube("steel", [0, 0.97, 0.3], [0, 1.08, 0.3], 0.14);
    box("frame", [0.9, 0.12, 2.3], [0, -0.3, 0], 0.03);
    // Boom: a long truss with nozzles hanging every half meter.
    const by = 0.05,
      bz = -1.25;
    tube("frame", [-half, by, bz], [half, by, bz], 0.04);
    tube(
      "frame",
      [-half + 0.2, by + 0.35, bz],
      [half - 0.2, by + 0.35, bz],
      0.03,
    );
    for (let x = -half + 0.25; x < half - 0.1; x += 0.6)
      tube("frame", [x, by, bz], [x + 0.3, by + 0.35, bz], 0.02);
    for (let x = -half + 0.25; x <= half - 0.2; x += 0.5) {
      tube("steel", [x, by, bz], [x, by - 0.2, bz], 0.012);
      box("light", [0.05, 0.04, 0.05], [x, by - 0.22, bz], 0.01);
    }
    box("frame", [0.6, 0.6, 0.12], [0, 0.0, -1.15], 0.03);
    for (const s of [-1, 1]) wheel(s * 0.75, -0.1, 0.42, 0.22);
    aFrame(0.9, 0.35, -0.3);
  } else if (family === "roller") {
    // Three heavy drums side by side in a stout frame.
    const drumR = 0.32;
    const sections = Math.max(3, Math.round(spec.workWidth / 4)),
      w = spec.workWidth / sections;
    for (let i = 0; i < sections; i++) {
      const x = -half + w * (i + 0.5);
      p.steel.push(
        new THREE.CylinderGeometry(drumR, drumR, w - 0.08, 22)
          .rotateZ(Math.PI / 2)
          .translate(x, GROUND + drumR, -0.2),
      );
      for (let r = -w / 2 + 0.15; r < w / 2 - 0.05; r += 0.2)
        disc("frame", x + r, GROUND + drumR, -0.2, drumR + 0.04);
    }
    box("paint", [spec.workWidth + 0.1, 0.14, 0.16], [0, 0.0, 0.3], 0.03);
    box("paint", [spec.workWidth + 0.1, 0.1, 0.12], [0, 0.0, -0.2], 0.03);
    for (let i = 0; i <= sections; i++) {
      const x = -half + w * i;
      tube("paint", [x, 0.0, 0.3], [x, GROUND + drumR, -0.2], 0.05);
    }
    box("paint", [0.25, 0.12, 0.9], [0, 0.0, 0.7], 0.03);
    aFrame(0.6, 0.5);
  } else if (family === "graintrailer" || family === "tipper") {
    // A tall tipping tub on a tandem axle. It reaches back past the
    // hitch length so it looks as big as the combine it follows.
    // The original is 5.3 m long; every FS25 tipper is its own length and
    // stands taller the more it holds.
    const back = front - length;
    const tubW = 2.5,
      floor = 0.05,
      top = tipperTop(spec);
    const mid = (front - 0.1 + back) / 2,
      long = front - 0.1 - back;
    box("frame", [0.9, 0.18, long], [0, -0.12, mid], 0.03);
    // The tub: floor, two sides and the front wall, with stiffener ribs.
    box("paint", [tubW, 0.08, long], [0, floor, mid], 0.02);
    for (const s of [-1, 1]) {
      box(
        "paint",
        [0.07, top - floor, long],
        [s * (tubW / 2), (top + floor) / 2, mid],
        0.02,
      );
      for (let z = back + 0.5; z < front - 0.3; z += 0.75)
        box(
          "frame",
          [0.06, top - floor - 0.1, 0.08],
          [s * (tubW / 2 + 0.05), (top + floor) / 2, z],
          0.01,
        );
      box("frame", [0.1, 0.08, long], [s * (tubW / 2 + 0.02), top, mid], 0.02);
      box(
        "light",
        [0.12, 0.08, 0.04],
        [s * (tubW / 2 - 0.15), 0.05, back - 0.03],
        0.01,
      );
    }
    box(
      "paint",
      [tubW, top - floor, 0.07],
      [0, (top + floor) / 2, front - 0.1],
      0.02,
    );
    // The tailgate's hinge. The tailgate itself (with the grain chute in its
    // middle) swings open on it: BackDoorModel.tsx, lib/backDoors.ts.
    tube(
      "steel",
      [-tubW / 2, top, back - 0.05],
      [tubW / 2, top, back - 0.05],
      0.04,
    );
    // The tipping ram up front lifts the tub to dump grain out the back.
    tube("steel", [0, -0.1, front - 0.25], [0, 0.9, front - 0.2], 0.08);
    // A ladder so the kid can climb up and peek at the grain.
    tube(
      "steel",
      [tubW / 2 + 0.12, -0.3, front - 0.4],
      [tubW / 2 + 0.12, top, front - 0.4],
      0.02,
    );
    tube(
      "steel",
      [tubW / 2 + 0.12, -0.3, front - 0.7],
      [tubW / 2 + 0.12, top, front - 0.7],
      0.02,
    );
    for (let y = -0.2; y < top; y += 0.3)
      tube(
        "steel",
        [tubW / 2 + 0.12, y, front - 0.4],
        [tubW / 2 + 0.12, y, front - 0.7],
        0.015,
      );
    // Tandem axle under the back half, tires peeking out under the tub.
    const axleZ = back + long * 0.38;
    // Long tippers ride on three axles.
    const zs = long > 7 ? [axleZ - 1.15, axleZ, axleZ + 1.15] : [axleZ - 0.6, axleZ + 0.6];
    for (const z of zs)
      for (const s of [-1, 1]) wheel(s * 0.95, z, 0.5, 0.36);
    tube("frame", [0, -0.12, front - 0.1], [0, -0.12, tongueTip - 0.1], 0.07);
    box("steel", [0.12, 0.06, 0.18], [0, -0.12, tongueTip - 0.05], 0.02);
  }
  return Object.fromEntries(
    Object.entries(p)
      .filter(([, g]) => g.length)
      .map(([k, g]) => [k, combine(g)]),
  );
}

/** Where the spinner disc hangs under the hopper, in trailer space. */
export const SPINNER_AT: Point = [0, -0.18, -0.25];
/** Hopper cone: rim radius, outlet radius, height, and the rim height. */
const HOPPER = { rim: 0.62, outlet: 0.13, height: 0.78, top: 0.85 };

/**
 * A broadcast (spinner) spreader. On a tractor it hangs on the 3-point
 * linkage with no wheels of its own; behind a truck or quad it is the
 * tow-behind kind, on two turf tires with a tongue to the receiver hitch.
 * The poly hopper cone, the spinner disc and the seed in it are drawn
 * separately (they move or fill), so this is only the steel around them.
 */
function spreaderParts(
  p: Parts,
  length: number,
  towedBy: "tractor" | "truck",
): void {
  const front = length / 2;
  const tongueTip = front + 0.35;
  const [sx, sy, sz] = SPINNER_AT;
  const rimY = HOPPER.top,
    baseY = HOPPER.top - HOPPER.height;
  const tube = (m: keyof Parts, a: Point, b: Point, r = 0.035) =>
    p[m].push(bar(a, b, r));
  // A square frame cradling the hopper rim, four legs down past the outlet.
  const r = HOPPER.rim * 0.92;
  const corners: Point[] = [
    [-r, rimY - 0.12, sz - r],
    [r, rimY - 0.12, sz - r],
    [r, rimY - 0.12, sz + r],
    [-r, rimY - 0.12, sz + r],
  ];
  corners.forEach((c, i) => tube("frame", c, corners[(i + 1) % 4], 0.03));
  for (const c of corners)
    tube("frame", c, [c[0] * 0.45, sy - 0.12, sz + (c[2] - sz) * 0.45], 0.03);
  // Gearbox under the outlet, the drop tube and the deflector shield.
  p.steel.push(
    new THREE.CylinderGeometry(0.05, 0.05, baseY - sy, 10).translate(
      sx,
      (baseY + sy) / 2,
      sz,
    ),
  );
  p.frame.push(rounded([0.18, 0.12, 0.18], [sx, sy - 0.1, sz], 0.02));
  p.paint.push(
    rounded([0.9, 0.22, 0.04], [sx, sy + 0.02, sz + 0.42], 0.015),
  );
  if (towedBy === "tractor") {
    // 3-point linkage: two lower arms and the top link, reaching to the tractor.
    for (const s of [-1, 1])
      tube("steel", [s * 0.42, sy - 0.05, sz + 0.35], [s * 0.38, sy - 0.15, tongueTip], 0.035);
    tube("steel", [0, rimY - 0.15, sz + r], [0, rimY - 0.05, tongueTip], 0.035);
    tube("frame", [-0.42, sy - 0.05, sz + 0.35], [0.42, sy - 0.05, sz + 0.35], 0.03);
    // The PTO shaft spins the disc.
    tube("steel", [0, sy - 0.08, sz + 0.1], [0, sy - 0.02, tongueTip], 0.025);
  } else {
    // Tow-behind: an axle with two turf tires, a tongue to the hitch ball.
    const wheelR = 0.28,
      axleY = GROUND + wheelR;
    tube("frame", [-0.62, axleY, sz], [0.62, axleY, sz], 0.03);
    for (const s of [-1, 1]) {
      p.tire.push(
        new THREE.CylinderGeometry(wheelR, wheelR, 0.16, 20)
          .rotateZ(Math.PI / 2)
          .translate(s * 0.7, axleY, sz),
      );
      p.steel.push(
        new THREE.CylinderGeometry(0.12, 0.12, 0.18, 12)
          .rotateZ(Math.PI / 2)
          .translate(s * 0.7, axleY, sz),
      );
      tube("frame", [s * r * 0.45, sy - 0.12, sz], [s * 0.62, axleY, sz], 0.03);
    }
    tube("frame", [0, sy - 0.12, sz + 0.2], [0, -0.12, tongueTip - 0.1], 0.04);
    p.steel.push(rounded([0.12, 0.06, 0.18], [0, -0.12, tongueTip - 0.05], 0.02));
  }
}

/** The hopper cone, the seed in it and the spinner disc (spinning when it works). */
function SpreaderTop({ v, paint }: { v: FleetVehicle; paint: string }) {
  const disc = useRef<THREE.Group>(null);
  const seed = hopperSeed(v) / HOPPER_CAPACITY;
  // The spinner whirls whenever seed is flying (the seed runtime says so).
  useFrame((_, dt) => {
    const g = disc.current;
    if (!g) return;
    const working = spreaderLive.spinning.has(v.id);
    g.rotation.y += dt * (working ? 38 : 0);
  });
  const [sx, sy, sz] = SPINNER_AT;
  const pile = Math.min(1, seed);
  // Seed fills the cone from the outlet up: height and top radius grow together.
  const fillH = HOPPER.height * Math.cbrt(pile);
  const fillR =
    HOPPER.outlet + (HOPPER.rim - HOPPER.outlet) * (fillH / HOPPER.height);
  const baseY = HOPPER.top - HOPPER.height;
  return (
    <group>
      <mesh position={[0, baseY + HOPPER.height / 2, sz]} castShadow>
        <cylinderGeometry
          args={[HOPPER.rim, HOPPER.outlet, HOPPER.height, 28, 1, true]}
        />
        <meshStandardMaterial
          color={paint}
          roughness={0.38}
          metalness={0.05}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Rolled rim and the rain cover hinge. */}
      <mesh position={[0, HOPPER.top, sz]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[HOPPER.rim, 0.025, 8, 32]} />
        <meshStandardMaterial color="#25292b" roughness={0.5} />
      </mesh>
      {pile > 0.01 && (
        <mesh position={[0, baseY + fillH / 2 + 0.01, sz]}>
          <cylinderGeometry args={[fillR * 0.97, HOPPER.outlet * 0.9, fillH, 24]} />
          <meshStandardMaterial color="#b89a62" roughness={1} />
        </mesh>
      )}
      <group ref={disc} position={[sx, sy, sz]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.24, 0.24, 0.025, 24]} />
          <meshStandardMaterial color="#a8adae" metalness={0.8} roughness={0.35} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh
            key={i}
            rotation={[0, (i * Math.PI) / 2, 0]}
            position={[
              Math.cos((i * Math.PI) / 2) * 0.11,
              0.03,
              -Math.sin((i * Math.PI) / 2) * 0.11,
            ]}
          >
            <boxGeometry args={[0.2, 0.04, 0.012]} />
            <meshStandardMaterial color="#2b2f31" roughness={0.5} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** Crop heaped in a trailer tub, filled to how much it carries (any crop trailer). */
function GrainHeap({ fill, tub }: { fill: number; tub: ReturnType<typeof cropTub> }) {
  const height = 0.1 + (tub.top - tub.floor - 0.15) * Math.min(1, fill);
  return (
    <mesh position={[0, tub.floor + height / 2, (tub.front + tub.back) / 2]}>
      <boxGeometry args={[tub.width, height, tub.front - tub.back]} />
      <meshStandardMaterial color="#d8b25a" roughness={1} />
    </mesh>
  );
}

/**
 * Tool geometry, built once per shape and shared by every tool of that shape
 * (remounting a tool must never upload a new copy to the GPU).
 */
const PARTS_CACHE = new Map<string, Record<string, THREE.BufferGeometry>>();
export function cachedImplementParts(
  type: string,
  length: number,
  towedBy: "tractor" | "truck",
): Record<string, THREE.BufferGeometry> {
  const key = `${type}|${length}|${towedBy}`;
  let hit = PARTS_CACHE.get(key);
  if (!hit) {
    hit = implementParts(type, length, towedBy);
    PARTS_CACHE.set(key, hit);
  }
  return hit;
}

export function ImplementModel({ vehicle: v }: { vehicle: FleetVehicle }) {
  const length = trailerLength(v);
  // The spreader looks different on a tractor (3-point) than behind a truck.
  const towedBy = useFourWheeler3dStore((s) => {
    if (v.type !== "spreader") return "truck";
    const car = Object.values(s.progress.adventure.fleet).find(
      (c) => c.hitch === v.id,
    );
    return car && TRACTORS.has(car.type) ? "tractor" : "truck";
  });
  const geometry = useMemo(
    () => cachedImplementParts(v.type, length, towedBy),
    [v.type, length, towedBy],
  );
  // Liters on board (the fields system fills it). Old saves may not have it yet.
  const grain = (v as Partial<Pick<FleetVehicle, "grainLoad">>).grainLoad ?? 0;
  const spec = implementSpec(v.type);
  const capacity = spec?.capacity ?? 1;
  const family = implementFamily(v.type) ?? v.type;
  // Only crop trailers show a heap; a seeder's hopper load is not grain.
  const cropTrailer = spec?.work === "haul" && capacity > 1;
  const paint = new THREE.Color(v.paint).lerp(
    new THREE.Color("#51412a"),
    v.mud * 0.7,
  );
  const colors: Record<string, [string, number, number]> = {
    paint: [`#${paint.getHexString()}`, 0.25, 0.42],
    frame: ["#25292b", 0.5, 0.6],
    steel: ["#a8adae", 0.8, 0.35],
    tire: ["#262b28", 0, 0.95],
    light: ["#d8452f", 0.1, 0.4],
  };
  return (
    <group name={`trailer-${v.type}`}>
      {Object.entries(geometry).map(([key, g]) => (
        <mesh key={key} geometry={g} castShadow>
          <meshStandardMaterial
            color={colors[key][0]}
            metalness={colors[key][1]}
            roughness={colors[key][2]}
          />
        </mesh>
      ))}
      {v.type === "spreader" && (
        <SpreaderTop v={v} paint={colors.paint[0]} />
      )}
      {/* A crop trailer's tailgate or back door swings open (lib/backDoors.ts). */}
      <BackDoorModel type={v.type} id={v.id} paint={v.paint} mud={v.mud} />
      {cropTrailer && grain > 0 && spec && (
        <GrainHeap fill={grain / capacity} tub={cropTub(family, length, spec)} />
      )}
    </group>
  );
}
