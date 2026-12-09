"use client";
/**
 * UNDER THE LAKE: what King of the Sea and the sea Roadsters see as
 * submarines (lib/seaCar.ts). Hank: "you can go underwater and put coral
 * underwater and everything that a real ocean would have underwater."
 *
 * In the deep basin in the middle of the lake (lib/terrain.ts SEA_FLOOR):
 *   sandy ripples, rocks, coral reefs (branching, brain and fan coral),
 *   swaying kelp, sea anemones, starfish and shells, schools of fish, a sea
 *   turtle, two dolphins, a friendly whale, bubbles, a sunken shipwreck with
 *   a treasure chest, and a rock arch cave to drive through. Nothing scary.
 * Under the surface the view turns ocean blue: fog, a blue dome over the
 * sky, the bright surface seen from below, and slanting light rays.
 *
 * Only mounted while a sea car is a submarine or the camera is under water,
 * so the rest of the game pays nothing. Everything is instanced and built
 * once (module caches).
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { create } from "zustand";
import { LAKE } from "../lib/landmarks";
import { heightAt, SEA_BASIN } from "../lib/terrain";
import { useSea } from "../lib/seaCar";
import { useGameContext } from "../lib/gameContext";

/** Is the camera under the water right now? (The HUD tints the screen.) */
export const useUnderwater = create<{ under: boolean }>(() => ({ under: false }));

const WATER_BLUE = new THREE.Color("#0f5e7a");

// ---------------------------------------------------------------------------
// Where things go: a seeded random, so the reef is the same every visit
// ---------------------------------------------------------------------------

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
type Spot = { x: number; y: number; z: number; r: number; s: number; c: number };
/** Spots on the bottom of the deep basin, at least `minDepth` meters down. */
function floorSpots(seed: number, count: number, minDepth: number, cluster?: { x: number; z: number; spread: number }[]): Spot[] {
  const rand = rng(seed);
  const out: Spot[] = [];
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    let x: number, z: number;
    if (cluster) {
      const c = cluster[Math.floor(rand() * cluster.length)];
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * c.spread;
      x = c.x + Math.cos(a) * d;
      z = c.z + Math.sin(a) * d;
    } else {
      const a = rand() * Math.PI * 2,
        d = Math.sqrt(rand()) * (SEA_BASIN.outer - 30);
      x = LAKE.x + Math.cos(a) * d;
      z = LAKE.z + Math.sin(a) * d;
    }
    const y = heightAt(x, z);
    if (-y < minDepth) continue;
    out.push({ x, y, z, r: rand() * Math.PI * 2, s: 0.6 + rand() * 0.9, c: rand() });
  }
  return out;
}

/** The reefs: clusters of coral round the basin. */
const REEFS = [
  { x: 40, z: 30, spread: 26 },
  { x: -55, z: 25, spread: 24 },
  { x: 10, z: -70, spread: 28 },
  { x: -30, z: -35, spread: 20 },
  { x: 95, z: -20, spread: 22 },
  { x: -95, z: -80, spread: 24 },
  { x: 70, z: 95, spread: 22 },
  { x: -10, z: 110, spread: 20 },
];
export const SHIPWRECK = { x: 62, z: -48, heading: 0.7 };
export const TREASURE = { x: 70, z: -40 };
export const CAVE = { x: -78, z: 62, heading: -0.4 };

// ---------------------------------------------------------------------------
// Shapes (built once)
// ---------------------------------------------------------------------------

let shapes: ReturnType<typeof buildShapes> | null = null;
function buildShapes() {
  // Branching coral: a trunk and branches that fork.
  const branch: THREE.BufferGeometry[] = [];
  const twig = (len: number, r: number, at: THREE.Vector3, tiltX: number, tiltZ: number) => {
    const g = new THREE.CylinderGeometry(r * 0.7, r, len, 6).translate(0, len / 2, 0);
    g.rotateX(tiltX).rotateZ(tiltZ).translate(at.x, at.y, at.z);
    branch.push(g);
    return new THREE.Vector3(0, len, 0).applyEuler(new THREE.Euler(tiltX, 0, tiltZ)).add(at);
  };
  const top = twig(0.6, 0.08, new THREE.Vector3(), 0, 0);
  for (const [tx, tz] of [
    [0.5, 0.3],
    [-0.45, 0.35],
    [0.2, -0.55],
    [-0.3, -0.4],
  ]) {
    const end = twig(0.55, 0.06, top, tx, tz);
    twig(0.35, 0.04, end, tx * 0.6 + 0.3, tz * 0.6 - 0.2);
    twig(0.3, 0.04, end, tx * 0.6 - 0.3, tz * 0.6 + 0.25);
  }
  const branching = mergeGeometries(branch)!;

  // Brain coral: a squashed wrinkly ball.
  const brain = new THREE.IcosahedronGeometry(0.6, 3);
  const p = brain.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const wrinkle = 1 + 0.07 * Math.sin(v.x * 18 + Math.sin(v.z * 9) * 2) * Math.cos(v.z * 16);
    v.multiplyScalar(wrinkle);
    v.y = Math.max(-0.05, v.y * 0.62);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  brain.computeVertexNormals();

  // Sea fan: a half disc on a short stalk.
  const fan = mergeGeometries([
    new THREE.CircleGeometry(0.9, 22, 0, Math.PI).translate(0, 0.25, 0),
    new THREE.CylinderGeometry(0.03, 0.04, 0.3, 5).translate(0, 0.12, 0),
  ])!;

  // Anemone: a squat stalk with a crown of soft tentacles.
  const anemoneParts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.16, 0.2, 0.25, 10).translate(0, 0.12, 0)];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    anemoneParts.push(
      new THREE.ConeGeometry(0.035, 0.32, 5)
        .translate(0, 0.16, 0)
        .rotateZ(0.5)
        .rotateY(a)
        .translate(Math.cos(a) * 0.1, 0.25, Math.sin(a) * 0.1),
    );
  }
  const anemone = mergeGeometries(anemoneParts.map((g) => g.toNonIndexed()))!;

  // Starfish: a flat five-armed star.
  const star = new THREE.Shape();
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? 0.08 : 0.24;
    const fn = i ? star.lineTo.bind(star) : star.moveTo.bind(star);
    fn(Math.cos(a) * r, Math.sin(a) * r);
  }
  const starfish = new THREE.ExtrudeGeometry(star, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 1 }).rotateX(-Math.PI / 2);

  // Scallop shell: a ridged half dome.
  const shell = new THREE.SphereGeometry(0.14, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.4, 0.85);

  // Rocks.
  const rock = new THREE.DodecahedronGeometry(1, 0);

  // Kelp: a tall ribbon (it sways in the shader).
  const kelp = new THREE.PlaneGeometry(0.4, 1, 1, 10).translate(0, 0.5, 0);

  // A fish: a plump body and a tail.
  const fishBody = new THREE.SphereGeometry(0.12, 10, 6).scale(0.55, 0.8, 1.4);
  const tail = new THREE.ConeGeometry(0.1, 0.16, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.22);
  const fish = mergeGeometries([fishBody.toNonIndexed(), tail.toNonIndexed()])!;

  // Bubbles.
  const bubble = new THREE.SphereGeometry(0.06, 8, 6);

  // Sand ripples: a flat patch (the texture draws the ripples).
  const sand = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2);

  return { branching, brain, fan, anemone, starfish, shell, rock, kelp, fish, bubble, sand };
}

function rippleTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d9c79c";
  g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    g.strokeStyle = "rgba(160,135,90,0.55)";
    g.lineWidth = 3;
    g.beginPath();
    for (let x = 0; x <= 128; x += 4) g.lineTo(x, y + Math.sin(x * 0.12 + y) * 2.5);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// Instanced decor
// ---------------------------------------------------------------------------

const CORAL_COLORS = ["#ff6f91", "#ff9a3c", "#b05cff", "#ffd23f", "#ff4f6d", "#3ce0c8"].map((c) => new THREE.Color(c));

function Instanced({
  geometry,
  material,
  spots,
  scale = [1, 1, 1],
  colors,
  lift = 0,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  spots: Spot[];
  scale?: [number, number, number];
  colors?: THREE.Color[];
  lift?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Object3D();
    spots.forEach((s, i) => {
      m.position.set(s.x, s.y + lift * s.s, s.z);
      m.rotation.set(0, s.r, 0);
      m.scale.set(scale[0] * s.s, scale[1] * s.s, scale[2] * s.s);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
      if (colors) mesh.setColorAt(i, colors[Math.floor(s.c * colors.length) % colors.length]);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [spots, scale, colors, lift]);
  return <instancedMesh ref={ref} args={[geometry, material, spots.length]} frustumCulled={false} />;
}

/** Schools of fish circling the reefs. */
function FishSchools({ fish }: { fish: THREE.BufferGeometry }) {
  const SCHOOLS = 7,
    EACH = 22;
  const ref = useRef<THREE.InstancedMesh>(null);
  const plan = useMemo(() => {
    const rand = rng(77);
    return Array.from({ length: SCHOOLS }, (_, k) => {
      const reef = REEFS[k % REEFS.length];
      return {
        cx: reef.x,
        cz: reef.z,
        y: Math.min(-3, heightAt(reef.x, reef.z) + 3 + rand() * 4),
        radius: 8 + rand() * 10,
        speed: (0.25 + rand() * 0.2) * (k % 2 ? 1 : -1),
        color: CORAL_COLORS[(k + 2) % CORAL_COLORS.length],
        fish: Array.from({ length: EACH }, () => [rand() * 3 - 1.5, rand() * 1.6 - 0.8, rand() * 3 - 1.5, rand() * 6]),
      };
    });
  }, []);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const stripe = new THREE.Color();
    plan.forEach((s, k) =>
      s.fish.forEach((_, i) => mesh.setColorAt(k * EACH + i, stripe.copy(s.color).offsetHSL(((i % 3) - 1) * 0.04, 0, (i % 2) * 0.1))),
    );
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [plan]);
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = clock.elapsedTime;
    plan.forEach((s, k) => {
      const a = t * s.speed + k;
      const x = s.cx + Math.cos(a) * s.radius,
        z = s.cz + Math.sin(a) * s.radius;
      const heading = Math.atan2(-Math.sin(a) * s.speed, Math.cos(a) * s.speed);
      s.fish.forEach(([ox, oy, oz, ph], i) => {
        m.position.set(x + ox, s.y + oy + Math.sin(t * 2 + ph) * 0.15, z + oz);
        m.rotation.set(0, heading + Math.sin(t * 9 + ph) * 0.18, 0);
        m.updateMatrix();
        mesh.setMatrixAt(k * EACH + i, m.matrix);
      });
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[fish, undefined, SCHOOLS * EACH]} frustumCulled={false}>
      <meshStandardMaterial roughness={0.4} metalness={0.2} />
    </instancedMesh>
  );
}

/** A big friendly animal swimming a slow loop: the turtle, the dolphins, the whale. */
function Swimmer({
  children,
  center,
  radius,
  depth,
  speed,
  phase = 0,
  bob = 0.5,
}: {
  children: ReactNode;
  center: { x: number; z: number };
  radius: number;
  depth: number;
  speed: number;
  phase?: number;
  bob?: number;
}) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const g = ref.current;
    if (!g) return;
    const a = clock.elapsedTime * speed + phase;
    g.position.set(center.x + Math.cos(a) * radius, -depth + Math.sin(a * 3) * bob, center.z + Math.sin(a) * radius);
    g.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a)) * Math.sign(speed) + (speed > 0 ? 0 : Math.PI);
    g.rotation.z = Math.sin(a * 6) * 0.05;
  });
  return <group ref={ref}>{children}</group>;
}

function Flapper({ position, side, rate = 3 }: { position: [number, number, number]; side: number; rate?: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (ref.current) ref.current.rotation.z = side * (0.3 + Math.sin(clock.elapsedTime * rate) * 0.45);
  });
  return (
    <mesh ref={ref} position={position}>
      <boxGeometry args={[0.7, 0.05, 0.32]} />
      <meshStandardMaterial color="#6f9a5b" roughness={0.7} />
    </mesh>
  );
}

function Turtle() {
  return (
    <Swimmer center={{ x: -20, z: 10 }} radius={45} depth={9} speed={0.05}>
      <mesh scale={[0.9, 0.35, 1.1]}>
        <sphereGeometry args={[1, 16, 10]} />
        <meshStandardMaterial color="#5c6b2f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.05, 1.15]}>
        <sphereGeometry args={[0.28, 12, 8]} />
        <meshStandardMaterial color="#8fb06f" roughness={0.7} />
      </mesh>
      <Flapper position={[0.85, -0.05, 0.5]} side={1} />
      <Flapper position={[-0.85, -0.05, 0.5]} side={-1} />
      <Flapper position={[0.6, -0.1, -0.7]} side={1} rate={2} />
      <Flapper position={[-0.6, -0.1, -0.7]} side={-1} rate={2} />
    </Swimmer>
  );
}

function Dolphin({ phase }: { phase: number }) {
  return (
    <Swimmer center={{ x: 30, z: -10 }} radius={60} depth={5} speed={0.12} phase={phase} bob={1.2}>
      <mesh scale={[0.45, 0.5, 1.6]}>
        <sphereGeometry args={[1, 18, 12]} />
        <meshStandardMaterial color="#7d93a8" roughness={0.35} metalness={0.1} />
      </mesh>
      <mesh position={[0, -0.05, 1.7]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.16, 0.5, 10]} />
        <meshStandardMaterial color="#7d93a8" roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.55, -0.1]} rotation={[-0.5, 0, 0]}>
        <coneGeometry args={[0.1, 0.5, 4]} />
        <meshStandardMaterial color="#6b8196" />
      </mesh>
      <mesh position={[0, 0, -1.65]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.6, 1, 0.25]}>
        <coneGeometry args={[0.3, 0.45, 3]} />
        <meshStandardMaterial color="#6b8196" />
      </mesh>
    </Swimmer>
  );
}

function Whale() {
  return (
    <Swimmer center={{ x: 0, z: 0 }} radius={120} depth={15} speed={-0.022} phase={2} bob={0.8}>
      <mesh scale={[2.2, 2, 7]}>
        <sphereGeometry args={[1, 24, 14]} />
        <meshStandardMaterial color="#4a6680" roughness={0.6} />
      </mesh>
      {/* A pale belly and a big friendly eye on each side. */}
      <mesh position={[0, -0.7, 0.8]} scale={[1.9, 1.3, 5.6]}>
        <sphereGeometry args={[1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        <meshStandardMaterial color="#c9d6df" roughness={0.6} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 1.75, 0.3, 4.2]}>
          <sphereGeometry args={[0.16, 10, 8]} />
          <meshStandardMaterial color="#10161c" roughness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 0, -7.4]} rotation={[-Math.PI / 2, 0, 0]} scale={[3.2, 1, 0.35]}>
        <coneGeometry args={[1, 1.6, 3]} />
        <meshStandardMaterial color="#3e5870" />
      </mesh>
    </Swimmer>
  );
}

/** The sunken pirate ship, tipped on its side in the sand, and its treasure. */
function Shipwreck() {
  const y = heightAt(SHIPWRECK.x, SHIPWRECK.z);
  const ty = heightAt(TREASURE.x, TREASURE.z);
  const wood = useMemo(() => new THREE.MeshStandardMaterial({ color: "#5a3d24", roughness: 0.95 }), []);
  const dark = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3a2716", roughness: 1 }), []);
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: "#ffcc33", emissive: "#ffb300", emissiveIntensity: 0.9, metalness: 0.8, roughness: 0.3 }), []);
  return (
    <>
      <group position={[SHIPWRECK.x, y + 1.2, SHIPWRECK.z]} rotation={[0.1, SHIPWRECK.heading, 0.32]} name="shipwreck">
        <mesh material={wood} scale={[2.6, 1.6, 9]}>
          <sphereGeometry args={[1, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2]} />
        </mesh>
        <mesh material={dark} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[2.5, 8.6, 1]}>
          <circleGeometry args={[1, 20]} />
        </mesh>
        <mesh material={wood} position={[0, 1.0, -5.5]}>
          <boxGeometry args={[3.6, 2, 3]} />
        </mesh>
        {/* The broken mast, leaning over. */}
        <mesh material={wood} position={[0.4, 3.2, 1.2]} rotation={[0.25, 0, -0.5]}>
          <cylinderGeometry args={[0.16, 0.22, 6.5, 8]} />
        </mesh>
        <mesh material={dark} position={[2.4, 4.4, 1.5]} rotation={[0.25, 0, -0.5]}>
          <boxGeometry args={[3.4, 0.14, 0.14]} />
        </mesh>
      </group>
      {/* The treasure chest, lid open, gold glowing. */}
      <group position={[TREASURE.x, ty + 0.4, TREASURE.z]} rotation={[0, -0.6, 0]} name="treasure-chest">
        <mesh material={wood}>
          <boxGeometry args={[1.2, 0.75, 0.8]} />
        </mesh>
        <mesh material={gold} position={[0, 0.4, 0]} scale={[1, 0.25, 1]}>
          <sphereGeometry args={[0.5, 12, 8]} />
        </mesh>
        <mesh material={wood} position={[0, 0.65, -0.42]} rotation={[-1.1, 0, 0]}>
          <cylinderGeometry args={[0.4, 0.4, 1.2, 12, 1, false, 0, Math.PI]} />
        </mesh>
        {[-0.4, 0.4].map((x) => (
          <mesh key={x} material={gold} position={[x, 0, 0.41]}>
            <boxGeometry args={[0.08, 0.76, 0.02]} />
          </mesh>
        ))}
        {[[-0.7, 0.3], [0.8, 0.5], [0.3, 0.9], [-0.2, -0.8]].map(([x, z], i) => (
          <mesh key={i} material={gold} position={[x, -0.35, z]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.03, 12]} />
          </mesh>
        ))}
        {/* A warm glow over the gold (a soft sprite, not a light: no shader recompiles). */}
        <mesh position={[0, 1.0, 0]}>
          <sphereGeometry args={[1.4, 16, 12]} />
          <meshBasicMaterial color="#ffd36b" transparent opacity={0.18} depthWrite={false} blending={THREE.AdditiveBlending} />
        </mesh>
      </group>
    </>
  );
}

/** A rock arch on the bottom: the submarine cave to drive through. */
function Cave() {
  const y = heightAt(CAVE.x, CAVE.z);
  return (
    <group position={[CAVE.x, y - 1, CAVE.z]} rotation={[0, CAVE.heading, 0]} name="sea-cave">
      {[-4, 0, 4].map((z) => (
        <mesh key={z} position={[0, 0, z]} scale={[1, 1, 1.4]}>
          <torusGeometry args={[6.5, 2, 10, 20, Math.PI]} />
          <meshStandardMaterial color="#5d6a6f" roughness={1} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Bubbles rising round the submarine and from little vents in the sand. */
function Bubbles({ bubble }: { bubble: THREE.BufferGeometry }) {
  const COUNT = 60;
  const ref = useRef<THREE.InstancedMesh>(null);
  const { camera } = useThree();
  const state = useMemo(() => Array.from({ length: COUNT }, () => ({ x: 0, y: 1, z: 0, v: 0, alive: false })), []);
  const m = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const mesh = ref.current;
    if (!mesh) return;
    state.forEach((b, i) => {
      if (!b.alive || b.y > -0.2) {
        const a = Math.random() * Math.PI * 2,
          d = 2 + Math.random() * 14;
        b.x = camera.position.x + Math.cos(a) * d;
        b.z = camera.position.z + Math.sin(a) * d;
        b.y = Math.max(heightAt(b.x, b.z), camera.position.y - 8) + Math.random() * 2;
        b.v = 0.8 + Math.random() * 1.2;
        b.alive = b.y < -0.5;
      }
      b.y += b.v * dt;
      b.x += Math.sin(b.y * 3 + i) * 0.01;
      m.position.set(b.x, b.y, b.z);
      m.scale.setScalar(b.alive ? 0.6 + (i % 4) * 0.35 : 0);
      m.updateMatrix();
      mesh.setMatrixAt(i, m.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={ref} args={[bubble, undefined, COUNT]} frustumCulled={false}>
      <meshPhysicalMaterial color="#dff7ff" transparent opacity={0.55} roughness={0} metalness={0} />
    </instancedMesh>
  );
}

/** The ocean blue view: fog, a dome over the sky, the surface from below, light rays. */
function UnderwaterView() {
  const { camera, scene } = useThree();
  const dome = useRef<THREE.Mesh>(null);
  const ceiling = useRef<THREE.Mesh>(null);
  const rays = useRef<THREE.Group>(null);
  const saved = useRef<{ color: THREE.Color; near: number; far: number } | null>(null);
  useEffect(
    () => () => {
      // Leaving: give the sky its fog back.
      const fog = scene.fog as THREE.Fog | null;
      if (fog && saved.current) {
        fog.color.copy(saved.current.color);
        fog.near = saved.current.near;
        fog.far = saved.current.far;
      }
      useUnderwater.setState({ under: false });
    },
    [scene],
  );
  useFrame(({ clock, scene: live }) => {
    const under = camera.position.y < -0.15 && Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z) < LAKE.r;
    if (useUnderwater.getState().under !== under) useUnderwater.setState({ under });
    // The scene from the frame (not the hook's value): we tint its fog.
    const fog = live.fog as THREE.Fog | null;
    if (fog && "near" in fog) {
      if (under) {
        if (!saved.current) saved.current = { color: fog.color.clone(), near: fog.near, far: fog.far };
        fog.color.copy(WATER_BLUE);
        fog.near = 6;
        fog.far = 95;
      } else if (saved.current) {
        fog.color.copy(saved.current.color);
        fog.near = saved.current.near;
        fog.far = saved.current.far;
        saved.current = null;
      }
    }
    for (const r of [dome, ceiling, rays]) if (r.current) r.current.visible = under;
    if (dome.current) dome.current.position.copy(camera.position);
    if (ceiling.current) ceiling.current.position.set(camera.position.x, -0.03, camera.position.z);
    if (rays.current) {
      rays.current.position.set(camera.position.x, 0, camera.position.z);
      rays.current.rotation.y = clock.elapsedTime * 0.03;
      rays.current.children.forEach((c, i) => {
        const mat = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = 0.05 + 0.04 * Math.sin(clock.elapsedTime * 0.7 + i * 1.7);
      });
    }
  });
  const rayList = useMemo(() => {
    const rand = rng(5);
    return Array.from({ length: 12 }, () => ({ a: rand() * Math.PI * 2, d: 4 + rand() * 30, w: 0.8 + rand() * 2.2 }));
  }, []);
  return (
    <>
      <mesh ref={dome} renderOrder={-10} visible={false}>
        <sphereGeometry args={[70, 16, 10]} />
        <meshBasicMaterial color={WATER_BLUE} side={THREE.BackSide} fog={false} depthWrite={false} />
      </mesh>
      <mesh ref={ceiling} rotation={[Math.PI / 2, 0, 0]} visible={false}>
        <planeGeometry args={[220, 220]} />
        <meshBasicMaterial color="#7fd3e8" transparent opacity={0.85} fog side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <group ref={rays} visible={false}>
        {rayList.map((r, i) => (
          <mesh key={i} position={[Math.cos(r.a) * r.d, -12, Math.sin(r.a) * r.d]} rotation={[0, r.a, 0.25]}>
            <planeGeometry args={[r.w, 26]} />
            <meshBasicMaterial color="#c8f4ff" transparent opacity={0.07} side={THREE.DoubleSide} depthWrite={false} blending={THREE.AdditiveBlending} fog={false} />
          </mesh>
        ))}
      </group>
    </>
  );
}

/** The kelp sways gently: its top moves, its root stays put. */
function kelpMaterial(time: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ color: "#3f8f3a", roughness: 0.8, side: THREE.DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uKelpTime = time;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uKelpTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float sway = position.y * position.y;
        #ifdef USE_INSTANCING
        float seed = instanceMatrix[3].x * 0.3 + instanceMatrix[3].z * 0.17;
        #else
        float seed = 0.0;
        #endif
        transformed.x += sin(uKelpTime * 0.9 + seed + position.y * 2.5) * 0.35 * sway;
        transformed.z += cos(uKelpTime * 0.7 + seed) * 0.2 * sway;`,
      );
  };
  return m;
}

function SeaFloor() {
  const s = (shapes ??= buildShapes());
  const kelpTime = useRef({ value: 0 });
  const mats = useMemo(
    () => ({
      coral: new THREE.MeshStandardMaterial({ roughness: 0.75 }),
      brain: new THREE.MeshStandardMaterial({ roughness: 0.9 }),
      fan: new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }),
      anemone: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
      star: new THREE.MeshStandardMaterial({ roughness: 0.7 }),
      shell: new THREE.MeshStandardMaterial({ color: "#f3e2d3", roughness: 0.5 }),
      rock: new THREE.MeshStandardMaterial({ color: "#6b7377", roughness: 1, flatShading: true }),
      kelp: kelpMaterial(kelpTime.current),
      sand: new THREE.MeshStandardMaterial({ map: rippleTexture(), roughness: 1, transparent: true, opacity: 0.9, depthWrite: false }),
    }),
    [],
  );
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame((_, dt) => {
    kelpTime.current.value += dt;
  });
  const spots = useMemo(
    () => ({
      branching: floorSpots(1, 90, 6, REEFS),
      brain: floorSpots(2, 45, 6, REEFS),
      fan: floorSpots(3, 40, 6, REEFS),
      anemone: floorSpots(4, 50, 6, REEFS),
      star: floorSpots(5, 70, 5),
      shell: floorSpots(6, 80, 5),
      rock: floorSpots(7, 60, 5),
      kelp: floorSpots(8, 160, 7),
      sand: floorSpots(9, 70, 5),
    }),
    [],
  );
  const pastel = useMemo(() => ["#ff9fb2", "#ffd6a5", "#caffbf", "#9bf6ff", "#bdb2ff"].map((c) => new THREE.Color(c)), []);
  const starColors = useMemo(() => ["#ff7b54", "#ffb26b", "#e94560", "#a0d8ef"].map((c) => new THREE.Color(c)), []);
  return (
    <>
      <Instanced geometry={s.sand} material={mats.sand} spots={spots.sand} scale={[6, 1, 6]} lift={0.04} />
      <Instanced geometry={s.rock} material={mats.rock} spots={spots.rock} scale={[1.3, 0.8, 1.1]} lift={0.2} />
      <Instanced geometry={s.branching} material={mats.coral} spots={spots.branching} scale={[1.6, 1.6, 1.6]} colors={CORAL_COLORS} />
      <Instanced geometry={s.brain} material={mats.brain} spots={spots.brain} scale={[1.2, 1.2, 1.2]} colors={pastel} />
      <Instanced geometry={s.fan} material={mats.fan} spots={spots.fan} scale={[1.4, 1.4, 1.4]} colors={CORAL_COLORS} />
      <Instanced geometry={s.anemone} material={mats.anemone} spots={spots.anemone} scale={[1.3, 1.3, 1.3]} colors={pastel} />
      <Instanced geometry={s.starfish} material={mats.star} spots={spots.star} scale={[1.2, 1.2, 1.2]} colors={starColors} lift={0.02} />
      <Instanced geometry={s.shell} material={mats.shell} spots={spots.shell} lift={0.01} />
      <Instanced geometry={s.kelp} material={mats.kelp} spots={spots.kelp} scale={[1, 7, 1]} />
      <FishSchools fish={s.fish} />
      <Bubbles bubble={s.bubble} />
      <Turtle />
      <Dolphin phase={0} />
      <Dolphin phase={0.4} />
      <Whale />
      <Shipwreck />
      <Cave />
    </>
  );
}

/** Mounted in World.tsx: the sea floor appears while a sea car is a submarine. */
export function Underwater() {
  const sub = useSea((s) => s.mode === "sub");
  const { camera } = useThree();
  const { playerPos } = useGameContext();
  const [cameraUnder, setCameraUnder] = useState(false);
  useEffect(() => {
    // Dev handle for the browser checks: where the camera is, and the sea state.
    (globalThis as { __fw3dSea?: unknown }).__fw3dSea = () => ({
      camera: [camera.position.x, camera.position.y, camera.position.z].map((n) => Math.round(n * 10) / 10),
      under: useUnderwater.getState().under,
      player: Math.round(playerPos.current.y * 10) / 10,
      sea: useSea.getState(),
    });
  }, [camera, playerPos]);
  useFrame(() => {
    const under = camera.position.y < -0.15 && Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z) < LAKE.r;
    if (under !== cameraUnder) setCameraUnder(under);
  });
  if (!sub && !cameraUnder) return null;
  return (
    <group name="under-the-lake">
      <UnderwaterView />
      <SeaFloor />
    </group>
  );
}
export default Underwater;
