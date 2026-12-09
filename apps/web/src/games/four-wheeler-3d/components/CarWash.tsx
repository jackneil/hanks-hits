"use client";
/**
 * The car wash, built like a real in-bay "rollover" automatic: two block
 * walls and a roof, a gantry on rails that rolls back and forth over the
 * ride, soft cloth brushes that spin and press in on the sides and roof,
 * presoak and rinse jets, a soap arch, foam that covers the ride and rinses
 * off the top first, and drips running off a shiny wet ride afterwards.
 *
 * `CarWash` draws the building (Buildings.tsx mounts it). `CarWashRuntime`
 * runs the wash cycle, the hose and the live mud look of the ride you are in
 * (Activities.tsx mounts it, so it runs anywhere in the world).
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import { useActivitiesSession } from "../lib/activitiesSession";
import {
  advanceWash,
  createWashState,
  inWashBay,
  WASH_BAY,
  washedMud,
  washedTrailerMud,
  washLive,
  washLook,
} from "../lib/carWash";
import { hoseStep, mudLedger, tireMudLevel } from "../lib/mud";
import { liveMudFx } from "../lib/stuck";
import {
  clearRideSurface,
  setRideSurface,
} from "./models/materials";
import type { FleetVehicle } from "../lib/adventureTypes";

// ---------------------------------------------------------------------------
// The ride box: where the live mud, foam and shine are drawn.
// ---------------------------------------------------------------------------

type RideBox = { half: THREE.Vector3; centerY: number; top: number };
const boxCache = new Map<string, RideBox>();
/** The ride's body box, in its own frame, generous enough to hold the model. */
function rideBox(type: string): RideBox {
  let box = boxCache.get(type);
  if (!box) {
    const t = tuningFor(type);
    const bottom = -(
      t.chassis.height / 2 +
      t.suspension.restLength +
      Math.max(t.wheelRadius, t.rearWheelRadius ?? 0) * 2 +
      0.25
    );
    const top = t.chassis.height / 2 + 2.2;
    box = {
      half: new THREE.Vector3(
        t.chassis.width / 2 + 0.45,
        (top - bottom) / 2,
        t.chassis.length / 2 + 0.5,
      ),
      centerY: (top + bottom) / 2,
      top: t.chassis.height / 2 + 0.6,
    };
    boxCache.set(type, box);
  }
  return box;
}

/** The ride the hose is pointed at, and how wet it is. */
const hose = { id: "" as string, wet: 0, told: false };
const UP = new THREE.Vector3(0, 1, 0);
const scratchQuat = new THREE.Quaternion();
const scratchPos = new THREE.Vector3();
const scratchEuler = new THREE.Euler();
const UNIT = new THREE.Vector3(1, 1, 1);
const IDLE_WASH = createWashState();
// Per-frame scratch for the foam and drips, made once.
const rideMatrix = new THREE.Matrix4();
const local = new THREE.Vector3();

/**
 * The parked ride in front of the hose nozzle: within reach and roughly in
 * the direction the kid is spraying.
 */
function hoseTarget(
  fleet: Record<string, FleetVehicle>,
  pos: THREE.Vector3,
  heading: number,
): FleetVehicle | null {
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  let best: FleetVehicle | null = null,
    bestDistance = Infinity;
  for (const v of Object.values(fleet)) {
    if (!v.parked) continue;
    const dx = v.position.x - pos.x,
      dz = v.position.z - pos.z,
      d = Math.hypot(dx, dz);
    if (d > 7.5 || d < 0.01) continue;
    // In front of the kid, inside a wide cone (the stream fans out).
    if ((dx * fx + dz * fz) / d < 0.45) continue;
    if (d < bestDistance) {
      best = v;
      bestDistance = d;
    }
  }
  return best;
}

export function CarWashRuntime() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const clock = useRef(0);
  useFrame((_, raw) => {
    const store = useFourWheeler3dStore.getState();
    const dt = store.isPaused || !store.hasStarted ? 0 : Math.min(raw, 0.1);
    clock.current += dt;
    const a = store.progress.adventure,
      active = a.fleet[a.activeVehicleId ?? ""],
      inRide = Boolean(active && store.mode === "vehicle"),
      pos = playerPos.current;
    const trailer = active?.hitch ? a.fleet[active.hitch] : undefined;
    const liveMud = active ? (mudLedger.get(active.id) ?? active.mud) : 0;
    const liveTrailerMud = trailer
      ? (mudLedger.get(trailer.id) ?? trailer.mud)
      : 0;

    // The wash cycle.
    const request = washLive.request;
    washLive.request = false;
    const { state, event } = advanceWash(washLive.state, {
      dt,
      inBay: inRide && inWashBay(pos.x, pos.z),
      speed: playerSpeedRef.current,
      mud: liveMud,
      trailerMud: liveTrailerMud,
      request,
    });
    washLive.state = state;
    if (active && state.phase === "washing") {
      mudLedger.set(active.id, washedMud(state, liveMud), active.mud);
      if (trailer)
        mudLedger.set(
          trailer.id,
          washedTrailerMud(state, liveTrailerMud),
          trailer.mud,
        );
    }
    if (event === "start")
      store.setHint("🫧 Car wash on! Stay in the bay and watch it scrub.");
    if (event === "need-bay")
      store.setHint("🫧 Pull into the car wash bay to start the wash.");
    if (event === "done" || event === "left") {
      const left = active ? (mudLedger.get(active.id) ?? active.mud) : 0;
      store.setHint(
        left > 0.05
          ? "💦 You drove out early. Still a little muddy!"
          : "✨ Squeaky clean! Your ride is shining.",
      );
      // Save the clean ride once, right away.
      mudLedger.flushNow();
    }

    // The hose: rinses the parked ride it is pointed at, a bit at a time.
    const session = useActivitiesSession.getState();
    scratchEuler.setFromQuaternion(playerQuat.current, "YXZ");
    const spraying =
      session.nozzle && session.spraying && store.mode === "foot" && dt > 0;
    const target = spraying
      ? hoseTarget(a.fleet, pos, scratchEuler.y)
      : null;
    if (target) {
      const now = mudLedger.get(target.id) ?? target.mud;
      mudLedger.set(target.id, hoseStep(now, dt), target.mud);
      if (hose.id !== target.id) hose.wet = 0;
      hose.id = target.id;
      hose.wet = Math.min(1, hose.wet + dt * 2);
      if (!hose.told && now > 0.05) {
        hose.told = true;
        store.setHint("💦 Rinsing! Watch the mud slide off.");
      }
    } else hose.wet = Math.max(0, hose.wet - dt / 6);
    if (!spraying) hose.told = false;

    // The live look of the ride you are in, or the one being hosed.
    if (inRide && active) {
      const box = rideBox(active.type);
      setRideSurface(
        pos,
        playerQuat.current,
        box.half,
        box.centerY,
        {
          mud: mudLedger.get(active.id) ?? active.mud,
          // Tires sling their coat off for a second after a pit; the body
          // mud stays on (lib/stuck.ts).
          tireMud:
            tireMudLevel(mudLedger.get(active.id) ?? active.mud) *
            (1 - liveMudFx.tireCleaned),
          foam: state.foam,
          wet: state.wet,
        },
        clock.current,
      );
      return;
    }
    const hosed = hose.wet > 0 ? a.fleet[hose.id] : undefined;
    if (hosed && store.mode === "foot") {
      const box = rideBox(hosed.type),
        t = tuningFor(hosed.type);
      scratchQuat.setFromAxisAngle(UP, hosed.heading);
      scratchPos.set(
        hosed.position.x,
        heightAt(hosed.position.x, hosed.position.z) +
          t.chassis.height / 2 +
          t.suspension.restLength +
          t.wheelRadius,
        hosed.position.z,
      );
      setRideSurface(
        scratchPos,
        scratchQuat,
        box.half,
        box.centerY,
        { mud: mudLedger.get(hosed.id) ?? hosed.mud, foam: 0, wet: hose.wet },
        clock.current,
      );
      return;
    }
    clearRideSurface();
  });
  return null;
}

// ---------------------------------------------------------------------------
// The building.
// ---------------------------------------------------------------------------

const signCache = new Map<string, THREE.CanvasTexture>();
function washSign(label: string) {
  let t = signCache.get(label);
  if (t) return t;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#355b64";
  x.fillRect(0, 0, 1024, 128);
  x.strokeStyle = "#d4ccb7";
  x.lineWidth = 3;
  x.strokeRect(10, 10, 1004, 108);
  x.font = "700 62px Arial, Helvetica, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fff4dc";
  x.fillText(label, 512, 68, 945);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  signCache.set(label, t);
  return t;
}

/**
 * A soft cloth wash brush, drawn as a fuzzy cylinder rather than flat cards.
 *
 * Shell texturing, the trick used for fur and grass carpets: a dark core
 * plus several see-through cylinders stacked just outside each other. Each
 * shell keeps only the parts of each cloth strip that are long enough to
 * reach it, with soft alpha-tested edges, so together they read as a thick
 * mop of thin strips with a ragged, fluffy outline from any angle. The outer
 * shells sway a little, the way cloth flaps as the brush spins.
 */
const BRUSH_SHELLS = 7;
const brushTime = { value: 0 };
const brushMaterials = new Map<string, THREE.MeshStandardMaterial>();
/**
 * One shell's cloth. `bands` is how many cloth pieces run down the brush, so
 * a long overhead brush is cut into short pieces (about 12 cm) instead of a
 * few long streaks that flicker as it spins.
 */
function brushShellMaterial(shell: number, bands: number) {
  const key = `${shell}:${bands}`;
  let m = brushMaterials.get(key);
  if (m) return m;
  const t = shell / (BRUSH_SHELLS - 1);
  m = new THREE.MeshStandardMaterial({
    color: "#ffffff",
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    // Alpha to coverage softens the strip edges with the canvas antialiasing
    // instead of a hard cut-out that shimmers as the brush spins.
    alphaToCoverage: true,
    transparent: false,
  });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uShell = { value: t };
    shader.uniforms.uBands = { value: bands };
    shader.uniforms.uBrushTime = brushTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uShell;\nuniform float uBrushTime;\nvarying vec2 vBrushUv;\nvarying vec3 vBrushWorld;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vBrushUv = uv;
// Outer strips flap a little as the brush spins.
float flap = sin(uBrushTime * 7.0 + uv.x * 40.0 + position.y * 3.0) * 0.06 * uShell * uShell;
transformed.xz *= 1.0 + flap;
vBrushWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uShell;
uniform float uBands;
varying vec2 vBrushUv;
varying vec3 vBrushWorld;
float brushHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`,
      )
      .replace(
        "#include <alphamap_fragment>",
        `#include <alphamap_fragment>
{
  // 56 cloth strips around, each in bands down its length.
  float around = vBrushUv.x * 56.0;
  float strip = floor(around);
  float band = floor(vBrushUv.y * uBands);
  float reach = 0.35 + 0.65 * brushHash(vec2(strip, band));
  // Soft gaps between strips that open up toward the outside.
  float across = abs(fract(around) - 0.5) * 2.0;
  // Wide gaps blur out with distance (fwidth) so far strips do not flicker.
  float soft = clamp(fwidth(around) * 1.5, 0.0, 0.6);
  float gap = smoothstep(0.6 - 0.35 * uShell - soft, 0.95 - 0.25 * uShell + soft, across);
  float fade = smoothstep(reach, reach - 0.18, uShell);
  diffuseColor.a = (1.0 - gap) * fade;
  if (uShell < 0.01) diffuseColor.a = 1.0;
  // A brush sweeping right past the camera thins out instead of filling the
  // screen with a smear of cloth.
  diffuseColor.a *= smoothstep(0.9, 2.2, distance(cameraPosition, vBrushWorld));
  // Without multisampling there is no coverage to blend, so drop the gaps.
  if (diffuseColor.a < 0.2) discard;
  // Mostly blue cloth with a few red strips, deeper strips in shadow.
  float pick = brushHash(vec2(strip, 7.0));
  vec3 cloth = pick > 0.84 ? vec3(0.78, 0.16, 0.13) : mix(vec3(0.13, 0.33, 0.78), vec3(0.24, 0.48, 0.9), pick);
  diffuseColor.rgb = cloth * (0.45 + 0.55 * uShell) * (0.88 + 0.24 * brushHash(vec2(strip, band + 3.0)));
}`,
      );
  };
  m.customProgramCacheKey = () => `wash-brush-shell-${shell}`;
  brushMaterials.set(key, m);
  return m;
}
const brushShells = new Map<string, THREE.CylinderGeometry[]>();
function brushShellGeometries(radius: number, length: number) {
  const key = `${radius}:${length}`;
  let list = brushShells.get(key);
  if (!list) {
    list = Array.from({ length: BRUSH_SHELLS }, (_, i) => {
      const r = radius * (0.42 + 0.58 * (i / (BRUSH_SHELLS - 1)));
      return new THREE.CylinderGeometry(r, r, length, 48, 1, i > 0);
    });
    brushShells.set(key, list);
  }
  return list;
}
/** A soft cylindrical cloth brush, axis on local Y. */
function ClothBrush({ radius, length }: { radius: number; length: number }) {
  const shells = brushShellGeometries(radius, length);
  return (
    <group>
      {shells.map((geometry, i) => (
        <mesh
          key={i}
          geometry={geometry}
          material={brushShellMaterial(i, Math.max(8, Math.round(length / 0.12)))}
          castShadow={i === 0}
        />
      ))}
      <mesh>
        <cylinderGeometry args={[0.09, 0.09, length + 0.2, 10]} />
        <meshStandardMaterial color="#8d9599" metalness={0.6} roughness={0.4} />
      </mesh>
    </group>
  );
}

const WATER_JETS = 420,
  SOAP_JETS = 260,
  MIST = 220,
  DRIPS = 48;
/** Nozzles along the gantry arch (bay-local x, y), aimed in at the ride. */
const ARCH: [number, number][] = [
  ...Array.from({ length: 6 }, (_, i) => [-2.95, 0.5 + i * 0.6] as [number, number]),
  ...Array.from({ length: 7 }, (_, i) => [-2.4 + i * 0.8, 3.95] as [number, number]),
  ...Array.from({ length: 6 }, (_, i) => [2.95, 0.5 + i * 0.6] as [number, number]),
];
const seeded = (i: number, k: number) => {
  const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** One car wash building. `at` is the bay middle (default: the home wash). */
export function CarWash({ at = WASH_BAY }: { at?: { x: number; z: number } }) {
  const wash = at;
  const ground = heightAt(wash.x, wash.z);
  const { playerPos, playerQuat } = useGameContext();
  const gantry = useRef<THREE.Group>(null),
    left = useRef<THREE.Group>(null),
    right = useRef<THREE.Group>(null),
    top = useRef<THREE.Group>(null),
    water = useRef<THREE.InstancedMesh>(null),
    soap = useRef<THREE.InstancedMesh>(null),
    mist = useRef<THREE.InstancedMesh>(null),
    drips = useRef<THREE.InstancedMesh>(null),
    stopLamp = useRef<THREE.MeshStandardMaterial>(null),
    goLamp = useRef<THREE.MeshStandardMaterial>(null),
    floor = useRef<THREE.MeshStandardMaterial>(null);
  const motion = useRef({ z: 4.2, spin: 0, press: 0, time: 0, mist: 0 });
  const sign = useMemo(() => washSign("CAR WASH"), []);
  const helpSign = useMemo(() => washSign("PULL IN AND STOP"), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useFrame((_, raw) => {
    const store = useFourWheeler3dStore.getState();
    const dt = store.isPaused ? 0 : Math.min(raw, 0.1);
    const m = motion.current;
    m.time += dt;
    brushTime.value = m.time;
    const a = store.progress.adventure,
      active = a.fleet[a.activeVehicleId ?? ""],
      pos = playerPos.current;
    // The one wash cycle runs in whichever bay the ride is in; the other
    // wash stays parked and quiet.
    const thisBay =
      Math.abs(pos.x - wash.x) <= WASH_BAY.halfWidth + 1 &&
      Math.abs(pos.z - wash.z) <= WASH_BAY.halfLength + 1;
    const look = washLook(thisBay ? washLive.state : IDLE_WASH);
    const box = active ? rideBox(active.type) : null;
    const t = active ? tuningFor(active.type) : null;
    // Where the ride sits in the bay, and how big it is.
    const carZ = THREE.MathUtils.clamp(pos.z - wash.z, -4.4, 4.4);
    const carX = THREE.MathUtils.clamp(pos.x - wash.x, -1.5, 1.5);
    const halfLength = t ? t.chassis.length / 2 + 0.4 : 2;
    const halfWidth = t ? t.chassis.width / 2 : 1;
    const roof = box ? Math.min(3.4, pos.y - ground + box.top) : 2;

    // The gantry rolls over the ride while it works, then parks at the end.
    const targetZ = look.running
      ? THREE.MathUtils.clamp(carZ + look.sweep * halfLength, -4.3, 4.3)
      : 4.2;
    m.z += (targetZ - m.z) * Math.min(1, dt * (look.running ? 3 : 1.2));
    m.spin += dt * (look.running ? 9 : 0);
    m.press += (look.brush - m.press) * Math.min(1, dt * 4);
    if (gantry.current) gantry.current.position.z = m.z;
    const sideIn = halfWidth + 0.55;
    if (left.current) {
      left.current.position.x = THREE.MathUtils.lerp(-2.55, carX - sideIn, m.press);
      left.current.rotation.y = m.spin;
    }
    if (right.current) {
      right.current.position.x = THREE.MathUtils.lerp(2.55, carX + sideIn, m.press);
      right.current.rotation.y = -m.spin;
    }
    if (top.current) {
      top.current.position.y = THREE.MathUtils.lerp(3.55, Math.max(1.4, roof + 0.5), m.press);
      top.current.rotation.x = m.spin;
    }
    if (stopLamp.current)
      stopLamp.current.emissiveIntensity = look.running ? 2.2 : 0.05;
    if (goLamp.current)
      goLamp.current.emissiveIntensity = look.running ? 0.05 : 1.6;
    if (floor.current)
      floor.current.roughness = THREE.MathUtils.lerp(
        floor.current.roughness,
        look.running || look.wet > 0.3 ? 0.12 : 0.75,
        Math.min(1, dt * 0.8),
      );

    // Water and soap jets from the arch, aimed in at the ride.
    const jets = (
      mesh: THREE.InstancedMesh | null,
      count: number,
      on: boolean,
      speed: number,
      size: number,
    ) => {
      if (!mesh) return;
      mesh.visible = on;
      if (!on) return;
      for (let i = 0; i < count; i++) {
        const [nx, ny] = ARCH[i % ARCH.length];
        const life = (m.time * speed + seeded(i, 1)) % 1;
        // Aim toward the middle of the ride, with a fan of spread.
        const tx = carX + (seeded(i, 2) - 0.5) * halfWidth * 1.4,
          ty = 0.3 + seeded(i, 3) * Math.min(1.8, roof);
        const dx = tx - nx,
          dy = ty - ny,
          dz = (seeded(i, 4) - 0.5) * 1.2;
        dummy.position.set(
          nx + dx * life,
          ny + dy * life - life * life * 0.4,
          m.z + dz * life,
        );
        dummy.lookAt(dummy.position.x + dx, dummy.position.y + dy, dummy.position.z + dz);
        // Thin streams near the nozzle that break into droplets as they go.
        const s = size * (0.7 + life * 0.9);
        dummy.scale.set(s, s, s * (14 - life * 9));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    jets(water.current, WATER_JETS, look.water, 2.6, 0.009);
    jets(soap.current, SOAP_JETS, look.soap, 1.6, 0.014);

    // A fine mist hanging around the ride while the jets run.
    // Only the wash the ride is actually sitting in comes to life.
    const inBay =
      active &&
      store.mode === "vehicle" &&
      Math.abs(pos.x - wash.x) <= WASH_BAY.halfWidth &&
      Math.abs(pos.z - wash.z) <= WASH_BAY.halfLength;
    rideMatrix.compose(pos, playerQuat.current, UNIT);
    const b = mist.current;
    if (b) {
      const strength = look.water ? 1 : look.soap ? 0.7 : 0;
      m.mist += (strength - m.mist) * Math.min(1, dt * 2);
      b.visible = Boolean(inBay && t && m.mist > 0.03);
      if (b.visible && t) {
        const w = t.chassis.width / 2 + 0.5,
          h = t.chassis.height / 2,
          l = t.chassis.length / 2 + 0.4;
        for (let i = 0; i < MIST; i++) {
          const drift = (m.time * (0.15 + seeded(i, 5) * 0.2) + seeded(i, 6)) % 1;
          local.set(
            (seeded(i, 7) - 0.5) * w * 2 + Math.sin(m.time + i) * 0.1,
            -h - 0.3 + seeded(i, 8) * (h * 2 + 1.6) - drift * 0.5,
            (seeded(i, 9) - 0.5) * l * 2,
          );
          local.applyMatrix4(rideMatrix);
          dummy.position.set(local.x - wash.x, local.y - ground, local.z - wash.z);
          dummy.rotation.set(0, 0, 0);
          const s = (0.012 + seeded(i, 11) * 0.02) * m.mist * Math.sin(drift * Math.PI);
          dummy.scale.set(s, s, s);
          dummy.updateMatrix();
          b.setMatrixAt(i, dummy.matrix);
        }
        b.instanceMatrix.needsUpdate = true;
      }
    }

    // Drips running off a wet ride and pattering onto the floor.
    const d = drips.current;
    if (d) {
      d.visible = Boolean(inBay && t && look.wet > 0.15);
      if (d.visible && t) {
        const w = t.chassis.width / 2,
          l = t.chassis.length / 2;
        for (let i = 0; i < DRIPS; i++) {
          const life = (m.time * (0.9 + seeded(i, 12) * 0.6) + seeded(i, 13)) % 1;
          const side = i % 2 ? 1 : -1;
          local.set(
            seeded(i, 14) < 0.7 ? side * (w + 0.05) : (seeded(i, 15) - 0.5) * w * 2,
            -t.chassis.height / 2 + 0.1 - life * life * 1.2,
            (seeded(i, 16) - 0.5) * l * 2,
          );
          local.applyMatrix4(rideMatrix);
          dummy.position.set(local.x - wash.x, local.y - ground, local.z - wash.z);
          dummy.rotation.set(0, 0, 0);
          const s = 0.025 * look.wet;
          dummy.scale.set(s, s * (2 + life * 3), s);
          dummy.updateMatrix();
          d.setMatrixAt(i, dummy.matrix);
        }
        d.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group position={[wash.x, ground, wash.z]} name="car-wash">
      <RigidBody type="fixed" colliders={false}>
        {[-1, 1].map((s) => (
          <group key={s}>
            <CuboidCollider args={[0.3, 2.5, 5]} position={[s * 3.8, 2.5, 0]} />
            <mesh position={[s * 3.8, 2.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.6, 5, 10]} />
              <meshStandardMaterial color="#a8b4b2" roughness={0.8} />
            </mesh>
            {/* Overhead rails the gantry rolls on. */}
            <mesh position={[s * 3.25, 4.55, 0]}>
              <boxGeometry args={[0.16, 0.16, 10]} />
              <meshStandardMaterial color="#8d969a" metalness={0.7} roughness={0.35} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 5, 0]} castShadow>
          <boxGeometry args={[8.4, 0.3, 10.6]} />
          <meshStandardMaterial color="#36525a" />
        </mesh>
        <mesh position={[0, 4.5, 5.32]}>
          <planeGeometry args={[7, 0.9]} />
          <meshStandardMaterial map={sign} />
        </mesh>
        <mesh position={[0, 4.5, -5.32]} rotation={[0, Math.PI, 0]}>
          <planeGeometry args={[7, 0.9]} />
          <meshStandardMaterial map={helpSign} />
        </mesh>
      </RigidBody>
      {/* Wet concrete pad with a drain grate down the middle. */}
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[7, 10]} />
        <meshStandardMaterial ref={floor} color="#8a8f8c" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[0.4, 8.5]} />
        <meshStandardMaterial color="#2c3033" metalness={0.6} roughness={0.5} />
      </mesh>
      {/* Stop and go lamps on the wall, where a driver looks. */}
      {[
        { y: 3.3, color: "#ff2a1f", ref: stopLamp },
        { y: 2.85, color: "#2bd65a", ref: goLamp },
      ].map((lamp) => (
        <mesh key={lamp.y} position={[-3.48, lamp.y, -3.6]} rotation={[0, Math.PI / 2, 0]}>
          <circleGeometry args={[0.2, 20]} />
          <meshStandardMaterial
            ref={lamp.ref}
            color={lamp.color}
            emissive={lamp.color}
            emissiveIntensity={0.05}
          />
        </mesh>
      ))}
      <group ref={gantry} position={[0, 0, 4.2]}>
        {/* The arch: two posts and a beam, with the spray bar. */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 3.1, 2.3, 0]} castShadow>
            <boxGeometry args={[0.22, 4.6, 0.3]} />
            <meshStandardMaterial color="#d7dcde" metalness={0.5} roughness={0.35} />
          </mesh>
        ))}
        <mesh position={[0, 4.45, 0]} castShadow>
          <boxGeometry args={[6.5, 0.26, 0.34]} />
          <meshStandardMaterial color="#d7dcde" metalness={0.5} roughness={0.35} />
        </mesh>
        <mesh position={[0, 4.1, 0.25]}>
          <boxGeometry args={[6, 0.08, 0.08]} />
          <meshStandardMaterial color="#2d6fd2" />
        </mesh>
        <group ref={left} position={[-2.55, 1.55, 0.6]}>
          <ClothBrush radius={0.62} length={2.7} />
        </group>
        <group ref={right} position={[2.55, 1.55, 0.6]}>
          <ClothBrush radius={0.62} length={2.7} />
        </group>
        <group ref={top} position={[0, 3.55, -0.5]}>
          <group rotation={[0, 0, Math.PI / 2]}>
            <ClothBrush radius={0.55} length={4.7} />
          </group>
        </group>
      </group>
      {/* Jets live in bay space; the arch moves them by their z. */}
      <instancedMesh ref={water} args={[undefined, undefined, WATER_JETS]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 4]} />
        <meshStandardMaterial
          color="#eef8ff"
          emissive="#9fc7dd"
          emissiveIntensity={0.25}
          transparent
          opacity={0.28}
          roughness={0.05}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh ref={soap} args={[undefined, undefined, SOAP_JETS]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 4]} />
        <meshStandardMaterial
          color="#fbfaff"
          emissive="#d8d6e0"
          emissiveIntensity={0.2}
          transparent
          opacity={0.4}
          roughness={0.6}
          depthWrite={false}
        />
      </instancedMesh>
      <instancedMesh ref={mist} args={[undefined, undefined, MIST]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 4]} />
        <meshBasicMaterial color="#f2f8fc" transparent opacity={0.35} depthWrite={false} />
      </instancedMesh>
      <instancedMesh ref={drips} args={[undefined, undefined, DRIPS]} frustumCulled={false}>
        <sphereGeometry args={[1, 6, 4]} />
        <meshStandardMaterial color="#cfe6f0" transparent opacity={0.7} roughness={0.02} />
      </instancedMesh>
    </group>
  );
}

export default CarWash;
