"use client";

/**
 * Crash into a tree too fast and you fly off your ride.
 *
 * `crashIntoTree` runs the moment a land ride hits a tree faster than 15 mph
 * (components/Props.tsx calls it): the tree starts to topple, the ride stays
 * parked at the tree, and the rider is thrown forward in an arc. The walker
 * (components/Player.tsx) flies the arc and then limps. `TreeCrashRuntime`
 * draws the falling trees, drops their logs when they land, and runs the
 * limp clock. The rules and numbers live in lib/treeCrash.ts.
 */
import { memo, useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useActivitiesSession } from "../lib/activitiesSession";
import { sceneryId } from "../lib/activities";
import { fellTreeProgress } from "../lib/lumber";
import { heightAt, type PlacedProp } from "../lib/terrain";
import { waterDepthAt } from "../lib/water";
import { footSupportHeight } from "../lib/foot";
import { sounds } from "../lib/sounds";
import {
  crashSeverity,
  isOpenRide,
  LANDING_MAX_WATER,
  limpFactor,
  safeThrowDistance,
  throwArc,
  throwDistance,
} from "../lib/treeCrash";
import {
  flying,
  launchRider,
  recordRideSpeed,
  requestJolt,
  tickLimp,
  useTreeCrash,
  type FallingTree,
} from "../lib/treeCrashSession";
import { parkActive } from "./AdventureRuntime";
import { forestGeometry, forestMaterials } from "./forestGeometry";
import { TreeSpin } from "./TreeSpin";

/** Seconds for a tree to swing from standing to lying down. */
const FALL_SECONDS = 1.5;
/** It lies there a moment, then sinks away and leaves its logs. */
const LIE_SECONDS = 2.2;
const SINK_SECONDS = 0.8;

type RapierApi = ReturnType<typeof useRapier>;
/** The physics world, kept so a crash can look down the flight path for walls. */
let physics: Pick<RapierApi, "world" | "rapier"> | null = null;

/** How far along the flight something solid is in the way, or null when clear. */
function blockedAlong(
  from: { x: number; z: number },
  dir: { x: number; z: number },
  distance: number,
): number | null {
  if (!physics) return null;
  const { world, rapier } = physics;
  const fx = from.x,
    fz = from.z,
    tx = fx + dir.x * distance,
    tz = fz + dir.z * distance;
  // Chest height above the ground at both ends, so a gentle slope is fine
  // but a wall, a fence, a tree or a steep hill stops the flight.
  const fy = heightAt(fx, fz) + 1.2,
    ty = heightAt(tx, tz) + 1;
  const dx = tx - fx,
    dy = ty - fy,
    dz = tz - fz,
    len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return null;
  const ray = new rapier.Ray(
    { x: fx, y: fy, z: fz },
    { x: dx / len, y: dy / len, z: dz / len },
  );
  const hit = world.castRay(
    ray,
    len,
    true,
    rapier.QueryFilterFlags.EXCLUDE_DYNAMIC |
      rapier.QueryFilterFlags.EXCLUDE_KINEMATIC |
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
  );
  return hit ? (hit.timeOfImpact / len) * distance : null;
}

/**
 * Knock a standing tree over toward `fallHeading` (a compass heading, same
 * convention as the rider). It leaves the world at once, is drawn falling,
 * and leaves logs where it lands, saved like a chainsawed tree.
 */
export function toppleTree(tree: PlacedProp, fallHeading: number) {
  const store = useFourWheeler3dStore.getState();
  const id = sceneryId("tree", tree);
  if (store.progress.adventure.activities.brokenProps.includes(id)) return;
  store.updateProgress((value) => ({
    ...value,
    adventure: {
      ...value.adventure,
      activities: {
        ...value.adventure.activities,
        brokenProps: [
          ...new Set([...value.adventure.activities.brokenProps, id]),
        ].slice(0, 5000),
      },
    },
  }));
  useActivitiesSession.setState((s) => ({
    debris: [...s.debris.slice(-15), { id, ...tree, kind: "tree" }],
  }));
  useTreeCrash.setState((s) => ({
    falling: [
      ...s.falling.slice(-5),
      {
        id,
        x: tree.x,
        y: tree.y,
        z: tree.z,
        species: tree.species,
        scale: tree.scale,
        rotation: tree.rotation,
        fallHeading,
      },
    ],
  }));
}

/**
 * A land ride just hit `tree` at `speed` (meters per second, before the bounce).
 * `pose` is where the ride is right now.
 */
export function crashIntoTree(
  tree: PlacedProp,
  pose: { x: number; y: number; z: number; heading: number },
  speed: number,
) {
  if (flying()) return;
  const store = useFourWheeler3dStore.getState(),
    session = useAdventureSession.getState();
  const id = sceneryId("tree", tree);
  if (store.progress.adventure.activities.brokenProps.includes(id)) return;
  const rideId = store.progress.adventure.activeVehicleId;

  // Which way you were going: the ride's nose, or its tail when reversing.
  const fx = Math.sin(pose.heading),
    fz = Math.cos(pose.heading),
    ahead = (tree.x - pose.x) * fx + (tree.z - pose.z) * fz >= 0 ? 1 : -1;
  const dir = { x: fx * ahead, z: fz * ahead };
  const travelHeading = Math.atan2(dir.x, dir.z);

  // Away from the ride, but off to one side so it never lands on the rider
  // flying out past it.
  toppleTree(
    tree,
    travelHeading + ((tree.x * 13.7 + tree.z * 7.3) % 1 > 0.5 ? 0.7 : -0.7),
  );

  // A roof and a seatbelt: the ride stops dead with a jolt and you stay in.
  const rideType = rideId ? store.progress.adventure.fleet[rideId]?.type : null;
  if (!rideType || !isOpenRide(rideType)) {
    const back = Math.min(1.5, Math.abs(speed) * 0.06);
    requestJolt({ x: -dir.x * back, z: -dir.z * back }, crashSeverity(speed));
    sounds.setEnabled(store.progress.settings.soundEnabled);
    sounds.playThud(1);
    store.setHint("Crash! Good thing you had a roof and a seatbelt.");
    return;
  }

  // Where you land: out past the tree, shorter if a wall or deep water is there.
  const past = 0.19 * tree.scale + 0.25;
  const start = { x: tree.x + dir.x * past, z: tree.z + dir.z * past };
  const wanted = throwDistance(speed);
  const blocked = blockedAlong(start, dir, wanted);
  const distance = safeThrowDistance(
    wanted,
    blocked === null ? null : blocked + past,
    (d) =>
      waterDepthAt(tree.x + dir.x * d, tree.z + dir.z * d) > LANDING_MAX_WATER,
  );
  const lx = tree.x + dir.x * distance,
    lz = tree.z + dir.z * distance;
  const from = {
    x: pose.x,
    y: Math.max(pose.y + 0.5, heightAt(pose.x, pose.z) + 0.6),
    z: pose.z,
  };
  const to = { x: lx, y: footSupportHeight(heightAt(lx, lz)), z: lz };

  // Leave the ride parked right where it hit, then put the rider on foot.
  useAdventureSession.setState({
    playerSnapshot: { ...pose, heading: pose.heading, speed: 0 },
  });
  parkActive();
  store.updateProgress((p) => ({
    ...p,
    adventure: {
      ...p.adventure,
      rider: { mode: "foot", position: to, heading: travelHeading },
    },
  }));
  store.setMode("foot");
  store.clearNos();
  session.openPanel(null);
  session.relocate(from, travelHeading);
  launchRider(
    throwArc(from, to),
    travelHeading,
    limpFactor(speed),
    crashSeverity(speed),
    rideId,
  );
  sounds.setEnabled(store.progress.settings.soundEnabled);
  sounds.playThud(1);
  store.setHint("Ouch! You flew off your ride!");
}

let treeGeometry: ReturnType<typeof forestGeometry>[] | null = null;
const geometryFor = (species: 0 | 1 | 2) =>
  (treeGeometry ??= ([0, 1, 2] as const).map((s) => forestGeometry(s)))[
    species
  ];

const UP = new THREE.Vector3(0, 1, 0);
const axis = new THREE.Vector3();
const tip = new THREE.Quaternion();
const yaw = new THREE.Quaternion();

/** How far over the tree is (radians from standing) `age` seconds after the hit. */
function fallAngle(age: number): number {
  const down = Math.PI / 2 - 0.06;
  if (age < FALL_SECONDS) {
    // Slow at first, then faster and faster, the way a real tree goes over.
    const u = age / FALL_SECONDS;
    return down * u * u;
  }
  // A little bounce when it hits the ground.
  const after = age - FALL_SECONDS;
  return down - 0.08 * Math.abs(Math.sin(after * 9)) * Math.exp(-after * 5);
}

const FallingTreeMesh = memo(function FallingTreeMesh({
  tree,
}: {
  tree: FallingTree;
}) {
  const group = useRef<THREE.Group>(null);
  const age = useRef(0);
  const dropped = useRef(false);
  const geometry = geometryFor(tree.species);
  const material = forestMaterials()[tree.species];
  useFrame((_, delta) => {
    const g = group.current;
    if (!g) return;
    const store = useFourWheeler3dStore.getState();
    if (store.isPaused) return;
    age.current += Math.min(delta, 0.1);
    const a = age.current;
    // Tip over toward the fall direction: around the axis up x fall.
    axis.set(Math.cos(tree.fallHeading), 0, -Math.sin(tree.fallHeading));
    tip.setFromAxisAngle(axis, fallAngle(a));
    yaw.setFromAxisAngle(UP, tree.rotation);
    g.quaternion.copy(tip).multiply(yaw);
    const sinking = a - FALL_SECONDS - LIE_SECONDS;
    g.position.set(
      tree.x,
      tree.y - (sinking > 0 ? (sinking / SINK_SECONDS) * 1.5 : 0),
      tree.z,
    );
    if (!dropped.current && a >= FALL_SECONDS) {
      // Thump, and the trunk becomes logs to pick up, just like the chainsaw.
      dropped.current = true;
      sounds.setEnabled(store.progress.settings.soundEnabled);
      sounds.playThud(0.7);
      store.updateProgress((value) => ({
        ...value,
        // The logs lie where the trunk landed, a few meters down the fall
        // line, so they are not piled against the ride (or the E button).
        adventure: fellTreeProgress(value.adventure, tree.id, {
          x: tree.x + Math.sin(tree.fallHeading) * 3.5 * tree.scale,
          z: tree.z + Math.cos(tree.fallHeading) * 3.5 * tree.scale,
        }),
      }));
    }
    if (sinking > SINK_SECONDS)
      useTreeCrash.setState((s) => ({
        falling: s.falling.filter((t) => t.id !== tree.id),
      }));
  });
  return (
    <group ref={group} position={[tree.x, tree.y, tree.z]} scale={tree.scale}>
      <mesh geometry={geometry.bark} material={material.bark} castShadow />
      <mesh geometry={geometry.leaves} material={material.leaves} castShadow />
    </group>
  );
});

/** Falling trees, the speed memory and the limp clock. Lives inside <Physics>. */
export function TreeCrashRuntime() {
  const { world, rapier } = useRapier();
  useEffect(() => {
    physics = { world, rapier };
    return () => {
      if (physics?.world === world) physics = null;
    };
  }, [world, rapier]);
  const { playerSpeedRef } = useGameContext();
  const falling = useTreeCrash((s) => s.falling);
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    if (store.isPaused) return;
    const dt = Math.min(delta, 0.1);
    recordRideSpeed(playerSpeedRef.current, dt, store.mode === "vehicle");
    tickLimp(dt, store.mode);
  });
  return (
    <group name="tree-crash">
      <TreeSpin />
      {falling.map((tree) => (
        <FallingTreeMesh key={tree.id} tree={tree} />
      ))}
    </group>
  );
}

export default TreeCrashRuntime;
