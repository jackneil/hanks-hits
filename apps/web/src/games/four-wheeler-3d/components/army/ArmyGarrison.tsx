"use client";

/**
 * The soldiers living on the army base (lib/armyGarrison.ts): 80 people in
 * woodland camo doing their jobs, plus the four gate guards. Drawn with one
 * instanced mesh per body part (about 30 draws for everyone), only while the
 * base is mounted (within about 420 m), and hidden during a war (then only
 * your 50 fight, drawn by ArmyWarView). Name tags show only up close.
 *
 * The guards stand alert at the closed gate; once the base is yours they
 * wave you through.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useGameContext } from "../../lib/gameContext";
import { heightAt } from "../../lib/terrain";
import { humanGeometry } from "../people/HumanFigure";
import { materialFor } from "../architecture/materials";
import { camoCloth, GEAR_COLORS, kitMaterial, soldierGear } from "./soldierKit";
import { nameTagTexture } from "./armyTextures";
import { createGarrison, stepGarrison, type GarrisonSoldier } from "../../lib/armyGarrison";
import { useArmyHud } from "../../lib/armySession";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { ARMY_BASE } from "../../lib/armyBase";

const HAIRS = ["#2b1d14", "#4a3324", "#1b1715", "#6b4a2e", "#a8763e"];
/** Only the big parts throw shadows. */
const SHADOW_PARTS = new Set(["b-shirt", "g-vest", "l-pants"]);
const TAG_RANGE = 18;

type Part = {
  id: string;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  limb: "body" | "arm" | "leg" | "glove";
  tint?: "skin" | "hair";
};

function buildParts(): Part[] {
  const human = humanGeometry(),
    gear = soldierGear();
  const skin = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.72 });
  const hair = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95 });
  const list: Part[] = [];
  for (const [key, geo] of Object.entries(human.body)) {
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
              : materialFor("paint|#333333|0.8");
    list.push({ id: `b-${key}`, geo, mat, limb: "body", tint: key === "skin" ? "skin" : key === "hair" ? "hair" : undefined });
  }
  list.push({ id: "g-camo", geo: gear.camo, mat: camoCloth(), limb: "body" });
  list.push({ id: "g-vest", geo: gear.vest, mat: kitMaterial(GEAR_COLORS.vest, 0.9), limb: "body" });
  list.push({ id: "g-strap", geo: gear.strap, mat: kitMaterial(GEAR_COLORS.strap, 0.8), limb: "body" });
  list.push({ id: "g-black", geo: gear.black, mat: kitMaterial(GEAR_COLORS.black, 0.5, 0.4), limb: "body" });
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
}

const tmp = new THREE.Object3D();
const color = new THREE.Color();
const base = new THREE.Matrix4(),
  limb = new THREE.Matrix4(),
  rot = new THREE.Matrix4(),
  extra = new THREE.Matrix4();

export function ArmyGarrison() {
  const war = useArmyHud((s) => s.war);
  return war ? null : <Garrison />;
}

function Garrison() {
  const { playerPos } = useGameContext();
  const { camera } = useThree();
  const owned = useFourWheeler3dStore((s) => s.progress.adventure.armyBaseOwned === true);
  const people = useMemo(() => createGarrison(), []);
  const parts = useMemo(() => buildParts(), []);
  // The body and gear geometry is cached and shared (HumanFigure, the war
  // squad): only this mount's own skin and hair materials are let go.
  useEffect(() => () => new Set(parts.filter((p) => p.tint).map((p) => p.mat)).forEach((m) => m.dispose()), [parts]);
  const refs = useRef<Record<string, THREE.InstancedMesh | null>>({});
  const tags = useRef<(THREE.Sprite | null)[]>([]);
  const t = useRef(0);
  const ground = useMemo(() => heightAt(ARMY_BASE.x, ARMY_BASE.z), []);

  // One body, two arm and two leg matrices per soldier, worked out once a
  // frame and shared by every body part (about 30 instanced meshes).
  const mats = useMemo(
    () => ({
      body: people.map(() => new THREE.Matrix4()),
      arm: people.flatMap(() => [new THREE.Matrix4(), new THREE.Matrix4()]),
      glove: people.flatMap(() => [new THREE.Matrix4(), new THREE.Matrix4()]),
      leg: people.flatMap(() => [new THREE.Matrix4(), new THREE.Matrix4()]),
    }),
    [people],
  );
  const frame = useRef(0);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    t.current += dt;
    // Half rate is plenty for people walking about (and halves the cost).
    if (frame.current++ % 2) return;
    const time = t.current;
    stepGarrison(people, time);
    const p = playerPos.current;
    people.forEach((s, i) => {
      bodyMatrix(s, i, time, ground, mats.body[i]);
      for (const [k, side] of [
        [0, -1],
        [1, 1],
      ] as const) {
        limbMatrix(s, i, side, "arm", time, owned, p);
        mats.arm[i * 2 + k].multiplyMatrices(mats.body[i], limb);
        limbMatrix(s, i, side, "glove", time, owned, p);
        mats.glove[i * 2 + k].multiplyMatrices(mats.body[i], limb);
        limbMatrix(s, i, side, "leg", time, owned, p);
        mats.leg[i * 2 + k].multiplyMatrices(mats.body[i], limb);
      }
    });
    for (const part of parts) {
      const mesh = refs.current[part.id];
      if (!mesh) continue;
      const list = part.limb === "body" ? mats.body : mats[part.limb];
      for (let n = 0; n < list.length; n++) {
        mesh.setMatrixAt(n, list[n]);
        if (part.tint && !mesh.userData.tinted) {
          const s = people[part.limb === "body" ? n : n >> 1];
          mesh.setColorAt(n, color.set(part.tint === "hair" ? HAIRS[n % HAIRS.length] : s.skin));
        }
      }
      if (part.tint && !mesh.userData.tinted && mesh.instanceColor) {
        mesh.instanceColor.needsUpdate = true;
        mesh.userData.tinted = true;
      }
      mesh.count = list.length;
      mesh.instanceMatrix.needsUpdate = true;
    }
    // Name tags, only up close, and never over a raised scope (QA).
    const cam = camera.position;
    const scoped = useAdventureSession.getState().scope;
    people.forEach((s, i) => {
      const tag = tags.current[i];
      if (!tag) return;
      const near = !scoped && Math.abs(s.x - cam.x) < TAG_RANGE && Math.abs(s.z - cam.z) < TAG_RANGE;
      tag.visible = near;
      if (!near) return;
      const y = (s.home.y ? ground + s.home.y : heightAt(s.x, s.z)) + (s.job === "work" ? 1.7 : 2.3);
      tag.position.set(s.x, y, s.z);
    });
  });

  return (
    <group name="army-garrison">
      {parts.map((part) => (
        <instancedMesh
          key={part.id}
          ref={(m) => {
            refs.current[part.id] = m;
            if (m) m.count = 0;
          }}
          args={[part.geo, part.mat, part.limb === "body" ? people.length : people.length * 2]}
          castShadow={SHADOW_PARTS.has(part.id)}
          frustumCulled={false}
        />
      ))}
      {people.map((s, i) => (
        <sprite key={s.name} ref={(sp) => { tags.current[i] = sp; }} scale={[1.6, 0.4, 1]} visible={false}>
          <spriteMaterial map={nameTagTexture(s.name, null)} transparent depthWrite={false} />
        </sprite>
      ))}
    </group>
  );
}

function bodyMatrix(s: GarrisonSoldier, i: number, time: number, floor: number, into: THREE.Matrix4) {
  const g = s.home.y ? floor + s.home.y : heightAt(s.x, s.z);
  const speed = s.job === "jog" ? 9 : 6;
  const bob = s.moving ? Math.abs(Math.sin(time * speed + i)) * (s.job === "jog" ? 0.06 : 0.03) : 0;
  const kneel = s.job === "work" ? 0.42 : 0;
  // Talkers turn a little now and then; tower guards scan slowly.
  const look =
    s.job === "talk"
      ? Math.sin(time * 0.4 + i) * 0.35
      : s.job === "tower" || s.job === "guard"
        ? Math.sin(time * 0.25 + i * 1.7) * 0.6
        : 0;
  tmp.position.set(s.x, g - kneel + bob, s.z);
  tmp.rotation.set(s.job === "jog" ? 0.12 : s.job === "work" ? 0.3 : 0, s.heading + look, 0, "YXZ");
  tmp.scale.set(s.build, s.height, s.build);
  tmp.updateMatrix();
  into.copy(tmp.matrix);
}

function limbMatrix(
  s: GarrisonSoldier,
  i: number,
  side: number,
  kind: "arm" | "leg" | "glove" | "body",
  time: number,
  owned: boolean,
  player: THREE.Vector3,
) {
  const rate = s.job === "jog" ? 9 : 6;
  const swing = s.moving ? Math.sin(time * rate + i) * (s.job === "jog" ? 0.8 : 0.5) * side : 0;
  if (kind === "leg") {
    const bend = s.job === "work" ? (side < 0 ? -1.4 : 0.2) : swing;
    limb.makeTranslation(side * 0.095, 0.94, 0).multiply(rot.makeRotationX(bend));
    return;
  }
  // Arms: rifles at the ready for guards, towers, the range and the march;
  // swinging for joggers; relaxed for talkers and mechanics.
  let ax = -0.15,
    az = side * 0.12;
  if (s.job === "jog") ax = -swing - 0.4;
  else if (s.job === "work") ax = -1.0 + Math.sin(time * 5 + i) * 0.25 * (side > 0 ? 1 : 0);
  else if (s.job === "talk") ax = side > 0 && Math.sin(time * 0.9 + i) > 0.6 ? -0.9 : -0.1;
  else if (s.job === "guard" && owned && side > 0 && Math.hypot(player.x - s.x, player.z - s.z) < 30) {
    // Waving you through: arm up, hand rocking.
    ax = -2.6;
    az = 0.35 + Math.sin(time * 8 + i) * 0.35;
  } else {
    ax = side > 0 ? -1.05 : -0.95;
    az = side * 0.35;
  }
  limb.makeTranslation(side * 0.205, 1.43, -0.005).multiply(rot.makeRotationX(ax)).multiply(extra.makeRotationZ(az));
  if (kind === "glove") limb.multiply(extra.makeTranslation(0, -0.58, 0.045));
}
