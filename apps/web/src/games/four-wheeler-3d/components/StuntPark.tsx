"use client";
/**
 * Hank's Stunt Park in 3D (lib/stuntPark.ts, lib/stuntParkGeometry.ts).
 *
 * Every ramp is drawn from the same triangles its collider is built from, so
 * what you see is exactly what the wheels hit. Pieces are merged per
 * material (one draw call each), props are simple merged boxes, and the
 * whole park hides when the camera is far away (the colliders stay).
 * Built once: nothing here allocates per frame.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody, TrimeshCollider } from "@react-three/rapier";
import * as THREE from "three";
import { Kit, type V3 } from "./architecture/kit";
import { dressPark, JUNK_BODY_KEY, junkCarParts, type LabelSpot } from "./stuntParkDressing";
import { StuntParkCrowd } from "./StuntParkCrowd";
import { materialFor } from "./architecture/materials";
import {
  BOOST_PADS,
  CAR_STACK,
  CLIMB_WALL,
  corridorPoint,
  DIRT_TRACK,
  FENCE_GAPS,
  HALF_PIPE,
  JUNK_CAR,
  JUNK_CARS,
  LAUNCH,
  LAUNCH_CATCH_D,
  LAUNCH_LIP_D,
  LAUNCH_MARKERS,
  LAUNCH_RAMP_D,
  LOG_PILE,
  LONG_JUMP,
  KICKER_SIZES,
  LOOP,
  MEGA,
  MONSTER_ZONE,
  PARK,
  PARK_CENTER,
  PARK_GATE,
  PARK_GROUND,
  TIRE_STACKS,
  BOWLS,
  BLEACHERS,
  PIT,
  WALL_RIDE,
  WALL_RIDE_DECK,
  WALL_RIDE_RUN,
  WALL_RIDE_START_Z,
  distanceToPark,
  corridorLocal,
} from "../lib/stuntPark";
import { MEGA_ACCESS, MEGA_TOWER_TOP, prism, stuntParkPieces, type MatKey, type Mesh } from "../lib/stuntParkGeometry";
import { LAP_GATES } from "../lib/stuntScore";
import { CATCH_ZONE_Z, SPEED_STRIP, STRIP_GROUND, STRIP_HALF_WIDTH, STRIP_LENGTH } from "../lib/speedStrip";
import { useStuntHud } from "./StuntParkRuntime";

const G = PARK_GROUND;
/** Plywood decks, smooth concrete, packed dirt with darker ruts, painted steel. */
const MAT: Record<MatKey, string> = {
  wood: "lumber|#e6c493",
  concrete: "concrete|#e4e2dc",
  dirt: "paint|#7a5435|1",
  rut: "paint|#4a3220|1",
  track: "paint|#6e4a2c|1",
  metal: "steel|#aab3bd",
  red: "paint|#d63a2f|0.35|0.25",
  blue: "paint|#2a62c4|0.4|0.2",
  rock: "fieldstone|#8d8a83",
};
/** Curved pieces get smooth shading; the rest keep crisp edges. */
const SMOOTH = /^(loop$|halfPipe$|deepBowl|shallowBowl|dirtTrack|roller|mound)/;

function toGeometry(mesh: Mesh, smooth: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(mesh.pos, 3));
  g.setIndex(mesh.idx);
  if (smooth) {
    g.computeVertexNormals();
    const flat = g.toNonIndexed();
    g.dispose();
    return flat;
  }
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/**
 * Collision groups. A ride's body is in every group but RAMP_ONLY; the
 * curved ramps (Piece.wheelsOnly) only touch RAMP_ONLY, so the wheels
 * (raycasts, which ignore groups) ride them but the body never snags.
 */
const RAMP_ONLY = 15;
/** Rapier's packing: membership bits in the high 16, filter bits in the low 16. */
const groups = (members: number, filter: number) => (members << 16) + filter;
/** In groups 0-14, touching all 16. */
export const RIDE_BODY_GROUPS = groups(0x7fff, 0xffff);
const CURVE_GROUPS = groups(1 << RAMP_ONLY, 1 << RAMP_ONLY);

/**
 * The ramps and tracks meet the graded ground at the same height, and their
 * flat parts (the half-pipe floor, the bowls' floors, the curves' first few
 * centimetres) lie on it: drawn with the game's shared materials they
 * z-fight (flickering blotches). They get park-only copies of those
 * materials with a polygon offset that always wins against the ground. The
 * copy keeps the original's weathering shader hooks (clone() alone drops them).
 */
const rampMaterials = new Map<string, THREE.Material>();
function rampMaterial(key: string): THREE.Material {
  let m = rampMaterials.get(key);
  if (!m) {
    const src = materialFor(key);
    const c = src.clone();
    c.onBeforeCompile = src.onBeforeCompile;
    c.customProgramCacheKey = src.customProgramCacheKey;
    c.polygonOffset = true;
    c.polygonOffsetFactor = -1;
    c.polygonOffsetUnits = -4;
    c.name = `${src.name}|stuntRamp`;
    rampMaterials.set(key, c);
    m = c;
  }
  return m;
}

type Tri = { v: Float32Array; i: Uint32Array };
type Built = {
  parts: { key: string; geometry: THREE.BufferGeometry }[];
  /** The ramps and tracks themselves (drawn with rampMaterial). */
  ramps: { key: string; geometry: THREE.BufferGeometry }[];
  /** Where the "HANK COUNTY SCHOOLS" lettering goes on each bus side. */
  busLabels: LabelSpot[];
  solids: ReturnType<Kit["solids"]>;
  /** Drive-over, solid to everything. */
  drive: Tri[];
  /** Drive-over curves the ride's body passes through (its wheels ride them). */
  curves: Tri[];
  /** The loop: the same, but the Autopilot plans round it. */
  loop: Tri[];
  block: Tri[];
};

let built: Built | null = null;
/** The whole park's drawing and colliders, built once. */
function buildPark(): Built {
  if (built) return built;
  const k = new Kit();
  // The ramps in their own kit (no paint atlas: they need their own materials).
  const rk = new Kit();
  const drive: Tri[] = [],
    curves: Tri[] = [],
    loop: Tri[] = [],
    block: Tri[] = [];
  for (const p of stuntParkPieces()) {
    rk.place(MAT[p.mat], toGeometry(p.mesh, SMOOTH.test(p.id)));
    if (!p.collide) continue;
    const t = { v: new Float32Array(p.mesh.pos), i: new Uint32Array(p.mesh.idx) };
    if (p.wheelsOnly) (p.driveOver ? curves : loop).push(t);
    else (p.driveOver ? drive : block).push(t);
  }

  // Buses, ramp framing, the tower, the grandstand, booth, lights and pit
  // (components/stuntParkDressing.ts).
  const { busLabels } = dressPark(k);

  // A stack of three junk cars to jump over.
  k.at([CAR_STACK.x, G, CAR_STACK.z], Math.PI / 2, () => {
    ["#3f7fbf", "#8c8c8c", "#bf5a3f"].forEach((c, i) => {
      k.box(`paint|${c}|0.6`, [1.9, 1.0, 4.2], [0, 0.5 + i * 1.4, 0]);
      k.box(`paint|${c}|0.6`, [1.7, 0.4, 2.2], [0, 1.2 + i * 1.4, -0.2]);
    });
    k.solid([1.9, 4.2, 4.2], [0, 2.1, 0]);
  });

  // Giant tire stacks (each tire a squat drum) and the log pile.
  for (const t of TIRE_STACKS)
    k.at([t.x, G, t.z], 0, () => {
      for (let i = 0; i < t.stack; i++) {
        const g = new THREE.CylinderGeometry(1.25, 1.25, 0.7, 18, 1, false);
        g.translate(0, 0.35 + i * 0.72, 0);
        k.place("paint|#1d1d1f|0.95", g);
        const hub = new THREE.CylinderGeometry(0.55, 0.55, 0.72, 12);
        hub.translate(0, 0.35 + i * 0.72, 0);
        k.place("paint|#8f8f8f|0.5", hub);
      }
      k.solid([2.5, t.stack * 0.72, 2.5], [0, (t.stack * 0.72) / 2, 0]);
    });
  k.at([LOG_PILE.x, G, LOG_PILE.z], 0, () => {
    let n = 0;
    for (let row = 0; row < LOG_PILE.rows; row++)
      for (let i = 0; i < LOG_PILE.rows - row; i++) {
        const g = new THREE.CylinderGeometry(0.42, 0.45, LOG_PILE.length, 10);
        g.rotateZ(Math.PI / 2);
        g.translate(0, 0.45 + row * 0.75, (i - (LOG_PILE.rows - row - 1) / 2) * 0.9);
        k.place(n++ % 2 ? "logs|#8a5a33" : "logs|#7a4e2c", g);
      }
    k.solid([LOG_PILE.length, LOG_PILE.rows * 0.75, LOG_PILE.rows * 0.9], [0, (LOG_PILE.rows * 0.75) / 2, 0]);
  });

  // The fence, with gaps (rails only: bumping it never stops a ride dead).
  const fence = (x0: number, z0: number, x1: number, z1: number, gaps: { from: number; to: number }[], alongX: boolean) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(len / 4);
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n,
        z = z0 + ((z1 - z0) * i) / n;
      const c = alongX ? x : z;
      if (gaps.some((g) => c > g.from - 1 && c < g.to + 1)) continue;
      k.box("paint|#f4f4f0|0.6", [0.18, 1.3, 0.18], [x, G + 0.65, z]);
      if (i < n) {
        const nx = x0 + ((x1 - x0) * (i + 1)) / n,
          nz = z0 + ((z1 - z0) * (i + 1)) / n;
        const mid = alongX ? (x + nx) / 2 : (z + nz) / 2;
        if (gaps.some((g) => mid > g.from - 1 && mid < g.to + 1)) continue;
        for (const h of [0.55, 1.1])
          k.box(i % 2 ? "paint|#d63a2f|0.5" : "paint|#f4f4f0|0.5", alongX ? [Math.abs(nx - x), 0.14, 0.1] : [0.1, 0.14, Math.abs(nz - z)], [(x + nx) / 2, G + h, (z + nz) / 2]);
      }
    }
  };
  fence(PARK.minX, PARK.maxZ, PARK.maxX, PARK.maxZ, FENCE_GAPS.north, true);
  fence(PARK.minX, PARK.minZ, PARK.maxX, PARK.minZ, FENCE_GAPS.south, true);
  fence(PARK.minX, PARK.minZ, PARK.minX, PARK.maxZ, FENCE_GAPS.west, false);
  fence(PARK.maxX, PARK.minZ, PARK.maxX, PARK.maxZ, FENCE_GAPS.east, false);

  // The entrance arch's pillars and beam (the sign is drawn separately).
  for (const side of [-1, 1]) {
    k.box("paint|#d63a2f|0.45", [1.2, 7.5, 1.2], [PARK_GATE.x, G + 3.75, PARK_GATE.z + side * 10.5]);
    k.solid([1.2, 7.5, 1.2], [PARK_GATE.x, G + 3.75, PARK_GATE.z + side * 10.5]);
  }
  k.box("paint|#2f6fd6|0.45", [1.2, 1.0, 22.2], [PARK_GATE.x, G + 7.6, PARK_GATE.z]);

  // The Long Launch: a paved run-up, the landing field's edge lines and marker posts.
  {
    const yaw = Math.atan2(Math.sin(LAUNCH.yaw), Math.cos(LAUNCH.yaw));
    const mid = corridorPoint(LAUNCH, LAUNCH_RAMP_D / 2);
    k.at([mid.x, G, mid.z], yaw, () => {
      k.box("paint|#2b2e33|0.95", [10, 0.06, LAUNCH_RAMP_D], [0, 0.03, 0]);
      for (const s of [-1, 1]) k.box("paint|#f4f4ef|0.6", [0.3, 0.07, LAUNCH_RAMP_D - 2], [s * 4.6, 0.035, 0]);
    });
    // The soft gravel at the far end of the landing field.
    const catchLen = LAUNCH.length - LAUNCH_CATCH_D;
    const cm = corridorPoint(LAUNCH, LAUNCH_CATCH_D + catchLen / 2);
    k.at([cm.x, G, cm.z], yaw, () => {
      k.box("paint|#b8a27c|1", [LAUNCH.half * 2, 0.08, catchLen], [0, 0.04, 0]);
    });
    for (const m of LAUNCH_MARKERS)
      for (const s of [-1, 1]) {
        const p = corridorPoint(LAUNCH, LAUNCH_LIP_D + m, s * (LAUNCH.half - 1));
        k.box(m % 100 === 0 ? "paint|#d63a2f|0.5" : "paint|#f4f4f0|0.5", [0.25, 1.6, 0.25], [p.x, G + 0.8, p.z]);
      }
  }
  // The long jump's marker posts every 5 m.
  for (const m of LONG_JUMP.markers) {
    const x = LONG_JUMP.x + KICKER_SIZES[LONG_JUMP.kicker].length + m;
    k.box(m % 10 === 0 ? "paint|#d63a2f|0.5" : "paint|#f4f4f0|0.5", [0.2, 1.2, 0.2], [x, G + 0.6, LONG_JUMP.z + 4]);
  }
  // The dirt track's checkered finish line.
  {
    const g = LAP_GATES[0];
    for (let i = 0; i < 8; i++)
      for (let j = 0; j < 2; j++)
        k.box((i + j) % 2 ? "paint|#111111|0.7" : "paint|#f4f4f4|0.7", [0.7, 0.1, DIRT_TRACK.width / 8], [g.x + j * 0.7, G + 0.08, g.z - DIRT_TRACK.width / 2 + (i + 0.5) * (DIRT_TRACK.width / 8)]);
  }
  // The Speed Strip's catch zone: gravel from the 1-mile board to the end.
  k.at([SPEED_STRIP.x, STRIP_GROUND, SPEED_STRIP.z], SPEED_STRIP.yaw, () => {
    const len = STRIP_LENGTH / 2 - CATCH_ZONE_Z;
    k.box("paint|#b8a27c|1", [STRIP_HALF_WIDTH * 2, 0.1, len], [0, 0.05, CATCH_ZONE_Z + len / 2]);
  });

  // Every flat paint shares one atlas material: far fewer draw calls.
  built = { parts: k.build({ atlas: true }), ramps: rk.build(), busLabels, solids: k.solids(), drive, curves, loop, block };
  return built;
}

/* ----------------------------- signs ----------------------------------- */

function labelTexture(text: string, sub: string, bg: string, fg = "#ffffff", w = 1024, h = 256) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) return null;
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#ffd21f";
  g.fillRect(0, 0, w, h * 0.07);
  g.fillRect(0, h * 0.93, w, h * 0.07);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = fg;
  g.font = `900 ${Math.round(h * (sub ? 0.4 : 0.55))}px 'Arial Black', Arial, sans-serif`;
  g.fillText(text, w / 2, h * (sub ? 0.4 : 0.52));
  if (sub) {
    g.font = `700 ${Math.round(h * 0.17)}px Arial, sans-serif`;
    g.fillStyle = "#ffd86b";
    g.fillText(sub, w / 2, h * 0.76);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

type SignSpec = { text: string; sub: string; bg: string; x: number; z: number; y: number; yaw: number; w: number; posts?: boolean };
const SIGNS: SignSpec[] = [
  { text: "HANK'S STUNT PARK", sub: "Ramps, loops, flips and big air!", bg: "#1b2a6b", x: PARK_GATE.x + 0.7, z: PARK_GATE.z, y: G + 9.4, yaw: Math.PI / 2, w: 20 },
  { text: "MEGA RAMP", sub: "Drop in and fly over the buses!", bg: "#7a1e1e", x: -575, z: MEGA.z - 9, y: G + 3, yaw: 0, w: 9 },
  { text: "LOOP", sub: "Go fast or it lets you down!", bg: "#7a1e1e", x: LOOP.x - 14, z: LOOP.z + 9, y: G + 3, yaw: 0, w: 7 },
  { text: "HALF-PIPE", sub: "Big air, big spins", bg: "#1e3f7a", x: HALF_PIPE.x - 13, z: HALF_PIPE.z - 26, y: G + 3, yaw: 0, w: 8 },
  { text: "BOWLS", sub: "Deep one and shallow one", bg: "#1e3f7a", x: BOWLS[1].x, z: BOWLS[1].z + 16, y: G + 3, yaw: 0, w: 7 },
  { text: "DIRT TRACK", sub: "Beat your best lap!", bg: "#5a3a1e", x: DIRT_TRACK.x, z: DIRT_TRACK.z + DIRT_TRACK.halfWidth + 7, y: G + 3, yaw: 0, w: 8 },
  { text: "MONSTER ZONE", sub: "Big tires crush the cars!", bg: "#2e5a1e", x: (MONSTER_ZONE.minX + MONSTER_ZONE.maxX) / 2, z: MONSTER_ZONE.maxZ + 3, y: G + 3, yaw: 0, w: 9 },
  // Banners hung on the structures (no posts of their own).
  { text: "SEND IT!", sub: "", bg: "#d63a2f", x: MEGA_ACCESS.x + MEGA_ACCESS.width / 2 - 0.4, z: MEGA.z, y: G + MEGA_TOWER_TOP + 4.1, yaw: Math.PI / 2, w: 12, posts: false },
  { text: "AIR TIME", sub: "", bg: "#1e3f7a", x: DIRT_TRACK.x - DIRT_TRACK.halfLength + 1.5, z: DIRT_TRACK.z - DIRT_TRACK.halfWidth, y: G + 4.2, yaw: Math.PI / 2, w: 7.5, posts: false },
  { text: "HANK'S STUNT PARK", sub: "Home of the bus jump", bg: "#1b2a6b", x: BLEACHERS.x, z: BLEACHERS.z + BLEACHERS.depth / 2 - 0.25, y: G + 5.6, yaw: 0, w: 16, posts: false },
  { text: "PIT AREA", sub: "Crews only (and Hank)", bg: "#2e2e2e", x: PIT.x - 12, z: PIT.z - PIT.halfZ + 2.5, y: G + 2.6, yaw: 0, w: 6 },
  { text: "WALL RIDE", sub: "Go fast along it and ride the wall!", bg: "#1e3f7a", x: WALL_RIDE.x, z: WALL_RIDE_START_Z - WALL_RIDE_RUN - WALL_RIDE_DECK - 1, y: G + WALL_RIDE.height + 2.2, yaw: 0, w: 9 },
  { text: "MONSTER WALL", sub: "Climb it if you can!", bg: "#7a1e1e", x: CLIMB_WALL.x - 9, z: CLIMB_WALL.z + 6, y: G + 2.6, yaw: 0, w: 6 },
];

function Sign({ s }: { s: SignSpec }) {
  const tex = useMemo(() => labelTexture(s.text, s.sub, s.bg), [s]);
  if (!tex) return null;
  return (
    <group position={[s.x, 0, s.z]} rotation={[0, s.yaw, 0]}>
      {/* Readable from both sides: a front and a back face. */}
      {[0, Math.PI].map((r) => (
        <mesh key={r} position={[0, s.y, r ? -0.03 : 0.03]} rotation={[0, r, 0]}>
          <planeGeometry args={[s.w, s.w / 4]} />
          <meshStandardMaterial map={tex} emissiveMap={tex} emissive="#ffffff" emissiveIntensity={0.22} />
        </mesh>
      ))}
      {s.w < 15 &&
        s.posts !== false &&
        [-s.w * 0.4, s.w * 0.4].map((x) => (
          <mesh key={x} position={[x, (s.y - s.w / 8) / 2, -0.05]}>
            <boxGeometry args={[0.2, s.y - s.w / 8, 0.2]} />
            <meshStandardMaterial color="#3b4048" />
          </mesh>
        ))}
    </group>
  );
}

/** Number boards along the Long Launch landing field (25 m ... 400 m) and the long jump; the last two are the big LONG LAUNCH and SOFT GRAVEL signs. */
function DistanceBoards() {
  const boards = useMemo(() => {
    const out: { tex: THREE.Texture; x: number; z: number; yaw: number }[] = [];
    const yaw = LAUNCH.yaw + Math.PI;
    for (const m of LAUNCH_MARKERS) {
      const tex = labelTexture(`${m} m`, "", m % 100 === 0 ? "#7a1e1e" : "#222831", "#ffffff", 256, 128);
      if (!tex) continue;
      for (const s of [-1, 1]) {
        const p = corridorPoint(LAUNCH, LAUNCH_LIP_D + m, s * (LAUNCH.half - 1));
        out.push({ tex, x: p.x, z: p.z, yaw });
      }
    }
    for (const m of LONG_JUMP.markers) {
      const tex = labelTexture(`${m} m`, "", "#222831", "#ffffff", 256, 128);
      if (tex) out.push({ tex, x: LONG_JUMP.x + KICKER_SIZES[LONG_JUMP.kicker].length + m, z: LONG_JUMP.z + 4, yaw: 0 });
    }
    const slow = labelTexture("SOFT GRAVEL", "Slow down here", "#7a5a1e");
    const sp = corridorPoint(LAUNCH, LAUNCH_CATCH_D - 4, LAUNCH.half - 2);
    if (slow) out.push({ tex: slow, x: sp.x, z: sp.z, yaw: LAUNCH.yaw + Math.PI });
    const go = labelTexture("LONG LAUNCH", "Boost pads ahead! Fly off the big ramp", "#1e3f7a");
    const start = corridorPoint(LAUNCH, 12, LAUNCH.half - 3);
    if (go) out.push({ tex: go, x: start.x, z: start.z, yaw: LAUNCH.yaw + Math.PI });
    return out;
  }, []);
  return (
    <>
      {boards.map((b, i) => (
        <mesh key={i} position={[b.x, G + 2.1, b.z]} rotation={[0, b.yaw, 0]}>
          <planeGeometry args={i >= boards.length - 2 ? [8, 2] : [1.6, 0.8]} />
          <meshStandardMaterial map={b.tex} emissiveMap={b.tex} emissive="#ffffff" emissiveIntensity={0.2} side={THREE.DoubleSide} />
        </mesh>
      ))}
    </>
  );
}

/** The two glowing boost pads: chevrons that pulse. */
function BoostPads() {
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 256;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#06343d";
    g.fillRect(0, 0, 128, 256);
    g.strokeStyle = "#6ff6ff";
    g.lineWidth = 18;
    for (let y = 40; y < 256; y += 70) {
      g.beginPath();
      g.moveTo(14, y + 30);
      g.lineTo(64, y - 10);
      g.lineTo(114, y + 30);
      g.stroke();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1, 2);
    return t;
  }, []);
  const mats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  useFrame(({ clock }, dt) => {
    const glow = 1 + 0.8 * Math.sin(clock.elapsedTime * 6);
    for (const m of mats.current)
      if (m) {
        m.emissiveIntensity = glow;
        // The chevrons run forward, the way the pad pushes you.
        if (m.map) m.map.offset.y = (m.map.offset.y - dt * 1.6) % 1;
      }
  });
  return (
    <>
      {BOOST_PADS.map((p, i) => {
        const at = corridorPoint(LAUNCH, p.d);
        return (
          <mesh key={p.d} position={[at.x, G + 0.08, at.z]} rotation={[-Math.PI / 2, 0, LAUNCH.yaw + Math.PI]}>
            <planeGeometry args={[p.half * 2, p.length]} />
            <meshStandardMaterial
              ref={(m) => {
                mats.current[i] = m;
              }}
              color="#7ff9ff"
              map={tex}
              emissive="#2ee6ff"
              emissiveMap={tex}
              emissiveIntensity={1.2}
            />
          </mesh>
        );
      })}
    </>
  );
}

/* --------------------------- junk cars --------------------------------- */

/** A junk car's collider: rounded at both ends so it acts like a little ramp. */
function junkHump(c: (typeof JUNK_CARS)[number], crushed: boolean): { v: Float32Array; i: Uint32Array } {
  const H = crushed ? JUNK_CAR.crushedHeight : JUNK_CAR.height;
  const L = JUNK_CAR.length;
  const m = prism(
    [
      [-L / 2, 0],
      [-L / 2 + 0.9, H * 0.6],
      [-L / 2 + 1.6, H],
      [L / 2 - 1.4, H],
      [L / 2 - 0.7, H * 0.6],
      [L / 2, 0],
    ],
    JUNK_CAR.width,
    { x: c.x, y: G, z: c.z, yaw: c.heading },
  );
  return { v: new Float32Array(m.pos), i: new Uint32Array(m.idx) };
}

const JUNK_COLORS = ["#8a3f2b", "#4f6f8f", "#7f7f6f", "#5f7f3f", "#8f6f2f", "#6b4f7a"];
type CarPart = { key: string; geometry: THREE.BufferGeometry; material: THREE.Material };
let junkModels: { up: CarPart[]; flat: CarPart[] } | null = null;
/** The wrecked car and its squashed twin, merged per material, built once. */
function junkModel() {
  if (junkModels) return junkModels;
  const body = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.85, metalness: 0.15 });
  const make = (crushed: boolean) => {
    const k = new Kit();
    junkCarParts(k, crushed);
    return k.build().map(({ key, geometry }) => ({ key, geometry, material: key === JUNK_BODY_KEY ? body : materialFor(key) }));
  };
  junkModels = { up: make(false), flat: make(true) };
  return junkModels;
}

const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
const carMatrix = new THREE.Matrix4();
const carPos = new THREE.Vector3();
const carQuat = new THREE.Quaternion();
const carScale = new THREE.Vector3(1, 1, 1);
const yAxis = new THREE.Vector3(0, 1, 0);
const carColor = new THREE.Color();

/** One instanced mesh per part, for every car at once (upright or squashed). */
function CarSet({ parts, flat, crushed }: { parts: CarPart[]; flat: boolean; crushed: Record<string, number | boolean> }) {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  useEffect(() => {
    refs.current.forEach((mesh, j) => {
      if (!mesh) return;
      const tinted = parts[j]?.key === JUNK_BODY_KEY;
      JUNK_CARS.forEach((c, i) => {
        const show = !!crushed[c.id] === flat;
        if (!show) mesh.setMatrixAt(i, hidden);
        else {
          carPos.set(c.x, G, c.z);
          // Each wreck sits a little differently.
          carQuat.setFromAxisAngle(yAxis, c.heading + ((i * 37) % 11) * 0.02 - 0.1);
          mesh.setMatrixAt(i, carMatrix.compose(carPos, carQuat, carScale));
        }
        if (tinted) mesh.setColorAt(i, carColor.set(JUNK_COLORS[i % JUNK_COLORS.length]));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [crushed, flat, parts]);
  return (
    <>
      {parts.map((p, j) => (
        <instancedMesh
          key={p.key}
          ref={(m) => {
            refs.current[j] = m;
          }}
          args={[p.geometry, p.material, JUNK_CARS.length]}
          castShadow
          receiveShadow
          frustumCulled={false}
        />
      ))}
    </>
  );
}

function JunkCars() {
  const crushed = useStuntHud((s) => s.crushed);
  const model = useMemo(() => junkModel(), []);
  const hulls = useMemo(
    () => Object.fromEntries(JUNK_CARS.flatMap((c) => [[`${c.id}:up`, junkHump(c, false)], [`${c.id}:flat`, junkHump(c, true)]])),
    [],
  );
  return (
    <>
      <CarSet parts={model.up} flat={false} crushed={crushed} />
      <CarSet parts={model.flat} flat crushed={crushed} />
      {JUNK_CARS.map((c) => {
        const flat = !!crushed[c.id];
        const hull = hulls[`${c.id}:${flat ? "flat" : "up"}`];
        return (
          <RigidBody key={`${c.id}:${flat ? "flat" : "up"}`} type="fixed" colliders={false} name={`junk-${c.id}`}>
            <TrimeshCollider args={[hull.v, hull.i]} />
          </RigidBody>
        );
      })}
    </>
  );
}

/* ----------------------------- bus lettering -------------------------------- */

/** "HANK COUNTY SCHOOLS" down both sides of every bus: one instanced plane. */
function BusLettering({ spots }: { spots: LabelSpot[] }) {
  const tex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 64;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "#f2a900";
    g.fillRect(0, 0, 1024, 64);
    g.fillStyle = "#111111";
    g.font = "900 46px 'Arial Black', Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("HANK COUNTY SCHOOLS", 512, 34);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    spots.forEach((s, i) => {
      carPos.set(s.x, s.y, s.z);
      carQuat.setFromAxisAngle(yAxis, s.yaw);
      m.setMatrixAt(i, carMatrix.compose(carPos, carQuat, carScale));
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [spots]);
  if (!tex) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, spots.length]} frustumCulled={false}>
      <planeGeometry args={[6.4, 0.4]} />
      <meshStandardMaterial map={tex} roughness={0.5} />
    </instancedMesh>
  );
}

/* --------------------------- start lights ----------------------------------- */

/** Start lights (red, amber, green) cycling at the Long Launch, the dirt track and the Mega Ramp. */
const START_LIGHTS = [
  { ...corridorPoint(LAUNCH, 6, LAUNCH.half - 6), y: G, yaw: LAUNCH.yaw + Math.PI, pole: true },
  { x: DIRT_TRACK.x - DIRT_TRACK.halfLength + 1.35, z: DIRT_TRACK.z - DIRT_TRACK.halfWidth, y: G + 5.25, yaw: -Math.PI / 2, pole: false },
  { x: MEGA_ACCESS.x + MEGA_ACCESS.width / 2 - 0.6, z: MEGA.z, y: G + MEGA_TOWER_TOP + 5.25, yaw: -Math.PI / 2, pole: false },
];
const LIGHT_COLORS = ["#ff2a1a", "#ffaa00", "#2dff5a"];
function StartLights() {
  const mats = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  useFrame(({ clock }) => {
    // Red, amber, green, hold green, again.
    const step = Math.floor(clock.elapsedTime / 0.9) % 5;
    const on = Math.min(step, 2);
    mats.current.forEach((m, i) => {
      if (m) m.emissiveIntensity = i % 3 === on ? 2.4 : 0.08;
    });
  });
  return (
    <>
      {START_LIGHTS.map((l, j) => (
        <group key={j} position={[l.x, l.y, l.z]} rotation={[0, l.yaw, 0]}>
          {l.pole && (
            <mesh position={[0, 2, 0]}>
              <cylinderGeometry args={[0.08, 0.1, 4, 8]} />
              <meshStandardMaterial color="#3b4048" metalness={0.6} roughness={0.5} />
            </mesh>
          )}
          <mesh position={[0, l.pole ? 3.6 : 0, 0]}>
            <boxGeometry args={[1.5, 0.55, 0.25]} />
            <meshStandardMaterial color="#141414" />
          </mesh>
          {LIGHT_COLORS.map((c, i) => (
            <mesh key={c} position={[(i - 1) * 0.46, l.pole ? 3.6 : 0, 0.14]}>
              <sphereGeometry args={[0.17, 12, 8]} />
              <meshStandardMaterial
                ref={(m) => {
                  mats.current[j * 3 + i] = m;
                }}
                color={c}
                emissive={c}
                emissiveIntensity={0.08}
              />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

/* --------------------- painted landing zones and cones ---------------------- */

function ringTexture(label: string, color: string) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  if (!g) return null;
  for (let r = 5; r >= 1; r--) {
    g.beginPath();
    g.arc(256, 256, (r / 5) * 250, 0, Math.PI * 2);
    g.fillStyle = r % 2 ? color : "rgba(255,255,255,0.85)";
    g.fill();
  }
  g.fillStyle = "#111111";
  g.font = "900 96px 'Arial Black', Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label, 256, 262);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Painted target zones: the Long Launch at 200 m and 300 m, the Mega Ramp's run-out, the long jump. */
const ZONES = [
  { ...corridorPoint(LAUNCH, LAUNCH_LIP_D + 200), size: 22, label: "200 m", color: "#ffd21f", yaw: LAUNCH.yaw },
  { ...corridorPoint(LAUNCH, LAUNCH_LIP_D + 300), size: 26, label: "300 m", color: "#ff5a2a", yaw: LAUNCH.yaw },
  { x: MEGA.landingEndX + 6, z: MEGA.z, size: 11, label: "LAND", color: "#ffd21f", yaw: Math.PI / 2 },
  { x: LONG_JUMP.x + KICKER_SIZES[LONG_JUMP.kicker].length + 30, z: LONG_JUMP.z, size: 7, label: "30 m", color: "#2ee6ff", yaw: Math.PI / 2 },
];
function LandingZones() {
  const texs = useMemo(() => ZONES.map((z) => ringTexture(z.label, z.color)), []);
  return (
    <>
      {ZONES.map((z, i) =>
        texs[i] ? (
          <mesh key={z.label + i} position={[z.x, G + 0.035 + i * 0.002, z.z]} rotation={[-Math.PI / 2, 0, z.yaw + Math.PI]} receiveShadow>
            <planeGeometry args={[z.size, z.size]} />
            <meshStandardMaterial map={texs[i]} transparent opacity={0.9} roughness={0.9} depthWrite={false} polygonOffset polygonOffsetFactor={-2} />
          </mesh>
        ) : null,
      )}
    </>
  );
}

/** Traffic cones along the edges of the Long Launch (away from where anyone drives). */
function Cones() {
  const spots = useMemo(() => {
    const out: { x: number; z: number }[] = [];
    for (let d = 10; d < LAUNCH_RAMP_D; d += 20) for (const o of [-1, 1]) out.push(corridorPoint(LAUNCH, d, o * (LAUNCH.half - 0.6)));
    return out;
  }, []);
  const cone = useRef<THREE.InstancedMesh>(null),
    band = useRef<THREE.InstancedMesh>(null),
    base = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    for (const m of [cone.current, band.current, base.current]) {
      if (!m) continue;
      spots.forEach((p, i) => {
        carPos.set(p.x, G, p.z);
        carQuat.identity();
        m.setMatrixAt(i, carMatrix.compose(carPos, carQuat, carScale));
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  }, [spots]);
  return (
    <>
      <instancedMesh ref={cone} args={[undefined, undefined, spots.length]} castShadow frustumCulled={false}>
        <coneGeometry args={[0.2, 0.7, 12]} />
        <meshStandardMaterial color="#ff6a13" roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={band} args={[undefined, undefined, spots.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.105, 0.13, 0.12, 12]} />
        <meshStandardMaterial color="#f4f4f4" roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={base} args={[undefined, undefined, spots.length]} frustumCulled={false}>
        <boxGeometry args={[0.5, 0.05, 0.5]} />
        <meshStandardMaterial color="#1a1a1a" roughness={0.9} />
      </instancedMesh>
    </>
  );
}

/* ------------------------------ the park -------------------------------- */

/** Far away, the park is hidden (its colliders stay). */
const SHOW_WITHIN = 900;

export function StuntPark() {
  const park = useMemo(() => buildPark(), []);
  const group = useRef<THREE.Group>(null);
  useFrame(({ camera }) => {
    const g = group.current;
    if (!g) return;
    const p = camera.position;
    const l = corridorLocal(LAUNCH, p.x, p.z);
    const nearLaunch = Math.abs(l.o) < SHOW_WITHIN && l.d > -SHOW_WITHIN && l.d < LAUNCH.length + SHOW_WITHIN;
    const show = distanceToPark(p.x, p.z) < SHOW_WITHIN || nearLaunch;
    if (g.visible !== show) g.visible = show;
  });
  return (
    <>
      <group ref={group} name="stunt-park">
        {park.parts.map(({ key, geometry }) => (
          <mesh key={key} geometry={geometry} material={materialFor(key)} castShadow receiveShadow />
        ))}
        {park.ramps.map(({ key, geometry }) => (
          <mesh key={`ramp:${key}`} geometry={geometry} material={rampMaterial(key)} castShadow receiveShadow />
        ))}
        {SIGNS.map((s) => (
          <Sign key={`${s.text}@${s.x},${s.z}`} s={s} />
        ))}
        <DistanceBoards />
        <BoostPads />
        <JunkCars />
        <BusLettering spots={park.busLabels} />
        <StartLights />
        <LandingZones />
        <Cones />
        <StuntParkCrowd />
      </group>
      {/* Ramps and tracks you drive onto: the Autopilot planner skips these. */}
      <RigidBody type="fixed" colliders={false} name="stunt-park-ramps" userData={{ driveOver: true }}>
        {park.drive.map((t, i) => (
          <TrimeshCollider key={i} args={[t.v, t.i]} />
        ))}
      </RigidBody>
      {/* Curved ramps: the wheels ride them, the ride's body never snags. */}
      <RigidBody type="fixed" colliders={false} name="stunt-park-curves" userData={{ driveOver: true }}>
        {park.curves.map((t, i) => (
          <TrimeshCollider key={i} args={[t.v, t.i]} collisionGroups={CURVE_GROUPS} />
        ))}
      </RigidBody>
      <RigidBody type="fixed" colliders={false} name="stunt-park-loop">
        {park.loop.map((t, i) => (
          <TrimeshCollider key={i} args={[t.v, t.i]} collisionGroups={CURVE_GROUPS} />
        ))}
      </RigidBody>
      {/* Solid things in the way: walls, rocks, buses, stacks, pillars. */}
      <RigidBody type="fixed" colliders={false} name="stunt-park-solids">
        {park.block.map((t, i) => (
          <TrimeshCollider key={i} args={[t.v, t.i]} />
        ))}
        {park.solids.map((s, i) => (
          <CuboidCollider key={`s${i}`} args={s.half as V3} position={s.center as V3} rotation={[0, s.yaw, 0]} />
        ))}
      </RigidBody>
    </>
  );
}

/** For tests: the park's build (pieces split by drive-over / solid). */
export const stuntParkBuild = () => buildPark();
export { PARK_CENTER, CLIMB_WALL };
