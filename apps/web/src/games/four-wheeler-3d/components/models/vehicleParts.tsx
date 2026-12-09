"use client";
/**
 * One merged mesh per finish, drawn with the shared materials.
 *
 * Builders drop geometry into named buckets ("paint", "chrome", "glass"...).
 * `mergeBuckets` bakes each bucket into one geometry (once per ride type, the
 * callers cache it), and `PartMeshes` draws them with the shared finishes from
 * materials.ts, so a lot full of parked rides costs a few draw calls and no
 * new materials.
 */
import { brushedSteel } from "./cybertruckSteel";
import * as THREE from "three";
import { combine } from "./modelGeometry";
import {
  addDirtAttribute,
  finish,
  lampFinish,
  paintFinish,
  solidFinish,
  type FinishKey,
} from "./materials";

export type BucketKey = FinishKey | "paint" | "accent" | "spring" | "steel";
export type Buckets = Record<string, THREE.BufferGeometry[]>;

/** Merge every non-empty bucket. Paint gets the mud-splatter weights. */
export function mergeBuckets(
  buckets: Buckets,
  dirtReach = 0.5,
): Record<string, THREE.BufferGeometry> {
  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [key, list] of Object.entries(buckets)) {
    if (!list.length) continue;
    const merged = combine(list);
    if (key === "paint") addDirtAttribute(merged, dirtReach);
    out[key] = merged;
  }
  return out;
}

/**
 * Fold the many small finishes of one ride into a few vertex-colored meshes,
 * so a parked truck costs a handful of draw calls instead of twenty:
 *   rough   every matte dielectric (plastics, rubber, cloth, frame, gaps)
 *   shiny   every metal (chrome, steel, mirrors, alloy)
 *   smooth  glossy dielectrics (piano black, trim, and when the lights are
 *           not needed, the lamp lenses too)
 * Paint (mud and camo live on it), glass, the farm accent and, when the
 * lights can switch on, the lamp lenses keep their own material.
 */
const ROUGH = new Set(["dark", "gap", "cabin", "headliner", "seat", "frame", "rubber", "spring", "wood", "cushion"]);
const SHINY = new Set(["chrome", "metal", "mirror", "alloy"]);
const SMOOTH = new Set(["gloss", "trim", "red", "amber", "flame", "flameCore"]);
const LIGHTS = new Set(["lamp", "lampOff", "lens"]);
const bucketColor = new THREE.Color();
function colorOf(key: string): THREE.Color {
  if (key === "spring") return bucketColor.set("#c8241c");
  const m = finish(key as FinishKey) as THREE.MeshStandardMaterial;
  return bucketColor.copy(m.color);
}
function tint(g: THREE.BufferGeometry, key: string): THREE.BufferGeometry {
  const n = g.getAttribute("position").count;
  const c = colorOf(key);
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const attr = g.getAttribute(name);
    if (attr) out.setAttribute(name, attr);
  }
  if (!out.getAttribute("uv")) out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  out.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return out;
}
export function collapseBuckets(
  parts: Record<string, THREE.BufferGeometry>,
  keepLights: boolean,
): Record<string, THREE.BufferGeometry> {
  const groups: Record<string, THREE.BufferGeometry[]> = {};
  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [key, g] of Object.entries(parts)) {
    const target = ROUGH.has(key)
      ? "rough"
      : SHINY.has(key)
        ? "shiny"
        : SMOOTH.has(key) || (!keepLights && LIGHTS.has(key) && key !== "lens")
          ? "smooth"
          : null;
    // A clear lamp cover is only worth a draw call when the lamp can light up.
    if (!keepLights && key === "lens") continue;
    if (!target) {
      out[key] = g;
      continue;
    }
    (groups[target] ??= []).push(tint(g, key === "lamp" ? "lampOff" : key));
  }
  for (const [key, list] of Object.entries(groups)) out[key] = list.length === 1 ? list[0] : combine(list);
  return out;
}

let collapsed: Record<"rough" | "shiny" | "smooth", THREE.Material> | null = null;
function collapsedFinish(key: "rough" | "shiny" | "smooth") {
  collapsed ??= {
    rough: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.05 }),
    shiny: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.18, metalness: 0.9 }),
    smooth: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.15, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 }),
  };
  return collapsed[key];
}

/** The material for one bucket. */
export function bucketMaterial(
  key: string,
  opts: {
    paint: string;
    mud?: number;
    lights?: boolean;
    accent?: string;
    tint?: boolean;
  },
): THREE.Material {
  switch (key) {
    case "paint":
      return paintFinish(opts.paint, opts.mud ?? 0);
    case "accent":
      return solidFinish(opts.accent ?? "#f2c230");
    case "spring":
      return solidFinish("#c8241c");
    case "lamp":
      return lampFinish(!!opts.lights);
    case "glass":
      return finish(opts.tint ? "tint" : "glass");
    // The Cybertruck's bare brushed stainless steel (cybertruckSteel.ts).
    case "steel":
      return brushedSteel();
    case "rough":
    case "shiny":
    case "smooth":
      return collapsedFinish(key);
    default:
      return finish(key as FinishKey);
  }
}

/** Draw merged buckets with their shared materials. */
export function PartMeshes({
  parts,
  paint,
  mud = 0,
  lights = false,
  accent,
  tint = false,
  shadows = "all",
}: {
  /** "body": only the paint casts a shadow (parked rides, half the shadow draws). */
  shadows?: "all" | "body";
  parts: Record<string, THREE.BufferGeometry>;
  paint: string;
  mud?: number;
  lights?: boolean;
  accent?: string;
  tint?: boolean;
}) {
  return (
    <>
      {Object.entries(parts).map(([key, geometry]) => (
        <mesh
          key={key}
          geometry={geometry}
          material={bucketMaterial(key, { paint, mud, lights, accent, tint })}
          castShadow={shadows === "all" ? key !== "glass" : key === "paint"}
          receiveShadow={key === "paint" || key === "dark"}
        />
      ))}
    </>
  );
}
