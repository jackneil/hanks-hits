"use client";
import { stuntCameraView } from "./StuntParkRuntime";
import { cameraJolt } from "../lib/treeCrashSession";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { useSea } from "../lib/seaCar";

/** The camera swing while a sea car changes: how far round, and for how long. */
const SEA_SWING = 1.15;
const SEA_SWING_MS = 2600;
import { useAdventureSession } from "../lib/adventureSession";
import { transportTuning } from "../lib/transport";
import { scopeLook, scopeMount, scopeRay, scopeSway } from "../lib/scopeAim";
import { clampToRoom, interiorCamera } from "../lib/interiorCamera";
import { clampToGarage, toyHaulerCamera } from "../lib/toyHauler";
import {
  FIRST_PERSON_MAX_PITCH,
  FIRST_PERSON_PITCH_RATE,
  FIRST_PERSON_YAW_RATE,
  angleDelta,
  dampAngle,
  firstPersonEye,
  FOLLOW_YAW_RATE,
  fovForSpeed,
  headBob,
  leanForTurn,
  shakeOffset,
  speedPullBack,
  springStep,
  turnLookOffset,
  vehicleChaseFraming,
  type SpringState,
  type Vec3,
} from "../lib/camera";
import {
  advanceOrbit,
  cameraPreset,
  createOrbit,
  cycleCameraPreset,
  FIRST_PERSON_PRESET,
  dragOrbit,
  FOOT_LOOK_HEIGHT,
  footShoulderOffset,
  isFirstPersonPreset,
  isFreeLookPreset,
  lookUpTilt,
  presetCameraTarget,
  swingBack,
  zoomOrbit,
} from "../lib/cameraPresets";
import { tuningFor, type VehicleId } from "../lib/vehicles";
import { insideLook, myEye } from "../lib/carSeats";
import { carDoorSpec } from "../lib/carDoors";
import { bodyLift } from "../lib/parts";
import type { OneShot } from "../lib/controls";

// x and z follow the ride's own position exactly and only spring the offset
// behind it, so the camera never trails further back the faster you go. Height
// springs in the world, so bumps and landings are softened.
const SPRING = { stiffness: 90 },
  HEIGHT_SPRING = { stiffness: 60 },
  CLEARANCE = 0.3;
/** Indoors: the angles tried around you when the view behind is blocked. */
const ROOM_YAWS = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];
/** Indoors: the camera needs this much room (flat meters) to show you, not your eyes. */
const ROOM_MIN_BOOM = 2.2;
export type LandingReport = { id: number; airtime: number };
export type ChaseCameraProps = {
  id: VehicleId;
  takeOneShot: (action: OneShot) => boolean;
  landing: React.RefObject<LandingReport>;
};

export function ChaseCamera({ id, takeOneShot, landing }: ChaseCameraProps) {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext(),
    { world, rapier } = useRapier();
  const canvas = useThree((s) => s.gl.domElement),
    tuning = tuningFor(id);
  const x = useRef<SpringState>({ value: 0, velocity: 0 }),
    y = useRef<SpringState>({ value: 0, velocity: 0 }),
    z = useRef<SpringState>({ value: 0, velocity: 0 });
  const previousMode = useRef<string | null>(null);
  const seeded = useRef(false),
    snap = useRef(false),
    orbit = useRef(createOrbit()),
    reduced = useRef(false),
    seenPreset = useRef(-1),
    seenLanding = useRef(0),
    seenJolt = useRef(cameraJolt.id),
    shakeAge = useRef(Infinity),
    shakeMagnitude = useRef(0);
  const firstPersonSeeded = useRef(false),
    headYaw = useRef(0),
    headPitch = useRef(0),
    headLean = useRef(0),
    bobPhase = useRef(0),
    followYaw = useRef(0),
    lookSide = useRef(0),
    lookAt = useRef(new THREE.Vector3()),
    shoulder = useRef({ x: 0, z: 0 });
  const desired = useRef<Vec3>({ x: 0, y: 0, z: 0 }),
    shake = useRef<Vec3>({ x: 0, y: 0, z: 0 }),
    seat = useRef(new THREE.Vector3()),
    direction = useRef(new THREE.Vector3()),
    eyes = useRef(new THREE.Vector3()),
    aimDirection = useRef(new THREE.Vector3()),
    yawEuler = useRef(new THREE.Euler(0, 0, 0, "YXZ"));
  const ray = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  // The angle (off the usual behind-you view) that last had room indoors.
  const roomYaw = useRef(0);
  useEffect(() => {
    ray.current = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 });
  }, [rapier]);
  // A saved rider camera is the Rider Eyes view, so the View button says so after a reload.
  useEffect(() => {
    if (useFourWheeler3dStore.getState().progress.settings.helmetCam)
      useAdventureSession.setState({ cameraPreset: FIRST_PERSON_PRESET });
  }, []);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)"),
      update = () => {
        reduced.current = query.matches;
      };
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    let pointer: number | null = null,
      lastX = 0,
      lastY = 0,
      lastTime = 0,
      moved = false,
      startX = 0,
      startY = 0,
      // A second finger turns the drag into a pinch zoom.
      pinchId: number | null = null,
      pinchX = 0,
      pinchY = 0,
      pinchGap = 0;
    const previousTouch = canvas.style.touchAction;
    canvas.style.setProperty("touch-action", "none");
    const enabled = () => {
      const s = useFourWheeler3dStore.getState(),
        ui = useAdventureSession.getState();
      return (
        s.hasStarted &&
        !s.isPaused &&
        !ui.panel &&
        !ui.scope &&
        !s.progress.settings.helmetCam &&
        !isFirstPersonPreset(ui.cameraPreset) &&
        s.mode !== "space" &&
        s.mode !== "planet"
      );
    };
    const release = () => {
      const held = pointer;
      pointer = null;
      pinchId = null;
      orbit.current.dragging = false;
      if (held !== null && canvas.hasPointerCapture(held))
        canvas.releasePointerCapture(held);
    };
    const cancel = () => {
      release();
      orbit.current.velocityYaw = orbit.current.velocityPitch = 0;
    };
    const down = (e: PointerEvent) => {
      if (
        enabled() &&
        pointer !== null &&
        pinchId === null &&
        e.pointerType === "touch"
      ) {
        pinchId = e.pointerId;
        pinchX = e.clientX;
        pinchY = e.clientY;
        pinchGap = Math.hypot(pinchX - lastX, pinchY - lastY);
        orbit.current.velocityYaw = orbit.current.velocityPitch = 0;
        e.preventDefault();
        return;
      }
      if (!enabled() || pointer !== null || ![0, 1, 2].includes(e.button))
        return;
      pointer = e.pointerId;
      lastX = startX = e.clientX;
      lastY = startY = e.clientY;
      lastTime = e.timeStamp;
      moved = false;
      orbit.current.dragging = true;
      orbit.current.velocityYaw = orbit.current.velocityPitch = 0;
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      if (pinchId !== null && (e.pointerId === pinchId || e.pointerId === pointer)) {
        if (e.pointerId === pinchId) {
          pinchX = e.clientX;
          pinchY = e.clientY;
        } else {
          lastX = e.clientX;
          lastY = e.clientY;
        }
        const gap = Math.hypot(pinchX - lastX, pinchY - lastY);
        // Fingers apart zooms in (closer), together zooms out.
        if (enabled()) zoomOrbit(orbit.current, (pinchGap - gap) * 4);
        pinchGap = gap;
        e.preventDefault();
        return;
      }
      if (e.pointerId !== pointer) return;
      if (!enabled()) {
        cancel();
        return;
      }
      if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) < 5)
        return;
      moved = true;
      const rect = canvas.getBoundingClientRect();
      dragOrbit(
        orbit.current,
        e.clientX - lastX,
        e.clientY - lastY,
        rect.width,
        rect.height,
        (e.timeStamp - lastTime) / 1000,
        useAdventureSession.getState().cameraPreset,
      );
      lastX = e.clientX;
      lastY = e.clientY;
      lastTime = e.timeStamp;
      e.preventDefault();
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId === pinchId) {
        pinchId = null;
        // Carry on dragging from where the first finger is now, no jump.
        startX = lastX;
        startY = lastY;
        moved = true;
        return;
      }
      if (e.pointerId !== pointer) return;
      pinchId = null;
      if (!moved || e.timeStamp - lastTime > 100)
        orbit.current.velocityYaw = orbit.current.velocityPitch = 0;
      release();
    };
    const wheel = (e: WheelEvent) => {
      if (!enabled() || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      zoomOrbit(
        orbit.current,
        e.deltaY *
          (e.deltaMode === 1
            ? 16
            : e.deltaMode === 2
              ? canvas.clientHeight
              : 1),
      );
    };
    const context = (e: MouseEvent) => {
      if (enabled()) e.preventDefault();
    };
    const hidden = () => {
      if (document.hidden) cancel();
    };
    const lost = (e: PointerEvent) => {
      if (e.pointerId === pointer) cancel();
    };
    const unsubscribe = useAdventureSession.subscribe((s, old) => {
      if (s.panel || s.scope) cancel();
      if (
        !s.action ||
        s.action.id === old.action?.id ||
        s.action.name !== "camera:reset"
      )
        return;
      cancel();
      orbit.current = createOrbit();
      snap.current = true;
    });
    canvas.addEventListener("pointerdown", down);
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", cancel);
    canvas.addEventListener("lostpointercapture", lost);
    canvas.addEventListener("wheel", wheel, { passive: false });
    canvas.addEventListener("contextmenu", context);
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      unsubscribe();
      cancel();
      canvas.style.setProperty("touch-action", previousTouch);
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", cancel);
      canvas.removeEventListener("lostpointercapture", lost);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", context);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [canvas]);
  useFrame(({ camera }, raw) => {
    const store = useFourWheeler3dStore.getState(),
      session = useAdventureSession.getState();
    if (store.mode === "space" || store.mode === "planet") {
      seeded.current = false;
      return;
    }
    if (takeOneShot("camera")) {
      const next = cycleCameraPreset(session.cameraPreset),
        eyesOn = cameraPreset(next).firstPerson;
      useAdventureSession.setState({ cameraPreset: next });
      // One setting drives every first-person view, so the horse and the quad agree.
      if (store.progress.settings.helmetCam !== eyesOn)
        store.updateSettings({ helmetCam: eyesOn });
      store.setHint(
        eyesOn
          ? "Rider Eyes camera. You are looking right out of your own eyes!"
          : `${cameraPreset(next).name} camera. Drag the world to look around.`,
      );
    }
    const preset = useAdventureSession.getState().cameraPreset,
      position = playerPos.current,
      rotation = playerQuat.current,
      dt = Math.min(raw, 0.1),
      indoors = store.mode === "interior";
    if (previousMode.current !== store.mode) {
      previousMode.current = store.mode;
      seeded.current = false;
      firstPersonSeeded.current = false;
      orbit.current = createOrbit();
    }
    if (session.scope) {
      // On foot: the hunter's eyes. In an army ride: on top of the turret,
      // turning with the ride's heading only (lib/scopeAim.ts scopeMount).
      if (scopeMount.yawOnly) {
        yawEuler.current.setFromQuaternion(rotation, "YXZ");
        camera.quaternion.setFromEuler(yawEuler.current.set(0, yawEuler.current.y, 0, "YXZ"));
      } else camera.quaternion.copy(rotation);
      camera.position.set(position.x, position.y + scopeMount.height, position.z);
      if (scopeMount.forward) {
        const h = yawEuler.current.setFromQuaternion(rotation, "YXZ").y;
        camera.position.x += Math.sin(h) * scopeMount.forward;
        camera.position.z += Math.cos(h) * scopeMount.forward;
      }
      camera.rotateY(Math.PI);
      // Aiming turns the whole scope view; the crosshair stays in the middle.
      camera.rotateY(scopeLook.yaw);
      camera.rotateX(scopeLook.pitch);
      // Cold hands sway the whole view, so the crosshair still shows exactly
      // where the shot will go.
      if (scopeSway.amount > 0 && !reduced.current) {
        const t = performance.now() / 1000;
        camera.rotateY(Math.sin(t * 1.9) * scopeSway.amount * 0.35);
        camera.rotateX(Math.cos(t * 1.4) * scopeSway.amount * 0.35);
      }
      applyFov(camera, 25);
      // Remember the line through the crosshair for the next click.
      camera.updateMatrixWorld();
      const dir = camera.getWorldDirection(aimDirection.current);
      scopeRay.ox = camera.position.x;
      scopeRay.oy = camera.position.y;
      scopeRay.oz = camera.position.z;
      scopeRay.dx = dir.x;
      scopeRay.dy = dir.y;
      scopeRay.dz = dir.z;
      scopeRay.ok = true;
      seeded.current = false;
      firstPersonSeeded.current = false;
      return;
    }
    if (store.progress.settings.helmetCam || isFirstPersonPreset(preset)) {
      const eye = firstPersonEye(store.mode, tuning.chassis.height),
        speed = playerSpeedRef.current,
        onFoot = store.mode === "foot";
      yawEuler.current.setFromQuaternion(rotation, "YXZ");
      const targetYaw = yawEuler.current.y,
        targetPitch = Math.max(
          -FIRST_PERSON_MAX_PITCH,
          Math.min(FIRST_PERSON_MAX_PITCH, yawEuler.current.x),
        );
      if (!firstPersonSeeded.current) {
        firstPersonSeeded.current = true;
        headYaw.current = targetYaw;
        headPitch.current = targetPitch;
        headLean.current = 0;
        bobPhase.current = 0;
      }
      // The head follows the steering instead of being welded to it, so a hard
      // turn cannot whip the view round.
      const nextYaw = reduced.current
        ? targetYaw
        : dampAngle(headYaw.current, targetYaw, dt, FIRST_PERSON_YAW_RATE);
      const yawRate = dt > 0 ? angleDelta(headYaw.current, nextYaw) / dt : 0;
      headYaw.current = nextYaw;
      headPitch.current = reduced.current
        ? targetPitch
        : dampAngle(
            headPitch.current,
            targetPitch,
            dt,
            FIRST_PERSON_PITCH_RATE,
          );
      const lean =
        reduced.current || onFoot
          ? 0
          : leanForTurn(yawRate, speed, tuning.maxSpeed);
      headLean.current += (lean - headLean.current) * Math.min(1, dt * 6);
      bobPhase.current += Math.abs(speed) * dt;
      const bob =
        onFoot && !reduced.current ? headBob(bobPhase.current, speed) : 0;
      // In a car with doors (lib/carSeats.ts): the eyes of the seat you sit
      // in, and a head you turn round the cabin by dragging.
      const a = store.progress.adventure,
        car = store.mode === "vehicle" && a.activeVehicleId ? a.fleet[a.activeVehicleId] : undefined,
        seatEye = car ? myEye(car.type, car.id) : null;
      if (seatEye && car) {
        const lift = carDoorSpec(car.type)?.body === "built" ? bodyLift(car, tuning.wheelRadius) : 0;
        eyes.current.set(seatEye[0], seatEye[1] + lift, seatEye[2]);
      } else eyes.current.set(0, eye.height + bob, eye.forward);
      eyes.current.applyQuaternion(rotation).add(position);
      camera.position.copy(eyes.current);
      const look = seatEye ? insideLook : null;
      // Facing the ride's own forward is a half turn from its rotation, and
      // through that half turn the body pitch reads the other way round.
      yawEuler.current.set(
        // A seat's eyes look nearly level, over the dash and down the road.
        -headPitch.current - (look ? 0.05 : eye.pitch) + (look?.pitch ?? 0),
        headYaw.current + Math.PI + (look?.yaw ?? 0),
        headLean.current,
        "YXZ",
      );
      camera.up.set(0, 1, 0);
      camera.quaternion.setFromEuler(yawEuler.current);
      applyFov(camera, reduced.current ? 60 : fovForSpeed(speed, tuning.maxSpeed));
      seeded.current = false;
      return;
    }
    firstPersonSeeded.current = false;
    if (preset !== seenPreset.current) {
      seenPreset.current = preset;
      orbit.current = createOrbit();
      snap.current = true;
    }
    if (!store.isPaused && !session.panel) {
      advanceOrbit(orbit.current, dt, reduced.current, preset);
      // Free look drifts back behind a moving ride once left alone; parked
      // or on foot it stays where the player put it.
      swingBack(
        orbit.current,
        dt,
        store.mode === "vehicle" && Math.abs(playerSpeedRef.current) > 2,
        preset,
      );
    }
    const craft =
      store.progress.adventure.fleet[
        store.progress.adventure.activeVehicleId ?? ""
      ];
    const length =
      craft && ["boat", "aircraft", "deck"].includes(store.mode)
        ? transportTuning(craft.type).length
        : store.mode === "train"
          ? 16
          : tuning.chassis.length;
    yawEuler.current.setFromQuaternion(rotation, "YXZ");
    // The camera swings round behind the ride a moment after it turns, so in
    // a corner you see a little of its side, the way a chase car would.
    const heading = yawEuler.current.y,
      onWheels = store.mode === "vehicle",
      speedNow = playerSpeedRef.current,
      fresh = orbit.current.dragging || snap.current || !seeded.current;
    const previousYaw = followYaw.current;
    followYaw.current =
      fresh || reduced.current
        ? heading
        : dampAngle(followYaw.current, heading, dt, FOLLOW_YAW_RATE);
    const turnRate =
      dt > 0 && !fresh ? angleDelta(previousYaw, followYaw.current) / dt : 0;
    const framing = onWheels
      ? vehicleChaseFraming(tuning.chassis.length, tuning.chassis.height)
      : null;
    const lookUp = framing ? framing.lookUp : 1;
    presetCameraTarget(
      position,
      followYaw.current,
      length,
      preset,
      orbit.current,
      desired.current,
      lookUp,
      framing
        ? framing.distance * speedPullBack(speedNow, tuning.maxSpeed)
        : undefined,
    );
    // A sea car changing (car to boat, boat to submarine): swing round to
    // the side for a moment so you see the wheels tuck and the bow and
    // propeller come out, then settle back behind.
    if (store.mode === "boat" && !reduced.current && !orbit.current.dragging) {
      const sea = useSea.getState();
      const t = (performance.now() - sea.since) / SEA_SWING_MS;
      if (sea.rideId && sea.from !== sea.mode && t > 0 && t < 1) {
        const a = SEA_SWING * Math.sin(Math.PI * t);
        const dx = desired.current.x - position.x,
          dz = desired.current.z - position.z;
        const c = Math.cos(a),
          sn = Math.sin(a);
        desired.current.x = position.x + dx * c - dz * sn;
        desired.current.z = position.z + dx * sn + dz * c;
      }
    }
    if (indoors) {
      const radius = Math.max(3, Math.min(6, 4.8 * orbit.current.zoom)),
        pitch = Math.max(0.22, Math.min(0.85, 0.56 + orbit.current.pitch)),
        yaw = yawEuler.current.y + orbit.current.yaw;
      desired.current.x = position.x - Math.sin(yaw) * Math.cos(pitch) * radius;
      desired.current.z = position.z - Math.cos(yaw) * Math.cos(pitch) * radius;
      desired.current.y = position.y + 1.25 + Math.sin(pitch) * radius;
    }
    // On foot outdoors, free look sits over your right shoulder at head
    // height, so the "+" in the middle points where your head does.
    const shoulderView =
      store.mode === "foot" && !indoors && isFreeLookPreset(preset);
    if (shoulderView) {
      footShoulderOffset(desired.current, position, shoulder.current);
      desired.current.x += shoulder.current.x;
      desired.current.z += shoulder.current.z;
      // Rise with the look point, so the view keeps the same downward angle
      // and the "+" still lands on the ground a few steps ahead of you.
      desired.current.y += FOOT_LOOK_HEIGHT - lookUp;
    } else shoulder.current.x = shoulder.current.z = 0;
    seat.current.set(
      position.x + shoulder.current.x,
      position.y + (indoors ? 1.25 : shoulderView ? FOOT_LOOK_HEIGHT : lookUp),
      position.z + shoulder.current.z,
    );
    // In a room with a ceiling (the yacht cabin), a wall or tall furniture
    // right behind you would drop the view into your own eyes. Swing round,
    // or look down from higher up, to the first angle with room to show you
    // (lib/interiorCamera.ts). The last good angle is tried first, so the
    // view doesn't flick between two.
    const room = indoors ? interiorCamera.room : null;
    if (room && ray.current) {
      const radius = Math.max(3, Math.min(6, 4.8 * orbit.current.zoom)),
        basePitch = Math.max(0.22, Math.min(0.85, 0.56 + orbit.current.pitch)),
        baseYaw = yawEuler.current.y + orbit.current.yaw;
      const offsets = [roomYaw.current, ...ROOM_YAWS.filter((o) => o !== roomYaw.current)];
      let best: { x: number; y: number; z: number; flat: number; off: number } | null = null;
      search: for (const off of offsets)
        for (const pitch of [basePitch, 1.05]) {
          const yaw = baseYaw + off;
          const c = clampToRoom(
            {
              x: position.x - Math.sin(yaw) * Math.cos(pitch) * radius,
              y: position.y + 1.25 + Math.sin(pitch) * radius,
              z: position.z - Math.cos(yaw) * Math.cos(pitch) * radius,
            },
            room,
          );
          direction.current.set(c.x - seat.current.x, c.y - seat.current.y, c.z - seat.current.z);
          const len = direction.current.length();
          if (len < 0.001) continue;
          direction.current.multiplyScalar(1 / len);
          Object.assign(ray.current.origin, seat.current);
          Object.assign(ray.current.dir, direction.current);
          const hit = world.castRay(
            ray.current,
            len,
            true,
            rapier.QueryFilterFlags.EXCLUDE_DYNAMIC |
              rapier.QueryFilterFlags.EXCLUDE_KINEMATIC |
              rapier.QueryFilterFlags.EXCLUDE_SENSORS,
          );
          const stop = hit ? Math.max(0.5, hit.timeOfImpact - CLEARANCE) : len;
          const x = seat.current.x + direction.current.x * stop,
            y = seat.current.y + direction.current.y * stop,
            z = seat.current.z + direction.current.z * stop;
          const flat = Math.hypot(x - seat.current.x, z - seat.current.z);
          if (!best || flat > best.flat) best = { x, y, z, flat, off };
          if (flat >= ROOM_MIN_BOOM) break search;
        }
      if (best) {
        desired.current.x = best.x;
        desired.current.y = best.y;
        desired.current.z = best.z;
        roomYaw.current = best.off;
      }
    }
    direction.current.set(
      desired.current.x - seat.current.x,
      desired.current.y - seat.current.y,
      desired.current.z - seat.current.z,
    );
    const reach = direction.current.length();
    if (ray.current && reach > 0.001) {
      direction.current.multiplyScalar(1 / reach);
      Object.assign(ray.current.origin, seat.current);
      Object.assign(ray.current.dir, direction.current);
      const hit = world.castRay(
        ray.current,
        reach,
        true,
        rapier.QueryFilterFlags.EXCLUDE_DYNAMIC |
          rapier.QueryFilterFlags.EXCLUDE_KINEMATIC |
          rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      );
      if (hit) {
        const stop = Math.max(0.5, hit.timeOfImpact - CLEARANCE);
        desired.current.x = seat.current.x + direction.current.x * stop;
        desired.current.y = seat.current.y + direction.current.y * stop;
        desired.current.z = seat.current.z + direction.current.z * stop;
      }
    }
    // A room with a ceiling keeps the lens inside it (lib/interiorCamera.ts).
    if (room) clampToRoom(desired.current, room);
    // A sea car as a submarine (lib/seaCar.ts): the camera dives with it and
    // stays under the surface, so you see the coral, not the waves from above.
    if (store.mode === "boat" && useSea.getState().mode === "sub" && position.y < -0.5)
      desired.current.y = Math.min(desired.current.y, position.y + 1.6, -0.6);
    if (
      indoors &&
      Math.hypot(
        desired.current.x - seat.current.x,
        desired.current.z - seat.current.z,
      ) < 1.8
    ) {
      camera.position.set(position.x, position.y + 1.55, position.z);
      camera.quaternion.copy(rotation);
      camera.rotateY(Math.PI);
      applyFov(camera, 68);
      seeded.current = false;
      return;
    }
    // Direct manipulation is exact while held. Preset switches do not sweep through the scenery.
    const direct = orbit.current.dragging || snap.current || !seeded.current;
    if (direct) {
      x.current = { value: desired.current.x - position.x, velocity: 0 };
      y.current = { value: desired.current.y, velocity: 0 };
      z.current = { value: desired.current.z - position.z, velocity: 0 };
      lookSide.current = 0;
      seeded.current = true;
      snap.current = false;
    }
    const nx =
        position.x +
        springStep(x.current, desired.current.x - position.x, dt, SPRING),
      ny = springStep(y.current, desired.current.y, dt, HEIGHT_SPRING),
      nz =
        position.z +
        springStep(z.current, desired.current.z - position.z, dt, SPRING);
    // A roofed ride slamming into a tree (lib/treeCrashSession.ts).
    if (cameraJolt.id !== seenJolt.current) {
      seenJolt.current = cameraJolt.id;
      if (!indoors && !reduced.current) {
        shakeAge.current = 0;
        shakeMagnitude.current = 0.12 + 0.1 * cameraJolt.strength;
      }
    }
    const report = landing.current;
    if (report.id !== seenLanding.current) {
      seenLanding.current = report.id;
      if (!indoors && !reduced.current && report.airtime >= 0.3) {
        shakeAge.current = 0;
        shakeMagnitude.current = Math.min(0.18, report.airtime * 0.15);
      }
    }
    if (!indoors && !reduced.current && shakeAge.current < 1) {
      shakeAge.current += dt;
      shakeOffset(shakeAge.current, shakeMagnitude.current, shake.current);
    } else {
      shake.current.x = shake.current.y = 0;
    }
    camera.position.set(nx + shake.current.x, ny + shake.current.y, nz);
    // Collision also constrains the interpolated position, so a spring cannot lag inside a wall.
    if (ray.current) {
      direction.current.copy(camera.position).sub(seat.current);
      const distance = direction.current.length();
      if (distance > 0.001) {
        direction.current.multiplyScalar(1 / distance);
        Object.assign(ray.current.origin, seat.current);
        Object.assign(ray.current.dir, direction.current);
        const hit = world.castRay(
          ray.current,
          distance,
          true,
          rapier.QueryFilterFlags.EXCLUDE_DYNAMIC |
            rapier.QueryFilterFlags.EXCLUDE_KINEMATIC |
            rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        );
        if (hit) {
          camera.position
            .copy(seat.current)
            .addScaledVector(
              direction.current,
              Math.max(0.5, hit.timeOfImpact - CLEARANCE),
            );
          x.current.value = camera.position.x - position.x;
          y.current.value = camera.position.y;
          z.current.value = camera.position.z - position.z;
          x.current.velocity = y.current.velocity = z.current.velocity = 0;
        }
      }
    }
    // Never through the ceiling or a wall of a room (the spring included).
    if (room) clampToRoom(camera.position, room);
    // Driving into a toy hauler: stay under its garage roof (lib/toyHauler.ts).
    if (toyHaulerCamera.pose) clampToGarage(camera.position, toyHaulerCamera.pose);
    // Look a little into the turn, and a little ahead once moving.
    const side =
      onWheels && !reduced.current && !indoors
        ? turnLookOffset(turnRate, speedNow)
        : 0;
    lookSide.current += (side - lookSide.current) * Math.min(1, dt * 4);
    const ahead = onWheels
      ? Math.min(1.5, Math.abs(speedNow) * 0.08) * Math.sign(speedNow)
      : 0;
    const fy = followYaw.current;
    // The ride's left is +X turned by its heading: (cos, -sin) in x and z.
    lookAt.current.set(
      seat.current.x +
        Math.sin(fy) * ahead +
        Math.cos(fy) * lookSide.current,
      seat.current.y,
      seat.current.z +
        Math.cos(fy) * ahead -
        Math.sin(fy) * lookSide.current,
    );
    // The Stunt Park's loop and wall-ride: blend to a side view outside the track.
    const stunt = indoors ? null : stuntCameraView(seat.current, dt);
    if (stunt) {
      camera.position.lerp(stunt.pos, stunt.weight);
      lookAt.current.lerp(stunt.look, stunt.weight);
    }
    camera.up.set(0, 1, 0);
    camera.lookAt(lookAt.current);
    // Free look tipped past level: the camera sits low and tilts up at the sky.
    const tilt = indoors ? 0 : lookUpTilt(preset, orbit.current);
    if (tilt > 0) camera.rotateX(tilt);
    applyFov(
      camera,
      indoors
        ? 68
        : reduced.current
          ? 60
          : fovForSpeed(playerSpeedRef.current, tuning.maxSpeed),
    );
  });
  return null;
}
function applyFov(camera: THREE.Camera, value: number) {
  const perspective = camera as THREE.PerspectiveCamera;
  if (
    !perspective.isPerspectiveCamera ||
    Math.abs(perspective.fov - value) < 0.05
  )
    return;
  perspective.fov = value;
  perspective.updateProjectionMatrix();
}
export default ChaseCamera;
