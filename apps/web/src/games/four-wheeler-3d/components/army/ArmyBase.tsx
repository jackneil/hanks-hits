"use client";

/**
 * The army base in the world. Only built when the player comes within about
 * 420 m (Hank's Mac stays fast everywhere else); further out a handful of
 * plain blocks stand in for it so you can still see it from the air.
 *
 * Inside: every building merged per material, colliders, the gate barrier
 * that lifts when you drive up, the ARMY BASE sign, the flag on its pole,
 * the spinning radar, sandbag rings, jersey barriers, ammo crates, the
 * display tanks and trucks, the base's own AA guns, the shooting range's
 * pop-up targets and the target houses that explode (components/army/ArmyFx).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useGameContext } from "../../lib/gameContext";
import { heightAt } from "../../lib/terrain";
import { materialFor } from "../architecture/materials";
import {
  ARMY_BASE,
  ARMY_BUILDINGS,
  ARMY_GATE,
  ARMY_SIGN,
  BASE_DEFENSES,
  FLAGPOLE,
  MOTOR_POOL,
  POPUP_TARGETS,
  SHOWPIECES,
  STORE_LOT,
  TARGET_HOUSES,
  TURRET_PADS,
  armyBuilding,
  atArmyVaultPoint,
  distanceToArmyBase,
} from "../../lib/armyBase";
import { armyArchitecture, armyColliders, gateCollider } from "./armyArchitecture";
import { camoNetTexture, flagTexture, signTexture } from "./armyTextures";
import { ArmyModel, armyGunInfo, type ArmyRig } from "./ArmyModel";
import { armyRuntime } from "../../lib/armySession";
import { useFourWheeler3dStore } from "../../lib/store";
import { armyBaseParkedRides, tidyArmyGarage } from "../../lib/armyEconomy";
import { isSceneryRideBorrowed, registerSceneryRide } from "../../lib/sceneryRides";
import { militarySpec } from "../../lib/armyCatalog";
import { CAMO_PAINT } from "../../lib/armyCamo";
import { ArmyGarrison } from "./ArmyGarrison";

/** Mount the full base inside this distance, drop it past the second. */
const MOUNT_IN = 420;
const MOUNT_OUT = 480;

export const armyFloorY = () => heightAt(ARMY_BASE.x, ARMY_BASE.z);

export function ArmyBase() {
  const { playerPos } = useGameContext();
  const [near, setNear] = useState(false);
  const clock = useRef(0);
  useFrame((_, dt) => {
    clock.current += dt;
    if (clock.current < 0.5) return;
    clock.current = 0;
    const d = distanceToArmyBase(playerPos.current.x, playerPos.current.z);
    if (!near && d < MOUNT_IN) setNear(true);
    else if (near && d > MOUNT_OUT) setNear(false);
  });
  const y = useMemo(() => armyFloorY(), []);
  return (
    <group name="army-base" position={[ARMY_BASE.x, y, ARMY_BASE.z]}>
      {near ? <BaseDetail /> : <BaseFar />}
    </group>
  );
}

/** Far away: one box per building and the runway strip. */
function BaseFar() {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    ARMY_BUILDINGS.forEach((b, i) => {
      o.position.set(b.x - ARMY_BASE.x, b.h / 2, b.z - ARMY_BASE.z);
      o.scale.set(b.w, b.h, b.d);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.count = ARMY_BUILDINGS.length;
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, []);
  return (
    <>
      <instancedMesh ref={ref} args={[undefined, undefined, ARMY_BUILDINGS.length]}>
        <boxGeometry />
        <meshStandardMaterial color="#8d8f78" roughness={0.9} />
      </instancedMesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[ARMY_BASE.half * 2, ARMY_BASE.half * 2]} />
        <meshStandardMaterial color="#a89e84" roughness={1} />
      </mesh>
    </>
  );
}

function BaseDetail() {
  const parts = useMemo(() => armyArchitecture(), []);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  const colliders = useMemo(() => armyColliders(), []);
  return (
    <>
      <group name="army-architecture">
        {parts.map(({ key, geometry }) => (
          <mesh
            key={key}
            geometry={geometry}
            material={materialFor(key)}
            castShadow={!key.startsWith("glass") && !key.startsWith("concrete|#b3a7")}
            receiveShadow
          />
        ))}
      </group>
      <RigidBody type="fixed" colliders={false} name="army-base-walls">
        {colliders.map((c, i) => (
          <CuboidCollider key={i} args={c.half} position={c.at} />
        ))}
      </RigidBody>
      <Signs />
      <CamoNet />
      <Flag />
      <GateArm />
      <GateBlock />
      <Radar />
      <Sandbags />
      <Barriers />
      <Crates />
      <Parked />
      <BaseGuns />
      <PopupTargets />
      <TargetHouses />
      <GarageRooms />
      {/* People are drawn in world space, so undo the base offset. */}
      <group position={[-ARMY_BASE.x, -armyFloorY(), -ARMY_BASE.z]}>
        <ArmyGarrison />
      </group>
    </>
  );
}

const L = (p: { x: number; z: number }): [number, number] => [p.x - ARMY_BASE.x, p.z - ARMY_BASE.z];

function SignBoard({
  text,
  sub,
  at,
  yaw,
  w,
  h,
  posts = true,
}: {
  text: string;
  sub?: string;
  at: [number, number, number];
  yaw: number;
  w: number;
  h: number;
  posts?: boolean;
}) {
  const tex = useMemo(() => signTexture(text, { sub }), [text, sub]);
  return (
    <group position={at} rotation={[0, yaw, 0]}>
      <mesh castShadow>
        <boxGeometry args={[w + 0.2, h + 0.2, 0.12]} />
        <meshStandardMaterial color="#2a2d24" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.065]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0, -0.065]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[w, h]} />
        <meshStandardMaterial map={tex} roughness={0.7} />
      </mesh>
      {posts &&
        [-1, 1].map((s) => (
          <mesh key={s} position={[s * w * 0.4, -at[1] / 2, 0]} castShadow>
            <boxGeometry args={[0.25, at[1], 0.25]} />
            <meshStandardMaterial color="#4b4f45" roughness={0.6} metalness={0.4} />
          </mesh>
        ))}
    </group>
  );
}

function Signs() {
  const [sx, sz] = L(ARMY_SIGN);
  const store = armyBuilding("armyStore"),
    garage = armyBuilding("armyGarageHall"),
    hut = armyBuilding("armyHut"),
    house = armyBuilding("armyHouse"),
    command = armyBuilding("commandCenter");
  const [stx, stz] = L(store),
    [gx, gz] = L(garage),
    [hx, hz] = L(hut),
    [hsx, hsz] = L(house),
    [cx, cz] = L(command);
  return (
    <>
      {/* The big entrance sign, facing the road as you drive in. */}
      <SignBoard text="ARMY BASE" sub="AUTHORIZED VEHICLES ONLY" at={[sx, 3.4, sz]} yaw={-Math.PI / 2} w={9} h={2.4} />
      <SignBoard text="ARMY SPORTSMANSHIP" sub="EVERY ARMY THING · CAMO EVERYTHING" at={[stx, store.h + 0.9, stz - store.d / 2 - 0.25]} yaw={Math.PI} w={store.w * 0.8} h={1.7} posts={false} />
      <SignBoard text="ARMY GARAGE" at={[gx, garage.h - 1, gz + garage.d / 2 + 0.25]} yaw={0} w={12} h={1.8} posts={false} />
      <SignBoard text="BRIEFING HUT" at={[hx - hut.w / 2 - 0.4, hut.h + 0.4, hz]} yaw={-Math.PI / 2} w={3.4} h={0.8} posts={false} />
      <SignBoard text="ARMY HOUSE" at={[hsx, 3.4, hsz + house.d / 2 + 2.2]} yaw={0} w={3.2} h={0.6} posts={false} />
      <SignBoard text="COMMAND CENTER" at={[cx, command.h - 0.9, cz - command.d / 2 - 0.25]} yaw={Math.PI} w={10} h={1.2} posts={false} />
      <SignBoard text="SHOOTING RANGE" sub="TARGETS ONLY · STAY BEHIND THE LINE" at={[44, 2.6, -18]} yaw={-Math.PI / 2} w={5} h={1.4} />
      <SignBoard text="ARMY GARAGE" sub="SEARCH & CALL OUT YOUR RIDES" at={[-68, 2.3, -40.5]} yaw={0} w={3.2} h={1.0} posts={false} />
    </>
  );
}

function CamoNet() {
  const canopy = armyBuilding("armyCanopy");
  const [x, z] = L(canopy);
  const tex = useMemo(() => {
    const t = camoNetTexture().clone();
    t.repeat.set(3, 3);
    t.needsUpdate = true;
    return t;
  }, []);
  const geom = useMemo(() => {
    // A sagging net: a plane bent down between the poles.
    const g = new THREE.PlaneGeometry(canopy.w + 2, canopy.d + 2, 16, 12).rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / ((canopy.w + 2) / 2),
        v = p.getZ(i) / ((canopy.d + 2) / 2);
      const sag = (1 - Math.abs(Math.cos(u * Math.PI))) * 0.25 + (1 - v * v) * 0.35;
      p.setY(i, -sag + (Math.abs(v) > 0.9 ? -0.4 : 0));
    }
    g.computeVertexNormals();
    return g;
  }, [canopy]);
  return (
    <mesh geometry={geom} position={[x, canopy.h + 0.05, z]} castShadow receiveShadow>
      <meshStandardMaterial map={tex} alphaTest={0.4} side={THREE.DoubleSide} roughness={1} />
    </mesh>
  );
}

function Flag() {
  const [x, z] = L(FLAGPOLE);
  const tex = useMemo(() => flagTexture(), []);
  const cloth = useRef<THREE.Mesh>(null);
  const base = useRef<Float32Array | null>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    const mesh = cloth.current;
    if (!mesh) return;
    t.current += dt;
    const p = mesh.geometry.attributes.position;
    base.current ??= Float32Array.from(p.array as ArrayLike<number>);
    for (let i = 0; i < p.count; i++) {
      const fx = base.current[i * 3] + 1.5;
      p.setZ(i, Math.sin(fx * 1.6 - t.current * 4) * 0.12 * fx);
    }
    p.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
  });
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 7, 0]} castShadow>
        <cylinderGeometry args={[0.06, 0.1, 14, 10]} />
        <meshStandardMaterial color="#d9dbd5" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, 14.05, 0]}>
        <sphereGeometry args={[0.15, 10, 8]} />
        <meshStandardMaterial color="#d9b441" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh ref={cloth} position={[1.58, 12.8, 0]} castShadow>
        <planeGeometry args={[3, 1.9, 16, 4]} />
        <meshStandardMaterial map={tex} side={THREE.DoubleSide} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.3, 0]}>
        <cylinderGeometry args={[1.2, 1.3, 0.6, 16]} />
        <meshStandardMaterial color="#cfc8b8" roughness={0.9} />
      </mesh>
    </group>
  );
}

export const useOwnsBase = () =>
  useFourWheeler3dStore((s) => s.progress.adventure.armyBaseOwned === true);

/**
 * The gate: a red and white barrier arm and a rolling chain-link gate. Both
 * stay shut (and solid) until you buy the base; then the gate rolls aside and
 * the arm lifts whenever you come up to it.
 */
function GateArm() {
  const { playerPos } = useGameContext();
  const owned = useOwnsBase();
  const arm = useRef<THREE.Group>(null);
  const slide = useRef<THREE.Group>(null);
  const [gx, gz] = L(ARMY_GATE);
  const stripes = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 16;
    const g = c.getContext("2d")!;
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? "#f4f2ec" : "#c8241c";
      g.fillRect(i * 32, 0, 32, 16);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, []);
  useFrame((_, dt) => {
    const d = Math.hypot(playerPos.current.x - ARMY_GATE.x, playerPos.current.z - ARMY_GATE.z);
    const k = 1 - Math.exp(-2.5 * dt);
    if (arm.current) {
      const want = owned && d < 30 ? 1.35 : 0;
      arm.current.rotation.x += (want - arm.current.rotation.x) * k;
    }
    if (slide.current) {
      const want = owned ? 15 : 0;
      slide.current.position.z += (want - slide.current.position.z) * k * 0.8;
    }
  });
  return (
    <group position={[gx, 0, gz - 6.6]}>
      <mesh position={[0, 0.6, 0]} castShadow>
        <boxGeometry args={[0.5, 1.2, 0.5]} />
        <meshStandardMaterial color="#e8c22a" roughness={0.6} />
      </mesh>
      <group ref={arm} position={[0, 1.1, 0]}>
        <mesh position={[0, 0, 6.6]} castShadow>
          <boxGeometry args={[0.14, 0.14, 13]} />
          <meshStandardMaterial map={stripes} roughness={0.5} />
        </mesh>
      </group>
      <mesh position={[0, 0.5, 13.4]}>
        <boxGeometry args={[0.2, 1, 0.2]} />
        <meshStandardMaterial color="#e8c22a" roughness={0.6} />
      </mesh>
      {/* The rolling gate, just inside the arm. It slides along the fence. */}
      <group position={[1.2, 0, 6.6]}>
        <group ref={slide}>
          <mesh position={[0, 1.4, 0]}>
            <boxGeometry args={[0.06, 2.6, 14]} />
            <meshStandardMaterial color="#9aa09a" metalness={0.7} roughness={0.45} transparent opacity={0.55} />
          </mesh>
          {[-7, -3.5, 0, 3.5, 7].map((z) => (
            <mesh key={z} position={[0, 1.4, z]} castShadow>
              <boxGeometry args={[0.12, 2.8, 0.12]} />
              <meshStandardMaterial color="#6d726b" metalness={0.7} roughness={0.4} />
            </mesh>
          ))}
          {[0.15, 2.7].map((y) => (
            <mesh key={y} position={[0, y, 0]} castShadow>
              <boxGeometry args={[0.12, 0.12, 14.2]} />
              <meshStandardMaterial color="#6d726b" metalness={0.7} roughness={0.4} />
            </mesh>
          ))}
          {[-5, 5].map((z) => (
            <mesh key={z} position={[0, 0.12, z]}>
              <cylinderGeometry args={[0.18, 0.18, 0.12, 12]} />
              <meshStandardMaterial color="#222" />
            </mesh>
          ))}
        </group>
      </group>
      {/* Solid until the base is yours: nobody walks or drives through. */}
    </group>
  );
}

/** Solid until the base is yours: nobody walks or drives through the gate. */
function GateBlock() {
  const owned = useOwnsBase();
  const c = gateCollider(owned);
  if (!c) return null;
  return (
    <RigidBody type="fixed" colliders={false} name="army-gate-closed">
      <CuboidCollider args={c.half} position={c.at} />
    </RigidBody>
  );
}

/**
 * The garage rooms and hangars hold the rides stored in your Army Garage as
 * real parked rides (Fleet.tsx draws them; walk in and "Get in"). Old saves
 * kept them all at one hidden vault point: move those into free rooms.
 */
function GarageRooms() {
  const waiting = useFourWheeler3dStore((s) =>
    Object.values(s.progress.adventure.fleet).some((v) => v.parked && atArmyVaultPoint(v.position)),
  );
  useEffect(() => {
    if (!waiting) return;
    const store = useFourWheeler3dStore.getState();
    const next = tidyArmyGarage(store.progress.adventure);
    if (next) store.updateProgress((p) => ({ ...p, adventure: next }));
  }, [waiting]);
  return null;
}

function Radar() {
  const radar = armyBuilding("radar");
  const [x, z] = L(radar);
  const dish = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (dish.current) dish.current.rotation.y += dt * 0.8;
  });
  return (
    <group ref={dish} position={[x, radar.h + 0.6, z]}>
      <mesh position={[0, 0.8, 0]} rotation={[0.35, 0, 0]} castShadow>
        <boxGeometry args={[5.5, 1.6, 0.25]} />
        <meshStandardMaterial color="#d6d8d2" metalness={0.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.2, 0]}>
        <cylinderGeometry args={[0.3, 0.4, 0.6, 10]} />
        <meshStandardMaterial color="#555a50" metalness={0.6} roughness={0.5} />
      </mesh>
    </group>
  );
}

/** One instanced mesh from a list of [x, y, z, yaw] placements. */
function Instanced({
  placements,
  geometry,
  material,
}: {
  placements: [number, number, number, number, number?][];
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const o = new THREE.Object3D();
    placements.forEach(([x, y, z, yaw, s], i) => {
      o.position.set(x, y, z);
      o.rotation.set(0, yaw, 0);
      o.scale.setScalar(s ?? 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [placements]);
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, placements.length]}
      castShadow
      receiveShadow
    />
  );
}

const bagGeometry = new THREE.CapsuleGeometry(0.16, 0.38, 3, 8).rotateZ(Math.PI / 2).scale(1, 0.8, 1.2);
const bagMaterial = new THREE.MeshStandardMaterial({ color: "#a59272", roughness: 1 });

function Sandbags() {
  const placements = useMemo(() => {
    const out: [number, number, number, number][] = [];
    const ring = (cx: number, cz: number, r: number, layers: number, gap = 0) => {
      const n = Math.floor((Math.PI * 2 * r) / 0.62);
      for (let l = 0; l < layers; l++)
        for (let i = 0; i < n; i++) {
          const a = ((i + (l % 2) * 0.5) / n) * Math.PI * 2;
          if (gap && Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) < 0.4) continue;
          out.push([cx + Math.cos(a) * r, 0.14 + l * 0.24, cz + Math.sin(a) * r, -a + Math.PI / 2]);
        }
    };
    for (const p of [...BASE_DEFENSES, ...TURRET_PADS]) {
      const [x, z] = L(p);
      ring(x, z, 3.2, 4, Math.PI);
    }
    const line = (x1: number, z1: number, x2: number, z2: number, layers: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1),
        n = Math.floor(len / 0.62),
        yaw = Math.atan2(x2 - x1, z2 - z1) + Math.PI / 2;
      for (let l = 0; l < layers; l++)
        for (let i = 0; i <= n; i++) {
          const t = (i + (l % 2) * 0.5) / n;
          out.push([x1 + (x2 - x1) * t, 0.14 + l * 0.24, z1 + (z2 - z1) * t, yaw]);
        }
    };
    // Gate checkpoint, firing line front, and a bunker wall by the hut.
    line(-140, -10, -140, -16, 4);
    line(-140, 10, -140, 16, 4);
    line(55, -14, 55, 20, 3);
    line(-26, -40, -14, -40, 3);
    return out;
  }, []);
  return (
    <>
      <Instanced placements={placements} geometry={bagGeometry} material={bagMaterial} />
      <PropColliders boxes={sandbagBoxes} />
    </>
  );
}

/** Solid sandbags: each ring as 10 short walls (gap side left open), each line as one wall. */
const sandbagBoxes: PropBox[] = (() => {
  const out: PropBox[] = [];
  for (const p of [...BASE_DEFENSES, ...TURRET_PADS]) {
    const [x, z] = L(p);
    for (let i = 0; i < 10; i++) {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.5) continue;
      out.push({ at: [x + Math.cos(a) * 3.2, 0.5, z + Math.sin(a) * 3.2], half: [0.3, 0.5, 1.05], yaw: -a });
    }
  }
  const line = (x1: number, z1: number, x2: number, z2: number) =>
    out.push({ at: [(x1 + x2) / 2, 0.5, (z1 + z2) / 2], half: [0.3, 0.5, Math.hypot(x2 - x1, z2 - z1) / 2 + 0.3], yaw: Math.atan2(x2 - x1, z2 - z1) });
  line(-140, -10, -140, -16);
  line(-140, 10, -140, 16);
  line(55, -14, 55, 20);
  line(-26, -40, -14, -40);
  return out;
})();

type PropBox = { at: [number, number, number]; half: [number, number, number]; yaw: number };
/** Fixed colliders for props: you cannot walk or drive through them. */
function PropColliders({ boxes }: { boxes: PropBox[] }) {
  return (
    <RigidBody type="fixed" colliders={false}>
      {boxes.map((b, i) => (
        <CuboidCollider key={i} args={b.half} position={b.at} rotation={[0, b.yaw, 0]} />
      ))}
    </RigidBody>
  );
}

const jerseyGeometry = (() => {
  const s = new THREE.Shape([
    new THREE.Vector2(-0.3, 0),
    new THREE.Vector2(0.3, 0),
    new THREE.Vector2(0.18, 0.3),
    new THREE.Vector2(0.1, 0.8),
    new THREE.Vector2(-0.1, 0.8),
    new THREE.Vector2(-0.18, 0.3),
  ]);
  return new THREE.ExtrudeGeometry(s, { depth: 3, bevelEnabled: false }).translate(0, 0, -1.5);
})();

function Barriers() {
  const placements = useMemo(() => {
    const out: [number, number, number, number][] = [];
    // A chicane outside the gate, then rows along the fuel depot.
    for (let i = 0; i < 4; i++) out.push([-160 + i * 5, 0, (i % 2 ? 1 : -1) * 3.5, 0]);
    for (let i = 0; i < 10; i++) out.push([103 + i * 3.1, 0, 128, Math.PI / 2]);
    for (let i = 0; i < 8; i++) out.push([-30 + i * 3.1, 0, -46, Math.PI / 2]);
    for (let i = 0; i < 6; i++) out.push([30 + i * 3.1, 0, 30, Math.PI / 2]);
    return out;
  }, []);
  const mat = useMemo(() => materialFor("concrete|#c9c5bb"), []);
  const boxes = useMemo<PropBox[]>(
    () => placements.map(([x, , z, yaw]) => ({ at: [x, 0.4, z], half: [0.3, 0.4, 1.5], yaw })),
    [placements],
  );
  return (
    <>
      <Instanced placements={placements} geometry={jerseyGeometry} material={mat} />
      <PropColliders boxes={boxes} />
    </>
  );
}

const crateGeometry = new THREE.BoxGeometry(1.2, 0.8, 0.8);
const crateMaterial = new THREE.MeshStandardMaterial({ color: "#59613c", roughness: 0.8 });
const barrelGeometry = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 14);
const barrelMaterial = new THREE.MeshStandardMaterial({ color: "#3f4a2c", roughness: 0.6, metalness: 0.3 });

function Crates() {
  const crates = useMemo(() => {
    const out: [number, number, number, number][] = [];
    const stack = (x: number, z: number, n: number) => {
      for (let i = 0; i < n; i++) out.push([x + (i % 3) * 1.25, 0.4 + Math.floor(i / 6) * 0.8, z + Math.floor((i % 6) / 3) * 0.85, 0]);
    };
    stack(-74, -64, 9);
    stack(40, -64, 12);
    stack(85, -64, 6);
    stack(78, 95, 12);
    stack(-60, 70, 6);
    return out;
  }, []);
  const barrels = useMemo(() => {
    const out: [number, number, number, number][] = [];
    for (let i = 0; i < 12; i++) out.push([100 + (i % 6) * 0.7, 0.45, 110 + Math.floor(i / 6) * 0.7, 0]);
    for (let i = 0; i < 6; i++) out.push([-75 + (i % 3) * 0.7, 0.45, -48 + Math.floor(i / 3) * 0.7, 0]);
    return out;
  }, []);
  const boxes = useMemo<PropBox[]>(
    () => [
      ...crates.map(([x, y, z]): PropBox => ({ at: [x, y, z], half: [0.6, 0.4, 0.4], yaw: 0 })),
      ...barrels.map(([x, y, z]): PropBox => ({ at: [x, y, z], half: [0.3, 0.45, 0.3], yaw: 0 })),
    ],
    [crates, barrels],
  );
  return (
    <>
      <Instanced placements={crates} geometry={crateGeometry} material={crateMaterial} />
      <Instanced placements={barrels} geometry={barrelGeometry} material={barrelMaterial} />
      <PropColliders boxes={boxes} />
    </>
  );
}

/**
 * Rides standing around the base. The Army Sportsmanship lot is always a
 * for-sale display (solid; it shows its price, you cannot drive it). The motor
 * pool and showpieces are always rideable: before you buy the base they are
 * scenery rides you can borrow ("Get in", lib/sceneryRides.ts); after, they
 * are your own fleet rides (Fleet.tsx draws them), so these copies step aside.
 */
function Parked() {
  const owned = useOwnsBase();
  const lot = useMemo(() => STORE_LOT.map((p) => ({ ...p, heading: Math.PI })), []);
  const rides = useMemo(() => armyBaseParkedRides(), []);
  return (
    <>
      {lot.map((p, i) => {
        const [x, z] = L(p);
        const half = armyGunInfo(p.type).half;
        return (
          <group key={`lot-${i}`} position={[x, 0, z]} rotation={[0, p.heading, 0]}>
            <ArmyModel type={p.type} shadows={i < 2} />
            <RigidBody type="fixed" colliders={false}>
              <CuboidCollider args={half} position={[0, half[1], 0]} />
            </RigidBody>
            <PriceCard type={p.type} half={half} />
          </group>
        );
      })}
      {!owned && rides.map((r) => <BaseScenery key={r.id} ride={r} />)}
    </>
  );
}

/** A for-sale card standing in front of each lot ride. */
function PriceCard({ type, half }: { type: string; half: readonly number[] }) {
  const spec = militarySpec(type);
  const tex = useMemo(
    () =>
      signTexture(spec?.label ?? type, {
        sub: spec ? `FOR SALE · $${spec.price.toLocaleString("en-US")} · BUY INSIDE` : "FOR SALE",
      }),
    [spec, type],
  );
  return (
    <group position={[0, 1.2, half[2] + 1.6]}>
      <mesh>
        <boxGeometry args={[2.6, 1.0, 0.06]} />
        <meshStandardMaterial color="#2a2d24" />
      </mesh>
      <mesh position={[0, 0, 0.035]}>
        <planeGeometry args={[2.5, 0.9]} />
        <meshStandardMaterial map={tex} />
      </mesh>
      <mesh position={[0, -0.85, 0]}>
        <boxGeometry args={[0.08, 0.8, 0.08]} />
        <meshStandardMaterial color="#4b4f45" />
      </mesh>
    </group>
  );
}

/** One borrowable army ride (before the base is bought): solid, "Get in". */
function BaseScenery({ ride }: { ride: { id: string; type: string; x: number; z: number; heading: number } }) {
  const borrowed = useFourWheeler3dStore((s) => isSceneryRideBorrowed(s.progress.adventure, ride.id));
  const half = useMemo(() => armyGunInfo(ride.type).half as unknown as [number, number, number], [ride.type]);
  useEffect(
    () =>
      registerSceneryRide({
        id: ride.id,
        type: ride.type,
        paint: CAMO_PAINT,
        position: { x: ride.x, y: armyFloorY(), z: ride.z },
        heading: ride.heading,
        half,
      }),
    [ride, half],
  );
  if (borrowed) return null;
  const [x, z] = L(ride);
  return (
    <group position={[x, 0, z]} rotation={[0, ride.heading, 0]}>
      <ArmyModel type={ride.type} shadows={false} />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={half} position={[0, half[1], 0]} />
      </RigidBody>
    </group>
  );
}

/** The base's own AA guns. In a war they swing toward the robots. */
function BaseGuns() {
  return (
    <>
      {BASE_DEFENSES.map((p, i) => (
        <BaseGun key={i} at={p} index={i} />
      ))}
    </>
  );
}

function BaseGun({ at, index }: { at: { x: number; z: number }; index: number }) {
  const rig = useRef<ArmyRig | null>(null);
  const onRig = useCallback((r: ArmyRig | null) => {
    rig.current = r;
  }, []);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    const turret = rig.current?.turret;
    if (!turret) return;
    let want = Math.sin(t.current * 0.2 + index) * 1.2;
    const war = armyRuntime.war;
    if (war) {
      let best = 130;
      for (const r of war.robots) {
        if (!r.alive) continue;
        const d = Math.hypot(r.x - at.x, r.z - at.z);
        if (d < best) {
          best = d;
          want = Math.atan2(r.x - at.x, r.z - at.z);
        }
      }
    }
    const cur = turret.rotation.y;
    turret.rotateY(Math.atan2(Math.sin(want - cur), Math.cos(want - cur)) * Math.min(1, dt * 2));
  });
  const [x, z] = L(at);
  return (
    <group position={[x, 0, z]}>
      <ArmyModel type="army-aaturret" onRig={onRig} shadows={false} />
    </group>
  );
}

let targetTexture: THREE.Texture | null = null;
const targetFace = () => {
  if (targetTexture) return targetTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2efe4";
  g.fillRect(0, 0, 128, 128);
  for (const [r, col] of [[60, "#d92b2b"], [46, "#f2efe4"], [32, "#d92b2b"], [18, "#f2efe4"], [8, "#d92b2b"]] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.arc(64, 64, r, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  targetTexture = t;
  return t;
};

/** Bullseye boards on the range: they fall flat when hit, then pop back up. */
function PopupTargets() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame((_, dt) => {
    POPUP_TARGETS.forEach((t, i) => {
      const g = refs.current[i];
      if (!g) return;
      const down = armyRuntime.popupsDown.has(t.id);
      const want = down ? -Math.PI / 2 : 0;
      g.rotation.z += (want - g.rotation.z) * (1 - Math.exp(-(down ? 14 : 4) * dt));
    });
  });
  return (
    <>
      {POPUP_TARGETS.map((t, i) => {
        const [x, z] = L(t);
        return (
          <group key={t.id} position={[x, 0, z]}>
            <mesh position={[0, 0.2, 0]}>
              <boxGeometry args={[0.5, 0.4, 1.6]} />
              <meshStandardMaterial color="#3f4532" roughness={0.9} />
            </mesh>
            <group ref={(g) => { refs.current[i] = g; }} position={[0, 0.4, 0]}>
              <mesh position={[0, 0.9, 0]} rotation={[0, -Math.PI / 2, 0]} castShadow>
                <planeGeometry args={[1.4, 1.4]} />
                <meshStandardMaterial map={targetFace()} side={THREE.DoubleSide} roughness={0.9} />
              </mesh>
              <mesh position={[0.03, 0.9, 0]}>
                <boxGeometry args={[0.04, 1.5, 1.5]} />
                <meshStandardMaterial color="#b8a37c" roughness={0.9} />
              </mesh>
            </group>
          </group>
        );
      })}
    </>
  );
}

/** Plywood and block target houses. You cannot go in. They blow up and come back. */
function TargetHouses() {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    TARGET_HOUSES.forEach((h, i) => {
      const g = refs.current[i];
      if (g) g.visible = !armyRuntime.housesDown.has(h.id);
    });
  });
  return (
    <>
      {TARGET_HOUSES.map((h, i) => {
        const [x, z] = L(h);
        return (
          <group key={h.id}>
            {/* The slab stays when the house is blown away. */}
            <mesh position={[x, 0.1, z]} receiveShadow>
              <boxGeometry args={[h.w + 1, 0.2, h.d + 1]} />
              <meshStandardMaterial color="#9a958a" roughness={1} />
            </mesh>
            <group ref={(g) => { refs.current[i] = g; }} position={[x, 0, z]}>
              <mesh position={[0, h.h / 2 + 0.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[h.w, h.h, h.d]} />
                <meshStandardMaterial color={i % 2 ? "#c9a77b" : "#b7b0a2"} roughness={0.95} />
              </mesh>
              {/* Dark empty windows and a doorway: nobody inside, ever. */}
              {[-1, 1].map((s) => (
                <mesh key={s} position={[-h.w / 2 - 0.01, 2.4, s * 1.8]} rotation={[0, -Math.PI / 2, 0]}>
                  <planeGeometry args={[1.1, 0.9]} />
                  <meshStandardMaterial color="#1b1a18" roughness={1} />
                </mesh>
              ))}
              <mesh position={[0, h.h + 0.35, 0]} castShadow>
                <boxGeometry args={[h.w + 0.5, 0.3, h.d + 0.5]} />
                <meshStandardMaterial color="#6f6a5d" roughness={0.9} />
              </mesh>
              {/* A big bullseye painted on the side facing the firing line. */}
              <mesh position={[-h.w / 2 - 0.02, 2.4, 0]} rotation={[0, -Math.PI / 2, 0]}>
                <planeGeometry args={[1.6, 1.6]} />
                <meshStandardMaterial map={targetFace()} transparent opacity={0.9} roughness={0.9} />
              </mesh>
            </group>
          </group>
        );
      })}
    </>
  );
}
