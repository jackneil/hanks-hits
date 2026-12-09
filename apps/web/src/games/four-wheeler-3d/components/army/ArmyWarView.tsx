"use client";

/**
 * WORLD WAR III in the world: it runs the war rules (lib/armyWar.ts) every
 * frame and draws everything in it with a handful of instanced meshes:
 *   - your 49 soldiers (the same people as everywhere in the game, in the
 *     army uniform from components/army/soldierKit.ts) with name tags; the
 *     four special soldiers' names glow red, green, orange and yellow, and
 *     yours glows blue
 *   - the Robot Army: metal robot soldiers with glowing visors and
 *     antennas, robot jeeps, robot tanks, robot helicopters and turrets
 *   - laser bolts and tracers
 *   - the Robot Army's base across the valley
 *
 * Kid-safe: people are only ever knocked out (they kneel, fade, and get back
 * up at the base). Robots spark and fall apart into metal parts.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useGameContext } from "../../lib/gameContext";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { heightAt } from "../../lib/terrain";
import { humanGeometry } from "../people/HumanFigure";
import { materialFor } from "../architecture/materials";
import { bar, combine, rounded } from "../models/modelGeometry";
import {
  addBlast,
  addDebris,
  armyRuntime,
  endWar,
  syncWarHud,
  useArmyHud,
} from "../../lib/armySession";
import {
  claimPrize,
  stepWar,
  PLAYER_RALLY,
  type Member,
  type RobotKind,
} from "../../lib/armyWar";
import { ROBOT_BASE, distanceToArmyBase, TURRET_PADS } from "../../lib/armyBase";
import { SPECIAL_HEX } from "../../lib/armySquad";
import { playArmy } from "../../lib/armyAudio";
import { transact } from "../../lib/transactions";
import { payWarPrize, warPrizeLine } from "../../lib/armyEconomy";
import { parkActive } from "../AdventureRuntime";
import { camoCloth, GEAR_COLORS, kitMaterial, soldierGear } from "./soldierKit";
import { nameTagTexture, puffTexture } from "./armyTextures";

const SQUAD = 49;
const MAX_ROBOTS = 100;

// ---------------------------------------------------------------------------
// Robot geometry
// ---------------------------------------------------------------------------

type Pair = { metal: THREE.BufferGeometry; glow: THREE.BufferGeometry; dark: THREE.BufferGeometry };

function robotSoldier(): Pair & { leg: THREE.BufferGeometry } {
  const metal = [
    rounded([0.62, 0.7, 0.38], [0, 1.35, 0], 0.08),
    rounded([0.42, 0.34, 0.36], [0, 1.9, 0.02], 0.08),
    rounded([0.5, 0.18, 0.32], [0, 0.98, 0], 0.05),
    // Shoulder pads and arms holding a blaster forward.
    rounded([0.22, 0.2, 0.26], [-0.42, 1.62, 0], 0.06),
    rounded([0.22, 0.2, 0.26], [0.42, 1.62, 0], 0.06),
    bar([-0.42, 1.55, 0], [-0.3, 1.25, 0.32], 0.07),
    bar([0.42, 1.55, 0], [0.25, 1.25, 0.35], 0.07),
  ];
  const dark = [
    rounded([0.12, 0.14, 0.75], [0.0, 1.25, 0.5], 0.03),
    bar([0.12, 2.05, -0.05], [0.18, 2.5, -0.1], 0.015),
    rounded([0.3, 0.28, 0.06], [0, 1.4, 0.2], 0.03),
    rounded([0.34, 0.12, 0.3], [0, 1.72, 0], 0.03),
  ];
  const glow = [
    rounded([0.32, 0.08, 0.05], [0, 1.92, 0.2], 0.02),
    new THREE.SphereGeometry(0.035, 8, 6).translate(0.18, 2.52, -0.1),
    rounded([0.06, 0.06, 0.04], [0, 1.4, 0.24], 0.02),
    new THREE.SphereGeometry(0.04, 8, 6).translate(0, 1.25, 0.88),
  ];
  // One leg, hung from the hip at the origin.
  const leg = combine([
    rounded([0.18, 0.5, 0.2], [0, -0.27, 0], 0.05),
    rounded([0.16, 0.45, 0.18], [0, -0.72, 0.02], 0.05),
    rounded([0.22, 0.1, 0.32], [0, -0.95, 0.06], 0.03),
  ]);
  return { metal: combine(metal), dark: combine(dark), glow: combine(glow), leg };
}

function robotJeep(): Pair {
  const metal = [
    rounded([2.2, 0.7, 4.4], [0, 1.0, 0], 0.15),
    rounded([2.0, 0.6, 1.6], [0, 1.6, -0.6], 0.12),
    rounded([0.6, 0.3, 0.9], [0, 2.05, -0.8], 0.06),
  ];
  const dark: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1])
    for (const z of [1.4, -1.4])
      dark.push(new THREE.CylinderGeometry(0.5, 0.5, 0.4, 14).rotateZ(Math.PI / 2).translate(s * 1.1, 0.5, z));
  dark.push(bar([0, 2.1, -0.6], [0, 2.15, 0.6], 0.06));
  const glow = [
    rounded([1.6, 0.1, 0.05], [0, 1.2, 2.22], 0.03),
    new THREE.SphereGeometry(0.08, 8, 6).translate(0, 2.2, -1.2),
  ];
  return { metal: combine(metal), dark: combine(dark), glow: combine(glow) };
}

function robotTank(): Pair {
  const metal = [
    rounded([3.4, 1.0, 6.6], [0, 1.15, 0], 0.15),
    rounded([2.4, 0.8, 2.8], [0, 2.05, -0.3], 0.2),
    bar([0, 2.1, 1.0], [0, 2.15, 4.2], 0.12),
  ];
  const dark: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    dark.push(rounded([0.7, 0.9, 6.8], [s * 1.6, 0.5, 0], 0.2));
    for (let i = 0; i < 5; i++)
      dark.push(new THREE.CylinderGeometry(0.33, 0.33, 0.75, 12).rotateZ(Math.PI / 2).translate(s * 1.6, 0.42, -2.4 + i * 1.2));
  }
  const glow = [
    rounded([1.6, 0.12, 0.05], [0, 2.15, 1.12], 0.03),
    new THREE.SphereGeometry(0.1, 8, 6).translate(0, 4.2, -1.2),
  ];
  dark.push(bar([0, 2.45, -1.2], [0, 4.1, -1.2], 0.03));
  return { metal: combine(metal), dark: combine(dark), glow: combine(glow) };
}

function robotHeli(): Pair {
  const metal = [
    rounded([1.8, 1.8, 4.6], [0, 0, 0.4], 0.6),
    bar([0, 0.2, -1.8], [0, 0.6, -6.2], 0.35, 0.18),
    rounded([0.12, 1.4, 0.9], [0, 1.1, -6.1], 0.05),
  ];
  const dark = [
    new THREE.BoxGeometry(12, 0.06, 0.4).translate(0, 1.2, 0.3),
    new THREE.BoxGeometry(0.4, 0.06, 12).translate(0, 1.2, 0.3),
    rounded([2.8, 0.1, 0.6], [0, -0.4, 0.4], 0.04),
    bar([0, 0.9, 0.3], [0, 1.25, 0.3], 0.12),
  ];
  const glow = [rounded([1.2, 0.3, 0.06], [0, 0.25, 2.62], 0.08)];
  return { metal: combine(metal), dark: combine(dark), glow: combine(glow) };
}

function robotTurret(): Pair {
  const metal = [
    new THREE.CylinderGeometry(1.8, 2.1, 1.2, 10).translate(0, 0.6, 0),
    rounded([1.8, 1.2, 2.0], [0, 1.8, 0], 0.2),
  ];
  const dark = [bar([-0.35, 1.9, 0.5], [-0.35, 1.9, 3.2], 0.1), bar([0.35, 1.9, 0.5], [0.35, 1.9, 3.2], 0.1)];
  const glow = [rounded([1.0, 0.15, 0.05], [0, 2.2, 1.02], 0.03)];
  return { metal: combine(metal), dark: combine(dark), glow: combine(glow) };
}

const robotMetal = () => kitMaterial("#59606a", 0.4, 0.8);
const robotDark = () => kitMaterial("#25282c", 0.5, 0.6);
let robotGlowMat: THREE.MeshStandardMaterial | null = null;
const robotGlow = () =>
  (robotGlowMat ??= new THREE.MeshStandardMaterial({
    color: "#ff3b2f",
    emissive: "#ff2a1a",
    emissiveIntensity: 3,
    toneMapped: false,
  }));

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

export function ArmyWarView() {
  const war = useArmyHud((s) => s.war);
  return war ? <WarScene /> : null;
}

const tmp = new THREE.Object3D();
const color = new THREE.Color();
// Scratch kept between frames (a war draws ~50 soldiers x 15 parts a frame).
const HIP = new THREE.Vector3();
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const BOLT_DIR = new THREE.Vector3();
const LIMB = new THREE.Matrix4();
const ROT = new THREE.Matrix4();
const ROT_Z = new THREE.Matrix4();
const OUT = new THREE.Matrix4();
const GLOVE_AT = new THREE.Matrix4().makeTranslation(0, -0.58, 0.045);
const BASES: THREE.Matrix4[] = [];
const HAS_BASE: boolean[] = [];

/**
 * The robots' shapes, built once for the whole game: every war (and every
 * "Try Again") shares them, so the graphics memory never grows.
 */
let robotGeos: ReturnType<typeof buildRobotGeometry> | null = null;
function buildRobotGeometry() {
  return { soldier: robotSoldier(), jeep: robotJeep(), tank: robotTank(), heli: robotHeli(), turret: robotTurret() };
}
export function warRobotGeometry() {
  return (robotGeos ??= buildRobotGeometry());
}
/** The squad's skin and hair (tinted per soldier), made once. */
let squadTints: { skin: THREE.MeshStandardMaterial; hair: THREE.MeshStandardMaterial } | null = null;
export function squadTintMaterials() {
  return (squadTints ??= {
    skin: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.72 }),
    hair: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 }),
  });
}
/** Only the big soldier parts throw shadows (shadows cost a second draw). */
const SHADOW_PARTS = new Set(["b-shirt", "g-vest", "l-pants"]);
const HAIRS = ["#2b1d14", "#4a3324", "#1b1715", "#6b4a2e", "#a8763e"];

function WarScene() {
  const { playerPos } = useGameContext();
  const { camera } = useThree();
  const robots = warRobotGeometry();
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const bolts = useRef<THREE.InstancedMesh>(null);
  const tagRefs = useRef<(THREE.Sprite | null)[]>([]);
  const haloRefs = useRef<(THREE.Sprite | null)[]>([]);
  const playerTag = useRef<THREE.Sprite>(null);
  const playerHalo = useRef<THREE.Sprite>(null);
  const t = useRef(0);
  const knockedOutAt = useRef<number | null>(null);
  const human = useMemo(() => humanGeometry(), []);
  const gear = useMemo(() => soldierGear(), []);
  const members = armyRuntime.war?.members ?? [];
  const [, force] = useState(0);
  useEffect(() => force((n) => n + 1), []);

  // Soldier part list: [name, geometry, material, kind]
  const parts = useMemo(() => {
    const { skin, hair } = squadTintMaterials();
    const list: { id: string; geo: THREE.BufferGeometry; mat: THREE.Material; limb: "body" | "arm" | "leg" | "glove"; tint?: "skin" | "hair" }[] = [];
    for (const [key, geo] of Object.entries(human.body)) {
      // No cap under the helmet; eyes are too small to see in a battle.
      if (key === "cap" || key === "eyes" || key === "whites") continue;
      const mat =
        key === "shirt" || key === "shirtDark" || key === "pants"
          ? camoCloth()
          : key === "skin"
            ? skin
            : key === "hair"
              ? hair
              : key === "belt"
                ? kitMaterial(GEAR_COLORS.strap, 0.8)
                : materialFor(key === "eyes" ? "paint|#1f1a17|0.4" : key === "whites" ? "paint|#efebe4|0.4" : "paint|#333333|0.8");
      list.push({ id: `b-${key}`, geo, mat, limb: "body", tint: key === "skin" ? "skin" : key === "hair" ? "hair" : undefined });
    }
    list.push({ id: "g-camo", geo: gear.camo, mat: camoCloth(), limb: "body" });
    list.push({ id: "g-vest", geo: gear.vest, mat: kitMaterial(GEAR_COLORS.vest, 0.9), limb: "body" });
    list.push({ id: "g-strap", geo: gear.strap, mat: kitMaterial(GEAR_COLORS.strap, 0.8), limb: "body" });
    list.push({ id: "g-black", geo: gear.black, mat: kitMaterial(GEAR_COLORS.black, 0.5, 0.4), limb: "body" });
    list.push({ id: "g-goggle", geo: gear.goggle, mat: kitMaterial(GEAR_COLORS.goggle, 0.2, 0.3), limb: "body" });
    for (const [key, geo] of Object.entries(human.arm))
      list.push({ id: `a-${key}`, geo, mat: key === "skin" ? skin : camoCloth(), limb: "arm", tint: key === "skin" ? "skin" : undefined });
    list.push({ id: "a-glove", geo: gear.glove, mat: kitMaterial(GEAR_COLORS.glove, 0.9), limb: "glove" });
    for (const [key, geo] of Object.entries(human.leg))
      list.push({
        id: `l-${key}`,
        geo,
        mat: key === "pants" ? camoCloth() : key === "boots" ? kitMaterial(GEAR_COLORS.boots, 0.85) : kitMaterial("#222222", 0.9),
        limb: "leg",
      });
    return list;
  }, [human, gear]);

  const puff = useMemo(() => puffTexture(), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    t.current += dt;
    const w = armyRuntime.war;
    if (!w) return;
    const store = useFourWheeler3dStore.getState();
    const running = store.hasStarted && !store.isPaused && !useAdventureSession.getState().panel;
    const p = playerPos.current;
    // Only simulate while you are anywhere near the fighting.
    const near =
      distanceToArmyBase(p.x, p.z) < 1500 || Math.hypot(p.x - ROBOT_BASE.x, p.z - ROBOT_BASE.z) < 1500;
    if (running && near) {
      const armored = ["vehicle", "boat", "aircraft"].includes(store.mode);
      const fleet = store.progress.adventure.fleet;
      const myTurrets = Object.values(fleet)
        .filter((v) => v.type === "army-aaturret" && TURRET_PADS.some((pad) => Math.hypot(pad.x - v.position.x, pad.z - v.position.z) < 3))
        .map((v) => v.position);
      stepWar(w, dt, { x: p.x, y: p.y, z: p.z, armored }, heightAt, Math.random, myTurrets);
      handleEvents(p);
    }

    // ---- Robots ----
    const kinds: RobotKind[] = ["soldier", "jeep", "tank", "heli", "turret"];
    const counts: Record<string, number> = {};
    for (const k of kinds) counts[k] = 0;
    let legs = 0;
    for (const r of w.robots) {
      if (!r.alive) continue;
      const i = counts[r.kind]++;
      tmp.position.set(r.x, r.y, r.z);
      tmp.rotation.set(0, r.heading, r.kind === "heli" ? Math.sin(t.current + r.id) * 0.08 : 0);
      tmp.scale.setScalar(1);
      tmp.updateMatrix();
      for (const layer of ["metal", "dark", "glow"] as const) refs.current[`${r.kind}-${layer}`]?.setMatrixAt(i, tmp.matrix);
      if (r.kind === "soldier") {
        const swing = Math.sin(t.current * 6 + r.id) * 0.5;
        for (const s of [-1, 1]) {
          const hip = HIP.set(s * 0.15, 0.98, 0).applyAxisAngle(Y_AXIS, r.heading);
          tmp.position.set(r.x + hip.x, r.y + hip.y, r.z + hip.z);
          tmp.rotation.set(s * swing, r.heading, 0, "YXZ");
          tmp.updateMatrix();
          refs.current["soldier-leg"]?.setMatrixAt(legs++, tmp.matrix);
        }
      }
    }
    for (const k of kinds)
      for (const layer of ["metal", "dark", "glow"] as const) {
        const m = refs.current[`${k}-${layer}`];
        if (!m) continue;
        m.count = counts[k];
        m.instanceMatrix.needsUpdate = true;
      }
    const legMesh = refs.current["soldier-leg"];
    if (legMesh) {
      legMesh.count = legs;
      legMesh.instanceMatrix.needsUpdate = true;
    }

    // ---- Your soldiers ----
    // Each soldier's own matrix once per frame (not once per body part),
    // into matrices kept from frame to frame: no garbage mid-battle.
    const squad = w.members.slice(1);
    while (BASES.length < squad.length) BASES.push(new THREE.Matrix4());
    squad.forEach((m, i) => (HAS_BASE[i] = soldierMatrix(m, i, t.current, BASES[i]) !== null));
    const limb = LIMB,
      rot = ROT;
    for (const part of parts) {
      const mesh = refs.current[part.id];
      if (!mesh) continue;
      let n = 0;
      squad.forEach((m, i) => {
        if (!HAS_BASE[i]) return;
        const base = BASES[i];
        if (part.limb === "body") {
          mesh.setMatrixAt(n, base);
          if (part.tint) mesh.setColorAt(n, color.set(part.tint === "skin" ? m.skin : HAIRS[i % HAIRS.length]));
          n++;
          return;
        }
        for (const s of [-1, 1]) {
          const moving = m.moving && !m.ko;
          const swing = moving ? Math.sin(t.current * 7 + i) * 0.55 * s : 0;
          if (part.limb === "leg") {
            const kneel = m.ko ? (s < 0 ? -1.4 : 0.2) : swing;
            limb.makeTranslation(s * 0.095, 0.94, 0).multiply(rot.makeRotationX(kneel));
          } else {
            // Arms hold the rifle at the ready.
            const aim = s > 0 ? -1.05 : -0.95;
            limb
              .makeTranslation(s * 0.205, 1.43, -0.005)
              .multiply(rot.makeRotationX(m.ko ? -0.3 : aim + (m.sinceShot < 0.12 ? -0.08 : 0)))
              .multiply(ROT_Z.makeRotationZ(s * (m.ko ? 0.1 : 0.35)));
            if (part.limb === "glove") limb.multiply(GLOVE_AT);
          }
          mesh.setMatrixAt(n, OUT.multiplyMatrices(base, limb));
          if (part.tint) mesh.setColorAt(n, color.set(m.skin));
          n++;
        }
      });
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // Name tags: plain white, specials glow in their color. Hidden while a
    // scope is up, so no "Vince" floats over the crosshair (QA).
    const cam = camera.position;
    const scoped = useAdventureSession.getState().scope;
    squad.forEach((m, i) => {
      const tag = tagRefs.current[i],
        halo = haloRefs.current[i];
      if (!tag) return;
      const y = heightAt(m.x, m.z) + (m.ko ? 1.7 : 2.35);
      const d = Math.hypot(m.x - cam.x, y - cam.y, m.z - cam.z);
      tag.position.set(m.x, y, m.z);
      tag.visible = !scoped && (m.special ? d < 900 : d < 140);
      const scale = m.special ? Math.max(1, d / 45) : 1;
      tag.scale.set(1.8 * scale, 0.45 * scale, 1);
      if (halo) {
        halo.visible = !scoped && !!m.special && d < 900;
        halo.position.set(m.x, y, m.z);
        const pulse = 1 + Math.sin(t.current * 3 + i) * 0.08;
        halo.scale.set(2.4 * scale * pulse, 0.9 * scale * pulse, 1);
      }
    });
    if (playerTag.current && playerHalo.current) {
      const you = w.members[0];
      const y = p.y + (store.mode === "foot" ? 2.35 : 3.2);
      const d = Math.hypot(p.x - cam.x, y - cam.y, p.z - cam.z);
      const scale = Math.max(1, d / 45);
      playerTag.current.position.set(p.x, y, p.z);
      playerHalo.current.position.set(p.x, y, p.z);
      playerTag.current.scale.set(1.8 * scale, 0.45 * scale, 1);
      playerHalo.current.scale.set(2.4 * scale, 0.9 * scale, 1);
      playerTag.current.visible = playerHalo.current.visible = !you.ko && !scoped;
    }

    // ---- Bolts ----
    if (bolts.current) {
      let n = 0;
      const dir = BOLT_DIR,
        up = Y_AXIS;
      for (const b of w.bolts) {
        if (n >= 160) break;
        const x = b.fx + (b.tx - b.fx) * b.t,
          y = b.fy + (b.ty - b.fy) * b.t,
          z = b.fz + (b.tz - b.fz) * b.t;
        dir.set(b.tx - b.fx, b.ty - b.fy, b.tz - b.fz).normalize();
        tmp.position.set(x, y, z);
        tmp.quaternion.setFromUnitVectors(up, dir);
        tmp.scale.set(b.team === "robot" ? 0.09 : 0.04, b.team === "robot" ? 2.4 : 1.6, b.team === "robot" ? 0.09 : 0.04);
        tmp.updateMatrix();
        bolts.current.setMatrixAt(n, tmp.matrix);
        bolts.current.setColorAt(n, color.set(b.team === "robot" ? "#ff3020" : b.team === "defense" ? "#ffb040" : "#ffe08a"));
        n++;
      }
      bolts.current.count = n;
      bolts.current.instanceMatrix.needsUpdate = true;
      if (bolts.current.instanceColor) bolts.current.instanceColor.needsUpdate = true;
    }

    // The screen fade while you are knocked out.
    armyRuntime.koFade = w.members[0].ko ? Math.min(1, armyRuntime.koFade + dt * 2) : Math.max(0, armyRuntime.koFade - dt * 2);
    if (w.members[0].ko && knockedOutAt.current === null) knockedOutAt.current = t.current;
    if (!w.members[0].ko) knockedOutAt.current = null;
  });

  return (
    <group name="world-war-3">
      <RobotBase />
      {(Object.keys(robots) as RobotKind[]).map((kind) =>
        (["metal", "dark", "glow"] as const).map((layer) => (
          <instancedMesh
            key={`${kind}-${layer}`}
            ref={(m) => {
              refs.current[`${kind}-${layer}`] = m;
              if (m) m.count = 0;
            }}
            args={[robots[kind][layer], layer === "metal" ? robotMetal() : layer === "dark" ? robotDark() : robotGlow(), kind === "soldier" ? MAX_ROBOTS : 24]}
            castShadow={layer === "metal"}
            frustumCulled={false}
          />
        )),
      )}
      <instancedMesh
        ref={(m) => {
          refs.current["soldier-leg"] = m;
          if (m) m.count = 0;
        }}
        args={[robots.soldier.leg, robotDark(), MAX_ROBOTS * 2]}
        castShadow
        frustumCulled={false}
      />
      {parts.map((part) => (
        <instancedMesh
          key={part.id}
          ref={(m) => {
            refs.current[part.id] = m;
            if (m) m.count = 0;
          }}
          args={[part.geo, part.mat, part.limb === "body" ? SQUAD : SQUAD * 2]}
          castShadow={SHADOW_PARTS.has(part.id)}
          frustumCulled={false}
        />
      ))}
      <instancedMesh ref={bolts} args={[undefined, undefined, 160]} frustumCulled={false}>
        <cylinderGeometry args={[1, 1, 1, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      {members.slice(1).map((m, i) => (
        <group key={m.id}>
          {m.special && (
            <sprite ref={(s) => { haloRefs.current[i] = s; }} renderOrder={9}>
              <spriteMaterial
                map={puff}
                color={SPECIAL_HEX[m.special]}
                transparent
                opacity={0.55}
                depthTest={false}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </sprite>
          )}
          <sprite ref={(s) => { tagRefs.current[i] = s; }} renderOrder={10}>
            <spriteMaterial
              map={nameTagTexture(m.name, m.special ? SPECIAL_HEX[m.special] : null)}
              transparent
              depthTest={!m.special}
              depthWrite={false}
            />
          </sprite>
        </group>
      ))}
      {members[0] && (
        <>
          <sprite ref={playerHalo} renderOrder={9}>
            <spriteMaterial map={puff} color={SPECIAL_HEX.blue} transparent opacity={0.55} depthTest={false} depthWrite={false} blending={THREE.AdditiveBlending} />
          </sprite>
          <sprite ref={playerTag} renderOrder={10}>
            <spriteMaterial map={nameTagTexture(members[0].name, SPECIAL_HEX.blue)} transparent depthTest={false} depthWrite={false} />
          </sprite>
        </>
      )}
    </group>
  );
}

/** A soldier's body transform (standing, walking, kneeling, or fading). */
function soldierMatrix(m: Member, i: number, time: number, out: THREE.Matrix4): THREE.Matrix4 | null {
  let sink = 0,
    lean = 0,
    shrink = 1;
  if (m.ko) {
    // Kneel down, then fade away (sink and shrink) before getting up at base.
    sink = 0.42;
    lean = 0.35;
    if (m.koTimer < 2) shrink = Math.max(0.001, m.koTimer / 2);
  }
  if (shrink <= 0.001) return null;
  const g = heightAt(m.x, m.z);
  const bob = m.moving ? Math.abs(Math.sin(time * 7 + i)) * 0.04 : 0;
  tmp.position.set(m.x, g - sink + bob - (1 - shrink) * 1.2, m.z);
  tmp.rotation.set(lean, m.heading, 0, "YXZ");
  tmp.scale.set(m.build * shrink, m.height * shrink, m.build * shrink);
  tmp.updateMatrix();
  return out.copy(tmp.matrix);
}

/** What the war's events do in the world and on screen. */
function handleEvents(p: THREE.Vector3) {
  const w = armyRuntime.war;
  if (!w) return;
  const store = useFourWheeler3dStore.getState();
  for (const e of w.events) {
    switch (e.type) {
      case "robotDown": {
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        const big = e.kind !== "soldier";
        addBlast({ x: e.x, y: e.y + (big ? 1.5 : 1.2), z: e.z, size: big ? 7 : 2.5, kind: big ? "fire" : "spark" });
        addBlast({ x: e.x, y: e.y + 1.5, z: e.z, size: big ? 8 : 3, kind: "dirt" });
        // Robots fall apart into metal parts.
        addDebris(e.x, e.y + 1, e.z, big ? 18 : 9, big ? 9 : 5, 1);
        playArmy(big ? "explosion" : "spark", d);
        if (!big) playArmy("clank", d);
        break;
      }
      case "robotHit":
        if (Math.random() < 0.4) addBlast({ x: e.x, y: e.y + 1.4, z: e.z, size: 0.9, kind: "spark" });
        break;
      case "wave":
        playArmy("siren");
        syncWarHud(`Wave ${e.wave} of the Robot Army is coming across the valley!`);
        break;
      case "memberKO":
        syncWarHud(`${e.name} was knocked out! They will be back at the base soon.`);
        break;
      case "playerHit":
        playArmy("laser");
        store.setHint(e.hitsLeft > 0 ? `You got hit! ${e.hitsLeft} more ${e.hitsLeft === 1 ? "hit" : "hits"} and you're knocked out.` : "");
        break;
      case "playerBlocked":
        playArmy("clank", 0);
        break;
      case "playerKO": {
        playArmy("ko");
        // Hop out of whatever you were in; it stays parked right there.
        if (["vehicle", "boat", "aircraft"].includes(store.mode)) parkActive();
        store.setHint("You were knocked out! Hang on, you'll be back at your base in a moment.");
        syncWarHud("You were knocked out! Back to base...");
        break;
      }
      case "playerUp": {
        const y = heightAt(PLAYER_RALLY.x, PLAYER_RALLY.z) + 0.1;
        store.setMode("foot");
        useAdventureSession.getState().relocate({ x: PLAYER_RALLY.x, y, z: PLAYER_RALLY.z }, Math.PI / 2);
        // The stuck hints say "your 3 blue dots refilled" (lib/armyHints.ts).
        armyRuntime.respawnedAt = performance.now();
        syncWarHud("You're back in the fight!");
        break;
      }
      case "won": {
        playArmy("victory");
        if (claimPrize(w)) {
          let paid = 0;
          transact((pr) => {
            const r = payWarPrize(pr);
            paid = r.paid;
            return r;
          });
          useArmyHud.getState().set({ prizeAmount: paid });
        }
        syncWarHud(`You beat the Robot Army! ${warPrizeLine(useArmyHud.getState().prizeAmount)}`);
        break;
      }
      case "lost":
        syncWarHud("The Robot Army won this time.");
        break;
    }
  }
  w.events.length = 0;
}

/** The Robot Army's base across the valley: dark metal, red lights. */
function RobotBase() {
  const y = useMemo(() => heightAt(ROBOT_BASE.x, ROBOT_BASE.z), []);
  const h = ROBOT_BASE.half;
  const geo = robotBaseGeometry();
  return (
    <group position={[ROBOT_BASE.x, y, ROBOT_BASE.z]}>
      <mesh geometry={geo.metal} material={robotMetal()} castShadow receiveShadow />
      <mesh geometry={geo.dark} material={robotDark()} castShadow />
      <mesh geometry={geo.glow} material={robotGlow()} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} receiveShadow>
        <circleGeometry args={[h, 40]} />
        <meshStandardMaterial color="#3b3d3e" roughness={0.9} />
      </mesh>
      <pointLight position={[0, 16, -14]} color="#ff3020" intensity={60} distance={80} />
    </group>
  );
}

/** The robot base's buildings, fence and lights: built once, shared by every war. */
let robotBaseGeo: { metal: THREE.BufferGeometry; dark: THREE.BufferGeometry; glow: THREE.BufferGeometry } | null = null;
export function robotBaseGeometry() {
  if (robotBaseGeo) return robotBaseGeo;
  const h = ROBOT_BASE.half;
  {
    const metal: THREE.BufferGeometry[] = [
      rounded([40, 14, 26], [0, 7, -30], 0.5), // the robot factory
      rounded([16, 8, 16], [-38, 4, 20], 0.4),
      rounded([16, 8, 16], [38, 4, 20], 0.4),
    ];
    for (const s of [-1, 1]) metal.push(new THREE.CylinderGeometry(3, 4, 22, 8).translate(s * 28, 11, -45));
    const dark: THREE.BufferGeometry[] = [rounded([24, 0.6, 10], [0, 14.3, -30], 0.2), rounded([12, 9, 0.5], [0, 4.5, -16.8], 0.1)];
    // Spiky fence posts around the edge.
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      dark.push(new THREE.ConeGeometry(0.35, 4, 5).translate(Math.cos(a) * h, 2, Math.sin(a) * h));
    }
    const glow: THREE.BufferGeometry[] = [rounded([30, 0.5, 0.3], [0, 11, -16.8], 0.1)];
    for (const s of [-1, 1]) glow.push(new THREE.SphereGeometry(1, 10, 8).translate(s * 28, 22.6, -45));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      glow.push(new THREE.SphereGeometry(0.3, 8, 6).translate(Math.cos(a) * h, 4.2, Math.sin(a) * h));
    }
    robotBaseGeo = { metal: combine(metal), dark: combine(dark), glow: combine(glow) };
    return robotBaseGeo;
  }
}

/** End the war the moment the player leaves the game (nothing is saved). */
export function useEndWarOnUnmount() {
  useEffect(() => () => endWar(), []);
}
