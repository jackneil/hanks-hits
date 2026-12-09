"use client";
/**
 * The Stunt Park grandstand crowd: people standing on the bleacher rows,
 * facing the bus jump. Low-poly spectators in two poses (arms up cheering,
 * arms down), each merged into five colour groups and drawn instanced, so the
 * whole crowd is about ten draw calls. Everyone bounces when a stunt lands nearby.
 * Only animated while the camera is close; nothing allocates per frame.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { crowdSpots } from "./stuntParkDressing";
import { useStuntHud } from "./StuntParkRuntime";
import { BLEACHERS } from "../lib/stuntPark";

type Group = "shirt" | "skin" | "pants" | "cap" | "dark";
const GROUPS: Group[] = ["shirt", "skin", "pants", "cap", "dark"];

function box(w: number, h: number, d: number, x: number, y: number, z: number, m?: THREE.Matrix4) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  g.translate(x, y, z);
  if (m) g.applyMatrix4(m);
  g.deleteAttribute("uv");
  return g;
}
function ball(r: number, x: number, y: number, z: number, sy = 1) {
  const g = new THREE.SphereGeometry(r, 8, 6).toNonIndexed();
  g.scale(1, sy, 1);
  g.translate(x, y, z);
  g.deleteAttribute("uv");
  return g;
}

let cache: Record<"up" | "down", Partial<Record<Group, THREE.BufferGeometry>>> | null = null;
/**
 * A low-poly spectator (about 200 triangles: seen from the field, a crowd of
 * full-detail people would cost over a million), per colour group, arms
 * up cheering or down. Faces +z, feet at y 0.
 */
function spectatorGeometry() {
  if (cache) return cache;
  const build = (cheer: boolean) => {
    const lists: Record<Group, THREE.BufferGeometry[]> = { shirt: [], skin: [], pants: [], cap: [], dark: [] };
    lists.shirt.push(box(0.42, 0.56, 0.24, 0, 1.18, 0));
    lists.skin.push(box(0.1, 0.1, 0.1, 0, 1.5, 0), ball(0.125, 0, 1.64, 0.01, 1.1));
    lists.dark.push(box(0.23, 0.1, 0.16, 0, 1.71, -0.06));
    lists.cap.push(box(0.25, 0.08, 0.25, 0, 1.76, 0), box(0.2, 0.025, 0.14, 0, 1.73, 0.17));
    lists.pants.push(box(0.4, 0.18, 0.23, 0, 0.86, 0));
    for (const side of [-1, 1]) {
      lists.pants.push(box(0.16, 0.8, 0.18, side * 0.1, 0.42, 0));
      lists.dark.push(box(0.15, 0.08, 0.28, side * 0.1, 0.04, 0.04));
      // An arm from the shoulder: sleeve then hand, raised in a V or hanging.
      const arm = new THREE.Matrix4().makeTranslation(side * 0.25, 1.42, 0).multiply(new THREE.Matrix4().makeRotationZ(cheer ? side * 2.6 : side * 0.08));
      lists.shirt.push(box(0.12, 0.32, 0.12, 0, -0.16, 0, arm));
      lists.skin.push(box(0.1, 0.3, 0.1, 0, -0.45, 0, arm));
    }
    const out: Partial<Record<Group, THREE.BufferGeometry>> = {};
    for (const grp of GROUPS) {
      const merged = mergeGeometries(lists[grp]);
      lists[grp].forEach((g) => g.dispose());
      if (merged) out[grp] = merged;
    }
    return out;
  };
  cache = { up: build(true), down: build(false) };
  return cache;
}

const SHIRTS = ["#d63a2f", "#2f6fd6", "#f2b01e", "#2e9a4a", "#f4f4f0", "#7a3fa8", "#ff7a18", "#1b2a6b", "#e04f8a"];
const PANTS = ["#3f4b5c", "#2b3a55", "#5a4a3a", "#26292e", "#6b6f78"];
const SKINS = ["#f1c7a5", "#c49a78", "#8d5b3e", "#5e3b28", "#e0ac84"];
const CAPS = ["#d63a2f", "#1b2a6b", "#f2b01e", "#26292e", "#2e9a4a", "#f4f4f0"];

const m4 = new THREE.Matrix4();
const pos = new THREE.Vector3();
const quat = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const up = new THREE.Vector3(0, 1, 0);
const color = new THREE.Color();

/** Each spectator: where, which pose, and their own bounce. */
function crowdPeople() {
  const spots = crowdSpots();
  let seed = 3;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return spots.map((s, i) => ({ ...s, cheer: rand() < 0.55, phase: rand() * Math.PI * 2, rate: 4 + rand() * 3, i }));
}

/** Only animate when the camera is this close to the grandstand (m). */
const ANIMATE_WITHIN = 220;

export function StuntParkCrowd() {
  const people = useMemo(() => crowdPeople(), []);
  const sets = useMemo(() => {
    const geo = spectatorGeometry();
    const mats: Record<Group, THREE.MeshStandardMaterial> = {
      shirt: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }),
      skin: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.72 }),
      pants: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }),
      cap: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85 }),
      dark: new THREE.MeshStandardMaterial({ color: "#2b221c", roughness: 0.9 }),
    };
    return (["up", "down"] as const).map((pose) => {
      const who = people.filter((p) => p.cheer === (pose === "up"));
      return { pose, who, parts: GROUPS.filter((g) => geo[pose][g]).map((g) => ({ g, geometry: geo[pose][g]!, material: mats[g] })) };
    });
  }, [people]);
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const seeded = useRef(false);
  const lastPop = useRef(-1);
  const excite = useRef(0);
  const frame = useRef(0);

  useFrame(({ camera, clock }, dt) => {
    const near = Math.hypot(camera.position.x - BLEACHERS.x, camera.position.z - BLEACHERS.z) < ANIMATE_WITHIN;
    if (seeded.current && !near) return;
    // A stunt just landed (a new popup): everyone jumps for a few seconds.
    const pop = useStuntHud.getState().popup;
    if (pop && pop.id !== lastPop.current) {
      if (lastPop.current !== -1) excite.current = 3;
      lastPop.current = pop.id;
    }
    excite.current = Math.max(0, excite.current - dt);
    if (seeded.current && frame.current++ % 2) return;
    const t = clock.elapsedTime;
    const hype = excite.current > 0 ? 1 : 0;
    for (const set of sets)
      set.who.forEach((p, i) => {
        const bounce = p.cheer || hype ? Math.abs(Math.sin(t * p.rate + p.phase)) * (0.08 + 0.17 * hype) : 0.015 * Math.sin(t * 1.3 + p.phase);
        pos.set(p.x, p.y + bounce, p.z);
        quat.setFromAxisAngle(up, p.yaw);
        m4.compose(pos, quat, one);
        for (const part of set.parts) {
          const mesh = refs.current[`${set.pose}:${part.g}`];
          if (!mesh) continue;
          mesh.setMatrixAt(i, m4);
          if (!seeded.current && part.g !== "dark") {
            const list = part.g === "shirt" ? SHIRTS : part.g === "pants" ? PANTS : part.g === "skin" ? SKINS : CAPS;
            mesh.setColorAt(i, color.set(list[(p.i * 7 + (part.g === "skin" ? 3 : part.g === "cap" ? 5 : 0)) % list.length]));
          }
        }
      });
    for (const set of sets)
      for (const part of set.parts) {
        const mesh = refs.current[`${set.pose}:${part.g}`];
        if (!mesh) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (!seeded.current) {
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
          mesh.computeBoundingSphere();
        }
      }
    seeded.current = true;
  });

  return (
    <group name="stunt-park-crowd">
      {sets.map((set) =>
        set.parts.map((part) => (
          <instancedMesh
            key={`${set.pose}:${part.g}`}
            ref={(m) => {
              refs.current[`${set.pose}:${part.g}`] = m;
            }}
            args={[part.geometry, part.material, set.who.length]}
            castShadow={part.g === "shirt"}
            frustumCulled={false}
          />
        )),
      )}
    </group>
  );
}
