/**
 * The army uniform: woodland camo combat shirt and pants, a helmet with a
 * camo cover and goggles, a plate carrier vest with magazine pouches, a
 * backpack, gloves and a rifle carried at the ready. Built to fit the game's
 * standing person (components/people/HumanFigure.tsx), so your 49 soldiers
 * and you wear exactly the same kit.
 */

import * as THREE from "three";
import { bar, combine, ellipsoid, rounded } from "../models/modelGeometry";
import { CAMO_COLORS } from "../../lib/armyCamo";

/** Human figure landmarks (HumanFigure.tsx). */
const HIP_Y = 0.94;

let cloth: THREE.MeshStandardMaterial | null = null;
/** Woodland camo fabric: small blobs, matte, in the figure's own space. */
export function camoCloth(): THREE.MeshStandardMaterial {
  if (cloth) return cloth;
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 });
  const colors = CAMO_COLORS.map((c) => new THREE.Color(c));
  m.onBeforeCompile = (shader) => {
    colors.forEach((c, i) => (shader.uniforms[`uC${i}`] = { value: c }));
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vCamoPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvCamoPos = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform vec3 uC3;
varying vec3 vCamoPos;
float cHash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cNoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1,0,0)), f.x), mix(cHash(i + vec3(0,1,0)), cHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(cHash(i + vec3(0,0,1)), cHash(i + vec3(1,0,1)), f.x), mix(cHash(i + vec3(0,1,1)), cHash(i + vec3(1,1,1)), f.x), f.y), f.z); }`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec3 q = vCamoPos * 7.0;
  vec3 camo = uC0;
  camo = mix(camo, uC1, smoothstep(0.42, 0.47, cNoise(q + 3.1)));
  camo = mix(camo, uC2, smoothstep(0.55, 0.6, cNoise(q * 1.3 + 21.0)));
  camo = mix(camo, uC3, smoothstep(0.64, 0.68, cNoise(q * 1.7 + 41.0)));
  diffuseColor.rgb *= camo * 1.15;
}`,
      );
  };
  m.customProgramCacheKey = () => "army-camo-cloth";
  cloth = m;
  return m;
}

const solids = new Map<string, THREE.MeshStandardMaterial>();
export function kitMaterial(color: string, roughness = 0.8, metalness = 0): THREE.MeshStandardMaterial {
  const key = `${color}|${roughness}|${metalness}`;
  let m = solids.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    solids.set(key, m);
  }
  return m;
}

export type GearParts = Record<"camo" | "vest" | "strap" | "black" | "glove" | "goggle", THREE.BufferGeometry>;

let gear: GearParts | null = null;
/** The kit worn over the body (not the arms): helmet, vest, pack, rifle. */
export function soldierGear(): GearParts {
  if (gear) return gear;
  const camo: THREE.BufferGeometry[] = [],
    vest: THREE.BufferGeometry[] = [],
    strap: THREE.BufferGeometry[] = [],
    black: THREE.BufferGeometry[] = [],
    glove: THREE.BufferGeometry[] = [],
    goggle: THREE.BufferGeometry[] = [];
  // Helmet: a rounded shell with a camo cover, a brim lip and a chin strap.
  camo.push(
    new THREE.SphereGeometry(0.135, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)
      .scale(1, 0.85, 1.08)
      .translate(0, 1.69, 0.0),
    new THREE.CylinderGeometry(0.14, 0.145, 0.03, 18).scale(1, 1, 1.1).translate(0, 1.69, 0.0),
  );
  strap.push(new THREE.TorusGeometry(0.1, 0.008, 4, 16, Math.PI).rotateY(Math.PI / 2).translate(0, 1.64, 0.02));
  // Goggles resting on the helmet front, the night vision mount.
  goggle.push(rounded([0.17, 0.05, 0.04], [0, 1.775, 0.12], 0.015));
  black.push(rounded([0.05, 0.05, 0.04], [0, 1.76, 0.145], 0.01));
  // Plate carrier: front and back plates, shoulder straps, cummerbund.
  vest.push(
    rounded([0.33, 0.36, 0.07], [0, HIP_Y + 0.33, 0.135], 0.03),
    rounded([0.33, 0.38, 0.06], [0, HIP_Y + 0.33, -0.13], 0.03),
    new THREE.CylinderGeometry(0.2, 0.2, 0.16, 18, 1, true).scale(1, 1, 0.72).translate(0, HIP_Y + 0.2, 0),
  );
  for (const s of [-1, 1]) vest.push(rounded([0.07, 0.04, 0.3], [s * 0.12, HIP_Y + 0.52, 0], 0.015));
  // Three rifle magazine pouches and a radio pouch.
  for (const x of [-0.09, 0, 0.09]) vest.push(rounded([0.075, 0.12, 0.055], [x, HIP_Y + 0.23, 0.19], 0.012));
  vest.push(rounded([0.07, 0.15, 0.06], [0.17, HIP_Y + 0.33, 0.09], 0.012));
  black.push(bar([0.17, HIP_Y + 0.4, 0.09], [0.17, HIP_Y + 0.58, 0.07], 0.007));
  // Backpack with a rolled mat on top.
  vest.push(rounded([0.3, 0.38, 0.17], [0, HIP_Y + 0.3, -0.24], 0.05));
  camo.push(new THREE.CylinderGeometry(0.06, 0.06, 0.32, 12).rotateZ(Math.PI / 2).translate(0, HIP_Y + 0.53, -0.25));
  // Belt rig.
  strap.push(new THREE.CylinderGeometry(0.175, 0.172, 0.05, 20, 1, true).scale(1, 1, 0.66).translate(0, HIP_Y + 0.02, 0));
  // The rifle, carried at the ready across the chest: stock, receiver,
  // magazine, handguard, barrel and an optic.
  const rifle = new THREE.Group();
  void rifle;
  const r: THREE.BufferGeometry[] = [
    rounded([0.05, 0.08, 0.26], [0, 0, -0.18], 0.015),
    rounded([0.05, 0.07, 0.3], [0, 0.01, 0.08], 0.012),
    rounded([0.035, 0.12, 0.05], [0, -0.07, 0.06], 0.01, [0.25, 0, 0]),
    rounded([0.045, 0.06, 0.25], [0, 0.01, 0.34], 0.012),
    bar([0, 0.01, 0.45], [0, 0.01, 0.62], 0.009),
    rounded([0.035, 0.045, 0.11], [0, 0.07, 0.1], 0.01),
    rounded([0.03, 0.08, 0.04], [0, -0.05, -0.04], 0.01, [0.3, 0, 0]),
  ];
  const tilt = new THREE.Matrix4()
    .makeRotationFromEuler(new THREE.Euler(0.25, -0.35, 0.15))
    .setPosition(-0.04, HIP_Y + 0.3, 0.3);
  for (const g of r) black.push(g.applyMatrix4(tilt));
  // Gloves sit on the hands of the arms; the arm geometry adds them.
  glove.push(ellipsoid([0.045, 0.06, 0.05], [0, 0, 0]));
  gear = {
    camo: combine(camo),
    vest: combine(vest),
    strap: combine(strap),
    black: combine(black),
    glove: combine(glove),
    goggle: combine(goggle),
  };
  return gear;
}

/** Colors of the kit pieces. Coyote vest, black webbing, tan gloves. */
export const GEAR_COLORS = {
  vest: "#7a6c4f",
  strap: "#2c2a24",
  black: "#1c1d1b",
  glove: "#8a7a5c",
  goggle: "#23292b",
  boots: "#8a7357",
} as const;

/** The figure's keys that wear camo fabric instead of a plain color. */
export const UNIFORM_KEYS = new Set(["shirt", "shirtDark", "pants"]);
