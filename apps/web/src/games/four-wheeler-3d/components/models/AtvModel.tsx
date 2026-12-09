"use client";

import { useMemo } from "react";
import * as THREE from "three";
import {
  parkedPose,
  tuningFor,
  type VehicleTuning,
} from "../../lib/vehicles";
import { bar, rounded, type Point } from "./modelGeometry";
import { outlinePlate, place, plate } from "./realBody";
import { archPoints, lathe, roundLamp, roundLoft, sidePanel, type ZY } from "./shapes";
import { collapseBuckets, mergeBuckets, PartMeshes, type Buckets } from "./vehicleParts";
import { snorkel } from "./accessories";
import { MeterKit } from "./carBodies";

import { RiderModel } from "./RiderModel";
import { helmetFor } from "./helmets";
import { bodyLift, hasPart } from "../../lib/parts";
import {
  FlameDecals,
  MudTireRings,
  RimUpgrade,
  rimStyle,
  TowBall,
} from "./LandVehicleModel";

export type VehicleModelProps = {
  tuning: VehicleTuning;
  paint: string;
  detail?: "full" | "parked";
  lightsEnabled?: boolean;
  mud?: number;
  /** Bolt-on part ids from lib/parts.ts. */
  parts?: string[];
  /** A motorhome's fleet id, so its slides and awnings show how far out they are (lib/rvExtras.ts). */
  rvId?: string;
};

/** The roster chassis the quad is modeled in (meters), so the body only stretches if a ride is resized. */
const ATV_BASE = tuningFor("atv").chassis;

/** Where the headlight beam starts, in the quad's own meters. */
const ATV_LAMP_Y = -0.19;
/** How far the rider drops to sit on the real-height saddle. */
const RIDER_DROP = -0.33;

/** Coil spring wound around a shock, from `a` (top) to `b` (bottom). */
function coil(a: Point, b: Point, radius: number, turns: number) {
  const from = new THREE.Vector3(...a),
    to = new THREE.Vector3(...b);
  const dir = to.clone().sub(from);
  const q = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 0, 1),
    dir.clone().normalize(),
  );
  const rings: THREE.BufferGeometry[] = [];
  for (let i = 0; i < turns; i++) {
    const at = from.clone().addScaledVector(dir, (i + 0.5) / turns);
    rings.push(
      new THREE.TorusGeometry(radius, radius * 0.2, 4, 10)
        .applyQuaternion(q)
        .translate(at.x, at.y, at.z),
    );
  }
  return rings;
}

/**
 * The quad, built once in meters around the physics chassis (origin at the
 * chassis center, +Z forward). Proportions follow a full-size utility quad
 * (Sportsman / Foreman class): seat about 85 cm off the ground, racks just
 * above it, bars at about 1.1 m, wide fenders wrapping each tire, floorboards
 * low between them.
 */
function buildAtv() {
  const t = tuningFor("atv");
  const pose = parkedPose(t);
  const [wx, , wz] = t.wheelPositions[0];
  const wy = t.wheelPositions[0][1] - pose.suspension;
  const r = t.wheelRadius;
  const ground = wy - r;
  const up = (h: number) => ground + h;
  const b: Buckets = {
    paint: [],
    dark: [],
    gloss: [],
    lens: [],
    gap: [],
    frame: [],
    metal: [],
    chrome: [],
    rubber: [],
    seat: [],
    lamp: [],
    red: [],
    spring: [],
  };
  const fenderTop = up(0.84);
  const arch = r + 0.075;
  const inner = wx - 0.18,
    outer = wx + 0.15;
  for (const end of [1, -1]) {
    const zc = end * wz;
    // Fender: a side silhouette with the arch cut out, rounded on every edge.
    const bottom = wy + 0.1;
    const profile: ZY[] = [
      [zc - end * 0.5, bottom],
      [zc - end * 0.47, fenderTop - 0.1],
      [zc - end * 0.38, fenderTop],
      [zc + end * 0.26, fenderTop],
      [zc + end * 0.38, fenderTop - 0.04],
      [zc + end * 0.46, fenderTop - 0.16],
      [zc + end * 0.5, bottom],
      ...archPoints(zc, wy, arch, 12, bottom)
        .map(([z, y]) => [zc + (z - zc) * end, y] as ZY)
        .reverse(),
    ];
    if (end < 0) profile.reverse();
    for (const s of [-1, 1]) {
      // Sportsman fenders are angular: the top outer edge is chamfered in
      // along a crisp crease, and each pod narrows toward its end.
      const chamfer = (x: number, y: number, z: number) => {
        const top = Math.min(1, Math.max(0, (y - (fenderTop - 0.13)) / 0.13));
        const tip = Math.min(1, Math.max(0, (Math.abs(z - zc) - 0.2) / 0.3));
        return Math.sign(x) * (inner + (Math.abs(x) - inner) * (1 - 0.32 * top) * (1 - 0.12 * tip));
      };
      b.paint.push(
        sidePanel(profile, (outer - inner) / 2, 0.025, s * (inner + outer) / 2, 2, chamfer),
      );
      // Black inner liner, so the arch reads as a hollow shell.
      b.dark.push(
        sidePanel(
          archPoints(zc, wy, arch + 0.015, 10, bottom).concat(
            archPoints(zc, wy, arch - 0.02, 10, bottom).reverse(),
          ) as ZY[],
          (outer - inner) / 2 - 0.02,
          0.005,
          s * (inner + outer) / 2,
          1,
        ),
      );
    }
    // The nose and tail between the fenders.
    const zIn = end * 0.45,
      zOut = end * (end > 0 ? 1.3 : 0.98);
    b.paint.push(
      roundLoft(
        end > 0
          ? [
              [zIn, inner + 0.03, up(0.42), fenderTop - 0.01, 0.06],
              [zOut - 0.08, inner + 0.03, up(0.42), fenderTop - 0.01, 0.06],
              [zOut, inner - 0.02, up(0.46), fenderTop - 0.09, 0.06],
            ]
          : [
              [zOut, inner - 0.02, up(0.5), fenderTop - 0.06, 0.06],
              [zOut + 0.06, inner + 0.03, up(0.48), fenderTop - 0.01, 0.06],
              [zIn, inner + 0.03, up(0.48), fenderTop - 0.01, 0.06],
            ],
      ),
    );
  }
  // Front fascia: grille, two headlights, and a skid plate below.
  b.dark.push(rounded([0.36, 0.16, 0.06], [0, up(0.56), 1.3], 0.03));
  for (let i = 0; i < 4; i++)
    b.frame.push(rounded([0.32, 0.016, 0.02], [0, up(0.5) + i * 0.035, 1.33], 0.006));
  // Angular Polaris headlamps in dark housings, slanting up to the outside.
  for (const s of [-1, 1]) {
    const shape = (grow: number): [number, number][] =>
      [
        [-0.1 - grow, -0.04 - grow],
        [0.11 + grow, -0.035 - grow],
        [0.12 + grow, 0.055 + grow],
        [-0.06 - grow, 0.03 + grow],
      ].map(([x, y]) => [x * s, y] as [number, number]);
    b.gloss.push(place(outlinePlate(shape(0.02), 0.04, 0), [s * 0.23, up(0.67), 1.3], [0, s * 0.25, 0]));
    b.lamp.push(place(outlinePlate(shape(0), 0.04, 0), [s * 0.23, up(0.67), 1.315], [0, s * 0.25, 0]));
    // The reflector bowl inside each lamp.
    b.chrome.push(lathe([[0.035, 0], [0.03, 0.01], [0, 0.012]], [s * 0.24, up(0.675), 1.34], "z", 10));
  }
  // Black composite front bumper with the steel tube set into it.
  b.dark.push(rounded([0.62, 0.12, 0.14], [0, up(0.44), 1.3], 0.04));
  b.dark.push(rounded([0.5, 0.04, 0.5], [0, up(0.27), 0.95], 0.015, [0.12, 0, 0]));
  // Tail light and the rear reflectors.
  b.red.push(rounded([0.2, 0.07, 0.03], [0, up(0.74), -0.995], 0.015));
  for (const s of [-1, 1])
    b.red.push(rounded([0.05, 0.05, 0.02], [s * (outer - 0.05), up(0.6), -wz - 0.49], 0.01));

  // Fuel tank and console between the rider's knees.
  b.paint.push(
    roundLoft([
      [0.06, 0.17, up(0.6), up(0.88), 0.08],
      [0.3, 0.2, up(0.6), up(0.94), 0.09, 0.17],
      [0.52, 0.17, up(0.6), up(0.92), 0.08, 0.14],
    ]),
  );
  // Side covers under the seat, joining front and rear bodywork.
  for (const s of [-1, 1])
    b.paint.push(
      roundLoft(
        [
          [-0.5, 0.09, up(0.5), up(0.8), 0.04],
          [0.48, 0.09, up(0.5), up(0.8), 0.04],
        ],
        2,
        s * 0.2,
      ),
    );
  // Saddle: long, padded, a little higher at the back.
  b.seat.push(
    roundLoft([
      [-0.66, 0.15, up(0.76), up(0.86), 0.06],
      [-0.56, 0.18, up(0.76), up(0.885), 0.08, 0.16],
      [-0.05, 0.18, up(0.76), up(0.87), 0.08, 0.16],
      [0.1, 0.14, up(0.78), up(0.86), 0.06, 0.11],
    ]),
  );
  // Floorboards with a raised outer lip and tread ribs.
  for (const s of [-1, 1]) {
    const x = s * (wx - 0.05);
    b.dark.push(rounded([0.3, 0.035, 0.78], [x, up(0.3), -0.02], 0.012));
    b.dark.push(rounded([0.03, 0.07, 0.78], [s * (wx + 0.09), up(0.34), -0.02], 0.012));
    for (let i = 0; i < 6; i++)
      b.frame.push(rounded([0.26, 0.012, 0.025], [x, up(0.322), -0.3 + i * 0.11], 0.005));
    // Mud guard sweeping from the floorboard up into each fender.
    b.dark.push(rounded([0.3, 0.2, 0.03], [x, up(0.4), 0.39], 0.012, [-0.5, 0, 0]));
    b.dark.push(rounded([0.3, 0.2, 0.03], [x, up(0.4), -0.42], 0.012, [0.5, 0, 0]));
  }
  // Engine and CVT case down in the frame, with fins on the cylinder.
  b.metal.push(rounded([0.28, 0.26, 0.36], [0, up(0.45), -0.05], 0.05));
  for (let i = 0; i < 5; i++)
    b.metal.push(rounded([0.32, 0.012, 0.22], [0, up(0.52) + i * 0.025, 0.08], 0.004));
  b.dark.push(rounded([0.07, 0.24, 0.42], [-0.17, up(0.44), -0.02], 0.05));
  // Exhaust: header pipe, muffler and a chrome tip.
  b.metal.push(bar([0.12, up(0.5), 0.05], [0.24, up(0.6), -0.45], 0.022));
  b.metal.push(lathe([[0.02, -0.24], [0.068, -0.2], [0.07, 0.18], [0.05, 0.22], [0.02, 0.23]], [0.24, up(0.62), -0.68], "z", 14));
  b.chrome.push(lathe([[0.03, 0], [0.032, 0.06], [0.026, 0.065]], [0.24, up(0.62), -0.91], "z", 10).rotateY(Math.PI).translate(0.48, 0, -1.82));

  // Steering: column, headlight pod, bars, grips and levers.
  b.frame.push(bar([0, up(0.55), 0.62], [0, up(1.06), 0.42], 0.024));
  b.paint.push(
    roundLoft([
      [0.34, 0.12, up(0.95), up(1.04), 0.04, 0.1],
      [0.5, 0.13, up(0.94), up(1.03), 0.04, 0.1],
      [0.56, 0.1, up(0.95), up(1.0), 0.03],
    ]),
  );
  {
    const pod = roundLamp(0.045, [0, up(0.98), 0.56]);
    b.chrome.push(pod.bezel);
    b.lamp.push(pod.lens);
  }
  b.dark.push(rounded([0.12, 0.03, 0.08], [0, up(1.045), 0.41], 0.012, [-0.4, 0, 0]));
  // The digital gauge facing the rider from the back of the pod: a dark
  // bezel, the glowing display and the glass over it.
  b.gloss.push(place(plate(0.15, 0.075, 0.02, 0.02), [0, up(1.055), 0.395], [-0.9, Math.PI, 0]));
  b.lamp.push(place(plate(0.11, 0.05, 0.006, 0.01), [0, up(1.06), 0.388], [-0.9, Math.PI, 0]));
  b.lens.push(place(plate(0.12, 0.058, 0.004, 0.012), [0, up(1.062), 0.384], [-0.9, Math.PI, 0]));
  // Ignition key and the fuel cap on the tank.
  b.chrome.push(lathe([[0.016, 0], [0.016, 0.012], [0, 0.014]], [0.07, up(0.93), 0.46], "y", 10));
  b.metal.push(rounded([0.006, 0.03, 0.018], [0.07, up(0.955), 0.46], 0.003));
  b.dark.push(lathe([[0.05, 0], [0.05, 0.02], [0.04, 0.03], [0, 0.032]], [0, up(0.935), 0.24], "y", 14));
  // Gear selector on the left (P R N L H) by the rider's knee.
  b.dark.push(rounded([0.06, 0.03, 0.16], [0.22, up(0.78), 0.26], 0.01));
  b.metal.push(bar([0.22, up(0.79), 0.27], [0.25, up(0.92), 0.22], 0.01));
  b.dark.push(rounded([0.035, 0.05, 0.035], [0.252, up(0.94), 0.215], 0.014));
  const bars: Point[] = [
    [0, up(1.07), 0.42],
    [0.2, up(1.09), 0.39],
    [0.32, up(1.13), 0.33],
  ];
  for (const s of [-1, 1]) {
    const side = bars.map(([x, y, z]) => [s * x, y, z] as Point);
    b.metal.push(bar(side[0], side[1], 0.014), bar(side[1], side[2], 0.014));
    b.rubber.push(bar(side[2], [s * 0.44, up(1.135), 0.3], 0.021));
    b.metal.push(bar([s * 0.28, up(1.14), 0.35], [s * 0.4, up(1.12), 0.38], 0.008));
    b.dark.push(rounded([0.05, 0.035, 0.04], [s * 0.27, up(1.14), 0.33], 0.01));
    // Switch cubes with their buttons, brake reservoirs, and hand guards.
    b.dark.push(rounded([0.06, 0.05, 0.05], [s * 0.36, up(1.14), 0.3], 0.012));
    for (let i = 0; i < 3; i++) b.red.push(rounded([0.014, 0.012, 0.008], [s * (0.35 + (i % 2) * 0.02), up(1.15) + (i - 1) * 0.014, 0.276], 0.003));
    b.metal.push(rounded([0.03, 0.025, 0.03], [s * 0.3, up(1.17), 0.34], 0.006));
    b.dark.push(rounded([0.14, 0.08, 0.025], [s * 0.47, up(1.16), 0.35], 0.012, [0, -s * 0.5, 0]));
  }
  {
    // Thumb throttle under the right grip.
    b.dark.push(rounded([0.05, 0.02, 0.05], [-0.4, up(1.12), 0.31], 0.008, [0, 0, 0.3]));
  }

  // Composite racks front and back like the 2021+ Sportsman: a black deck
  // with tie-down slots and a raised rim, on the fender tops.
  const rack = (z0: number, z1: number, y: number) => {
    const x = wx - 0.02;
    const zc = (z0 + z1) / 2,
      len = Math.abs(z1 - z0);
    b.dark.push(rounded([x * 2, 0.035, len], [0, y, zc], 0.012));
    for (const s of [-1, 1]) b.dark.push(rounded([0.045, 0.06, len], [s * (x - 0.02), y + 0.03, zc], 0.015));
    for (const z of [z0, z1]) b.dark.push(rounded([x * 2, 0.06, 0.045], [0, y + 0.03, z], 0.015));
    // Tie-down slots across the deck.
    for (let i = 1; i < 5; i++)
      for (const s of [-1, 1])
        b.gap.push(rounded([0.18, 0.006, 0.035], [s * x * 0.45, y + 0.019, z0 + ((z1 - z0) * i) / 5], 0.008));
  };
  rack(0.62, 1.2, fenderTop + 0.05);
  rack(-0.62, -1.3, fenderTop + 0.05);
  // Big wraparound taillamps at the rear corners.
  for (const s of [-1, 1]) {
    b.red.push(rounded([0.16, 0.1, 0.05], [s * 0.38, up(0.74), -wz - 0.42], 0.03, [0, s * 0.3, 0]));
  }

  // Front bumper and brush guard.
  for (const s of [-1, 1]) {
    b.frame.push(bar([s * 0.18, up(0.33), 1.18], [s * 0.2, up(0.36), 1.42], 0.022));
    b.frame.push(bar([s * 0.2, up(0.36), 1.42], [s * 0.2, up(0.72), 1.4], 0.022));
  }
  b.frame.push(bar([-0.32, up(0.36), 1.42], [0.32, up(0.36), 1.42], 0.022));
  b.frame.push(bar([-0.2, up(0.72), 1.4], [0.2, up(0.72), 1.4], 0.02));
  b.frame.push(bar([-0.2, up(0.55), 1.415], [0.2, up(0.55), 1.415], 0.016));
  // Rear bumper and hitch receiver under the tow ball.
  b.frame.push(bar([-0.34, up(0.4), -1.02], [0.34, up(0.4), -1.02], 0.022));
  b.frame.push(rounded([0.08, 0.08, 0.2], [0, up(0.44), -1.0], 0.012));

  // Frame rails, A-arms, shocks and springs at each corner.
  for (const s of [-1, 1]) {
    b.frame.push(bar([s * 0.17, up(0.3), -1.0], [s * 0.17, up(0.3), 1.2], 0.025));
    b.frame.push(bar([s * 0.17, up(0.3), 1.2], [s * 0.15, up(0.7), 1.25], 0.022));
    for (const zc of [wz, -wz]) {
      const hub: Point = [s * (wx - 0.13), wy, zc];
      for (const dz of [-0.13, 0.13]) {
        b.frame.push(bar([s * 0.17, up(0.3), zc + dz], [hub[0], wy - 0.05, zc], 0.018));
        b.frame.push(bar([s * 0.17, up(0.48), zc + dz], [hub[0], wy + 0.09, zc], 0.015));
      }
      b.metal.push(rounded([0.06, 0.2, 0.08], hub, 0.02));
      const top: Point = [s * 0.2, up(0.72), zc - Math.sign(zc) * 0.12];
      const bottom: Point = [s * (wx - 0.16), wy - 0.03, zc - Math.sign(zc) * 0.02];
      b.metal.push(bar(top, bottom, 0.017));
      b.spring.push(...coil(top, bottom, 0.038, 7));
    }
  }
  const merged = mergeBuckets(b, 0.55);
  return merged;
}

let atvSnorkelParts: Record<string, THREE.BufferGeometry> | null = null;
/** Intake pipe up beside the tank to a ram head above the bars. */
function atvSnorkel() {
  if (!atvSnorkelParts) {
    const b: Buckets = {};
    snorkel(
      new MeterKit(b),
      [
        [-0.27, -0.25, 0.62],
        [-0.28, 0.02, 0.6],
        [-0.26, 0.42, 0.56],
      ],
      0.035,
      1,
    );
    atvSnorkelParts = mergeBuckets(b);
  }
  return atvSnorkelParts;
}

let atvParts: Record<string, THREE.BufferGeometry> | null = null;
/** The quad's merged parts, built once and shared by every quad in the world. */
export function atvGeometry() {
  if (!atvParts) atvParts = buildAtv();
  return atvParts;
}
const ATV_DRAWN = new Map<boolean, Record<string, THREE.BufferGeometry>>();
/** The finishes folded into a few vertex-colored meshes (few draw calls per quad). */
function atvDrawn(lights: boolean) {
  let parts = ATV_DRAWN.get(lights);
  if (!parts) {
    parts = collapseBuckets(atvGeometry(), lights);
    ATV_DRAWN.set(lights, parts);
  }
  return parts;
}

/** Full-size utility quad, facing +Z. All positions are relative to the physics chassis. */
export function AtvModel({
  tuning,
  paint,
  detail = "full",
  lightsEnabled = true,
  mud = 0,
  parts: bolted = [],
}: VehicleModelProps) {
  const headlightTarget = useMemo(() => {
    const target = new THREE.Object3D();
    target.position.set(0, -0.6, 12);
    return target;
  }, []);
  const parts = atvDrawn(detail === "full");
  const has = (part: string) => hasPart({ parts: bolted }, part);
  return (
    <>
      <TowBall tuning={tuning} at={[-0.42 + bodyLift({ parts: bolted }, tuning.wheelRadius), -1.12]} />
      {/* Tires sit outside the body group so a lift kit raises only the body. */}
      {has("tires-mud") && <MudTireRings tuning={tuning} />}
      {rimStyle(bolted) && (
        <RimUpgrade tuning={tuning} style={rimStyle(bolted)!} />
      )}
      <group
        name="utility-atv"
        position={[0, bodyLift({ parts: bolted }, tuning.wheelRadius), 0]}
        scale={[
          tuning.chassis.width / ATV_BASE.width,
          tuning.chassis.height / ATV_BASE.height,
          tuning.chassis.length / ATV_BASE.length,
        ]}
      >
        {has("radiator") && (
          <>
            <mesh position={[0, -0.31, 1.34]}>
              <boxGeometry args={[0.34, 0.14, 0.04]} />
              <meshStandardMaterial
                color="#ff8a2b"
                emissive="#ff6a00"
                emissiveIntensity={2}
                roughness={0.4}
              />
            </mesh>
            <pointLight
              position={[0, -0.31, 1.45]}
              color="#ff8b3d"
              intensity={6}
              distance={4}
              decay={2}
            />
          </>
        )}
        {has("snorkel") && (
          <PartMeshes parts={atvSnorkel()} paint="#1d2124" />
        )}
        {has("light-bar") && (
          <group position={[0, 0.33, 0.44]}>
            <mesh castShadow>
              <boxGeometry args={[0.6, 0.07, 0.09]} />
              <meshStandardMaterial color="#20272a" roughness={0.6} />
            </mesh>
            <mesh position={[0, 0, 0.05]}>
              <boxGeometry args={[0.54, 0.045, 0.02]} />
              <meshStandardMaterial
                color="#fffbe8"
                emissive="#fff3c4"
                emissiveIntensity={2}
              />
            </mesh>
          </group>
        )}
        {has("roof-rack") && (
          // A cargo box strapped to the rear rack.
          <mesh position={[0, 0.12, -0.95]} castShadow>
            <boxGeometry args={[0.6, 0.22, 0.42]} />
            <meshStandardMaterial
              color="#4a5153"
              metalness={0.6}
              roughness={0.5}
            />
          </mesh>
        )}
        {has("bumper-guard") && (
          <mesh position={[0, -0.42, 1.47]} castShadow>
            <boxGeometry args={[0.8, 0.08, 0.06]} />
            <meshStandardMaterial
              color="#8d9496"
              metalness={0.8}
              roughness={0.3}
            />
          </mesh>
        )}
        {has("winch") && (
          <mesh
            position={[0, -0.45, 1.36]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.07, 0.07, 0.28, 10]} />
            <meshStandardMaterial
              color="#3a4245"
              metalness={0.7}
              roughness={0.4}
            />
          </mesh>
        )}
        {has("exhaust-stack") && (
          <mesh position={[0.24, 0.12, -0.92]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 0.7, 10]} />
            <meshStandardMaterial
              color="#b9c0c1"
              metalness={0.85}
              roughness={0.28}
            />
          </mesh>
        )}
        {has("racing-stripes") &&
          [-1, 1].map((side) => (
            <mesh key={side} position={[side * 0.05, 0.075, 0.3]}>
              <boxGeometry args={[0.04, 0.012, 0.42]} />
              <meshStandardMaterial color="#f4f1e6" roughness={0.35} />
            </mesh>
          ))}
        {has("flame-decals") && (
          <FlameDecals x={0.205} y={-0.1} z={0.3} height={0.13} ratio={1} />
        )}
        {has("underglow") && (
          <group position={[0, -0.6, 0]}>
            <mesh>
              <boxGeometry args={[0.5, 0.02, 1.4]} />
              <meshStandardMaterial
                color="#c79bff"
                emissive="#8a2bff"
                emissiveIntensity={2.6}
                toneMapped={false}
              />
            </mesh>
            <pointLight
              color="#a259ff"
              intensity={12}
              distance={6}
              decay={2}
              position={[0, -0.12, 0]}
            />
          </group>
        )}
        <PartMeshes
          parts={parts}
          paint={paint}
          mud={mud}
          lights={lightsEnabled}
        />
        <primitive object={headlightTarget} />
        {lightsEnabled && (
          <spotLight
            position={[0, ATV_LAMP_Y, 1.36]}
            target={headlightTarget}
            color="#ffe6b7"
            intensity={85}
            distance={28}
            angle={0.65}
            penumbra={0.7}
            decay={2}
          />
        )}
        {detail === "full" && (
          // The rider was modeled for a tall seat; the real-height saddle sits lower.
          <group position={[0, RIDER_DROP, 0.1]}>
            <RiderModel paint={paint} helmet={helmetFor("atv")} />
          </group>
        )}
      </group>
    </>
  );
}

export default AtvModel;
