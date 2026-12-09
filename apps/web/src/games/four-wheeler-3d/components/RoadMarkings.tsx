"use client";

/**
 * Paint on the paved roads, so a street reads as a street even across the
 * town's paved yard: a dashed yellow centre line and solid white edge lines
 * on every asphalt road at least a street wide (lib/roadNetwork.ts kinds).
 * One instanced draw call for the whole map.
 */

import { useMemo } from "react";
import * as THREE from "three";
import { heightAt, roadPolylines } from "../lib/terrain";
import { RUNWAY } from "../lib/landmarks";

type Mark = { x: number; z: number; y: number; a: number; len: number; w: number; yellow: boolean };

function onRunway(x: number, z: number): boolean {
  return Math.abs(x - RUNWAY.x) <= RUNWAY.length / 2 + 2 && Math.abs(z - RUNWAY.z) <= RUNWAY.width / 2 + 2;
}

function buildMarks(): Mark[] {
  const marks: Mark[] = [];
  for (const road of roadPolylines()) {
    if (road.kind !== "asphalt" || road.half < 3.1) continue;
    const p = road.points;
    for (let i = 0; i + 3 < p.length; i += 2) {
      const x1 = p[i],
        z1 = p[i + 1],
        x2 = p[i + 2],
        z2 = p[i + 3];
      const len = Math.hypot(x2 - x1, z2 - z1);
      if (len < 0.5) continue;
      const a = Math.atan2(x2 - x1, z2 - z1);
      const sx = (z2 - z1) / len,
        sz = -(x2 - x1) / len;
      const pieces = Math.max(1, Math.round(len / 3));
      for (let k = 0; k < pieces; k++) {
        const t = (k + 0.5) / pieces;
        const x = x1 + (x2 - x1) * t,
          z = z1 + (z2 - z1) * t;
        if (onRunway(x, z)) continue;
        const piece = len / pieces;
        // Dashes: 1.6 m painted, the rest a gap.
        marks.push({ x, z, y: heightAt(x, z), a, len: Math.min(1.6, piece), w: 0.13, yellow: true });
        for (const side of [-1, 1]) {
          const ex = x + sx * side * (road.half - 0.35),
            ez = z + sz * side * (road.half - 0.35);
          marks.push({ x: ex, z: ez, y: heightAt(ex, ez), a, len: piece + 0.05, w: 0.12, yellow: false });
        }
      }
    }
  }
  return marks;
}

export function RoadMarkings() {
  const mesh = useMemo(() => {
    const marks = buildMarks();
    const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, marks.length));
    const o = new THREE.Object3D();
    const yellow = new THREE.Color("#d9a520"),
      white = new THREE.Color("#e8e6df");
    marks.forEach((k, i) => {
      o.position.set(k.x, k.y + 0.035, k.z);
      o.rotation.set(0, k.a, 0);
      o.scale.set(k.w, 1, k.len);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      m.setColorAt(i, k.yellow ? yellow : white);
    });
    m.count = marks.length;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.raycast = () => null;
    return m;
  }, []);
  return <primitive object={mesh} />;
}

export default RoadMarkings;
