"use client";
/**
 * The Tesla Speed Strip in 3D (lib/speedStrip.ts): 1.8 km of straight, flat
 * asphalt with white edge lines, a checkered start line, a drag-racing
 * "tree" of start lights that counts down amber, amber, amber, GREEN over
 * and over, a big sign, and a marker board at every quarter mile.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Kit } from "./architecture/kit";
import { materialFor } from "./architecture/materials";
import {
  MILE_MARKERS,
  SPEED_STRIP,
  START_LINE_Z,
  STRIP_GROUND,
  STRIP_HALF_WIDTH,
  STRIP_LENGTH,
} from "../lib/speedStrip";

const K = {
  asphalt: "paint|#2b2e33|0.95",
  line: "paint|#f4f4ef|0.6",
  dash: "paint|#ffd21f|0.6",
  check: "paint|#111111|0.7",
  post: "paint|#3b4048|0.5|0.6",
} as const;

const W = STRIP_HALF_WIDTH;

function stripGeometry() {
  const k = new Kit();
  const half = STRIP_LENGTH / 2;
  k.box(K.asphalt, [W * 2, 0.08, STRIP_LENGTH], [0, 0.04, 0]);
  for (const side of [-1, 1]) k.box(K.line, [0.3, 0.09, STRIP_LENGTH - 2], [side * (W - 0.6), 0.045, 0]);
  // A dashed yellow line down the middle, so speed reads as stripes flying by.
  for (let z = -half + 10; z < half - 10; z += 24) k.box(K.dash, [0.25, 0.09, 8], [0, 0.045, z]);
  // The checkered start line, two rows of squares.
  const n = 20,
    sq = (W * 2) / n;
  for (let i = 0; i < n; i++)
    for (let row = 0; row < 2; row++)
      k.box((i + row) % 2 ? K.check : K.line, [sq, 0.1, sq], [-W + (i + 0.5) * sq, 0.05, START_LINE_Z + row * sq]);
  // A painted line across the strip at every marker.
  for (const m of MILE_MARKERS) k.box(K.line, [W * 2 - 1.2, 0.09, 0.6], [0, 0.045, m.z]);
  return k.build();
}

function boardTexture(lines: { text: string; size: number; color: string }[], bg: string, w = 1024, h = 384) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#d40000";
  ctx.fillRect(0, 0, w, 20);
  ctx.fillRect(0, h - 20, w, 20);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const total = lines.reduce((a, l) => a + l.size * 1.15, 0);
  let y = h / 2 - total / 2;
  for (const l of lines) {
    y += (l.size * 1.15) / 2;
    ctx.font = `900 ${l.size}px 'Arial Black', Arial, sans-serif`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, w / 2, y);
    y += (l.size * 1.15) / 2;
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A sign board on two posts, facing the racers coming up the strip (-z). */
function Board({ x, z, width, height, map }: { x: number; z: number; width: number; height: number; map: THREE.Texture }) {
  const top = 2.4 + height;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.4 + height / 2, 0]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={map} emissiveMap={map} emissive="#ffffff" emissiveIntensity={0.25} side={THREE.DoubleSide} />
      </mesh>
      {[-width / 2 + 0.3, width / 2 - 0.3].map((px) => (
        <mesh key={px} position={[px, top / 2, 0.08]}>
          <boxGeometry args={[0.25, top, 0.25]} />
          <meshStandardMaterial color="#3b4048" />
        </mesh>
      ))}
      <CuboidCollider args={[width / 2, top / 2, 0.2]} position={[0, top / 2, 0.08]} />
    </group>
  );
}

/** The start "tree": three amber lights, then green, on a loop. */
function StartTree({ x, z }: { x: number; z: number }) {
  const lamps = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  useFrame(({ clock }) => {
    // 4 s loop: amber 1, 2, 3 for half a second each, then green for 2.5 s.
    const t = clock.elapsedTime % 4;
    const step = t < 1.5 ? Math.floor(t / 0.5) : 3;
    lamps.current.forEach((m, i) => {
      if (!m) return;
      const on = i === 3 ? step === 3 : step === i;
      m.emissiveIntensity = on ? 2.2 : 0.05;
    });
  });
  const colors = ["#ffb000", "#ffb000", "#ffb000", "#22ff44"];
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.6, 0]}>
        <boxGeometry args={[0.25, 5.2, 0.25]} />
        <meshStandardMaterial color="#3b4048" />
      </mesh>
      <mesh position={[0, 4.2, 0]}>
        <boxGeometry args={[0.9, 3.4, 0.5]} />
        <meshStandardMaterial color="#111418" />
      </mesh>
      {colors.map((color, i) => (
        <mesh key={i} position={[0, 5.4 - i * 0.8, -0.28]}>
          <sphereGeometry args={[0.3, 16, 12]} />
          <meshStandardMaterial
            ref={(m) => {
              lamps.current[i] = m;
            }}
            color={color}
            emissive={color}
            emissiveIntensity={0.05}
          />
        </mesh>
      ))}
      <CuboidCollider args={[0.45, 2.6, 0.3]} position={[0, 2.6, 0]} />
    </group>
  );
}

/**
 * The strip's meshes and sign boards are built once and kept: the strip is
 * always in the world, and rebuilding them per mount leaked GPU memory.
 */
let parts: ReturnType<typeof stripGeometry> | null = null;
export const stripParts = () => (parts ??= stripGeometry());
let boardCache: ReturnType<typeof paintBoards> | undefined;
function paintBoards() {
    if (typeof document === "undefined") return null;
    return {
      title: boardTexture(
        [
          { text: "TESLA SPEED STRIP", size: 92, color: "#ffffff" },
          { text: "Wait for GREEN, then floor it!", size: 46, color: "#ffd86b" },
        ],
        "#111418",
      ),
      markers: MILE_MARKERS.map((m) => boardTexture([{ text: m.label, size: 130, color: "#111111" }], "#f4f4ef", 1024, 320)),
      end: boardTexture(
        [
          { text: "END OF STRIP", size: 100, color: "#ffffff" },
          { text: "Brake now!", size: 70, color: "#ffd86b" },
        ],
        "#c8102e",
      ),
    };
}
export const stripBoards = () => (boardCache === undefined ? (boardCache = paintBoards()) : boardCache);

export function SpeedStrip() {
  const parts = stripParts();
  const boards = stripBoards();
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[SPEED_STRIP.x, STRIP_GROUND, SPEED_STRIP.z]}
      rotation={[0, SPEED_STRIP.yaw, 0]}
      name="tesla-speed-strip"
    >
      {parts.map(({ key, geometry }) => (
        <mesh key={key} geometry={geometry} material={materialFor(key)} receiveShadow />
      ))}
      {[-1, 1].map((side) => (
        <StartTree key={side} x={side * (W + 2)} z={START_LINE_Z + 2} />
      ))}
      {boards && (
        <>
          <Board x={-(W + 6)} z={START_LINE_Z - 14} width={10} height={2.6} map={boards.title} />
          {MILE_MARKERS.map((m, i) => (
            <group key={m.label}>
              <Board x={-(W + 3.5)} z={m.z} width={5} height={1.6} map={boards.markers[i]} />
              <Board x={W + 3.5} z={m.z} width={5} height={1.6} map={boards.markers[i]} />
            </group>
          ))}
          <Board x={W + 5} z={STRIP_LENGTH / 2 - 260} width={8} height={2.4} map={boards.end} />
        </>
      )}
    </RigidBody>
  );
}

export default SpeedStrip;
