"use client";

/**
 * Bits and pieces on Hank's mountain (lib/roadNetwork.ts): loose rocks
 * scattered along the dirt part of the switchback road, and a lookout at the
 * top with a sign and a bench to sit and look out over the whole county.
 * Visual only; the ground itself (and its grip) is in terrain.ts/surface.ts.
 */

import { useMemo } from "react";
import * as THREE from "three";
import { heightAt } from "../lib/terrain";
import {
  MOUNTAIN,
  mountainRoadKinds,
  mountainRoadPoints,
} from "../lib/roadNetwork";

function signTexture(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = "#5a3b1f";
  g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#f2e2b8";
  g.lineWidth = 10;
  g.strokeRect(14, 14, 484, 228);
  g.fillStyle = "#f2e2b8";
  g.textAlign = "center";
  g.font = "bold 64px sans-serif";
  g.fillText("SUMMIT", 256, 105);
  g.font = "bold 44px sans-serif";
  g.fillText("LOOKOUT", 256, 165);
  g.font = "30px sans-serif";
  g.fillText(`${Math.round(heightAt(MOUNTAIN.x, MOUNTAIN.z) * 3.28)} ft`, 256, 215);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function Mountain() {
  const rocks = useMemo(() => {
    const pts = mountainRoadPoints();
    const kinds = mountainRoadKinds(pts);
    const out: { x: number; y: number; z: number; s: number; r: number }[] = [];
    pts.forEach((p, i) => {
      if (kinds[i] === "concrete" || i === 0) return;
      const prev = pts[i - 1];
      const dx = p.x - prev.x,
        dz = p.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      for (let k = 0; k < 2; k++) {
        const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
        const f = h - Math.floor(h);
        const side = (f - 0.5) * 6.4;
        const x = p.x + (-dz / len) * side,
          z = p.z + (dx / len) * side;
        out.push({ x, z, y: heightAt(x, z), s: 0.12 + f * 0.22, r: f * 6 });
      }
    });
    return out;
  }, []);
  const rockMesh = useMemo(() => {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: "#7c7468", roughness: 0.95 });
    const mesh = new THREE.InstancedMesh(geo, mat, rocks.length);
    const o = new THREE.Object3D();
    rocks.forEach((r, i) => {
      o.position.set(r.x, r.y + r.s * 0.4, r.z);
      o.rotation.set(r.r, r.r * 2, r.r * 0.5);
      o.scale.set(r.s * 1.3, r.s * 0.8, r.s);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }, [rocks]);
  const sign = useMemo(() => signTexture(), []);
  const top = useMemo(() => heightAt(MOUNTAIN.x, MOUNTAIN.z), []);
  const wood = "#6b4a2a";
  return (
    <group>
      <primitive object={rockMesh} />
      {/* The lookout: a sign and a bench facing out over the county. */}
      <group position={[MOUNTAIN.x - 6, top, MOUNTAIN.z + 4]} rotation={[0, -Math.PI * 0.75, 0]}>
        {[-0.9, 0.9].map((x) => (
          <mesh key={x} position={[x, 1, 0]} castShadow>
            <boxGeometry args={[0.14, 2, 0.14]} />
            <meshStandardMaterial color={wood} roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 1.65, 0.08]} castShadow>
          <boxGeometry args={[2.2, 1.1, 0.08]} />
          <meshStandardMaterial map={sign ?? undefined} color={sign ? "#ffffff" : wood} roughness={0.8} />
        </mesh>
      </group>
      <group position={[MOUNTAIN.x + 4, top, MOUNTAIN.z + 5]} rotation={[0, Math.PI * 0.25, 0]}>
        <mesh position={[0, 0.45, 0]} castShadow>
          <boxGeometry args={[1.8, 0.07, 0.45]} />
          <meshStandardMaterial color={wood} roughness={0.85} />
        </mesh>
        <mesh position={[0, 0.8, -0.22]} castShadow>
          <boxGeometry args={[1.8, 0.4, 0.06]} />
          <meshStandardMaterial color={wood} roughness={0.85} />
        </mesh>
        {[-0.75, 0.75].map((x) => (
          <mesh key={x} position={[x, 0.22, 0]} castShadow>
            <boxGeometry args={[0.08, 0.45, 0.4]} />
            <meshStandardMaterial color="#3a3430" roughness={0.7} metalness={0.4} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default Mountain;
