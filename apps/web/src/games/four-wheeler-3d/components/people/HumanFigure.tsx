"use client";

import type { ReactNode } from "react";
import * as THREE from "three";
import { materialFor } from "../architecture/materials";
import { bar, combine, ellipsoid, rounded } from "../models/modelGeometry";
import {
  camoCloth,
  GEAR_COLORS,
  kitMaterial,
  soldierGear,
  UNIFORM_KEYS,
} from "../army/soldierKit";

/**
 * A standing adult (about 1.78 m) with believable proportions: head and neck,
 * a tapered torso with collar, placket, pockets and belt, sleeved upper arms,
 * bare forearms and hands with thumbs, jeans and work boots, and a ball cap.
 * Geometry is built once and shared by every person; colours are per figure.
 * Arms pivot at the shoulder and legs at the hip so walk cycles can swing
 * them (limb indices: 0/1 arms, 2/3 legs; left then right).
 */
type Parts = Record<string, THREE.BufferGeometry>;
type Part = Parts;
type Set = { body: Parts; arm: Parts; leg: Parts };

const HIP_Y = 0.94;
const SHOULDER_Y = 1.43;
const SHOULDER_X = 0.205;
const HIP_X = 0.095;

function merge(groups: Record<string, THREE.BufferGeometry[]>): Parts {
  return Object.fromEntries(
    Object.entries(groups)
      .filter(([, list]) => list.length)
      .map(([key, list]) => [key, combine(list)]),
  );
}

function torso() {
  // Lathe profile from belt to collar: narrow waist, fuller chest, sloped shoulders.
  const profile = [
    [0.0, 0.0],
    [0.16, 0.0],
    [0.165, 0.08],
    [0.172, 0.2],
    [0.19, 0.33],
    [0.2, 0.42],
    [0.185, 0.47],
    [0.12, 0.52],
    [0.06, 0.53],
    [0.0, 0.53],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(profile, 24)
    .scale(1, 1, 0.62)
    .translate(0, HIP_Y + 0.02, 0);
}

function build(): Set {
  const body: Record<string, THREE.BufferGeometry[]> = {
    shirt: [],
    shirtDark: [],
    skin: [],
    hair: [],
    cap: [],
    eyes: [],
    whites: [],
    pants: [],
    belt: [],
  };
  body.shirt.push(torso());
  // Collar, button placket, two chest pockets and the shirt tail fold.
  body.shirtDark.push(
    new THREE.TorusGeometry(0.075, 0.018, 6, 18)
      .scale(1, 1, 0.9)
      .rotateX(Math.PI / 2)
      .translate(0, HIP_Y + 0.53, 0.0),
    rounded([0.035, 0.42, 0.012], [0, HIP_Y + 0.27, 0.118], 0.006),
    rounded([0.085, 0.09, 0.012], [-0.08, HIP_Y + 0.37, 0.115], 0.008),
    rounded([0.085, 0.09, 0.012], [0.08, HIP_Y + 0.37, 0.115], 0.008),
  );
  for (const y of [0.16, 0.25])
    body.shirtDark.push(
      new THREE.TorusGeometry(0.168, 0.004, 4, 28, Math.PI * 0.7)
        .rotateX(Math.PI / 2)
        .rotateY(Math.PI * 0.15)
        .scale(1, 1, 0.64)
        .translate(0, HIP_Y + y, 0),
    );
  body.belt.push(
    new THREE.CylinderGeometry(0.168, 0.165, 0.045, 24, 1, true)
      .scale(1, 1, 0.63)
      .translate(0, HIP_Y + 0.02, 0),
    rounded([0.06, 0.045, 0.02], [0, HIP_Y + 0.02, 0.105], 0.006),
  );
  // Hips and seat in the trouser color.
  body.pants.push(ellipsoid([0.165, 0.11, 0.11], [0, HIP_Y - 0.02, -0.005]));
  // Neck, head, jaw, ears and a nose.
  body.skin.push(
    bar([0, HIP_Y + 0.5, 0], [0, HIP_Y + 0.62, 0.01], 0.052, 0.048),
    ellipsoid([0.096, 0.118, 0.108], [0, 1.66, 0.012]),
    ellipsoid([0.078, 0.06, 0.085], [0, 1.6, 0.028]),
    ellipsoid([0.018, 0.032, 0.014], [-0.096, 1.655, 0.0]),
    ellipsoid([0.018, 0.032, 0.014], [0.096, 1.655, 0.0]),
    new THREE.ConeGeometry(0.016, 0.045, 8)
      .rotateX(Math.PI / 2 - 0.35)
      .translate(0, 1.645, 0.118),
  );
  // Eyes (whites and irises), brows, and a short mouth line.
  for (const s of [-1, 1]) {
    body.whites.push(ellipsoid([0.016, 0.009, 0.006], [s * 0.036, 1.672, 0.1]));
    body.eyes.push(
      ellipsoid([0.0075, 0.0075, 0.004], [s * 0.036, 1.672, 0.106]),
      rounded([0.034, 0.008, 0.008], [s * 0.037, 1.692, 0.1], 0.003, [0, 0, -s * 0.1]),
    );
  }
  body.eyes.push(rounded([0.035, 0.005, 0.006], [0, 1.6, 0.108], 0.002));
  // Hair showing below the cap at the back and sides.
  body.hair.push(
    ellipsoid([0.1, 0.075, 0.1], [0, 1.68, -0.012]),
    ellipsoid([0.02, 0.04, 0.03], [-0.088, 1.68, 0.03]),
    ellipsoid([0.02, 0.04, 0.03], [0.088, 1.68, 0.03]),
  );
  // Ball cap: six-panel crown, curved brim, top button.
  body.cap.push(
    new THREE.SphereGeometry(0.106, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)
      .scale(1, 0.78, 1.04)
      .translate(0, 1.71, 0.006),
    new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)
      .scale(0.82, 1, 0.95)
      .rotateX(0.12)
      .translate(0, 1.712, 0.07),
    new THREE.SphereGeometry(0.012, 8, 6).translate(0, 1.795, 0.006),
  );
  const arm: Record<string, THREE.BufferGeometry[]> = { shirt: [], skin: [], shirtDark: [] };
  // Built hanging from the shoulder pivot at the origin.
  arm.shirt.push(
    ellipsoid([0.065, 0.06, 0.065], [0, -0.01, 0]),
    bar([0, -0.02, 0], [0, -0.27, 0.01], 0.058, 0.05),
  );
  arm.shirtDark.push(
    new THREE.TorusGeometry(0.05, 0.008, 4, 14).rotateX(Math.PI / 2).translate(0, -0.27, 0.01),
  );
  arm.skin.push(
    bar([0, -0.27, 0.01], [0, -0.52, 0.04], 0.044, 0.034),
    rounded([0.04, 0.095, 0.075], [0, -0.58, 0.045], 0.018),
    bar([0, -0.55, 0.07], [0, -0.6, 0.095], 0.012, 0.01),
  );
  const leg: Record<string, THREE.BufferGeometry[]> = { pants: [], boots: [], soles: [] };
  leg.pants.push(
    bar([0, 0, 0], [0, -0.45, 0.01], 0.078, 0.062),
    bar([0, -0.45, 0.01], [0, -0.82, -0.005], 0.06, 0.062),
  );
  leg.boots.push(
    bar([0, -0.8, -0.005], [0, -0.9, -0.005], 0.058, 0.06),
    rounded([0.105, 0.085, 0.26], [0, -0.89, 0.045], 0.035),
  );
  leg.soles.push(rounded([0.11, 0.025, 0.275], [0, -0.93, 0.045], 0.01));
  return { body: merge(body), arm: merge(arm), leg: merge(leg) };
}

let cached: Set | null = null;
export function humanGeometry() {
  cached ??= build();
  return cached;
}

export type Outfit = {
  shirt?: string;
  pants?: string;
  cap?: string;
  skin?: string;
  hair?: string;
};

function keysFor(o: Outfit): Record<string, string> {
  return {
    shirt: `paint|${o.shirt ?? "#476373"}|0.95`,
    shirtDark: `paint|${shade(o.shirt ?? "#476373")}|0.95`,
    skin: `paint|${o.skin ?? "#c49a78"}|0.72`,
    hair: `paint|${o.hair ?? "#4a3324"}|0.95`,
    cap: `paint|${o.cap ?? "#2f4650"}|0.85`,
    eyes: "paint|#1f1a17|0.4",
    whites: "paint|#efebe4|0.4",
    pants: `paint|${o.pants ?? "#3f4b5c"}|0.95`,
    belt: "paint|#3b2a1f|0.6",
    boots: "paint|#6b4a2e|0.75",
    soles: "paint|#222222|0.9",
  };
}

/** A darker tone of the shirt for seams, collar and pockets. */
function shade(hex: string) {
  const c = new THREE.Color(hex).multiplyScalar(0.72);
  return `#${c.getHexString()}`;
}

function Meshes({
  parts,
  keys,
  uniform = false,
}: {
  parts: Part;
  keys: Record<string, string>;
  uniform?: boolean;
}) {
  return (
    <>
      {Object.entries(parts).map(([key, geometry]) =>
        uniform && key === "cap" ? null : (
          <mesh
            key={key}
            geometry={geometry}
            material={
              uniform && UNIFORM_KEYS.has(key)
                ? camoCloth()
                : uniform && key === "boots"
                  ? kitMaterial(GEAR_COLORS.boots, 0.85)
                  : materialFor(keys[key])
            }
            castShadow
            dispose={null}
          />
        ),
      )}
    </>
  );
}

/** The army kit over the body: helmet, vest, pack, rifle (army/soldierKit). */
function UniformGear() {
  const g = soldierGear();
  return (
    <>
      <mesh geometry={g.camo} material={camoCloth()} castShadow dispose={null} />
      <mesh geometry={g.vest} material={kitMaterial(GEAR_COLORS.vest, 0.9)} castShadow dispose={null} />
      <mesh geometry={g.strap} material={kitMaterial(GEAR_COLORS.strap, 0.8)} dispose={null} />
      <mesh geometry={g.black} material={kitMaterial(GEAR_COLORS.black, 0.5, 0.4)} castShadow dispose={null} />
      <mesh geometry={g.goggle} material={kitMaterial(GEAR_COLORS.goggle, 0.2, 0.3)} dispose={null} />
    </>
  );
}

export function HumanFigure({
  outfit = {},
  bindLimb,
  rightHand,
  uniform = false,
}: {
  /** Wear the army uniform (Army Base and World War III). */
  uniform?: boolean;
  outfit?: Outfit;
  bindLimb?: (index: number, group: THREE.Group | null) => void;
  /** Anything held in the right hand (rides along with the arm swing). */
  rightHand?: ReactNode;
}) {
  const g = humanGeometry(),
    keys = keysFor(outfit);
  return (
    <group name="person">
      <Meshes parts={g.body} keys={keys} uniform={uniform} />
      {uniform && <UniformGear />}
      {[-1, 1].map((s, i) => (
        <group key={s}>
          <group
            ref={(el) => bindLimb?.(i, el)}
            position={[s * SHOULDER_X, SHOULDER_Y, -0.005]}
            rotation={[0, 0, s * 0.06]}
          >
            <Meshes parts={g.arm} keys={keys} uniform={uniform} />
            {uniform && (
              <mesh
                geometry={soldierGear().glove}
                material={kitMaterial(GEAR_COLORS.glove, 0.9)}
                position={[0, -0.58, 0.045]}
                dispose={null}
              />
            )}
            {s === 1 && rightHand && (
              <group position={[0, -0.62, 0.05]}>{rightHand}</group>
            )}
          </group>
          <group
            ref={(el) => bindLimb?.(i + 2, el)}
            position={[s * HIP_X, HIP_Y, 0]}
          >
            <Meshes parts={g.leg} keys={keys} uniform={uniform} />
          </group>
        </group>
      ))}
    </group>
  );
}

/** Chest and back heights for printed shirt text on a HumanFigure. */
export const CHEST = { y: 1.3, front: 0.125 };
