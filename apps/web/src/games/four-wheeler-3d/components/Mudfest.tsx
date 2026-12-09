"use client";
/**
 * MUDFEST: the mud park's buildings and props (layout in lib/mudfest.ts).
 *
 * The muddy ground, bogs, deep pit and trail loop are painted by the terrain
 * shader from MUD_PATCHES, and the hill is real terrain, so this file only
 * adds what stands on top: the hill winch tower with its cable and hook
 * post, spectator bleachers by the main bog, hay bales, tire stacks and
 * flags along the trail, the Mudfest car wash, the entrance sign and the
 * campground. Everything is only drawn when you are near the park.
 */
import { SolidBoxes } from "./architecture/SolidBoxes";
import type { Solid } from "./architecture/kit";
import { useEffect, useMemo, useRef, useState } from "react";
import { getGameAudio, type GameAudioChannel } from "@/shared/lib/audio";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import {
  HILL_DOWN,
  HILL_HOOK_POST,
  HILL_TOWER,
  MUDFEST_BLEACHERS,
  MUDFEST_CAR_WASH,
  MUDFEST_CENTER,
  MUDFEST_HALF,
  MUDFEST_MARKERS,
} from "../lib/mudfest";
import {
  ATTACH_RANGE,
  HILL_HINTS,
  hillWinch,
  stepCarry,
  unhook,
  useHillCarry,
} from "../lib/hillWinch";
import { CarWash } from "./CarWash";
import { MudfestSign } from "./MudfestSign";
import { MudfestCampground } from "./MudfestCampground";
import { MudfestGround } from "./MudfestGround";
import { MudfestRow, ShowRide } from "./MudfestRow";
import { MudfestSwamp } from "./MudfestSwamp";
import { RvTown } from "./RvTown";

/** Draw the park when the player is this close to its middle, meters. */
const SHOW_RANGE = MUDFEST_HALF + 260;

// ---------------------------------------------------------------------------
// Shared materials, made once.
// ---------------------------------------------------------------------------

const mats = {
  steel: new THREE.MeshStandardMaterial({ color: "#c9a227", metalness: 0.55, roughness: 0.45 }),
  steelDark: new THREE.MeshStandardMaterial({ color: "#3a3f42", metalness: 0.7, roughness: 0.4 }),
  galv: new THREE.MeshStandardMaterial({ color: "#a7adb0", metalness: 0.8, roughness: 0.35 }),
  concrete: new THREE.MeshStandardMaterial({ color: "#8d8b84", roughness: 0.95 }),
  cable: new THREE.MeshStandardMaterial({ color: "#2b2d2f", metalness: 0.6, roughness: 0.5 }),
  mudSmear: new THREE.MeshStandardMaterial({ color: "#4a3220", roughness: 0.9 }),
  plank: new THREE.MeshStandardMaterial({ color: "#b8bcbf", metalness: 0.75, roughness: 0.32 }),
  hay: new THREE.MeshStandardMaterial({ color: "#c7a85a", roughness: 1 }),
  hayDark: new THREE.MeshStandardMaterial({ color: "#a2833d", roughness: 1 }),
  tire: new THREE.MeshStandardMaterial({ color: "#1c1c1c", roughness: 0.92 }),
  pole: new THREE.MeshStandardMaterial({ color: "#d9d9d4", roughness: 0.6 }),
  flagOrange: new THREE.MeshStandardMaterial({ color: "#f06a1d", roughness: 0.8, side: THREE.DoubleSide }),
  flagYellow: new THREE.MeshStandardMaterial({ color: "#f2c230", roughness: 0.8, side: THREE.DoubleSide }),
  stripe: new THREE.MeshStandardMaterial({ color: "#111111", roughness: 0.6 }),
};

function signTexture(lines: string[], bg: string, fg: string) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 256);
  x.strokeStyle = fg;
  x.lineWidth = 10;
  x.strokeRect(10, 10, 492, 236);
  x.fillStyle = fg;
  x.textAlign = "center";
  x.textBaseline = "middle";
  lines.forEach((line, i) => {
    x.font = `900 ${i === 0 ? 64 : 40}px Arial, Helvetica, sans-serif`;
    x.fillText(line, 256, 256 / (lines.length + 1) * (i + 1), 470);
  });
  // A few mud flecks, it is Mudfest after all.
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(70,45,25,${0.3 + Math.random() * 0.5})`;
    x.beginPath();
    x.arc(Math.random() * 512, 180 + Math.random() * 76, 2 + Math.random() * 7, 0, Math.PI * 2);
    x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------------------------------------------------------------------------
// The hill winch: tower, drum, cable, hook post.
// ---------------------------------------------------------------------------

const CABLE_SEGMENTS = 24;
const up = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpDir = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const yawQuat = new THREE.Quaternion();
const forward = new THREE.Vector3();
const segMatrix = new THREE.Matrix4();
const segScale = new THREE.Vector3();
const segP0 = new THREE.Vector3();
const bumperDown = new THREE.Vector3();
const segP1 = new THREE.Vector3();

/** A simple reel motor whine, only while the cable is pulling. */
function useReelSound() {
  // A sub-mix on the shared game audio bus, so clips hear it too.
  const audio = useRef<{ channel: GameAudioChannel; gain: GainNode; osc: OscillatorNode } | null>(null);
  useEffect(() => () => {
    audio.current?.osc.stop();
    audio.current?.channel.dispose();
    audio.current = null;
  }, []);
  return (on: boolean, strain: number) => {
    const enabled = useFourWheeler3dStore.getState().progress.settings.soundEnabled;
    if (on && enabled && !audio.current && typeof window !== "undefined") {
      const channel = getGameAudio()?.channel("four-wheeler-3d:reel");
      if (!channel) return;
      const ctx = channel.context;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.value = 70;
      filter.type = "lowpass";
      filter.frequency.value = 420;
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(channel.input);
      osc.start();
      audio.current = { channel, gain, osc };
    }
    const a = audio.current;
    if (!a) return;
    const now = a.channel.context.currentTime;
    const target = on && enabled ? 0.05 + 0.04 * strain : 0;
    a.gain.gain.setTargetAtTime(target, now, 0.15);
    a.osc.frequency.setTargetAtTime(62 + 26 * strain, now, 0.2);
    if (!on && a.gain.gain.value < 0.002) {
      a.osc.stop();
      a.channel.dispose();
      audio.current = null;
    }
  };
}

function HillWinch() {
  const { playerPos, playerQuat } = useGameContext();
  const topY = heightAt(HILL_TOWER.x, HILL_TOWER.z);
  const postY = heightAt(HILL_HOOK_POST.x, HILL_HOOK_POST.z);
  // The tower faces down the hill (its drum axle runs across the slope).
  const facing = Math.atan2(HILL_DOWN.x, HILL_DOWN.z);
  const drum = useRef<THREE.Group>(null);
  const cable = useRef<THREE.InstancedMesh>(null);
  const hook = useRef<THREE.Group>(null);
  const carryGroup = useRef<THREE.Group>(null);
  // The parked ride being dragged up from the tower (lib/hillWinch.ts).
  const carriedId = useHillCarry((s) => s.id);
  const carried = useFourWheeler3dStore((s) =>
    carriedId ? s.progress.adventure.fleet[carriedId] ?? null : null,
  );
  const reel = useReelSound();
  const postSign = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: signTexture(["HILL WINCH", "Drive up and press E", "to hook on"], "#f2c230", "#1d1d1d"),
      }),
    [],
  );
  const towerSign = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: signTexture(["MUDFEST HILL", "WINCH"], "#1d1d1d", "#f2c230"),
      }),
    [],
  );
  /** Where the cable leaves the drum, in world space. */
  const drumTop = useMemo(() => {
    const local = new THREE.Vector3(0, 4.6, 0.9).applyAxisAngle(up, facing);
    return new THREE.Vector3(HILL_TOWER.x + local.x, topY + local.y, HILL_TOWER.z + local.z);
  }, [facing, topY]);

  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.1);
    const store = useFourWheeler3dStore.getState();
    const a = store.progress.adventure;
    let hooked = hillWinch.rideId ? a.fleet[hillWinch.rideId] : null;
    const driving =
      Boolean(hooked) && store.mode === "vehicle" && a.activeVehicleId === hillWinch.rideId;
    // Attached from the tower but driven off (or gone): the hook drops back
    // to the post.
    if (
      hooked &&
      hillWinch.armed &&
      Math.hypot(hooked.position.x - HILL_HOOK_POST.x, hooked.position.z - HILL_HOOK_POST.z) >
        ATTACH_RANGE + 6
    ) {
      unhook();
      hillWinch.hookDown = true;
      hooked = null;
    }
    if (hillWinch.rideId && !hooked) {
      unhook();
      hillWinch.hookDown = true;
    }
    // "Winch up" on a parked ride: drag it up the slope here.
    const carry = stepCarry(dt);
    if ((carry === "arrived" || carry === "stalled") && hillWinch.carry && hooked) {
      const c = hillWinch.carry,
        id = hooked.id;
      store.updateProgress((p) => {
        const v = p.adventure.fleet[id];
        if (!v) return p;
        return {
          ...p,
          adventure: {
            ...p.adventure,
            fleet: {
              ...p.adventure.fleet,
              [id]: { ...v, position: { ...v.position, x: c.x, y: heightAt(c.x, c.z), z: c.z }, heading: c.heading },
            },
          },
        };
      });
      unhook();
      store.setHint(carry === "arrived" ? HILL_HINTS.carryTop : HILL_HINTS.stalled);
    }
    const c = hillWinch.carry;
    const g = carryGroup.current;
    if (c && g) {
      // Sit on the slope: tilt to the ground under it, nose up the hill.
      const e = 1.2;
      tmpDir
        .set(
          heightAt(c.x - e, c.z) - heightAt(c.x + e, c.z),
          2 * e,
          heightAt(c.x, c.z - e) - heightAt(c.x, c.z + e),
        )
        .normalize();
      tmpQuat.setFromUnitVectors(up, tmpDir);
      yawQuat.setFromAxisAngle(up, c.heading);
      g.quaternion.copy(tmpQuat).multiply(yawQuat);
      g.position.set(c.x, c.y, c.z);
      g.updateMatrixWorld();
    }
    if (g) g.visible = Boolean(c);
    // Where the cable ends: on the ride's front bumper, at the hook post, or
    // reeled up on the tower.
    if (c && g && hooked) {
      const chassis = tuningFor(hooked.type).chassis;
      tmpB.set(0, chassis.height * 0.55, chassis.length / 2 + 0.2).applyMatrix4(g.matrixWorld);
    } else if (hooked && !driving) {
      // Attached and waiting: the hook is on the parked ride's front bumper.
      const chassis = tuningFor(hooked.type).chassis;
      tmpB.set(
        hooked.position.x + Math.sin(hooked.heading) * (chassis.length / 2 + 0.2),
        heightAt(hooked.position.x, hooked.position.z) + chassis.height * 0.55,
        hooked.position.z + Math.cos(hooked.heading) * (chassis.length / 2 + 0.2),
      );
    } else if (hooked && driving) {
      const chassis = tuningFor(hooked.type).chassis;
      const len = chassis.length;
      forward.set(0, 0, 1).applyQuaternion(playerQuat.current);
      tmpB.copy(playerPos.current).addScaledVector(forward, len / 2 + 0.2);
      // The winch point on the front bumper, low, not up by the handlebars.
      tmpB.addScaledVector(bumperDown.set(0, 1, 0).applyQuaternion(playerQuat.current), -chassis.height * 0.45);
    } else if (hillWinch.hookDown) {
      tmpB.set(HILL_HOOK_POST.x, postY + 1.35, HILL_HOOK_POST.z);
    } else {
      tmpB.copy(drumTop).add(tmpDir.set(0, -1.4, 0));
    }
    const pulling = Boolean(c) || (Boolean(hooked) && driving && !hillWinch.armed);
    if (drum.current && pulling) drum.current.rotation.x += dt * 2.6;
    reel(pulling, pulling ? 1 : 0);

    // The cable: taut while pulling, a lazy sag while it waits.
    const m = cable.current;
    if (m) {
      tmpA.copy(drumTop);
      const span = tmpA.distanceTo(tmpB);
      const sag = pulling ? 0 : Math.min(3, span * 0.04);
      for (let i = 0; i < CABLE_SEGMENTS; i++) {
        const t0 = i / CABLE_SEGMENTS,
          t1 = (i + 1) / CABLE_SEGMENTS;
        segP0.lerpVectors(tmpA, tmpB, t0);
        segP1.lerpVectors(tmpA, tmpB, t1);
        segP0.y -= sag * 4 * t0 * (1 - t0);
        segP1.y -= sag * 4 * t1 * (1 - t1);
        tmpDir.subVectors(segP1, segP0);
        const length = tmpDir.length();
        tmpQuat.setFromUnitVectors(up, tmpDir.normalize());
        segScale.set(1, length, 1);
        segMatrix.compose(segP0.add(segP1).multiplyScalar(0.5), tmpQuat, segScale);
        m.setMatrixAt(i, segMatrix);
      }
      m.instanceMatrix.needsUpdate = true;
    }
    if (hook.current) {
      hook.current.position.copy(tmpB);
      // In the Rider Eyes view the hook can sit right under your nose: hide it.
      hook.current.visible = camera.position.distanceTo(tmpB) > 1.1;
    }
  });

  return (
    <group name="mudfest-hill-winch">
      {/* The tower on the hilltop: concrete footing, steel lattice, drum. */}
      <RigidBody type="fixed" colliders={false} position={[HILL_TOWER.x, topY, HILL_TOWER.z]} rotation={[0, facing, 0]}>
        <CuboidCollider args={[1.6, 2.8, 1.6]} position={[0, 2.8, 0]} />
        <mesh position={[0, 0.25, 0]} receiveShadow castShadow material={mats.concrete}>
          <boxGeometry args={[3.6, 0.6, 3.6]} />
        </mesh>
        {[-1, 1].flatMap((sx) =>
          [-1, 1].map((sz) => (
            <mesh
              key={`${sx}${sz}`}
              position={[sx * 1.15, 2.7, sz * 1.15]}
              rotation={[-sz * 0.06, 0, sx * 0.06]}
              castShadow
              material={mats.steel}
            >
              <boxGeometry args={[0.22, 4.9, 0.22]} />
            </mesh>
          )),
        )}
        {[1.2, 2.6, 4].map((y) =>
          [0, 1, 2, 3].map((side) => (
            <mesh
              key={`${y}-${side}`}
              position={[
                side === 0 ? 1.1 : side === 1 ? -1.1 : 0,
                y,
                side === 2 ? 1.1 : side === 3 ? -1.1 : 0,
              ]}
              rotation={[0, side < 2 ? Math.PI / 2 : 0, 0.75]}
              material={mats.steel}
            >
              <boxGeometry args={[2.9, 0.09, 0.09]} />
            </mesh>
          )),
        )}
        <mesh position={[0, 5.15, 0]} castShadow material={mats.steelDark}>
          <boxGeometry args={[2.8, 0.2, 2.8]} />
        </mesh>
        {/* The drum, with its cable wraps and flanges, and the motor box. */}
        <group ref={drum} position={[0, 4.6, 0.6]}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow material={mats.cable}>
            <cylinderGeometry args={[0.5, 0.5, 1.3, 24]} />
          </mesh>
          {[-0.7, 0.7].map((x) => (
            <mesh key={x} position={[x, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.steel}>
              <cylinderGeometry args={[0.78, 0.78, 0.08, 24]} />
            </mesh>
          ))}
          <mesh position={[0, 0.55, 0]} material={mats.steelDark}>
            <boxGeometry args={[0.12, 0.12, 0.12]} />
          </mesh>
        </group>
        <mesh position={[-1.05, 4.6, -0.4]} castShadow material={mats.steelDark}>
          <boxGeometry args={[0.7, 0.8, 0.9]} />
        </mesh>
        <mesh position={[0, 3.2, 1.22]} material={towerSign}>
          <planeGeometry args={[2, 1]} />
        </mesh>
        {/* Mud splashed up the footing and legs. */}
        <mesh position={[0, 0.62, 1.81]} material={mats.mudSmear}>
          <boxGeometry args={[3.4, 0.12, 0.02]} />
        </mesh>
      </RigidBody>

      {/* The hook post at the bottom of the slope. */}
      <RigidBody type="fixed" colliders={false} position={[HILL_HOOK_POST.x, postY, HILL_HOOK_POST.z]} rotation={[0, facing, 0]}>
        <CylinderCollider args={[0.8, 0.18]} position={[0, 0.8, 0]} />
        <mesh position={[0, 0.15, 0]} material={mats.concrete} receiveShadow>
          <cylinderGeometry args={[0.55, 0.65, 0.3, 16]} />
        </mesh>
        {Array.from({ length: 6 }, (_, i) => (
          <mesh key={i} position={[0, 0.45 + i * 0.22, 0]} material={i % 2 ? mats.stripe : mats.flagYellow}>
            <cylinderGeometry args={[0.13, 0.13, 0.22, 12]} />
          </mesh>
        ))}
        <mesh position={[0, 1.45, 0]} material={mats.galv}>
          <torusGeometry args={[0.16, 0.04, 8, 16]} />
        </mesh>
        <group position={[1.1, 1.3, 0]}>
          <mesh position={[0, -0.7, 0]} material={mats.galv}>
            <cylinderGeometry args={[0.04, 0.04, 1.6, 8]} />
          </mesh>
          <mesh position={[0, 0.25, 0.03]} material={postSign}>
            <planeGeometry args={[1.2, 0.6]} />
          </mesh>
        </group>
      </RigidBody>

      {/* The cable and its hook. */}
      <instancedMesh ref={cable} args={[undefined, undefined, CABLE_SEGMENTS]} material={mats.cable} frustumCulled={false}>
        <cylinderGeometry args={[0.03, 0.03, 1, 6]} />
      </instancedMesh>
      {/* The parked ride on the cable, dragged up by "Winch up". */}
      <group ref={carryGroup} visible={false}>
        {carried && (
          <ShowRide
            type={carried.type}
            parts={carried.parts ?? []}
            paint={carried.paint}
            position={[0, 0, 0]}
            heading={0}
            mud={carried.mud}
          />
        )}
      </group>
      <group ref={hook}>
        <mesh rotation={[0, 0, Math.PI]} material={mats.galv}>
          <torusGeometry args={[0.12, 0.035, 8, 16, Math.PI * 1.4]} />
        </mesh>
      </group>
    </group>
  );
}

// ---------------------------------------------------------------------------
// Bleachers and trail markers.
// ---------------------------------------------------------------------------

function Bleachers() {
  const y = heightAt(MUDFEST_BLEACHERS.x, MUDFEST_BLEACHERS.z);
  const rows = 6,
    length = 14;
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[MUDFEST_BLEACHERS.x, y, MUDFEST_BLEACHERS.z]}
      rotation={[0, MUDFEST_BLEACHERS.heading, 0]}
    >
      <CuboidCollider args={[length / 2, 1.6, 2.6]} position={[0, 1.6, 0.2]} />
      {Array.from({ length: rows }, (_, r) => (
        <group key={r} position={[0, 0.5 + r * 0.45, -2.2 + r * 0.8]}>
          {/* Seat plank and foot plank. */}
          <mesh castShadow receiveShadow material={mats.plank}>
            <boxGeometry args={[length, 0.06, 0.3]} />
          </mesh>
          <mesh position={[0, -0.35, -0.38]} receiveShadow material={mats.plank}>
            <boxGeometry args={[length, 0.05, 0.36]} />
          </mesh>
        </group>
      ))}
      {[-6.6, -3.3, 0, 3.3, 6.6].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 1.6, 0.2]} rotation={[0.52, 0, 0]} castShadow material={mats.galv}>
            <boxGeometry args={[0.1, 0.1, 5.2]} />
          </mesh>
          <mesh position={[0, 1.6, 2.4]} material={mats.galv}>
            <boxGeometry args={[0.1, 3.2, 0.1]} />
          </mesh>
          <mesh position={[0, 3.6, 2.4]} material={mats.galv}>
            <boxGeometry args={[0.06, 1, 0.06]} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 4.05, 2.4]} material={mats.galv}>
        <boxGeometry args={[length, 0.06, 0.06]} />
      </mesh>
    </RigidBody>
  );
}

/** Hay bales, tire stacks and course flags along the trail loop. */
function TrailMarkers() {
  const hay = useRef<THREE.InstancedMesh>(null),
    tires = useRef<THREE.InstancedMesh>(null),
    poles = useRef<THREE.InstancedMesh>(null),
    flags = useRef<THREE.InstancedMesh>(null);
  const groups = useMemo(() => {
    const out = { hay: [] as THREE.Matrix4[], tires: [] as THREE.Matrix4[], poles: [] as THREE.Matrix4[], flags: [] as { m: THREE.Matrix4; base: THREE.Vector3; h: number }[], solids: [] as Solid[] };
    const q = new THREE.Quaternion(),
      s = new THREE.Vector3(1, 1, 1),
      p = new THREE.Vector3();
    for (const mk of MUDFEST_MARKERS) {
      const y = heightAt(mk.x, mk.z);
      q.setFromAxisAngle(up, -mk.heading);
      if (mk.kind === "hay") {
        for (let i = 0; i < 2; i++) {
          const off = (i - 0.5) * 1.3;
          p.set(mk.x + Math.sin(mk.heading) * off, y + 0.42, mk.z - Math.cos(mk.heading) * off);
          out.hay.push(new THREE.Matrix4().compose(p, q, s));
          out.solids.push({ center: [p.x, p.y, p.z], half: [0.6, 0.42, 0.3], yaw: -mk.heading });
        }
      } else if (mk.kind === "tires") {
        for (let i = 0; i < 3; i++) {
          p.set(mk.x, y + 0.14 + i * 0.27, mk.z);
          out.tires.push(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), s));
        }
        out.solids.push({ center: [mk.x, y + 0.42, mk.z], half: [0.55, 0.42, 0.55], yaw: 0 });
      } else {
        p.set(mk.x, y + 1.25, mk.z);
        out.poles.push(new THREE.Matrix4().compose(p, q, s));
        out.solids.push({ center: [p.x, p.y, p.z], half: [0.06, 1.25, 0.06], yaw: 0 });
        out.flags.push({ m: new THREE.Matrix4(), base: new THREE.Vector3(mk.x, y + 2.15, mk.z), h: mk.heading });
      }
    }
    return out;
  }, []);
  useEffect(() => {
    const set = (mesh: THREE.InstancedMesh | null, list: THREE.Matrix4[]) => {
      if (!mesh) return;
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.instanceMatrix.needsUpdate = true;
    };
    set(hay.current, groups.hay);
    set(tires.current, groups.tires);
    set(poles.current, groups.poles);
  }, [groups]);
  const e = useMemo(() => new THREE.Euler(), []);
  const q = useMemo(() => new THREE.Quaternion(), []);
  const s1 = useMemo(() => new THREE.Vector3(1, 1, 1), []);
  useFrame(({ clock }) => {
    const m = flags.current;
    if (!m) return;
    groups.flags.forEach((f, i) => {
      // Flags flutter in the breeze.
      e.set(0, -f.h + Math.sin(clock.elapsedTime * 3 + i) * 0.25, Math.sin(clock.elapsedTime * 5 + i * 2) * 0.05);
      q.setFromEuler(e);
      f.m.compose(f.base, q, s1);
      m.setMatrixAt(i, f.m);
    });
    m.instanceMatrix.needsUpdate = true;
  });
  const flagGeometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0.3, 0, 0, -0.3, 0, 0.9, 0, 0]), 3));
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <group name="mudfest-trail-markers">
      <SolidBoxes solids={groups.solids} name="mudfest-markers" />
      <instancedMesh ref={hay} args={[undefined, mats.hay, Math.max(1, groups.hay.length)]} castShadow receiveShadow>
        <boxGeometry args={[1.2, 0.84, 0.6]} />
      </instancedMesh>
      <instancedMesh ref={tires} args={[undefined, mats.tire, Math.max(1, groups.tires.length)]} castShadow>
        <torusGeometry args={[0.42, 0.16, 10, 20]} />
      </instancedMesh>
      <instancedMesh ref={poles} args={[undefined, mats.pole, Math.max(1, groups.poles.length)]}>
        <cylinderGeometry args={[0.025, 0.025, 2.5, 6]} />
      </instancedMesh>
      <instancedMesh ref={flags} args={[flagGeometry, mats.flagOrange, Math.max(1, groups.flags.length)]} frustumCulled={false} />
    </group>
  );
}

/** The whole park, drawn only when you are near it. */
export function Mudfest() {
  const { playerPos } = useGameContext();
  const [near, setNear] = useState(false);
  const timer = useRef(0);
  useFrame((_, dt) => {
    timer.current += dt;
    if (timer.current < 0.5) return;
    timer.current = 0;
    const d = Math.hypot(
      playerPos.current.x - MUDFEST_CENTER.x,
      playerPos.current.z - MUDFEST_CENTER.z,
    );
    const next = near ? d < SHOW_RANGE + 40 : d < SHOW_RANGE;
    if (next !== near) setNear(next);
  });
  if (!near) return null;
  return (
    <group name="mudfest">
      <MudfestGround />
      <HillWinch />
      <Bleachers />
      <TrailMarkers />
      <CarWash at={MUDFEST_CAR_WASH} />
      <MudfestSign />
      <MudfestCampground />
      <MudfestRow />
      <MudfestSwamp />
      <RvTown />
    </group>
  );
}

export default Mudfest;
