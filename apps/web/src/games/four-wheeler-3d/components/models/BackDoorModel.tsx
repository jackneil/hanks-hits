"use client";
/**
 * The back that opens on a truck or trailer (lib/backDoors.ts): a tailgate
 * that drops, a ramp gate that lays down to the ground, a lift gate, a
 * swing door or a roll-up door, turning on its hinge over BACK_SECONDS.
 *
 * Each shape is built once per type and shared by every ride of that type
 * (geometry in the shared finishes, so no new materials). Where the body has
 * no inside drawn behind the door, a dark opening sits between the body and
 * the door, so an open back shows a way in instead of the closed panel.
 *
 * Drawn in the ride model's own frame (meters, +z forward), the same one the
 * spec is written in. With no fleet id (a shop preview) it stays shut.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { backAmount, backSpec, type BackSpec } from "../../lib/backDoors";
import { MeterKit, wheelsOf } from "./carBodies";
import { f250Tailgate } from "./f250Body";
import { ramTailgate } from "./monsterBody";
import { place, plate } from "./realBody";
import { mergeBuckets, PartMeshes, type Buckets } from "./vehicleParts";

/** True for the kinds that hang down from a hinge along their top edge. */
const hangs = (spec: BackSpec) => spec.kind === "liftgate" || spec.kind === "rollup";

/** Move every piece of a bucket set (a part built where it sits closed, to its hinge). */
function shift(b: Buckets, y: number, z: number) {
  for (const list of Object.values(b)) for (const g of list) g.translate(0, y, z);
}

/** The moving part, in its hinge's frame: the hinge line on the x axis. */
export function leafBuckets(spec: BackSpec): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const { width: w, height: h, thick: t } = spec;
  const cy = hangs(spec) ? -h / 2 : h / 2;
  // The far edge from the hinge (top of a tailgate, bottom of a lift gate).
  const edge = hangs(spec) ? -h : h;
  const back = -t / 2;
  switch (spec.look) {
    case "f250":
      // The real one, SUPER DUTY and all, moved from where it sits closed.
      f250Tailgate(k, wheelsOf("truck"));
      shift(b, -spec.hingeY, -spec.hingeZ);
      break;
    case "ram":
      ramTailgate(k);
      shift(b, -spec.hingeY, -spec.hingeZ);
      break;
    case "steel":
      // The Cybertruck's flat steel gate with the red light bar across its top.
      k.box("steel", [w, h, t], [0, cy, 0], 0.006);
      k.add("red", place(plate(w - 0.04, 0.035, 0.02, 0.01), [0, edge - 0.06, back - 0.006], [0, Math.PI, 0]));
      k.box("gap", [w - 0.1, 0.006, 0.006], [0, 0.03, back - 0.002], 0.001);
      break;
    case "paint":
      k.box("paint", [w, h, t], [0, cy, 0], 0.02);
      // A latch handle near the top and two hinge knuckles.
      k.box("dark", [0.32, 0.05, 0.03], [0, edge - 0.1, back - 0.012], 0.01);
      k.sides((s) => k.box("frame", [0.1, 0.06, 0.06], [s * (w / 2 - 0.15), 0.02, 0], 0.01));
      break;
    case "armor":
      k.box("paint", [w, h, t], [0, cy, 0], 0.03);
      if (spec.kind === "swing") {
        // A thick armored door: a small bullet-proof window and a big handle.
        const cx = -(spec.hingeSide ?? 1) * (w / 2);
        b.paint[b.paint.length - 1].translate(cx, 0, 0);
        k.box("glass", [0.3, 0.36, 0.03], [cx, h * 0.72, back - 0.01], 0.02);
        k.box("dark", [0.06, 0.32, 0.05], [cx - (spec.hingeSide ?? 1) * (w * 0.32), h * 0.45, back - 0.02], 0.015);
        for (const y of [0.2, h - 0.2]) k.box("frame", [0.12, 0.14, 0.1], [0, y, 0], 0.02);
      } else {
        // A troop ramp: the little door set in it and grip bars down its face.
        k.box("dark", [0.6, Math.min(0.85, h - 0.15), 0.03], [0, h * 0.55, back - 0.01], 0.02);
        for (let y = 0.15; y < h - 0.1; y += 0.22) k.box("frame", [w - 0.2, 0.03, 0.03], [0, y, back - 0.012], 0.008);
      }
      break;
    case "mesh":
      // A fold-down ramp gate: a painted frame and a steel mesh of bars.
      k.sides((s) => k.box("paint", [0.06, h, t], [s * (w / 2 - 0.03), cy, 0], 0.01));
      k.box("paint", [w, 0.05, t], [0, edge - 0.025, 0], 0.01);
      k.box("paint", [w, 0.05, t], [0, 0.025, 0], 0.01);
      for (let i = 1; i < 12; i++) k.tube("dark", [-w / 2 + (i * w) / 12, 0.04, 0], [-w / 2 + (i * w) / 12, edge - 0.04, 0], 0.012);
      for (const y of [h * 0.35, h * 0.68]) k.tube("dark", [-w / 2 + 0.05, y, 0], [w / 2 - 0.05, y, 0], 0.01);
      break;
    case "ramps":
      // One car-hauler ramp: two rails and grip rungs (drawn once per ramp).
      k.sides((s) => k.box("paint", [0.05, h, 0.07], [s * (w / 2 - 0.025), cy, 0], 0.01));
      for (let y = 0.08; y < h - 0.04; y += 0.14) k.box("metal", [w - 0.06, 0.025, 0.04], [0, y, 0.01], 0.006);
      k.box("metal", [w, 0.04, 0.09], [0, edge - 0.02, 0], 0.01);
      break;
    case "canvas":
      // The canvas flap with two tie-down straps.
      k.box("paint", [w, h, t], [0, cy, 0], 0.01);
      k.sides((s) => k.box("dark", [0.05, h, 0.01], [s * (w / 3), cy, back - 0.006], 0.003));
      k.box("dark", [w, 0.04, 0.02], [0, edge + 0.02, 0], 0.008);
      break;
    case "slats":
      // A roll-up compartment door: aluminum slats and a pull bar at the bottom.
      k.box("metal", [w, h, t], [0, cy, 0], 0.01);
      for (let y = 0.1; y < h - 0.05; y += 0.1) k.box("dark", [w - 0.04, 0.008, 0.006], [0, -y, back - 0.002], 0.002);
      k.box("chrome", [w * 0.7, 0.04, 0.04], [0, edge + 0.08, back - 0.02], 0.015);
      break;
    case "tipper":
      // The tipping trailer's tailgate with ribs and the grain chute in its middle.
      k.box("paint", [w, h, t], [0, cy, 0], 0.02);
      for (const x of [-0.8, -0.27, 0.27, 0.8]) k.box("frame", [0.08, h - 0.1, 0.06], [x, cy, back - 0.03], 0.01);
      k.box("frame", [0.4, 0.3, 0.12], [0, 0.35 - spec.hingeY, -0.05], 0.02);
      break;
    case "frame":
      // A forage wagon's back door: a steel frame with upright ribs.
      k.box("frame", [w, h, t], [0, cy, 0], 0.02);
      for (let x = -w / 2 + 0.3; x < w / 2 - 0.2; x += 0.5) k.box("metal", [0.05, h - 0.1, 0.04], [x, cy, back - 0.02], 0.01);
      break;
    case "none":
      break;
  }
  return b;
}

/** The parts that stay put: the dark opening, a roll-up door's drum. */
export function fixedBuckets(spec: BackSpec): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  if (spec.holeZ !== null) {
    const cy = spec.hingeY + (hangs(spec) ? -spec.height / 2 : spec.height / 2);
    k.box("dark", [spec.width, spec.height, 0.003], [spec.x, cy, spec.holeZ], 0.001);
  }
  if (spec.kind === "rollup")
    k.tube(spec.look === "canvas" ? "paint" : "metal", [spec.x - spec.width / 2, spec.hingeY + 0.05, spec.hingeZ - 0.02], [spec.x + spec.width / 2, spec.hingeY + 0.05, spec.hingeZ - 0.02], 0.07);
  return b;
}

/** Built once per spec, shared by every ride of that type. */
const CACHE = new Map<BackSpec, { leaf: Record<string, THREE.BufferGeometry>; fixed: Record<string, THREE.BufferGeometry> }>();
function partsFor(spec: BackSpec) {
  let hit = CACHE.get(spec);
  if (!hit) {
    hit = { leaf: mergeBuckets(leafBuckets(spec)), fixed: mergeBuckets(fixedBuckets(spec)) };
    CACHE.set(spec, hit);
  }
  return hit;
}

/** Turn (or roll) one hinge to `amount` open, 0..1. */
export function poseLeaf(spec: BackSpec, g: THREE.Object3D, amount: number) {
  if (spec.kind === "rollup") g.scale.y = Math.max(0.02, 1 - spec.open * amount);
  else if (spec.kind === "swing") g.rotation.y = -(spec.hingeSide ?? 1) * spec.open * amount;
  else g.rotation.x = spec.open * amount;
}

/** Where each hinge sits (the car hauler has two ramps). */
export function hingesOf(spec: BackSpec): [number, number, number][] {
  const xs = spec.ramps ?? [spec.kind === "swing" ? spec.x + (spec.hingeSide ?? 1) * (spec.width / 2) : spec.x];
  return xs.map((x) => [x, spec.hingeY, spec.hingeZ]);
}

export function BackDoorModel({
  type,
  id,
  capacity = 1,
  paint,
  mud = 0,
}: {
  type: string;
  /** The fleet id whose back this is; none (a preview) means shut. */
  id?: string;
  /** The plain trailer is long when it carries more than one ride. */
  capacity?: number;
  paint: string;
  mud?: number;
}) {
  const spec = backSpec(type, capacity);
  if (!spec || spec.kind === "vault") return null;
  return <BackDoorView spec={spec} id={id} paint={paint} mud={mud} />;
}

/**
 * Every hinge on screen, so one frame loop turns them all
 * (BackDoorRuntime.tsx calls poseBacks) instead of one per ride.
 */
const LEAVES = new Map<THREE.Group, { spec: BackSpec; id: string; shown: number }>();

/** Turn every drawn hinge to where its back is right now (only the ones that changed). */
export function poseBacks(now?: number) {
  for (const [g, leaf] of LEAVES) {
    const amount = backAmount(leaf.id, now);
    if (amount === leaf.shown) continue;
    leaf.shown = amount;
    poseLeaf(leaf.spec, g, amount);
  }
}

function BackDoorView({ spec, id, paint, mud }: { spec: BackSpec; id?: string; paint: string; mud: number }) {
  const parts = useMemo(() => partsFor(spec), [spec]);
  const hinges = useMemo(() => hingesOf(spec), [spec]);
  return (
    <group name={`back-${spec.type}`}>
      <PartMeshes parts={parts.fixed} paint={paint} mud={mud} shadows="body" />
      {hinges.map((at, i) => (
        <group
          key={i}
          position={at}
          ref={(g) => {
            // A preview with no fleet id stays shut, so it never needs turning.
            if (!g || !id) return;
            LEAVES.set(g, { spec, id, shown: 0 });
            return () => {
              LEAVES.delete(g);
            };
          }}
        >
          <PartMeshes parts={parts.leaf} paint={paint} mud={mud} shadows="body" />
        </group>
      ))}
    </group>
  );
}
