"use client";
/**
 * The people in the rides: a cyclist pedalling a bicycle and a driver sitting
 * behind the steering wheel, plus the moving parts they hold (the turning
 * steering wheel and the bicycle cranks).
 *
 * Bodies are posed once per ride type (and per crank step for the cyclist's
 * legs) and cached, so every frame only swaps a geometry or sets a rotation.
 * Both people use the "helmeted-trail-rider" group name so the helmet camera
 * hides them like it hides the quad rider.
 */
import { useRef, type Ref } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../../lib/store";
import type { DriverSeat } from "./carBodies";
import { MeterKit } from "./carBodies";
import {
  bottomBracket,
  crankParts,
  cyclistPoints,
  hasCrank,
  pedalPoints,
} from "./bikeBodies";
import { ankleOver, legs, upperBody } from "./figure";
import type { HelmetKind } from "./helmets";
import { combine, type Point } from "./modelGeometry";
import { finish } from "./materials";
import { HeadGear, matteFinish } from "./RiderModel";
import { driveState } from "./driveState";
import type { Buckets } from "./vehicleParts";

const PANTS = "#34403f",
  SHOES = "#252a28",
  SKIN = "#c49a78";

/** Crank steps the cyclist's legs are posed at (one pose per 22.5 degrees). */
const CRANK_STEPS = 16;
/** Crank turns per wheel turn: a middle gear. */
const CRANK_RATIO = 0.42;

function useShirt() {
  return useFourWheeler3dStore((s) => s.progress.adventure.outfit.color);
}

// ---------------------------------------------------------------------------
// Steering wheel
// ---------------------------------------------------------------------------

const wheelCache = new Map<number, THREE.BufferGeometry>();
/** Rim, three spokes and a hub, in the XY plane facing +Z. */
/**
 * The Cybertruck's squircle wheel: a rounded square rim (flat sides, round
 * corners), a wide flat hub and two thin spokes.
 */
function squircleGeometry(radius: number) {
  const parts: THREE.BufferGeometry[] = [];
  const r = radius * 0.12,
    corner = radius * 0.4,
    side = radius - corner;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    // A straight edge, then a quarter-round corner.
    parts.push(
      new THREE.CylinderGeometry(r, r, side * 2, 8)
        .rotateZ(Math.PI / 2)
        .translate(0, radius, 0)
        .rotateZ(a),
    );
    parts.push(
      new THREE.TorusGeometry(corner, r, 8, 8, Math.PI / 2)
        .translate(side, side, 0)
        .rotateZ(a),
    );
  }
  parts.push(new THREE.BoxGeometry(radius * 0.9, radius * 0.45, 0.05).translate(0, -radius * 0.1, 0.01));
  for (const x of [-1, 1]) parts.push(new THREE.BoxGeometry(radius * 0.5, radius * 0.08, 0.02).translate((x * radius * 0.7), 0, 0));
  parts.push(new THREE.CylinderGeometry(0.03, 0.035, 0.16, 10).rotateX(Math.PI / 2).translate(0, 0, -0.09));
  for (const p of parts) p.deleteAttribute("uv");
  return combine(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
}

function steeringWheelGeometry(radius: number, squircle = false) {
  const key = squircle ? -radius : radius;
  let g = wheelCache.get(key);
  if (!g && squircle) {
    g = squircleGeometry(radius);
    wheelCache.set(key, g);
  }
  if (!g) {
    const parts: THREE.BufferGeometry[] = [
      new THREE.TorusGeometry(radius, radius * 0.12, 8, 28),
      new THREE.CylinderGeometry(radius * 0.28, radius * 0.3, 0.06, 14)
        .rotateX(Math.PI / 2)
        .translate(0, 0, 0.01),
    ];
    for (const a of [Math.PI / 2 + Math.PI, -0.35, Math.PI + 0.35]) {
      const spoke = new THREE.BoxGeometry(radius * 0.16, radius * 0.92, 0.018);
      spoke.translate(0, radius * 0.5, 0).rotateZ(a - Math.PI / 2);
      parts.push(spoke);
    }
    // Column stub behind the hub.
    parts.push(
      new THREE.CylinderGeometry(0.03, 0.035, 0.16, 10)
        .rotateX(Math.PI / 2)
        .translate(0, 0, -0.09),
    );
    for (const p of parts) p.deleteAttribute("uv");
    g = combine(parts);
    wheelCache.set(radius, g);
  }
  return g;
}

/** The steering wheel; it turns with the front wheels when `live`. */
export function SteeringWheel({
  seat,
  live,
}: {
  seat: DriverSeat;
  live: boolean;
}) {
  const turn = useRef<THREE.Group>(null);
  useFrame(() => {
    // About a turn and a half lock to lock, like a real car.
    if (live && turn.current) turn.current.rotation.z = -driveState.steer * 4;
  });
  return (
    <group position={seat.wheel} rotation={[seat.tilt, 0, 0]}>
      <group ref={turn}>
        <mesh
          geometry={steeringWheelGeometry(seat.radius, seat.squircle)}
          material={finish("dark")}
          castShadow
        />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Seated driver
// ---------------------------------------------------------------------------

type BodyParts = {
  shirt: THREE.BufferGeometry;
  skin: THREE.BufferGeometry;
  pants: THREE.BufferGeometry;
  shoes: THREE.BufferGeometry;
  head: Point;
};

const driverCache = new Map<string, BodyParts>();
/** Hands at ten and two on the rim, tipped like the wheel. */
function handsOnWheel(seat: DriverSeat): [Point, Point] {
  const c = Math.cos(seat.tilt),
    s = Math.sin(seat.tilt);
  const at = (x: number): Point => {
    const y = seat.radius * 0.5,
      z = -0.01;
    return [seat.wheel[0] + x, seat.wheel[1] + y * c - z * s, seat.wheel[2] + y * s + z * c];
  };
  const x = seat.radius * 0.866;
  return [at(-x), at(x)];
}

export function driverBody(key: string, seat: DriverSeat): BodyParts {
  let b = driverCache.get(key);
  if (!b) {
    const pelvis = seat.pelvis;
    const drop = seat.floorDrop ?? 0.3;
    const upper = upperBody({
      pelvis,
      lean: seat.lean ?? -0.25,
      hands: handsOnWheel(seat),
      elbowPole: [-0.7, -1, -0.3],
      sleeves: "short",
    });
    // Feet flat on the floor, well forward under the dash.
    const reach = Math.min(0.72, 0.35 + drop * 0.9);
    const ankles = [-1, 1].map((s) =>
      ankleOver([pelvis[0] + s * 0.14, pelvis[1] - drop - 0.06, pelvis[2] + reach], -0.35),
    ) as [Point, Point];
    const lower = legs({ pelvis, ankles, kneePole: [-0.15, 1, 0.3], toe: -0.35 });
    b = { ...upper, ...lower };
    driverCache.set(key, b);
  }
  return b;
}

/** A driver in the seat with both hands on the wheel, a cap on, no helmet. */
export function SeatedDriver({ id, seat }: { id: string; seat: DriverSeat }) {
  const shirt = useShirt();
  const b = driverBody(id, seat);
  return (
    <group name="helmeted-trail-rider">
      <BodyMeshes b={b} shirt={shirt} />
      <group position={b.head}>
        <HeadGear kind="none" paint="#2f4650" />
      </group>
    </group>
  );
}

function BodyMeshes({
  b,
  shirt,
  legs: legGeometry,
}: {
  b: Omit<BodyParts, "pants" | "shoes" | "head"> &
    Partial<Pick<BodyParts, "pants" | "shoes">>;
  shirt: string;
  legs?: Ref<THREE.Mesh>[];
}) {
  return (
    <>
      <mesh geometry={b.shirt} material={matteFinish(shirt, 0.85)} castShadow />
      <mesh geometry={b.skin} material={matteFinish(SKIN, 0.72)} castShadow />
      {b.pants && (
        <mesh
          ref={legGeometry?.[0]}
          geometry={b.pants}
          material={matteFinish(PANTS, 0.9)}
          castShadow
        />
      )}
      {b.shoes && (
        <mesh
          ref={legGeometry?.[1]}
          geometry={b.shoes}
          material={matteFinish(SHOES, 0.7)}
          castShadow
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Bicycle cranks and the cyclist
// ---------------------------------------------------------------------------

let crankGeometry: Record<string, THREE.BufferGeometry> | null = null;
function crankMeshes() {
  if (!crankGeometry) {
    const b: Buckets = {};
    crankParts(new MeterKit(b));
    crankGeometry = Object.fromEntries(
      Object.entries(b).map(([k, list]) => [k, combine(list)]),
    );
  }
  return crankGeometry;
}

const stepAngle = (step: number) => (step / CRANK_STEPS) * Math.PI * 2;

const upperCache = new Map<string, ReturnType<typeof upperBody>>();
function cyclistUpper(id: string) {
  let u = upperCache.get(id);
  if (!u) {
    const p = cyclistPoints(id);
    u = upperBody({
      pelvis: p.pelvis,
      lean: p.lean,
      hands: p.grips,
      elbowPole: [-1, -0.5, -0.6],
      sleeves: "short",
    });
    upperCache.set(id, u);
  }
  return u;
}

const legCache = new Map<string, ReturnType<typeof legs>>();
function cyclistLegs(id: string, step: number) {
  const key = `${id}|${step}`;
  let l = legCache.get(key);
  if (!l) {
    const { pelvis } = cyclistPoints(id);
    const pedals = pedalPoints(id, stepAngle(step));
    const ankles = pedals.map((p) =>
      ankleOver([p[0], p[1] + 0.012, p[2]], 0.12),
    ) as [Point, Point];
    l = legs({ pelvis, ankles, kneePole: [-0.3, 0.3, 1], toe: 0.12 });
    legCache.set(key, l);
  }
  return l;
}

/**
 * The crank arms and pedals (always drawn), and the cyclist on the saddle
 * when `rider` is set. With `live`, the cranks and legs turn as the wheels
 * roll; otherwise they rest where the parked bike shows them.
 */
export function BicycleCrankAndRider({
  id,
  paint,
  helmet,
  rider,
  live,
}: {
  id: string;
  paint: string;
  helmet: HelmetKind;
  rider: boolean;
  live: boolean;
}) {
  const shirt = useShirt();
  const crank = useRef<THREE.Group>(null);
  const pants = useRef<THREE.Mesh>(null),
    shoes = useRef<THREE.Mesh>(null);
  const shown = useRef(0);
  useFrame(() => {
    if (!live) return;
    const turns = (driveState.spin * CRANK_RATIO) / (Math.PI * 2);
    const step =
      ((Math.round(turns * CRANK_STEPS) % CRANK_STEPS) + CRANK_STEPS) %
      CRANK_STEPS;
    if (step === shown.current) return;
    shown.current = step;
    if (crank.current) crank.current.rotation.x = stepAngle(step);
    if (rider && pants.current && shoes.current) {
      const l = cyclistLegs(id, step);
      pants.current.geometry = l.pants;
      shoes.current.geometry = l.shoes;
    }
  });
  const c = crankMeshes();
  const upper = rider ? cyclistUpper(id) : null;
  const lower = rider ? cyclistLegs(id, 0) : null;
  return (
    <>
      {hasCrank(id) && (
        <group position={bottomBracket(id)}>
          <group ref={crank}>
            <mesh geometry={c.metal} material={finish("metal")} castShadow />
            <mesh geometry={c.dark} material={finish("dark")} castShadow />
          </group>
        </group>
      )}
      {upper && lower && (
        <group name="helmeted-trail-rider">
          <BodyMeshes
            b={{ ...upper, ...lower }}
            shirt={shirt}
            legs={[pants, shoes]}
          />
          <group position={upper.head}>
            <HeadGear kind={helmet} paint={paint} />
          </group>
        </group>
      )}
    </>
  );
}
