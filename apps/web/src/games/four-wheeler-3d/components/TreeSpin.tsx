"use client";

/**
 * Tires spinning against a tree: grass and dirt flying, bald spots left behind.
 *
 * When a land ride pushes on a tree too slowly to knock it over (15 mph or
 * less, lib/treeSpin.ts), every tire spins in place, throws clumps of grass
 * and dirt up behind it, and wears a patch of bare dirt into the ground that
 * grows the longer you spin. The patches stay (they are remembered on this
 * computer), and components/NearGrass.tsx hides the grass on them.
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { chunkCoordsFor, heightAt, propsForChunk } from "../lib/terrain";
import { sceneryId } from "../lib/activities";
import { tuningFor } from "../lib/vehicles";
import { isLandRide } from "../lib/treeCrash";
import { gameHour } from "../lib/grassSeed";
import { bareSpotGeometry, bareSpotMaterial } from "./bareSpot";
import {
  loadPatches,
  patchGrowth,
  savePatches,
  spinningAgainstTree,
  treeInTheWay,
  treeSpinLive,
  wearPatch,
} from "../lib/treeSpin";

const CLODS = 140;
const DRAWN_PATCHES = 160;
/** Clods a second per spinning tire at full spin. */
const CLOD_RATE = 22;
const GRASS = [new THREE.Color("#3f6a22"), new THREE.Color("#6f9a3a")];
const DIRT = [new THREE.Color("#4a3824"), new THREE.Color("#7a5a3a")];

/** Bare spots that grow back through sprouts to grass (components/bareSpot.ts). */
const PATCH_GEOMETRY = bareSpotGeometry(DRAWN_PATCHES);
const PATCH_MATERIAL = bareSpotMaterial();

const scratch = new THREE.Object3D();
const color = new THREE.Color();
const quat = new THREE.Quaternion();
const wheel = new THREE.Vector3();

type Clod = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  spin: number;
};

/** All trees standing in the chunks around a spot. */
function treesNear(x: number, z: number, broken: readonly string[]) {
  const { cx, cz } = chunkCoordsFor(x, z);
  const out = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const t of propsForChunk(cx + i, cz + j).trees)
        if (Math.abs(t.x - x) < 12 && Math.abs(t.z - z) < 12)
          if (!broken.includes(sceneryId("tree", t))) out.push(t);
  return out;
}

export function TreeSpin() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const clodMesh = useRef<THREE.InstancedMesh>(null);
  const patchMesh = useRef<THREE.InstancedMesh>(null);
  const clodPool = useRef<Clod[]>(
    Array.from({ length: CLODS }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 1,
      life: 0,
      spin: 0,
    })),
  );
  const next = useRef(0);
  const carry = useRef(0);
  const shown = useRef(-1);
  const sinceSave = useRef(0);
  const lastTreeCheck = useRef(0);
  const treeAhead = useRef(false);

  useEffect(() => {
    loadPatches();
    return () => savePatches();
  }, []);

  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    if (store.isPaused) return;
    const dt = Math.min(delta, 0.1);
    const clods = clodPool.current;
    const a = store.progress.adventure;
    const ride = a.fleet[a.activeVehicleId ?? ""];
    const driving =
      store.mode === "vehicle" && !!ride && isLandRide(ride.type);
    const speed = playerSpeedRef.current;
    const pos = playerPos.current,
      q = playerQuat.current;
    const heading = Math.atan2(
      2 * (q.w * q.y + q.x * q.z),
      1 - 2 * (q.x * q.x + q.y * q.y),
    );
    const tuning = driving ? tuningFor(ride.type) : null;

    // Look for a trunk at the bumper only while pushing and barely moving.
    lastTreeCheck.current += dt;
    if (
      tuning &&
      treeSpinLive.engine !== 0 &&
      Math.abs(speed) < 2 &&
      lastTreeCheck.current > 0.1
    ) {
      lastTreeCheck.current = 0;
      treeAhead.current = !!treeInTheWay(
        { x: pos.x, z: pos.z, heading },
        tuning.chassis,
        treeSpinLive.engine,
        treesNear(pos.x, pos.z, a.activities.brokenProps),
      );
    } else if (!tuning || treeSpinLive.engine === 0 || Math.abs(speed) >= 2)
      treeAhead.current = false;

    const stuck =
      driving &&
      spinningAgainstTree({
        speed,
        engine: treeSpinLive.engine,
        treeAhead: treeAhead.current,
      });
    treeSpinLive.spin = stuck
      ? Math.min(1, treeSpinLive.spin + dt * 4)
      : Math.max(0, treeSpinLive.spin - dt * 3);

    // Every tire wears its spot and throws clods.
    if (tuning && treeSpinLive.spin > 0.2) {
      quat.set(q.x, q.y, q.z, q.w);
      const push = Math.sign(treeSpinLive.engine) || 1;
      const backX = -Math.sin(heading) * push,
        backZ = -Math.cos(heading) * push;
      carry.current += CLOD_RATE * 4 * treeSpinLive.spin * dt;
      for (const [wx, , wz] of tuning.wheelPositions) {
        wheel.set(wx, 0, wz).applyQuaternion(quat).add(pos);
        if (stuck) {
          treeSpinLive.patches = wearPatch(
            treeSpinLive.patches,
            wheel,
            dt * treeSpinLive.spin,
          );
          treeSpinLive.version++;
        }
      }
      while (carry.current >= 1) {
        carry.current -= 1;
        const w = tuning.wheelPositions[next.current % 4];
        wheel.set(w[0], 0, w[2]).applyQuaternion(quat).add(pos);
        const slot = next.current % CLODS,
          c = clods[slot];
        next.current++;
        const fan = (Math.random() - 0.5) * 1.6;
        c.x = wheel.x;
        c.z = wheel.z;
        c.y = heightAt(wheel.x, wheel.z) + 0.1;
        c.vx = backX * (2 + Math.random() * 2.5) + backZ * fan;
        c.vz = backZ * (2 + Math.random() * 2.5) - backX * fan;
        c.vy = 2.2 + Math.random() * 2.8;
        c.age = 0;
        c.life = 0.7 + Math.random() * 0.6;
        c.spin = Math.random() * 10;
        if (clodMesh.current) {
          const [dark, light] = Math.random() < 0.6 ? GRASS : DIRT;
          clodMesh.current.setColorAt(
            slot,
            color.copy(dark).lerp(light, Math.random()),
          );
        }
      }
    }

    // Fly the clods.
    const mesh = clodMesh.current;
    if (mesh) {
      clods.forEach((c, i) => {
        if (c.age < c.life) {
          c.age += dt;
          c.vy -= 12 * dt;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.z += c.vz * dt;
          const floor = heightAt(c.x, c.z) + 0.03;
          if (c.y < floor) {
            c.y = floor;
            c.vx *= 0.3;
            c.vz *= 0.3;
            c.vy = 0;
          }
        }
        const alive = c.age < c.life;
        scratch.position.set(c.x, c.y, c.z);
        scratch.rotation.set(c.age * c.spin, c.spin, c.age * 3);
        scratch.scale.setScalar(alive ? 1 - (c.age / c.life) * 0.5 : 0);
        scratch.updateMatrix();
        mesh.setMatrixAt(i, scratch.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // Redraw the worn patches near the rider when they change or you move on.
    const patches = patchMesh.current;
    if (patches && shown.current !== treeSpinLive.version) {
      shown.current = treeSpinLive.version;
      const list = treeSpinLive.patches.slice(-DRAWN_PATCHES);
      // Each spot grows back over two game days (lib/treeSpin.ts).
      const now = gameHour(store.progress.day, store.clock);
      const growth = patches.geometry.getAttribute(
        "aGrowth",
      ) as THREE.InstancedBufferAttribute;
      list.forEach((p, i) => {
        growth.setX(i, patchGrowth(p, now));
        scratch.position.set(p.x, heightAt(p.x, p.z) + 0.025, p.z);
        // A slightly squashed, turned oval so it does not look stamped.
        scratch.rotation.set(-Math.PI / 2, 0, (p.x * 7.1 + p.z * 3.3) % 6.28);
        scratch.scale.set(p.r, p.r * 0.8, 1);
        scratch.updateMatrix();
        patches.setMatrixAt(i, scratch.matrix);
      });
      patches.count = list.length;
      patches.instanceMatrix.needsUpdate = true;
      growth.needsUpdate = true;
    }

    sinceSave.current += dt;
    if (stuck && sinceSave.current > 2) {
      sinceSave.current = 0;
      savePatches();
    }
  });

  return (
    <group name="tree-spin">
      <instancedMesh
        ref={clodMesh}
        args={[undefined, undefined, CLODS]}
        frustumCulled={false}
      >
        <dodecahedronGeometry args={[0.06, 0]} />
        <meshStandardMaterial roughness={1} />
      </instancedMesh>
      <instancedMesh
        ref={patchMesh}
        args={[PATCH_GEOMETRY, PATCH_MATERIAL, DRAWN_PATCHES]}
        dispose={null}
        frustumCulled={false}
        receiveShadow
      />
    </group>
  );
}

export default TreeSpin;
