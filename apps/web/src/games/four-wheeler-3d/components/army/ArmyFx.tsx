"use client";

/**
 * Shells in flight, what they hit, and the bangs: fireballs, smoke, dust,
 * flying debris and burn marks. Always mounted, and nearly free when nothing
 * is happening (every pool is one instanced mesh).
 *
 * What a shell can hit (lib/armyWeapons.ts impactRule):
 *   - a target house: it EXPLODES (fireball, smoke, debris) and is rebuilt
 *     60 seconds later
 *   - a pop-up target: it falls flat, then pops back up
 *   - a robot (only in a war): damage, and it falls apart when it runs out
 *   - any other building, a parked ride or the ground: a burn mark, nothing
 *     is destroyed
 *   - the lake: a splash
 * People, your soldiers, the dog, farm animals and wild animals are never
 * tested at all, so a shell passes straight through them.
 */

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { heightAt } from "../../lib/terrain";
import { useFourWheeler3dStore } from "../../lib/store";
import { useGameContext } from "../../lib/gameContext";
import {
  addBlast,
  addDebris,
  armyRuntime,
  syncWarHud,
} from "../../lib/armySession";
import {
  addScorch,
  impactRule,
  stepShot,
  SCORCH_LIFE,
  type Shot,
} from "../../lib/armyWeapons";
import {
  ARMY_BASE,
  ARMY_BUILDINGS,
  POPUP_TARGETS,
  TARGET_HOUSES,
  TARGET_HOUSE_RESPAWN,
} from "../../lib/armyBase";
import { damageRobotsAt } from "../../lib/armyWar";
import { playArmy } from "../../lib/armyAudio";
import { puffTexture, scorchTexture } from "./armyTextures";

const MAX_SHOTS = 96;
const MAX_BLASTS = 48;
const MAX_DEBRIS = 220;

type Hit = {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  what: "targetHouse" | "popupTarget" | "robot" | "building" | "ground" | "water";
  id?: string;
};

/** Find what (if anything) a shot touches at this point. The gun's aim uses it too. */
export function hitAt(
  x: number,
  y: number,
  z: number,
  war: boolean,
  from?: { x: number; y: number; z: number },
): Hit | null {
  const nearBase =
    Math.abs(x - ARMY_BASE.x) < ARMY_BASE.half + 20 && Math.abs(z - ARMY_BASE.z) < ARMY_BASE.half + 20;
  if (nearBase) {
    const floor = heightAt(ARMY_BASE.x, ARMY_BASE.z);
    for (const h of TARGET_HOUSES) {
      if (armyRuntime.housesDown.has(h.id)) continue;
      if (Math.abs(x - h.x) < h.w / 2 && Math.abs(z - h.z) < h.d / 2 && y < floor + h.h + 0.6)
        return { x, y, z, nx: 0, ny: 1, nz: 0, what: "targetHouse", id: h.id };
    }
    for (const t of POPUP_TARGETS) {
      if (armyRuntime.popupsDown.has(t.id)) continue;
      if (Math.abs(x - t.x) < 0.5 && Math.abs(z - t.z) < 0.85 && y > floor + 0.4 && y < floor + 2.2)
        return { x, y, z, nx: -1, ny: 0, nz: 0, what: "popupTarget", id: t.id };
    }
    for (const b of ARMY_BUILDINGS) {
      if (!b.solid && b.kind !== "canopy") continue;
      const dx = x - b.x,
        dz = z - b.z;
      if (Math.abs(dx) < b.w / 2 && Math.abs(dz) < b.d / 2 && y < floor + b.h + 0.4) {
        // Put the mark on the face the shot came through: the side its last
        // position was outside of (or the nearest face if we do not know).
        let ex = b.w / 2 - Math.abs(dx),
          ez = b.d / 2 - Math.abs(dz),
          ey = floor + b.h - y;
        if (from) {
          const outX = Math.abs(from.x - b.x) >= b.w / 2,
            outZ = Math.abs(from.z - b.z) >= b.d / 2,
            outY = from.y >= floor + b.h;
          ex = outX ? 0 : Infinity;
          ez = outZ ? 0 : Infinity;
          ey = outY ? 0 : Infinity;
          if (outX && outZ) {
            ex = b.w / 2 - Math.abs(dx) < b.d / 2 - Math.abs(dz) ? 0 : 1;
            ez = 1 - ex;
          }
        }
        if (ey < ex && ey < ez) return { x, y: floor + b.h + 0.42, z, nx: 0, ny: 1, nz: 0, what: "building" };
        if (ex < ez)
          return { x: b.x + Math.sign(dx) * (b.w / 2 + 0.06), y, z, nx: Math.sign(dx), ny: 0, nz: 0, what: "building" };
        return { x, y, z: b.z + Math.sign(dz) * (b.d / 2 + 0.06), nx: 0, ny: 0, nz: Math.sign(dz), what: "building" };
      }
    }
  }
  if (war && armyRuntime.war) {
    for (const r of armyRuntime.war.robots) {
      if (!r.alive) continue;
      const rad = r.kind === "soldier" ? 0.9 : r.kind === "heli" ? 3.5 : 2.6;
      const cy = r.y + (r.kind === "heli" ? 0 : rad * 0.7);
      if (Math.hypot(x - r.x, y - cy, z - r.z) < rad) return { x, y, z, nx: 0, ny: 1, nz: 0, what: "robot" };
    }
  }
  const ground = heightAt(x, z);
  if (y <= Math.max(ground, 0)) {
    if (ground < 0) return { x, y: 0, z, nx: 0, ny: 1, nz: 0, what: "water" };
    return { x, y: ground + 0.06, z, nx: 0, ny: 1, nz: 0, what: "ground" };
  }
  return null;
}

/** What happens where a shot lands. */
function impact(s: Shot, h: Hit, listener: THREE.Vector3) {
  const dist = Math.hypot(h.x - listener.x, h.y - listener.y, h.z - listener.z);
  const big = s.damage >= 4;
  const rule = impactRule(h.what);
  if (rule === "explode" && h.id) {
    // A target house goes up: fireball, smoke column, a rain of boards.
    const house = TARGET_HOUSES.find((t) => t.id === h.id)!;
    armyRuntime.housesDown.set(h.id, TARGET_HOUSE_RESPAWN);
    const y = heightAt(house.x, house.z);
    addBlast({ x: house.x, y: y + 2, z: house.z, size: 9, kind: "fire" });
    addBlast({ x: house.x, y: y + 4, z: house.z, size: 12, kind: "dirt" });
    addDebris(house.x, y + 2, house.z, 40, 14, 0);
    flash.set(house.x, y + 4, house.z, 1);
    playArmy("bigExplosion", dist);
    armyRuntime.scorches = addScorch(armyRuntime.scorches, {
      x: house.x, y: y + 0.22, z: house.z, nx: 0, ny: 1, nz: 0, size: 9, war: !!armyRuntime.war, age: 0,
    });
    armyRuntime.scorchVersion++;
    // Tell the kid it worked (QA: the hint used to stay empty).
    if (!armyRuntime.war)
      useFourWheeler3dStore
        .getState()
        .setHint("💥 Boom! Target house down! A new one pops up soon.");
  } else if (rule === "knockdown" && h.id) {
    armyRuntime.popupsDown.set(h.id, 4);
    addBlast({ x: h.x, y: h.y, z: h.z, size: 1.2, kind: "spark" });
    playArmy("clank", dist);
  } else if (rule === "splash") {
    addBlast({ x: h.x, y: 0.2, z: h.z, size: big ? 5 : 1.5, kind: "water" });
    playArmy(big ? "explosion" : "mg", dist);
  } else {
    // Ground, a building, a robot: a bang and (not on robots) a burn mark.
    if (s.round !== "bullet" || Math.random() < 0.3) {
      addBlast({ x: h.x, y: h.y, z: h.z, size: big ? 4 + s.splash * 0.3 : 1.2, kind: s.round === "bullet" ? "spark" : "fire" });
      if (big) addBlast({ x: h.x, y: h.y + 1, z: h.z, size: 5, kind: "dirt" });
    }
    if (big) {
      flash.set(h.x, h.y + 2, h.z, 0.7);
      addDebris(h.x, h.y, h.z, 8, 7, 0);
      playArmy("explosion", dist);
    } else if (s.round !== "bullet") playArmy("flak", dist);
    if (h.what !== "robot" && (big || s.round !== "bullet" || Math.random() < 0.25)) {
      armyRuntime.scorches = addScorch(armyRuntime.scorches, {
        x: h.x, y: h.y, z: h.z, nx: h.nx, ny: h.ny, nz: h.nz,
        size: big ? 2.5 + s.splash * 0.35 : s.round === "bullet" ? 0.35 : 1.4,
        war: s.war, age: 0,
      });
      armyRuntime.scorchVersion++;
    }
  }
  // In a war every bang counts against the robots near it.
  if (armyRuntime.war) damageRobotsAt(armyRuntime.war, h.x, h.y, h.z, s.damage, s.splash);
}

/** One light that flares at the latest big bang. */
const flash = {
  pos: new THREE.Vector3(),
  power: 0,
  set(x: number, y: number, z: number, p: number) {
    this.pos.set(x, y, z);
    this.power = Math.max(this.power, p);
  },
};

const tmp = new THREE.Object3D();
const color = new THREE.Color();
const up = new THREE.Vector3(0, 1, 0);
const normal = new THREE.Vector3();
const q = new THREE.Quaternion();

export function ArmyFx() {
  const { camera } = useThree();
  const { playerPos } = useGameContext();
  const tracers = useRef<THREE.InstancedMesh>(null);
  const fire = useRef<THREE.InstancedMesh>(null);
  const smoke = useRef<THREE.InstancedMesh>(null);
  const debris = useRef<THREE.InstancedMesh>(null);
  const scorch = useRef<THREE.InstancedMesh>(null);
  const light = useRef<THREE.PointLight>(null);
  const seenScorch = useRef(-1);
  const hudClock = useRef(0);
  const puff = useMemo(() => (typeof document === "undefined" ? null : puffTexture()), []);
  const burn = useMemo(() => (typeof document === "undefined" ? null : scorchTexture()), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const rt = armyRuntime;
    const war = !!rt.war && rt.war.phase === "fighting";

    // Shots: sub-step fast rounds so they never skip through a wall.
    for (const s of rt.shots) {
      const speed = Math.hypot(s.vx, s.vy, s.vz);
      const steps = Math.min(8, Math.max(1, Math.ceil((speed * dt) / 3)));
      for (let i = 0; i < steps && s.life > 0; i++) {
        const from = { x: s.x, y: s.y, z: s.z };
        stepShot(s, dt / steps);
        const h = hitAt(s.x, s.y, s.z, war, from);
        if (h) {
          impact(s, h, playerPos.current);
          s.life = 0;
        }
      }
    }
    rt.shots = rt.shots.filter((s) => s.life > 0).slice(-MAX_SHOTS);

    // Rebuild houses and stand targets back up.
    for (const [id, left] of rt.housesDown) {
      if (left - dt <= 0) rt.housesDown.delete(id);
      else rt.housesDown.set(id, left - dt);
    }
    for (const [id, left] of rt.popupsDown) {
      if (left - dt <= 0) rt.popupsDown.delete(id);
      else rt.popupsDown.set(id, left - dt);
    }

    // Blasts age; debris falls and bounces.
    for (const b of rt.blasts) b.age += dt;
    rt.blasts = rt.blasts.filter((b) => b.age < (b.kind === "dirt" ? 4.5 : b.kind === "muzzle" ? 0.08 : 1.2));
    for (const d of rt.debris) {
      d.age += dt;
      d.vy -= 9.81 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      d.rx += d.spin * dt;
      d.ry += d.spin * 0.7 * dt;
      const g = heightAt(d.x, d.z);
      if (d.y < g + d.size * 0.3) {
        d.y = g + d.size * 0.3;
        d.vy *= -0.25;
        d.vx *= 0.5;
        d.vz *= 0.5;
        d.spin *= 0.5;
      }
    }
    rt.debris = rt.debris.filter((d) => d.age < (d.metal ? 14 : 6));

    // Peacetime burn marks fade after a few minutes.
    let aged = false;
    for (const s of rt.scorches) {
      s.age += dt;
      if (!s.war && s.age > SCORCH_LIFE) aged = true;
    }
    if (aged) {
      rt.scorches = rt.scorches.filter((s) => s.war || s.age <= SCORCH_LIFE);
      rt.scorchVersion++;
    }

    // ---- Draw ----
    const camQ = camera.quaternion;
    if (tracers.current) {
      const m = tracers.current;
      let n = 0;
      for (const s of rt.shots) {
        const v = Math.hypot(s.vx, s.vy, s.vz) || 1;
        tmp.position.set(s.x, s.y, s.z);
        tmp.quaternion.setFromUnitVectors(up, normal.set(s.vx / v, s.vy / v, s.vz / v));
        const len = s.round === "bullet" ? 2.2 : s.round === "rocket" ? 1.2 : 1.0;
        const w = s.round === "bullet" ? 0.05 : s.round === "rocket" ? 0.16 : 0.12;
        tmp.scale.set(w, len, w);
        tmp.updateMatrix();
        m.setMatrixAt(n, tmp.matrix);
        m.setColorAt(n, color.set(s.round === "rocket" ? "#ffd27a" : s.round === "bullet" ? "#ffcf6a" : "#ffb347"));
        n++;
      }
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (fire.current && smoke.current) {
      let nf = 0,
        ns = 0;
      for (const b of rt.blasts) {
        if (b.kind === "dirt") {
          // Smoke and dust: rises, spreads, then thins out.
          for (let k = 0; k < 3 && ns < MAX_BLASTS * 3; k++) {
            const t = b.age / 4.5;
            tmp.position.set(b.x + Math.sin(k * 2.1) * b.size * 0.3, b.y + t * b.size * 1.2 + k * 0.6, b.z + Math.cos(k * 2.1) * b.size * 0.3);
            tmp.quaternion.copy(camQ);
            tmp.scale.setScalar(b.size * (0.5 + t * 1.1) * (1 - Math.max(0, t - 0.75) * 3));
            tmp.updateMatrix();
            smoke.current.setMatrixAt(ns, tmp.matrix);
            smoke.current.setColorAt(ns, color.setScalar(0.22 + t * 0.35));
            ns++;
          }
        } else if (nf < MAX_BLASTS) {
          const life = b.kind === "muzzle" ? 0.08 : 1.2;
          const t = b.age / life;
          tmp.position.set(b.x, b.y + t * b.size * 0.3, b.z);
          tmp.quaternion.copy(camQ);
          tmp.scale.setScalar(b.size * (0.35 + Math.min(1, t * 4) * 0.8));
          tmp.updateMatrix();
          fire.current.setMatrixAt(nf, tmp.matrix);
          const fade = Math.max(0, 1 - t);
          if (b.kind === "spark") color.setRGB(1.0 * fade, 0.85 * fade, 0.5 * fade);
          else if (b.kind === "water") color.setRGB(0.55 * fade, 0.62 * fade, 0.65 * fade);
          else color.setRGB(1.0 * fade, (0.55 - t * 0.3) * fade, 0.15 * fade);
          fire.current.setColorAt(nf, color);
          nf++;
        }
      }
      fire.current.count = nf;
      smoke.current.count = ns;
      for (const mm of [fire.current, smoke.current]) {
        mm.instanceMatrix.needsUpdate = true;
        if (mm.instanceColor) mm.instanceColor.needsUpdate = true;
      }
    }
    if (debris.current) {
      let n = 0;
      for (const d of rt.debris) {
        if (n >= MAX_DEBRIS) break;
        tmp.position.set(d.x, d.y, d.z);
        tmp.rotation.set(d.rx, d.ry, 0);
        tmp.scale.set(d.size * (d.metal ? 1 : 1.6), d.size * 0.5, d.size);
        tmp.updateMatrix();
        debris.current.setMatrixAt(n, tmp.matrix);
        debris.current.setColorAt(n, color.set(d.metal ? (n % 3 ? "#7d837f" : "#3b3f3c") : n % 2 ? "#8a6b48" : "#9c968a"));
        n++;
      }
      debris.current.count = n;
      debris.current.instanceMatrix.needsUpdate = true;
      if (debris.current.instanceColor) debris.current.instanceColor.needsUpdate = true;
    }
    if (scorch.current && seenScorch.current !== rt.scorchVersion) {
      seenScorch.current = rt.scorchVersion;
      let n = 0;
      for (const s of rt.scorches) {
        normal.set(s.nx, s.ny, s.nz);
        q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
        tmp.position.set(s.x + s.nx * 0.03, s.y + s.ny * 0.03, s.z + s.nz * 0.03);
        tmp.quaternion.copy(q);
        tmp.rotateZ((n * 1.7) % 6.28);
        tmp.scale.setScalar(s.size);
        tmp.updateMatrix();
        scorch.current.setMatrixAt(n, tmp.matrix);
        n++;
      }
      scorch.current.count = n;
      scorch.current.instanceMatrix.needsUpdate = true;
      scorch.current.computeBoundingSphere();
    }
    if (light.current) {
      flash.power *= Math.exp(-6 * dt);
      light.current.intensity = flash.power * 400;
      light.current.position.copy(flash.pos);
      light.current.visible = flash.power > 0.02;
    }
    hudClock.current += dt;
    if (hudClock.current > 0.25) {
      hudClock.current = 0;
      if (rt.war) syncWarHud();
    }
  });

  return (
    <group name="army-fx">
      <instancedMesh ref={tracers} args={[undefined, undefined, MAX_SHOTS]} frustumCulled={false}>
        <cylinderGeometry args={[1, 0.6, 1, 6]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={fire} args={[undefined, undefined, MAX_BLASTS]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          map={puff}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={smoke} args={[undefined, undefined, MAX_BLASTS * 3]} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial map={puff} transparent depthWrite={false} opacity={0.75} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={debris} args={[undefined, undefined, MAX_DEBRIS]} frustumCulled={false} castShadow>
        <boxGeometry />
        <meshStandardMaterial roughness={0.85} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={scorch} args={[undefined, undefined, 96]} frustumCulled={false} receiveShadow>
        <planeGeometry args={[1, 1]} />
        <meshStandardMaterial
          map={burn}
          transparent
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-4}
          roughness={1}
        />
      </instancedMesh>
      <pointLight ref={light} color="#ffa64a" distance={70} decay={1.6} intensity={0} />
    </group>
  );
}

/** Fire one round (called by whoever pulls a trigger). */
export function launchShot(s: Shot) {
  armyRuntime.lastFiredAt = performance.now();
  armyRuntime.shots.push(s);
  if (armyRuntime.shots.length > MAX_SHOTS) armyRuntime.shots.shift();
}
