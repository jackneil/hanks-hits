"use client";

/**
 * Everything army in the 3D world, mounted once from components/World.tsx:
 * the base (lazy, only near it), shells and explosions, and World War III.
 * It also dresses you in the army uniform at the base and in a war, and
 * lets you fire your rifle on foot there (a click or the FIRE button).
 */

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { guardFire } from "../../multiplayer/fireGuard";
import { useGameContext } from "../../lib/gameContext";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { atArmyGate, distanceToArmyBase, insideArmyBase } from "../../lib/armyBase";
import { armyHintText, createArmyHintTracker, stepArmyHints } from "../../lib/armyHints";
import { militarySpec } from "../../lib/armyCatalog";
import { teamUnhurt } from "../../lib/armyWar";
import { addBlast, armyRuntime, endWar, useArmyHud } from "../../lib/armySession";
import { aimVelocity } from "../../lib/armyWeapons";
import { playArmy } from "../../lib/armyAudio";
import { heightAt } from "../../lib/terrain";
import { ArmyBase } from "./ArmyBase";
import { ArmyFx, launchShot } from "./ArmyFx";
import { ArmyWarView } from "./ArmyWarView";
import { createPointerTrail } from "@/shared/lib/input";

/** Your rifle on foot: you are the blue special, so it fires quick. */
export const FOOT_RIFLE = {
  label: "Rifle",
  reload: 0.35,
  damage: 1.6,
  splash: 0,
  speed: 400,
  gravity: 0,
  burst: 1,
  spread: 0.006,
  round: "bullet" as const,
};

/** Time the page started, so "seconds since you fired" starts at zero. */
const hintStart = typeof performance === "undefined" ? 0 : performance.now();
const aim = new THREE.Vector3();
const dir = new THREE.Vector3();

export function ArmyWorld() {
  const { playerPos } = useGameContext();
  const { camera, gl, scene } = useThree();
  const clock = useRef(0);
  const reload = useRef(0);
  const hints = useRef(createArmyHintTracker());
  const last = useRef({ x: 0, z: 0 });
  // A war never outlives the game screen (it is not saved).
  useEffect(() => () => endWar(), []);
  // Dev-only test handle for the browser checks (never in the real site).
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const target = window as unknown as { __fw3dArmy?: unknown };
    target.__fw3dArmy = { runtime: armyRuntime, hud: useArmyHud, store: useFourWheeler3dStore, scene, gl };
    return () => {
      delete target.__fw3dArmy;
    };
  }, [scene, gl]);
  // A quick click on the 3D view fires your rifle on foot.
  useEffect(() => {
    const el = gl.domElement;
    // The release point comes from the trail: iPhone Safari can report a
    // pointerup at (0, 0) (shared/lib/input/pointerTrail.ts).
    const trail = createPointerTrail();
    let start: { x: number; y: number; t: number } | null = null;
    const down = (e: PointerEvent) => {
      trail.down(e);
      if (e.button === 0) start = { x: e.clientX, y: e.clientY, t: performance.now() };
    };
    const move = (e: PointerEvent) => trail.move(e);
    const cancel = (e: PointerEvent) => {
      trail.forget(e.pointerId);
      start = null;
    };
    const up = (e: PointerEvent) => {
      const end = trail.release(e);
      if (
        start &&
        useFourWheeler3dStore.getState().mode === "foot" &&
        Math.hypot(end.x - start.x, end.y - start.y) < 8 &&
        performance.now() - start.t < 350
      )
        armyRuntime.fireTap = true;
      start = null;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", cancel);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", cancel);
    };
  }, [gl]);

  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const p = playerPos.current;
    const store = useFourWheeler3dStore.getState();
    const hud = useArmyHud.getState();
    const atBase = distanceToArmyBase(p.x, p.z) < 25;
    const inWar = !!armyRuntime.war;
    clock.current += dt;
    if (clock.current > 0.25) {
      const step = clock.current;
      clock.current = 0;
      const uniform = atBase || inWar;
      if (uniform !== hud.uniform) hud.set({ uniform });
      const owned = store.progress.adventure.armyBaseOwned === true;
      const atGate = !owned && !inWar && atArmyGate(p.x, p.z);
      // Driving away and back asks again.
      if (atGate !== hud.atGate) hud.set(atGate ? { atGate } : { atGate, gateDismissed: false });
      // Stuck hints, a few times a second (lib/armyHints.ts).
      if (distanceToArmyBase(p.x, p.z) < 60 || inWar) {
        const a = store.progress.adventure;
        const ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined;
        const speed = Math.hypot(p.x - last.current.x, p.z - last.current.z) / step;
        const now = performance.now();
        const session = useAdventureSession.getState();
        const id = stepArmyHints(
          hints.current,
          {
            busy: !!session.panel || store.isPaused || !store.hasStarted,
            atGate,
            owned,
            money: store.progress.money,
            inside: insideArmyBase(p.x, p.z),
            war: !!armyRuntime.war && armyRuntime.war.phase === "fighting",
            armedRide: store.mode === "vehicle" && !!ride && !!militarySpec(ride.type)?.weapon,
            moving: speed > 0.6,
            firedAgo: (now - Math.max(armyRuntime.lastFiredAt, hintStart)) / 1000,
            justRespawned: now - armyRuntime.respawnedAt < 4000,
            unhurt: armyRuntime.war ? teamUnhurt(armyRuntime.war) : 50,
            onFoot: store.mode === "foot",
          },
          step,
          now,
        );
        if (id) store.setHint(armyHintText(id, { money: store.progress.money }));
      }
      last.current = { x: p.x, z: p.z };
    }
    // Rifle on foot, only at the base or in a war.
    reload.current = Math.max(0, reload.current - dt);
    if (store.mode !== "foot") return;
    const want = armyRuntime.fireTap || armyRuntime.fireHeld;
    armyRuntime.fireTap = false;
    const running = store.hasStarted && !store.isPaused && !useAdventureSession.getState().panel;
    if (!want || !running || reload.current > 0 || !(atBase || inWar)) return;
    if (armyRuntime.war?.members[0].ko) return;
    reload.current = FOOT_RIFLE.reload;
    camera.getWorldDirection(dir);
    // Where the "+" in the middle of the screen points.
    aim.copy(camera.position).addScaledVector(dir, 400);
    for (let d = 4; d < 400; d += 2) {
      const x = camera.position.x + dir.x * d,
        y = camera.position.y + dir.y * d,
        z = camera.position.z + dir.z * d;
      if (y <= heightAt(x, z)) {
        aim.set(x, y, z);
        break;
      }
    }
    const from = { x: p.x + dir.x * 0.6, y: p.y + 1.45, z: p.z + dir.z * 0.6 };
    // Hank's rule: never at another player (multiplayer/fireGuard.ts).
    if (!guardFire("foot-rifle", from, aim)) return;
    const v = aimVelocity(from, aim, FOOT_RIFLE);
    launchShot({
      ...from,
      vx: v.x + (Math.random() - 0.5) * 2,
      vy: v.y + (Math.random() - 0.5) * 2,
      vz: v.z + (Math.random() - 0.5) * 2,
      life: 2,
      gravity: 0,
      damage: FOOT_RIFLE.damage,
      splash: 0,
      round: "bullet",
      war: inWar,
    });
    addBlast({ ...from, size: 0.5, kind: "muzzle" });
    playArmy("rifle", 0);
  });

  return (
    <>
      <ArmyBase />
      <ArmyFx />
      <ArmyWarView />
    </>
  );
}

export default ArmyWorld;
