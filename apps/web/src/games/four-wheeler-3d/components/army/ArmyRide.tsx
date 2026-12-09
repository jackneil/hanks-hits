"use client";

/**
 * Driving (and flying, and floating) a military ride, with its gun.
 *
 *   - Tanks and tracked armor turn in place on their tracks; army trucks
 *     steer like big trucks (lib/armyDrive.ts). They stop against walls,
 *     parked rides and fences (Rapier's character controller), and ride
 *     over the ground with real pitch and roll.
 *   - Turrets and the mortar stay put and swing their guns.
 *   - Army helicopters, jets and drones fly with the game's own aircraft
 *     kernel (lib/transport.ts): Q climbs, Z descends, like every plane.
 *   - The patrol boat floats with the boat kernel.
 *
 * The gun aims where the camera looks: drag the mouse (or a finger) to look
 * around and the turret follows. FIRE with Space, a click, or the big FIRE
 * button. Shells fly for real (components/army/ArmyFx.tsx).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import {
  CuboidCollider,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { guardFire } from "../../multiplayer/fireGuard";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import type { GameControls } from "../../hooks/useControls";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { useAdventureSession } from "../../lib/adventureSession";
import { CEILING_HINT, commandFor, setFlightLatch } from "../../lib/flightHold";
import { useFourWheeler3dStore } from "../../lib/store";
import { useGameContext } from "../../lib/gameContext";
import { heightAt } from "../../lib/terrain";
import { createTransportState, stepTransport, transportTuning } from "../../lib/transport";
import { sounds } from "../../lib/sounds";
import { militarySpec } from "../../lib/armyCatalog";
import { TOWED_TRAILER_GROUPS } from "../../lib/gooseneck";
import {
  ARMY_TRANSPORT_TUNING,
  PATROL_BOAT_BASE,
  PATROL_BOAT_BOOST,
  landTune,
  settleOnGround,
  slewAngle,
  stepLand,
  turretRate,
  type LandState,
} from "../../lib/armyDrive";
import { WEAPONS } from "../../lib/armyWeapons";
import { aimShot, barrelPitch, gunElevation, scopePitchRange, SCOPED_SPREAD, turretYawTo } from "../../lib/armyAim";
import { resetScopeMount, scopeLimits, scopeLook, scopeMount } from "../../lib/scopeAim";
import { addBlast, armyRuntime, useArmyHud } from "../../lib/armySession";
import { buildingAt } from "../../lib/armyBase";
import { playArmy, setArmyLoop, startArmyLoop, stopArmyLoop, type ArmySound, type LoopKind } from "../../lib/armyAudio";
import { ArmyModel, armyGunInfo, type ArmyRig } from "./ArmyModel";
import { hitAt, launchShot } from "./ArmyFx";
import { createPointerTrail } from "@/shared/lib/input";
import { fuelTick, liveFuelLevel, liveFuelRide, startFuel, stopFuel } from "../../lib/fuelSession";
import { airborneBurn, EMPTY_CRAWL_MS, emptyFlight, LANDED_HEIGHT } from "../../lib/fuel";

const SOUND_FOR: Record<string, ArmySound> = {
  shell: "cannon",
  bullet: "mg",
  rocket: "rocket",
  flak: "flak",
  mortar: "mortar",
};

/**
 * Find where the camera's center line (the scope's "+") meets the ground or a
 * building. Returns false when it points at the sky.
 */
const aimDir = new THREE.Vector3();
function aimPoint(camera: THREE.Camera, out: THREE.Vector3, skip: number): boolean {
  camera.getWorldDirection(aimDir);
  const p = camera.position;
  // Start a little ahead of the camera so the ride itself is skipped.
  let last = 0;
  for (let d = skip; d < 900; d += d < 80 ? 1 : d < 300 ? 3 : 6) {
    const x = p.x + aimDir.x * d,
      y = p.y + aimDir.y * d,
      z = p.z + aimDir.z * d;
    // The same test a shell uses, so the "+" finds target houses, walls,
    // robots in a war, water and the ground exactly where a shell would.
    if (hitAt(x, y, z, true)) {
      // Close in on the exact spot between this step and the last one.
      let lo = last,
        hi = d;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2,
          mx = p.x + aimDir.x * mid,
          my = p.y + aimDir.y * mid,
          mz = p.z + aimDir.z * mid;
        if (hitAt(mx, my, mz, true)) hi = mid;
        else lo = mid;
      }
      out.set(p.x + aimDir.x * hi, p.y + aimDir.y * hi, p.z + aimDir.z * hi);
      return true;
    }
    last = d;
  }
  out.set(p.x + aimDir.x * 900, p.y + aimDir.y * 900, p.z + aimDir.z * 900);
  return false;
}

export function ArmyRide({
  vehicle,
  controls,
  onSpeed,
}: {
  vehicle: FleetVehicle;
  controls: GameControls;
  onSpeed?: (speed: number) => void;
}) {
  const spec = militarySpec(vehicle.type)!;
  const cls = spec.cls;
  const flies = cls === "heli" || cls === "jet";
  const floats = cls === "boat";
  const { world, rapier } = useRapier();
  const { camera, gl } = useThree();
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const body = useRef<RapierRigidBody>(null);
  const rig = useRef<ArmyRig | null>(null);
  const setRig = useCallback((r: ArmyRig | null) => {
    rig.current = r;
  }, []);
  const gunInfo = useMemo(() => armyGunInfo(vehicle.type), [vehicle.type]);
  const tune = useMemo(() => landTune(vehicle.type), [vehicle.type]);
  const weapon = WEAPONS[spec.weapon];
  const deck = flies ? ARMY_TRANSPORT_TUNING[vehicle.type as keyof typeof ARMY_TRANSPORT_TUNING]?.deckHeight ?? 1 : 0;

  const [spawn] = useState<[number, number, number]>(() => [
    vehicle.position.x,
    floats ? 0 : heightAt(vehicle.position.x, vehicle.position.z) + (flies ? deck : 0),
    vehicle.position.z,
  ]);
  const land = useRef<LandState>({
    x: spawn[0],
    y: spawn[1],
    z: spawn[2],
    heading: vehicle.heading,
    speed: 0,
    pitch: 0,
    roll: 0,
    travel: 0,
  });
  const air = useRef(createTransportState(spawn[0], spawn[1], spawn[2], vehicle.heading));
  const turretYaw = useRef(0);
  const gunPitch = useRef(gunInfo.gunRest);
  const reload = useRef(0);
  const burstLeft = useRef(0);
  const burstClock = useRef(0);
  const recoil = useRef(0);
  const aim = useRef(new THREE.Vector3());
  const aimRing = useRef<THREE.Mesh | null>(null);
  const seenRelocation = useRef(useAdventureSession.getState().relocation?.id ?? -1);
  const hudClock = useRef(0);
  const orientation = useRef(new THREE.Quaternion());
  const euler = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const visual = useRef<THREE.Group>(null);
  // Made and freed in one effect, so React's dev double-mount never leaves a
  // freed controller behind (that made every move fall back to "stop").
  const controllerRef = useRef<ReturnType<typeof world.createCharacterController> | null>(null);
  useEffect(() => {
    const c = world.createCharacterController(0.05);
    c.setSlideEnabled(true);
    controllerRef.current = c;
    return () => {
      controllerRef.current = null;
      world.removeCharacterController(c);
    };
  }, [world]);

  // Save where the ride was left, like every other ride.
  // The rifle's scope sits on top of this ride's turret (lib/scopeAim.ts).
  useEffect(() => {
    scopeMount.yawOnly = true;
    if (flies) {
      scopeMount.height = -0.6;
      scopeMount.forward = spec.length / 2 + 0.8;
    } else {
      scopeMount.height = spec.height + 0.5 - 1;
      scopeMount.forward = 0;
    }
    // The view tips only as far as this gun's barrel can (lib/armyAim.ts).
    Object.assign(scopeLimits, scopePitchRange(cls, spec.weapon, flies));
    scopeLook.pitch = Math.max(scopeLimits.minPitch, Math.min(scopeLimits.maxPitch, scopeLook.pitch));
    return () => {
      resetScopeMount();
      if (useAdventureSession.getState().scope) useAdventureSession.setState({ scope: false });
    };
  }, [flies, spec.height, spec.length, cls, spec.weapon]);

  useEffect(() => {
    const id = vehicle.id;
    return () => {
      const s = flies || floats ? air.current : land.current;
      useFourWheeler3dStore.getState().updateProgress((p) => {
        const current = p.adventure.fleet[id];
        if (!current) return p;
        return {
          ...p,
          adventure: {
            ...p.adventure,
            fleet: {
              ...p.adventure.fleet,
              [id]: {
                ...current,
                position: { x: s.x, y: floats ? 0 : heightAt(s.x, s.z), z: s.z },
                heading: s.heading,
                parked: true,
              },
            },
          },
        };
      });
      stopArmyLoop();
      useArmyHud.getState().set({ weapon: null, reload: 1 });
    };
  }, [vehicle.id, flies, floats]);

  // The gas tank and the gauge, like every other ride (lib/fuel.ts).
  // Turrets never move, so they have none.
  useEffect(() => {
    if (cls === "turret") return;
    startFuel(vehicle.id, vehicle.type);
    return () => stopFuel();
  }, [cls, vehicle.id, vehicle.type]);
  const gliding = useRef(false);

  // Engine loop for this kind of ride.
  useEffect(() => {
    const kind: LoopKind =
      cls === "tracked" ? "tank" : cls === "jet" ? "jet" : cls === "heli" ? "rotor" : cls === "boat" ? "boat" : "truck";
    if (cls !== "turret") startArmyLoop(kind);
    return () => stopArmyLoop();
  }, [cls]);

  // Keys: Q / Z climb and descend (fliers). Space fires (read as "jump").
  const climb = useRef(0);
  useEffect(() => {
    if (!flies) return;
    const down = (e: KeyboardEvent) => {
      if (keyBelongsToTarget(e) || e.repeat) return;
      if (e.code === "KeyQ") climb.current = 1;
      if (e.code === "KeyZ") climb.current = -1;
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "KeyQ" || e.code === "KeyZ") climb.current = 0;
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [flies]);
  // A quick click on the 3D view (not a drag to look around) fires.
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
      if (start && Math.hypot(end.x - start.x, end.y - start.y) < 8 && performance.now() - start.t < 350)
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
  // The on-screen buttons ask for climbs through the session action bus.
  useEffect(
    () =>
      useAdventureSession.subscribe((s, prev) => {
        const a = s.action;
        if (!a || a.id === prev.action?.id) return;
        if (a.name === "army:climb") climb.current = 1;
        if (a.name === "army:descend") climb.current = -1;
        if (a.name === "army:level") climb.current = 0;
        // A tap latches until the next one; the HUD lights the latched button.
        if (a.name === "army:climb" || a.name === "army:descend" || a.name === "army:level") setFlightLatch(commandFor(climb.current));
      }),
    [],
  );

  useBeforePhysicsStep(() => {
    const chassis = body.current;
    if (!chassis) return;
    const dt = world.timestep;
    const session = useAdventureSession.getState();
    let input = controls.getControlValues();
    const s = flies || floats ? air.current : land.current;
    // Out of gas: a flier glides down and lands itself, anything else crawls.
    const empty = cls !== "turret" && liveFuelLevel() <= 0 && liveFuelRide() === vehicle.id;
    if (session.relocation && session.relocation.id !== seenRelocation.current) {
      seenRelocation.current = session.relocation.id;
      const p = session.relocation.position;
      s.x = p.x;
      s.z = p.z;
      s.y = floats ? 0 : heightAt(p.x, p.z) + deck;
      s.heading = session.relocation.heading;
      s.speed = 0;
      chassis.setTranslation({ x: s.x, y: s.y, z: s.z }, true);
    }
    if (flies || floats) {
      const a = air.current;
      const top = transportTuning(floats ? PATROL_BOAT_BASE : vehicle.type).maxSpeed;
      const above = a.y - Math.max(0, heightAt(a.x, a.z)) - deck;
      if (empty && flies) {
        const glide = emptyFlight(above, input.throttle, top);
        input = { ...input, throttle: glide.throttle };
        climb.current = glide.climb;
        if (!gliding.current) {
          gliding.current = true;
          setFlightLatch("descend");
        }
      } else gliding.current = false;
      if (empty && floats) input = { ...input, throttle: Math.min(input.throttle, EMPTY_CRAWL_MS / top) };
      a.climb = climb.current;
      if (climb.current !== 0) a.autoTakeoff = false;
      stepTransport(
        a,
        floats ? PATROL_BOAT_BASE : vehicle.type,
        input,
        dt,
        heightAt,
        vehicle.speedUpgrade + (floats ? PATROL_BOAT_BOOST : 0),
        false,
      );
      fuelTick(dt, a.speed, 0, top, 1, flies && above > LANDED_HEIGHT ? airborneBurn(a.speed, top) : 0);
      // As high as it goes: it levels off by itself (lib/flightHold.ts).
      if (a.topped) {
        a.topped = false;
        climb.current = 0;
        setFlightLatch("level");
        useFourWheeler3dStore.getState().setHint(CEILING_HINT);
      }
      euler.current.set(a.pitch, a.heading, a.bank + a.roll, "YXZ");
      orientation.current.setFromEuler(euler.current);
      chassis.setNextKinematicTranslation({ x: a.x, y: a.y, z: a.z });
      chassis.setNextKinematicRotation(orientation.current);
      return;
    }
    const l = land.current;
    if (cls !== "turret") {
      // An empty tank holds it to the 8 mph crawl, like every car.
      if (empty) l.speed = Math.max(-EMPTY_CRAWL_MS, Math.min(EMPTY_CRAWL_MS, l.speed));
      const { dx, dz } = stepLand(l, tune, input, dt, heightAt);
      fuelTick(dt, l.speed, 0, tune.maxSpeed || 1);
      let mx = dx,
        mz = dz;
      const collider = chassis.numColliders() > 0 ? chassis.collider(0) : null;
      const controller = controllerRef.current;
      if (controller && collider && (dx || dz)) {
        try {
          controller.computeColliderMovement(
            collider,
            { x: dx, y: 0, z: dz },
            rapier.QueryFilterFlags.EXCLUDE_SENSORS,
            undefined,
            // Never blocked by its own towed trailer (lib/gooseneck.ts).
            (c) =>
              c.shape.type !== rapier.ShapeType.HeightField &&
              c.parent()?.handle !== chassis.handle &&
              c.collisionGroups() !== TOWED_TRAILER_GROUPS,
          );
          const m = controller.computedMovement();
          mx = m.x;
          mz = m.z;
          const want = Math.hypot(dx, dz),
            got = Math.hypot(mx, mz);
          if (want > 0.001 && got < want * 0.5) l.speed *= 0.6;
        } catch {
          // Fall back to the base's own walls.
          if (buildingAt(l.x + dx, l.z + dz, tune.width / 2)) {
            mx = mz = 0;
            l.speed = 0;
          }
        }
      }
      l.x = Math.max(-1950, Math.min(1950, l.x + mx));
      l.z = Math.max(-1950, Math.min(1950, l.z + mz));
    }
    settleOnGround(l, tune, heightAt, dt);
    euler.current.set(l.pitch, l.heading, l.roll, "YXZ");
    orientation.current.setFromEuler(euler.current);
    chassis.setNextKinematicTranslation({ x: l.x, y: l.y, z: l.z });
    chassis.setNextKinematicRotation(orientation.current);
  });

  const muzzle = useRef(new THREE.Vector3());
  const muzzleDir = useRef(new THREE.Vector3());
  useFrame((_, rawDt) => {
    const dt = Math.min(0.05, rawDt);
    const s = flies || floats ? air.current : land.current;
    const store = useFourWheeler3dStore.getState();
    const running = store.hasStarted && !store.isPaused && !useAdventureSession.getState().panel;
    playerPos.current.set(s.x, s.y + (flies ? 0 : 1), s.z);
    playerQuat.current.copy(orientation.current);
    playerSpeedRef.current = s.speed;
    onSpeed?.(s.speed);
    if (sounds.isEngineRunning()) sounds.stopEngine();
    const top = flies || floats ? transportTuning(floats ? PATROL_BOAT_BASE : vehicle.type).maxSpeed : tune.maxSpeed || 1;
    setArmyLoop(running ? Math.abs(s.speed) / top : 0, running ? Math.max(0, controls.getControlValues().throttle) : 0);

    // Aim: the turret and barrel swing to where the camera (or the scope's
    // "+") looks, and a ring shows the spot on the ground.
    const scoped = useAdventureSession.getState().scope;
    const hit = aimPoint(camera, aim.current, scoped ? 3 : 8);
    const ring = aimRing.current;
    if (ring) {
      ring.visible = scoped && hit;
      if (ring.visible) ring.position.set(aim.current.x, heightAt(aim.current.x, aim.current.z) + 0.15, aim.current.z);
    }
    const r = rig.current;
    if (r?.turret) {
      turretYaw.current = slewAngle(turretYaw.current, turretYawTo(s, aim.current), turretRate(vehicle.type) * (scoped ? 1.6 : 1), dt);
      r.turret.rotation.y = turretYaw.current;
    }
    if (r?.gun) {
      r.gun.getWorldPosition(muzzle.current);
      const v = aimShot(muzzle.current, aim.current, weapon, spec.weapon);
      const pitch = barrelPitch(v) - (flies ? 0 : (s as LandState).pitch ?? 0);
      const { lo, hi } = gunElevation(cls, spec.weapon);
      gunPitch.current += (Math.max(lo, Math.min(hi, pitch)) - gunPitch.current) * Math.min(1, dt * 4);
      r.gun.rotation.x = -gunPitch.current;
      recoil.current = Math.max(0, recoil.current - dt * 2.5);
      r.gun.position.z = gunInfo.gunAt[2] - recoil.current * 0.5;
    }
    // Wheels roll, rotors spin.
    if (r) {
      const spin = (land.current.speed * dt) / 0.55;
      for (const w of r.wheels) if (w) w.rotation.x += spin;
      const rotorSpeed = flies ? 28 : 0;
      for (const ro of r.rotors) {
        if (ro.axis === "y") ro.group.rotation.y += rotorSpeed * dt;
        else ro.group.rotation.x += rotorSpeed * 1.6 * dt;
      }
    }

    // Fire!
    reload.current = Math.max(0, reload.current - dt);
    const pull =
      running &&
      (controls.takeOneShot("jump") || armyRuntime.fireTap || armyRuntime.fireHeld);
    armyRuntime.fireTap = false;
    if (pull && reload.current <= 0 && burstLeft.current <= 0) {
      reload.current = weapon.reload;
      burstLeft.current = weapon.burst;
      burstClock.current = 0;
    }
    if (burstLeft.current > 0) {
      burstClock.current -= dt;
      if (burstClock.current <= 0) {
        burstClock.current = weapon.round === "rocket" ? 0.18 : 0.09;
        burstLeft.current--;
        // Muzzle point: the gun's tip, or the nose of an aircraft.
        if (r?.gun) {
          r.gun.updateWorldMatrix(true, false);
          muzzle.current.set((burstLeft.current % 2 ? 0.2 : -0.2) * (weapon.round === "rocket" ? 1 : 0), 0, gunInfo.muzzle).applyMatrix4(r.gun.matrixWorld);
        } else if (visual.current) {
          visual.current.updateWorldMatrix(true, false);
          const side = weapon.round === "rocket" ? (burstLeft.current % 2 ? 2 : -2) : 0;
          muzzle.current.set(side, gunInfo.gunAt[1] - deck, gunInfo.gunAt[2] + gunInfo.muzzle).applyMatrix4(visual.current.matrixWorld);
        }
        let v = aimShot(muzzle.current, aim.current, weapon, spec.weapon);
        if (flies) {
          // Fliers shoot along their nose, bent a little toward the crosshair.
          const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(orientation.current);
          const toAim = muzzleDir.current.set(v.x, v.y, v.z).normalize();
          if (fwd.dot(toAim) < 0.9) toAim.copy(fwd);
          const speed = weapon.speed + Math.max(0, s.speed);
          v = { x: toAim.x * speed, y: toAim.y * speed, z: toAim.z * speed };
        }
        // Hank's rule: never at another player (multiplayer/fireGuard.ts).
        // Checked every round, so a player stepping in stops the burst.
        const reach = Math.max(60, Math.hypot(aim.current.x - muzzle.current.x, aim.current.y - muzzle.current.y, aim.current.z - muzzle.current.z));
        const speed = Math.hypot(v.x, v.y, v.z) || 1;
        const lineEnd = { x: muzzle.current.x + (v.x / speed) * reach, y: muzzle.current.y + (v.y / speed) * reach, z: muzzle.current.z + (v.z / speed) * reach };
        const clear = guardFire(spec.weapon, muzzle.current, lineEnd) && guardFire(spec.weapon, muzzle.current, aim.current);
        if (!clear) burstLeft.current = 0;
        else {
        // Scoped shots are steady, like the rifle's.
        const wob = weapon.spread * (useAdventureSession.getState().scope ? SCOPED_SPREAD : 1);
        launchShot({
          x: muzzle.current.x,
          y: muzzle.current.y,
          z: muzzle.current.z,
          vx: v.x * (1 + (Math.random() - 0.5) * wob) + (Math.random() - 0.5) * wob * weapon.speed,
          vy: v.y + (Math.random() - 0.5) * wob * weapon.speed,
          vz: v.z * (1 + (Math.random() - 0.5) * wob) + (Math.random() - 0.5) * wob * weapon.speed,
          life: 8,
          gravity: weapon.gravity,
          damage: weapon.damage,
          splash: weapon.splash,
          round: weapon.round,
          war: !!armyRuntime.war,
        });
        addBlast({
          x: muzzle.current.x,
          y: muzzle.current.y,
          z: muzzle.current.z,
          size: weapon.round === "shell" ? 3.2 : weapon.round === "bullet" ? 0.7 : 1.4,
          kind: weapon.round === "shell" ? "fire" : "muzzle",
        });
        if (weapon.round === "shell") addBlast({ x: muzzle.current.x, y: muzzle.current.y, z: muzzle.current.z, size: 4, kind: "dirt" });
        recoil.current = weapon.round === "shell" ? 1 : 0.25;
        playArmy(SOUND_FOR[weapon.round], 0);
        }
      }
    }
    hudClock.current += dt;
    if (hudClock.current > 0.15) {
      hudClock.current = 0;
      useArmyHud.getState().set({
        weapon: weapon.label,
        reload: weapon.reload > 0 ? 1 - reload.current / weapon.reload : 1,
      });
    }
  });

  const half = gunInfo.half;
  return (
    <RigidBody
      ref={body}
      type="kinematicPosition"
      colliders={false}
      position={spawn}
      rotation={[0, vehicle.heading, 0]}
    >
      <CuboidCollider
        args={[half[0], Math.max(0.4, half[1] - 0.25), half[2]]}
        position={[0, flies ? half[1] - deck : half[1] + 0.25, 0]}
      />
      <group ref={visual} position={[0, flies ? -deck : 0, 0]}>
        <ArmyModel type={vehicle.type} id={vehicle.id} paint={vehicle.paint} mud={vehicle.mud} onRig={setRig} lights rotorBlur={flies} />
      </group>
      {/* Where the shell will land (world space, outside the ride). */}
      <AimRing ringRef={aimRing} />
    </RigidBody>
  );
}

/** A ring on the ground where the scope's "+" points. Lives in world space. */
function AimRing({ ringRef }: { ringRef: React.RefObject<THREE.Mesh | null> }) {
  const scene = useThree((t) => t.scene);
  const mesh = useMemo(() => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.6, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: "#ffdd33", transparent: true, opacity: 0.85, depthWrite: false }),
    );
    m.visible = false;
    m.renderOrder = 5;
    return m;
  }, []);
  useEffect(() => {
    scene.add(mesh);
    ringRef.current = mesh;
    return () => {
      scene.remove(mesh);
      ringRef.current = null;
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    };
  }, [scene, mesh, ringRef]);
  return null;
}

/** Which ride's camera framing suits an army ride (lib/vehicles.ts ids). */
export function armyCameraId(type: string): "semi" | "firetruck" | "truck" | "atv" {
  const spec = militarySpec(type);
  if (!spec) return "truck";
  if (spec.cls === "turret") return spec.type === "army-mortar" ? "atv" : "truck";
  if (spec.cls === "heli" || spec.cls === "jet") return spec.type === "army-drone" ? "truck" : "semi";
  if (spec.length > 7) return "semi";
  if (spec.length > 5.5) return "firetruck";
  return "truck";
}
