"use client";
/**
 * Wading through deep water: churned white water hugging the body at the
 * waterline, a bow wave pushed up ahead of the nose, and a short V-shaped
 * wake that breaks up into foam and fades behind.
 *
 * Purely visual. It reads the water depth from lib/water.ts under the ride
 * each frame and leaves the drowning rules alone. The foam is drawn once into
 * small canvas textures (soft, noisy blobs), shared by every ride.
 */
import { useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { RapierRigidBody } from "@react-three/rapier";
import { WATER_LEVEL, waterDepthAt } from "../../lib/water";

/** Show the effect once the water is deeper than this, in meters. */
const MIN_DEPTH = 0.18;

/** A small seeded random, so the foam pattern is the same every visit. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Soft white blob at (x, y), radius r, strength a. */
function blob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  a: number,
) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(255,255,255,${a})`);
  g.addColorStop(0.55, `rgba(245,250,250,${a * 0.55})`);
  g.addColorStop(1, "rgba(240,248,248,0)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  draw(ctx);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * The wake, seen from above: the top edge sits at the stern, two arms of
 * foam spread out in a V and break into smaller, fainter clumps, with
 * churned prop-wash down the middle.
 */
let wakeTex: THREE.Texture | null | undefined;
function wakeTexture() {
  if (wakeTex === undefined)
    wakeTex = canvasTexture(256, 256, (ctx) => {
      const rnd = seeded(7);
      for (let i = 0; i < 520; i++) {
        const t = rnd(); // 0 at the stern, 1 at the far end
        const arm = rnd() < 0.5 ? -1 : 1;
        const spread = 0.18 + t * 0.78;
        const x = 128 + arm * spread * 118 + (rnd() - 0.5) * (10 + t * 26);
        const y = t * 250 + 3;
        const fade = Math.pow(1 - t, 1.6);
        blob(ctx, x, y, 3 + rnd() * (6 + t * 10), fade * (0.35 + rnd() * 0.5));
      }
      // Churned water down the middle, short and quickly gone.
      for (let i = 0; i < 160; i++) {
        const t = Math.pow(rnd(), 1.5) * 0.6;
        const x = 128 + (rnd() - 0.5) * (40 + t * 120);
        blob(ctx, x, t * 250 + 3, 3 + rnd() * 9, (1 - t / 0.6) * 0.35);
      }
    });
  return wakeTex;
}

/** A foamy band all round the footprint, ragged on its outer edge. */
let ringTex: THREE.Texture | null | undefined;
function ringTexture() {
  if (ringTex === undefined)
    ringTex = canvasTexture(256, 256, (ctx) => {
      const rnd = seeded(11);
      for (let i = 0; i < 700; i++) {
        const a = rnd() * Math.PI * 2;
        // Rounded-square path round the edge of the texture.
        const c = Math.cos(a),
          s = Math.sin(a);
        const k = 1 / Math.max(Math.abs(c), Math.abs(s));
        const edge = 0.36 + rnd() * 0.1;
        const x = 128 + c * k * edge * 256 * 0.98,
          y = 128 + s * k * edge * 256 * 0.98;
        blob(ctx, x, y, 3 + rnd() * 8, 0.25 + rnd() * 0.45);
      }
    });
  return ringTex;
}

let wakeMat: THREE.MeshBasicMaterial | null = null;
let ringMat: THREE.MeshBasicMaterial | null = null;
let bowMat: THREE.MeshStandardMaterial | null = null;
function foamMaterial(map: THREE.Texture | null) {
  return new THREE.MeshBasicMaterial({
    color: "#ffffff",
    map,
    transparent: true,
    depthWrite: false,
    opacity: map ? 1 : 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
}
function materials() {
  if (!wakeMat) wakeMat = foamMaterial(wakeTexture() ?? null);
  if (!ringMat) ringMat = foamMaterial(ringTexture() ?? null);
  if (!bowMat)
    bowMat = new THREE.MeshStandardMaterial({
      color: "#eef6f6",
      roughness: 0.5,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  return { wake: wakeMat, ring: ringMat, bow: bowMat };
}

/** Fade the shared foam with the ride's push (only the driven ride wades). */
function setOpacity(which: "wake" | "ring", value: number) {
  const m = materials()[which];
  m.opacity = value;
}

// Unit geometries, scaled to each ride.
const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let bowGeo: THREE.BufferGeometry | null = null;
function bow() {
  if (!bowGeo) {
    // A low lip of water swept round the nose, rising and curling forward.
    const profile = [
      new THREE.Vector2(0.5, 0),
      new THREE.Vector2(0.56, 0.4),
      new THREE.Vector2(0.68, 0.8),
      new THREE.Vector2(0.82, 1.0),
      new THREE.Vector2(0.92, 0.85),
    ];
    bowGeo = new THREE.LatheGeometry(profile, 18, -Math.PI / 2, Math.PI);
  }
  return bowGeo;
}

export function WadeEffect({
  body,
  length,
  width,
}: {
  body: RefObject<RapierRigidBody | null>;
  length: number;
  width: number;
}) {
  const group = useRef<THREE.Group>(null);
  const bowRef = useRef<THREE.Mesh>(null);
  const wakeRef = useRef<THREE.Mesh>(null);
  const forward = useMemo(() => new THREE.Vector3(), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);
  const mats = materials();
  useFrame(({ clock }) => {
    const g = group.current,
      b = body.current;
    if (!g || !b) return;
    const p = b.translation();
    const depth = waterDepthAt(p.x, p.z);
    g.visible = depth > MIN_DEPTH;
    if (!g.visible) return;
    const r = b.rotation();
    quat.set(r.x, r.y, r.z, r.w);
    forward.set(0, 0, 1).applyQuaternion(quat);
    const v = b.linvel();
    const speed = Math.max(0, v.x * forward.x + v.z * forward.z);
    g.position.set(p.x, WATER_LEVEL + 0.03, p.z);
    g.rotation.set(0, Math.atan2(forward.x, forward.z), 0);
    // Everything grows with speed and with how deep the ride is pushing.
    const push = Math.min(1, speed / 7) * Math.min(1, depth / 0.8);
    const t = clock.elapsedTime;
    const bowMesh = bowRef.current;
    if (bowMesh) {
      bowMesh.visible = push > 0.05;
      bowMesh.scale.set(
        width * 0.95,
        0.04 + push * 0.38 * (0.9 + 0.1 * Math.sin(t * 9)),
        width * 0.4 * (0.6 + push),
      );
    }
    const wakeMesh = wakeRef.current;
    if (wakeMesh) {
      wakeMesh.visible = push > 0.08;
      // A short V: a couple of body lengths at most, wider than the ride.
      const long = Math.max(2, length * (0.6 + push * 0.9));
      wakeMesh.scale.set(width * (1.4 + push * 1.3), 1, long);
      wakeMesh.position.z = -length * 0.47 - long / 2;
      setOpacity("wake", Math.min(1, push * 1.6) * (0.9 + 0.1 * Math.sin(t * 6)));
    }
    setOpacity("ring", 0.75 + 0.25 * Math.min(1, push * 2));
  });
  return (
    <group ref={group} visible={false} name="wade-effect">
      <mesh
        geometry={plane}
        material={mats.ring}
        scale={[width + 0.9, 1, length + 0.9]}
        renderOrder={2}
      />
      <mesh
        ref={bowRef}
        geometry={bow()}
        material={mats.bow}
        position={[0, -0.03, length * 0.46]}
      />
      {/* The texture's top edge sits at the stern: flip it to trail behind. */}
      <mesh
        ref={wakeRef}
        geometry={plane}
        material={mats.wake}
        rotation={[0, Math.PI, 0]}
        renderOrder={2}
      />
    </group>
  );
}

export default WadeEffect;
