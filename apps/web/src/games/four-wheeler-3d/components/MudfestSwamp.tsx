"use client";
import { getGameAudio, type GameAudioChannel } from "@/shared/lib/audio";
/**
 * The Mudfest Swamp, drawn (lib/swamp.ts has the shape and the rules).
 *
 * Murky brown-green water with duckweed scum along the banks, lily pads with
 * a few flowers and frogs, cattails and reeds around the edge and in clumps,
 * bald cypress trees with knees and hanging moss, half-sunk logs and stumps,
 * low mist in the morning and evening, and dragonflies. A ride moving through
 * pushes brown ripples out behind it and throws up mud splashes.
 *
 * Everything is instanced, built once, and only exists while Mudfest is drawn.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import { Gator } from "./Gator";
import {
  MUDFEST_SWAMP,
  SWAMP_LOGS,
  SWAMP_STUMPS,
  SWAMP_TREES,
  inSwamp,
  swampPoint,
  swampReach,
  swampScatter,
} from "../lib/swamp";

const W = MUDFEST_SWAMP.water;
const SX = MUDFEST_SWAMP.halfX * 1.2,
  SZ = MUDFEST_SWAMP.halfZ * 1.2;

/** A tiny deterministic random. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The swamp water picture: murk, duckweed scum along the banks, algae. */
function waterTexture(): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const r = rng(5);
  // Canvas pixel -> world point (the texture spans the swamp's box).
  const world = (px: number, py: number) => ({
    x: MUDFEST_SWAMP.x + (px / size - 0.5) * 2 * SX,
    z: MUDFEST_SWAMP.z - (py / size - 0.5) * 2 * SZ,
  });
  g.fillStyle = "#2c3520";
  g.fillRect(0, 0, size, size);
  // Murky clouds of silt and tannin.
  for (let i = 0; i < 260; i++) {
    const x = r() * size,
      y = r() * size,
      rad = 20 + r() * 90;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    const tone = r() < 0.5 ? "58,52,30" : "34,44,26";
    grd.addColorStop(0, `rgba(${tone},0.35)`);
    grd.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Duckweed: thick near the banks, drifting rafts further out.
  for (let i = 0; i < 26000; i++) {
    const px = r() * size,
      py = r() * size;
    const w = world(px, py);
    const reach = swampReach(w.x, w.z);
    const edge = Math.max(0, (reach - 0.62) / 0.4);
    const raft = Math.sin(w.x * 0.21 + Math.sin(w.z * 0.13) * 2) * Math.sin(w.z * 0.17 - w.x * 0.05);
    const keep = edge * edge * 0.95 + (raft > 0.72 ? 0.5 : 0);
    if (r() > keep) continue;
    const l = 24 + r() * 16;
    g.fillStyle = `hsla(${74 + r() * 18}, ${40 + r() * 18}%, ${l}%, 0.8)`;
    const d = 0.8 + r() * 1.6;
    g.beginPath();
    g.arc(px, py, d, 0, Math.PI * 2);
    g.fill();
  }
  // Stringy green algae.
  g.lineCap = "round";
  for (let i = 0; i < 60; i++) {
    let x = r() * size,
      y = r() * size;
    g.strokeStyle = `rgba(${70 + r() * 30},${100 + r() * 30},40,0.35)`;
    g.lineWidth = 2 + r() * 3;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (r() - 0.5) * 50;
      y += (r() - 0.5) * 50;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** The water surface: the shoreline traced as one flat shape. */
function waterGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const n = 120;
  for (let i = 0; i <= n; i++) {
    const p = swampPoint(1.02, (i / n) * Math.PI * 2);
    const lx = p.x - MUDFEST_SWAMP.x,
      ly = -(p.z - MUDFEST_SWAMP.z);
    if (i === 0) shape.moveTo(lx, ly);
    else shape.lineTo(lx, ly);
  }
  const geo = new THREE.ShapeGeometry(shape, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, pos.getX(i) / (2 * SX) + 0.5, pos.getY(i) / (2 * SZ) + 0.5);
  uv.needsUpdate = true;
  return geo;
}

/** A soft round puff for mist and ripples. */
function puffTexture(ring: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  if (ring) {
    grd.addColorStop(0, "rgba(255,255,255,0)");
    grd.addColorStop(0.72, "rgba(255,255,255,0)");
    grd.addColorStop(0.86, "rgba(255,255,255,1)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
  } else {
    grd.addColorStop(0, "rgba(255,255,255,0.9)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
  }
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const e = new THREE.Euler();
const v3 = new THREE.Vector3();
const s3 = new THREE.Vector3();
const color = new THREE.Color();

/** Fill an instanced mesh from a list of [position, euler, scale, color?]. */
function fill(
  mesh: THREE.InstancedMesh | null,
  items: { p: [number, number, number]; r?: [number, number, number]; s: [number, number, number]; c?: string }[],
) {
  if (!mesh) return;
  items.forEach((it, i) => {
    e.set(...(it.r ?? [0, 0, 0]));
    q.setFromEuler(e);
    m4.compose(v3.set(...it.p), q, s3.set(...it.s));
    mesh.setMatrixAt(i, m4);
    if (it.c) mesh.setColorAt(i, color.set(it.c));
  });
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

// ---------------------------------------------------------------------------
// The plants and trees, laid out once.
// ---------------------------------------------------------------------------

type Item = { p: [number, number, number]; r?: [number, number, number]; s: [number, number, number]; c?: string };

function layout() {
  const r = rng(11);
  const pads: Item[] = [];
  const flowers: Item[] = [];
  const frogs: Item[] = [];
  // Lily pads grow in rafts.
  for (const centre of swampScatter(31, 22, 0.15, 0.9)) {
    const n = 5 + Math.floor(r() * 8);
    for (let k = 0; k < n; k++) {
      const a = r() * Math.PI * 2,
        d = r() * 3.2;
      const x = centre.x + Math.cos(a) * d,
        z = centre.z + Math.sin(a) * d;
      if (!inSwamp(x, z)) continue;
      const size = 0.35 + r() * 0.45;
      pads.push({
        p: [x, W + 0.015 + r() * 0.01, z],
        r: [-Math.PI / 2, 0, r() * Math.PI * 2],
        s: [size, size, 1],
        c: `hsl(${95 + r() * 25}, ${40 + r() * 20}%, ${24 + r() * 12}%)`,
      });
      if (r() < 0.12)
        flowers.push({ p: [x + 0.1, W + 0.08, z], s: [0.16, 0.12, 0.16], c: r() < 0.5 ? "#f4f1ea" : "#f2a7c3" });
      else if (r() < 0.05 && frogs.length < 12)
        frogs.push({ p: [x, W + 0.06, z], r: [0, r() * Math.PI * 2, 0], s: [1, 1, 1] });
    }
  }
  // Reeds: a thick band round the banks, plus clumps out in the shallows.
  const reeds: Item[] = [];
  const cattails: Item[] = [];
  const reed = (x: number, z: number) => {
    const h = 1 + r() * 1.3;
    const ground = heightAt(x, z);
    const tilt: [number, number, number] = [(r() - 0.5) * 0.2, r() * Math.PI, (r() - 0.5) * 0.2];
    reeds.push({ p: [x, ground, z], r: tilt, s: [1, h + Math.max(0, W - ground), 1], c: `hsl(${70 + r() * 30}, ${35 + r() * 20}%, ${26 + r() * 16}%)` });
    if (r() < 0.38) {
      const top = ground + h + Math.max(0, W - ground);
      cattails.push({ p: [x + tilt[2] * -top * 0.5, top - 0.2, z + tilt[0] * top * 0.5], r: tilt, s: [1, 1, 1], c: r() < 0.8 ? "#5a3a1e" : "#6b4826" });
    }
  };
  for (const p of swampScatter(41, 1300, 0.86, 1.14)) reed(p.x, p.z);
  for (const centre of swampScatter(43, 14, 0.35, 0.82))
    for (let k = 0; k < 40; k++) {
      const a = r() * Math.PI * 2,
        d = Math.sqrt(r()) * 2.4;
      reed(centre.x + Math.cos(a) * d, centre.z + Math.sin(a) * d);
    }

  // Cypress: flared trunk, knees, flat feathery crown, hanging moss.
  const trunks: Item[] = [];
  const knees: Item[] = [];
  const crowns: Item[] = [];
  const moss: Item[] = [];
  const limbs: Item[] = [];
  for (const t of SWAMP_TREES) {
    const g = heightAt(t.x, t.z);
    const height = 11 * t.scale;
    trunks.push({ p: [t.x, g - 0.3, t.z], r: [t.lean, r() * Math.PI, t.lean * 0.6], s: [t.scale, height, t.scale] });
    for (let k = 0; k < 4 + Math.floor(r() * 5); k++) {
      const a = r() * Math.PI * 2,
        d = 1.3 + r() * 1.8;
      const kx = t.x + Math.cos(a) * d,
        kz = t.z + Math.sin(a) * d;
      const kh = 0.35 + r() * 0.45;
      knees.push({ p: [kx, Math.max(heightAt(kx, kz), W - kh * 0.4), kz], s: [0.12 + r() * 0.08, kh, 0.12 + r() * 0.08] });
    }
    for (let k = 0; k < 8; k++) {
      const a = r() * Math.PI * 2,
        d = k === 0 ? 0 : 1.4 + r() * 2.4;
      // Layered, feathery pads from about half way up to the flat top.
      const cy = g + height * (k === 0 ? 0.95 : 0.5 + r() * 0.42);
      const cx = t.x + Math.cos(a) * d + t.lean * height * 0.5,
        cz = t.z + Math.sin(a) * d;
      const w = (1.8 + r() * 1.5) * t.scale;
      crowns.push({ p: [cx, cy, cz], r: [r() * 0.3, r() * 3, r() * 0.3], s: [w, w * 0.5, w * (0.8 + r() * 0.4)], c: `hsl(${78 + r() * 18}, ${26 + r() * 14}%, ${24 + r() * 10}%)` });
      if (k > 0) {
        // A limb out to each crown pad.
        const mx = (t.x + cx) / 2,
          mz = (t.z + cz) / 2;
        const len = Math.hypot(cx - t.x, cz - t.z) + 0.6;
        limbs.push({ p: [mx, cy - 0.6, mz], r: [0, Math.atan2(cx - t.x, cz - t.z), 0], s: [0.12 * t.scale, 0.12 * t.scale, len] });
      }
      for (let m = 0; m < 6; m++) {
        const ma = r() * Math.PI * 2,
          md = r() * w * 0.7;
        const mh = 0.9 + r() * 1.8;
        moss.push({ p: [cx + Math.cos(ma) * md, cy - w * 0.2 - mh / 2, cz + Math.sin(ma) * md], r: [Math.PI, r() * 3, (r() - 0.5) * 0.15], s: [0.12 + r() * 0.14, mh, 0.12 + r() * 0.14], c: `hsl(${80 + r() * 20}, ${8 + r() * 10}%, ${50 + r() * 14}%)` });
      }
    }
  }
  const logs: Item[] = SWAMP_LOGS.map((l) => ({
    p: [l.x, W - l.sink * 0.35 + 0.05, l.z],
    r: [Math.PI / 2, 0, l.heading],
    s: [0.38, l.length, 0.38],
    c: "#4a3a2a",
  }));
  const stumps: Item[] = SWAMP_STUMPS.map((s) => {
    const g = heightAt(s.x, s.z);
    const top = Math.max(W + 0.4, g + 0.6) + s.scale * 0.5;
    return { p: [s.x, g - 0.2, s.z], s: [0.5 * s.scale, top - g + 0.2, 0.5 * s.scale], c: "#5a4834" };
  });
  return { pads, flowers, frogs, reeds, cattails, trunks, knees, crowns, moss, limbs, logs, stumps };
}

/** A flared cypress trunk, 1 m tall, radius 1 at the very bottom. */
function trunkGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const y = i / 14;
    // Wide buttressed base that tapers fast, then a slim straight trunk.
    const r = 0.32 + 0.8 * Math.pow(1 - Math.min(1, y / 0.25), 2.2) - 0.14 * y;
    pts.push(new THREE.Vector2(Math.max(0.1, r), y));
  }
  const geo = new THREE.LatheGeometry(pts, 10);
  return geo;
}

// ---------------------------------------------------------------------------
// Wake, splashes and the mist.
// ---------------------------------------------------------------------------

const RINGS = 28;
const DROPS = 160;

export function MudfestSwamp() {
  const { playerPos, playerQuat } = useGameContext();
  const items = useMemo(layout, []);
  const geos = useMemo(
    () => ({
      water: waterGeometry(),
      pad: new THREE.CircleGeometry(1, 18, 0.35, Math.PI * 2 - 0.5),
      reed: new THREE.CylinderGeometry(0.012, 0.03, 1, 4).translate(0, 0.5, 0),
      cattail: new THREE.CapsuleGeometry(0.05, 0.28, 3, 6),
      trunk: trunkGeometry(),
      knee: new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0),
      crown: new THREE.SphereGeometry(1, 10, 6),
      moss: new THREE.ConeGeometry(1, 1, 5),
      limb: new THREE.CylinderGeometry(1, 1, 1, 5).rotateX(Math.PI / 2),
      log: new THREE.CylinderGeometry(1, 0.85, 1, 9),
      stump: new THREE.CylinderGeometry(0.85, 1.1, 1, 9).translate(0, 0.5, 0),
      flower: new THREE.SphereGeometry(1, 8, 5),
      frogBody: new THREE.SphereGeometry(0.09, 8, 6),
      frogEye: new THREE.SphereGeometry(0.03, 6, 4),
      drop: new THREE.SphereGeometry(0.07, 5, 4),
      ring: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      mist: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      wing: new THREE.PlaneGeometry(0.16, 0.035),
      fly: new THREE.CylinderGeometry(0.008, 0.012, 0.12, 4).rotateX(Math.PI / 2),
    }),
    [],
  );
  const mats = useMemo(() => {
    const ringTex = puffTexture(true),
      puff = puffTexture(false);
    return {
      water: new THREE.MeshStandardMaterial({
        map: waterTexture(),
        color: "#d8cfae",
        roughness: 0.16,
        metalness: 0.05,
        transparent: true,
        opacity: 0.94,
        envMapIntensity: 0.7,
        depthWrite: false,
      }),
      plant: new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }),
      bark: new THREE.MeshStandardMaterial({ color: "#6d6150", roughness: 0.95 }),
      crown: new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
      moss: new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.85 }),
      wood: new THREE.MeshStandardMaterial({ roughness: 0.95 }),
      frog: new THREE.MeshStandardMaterial({ color: "#4f7a2a", roughness: 0.5 }),
      eye: new THREE.MeshStandardMaterial({ color: "#d8c24a", roughness: 0.3 }),
      drop: new THREE.MeshStandardMaterial({ color: "#4b3b24", roughness: 0.4 }),
      ringTex,
      mist: new THREE.MeshBasicMaterial({ map: puff, color: "#e8ece4", transparent: true, opacity: 0, depthWrite: false }),
      wing: new THREE.MeshBasicMaterial({ color: "#cfe7f2", transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
      fly: new THREE.MeshStandardMaterial({ color: "#2f7fb5", roughness: 0.3, metalness: 0.3 }),
    };
  }, []);
  useEffect(
    () => () => {
      Object.values(geos).forEach((g) => g.dispose());
      mats.water.map?.dispose();
      mats.mist.map?.dispose();
      mats.ringTex.dispose();
    },
    [geos, mats],
  );

  const refs = {
    pads: useRef<THREE.InstancedMesh>(null),
    flowers: useRef<THREE.InstancedMesh>(null),
    reeds: useRef<THREE.InstancedMesh>(null),
    cattails: useRef<THREE.InstancedMesh>(null),
    trunks: useRef<THREE.InstancedMesh>(null),
    knees: useRef<THREE.InstancedMesh>(null),
    crowns: useRef<THREE.InstancedMesh>(null),
    moss: useRef<THREE.InstancedMesh>(null),
    limbs: useRef<THREE.InstancedMesh>(null),
    logs: useRef<THREE.InstancedMesh>(null),
    stumps: useRef<THREE.InstancedMesh>(null),
  };
  useEffect(() => {
    fill(refs.pads.current, items.pads);
    fill(refs.flowers.current, items.flowers);
    fill(refs.reeds.current, items.reeds);
    fill(refs.cattails.current, items.cattails);
    fill(refs.trunks.current, items.trunks);
    fill(refs.knees.current, items.knees.map((k) => ({ ...k, c: "#6a5c49" })));
    fill(refs.crowns.current, items.crowns);
    fill(refs.moss.current, items.moss);
    fill(refs.limbs.current, items.limbs.map((l) => ({ ...l, c: "#5e5444" })));
    fill(refs.logs.current, items.logs);
    fill(refs.stumps.current, items.stumps);
    // The refs object is rebuilt each render but its refs are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);

  // Ripples (each its own material so it can fade) and mud drops.
  const ringMeshes = useRef<(THREE.Mesh | null)[]>([]);
  const ringMats = useMemo(
    () =>
      Array.from(
        { length: RINGS },
        () =>
          new THREE.MeshBasicMaterial({
            map: mats.ringTex,
            color: "#6b5a3a",
            transparent: true,
            opacity: 0,
            depthWrite: false,
          }),
      ),
    [mats],
  );
  useEffect(() => () => ringMats.forEach((m) => m.dispose()), [ringMats]);
  const drops = useRef<THREE.InstancedMesh>(null);
  const mistRefs = useRef<(THREE.Mesh | null)[]>([]);
  const flies = useRef<(THREE.Group | null)[]>([]);
  const live = useRef({
    rings: Array.from({ length: RINGS }, () => ({ x: 0, z: 0, age: 99, size: 1 })),
    nextRing: 0,
    ringIn: 0,
    drops: Array.from({ length: DROPS }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0 })),
    nextDrop: 0,
    last: new THREE.Vector3(),
    clock: 0,
    croakIn: 4,
  });
  const mist = useMemo(() => {
    const r = rng(3);
    return Array.from({ length: 10 }, () => ({ ...swampPoint(r() * 0.8, r() * Math.PI * 2), size: 18 + r() * 16, phase: r() * 6, y: 0.35 + r() * 0.8 }));
  }, []);
  const croak = useCroak();

  useFrame(({ clock }, raw) => {
    const dt = Math.min(raw, 0.1);
    const L = live.current;
    L.clock += dt;
    const store = useFourWheeler3dStore.getState();
    const p = playerPos.current;
    const speed = L.last.distanceTo(p) / Math.max(dt, 1e-3);
    L.last.copy(p);
    const riding = store.mode === "vehicle";
    const wet = inSwamp(p.x, p.z);
    // A moving ride pushes brown ripples out behind it and flings mud.
    if (wet && riding && speed > 0.6 && speed < 40) {
      L.ringIn -= dt;
      const fwd = v3.set(0, 0, 1).applyQuaternion(playerQuat.current);
      const id = store.progress.adventure.activeVehicleId;
      const ride = id ? store.progress.adventure.fleet[id] : null;
      const len = ride ? tuningFor(ride.type).chassis.length : 2;
      if (L.ringIn <= 0) {
        L.ringIn = 0.14;
        const ring = L.rings[L.nextRing];
        L.nextRing = (L.nextRing + 1) % RINGS;
        ring.x = p.x - fwd.x * len * 0.3;
        ring.z = p.z - fwd.z * len * 0.3;
        ring.age = 0;
        ring.size = len * 0.9;
      }
      const n = Math.min(6, Math.ceil(speed * dt * 8));
      for (let i = 0; i < n; i++) {
        const d = L.drops[L.nextDrop];
        L.nextDrop = (L.nextDrop + 1) % DROPS;
        const side = Math.random() < 0.5 ? -1 : 1;
        d.x = p.x - fwd.x * len * 0.35 + fwd.z * side * 0.8;
        d.z = p.z - fwd.z * len * 0.35 - fwd.x * side * 0.8;
        d.y = W + 0.1;
        d.vx = -fwd.x * (1 + Math.random() * 2) + fwd.z * side * (0.5 + Math.random());
        d.vz = -fwd.z * (1 + Math.random() * 2) - fwd.x * side * (0.5 + Math.random());
        d.vy = 2 + Math.random() * 3.5;
      }
    }
    L.rings.forEach((ring, i) => {
      const mesh = ringMeshes.current[i];
      if (!mesh) return;
      ring.age += dt;
      const life = 2.6;
      if (ring.age > life) {
        mesh.visible = false;
        return;
      }
      const t = ring.age / life;
      mesh.visible = true;
      mesh.position.set(ring.x, W + 0.03, ring.z);
      const s = ring.size * (1 + t * 4);
      mesh.scale.set(s, 1, s);
      ringMats[i].opacity = 0.55 * (1 - t);
    });
    const dm = drops.current;
    if (dm) {
      L.drops.forEach((d, i) => {
        if (d.y > W - 0.2) {
          d.vy -= 9.8 * dt;
          d.x += d.vx * dt;
          d.y += d.vy * dt;
          d.z += d.vz * dt;
        }
        const hidden = d.y <= W - 0.05;
        m4.makeScale(hidden ? 0 : 1, hidden ? 0 : 1, hidden ? 0 : 1).setPosition(d.x, d.y, d.z);
        dm.setMatrixAt(i, m4);
      });
      dm.instanceMatrix.needsUpdate = true;
    }

    // Morning and evening mist, hanging low and drifting.
    const hour = store.clock;
    const misty = Math.max(
      1 - Math.min(1, Math.abs(hour - 6.5) / 2.5),
      1 - Math.min(1, Math.abs(hour - 19.5) / 2),
      0,
    );
    const t = clock.elapsedTime;
    mist.forEach((m, i) => {
      const mesh = mistRefs.current[i];
      if (!mesh) return;
      mesh.visible = misty > 0.02;
      if (!mesh.visible) return;
      mesh.position.set(m.x + Math.sin(t * 0.05 + m.phase) * 4, W + m.y, m.z + Math.cos(t * 0.04 + m.phase) * 3);
      (mesh.material as THREE.MeshBasicMaterial).opacity = 0.32 * misty;
    });
    mats.mist.opacity = 0.32 * misty;

    // Dragonflies dart about low over the water.
    flies.current.forEach((f, i) => {
      if (!f) return;
      const home = swampPoint(0.3 + (i % 3) * 0.22, i * 1.7);
      const k = t * (0.7 + i * 0.09) + i;
      const jitter = Math.sin(k * 7.3) > 0.94 ? 0.6 : 0;
      f.position.set(home.x + Math.sin(k) * 4 + jitter, W + 0.6 + Math.sin(k * 2.3) * 0.25, home.z + Math.sin(k * 1.4) * 3);
      f.rotation.y = Math.atan2(Math.cos(k), Math.cos(k * 1.4) * 1.4);
      const wings = f.children[1];
      if (wings) wings.rotation.z = Math.sin(t * 60 + i) * 0.5;
    });

    // Frogs croak now and then when you are close.
    const near = Math.hypot(p.x - MUDFEST_SWAMP.x, p.z - MUDFEST_SWAMP.z) < 70;
    L.croakIn -= dt;
    if (near && L.croakIn <= 0) {
      L.croakIn = 3 + Math.random() * 6;
      if (store.progress.settings.soundEnabled) croak();
    }
  });

  const colliders = useMemo(
    () => [
      ...SWAMP_TREES.map((t) => ({ x: t.x, z: t.z, r: 0.45 * t.scale, h: 4 })),
      ...SWAMP_STUMPS.map((s) => ({ x: s.x, z: s.z, r: 0.45 * s.scale, h: 1.2 })),
    ],
    [],
  );

  return (
    <group name="mudfest-swamp">
      <mesh geometry={geos.water} material={mats.water} position={[MUDFEST_SWAMP.x, W, MUDFEST_SWAMP.z]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={1} receiveShadow />
      <instancedMesh ref={refs.pads} args={[geos.pad, mats.plant, items.pads.length]} renderOrder={2} />
      <instancedMesh ref={refs.flowers} args={[geos.flower, mats.plant, Math.max(1, items.flowers.length)]} />
      <instancedMesh ref={refs.reeds} args={[geos.reed, mats.plant, items.reeds.length]} castShadow />
      <instancedMesh ref={refs.cattails} args={[geos.cattail, mats.wood, items.cattails.length]} />
      <instancedMesh ref={refs.trunks} args={[geos.trunk, mats.bark, items.trunks.length]} castShadow receiveShadow />
      <instancedMesh ref={refs.knees} args={[geos.knee, mats.wood, items.knees.length]} />
      <instancedMesh ref={refs.crowns} args={[geos.crown, mats.crown, items.crowns.length]} castShadow />
      <instancedMesh ref={refs.moss} args={[geos.moss, mats.moss, items.moss.length]} />
      <instancedMesh ref={refs.limbs} args={[geos.limb, mats.wood, items.limbs.length]} castShadow />
      <instancedMesh ref={refs.logs} args={[geos.log, mats.wood, items.logs.length]} castShadow />
      <instancedMesh ref={refs.stumps} args={[geos.stump, mats.wood, items.stumps.length]} castShadow />
      {items.frogs.map((f, i) => (
        <group key={i} position={f.p} rotation={f.r}>
          <mesh geometry={geos.frogBody} material={mats.frog} scale={[1, 0.6, 1.3]} />
          <mesh geometry={geos.frogEye} material={mats.eye} position={[-0.045, 0.05, 0.07]} />
          <mesh geometry={geos.frogEye} material={mats.eye} position={[0.045, 0.05, 0.07]} />
        </group>
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <group key={i} ref={(g) => { flies.current[i] = g; }}>
          <mesh geometry={geos.fly} material={mats.fly} />
          <group>
            <mesh geometry={geos.wing} material={mats.wing} position={[0.09, 0.01, 0.02]} rotation={[-Math.PI / 2, 0, 0]} />
            <mesh geometry={geos.wing} material={mats.wing} position={[-0.09, 0.01, 0.02]} rotation={[-Math.PI / 2, 0, 0]} />
          </group>
        </group>
      ))}
      {mist.map((m, i) => (
        <mesh
          key={i}
          ref={(mesh) => { mistRefs.current[i] = mesh; }}
          geometry={geos.mist}
          material={mats.mist}
          scale={[m.size, 1, m.size * 0.7]}
          visible={false}
          renderOrder={3}
        />
      ))}
      {ringMats.map((mat, i) => (
        <mesh
          key={i}
          ref={(mesh) => { ringMeshes.current[i] = mesh; }}
          geometry={geos.ring}
          material={mat}
          visible={false}
          renderOrder={2}
        />
      ))}
      <instancedMesh ref={drops} args={[geos.drop, mats.drop, DROPS]} frustumCulled={false} />
      {/* Hank's one alligator: swims, and snaps if you get close. */}
      <Gator />
      {/* Trunks and stumps are solid; trees double as winch anchors. */}
      <RigidBody type="fixed" colliders={false}>
        {colliders.map((c, i) => (
          <CylinderCollider key={i} args={[c.h / 2, c.r]} position={[c.x, heightAt(c.x, c.z) + c.h / 2, c.z]} />
        ))}
      </RigidBody>
    </group>
  );
}

/** A little frog "rib-bit": two short throaty chirps. */
function useCroak() {
  // A sub-mix on the shared game audio bus, so clips hear it too.
  const channel = useRef<GameAudioChannel | null>(null);
  useEffect(
    () => () => {
      channel.current?.dispose();
      channel.current = null;
    },
    [],
  );
  return () => {
    if (typeof window === "undefined") return;
    if (!channel.current || channel.current.disposed)
      channel.current = getGameAudio()?.channel("four-wheeler-3d:frog") ?? null;
    const ch = channel.current;
    if (!ch) return;
    const c = ch.context;
    if (c.state === "suspended") return;
    const now = c.currentTime;
    const pitch = 150 + Math.random() * 90;
    for (const [at, len] of [
      [0, 0.09],
      [0.14, 0.13],
    ] as const) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      const filter = c.createBiquadFilter();
      osc.type = "square";
      osc.frequency.setValueAtTime(pitch * 1.3, now + at);
      osc.frequency.exponentialRampToValueAtTime(pitch, now + at + len);
      filter.type = "lowpass";
      filter.frequency.value = 700;
      gain.gain.setValueAtTime(0, now + at);
      gain.gain.linearRampToValueAtTime(0.05, now + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + at + len);
      osc.connect(filter).connect(gain).connect(ch.input);
      osc.start(now + at);
      osc.stop(now + at + len + 0.02);
    }
  };
}

export default MudfestSwamp;
