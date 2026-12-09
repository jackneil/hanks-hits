"use client";

/**
 * Fall and winter under the broadleaf trees: "Wherever a tree is, there
 * should be leaves all at the bottom of it."
 *
 *   - A carpet of real-size fallen leaves (15-25 cm; rust, orange, gold, brown) around every oak
 *     and aspen near the rider, thicker the deeper into the year it is.
 *   - Leaves drifting down out of the crowns while the trees are turning, and
 *     in a flurry for a minute when the first snow strips them bare.
 *
 * One instanced draw each. The carpet is rebuilt only when the rider moves
 * 16 m or the season moves on; the falling leaves are a small fixed pool.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useGameContext } from "../lib/gameContext";
import { chunkCoordsFor, heightAt, propsForChunk } from "../lib/terrain";
import { weatherLive } from "../lib/weatherState";
import { isTouchDevice } from "./quality";

const CARPET = 7000;
const TOUCH_CARPET = 3200;
const PER_TREE = 110;
/** About one leaf in five is a curled, cupped one. */
const CURLED_SHARE = 0.2;
const FALLING = 240;
/** Only trees this close get a carpet (beyond it the ground shader's litter carries it). */
const NEAR = 55;

/** Browns, rusts, oranges and yellows, like a real oak and aspen fall. */
const PALETTE = [
  "#8a3b12", "#a5521a", "#c47a1c", "#b8952e", "#6e4a24", "#7a2a12",
  "#d9a521", "#e0b43a", "#8f5a24", "#5c3a1c", "#c9631c",
].map((c) => new THREE.Color(c));

function rand(a: number, b: number): number {
  let h = Math.imul((a * 73856093) | 0, 19349663) ^ Math.imul((b * 83492791) | 0, 2654435761);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** A leaf one unit long (scaled to 15-25 cm per instance), lying flat. */
function leafGeometry(curl: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.5);
  shape.quadraticCurveTo(0.42, -0.1, 0, 0.5);
  shape.quadraticCurveTo(-0.42, -0.1, 0, -0.5);
  const g = new THREE.ShapeGeometry(shape, 6);
  g.rotateX(-Math.PI / 2);
  // Curl the sides up (and the tip a little) like a dry leaf.
  const p = g.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setY(i, x * x * curl * 2.4 + Math.max(0, -z - 0.2) * curl * 0.5);
  }
  g.computeVertexNormals();
  return g;
}

type Tree = { x: number; z: number; y: number; r: number; seed: number };

/** Broadleaf trees (oak, aspen) near a spot. */
function broadleafNear(x: number, z: number): Tree[] {
  const { cx, cz } = chunkCoordsFor(x, z);
  const out: Tree[] = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++)
      for (const t of propsForChunk(cx + i, cz + j).trees) {
        if (t.species === 0) continue;
        if (Math.abs(t.x - x) > NEAR || Math.abs(t.z - z) > NEAR) continue;
        out.push({
          x: t.x,
          z: t.z,
          y: heightAt(t.x, t.z),
          r: 3.2 * t.scale + 1.6,
          seed: Math.round(t.x * 13 + t.z * 7),
        });
      }
  return out;
}

const scratch = new THREE.Object3D();
const tint = new THREE.Color();

export function Leaves() {
  const { playerPos } = useGameContext();
  const capacity = useMemo(() => (isTouchDevice() ? TOUCH_CARPET : CARPET), []);
  const geometry = useMemo(() => leafGeometry(0.12), []);
  const curledGeometry = useMemo(() => leafGeometry(0.55), []);
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.9,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    [],
  );
  const carpet = useRef<THREE.InstancedMesh>(null);
  const curled = useRef<THREE.InstancedMesh>(null);
  const falling = useRef<THREE.InstancedMesh>(null);
  const state = useRef({
    at: null as { x: number; z: number } | null,
    dormancy: -1,
    placed: 0,
    trees: [] as Tree[],
    flurry: 0,
    lastDormancy: 0,
    drops: Array.from({ length: FALLING }, () => ({
      x: 0,
      y: -1e4,
      z: 0,
      vy: 1,
      phase: 0,
      ground: 0,
    })),
  });
  useEffect(
    () => () => {
      geometry.dispose();
      curledGeometry.dispose();
      material.dispose();
    },
    [geometry, curledGeometry, material],
  );

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const s = state.current;
    const p = playerPos.current;
    const dormancy = weatherLive.dormancy;
    // A sudden jump (the first snow) shakes every leaf down at once.
    if (dormancy - s.lastDormancy > 0.2) s.flurry = 60;
    s.lastDormancy = dormancy;
    s.flurry = Math.max(0, s.flurry - dt);

    const mesh = carpet.current;
    if (
      mesh &&
      (!s.at ||
        Math.hypot(p.x - s.at.x, p.z - s.at.z) > 16 ||
        Math.abs(dormancy - s.dormancy) > 0.04)
    ) {
      s.at = { x: p.x, z: p.z };
      s.dormancy = dormancy;
      s.trees = broadleafNear(p.x, p.z);
      // The carpet thickens through fall and is full in winter.
      const share = Math.min(1, Math.max(0, (dormancy - 0.12) / 0.6));
      const curledMesh = curled.current;
      const curledCap = Math.round(capacity * CURLED_SHARE);
      const flatCap = capacity - curledCap;
      let n = 0;
      let c = 0;
      if (share > 0)
        for (const t of s.trees) {
          if (n >= flatCap && c >= curledCap) break;
          const count = Math.round(PER_TREE * share);
          for (let k = 0; k < count; k++) {
            const isCurled = rand(t.seed, k + 29) < CURLED_SHARE;
            if (isCurled ? c >= curledCap || !curledMesh : n >= flatCap) continue;
            const a = rand(t.seed, k) * Math.PI * 2;
            // Thickest against the trunk, thinning out to the drip line,
            // with a few blown further out.
            const d =
              (0.35 + Math.pow(rand(t.seed, k + 101), 1.6) * t.r) *
              (rand(t.seed, k + 7) < 0.12 ? 1.6 : 1);
            const lx = t.x + Math.cos(a) * d;
            const lz = t.z + Math.sin(a) * d;
            // Stacked a hair apart so overlapping leaves do not flicker.
            scratch.position.set(lx, heightAt(lx, lz) + 0.025 + rand(t.seed, k + 3) * 0.04, lz);
            scratch.rotation.set(
              (rand(t.seed, k + 11) - 0.5) * (isCurled ? 0.9 : 0.35),
              rand(t.seed, k + 13) * Math.PI * 2,
              (rand(t.seed, k + 17) - 0.5) * (isCurled ? 0.9 : 0.35),
            );
            scratch.scale.setScalar(0.15 + rand(t.seed, k + 19) * 0.1);
            scratch.updateMatrix();
            tint
              .copy(PALETTE[Math.floor(rand(t.seed, k + 23) * PALETTE.length)])
              .multiplyScalar(0.8 + rand(t.seed, k + 31) * 0.35);
            if (isCurled && curledMesh) {
              curledMesh.setMatrixAt(c, scratch.matrix);
              curledMesh.setColorAt(c, tint);
              c++;
            } else {
              mesh.setMatrixAt(n, scratch.matrix);
              mesh.setColorAt(n, tint);
              n++;
            }
          }
        }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (curledMesh) {
        curledMesh.count = c;
        curledMesh.instanceMatrix.needsUpdate = true;
        if (curledMesh.instanceColor) curledMesh.instanceColor.needsUpdate = true;
      }
    }

    // Leaves drifting down while the trees turn, or in the first-snow flurry.
    const fall = falling.current;
    if (!fall) return;
    const active =
      s.trees.length > 0 && ((dormancy > 0.12 && dormancy < 0.97) || s.flurry > 0);
    let shown = 0;
    s.drops.forEach((d, i) => {
      if (d.y <= d.ground) {
        if (!active || Math.random() > (s.flurry > 0 ? 0.08 : 0.01)) {
          d.y = -1e4;
          return;
        }
        const t = s.trees[Math.floor(Math.random() * s.trees.length)];
        const a = Math.random() * Math.PI * 2,
          r = Math.random() * t.r;
        d.x = t.x + Math.cos(a) * r;
        d.z = t.z + Math.sin(a) * r;
        d.ground = t.y + 0.04;
        d.y = t.y + 3 + Math.random() * 5;
        d.vy = 0.7 + Math.random() * 0.7;
        d.phase = Math.random() * 10;
      }
      d.y -= d.vy * dt;
      const w = clock.elapsedTime * 2 + d.phase;
      d.x += Math.sin(w) * 0.6 * dt;
      d.z += Math.cos(w * 0.7) * 0.4 * dt;
      scratch.position.set(d.x, d.y, d.z);
      scratch.rotation.set(Math.sin(w) * 1.2, w, Math.cos(w * 1.3) * 0.9);
      scratch.scale.setScalar(0.18);
      scratch.updateMatrix();
      fall.setMatrixAt(i, scratch.matrix);
      fall.setColorAt(i, PALETTE[i % PALETTE.length]);
      shown++;
    });
    fall.count = FALLING;
    fall.visible = shown > 0 && active;
    fall.instanceMatrix.needsUpdate = true;
    if (fall.instanceColor) fall.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <instancedMesh
        ref={carpet}
        args={[geometry, material, capacity]}
        frustumCulled={false}
        receiveShadow
        raycast={() => null}
      />
      <instancedMesh
        ref={curled}
        args={[curledGeometry, material, Math.round(capacity * CURLED_SHARE)]}
        frustumCulled={false}
        receiveShadow
        raycast={() => null}
      />
      <instancedMesh
        ref={falling}
        args={[geometry, material, FALLING]}
        frustumCulled={false}
        raycast={() => null}
      />
    </group>
  );
}

export default Leaves;
