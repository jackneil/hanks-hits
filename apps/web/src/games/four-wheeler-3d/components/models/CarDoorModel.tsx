"use client";
/**
 * Doors, trunks and frunks that open on the cars (lib/carDoors.ts), the
 * space under an open lid, the cabin's screens, and the friends, family and
 * dog riding along (lib/carSeats.ts).
 *
 * - Built bodies (F-250, Cybertruck, Huracan, Challenger, Peterbilt, fire
 *   engine): each door is its own hinged part, built once per spec: the
 *   painted skin, the window, the door card with its armrest and handles.
 *   Shut, it is not drawn at all (the body already draws the shut door).
 *   Opening, the body's own door is cut out where the door sits (a small
 *   shader on this one ride's materials), so you see straight into the real
 *   cabin through the gap, and the door swings out on its hinge.
 * - The Tesla family wears the real model's own doors, frunk and trunk
 *   (TeslaModel.tsx splits them off the body and turns them here).
 * - Under an open trunk or frunk: a carpeted space to look into. Under a
 *   hood: the engine bay (engine, battery, radiator and fluid caps).
 * - The cabin's screens and riders are drawn only while somebody is in the
 *   car or something on it is open, so a parked row of cars costs nothing.
 *
 * Drawn in the ride's own frame (meters, +z forward), raised by the lift kit.
 */
import { useSeatedPlayersStore } from "../../lib/seatedPlayers";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  useCarDoors,
  anyPartOpen,
  carDoorSpec,
  doorHinge,
  doorYaw,
  partAmount,
  partKey,
  partsOf,
  lidPart,
  type CarDoor,
  type CarDoorSpec,
  type CarLid,
  type PartId,
} from "../../lib/carDoors";
import { RIDERS, useCarSeats, type RiderKind } from "../../lib/carSeats";
import { useFourWheeler3dStore } from "../../lib/store";
import { MeterKit } from "./carBodies";
import { mergeBuckets, PartMeshes, type Buckets } from "./vehicleParts";
import { legs, upperBody, ankleOver } from "./figure";
import type { Point } from "./modelGeometry";
import { matteFinish, HeadGear, PersonHead } from "./RiderModel";
import { dogCoat, dogGeometry } from "../livestock/dog";
import { lathe } from "./shapes";
import { CabinScreens } from "./CarCabinModel";

// ---------------------------------------------------------------------------
// The moving parts.
// ---------------------------------------------------------------------------

/** One door, in its hinge's frame (the hinge line on the y axis, heights as in the ride). */
export function doorBuckets(d: CarDoor, skin: "paint" | "steel" = "paint"): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const s = d.side;
  const len = d.z1 - d.z0;
  // From the hinge toward the free edge along z.
  const dir = d.hinge === "front" ? -1 : 1;
  const mid = (dir * len) / 2;
  const thick = Math.max(0.06, d.x - d.inner);
  const h = d.belt - d.bottom;
  const cy = (d.belt + d.bottom) / 2;
  // The skin, then the door's own thickness, then the door card inside.
  k.box(skin, [0.03, h, len - 0.01], [-s * 0.015, cy, mid], 0.012);
  k.box("dark", [thick - 0.04, h - 0.03, len - 0.04], [-s * (thick / 2), cy, mid], 0.01);
  k.box("cabin", [0.03, h - 0.04, len - 0.06], [-s * (thick - 0.015), cy, mid], 0.012);
  // Armrest, pull handle, window switches and a speaker on the card.
  const card = -s * (thick + 0.01);
  k.box("seat", [0.07, 0.05, len * 0.5], [card - s * 0.025, d.belt - 0.2, mid - dir * len * 0.08], 0.02);
  k.box("chrome", [0.02, 0.03, 0.12], [card, d.belt - 0.09, dir * len * 0.7], 0.01);
  k.box("gloss", [0.04, 0.012, 0.12], [card - s * 0.02, d.belt - 0.17, dir * len * 0.62], 0.004);
  k.box("gap", [0.012, 0.15, 0.15], [card, d.bottom + 0.2, dir * len * 0.25], 0.04);
  // The outside handle near the free edge, and a hairline sill below.
  k.box("chrome", [0.03, 0.035, 0.18], [s * 0.01, d.belt - 0.09, dir * (len - 0.22)], 0.012);
  // The window and its frame, from the free edge forward to where the glass ends.
  const g0 = dir * len;
  const g1 = (d.glassFront ?? (d.hinge === "front" ? d.z1 : d.z0)) - (d.hinge === "front" ? d.z1 : d.z0);
  const gz0 = Math.min(g0, g1),
    gz1 = Math.max(g0, g1);
  const gh = d.top - d.belt;
  if (gh > 0.05 && gz1 - gz0 > 0.1) {
    k.box("glass", [0.012, gh - 0.03, gz1 - gz0 - 0.04], [-s * 0.03, d.belt + gh / 2, (gz0 + gz1) / 2], 0.004);
    k.box("gloss", [0.03, 0.03, gz1 - gz0], [-s * 0.03, d.top - 0.015, (gz0 + gz1) / 2], 0.008);
    k.box("gloss", [0.03, gh, 0.03], [-s * 0.03, d.belt + gh / 2, g0 - dir * 0.015], 0.008);
    k.box("rubber", [0.035, 0.02, gz1 - gz0], [-s * 0.03, d.belt + 0.01, (gz0 + gz1) / 2], 0.006);
  }
  return b;
}

/** One lid, in its hinge's frame (the hinge line on the x axis). */
export function lidBuckets(lid: CarLid, skin: "paint" | "steel" = "paint"): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const dy = lid.edgeY - lid.hingeY,
    dz = lid.edgeZ - lid.hingeZ;
  const len = Math.hypot(dy, dz);
  const tilt = Math.atan2(-dy, Math.abs(dz)) * Math.sign(dz);
  const at: Point = [0, dy / 2, dz / 2];
  if (lid.tall) {
    // A long-nose truck's hood: a tall painted box that tips forward whole.
    k.box(skin, [lid.halfWidth * 2, lid.tall, len], [0, dy / 2 + lid.tall / 2, dz / 2], 0.08);
    k.box("dark", [lid.halfWidth * 2 - 0.1, 0.03, len - 0.1], [0, dy / 2 + 0.03, dz / 2], 0.01);
    return b;
  }
  k.box(skin, [lid.halfWidth * 2, 0.035, len], at, 0.015, [tilt, 0, 0]);
  // The inner skin and its stiffening frame underneath.
  k.box("dark", [lid.halfWidth * 2 - 0.08, 0.03, len - 0.06], [0, dy / 2 - 0.03, dz / 2], 0.01, [tilt, 0, 0]);
  k.box("frame", [0.05, 0.03, len - 0.12], [0, dy / 2 - 0.055, dz / 2], 0.008, [tilt, 0, 0]);
  return b;
}

/** The space under a lid along the ride (z0..z1) and how high it reaches. */
export function baySpan(lid: CarLid): { z0: number; z1: number; top: number } {
  if (lid.bay) return lid.bay;
  return {
    z0: Math.min(lid.hingeZ, lid.edgeZ),
    z1: Math.max(lid.hingeZ, lid.edgeZ),
    top: Math.max(lid.hingeY, lid.edgeY) + (lid.tall ?? 0),
  };
}

/**
 * Under a hood: the engine bay. A dark bay with the engine block and its
 * two valve covers, the air cleaner, the radiator at the front, the battery
 * with its red and black posts, and the yellow and orange fluid caps a kid
 * would check with a grown-up.
 */
export function engineBuckets(lid: CarLid): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const { z0, z1 } = baySpan(lid);
  const len = z1 - z0,
    zm = (z0 + z1) / 2;
  const w = lid.halfWidth * 2 - 0.06;
  const floor = lid.floorY;
  const h = Math.max(0.15, Math.min(lid.hingeY, lid.edgeY) - 0.04 - floor);
  // Which end is the front of the ride (the radiator end).
  const front = z1;
  k.box("dark", [w, 0.03, len], [0, floor, zm], 0.01);
  k.sides((s) => k.box("dark", [0.03, h, len], [s * (w / 2), floor + h / 2, zm], 0.01));
  k.box("dark", [w, h, 0.03], [0, floor + h / 2, z0], 0.01);
  // The radiator across the front, its fins as dark slats.
  k.box("frame", [w - 0.1, h * 0.85, 0.06], [0, floor + h * 0.45, front - 0.05], 0.01);
  for (let i = 0; i < 8; i++) k.box("gap", [w - 0.16, 0.008, 0.01], [0, floor + 0.08 + (i * h * 0.75) / 8, front - 0.085], 0.002);
  if (len > 0.5) {
    // The engine: a block, two valve covers in a V, and the air cleaner on top.
    const eLen = Math.min(0.9, len * 0.55),
      eh = Math.min(0.42, h * 0.75),
      ez = zm - len * 0.05;
    k.box("frame", [0.5, eh, eLen], [0, floor + eh / 2 + 0.03, ez], 0.04);
    k.sides((s) => k.box("red", [0.13, 0.07, eLen * 0.9], [s * 0.19, floor + eh + 0.06, ez], 0.03, [0, 0, s * 0.5]));
    k.add("chrome", lathe([[0.16, 0], [0.17, 0.02], [0.17, 0.08], [0.15, 0.1], [0, 0.1]], [0, floor + eh + 0.05, ez], "y", 18));
    // The battery, with its red and black posts.
    const bx = w / 2 - 0.2,
      bz = z0 + Math.min(0.3, len * 0.25);
    k.box("rubber", [0.26, 0.2, 0.18], [bx, floor + 0.13, bz], 0.02);
    k.add("red", lathe([[0.018, 0], [0.018, 0.03], [0, 0.03]], [bx + 0.07, floor + 0.23, bz], "y", 10));
    k.add("dark", lathe([[0.018, 0], [0.018, 0.03], [0, 0.03]], [bx - 0.07, floor + 0.23, bz], "y", 10));
  }
  // The fluid caps: yellow for the oil, orange for the coolant.
  const capY = floor + Math.min(h - 0.05, 0.42);
  k.add("accent", lathe([[0.035, 0], [0.035, 0.03], [0, 0.03]], [-(w / 2 - 0.18), capY, zm + len * 0.15], "y", 12));
  k.add("amber", lathe([[0.04, 0], [0.04, 0.035], [0, 0.035]], [-(w / 2 - 0.16), capY - 0.05, Math.max(z0 + 0.05, zm - len * 0.3)], "y", 12));
  return b;
}

/** The carpeted space under a lid (only drawn while it is open). */
export function tubBuckets(lid: CarLid): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const span = baySpan(lid);
  const z0 = span.z0 + 0.04,
    z1 = span.z1 - 0.04;
  const zm = (z0 + z1) / 2,
    len = z1 - z0;
  const w = lid.halfWidth * 2 - 0.06;
  const top = Math.min(lid.hingeY, lid.edgeY) - 0.03;
  const h = Math.max(0.12, top - lid.floorY);
  // Carpet floor, four carpeted walls, a rubber cargo mat and two tie-down loops.
  k.box("cabin", [w, 0.03, len], [0, lid.floorY, zm], 0.01);
  k.box("rubber", [w - 0.12, 0.012, len - 0.12], [0, lid.floorY + 0.02, zm], 0.02);
  k.sides((s) => k.box("cabin", [0.03, h, len], [s * (w / 2), lid.floorY + h / 2, zm], 0.01));
  for (const z of [z0, z1]) k.box("cabin", [w, h, 0.03], [0, lid.floorY + h / 2, z], 0.01);
  k.sides((s) => k.box("chrome", [0.05, 0.03, 0.02], [s * (w / 2 - 0.15), lid.floorY + 0.04, z0 + 0.05], 0.01));
  // A light in the lid space, like every real trunk.
  k.box("lamp", [0.12, 0.02, 0.04], [0, top - 0.02, zm], 0.008);
  return b;
}

type Parts = Record<string, THREE.BufferGeometry>;
const DOOR_CACHE = new Map<string, Parts>();
function cachedParts(key: string, make: () => Buckets): Parts {
  let hit = DOOR_CACHE.get(key);
  if (!hit) {
    hit = mergeBuckets(make());
    DOOR_CACHE.set(key, hit);
  }
  return hit;
}

/** Every hinge on screen, so one frame loop turns them all (CarDoorRuntime calls poseCarParts). */
export type Leaf = { fleetId: string; part: PartId; shown: number; pose: (g: THREE.Object3D, amount: number) => void; hideShut: boolean };
const LEAVES = new Map<THREE.Object3D, Leaf>();

/** Register a hinged part (TeslaModel.tsx uses this for the real doors). */
export function registerLeaf(g: THREE.Object3D, leaf: Omit<Leaf, "shown">) {
  LEAVES.set(g, { ...leaf, shown: -1 });
  return () => {
    LEAVES.delete(g);
  };
}

/** Turn every drawn hinge to where its door or lid is right now (only the ones that changed). */
export function poseCarParts(now?: number) {
  for (const [g, leaf] of LEAVES) {
    const amount = partAmount(leaf.fleetId, leaf.part, now);
    if (amount === leaf.shown) continue;
    leaf.shown = amount;
    leaf.pose(g, amount);
    if (leaf.hideShut) g.visible = amount > 0.0005;
  }
}

/** How a door or a lid turns on its hinge. */
export function doorPose(d: CarDoor) {
  return (g: THREE.Object3D, amount: number) => {
    g.rotation.y = doorYaw(d, amount);
  };
}
export function lidPose(lid: CarLid) {
  return (g: THREE.Object3D, amount: number) => {
    g.rotation.x = lid.open * amount;
  };
}

// ---------------------------------------------------------------------------
// Cutting the shut door out of the body while it is open.
// ---------------------------------------------------------------------------

const MAX_HOLES = 12;
type HoleUniforms = { uHoleInv: { value: THREE.Matrix4[] }; uHoleCount: { value: number } };

/** Boxes (center, size) in the ride frame where the body is cut away for each part. */
export function holeBoxes(spec: CarDoorSpec, part: PartId): { center: Point; size: Point }[] {
  const lid = part === "trunk" ? spec.trunk : part === "hood" ? spec.hood : null;
  if (lid) {
    const { z0, z1, top } = baySpan(lid);
    const y0 = lid.floorY + 0.04,
      // A flat lid: cut a little above it too (its curve); a set bay stops where it says.
      y1 = lid.bay ? top : top + 0.3;
    return [{ center: [0, (y0 + y1) / 2, (z0 + z1) / 2], size: [lid.halfWidth * 2, y1 - y0, z1 - z0] }];
  }
  const d = spec.doors.find((x) => x.id === part);
  if (!d) return [];
  const x0 = d.inner - 0.03,
    x1 = d.x + 0.25;
  const cx = (d.side * (x0 + x1)) / 2;
  const out: { center: Point; size: Point }[] = [
    { center: [cx, (d.bottom - 0.02 + d.belt) / 2, (d.z0 + d.z1) / 2], size: [x1 - x0, d.belt - d.bottom + 0.02, d.z1 - d.z0] },
  ];
  const gz1 = d.glassFront ?? d.z1;
  if (d.top > d.belt + 0.05) out.push({ center: [cx, (d.belt + d.top + 0.02) / 2, (d.z0 + gz1) / 2], size: [x1 - x0, d.top + 0.02 - d.belt, gz1 - d.z0] });
  return out;
}

const HOLE_VERTEX = "#include <project_vertex>\nvHoleWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;";
const HOLE_FRAGMENT = `for (int i = 0; i < ${MAX_HOLES}; i++) {
  if (i >= uHoleCount) break;
  vec3 q = (uHoleInv[i] * vec4(vHoleWorld, 1.0)).xyz;
  if (abs(q.x) < 0.5 && abs(q.y) < 0.5 && abs(q.z) < 0.5) discard;
}
#include <clipping_planes_fragment>`;

/** A copy of one body material that throws away whatever falls inside the hole boxes. */
function holeMaterial(base: THREE.Material, uniforms: HoleUniforms): THREE.Material {
  const m = base.clone();
  const before = base.onBeforeCompile.bind(base);
  m.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    shader.uniforms.uHoleInv = uniforms.uHoleInv;
    shader.uniforms.uHoleCount = uniforms.uHoleCount;
    shader.vertexShader = "varying vec3 vHoleWorld;\n" + shader.vertexShader.replace("#include <project_vertex>", HOLE_VERTEX);
    shader.fragmentShader =
      `uniform mat4 uHoleInv[${MAX_HOLES}];\nuniform int uHoleCount;\nvarying vec3 vHoleWorld;\n` +
      shader.fragmentShader.replace("#include <clipping_planes_fragment>", HOLE_FRAGMENT);
  };
  const key = base.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|fw3d-car-holes`;
  return m;
}

/**
 * Swaps this one ride's body materials for hole-cutting copies while a door
 * or lid is open, and puts them back once everything is shut.
 */
class BodyCutter {
  uniforms: HoleUniforms = {
    uHoleInv: { value: Array.from({ length: MAX_HOLES }, () => new THREE.Matrix4()) },
    uHoleCount: { value: 0 },
  };
  private copies = new Map<THREE.Material, THREE.Material>();
  private swapped = new Map<THREE.Mesh, THREE.Material>();
  private box = new THREE.Matrix4();
  private scale = new THREE.Vector3();
  private at = new THREE.Vector3();

  /** Cut these boxes (ride frame) out of every body mesh under `ride`, leaving `mine` alone. */
  cut(ride: THREE.Object3D, mine: THREE.Object3D, frame: THREE.Object3D, boxes: { center: Point; size: Point }[]) {
    const n = Math.min(MAX_HOLES, boxes.length);
    for (let i = 0; i < n; i++) {
      this.box
        .makeScale(...(this.scale.set(...boxes[i].size).toArray() as Point))
        .setPosition(this.at.set(...boxes[i].center));
      this.uniforms.uHoleInv.value[i].multiplyMatrices(frame.matrixWorld, this.box).invert();
    }
    this.uniforms.uHoleCount.value = n;
    const walk = (o: THREE.Object3D) => {
      if (o === mine) return;
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material)) {
        const m = mesh.material as THREE.Material;
        if (!this.swapped.has(mesh) || this.swapped.get(mesh) !== m) {
          const isCopy = [...this.copies.values()].includes(m);
          if (!isCopy && !(m as THREE.ShaderMaterial).isShaderMaterial) {
            let copy = this.copies.get(m);
            if (!copy) {
              copy = holeMaterial(m, this.uniforms);
              this.copies.set(m, copy);
            }
            this.swapped.set(mesh, m);
            mesh.material = copy;
          }
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(ride);
  }
  /** Everything shut: the body's own materials back. */
  heal() {
    for (const [mesh, m] of this.swapped) if (this.copies.get(m) === mesh.material) mesh.material = m;
    this.swapped.clear();
    this.uniforms.uHoleCount.value = 0;
  }
  dispose() {
    this.heal();
    for (const c of this.copies.values()) c.dispose();
    this.copies.clear();
  }
}

// ---------------------------------------------------------------------------
// The riders.
// ---------------------------------------------------------------------------

type Body = { shirt: THREE.BufferGeometry; skin: THREE.BufferGeometry; pants: THREE.BufferGeometry; shoes: THREE.BufferGeometry; head: Point };
const BODY_CACHE = new Map<string, Body>();
/** Someone sitting in a seat with their hands on their knees. */
export function seatedBody(seat: { x: number; y: number; z: number; floorDrop: number; lean: number }, key: string): Body {
  let b = BODY_CACHE.get(key);
  if (!b) {
    const pelvis: Point = [seat.x, seat.y + 0.07, seat.z - 0.06];
    const upper = upperBody({
      pelvis,
      lean: Math.max(-0.45, seat.lean),
      hands: [
        [pelvis[0] - 0.12, pelvis[1] + 0.1, pelvis[2] + 0.3],
        [pelvis[0] + 0.12, pelvis[1] + 0.1, pelvis[2] + 0.3],
      ],
      elbowPole: [-0.6, -1, 0.2],
      sleeves: "short",
    });
    const drop = Math.max(0.12, seat.floorDrop);
    const reach = Math.min(0.62, 0.3 + drop * 0.8);
    const ankles = [-1, 1].map((s) => ankleOver([pelvis[0] + s * 0.13, pelvis[1] - drop - 0.06, pelvis[2] + reach], -0.2)) as [Point, Point];
    const lower = legs({ pelvis, ankles, kneePole: [-0.15, 1, 0.3], toe: -0.2 });
    b = { ...upper, ...lower };
    BODY_CACHE.set(key, b);
  }
  return b;
}

/** A friend, a grandparent or a cousin in one seat. Kids sit a little smaller. */
function SeatedPerson({ seat, specKey, kind, shirt, player }: { seat: CarDoorSpec["seats"][number]; specKey: string; kind: RiderKind | "you"; shirt: string; player?: boolean }) {
  const look = kind === "you" ? null : RIDERS[kind];
  const small = !!look?.small;
  const b = seatedBody(seat, `${specKey}|${seat.id}`);
  // Shrink a kid toward the seat, so they still sit on the cushion.
  const k = small ? 0.84 : 1;
  const pivot: Point = [seat.x, seat.y, seat.z];
  return (
    <group name={player ? "helmeted-trail-rider" : "car-rider"} position={pivot} scale={k}>
      <group position={[-pivot[0], -pivot[1], -pivot[2]]}>
        <mesh geometry={b.shirt} material={matteFinish(shirt, 0.85)} castShadow />
        <mesh geometry={b.skin} material={matteFinish("#c49a78", 0.72)} />
        <mesh geometry={b.pants} material={matteFinish(look?.pants ?? "#34403f", 0.9)} />
        <mesh geometry={b.shoes} material={matteFinish("#252a28", 0.7)} />
        <group position={b.head}>
          {look ? (
            // Grandpa and Grandma have gray hair; the kids wear caps in their shirt color.
            <PersonHead hair={look.gray ? "#cfcfcf" : "#4a3324"} cap={look.small ? look.shirt : undefined} full={look.long} />
          ) : (
            <HeadGear kind="none" paint="#2f4650" />
          )}
        </group>
      </group>
    </group>
  );
}

/** The dog sitting up on a seat, a bit smaller than the yard dog so it fits. */
function SeatedDog({ seat }: { seat: CarDoorSpec["seats"][number] }) {
  const shape = dogGeometry();
  return (
    <group name="car-dog" position={[seat.x, seat.y + 0.02, seat.z - 0.02]} scale={0.5}>
      <group position={[0, 0.59, 0]} rotation={[-0.55, 0, 0]}>
        <mesh geometry={shape.torso} material={dogCoat()} castShadow />
        <group position={[0, 0.22, 0.4]} rotation={[0.45, 0, 0]}>
          <mesh geometry={shape.head} material={dogCoat()} />
        </group>
      </group>
      {[
        [-0.15, 0.28],
        [0.15, 0.28],
      ].map(([x, z], i) => (
        <group key={i} position={[x, 0.75, z - 0.1]}>
          <mesh geometry={shape.foreUpper} material={dogCoat()} />
          <group position={[0, -0.27, 0]}>
            <mesh geometry={shape.lower} material={dogCoat()} />
          </group>
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------------------
// One ride's doors.
// ---------------------------------------------------------------------------

/** True while anything on this ride is open, and for a moment after, so a shutting lid still shows what is under it. */
function useOpenLatch(fleetId: string | undefined) {
  return useLinger(useCarDoors_any(fleetId));
}
/** `on`, held a moment (LINGER_MS) after it goes off, so a shutting lid still shows what is under it. */
const LINGER_MS = 800;
export function useLinger(on: boolean): boolean {
  const [late, setLate] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!on) return;
    if (timer.current) clearTimeout(timer.current);
    // When it goes off (this cleanup), keep showing it a moment longer.
    return () => {
      setLate(true);
      timer.current = setTimeout(() => setLate(false), LINGER_MS);
    };
  }, [on]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return on || late;
}
function useCarDoors_any(fleetId: string | undefined) {
  return useCarDoors((s) => {
    if (!fleetId) return false;
    const head = `${fleetId}:`;
    for (const key in s.parts) if (key.startsWith(head) && s.parts[key].to > 0) return true;
    return false;
  });
}

export function CarDoorModel({ type, fleetId, paint, mud = 0, lift = 0, driven = false }: { type: string; fleetId?: string; paint: string; mud?: number; lift?: number; driven?: boolean }) {
  const spec = carDoorSpec(type);
  if (!spec || !fleetId) return null;
  return <CarDoorView spec={spec} fleetId={fleetId} paint={paint} mud={mud} lift={lift} driven={driven} />;
}

function CarDoorView({ spec, fleetId, paint, mud, lift, driven }: { spec: CarDoorSpec; fleetId: string; paint: string; mud: number; lift: number; driven: boolean }) {
  const root = useRef<THREE.Group>(null);
  const cutter = useMemo(() => new BodyCutter(), []);
  useEffect(() => () => cutter.dispose(), [cutter]);
  const open = useOpenLatch(fleetId);
  const riders = useCarSeats((s) => s.riders[fleetId]);
  // Other players sitting in this car (multiplayer), and you in a friend's car.
  const players = useSeatedPlayersStore((s) => s.byRide[fleetId]);
  const mySeat = useCarSeats((s) => (s.player?.rideId === fleetId ? s.player.seat : null));
  const shirt = useFourWheeler3dStore((s) => s.progress.adventure.outfit.color);
  const built = spec.body === "built";
  const parts = useMemo(() => partsOf(spec), [spec]);

  // Cut the shut doors out of the body while they are open (built bodies only).
  useFrame(() => {
    const g = root.current;
    if (!built || !g?.parent) return;
    if (!anyPartOpen(fleetId)) {
      cutter.heal();
      return;
    }
    const boxes = parts.filter((p) => partAmount(fleetId, p) > 0.0005).flatMap((p) => holeBoxes(spec, p));
    if (!boxes.length) {
      cutter.heal();
      return;
    }
    g.updateWorldMatrix(true, false);
    cutter.cut(g.parent, g, g, boxes);
  });

  const seated = mySeat !== null;
  // The player sits in the seat they picked. A built body already draws its
  // driver (LandVehicleModel), so only a passenger seat or the Tesla needs one here.
  const drawMe = driven && seated && mySeat !== null && (!built || !spec.seats.find((x) => x.id === mySeat)?.driver);
  const anyone = seated || (riders && Object.keys(riders).length > 0) || (players && Object.keys(players).length > 0);
  return (
    <group ref={root} name={`car-doors-${spec.type}`} position={[0, lift, 0]}>
      {built &&
        spec.doors.map((d) => {
          const h = doorHinge(d);
          return (
            <group
              key={d.id}
              position={[h.x, 0, h.z]}
              visible={false}
              ref={(g) => {
                if (!g) return;
                return registerLeaf(g, { fleetId, part: d.id, pose: doorPose(d), hideShut: true });
              }}
            >
              <PartMeshes parts={cachedParts(`${spec.type}|${d.id}`, () => doorBuckets(d, spec.skin))} paint={paint} mud={mud} shadows="body" />
            </group>
          );
        })}
      {built &&
        ([spec.hood, spec.trunk].filter(Boolean) as CarLid[]).map((lid) => (
          <group
            key={lidPart(lid)}
            position={[0, lid.hingeY, lid.hingeZ]}
            visible={false}
            ref={(g) => {
              if (!g) return;
              return registerLeaf(g, { fleetId, part: lidPart(lid), pose: lidPose(lid), hideShut: true });
            }}
          >
            <PartMeshes parts={cachedParts(`${spec.type}|${lidPart(lid)}`, () => lidBuckets(lid, spec.skin))} paint={paint} mud={mud} shadows="body" />
          </group>
        ))}
      {/* Under an open lid: the carpeted space you can look into. */}
      {open &&
        ([spec.hood, spec.trunk].filter(Boolean) as CarLid[]).map((lid) => (
          <LidSpace key={lidPart(lid)} spec={spec} lid={lid} fleetId={fleetId} />
        ))}
      {/* Screens and the gauges: only while somebody sits inside or a door is open. */}
      {/* Lit only with you in the driver's seat: a passenger seat leaves the car off. */}
      {(open || seated) && <CabinScreens spec={spec} off={!(driven && mySeat !== null && !!spec.seats.find((x) => x.id === mySeat)?.driver)} />}
      {anyone &&
        spec.seats.map((seat) => {
          if (mySeat === seat.id) return drawMe ? <SeatedPerson key={seat.id} seat={seat} specKey={spec.type} kind="you" shirt={shirt} player /> : null;
          const kind = riders?.[seat.id];
          const someone = players?.[seat.id];
          if (someone) {
            // A built body already draws whoever drives it (LandVehicleModel).
            if (driven && built && seat.driver) return null;
            return <SeatedPerson key={seat.id} seat={seat} specKey={spec.type} kind="you" shirt={someone.shirt} player={someone.me} />;
          }
          if (!kind) return null;
          if (kind === "dog") return <SeatedDog key={seat.id} seat={seat} />;
          return <SeatedPerson key={seat.id} seat={seat} specKey={spec.type} kind={kind} shirt={RIDERS[kind].shirt} />;
        })}
    </group>
  );
}

/** The space under one lid, drawn while that lid is open (or shutting). */
function LidSpace({ spec, lid, fleetId }: { spec: CarDoorSpec; lid: CarLid; fleetId: string }) {
  const shown = useLinger(useCarDoors((s) => (s.parts[partKey(fleetId, lidPart(lid))]?.to ?? 0) > 0));
  if (!shown) return null;
  // A hood opens on an engine; a frunk or a trunk on a carpeted space.
  const engine = lid.kind === "hood";
  return (
    <PartMeshes
      parts={cachedParts(`${spec.type}|${lidPart(lid)}|${engine ? "engine" : "tub"}`, () => (engine ? engineBuckets(lid) : tubBuckets(lid)))}
      paint="#333333"
      accent="#f2c230"
      shadows="body"
    />
  );
}
