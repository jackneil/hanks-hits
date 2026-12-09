"use client";
/**
 * Thrown mud that looks like mud: small, lumpy, wet clods and droplets.
 *
 * Real roost off a spinning tire is mostly tiny bits (a couple of
 * centimeters) with the odd bigger lump, dark brown to wet black and a bit
 * glossy. It leaves the tread fast, arcs up and back, falls hard under
 * gravity, and the bigger bits splat flat on the ground for a moment. The
 * smallest ones are stretched along their motion, so a fast fling reads as
 * short streaks near the tire.
 *
 * One fixed pool of instanced lumps, recycled round and round, so nothing is
 * created while the game runs. components/Effects.tsx decides when and where
 * mud is thrown and calls `throwClod`; this file only flies and draws it.
 */
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { isTouchDevice } from "./quality";

const COUNT = { desktop: 240, touch: 120 };
/** How long a splat stays on the ground, seconds. */
const SPLAT_SECONDS = 1.4;
/** Out of play and out of sight. */
const PARKED_Y = -10000;

type ClodPool = {
  count: number;
  next: number;
  pos: Float32Array;
  vel: Float32Array;
  /** Radius in meters. */
  size: Float32Array;
  /** Seconds left in the air (or, once landed, on the ground). */
  life: Float32Array;
  /** 0 flying, 1 a splat on the ground. */
  landed: Uint8Array;
  /** Per clod tint, 0 wet black .. 1 brown. */
  tone: Float32Array;
};

let pool: ClodPool | null = null;
function makePool(count: number): ClodPool {
  return {
    count,
    next: 0,
    pos: new Float32Array(count * 3).fill(PARKED_Y),
    vel: new Float32Array(count * 3),
    size: new Float32Array(count),
    life: new Float32Array(count),
    landed: new Uint8Array(count),
    tone: new Float32Array(count),
  };
}

/**
 * Throw one clod. Size is picked here: mostly 1 to 1.5 cm radius bits, a few
 * up to 4 cm (2 to 8 cm across).
 */
export function throwClod(
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
) {
  const p = pool;
  if (!p) return;
  const i = p.next;
  p.next = (p.next + 1) % p.count;
  const at = i * 3;
  p.pos[at] = x;
  p.pos[at + 1] = y;
  p.pos[at + 2] = z;
  p.vel[at] = vx;
  p.vel[at + 1] = vy;
  p.vel[at + 2] = vz;
  const u = Math.random();
  p.size[i] = 0.01 + 0.03 * u * u * u;
  p.life[i] = 1.6;
  p.landed[i] = 0;
  p.tone[i] = Math.random();
}

/** A lumpy, irregular blob: an icosphere pushed in and out by noise. */
function clodGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // Gentle lumps only: a clod is a rounded blob, never a shard.
    const bump =
      0.86 +
      0.1 * Math.sin(v.x * 4.1 + v.y * 2.3) * Math.cos(v.z * 3.7 - v.x) +
      0.05 * Math.sin(v.y * 7.3 + v.z * 5.1);
    v.multiplyScalar(bump);
    pos.setXYZ(i, v.x, v.y * 0.85, v.z);
  }
  g.computeVertexNormals();
  return g;
}

const dummy = new THREE.Object3D();
const color = new THREE.Color();
// Wet brown mud, from a soaked dark brown to a lighter clay brown.
const WET = new THREE.Color("#2b1a0d");
const BROWN = new THREE.Color("#5e4026");
const look = new THREE.Vector3();

export function MudClods() {
  const touch = useMemo(() => isTouchDevice(), []);
  const count = touch ? COUNT.touch : COUNT.desktop;
  const mesh = useRef<THREE.InstancedMesh>(null);
  const { playerPos } = useGameContext();
  const geometry = useMemo(() => clodGeometry(), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        // Wet mud: glossy highlights on a dark body.
        roughness: 0.32,
        metalness: 0,
      }),
    [],
  );
  useEffect(() => {
    pool = makePool(count);
    const m = mesh.current;
    if (m) {
      dummy.position.set(0, PARKED_Y, 0);
      dummy.scale.setScalar(0);
      dummy.updateMatrix();
      for (let i = 0; i < count; i++) {
        m.setMatrixAt(i, dummy.matrix);
        m.setColorAt(i, WET);
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    return () => {
      pool = null;
      geometry.dispose();
      material.dispose();
    };
  }, [count, geometry, material]);

  useFrame(({ camera }, raw) => {
    const p = pool,
      m = mesh.current;
    if (!p || !m) return;
    const store = useFourWheeler3dStore.getState();
    if (store.isPaused) return;
    const dt = Math.min(raw, 0.05);
    // Every clod lands within a few meters of the ride, so the ground under
    // the ride stands in for the ground under each (one height lookup).
    const ground = heightAt(playerPos.current.x, playerPos.current.z);
    let any = false;
    for (let i = 0; i < p.count; i++) {
      if (p.life[i] <= 0) continue;
      any = true;
      const at = i * 3;
      p.life[i] -= dt;
      const s = p.size[i];
      if (p.landed[i]) {
        // A splat: flat on the ground, shrinking away at the end.
        const fade = Math.min(1, p.life[i] / 0.4);
        dummy.position.set(p.pos[at], p.pos[at + 1], p.pos[at + 2]);
        dummy.rotation.set(0, i, 0);
        dummy.scale.set(s * 2.2 * fade, s * 0.22, s * 2.2 * fade);
      } else {
        p.vel[at + 1] -= 9.8 * dt;
        const drag = 1 - 0.3 * dt;
        p.vel[at] *= drag;
        p.vel[at + 2] *= drag;
        p.pos[at] += p.vel[at] * dt;
        p.pos[at + 1] += p.vel[at + 1] * dt;
        p.pos[at + 2] += p.vel[at + 2] * dt;
        const below = p.pos[at + 1] < ground + s * 0.3 && p.vel[at + 1] < 0;
        if (below) {
          if (s > 0.014) {
            p.landed[i] = 1;
            p.life[i] = SPLAT_SECONDS * (0.6 + Math.random() * 0.6);
            p.pos[at + 1] = ground + 0.01;
          } else p.life[i] = 0;
        }
        if (p.life[i] <= 0) {
          dummy.position.set(0, PARKED_Y, 0);
          dummy.scale.setScalar(0);
        } else {
          // Small, fast bits stretch into short streaks along their path.
          const vx = p.vel[at],
            vy = p.vel[at + 1],
            vz = p.vel[at + 2];
          const speed = Math.hypot(vx, vy, vz);
          dummy.position.set(p.pos[at], p.pos[at + 1], p.pos[at + 2]);
          look.set(p.pos[at] + vx, p.pos[at + 1] + vy, p.pos[at + 2] + vz);
          dummy.lookAt(look);
          const stretch = 1 + Math.min(0.6, (speed * 0.02) / Math.max(s, 0.01));
          // Anything right in front of the lens fades out instead of
          // filling the screen as a big dark blot.
          const near = Math.min(
            1,
            Math.max(0, (camera.position.distanceTo(dummy.position) - 1.2) / 0.8),
          );
          dummy.scale.set(s * near, s * near, s * near * (s < 0.016 ? stretch : 1.1));
        }
      }
      if (p.life[i] <= 0) {
        dummy.position.set(0, PARKED_Y, 0);
        dummy.scale.setScalar(0);
      }
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      color.copy(WET).lerp(BROWN, p.tone[i] * (p.landed[i] ? 0.6 : 1));
      m.setColorAt(i, color);
    }
    if (any) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, count]}
      castShadow={false}
      frustumCulled={false}
    />
  );
}

export default MudClods;
