"use client";
import { useFourWheeler3dStore } from "../../lib/store";
import { OutfitText } from "./OutfitText";
import { useMemo } from "react";
import * as THREE from "three";
import { bar, combine, ellipsoid, rounded, type Point } from "./modelGeometry";
import { finish, paintFinish, solidFinish } from "./materials";
import type { HelmetKind } from "./helmets";

function torso() {
  const p: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  const rings = [
    [0.41, 0.13, 0.095, -0.19],
    [0.49, 0.15, 0.1, -0.17],
    [0.62, 0.17, 0.11, -0.12],
    [0.78, 0.215, 0.115, -0.08],
    [0.85, 0.17, 0.095, -0.06],
    [0.89, 0.075, 0.075, -0.045],
  ];
  for (const [y, w, d, z] of rings)
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      p.push(Math.cos(a) * w, y, z + Math.sin(a) * d);
      uv.push(i / 20, y);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < 20; i++) {
      const a = j * 20 + i,
        b = j * 20 + ((i + 1) % 20);
      ix.push(a, a + 20, b, b, a + 20, b + 20);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}
let helmetParts: Record<string, THREE.BufferGeometry> | null = null;
/** The helmet, in head space (origin at the head's center, +Z forward). */
function helmet() {
  if (helmetParts) return helmetParts;
  // Shell: a slightly tall egg, cut open at the face by the dark eye port.
  const shell = [
    ellipsoid([0.158, 0.178, 0.185], [0, 0.005, -0.005]),
    // Chin bar sweeping forward and down, like a motocross helmet.
    rounded([0.22, 0.1, 0.13], [0, -0.1, 0.105], 0.045, [-0.35, 0, 0]),
    rounded([0.13, 0.055, 0.07], [0, -0.115, 0.165], 0.025, [-0.5, 0, 0]),
    // Peak over the eyes, sloping down at the front.
    rounded([0.25, 0.012, 0.15], [0, 0.11, 0.135], 0.005, [-0.32, 0, 0]),
  ];
  const dark = [
    // Eye port and the vents on the chin bar.
    rounded([0.22, 0.075, 0.06], [0, 0.015, 0.155], 0.025),
    rounded([0.09, 0.03, 0.02], [0, -0.11, 0.2], 0.008, [-0.4, 0, 0]),
  ];
  // Goggle lens filling the eye port, and the strap round the back.
  const lens = [ellipsoid([0.1, 0.035, 0.03], [0, 0.015, 0.178])];
  const strap = [
    new THREE.TorusGeometry(0.168, 0.012, 4, 28, Math.PI * 1.25)
      .rotateX(Math.PI / 2)
      .rotateY(Math.PI * 0.875)
      .translate(0, 0.02, -0.005),
  ];
  helmetParts = {
    shell: combine(shell),
    dark: combine(dark),
    lens: combine(lens),
    strap: combine(strap),
  };
  return helmetParts;
}

let headParts: Record<string, THREE.BufferGeometry> | null = null;
/**
 * A bare head in the same head space as the helmets (HumanFigure's head,
 * moved so its center sits at the origin): skin, eyes, hair and a ball cap.
 */
function head() {
  if (headParts) return headParts;
  const skin = [
    ellipsoid([0.096, 0.118, 0.108], [0, 0, 0]),
    ellipsoid([0.078, 0.06, 0.085], [0, -0.06, 0.016]),
    ellipsoid([0.018, 0.032, 0.014], [-0.096, -0.005, -0.012]),
    ellipsoid([0.018, 0.032, 0.014], [0.096, -0.005, -0.012]),
    new THREE.ConeGeometry(0.016, 0.045, 8)
      .rotateX(Math.PI / 2 - 0.35)
      .translate(0, -0.015, 0.106),
  ];
  const whites: THREE.BufferGeometry[] = [],
    eyes: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    whites.push(ellipsoid([0.016, 0.009, 0.006], [s * 0.036, 0.012, 0.088]));
    eyes.push(
      ellipsoid([0.0075, 0.0075, 0.004], [s * 0.036, 0.012, 0.094]),
      rounded([0.034, 0.008, 0.008], [s * 0.037, 0.032, 0.088], 0.003, [0, 0, -s * 0.1]),
    );
  }
  eyes.push(rounded([0.035, 0.005, 0.006], [0, -0.06, 0.096], 0.002));
  const hair = [
    ellipsoid([0.1, 0.075, 0.1], [0, 0.02, -0.024]),
    ellipsoid([0.02, 0.04, 0.03], [-0.088, 0.02, 0.018]),
    ellipsoid([0.02, 0.04, 0.03], [0.088, 0.02, 0.018]),
  ];
  // Ball cap: six-panel crown, curved brim, top button.
  const cap = [
    new THREE.SphereGeometry(0.106, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.78, 1.04)
      .translate(0, 0.05, -0.006),
    new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)
      .scale(0.82, 1, 0.95)
      .rotateX(0.12)
      .translate(0, 0.052, 0.058),
    new THREE.SphereGeometry(0.012, 8, 6).translate(0, 0.135, -0.006),
  ];
  headParts = {
    skin: combine(skin),
    whites: combine(whites),
    eyes: combine(eyes),
    hair: combine(hair),
    cap: combine(cap),
  };
  return headParts;
}

let bikeHelmetParts: Record<string, THREE.BufferGeometry> | null = null;
/**
 * A road/trail bicycle helmet in head space: a teardrop foam shell sitting
 * high on the head, vent slots, a short visor, side straps meeting under the
 * chin, and the fit dial at the back. Leaves the face open.
 */
function bikeHelmet() {
  if (bikeHelmetParts) return bikeHelmetParts;
  const A = 0.122,
    B = 0.112,
    C = 0.15,
    Y0 = 0.018,
    Z0 = -0.012;
  const shell = [
    new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
      .scale(A, B, C)
      .translate(0, Y0, Z0),
    // Pointed tail over the back of the head.
    ellipsoid([0.07, 0.05, 0.06], [0, 0.0, -0.13]),
    // Short visor at the brow.
    rounded([0.16, 0.01, 0.05], [0, 0.03, 0.128], 0.004, [-0.3, 0, 0]),
  ];
  // Vent slots set into the shell surface and tipped to follow it.
  const vents: THREE.BufferGeometry[] = [];
  for (const x of [-0.064, -0.022, 0.022, 0.064])
    for (const z of [0.075, 0.005, -0.07]) {
      const u = x / A,
        w = (z - Z0) / C,
        root = Math.sqrt(Math.max(0.05, 1 - u * u - w * w));
      const y = Y0 + B * root;
      const slopeZ = (-B * w) / (C * root),
        slopeX = (-B * u) / (A * root);
      vents.push(
        rounded(
          [0.019, 0.012, Math.abs(x) > 0.05 ? 0.032 : 0.042],
          [x, y - 0.0045, z],
          0.006,
          [-Math.atan(slopeZ), 0, Math.atan(slopeX)],
        ),
      );
    }
  // Fit dial at the back, under the tail.
  vents.push(rounded([0.06, 0.02, 0.018], [0, -0.045, -0.125], 0.007, [0.3, 0, 0]));
  const straps: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const join: Point = [s * 0.098, -0.06, 0.012];
    straps.push(
      bar([s * 0.112, 0.0, 0.055], join, 0.006),
      bar([s * 0.112, 0.0, -0.06], join, 0.006),
      bar(join, [s * 0.04, -0.128, 0.05], 0.006),
      rounded([0.016, 0.02, 0.008], join, 0.003),
    );
  }
  straps.push(rounded([0.05, 0.016, 0.02], [0, -0.132, 0.052], 0.006));
  bikeHelmetParts = {
    shell: combine(shell),
    vents: combine(vents),
    straps: combine(straps),
  };
  return bikeHelmetParts;
}

/** Matte skin, hair and cloth, shared by every rider. */
const matte = new Map<string, THREE.Material>();
export function matteFinish(color: string, roughness = 0.8) {
  const key = `${color}|${roughness}`;
  let m = matte.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 });
    matte.set(key, m);
  }
  return m;
}

function BareHead({ cap, paint }: { cap: boolean; paint: string }) {
  const h = head();
  return (
    <>
      <mesh geometry={h.skin} material={matteFinish("#c49a78", 0.72)} castShadow />
      <mesh geometry={h.whites} material={matteFinish("#efebe4", 0.4)} />
      <mesh geometry={h.eyes} material={matteFinish("#1f1a17", 0.4)} />
      <mesh geometry={h.hair} material={matteFinish("#4a3324", 0.95)} castShadow />
      {cap && <mesh geometry={h.cap} material={matteFinish(paint, 0.85)} castShadow />}
    </>
  );
}

let fullHair: THREE.BufferGeometry | null = null;
/** A full head of hair over the top with a bun at the back (Grandma, Auntie). */
function hairTop() {
  fullHair ??= combine([
    ellipsoid([0.104, 0.075, 0.11], [0, 0.05, -0.01]),
    ellipsoid([0.045, 0.045, 0.045], [0, 0.07, -0.11]),
  ]);
  return fullHair;
}
/** A head with its own hair color and an optional cap (the friends riding along in a car). */
export function PersonHead({ hair, cap, full = false }: { hair: string; cap?: string; full?: boolean }) {
  const h = head();
  return (
    <>
      <mesh geometry={h.skin} material={matteFinish("#c49a78", 0.72)} castShadow />
      <mesh geometry={h.whites} material={matteFinish("#efebe4", 0.4)} />
      <mesh geometry={h.eyes} material={matteFinish("#1f1a17", 0.4)} />
      <mesh geometry={h.hair} material={matteFinish(hair, 0.95)} castShadow />
      {full && !cap && <mesh geometry={hairTop()} material={matteFinish(hair, 0.95)} castShadow />}
      {cap && <mesh geometry={h.cap} material={matteFinish(cap, 0.85)} castShadow />}
    </>
  );
}

let ridingHelmetParts: Record<string, THREE.BufferGeometry> | null = null;
/**
 * An equestrian riding helmet in head space: a low, round velvet shell, a
 * short peak over the eyes, and a harness of straps meeting under the chin.
 */
function ridingHelmet() {
  if (ridingHelmetParts) return ridingHelmetParts;
  const shell = [
    new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)
      .scale(0.112, 0.118, 0.126)
      .translate(0, 0.014, -0.004),
    rounded([0.15, 0.012, 0.06], [0, 0.03, 0.112], 0.005, [-0.28, 0, 0]),
    new THREE.SphereGeometry(0.011, 8, 6).translate(0, 0.133, -0.004),
  ];
  const harness: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const join: Point = [s * 0.097, -0.058, 0.01];
    harness.push(
      bar([s * 0.108, 0.006, 0.05], join, 0.0055),
      bar([s * 0.108, 0.006, -0.055], join, 0.0055),
      bar(join, [s * 0.038, -0.128, 0.05], 0.0055),
    );
  }
  harness.push(
    rounded([0.06, 0.03, 0.03], [0, -0.13, 0.055], 0.01),
    // Band round the back of the head under the shell.
    new THREE.TorusGeometry(0.106, 0.006, 4, 24, Math.PI)
      .rotateX(Math.PI / 2)
      .rotateY(Math.PI)
      .translate(0, -0.01, -0.01),
  );
  ridingHelmetParts = { shell: combine(shell), harness: combine(harness) };
  return ridingHelmetParts;
}

/**
 * Whatever goes on the head, in head space (origin at the head's center):
 * a motocross helmet over everything, or a bare head with a bicycle helmet,
 * a riding helmet or a ball cap.
 */
export function HeadGear({ kind, paint }: { kind: HelmetKind; paint: string }) {
  if (kind === "motocross")
    return (
      <>
        {/* Motocross helmet: shell, chin bar, peak, goggles in the eye port. */}
        <mesh geometry={helmet().shell} material={paintFinish(paint)} castShadow />
        <mesh geometry={helmet().dark} material={finish("dark")} castShadow />
        <mesh geometry={helmet().lens} material={finish("mirror")} />
        <mesh geometry={helmet().strap} material={finish("rubber")} />
      </>
    );
  return (
    <>
      <BareHead cap={kind === "none"} paint="#2f4650" />
      {kind === "bicycle" && (
        <>
          {/* Bicycle helmet: vented foam shell, visor, straps under the chin. */}
          <mesh geometry={bikeHelmet().shell} material={paintFinish(paint)} castShadow />
          <mesh geometry={bikeHelmet().vents} material={finish("dark")} />
          <mesh geometry={bikeHelmet().straps} material={finish("rubber")} />
        </>
      )}
      {kind === "equestrian" && (
        <>
          {/* Riding helmet: velvet shell and peak, harness under the chin. */}
          <mesh geometry={ridingHelmet().shell} material={matteFinish("#1f2735", 0.92)} castShadow />
          <mesh geometry={ridingHelmet().harness} material={finish("rubber")} />
        </>
      )}
    </>
  );
}

// Geometry passed by prop stays cached; child materials retain normal R3F disposal.
const riderCache = new Map<string, Record<string, THREE.BufferGeometry>>();
function buildRider(plain = false): Record<string, THREE.BufferGeometry> {
  const jersey = [torso()],
    pants: THREE.BufferGeometry[] = [],
    boots: THREE.BufferGeometry[] = [],
    trim: THREE.BufferGeometry[] = [],
    pack: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const shoulder: Point = [s * 0.19, 0.8, -0.075],
      elbow: Point = [s * 0.3, 0.67, 0.025],
      wrist: Point = [s * 0.345, 0.6, 0.16],
      knee: Point = [s * 0.29, 0.18, 0.12];
    jersey.push(
      bar(shoulder, elbow, 0.076, 0.065),
      bar(elbow, wrist, 0.064, 0.043),
      ellipsoid([0.067, 0.067, 0.067], elbow),
    );
    pants.push(
      bar([s * 0.11, 0.43, -0.2], knee, 0.106, 0.08),
      bar(knee, [s * 0.34, -0.095, -0.02], 0.08, 0.049),
      ellipsoid([0.082, 0.082, 0.085], knee),
    );
    boots.push(
      rounded([0.115, 0.22, 0.12], [s * 0.34, -0.085, -0.02], 0.026),
      rounded([0.12, 0.085, 0.245], [s * 0.34, -0.19, 0.05], 0.024),
      ellipsoid([0.047, 0.037, 0.062], gloveCenter(wrist)),
    );
    for (let f = 0; f < 4; f++)
      boots.push(
        bar(
          [s * (0.315 + f * 0.014), 0.597, 0.175],
          [s * (0.315 + f * 0.014), 0.578, 0.204],
          0.009,
        ),
      );
    if (!plain) boots.push(rounded([0.11, 0.105, 0.045], [s * 0.29, 0.2, 0.187], 0.014));
    for (let i = 0; i < 3; i++)
      trim.push(
        rounded(
          [0.119, 0.014, 0.012],
          [s * 0.34, -0.14 + i * 0.062, 0.047],
          0.004,
        ),
      );
    trim.push(
      bar([s * 0.11, 0.83, -0.17], [s * 0.12, 0.48, -0.245], 0.013),
      bar([s * 0.17, 0.79, 0.016], [s * 0.11, 0.48, -0.062], 0.013),
    );
    pack.push(rounded([0.08, 0.23, 0.057], [s * 0.11, 0.66, -0.252], 0.023));
  }
  trim.push(
    bar([0, 0.5, -0.065], [0, 0.84, 0.037], 0.006),
    rounded([0.245, 0.032, 0.015], [0, 0.73, 0.048], 0.006),
  );
  // Neck and jacket collar, hips and seat of the pants.
  jersey.push(bar([0, 0.86, -0.05], [0, 0.93, -0.035], 0.055, 0.05));
  trim.push(new THREE.TorusGeometry(0.07, 0.018, 6, 16).rotateX(Math.PI / 2 - 0.15).translate(0, 0.875, -0.05));
  pants.push(ellipsoid([0.18, 0.1, 0.15], [0, 0.42, -0.2]));
  for (const s of [-1, 1]) {
    // Shoulder armor under the jacket, elbow and knee guards over it.
    pack.push(ellipsoid([0.075, 0.05, 0.08], [s * 0.2, 0.83, -0.07]));
    if (!plain) {
      boots.push(ellipsoid([0.06, 0.075, 0.05], [s * 0.3, 0.17, 0.165]));
      boots.push(ellipsoid([0.045, 0.045, 0.045], [s * 0.305, 0.665, 0.02]));
    }
    // Jacket cuffs over the glove gauntlets.
    trim.push(bar([s * 0.335, 0.612, 0.135], [s * 0.342, 0.604, 0.15], 0.05));
  }
  pack.push(
    rounded([0.255, 0.32, 0.095], [0, 0.69, -0.255], 0.037),
    rounded([0.2, 0.1, 0.028], [0, 0.58, -0.31], 0.015),
  );
  // Plain clothes (the horse rider): shirt, jeans and boots, no armor or pack.
  if (plain)
    return { jersey: combine(jersey), pants: combine(pants), boots: combine(boots) };
  return {
    jersey: combine(jersey),
    pants: combine(pants),
    boots: combine(boots),
    trim: combine(trim),
    pack: combine(pack),
  };
}
function gloveCenter(p: Point): Point {
  return [p[0], p[1] - 0.005, p[2] + 0.018];
}
/** Seated adult proportions, bent elbows, boots on footboards and hands around grips. */
export function RiderModel({
  paint = "#ddd8c6",
  helmet: kind = "motocross",
  outfit: clothes = "moto",
}: {
  paint?: string;
  /** What goes on the head; pick it with helmetFor(vehicleType). */
  helmet?: HelmetKind;
  /** Motocross jacket, armor and pack, or a plain shirt, jeans and boots. */
  outfit?: "moto" | "plain";
}) {
  const outfit = useFourWheeler3dStore((s) => s.progress.adventure.outfit);
  const g = useMemo(() => {
    if (!riderCache.has(clothes)) riderCache.set(clothes, buildRider(clothes === "plain"));
    return riderCache.get(clothes)!;
  }, [clothes]);
  const plain = clothes === "plain";
  return (
    <group name="helmeted-trail-rider">
      {!plain && <OutfitText back position={[0, 0.73, -0.317]} width={0.24} />}
      {Object.entries(g).map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          castShadow
          material={
            plain
              ? matteFinish(
                  { jersey: outfit.color, pants: "#3f4b5c", boots: "#5a3b24" }[key] ?? "#555",
                  0.85,
                )
              : key === "jersey"
              ? solidFinish(outfit.color)
              : solidFinish(
                  {
                    pants: "#34403f",
                    boots: "#252a28",
                    trim: "#777b72",
                    pack: "#56604a",
                  }[key] ?? "#555",
                )
          }
        />
      ))}
      <group position={[0, 0.995, -0.025]} rotation={[0.12, 0, 0]}>
        {kind === "motocross" ? (
          <HeadGear kind={kind} paint={paint} />
        ) : (
          <group position={[0, -0.01, 0.005]} rotation={[-0.14, 0, 0]}>
            <HeadGear kind={kind} paint={paint} />
          </group>
        )}
      </group>
    </group>
  );
}
