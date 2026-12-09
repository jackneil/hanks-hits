"use client";

/**
 * Everything the tyres throw at the world: dust, roost, splashes, smoke,
 * prints, skid marks and ruts.
 *
 * All of it lives in fixed-size pools that are written round and round, so
 * nothing is created or thrown away while the game runs (that is what keeps a
 * long ride from stuttering):
 *
 *   spray   heavy bits with real gravity: mud clods and roost off spinning
 *           tyres, dirt and sand kicked up when sliding, water thrown out of
 *           the lake shallows. Each speck has its own colour.
 *   clouds  soft, slow puffs that grow and fade: dust plumes behind a ride on
 *           a dry dirt road, sand haze, powder snow, and light tyre smoke
 *           when sliding hard on asphalt.
 *   prints  a ring of 600 tyre marks (two every 0.6 m), each a darker copy
 *           of the ground it is pressed into. On asphalt they only appear as
 *           black skid marks when the tyres are really sliding.
 *   ruts    a separate pool of deep, dark, wet ruts laid only in the mud
 *           pits. They never fade on their own, so a pit you have torn up
 *           stays torn up until newer ruts replace the oldest.
 *
 * Slip is measured here from how the ride actually moves (sideways speed and
 * how hard it is speeding up), so this file only reads the driving model; it
 * never changes it. Phones and tablets get smaller particle pools.
 */

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt, surfaceAt, type Surface } from "../lib/terrain";
import { driveSurfaceAt, type DriveSurface } from "../lib/surface";
import { waterDepthAt } from "../lib/water";
import { isTouchDevice } from "./quality";
import { attachWorldHandle } from "../lib/devWorldHandle";
import { liveMudFx } from "../lib/stuck";
import { MudClods, throwClod } from "./MudClods";

/** Pool sizes. Touch screens get roughly half. */
const SPRAY_COUNT = { desktop: 320, touch: 160 };
const CLOUD_COUNT = { desktop: 260, touch: 130 };

/** How many tyre prints the ground remembers. */
const TRACK_COUNT = 600;
/** How many deep mud ruts stay pressed into the pits. */
const RUT_COUNT = 360;

/** How far the vehicle travels between two pairs of marks, in meters. */
const TRACK_SPACING = 0.6;

/** One mark: as wide as a tire and as long as the spacing. */
const TRACK_WIDTH = 0.22;
const TRACK_LENGTH = 0.6;

/** How many meters of riding it takes for caked tyres to stop printing mud. */
const MUD_CARRY_METERS = 30;

/** A speck parked here is out of play and out of sight. */
const PARKED_Y = -10000;

/** Sideways speed, in m/s, above which the tyres count as sliding. */
const SLIDE_START = 2.2;
/** Speeding up faster than this, in m/s per second, spins the tyres. */
const SPIN_ACCEL = 3;

/** Where the back wheels meet the ground, in vehicle space. */
const rearLeft = new THREE.Vector3(0.39, 0, -0.79);
const rearRight = new THREE.Vector3(-0.39, 0, -0.79);
const REAR_WHEELS = [rearLeft, rearRight];
/** The front pair, for mud slung off all four tires. */
const FOUR_WHEELS = [
  rearLeft,
  rearRight,
  new THREE.Vector3(0.39, 0, 0.79),
  new THREE.Vector3(-0.39, 0, 0.79),
];

const scratchSpot = new THREE.Vector3();
const scratchMatrix = new THREE.Matrix4();
const scratchQuat = new THREE.Quaternion();
const scratchScale = new THREE.Vector3(1, 1, 1);
const scratchColor = new THREE.Color();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const velocity = new THREE.Vector3();
const trackNormal = new THREE.Vector3(),
  trackForward = new THREE.Vector3(),
  trackRight = new THREE.Vector3(),
  trackBasis = new THREE.Matrix4();

/**
 * The colour a tire leaves on each kind of ground: a darker version of the
 * ground it is pressed into, so a mark reads as a rut rather than a sticker.
 */
const TRACK_COLORS: Record<Surface, THREE.Color> = {
  dirt: new THREE.Color("#302920"),
  grass: new THREE.Color("#283323"),
  sand: new THREE.Color("#5a503e"),
  snow: new THREE.Color("#778a99"),
  water: new THREE.Color("#283323"),
};
const MUD_TRACK_COLOR = new THREE.Color("#140d07");
const SKID_COLOR = new THREE.Color("#0b0b0b");

/** Linear RGB ranges for each kind of flying speck: [darkest, lightest]. */
const SPRAY_COLORS = {
  mud: [new THREE.Color("#1c120a"), new THREE.Color("#46301b")],
  dirt: [new THREE.Color("#4a3824"), new THREE.Color("#7a6243")],
  sand: [new THREE.Color("#8d7b58"), new THREE.Color("#b9a67c")],
  grass: [new THREE.Color("#2f3a1c"), new THREE.Color("#5b5232")],
  water: [new THREE.Color("#b8c7cf"), new THREE.Color("#eef5f8")],
  snow: [new THREE.Color("#d9e2ea"), new THREE.Color("#ffffff")],
} as const;
const CLOUD_COLORS = {
  dust: [new THREE.Color("#a08766"), new THREE.Color("#c2ab88")],
  sand: [new THREE.Color("#c4b18c"), new THREE.Color("#ddd0b0")],
  smoke: [new THREE.Color("#b9bcbf"), new THREE.Color("#e3e5e6")],
  snow: [new THREE.Color("#e8eef4"), new THREE.Color("#ffffff")],
} as const;

type Pool = {
  positions: Float32Array<ArrayBuffer>;
  colors: Float32Array<ArrayBuffer>;
  life: Float32Array<ArrayBuffer>;
  velocity: Float32Array;
  age: Float32Array;
  maxAge: Float32Array;
  count: number;
  next: number;
  carry: number;
};

function makePool(count: number): Pool {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) positions[i * 3 + 1] = PARKED_Y;
  return {
    positions,
    colors: new Float32Array(count * 3),
    life: new Float32Array(count),
    velocity: new Float32Array(count * 3),
    age: new Float32Array(count),
    maxAge: new Float32Array(count),
    count,
    next: 0,
    carry: 0,
  };
}

/** The geometry a pool draws from: positions, colours and life left. */
function poolGeometry(pool: Pool): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.userData.pool = pool;
  geometry.setAttribute(
    "position",
    new THREE.BufferAttribute(pool.positions, 3),
  );
  geometry.setAttribute("color", new THREE.BufferAttribute(pool.colors, 3));
  geometry.setAttribute("aLife", new THREE.BufferAttribute(pool.life, 1));
  return geometry;
}

/**
 * Round soft points whose size changes over their life (clouds grow, spray
 * stays put) and that fade out as they die.
 */
function particleMaterial(
  texture: THREE.Texture | null,
  options: { size: number; opacity: number; grow: number; heavy: boolean },
): THREE.PointsMaterial {
  const material = new THREE.PointsMaterial({
    size: options.size,
    sizeAttenuation: true,
    vertexColors: true,
    map: texture,
    alphaMap: texture,
    transparent: true,
    opacity: options.opacity,
    depthWrite: false,
    alphaTest: options.heavy ? 0.2 : 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float aLife;\nvarying float vLife;",
      )
      .replace(
        "gl_PointSize = size;",
        `vLife = aLife;\ngl_PointSize = size * mix(${options.grow.toFixed(2)}, 1.0, aLife);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLife;")
      .replace(
        "#include <color_fragment>",
        options.heavy
          ? "#include <color_fragment>\nif (vLife <= 0.0) discard;"
          : "#include <color_fragment>\ndiffuseColor.a *= vLife * (2.0 - vLife);",
      );
  };
  material.customProgramCacheKey = () =>
    `tyre-fx-${options.heavy ? "spray" : "cloud"}-v1`;
  return material;
}

/** One speck into a pool, recycling the oldest slot. */
function emit(
  pool: Pool,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  lifetime: number,
  dark: THREE.Color,
  light: THREE.Color,
): void {
  const i = pool.next;
  pool.next = (pool.next + 1) % pool.count;
  const at = i * 3;
  pool.positions[at] = x;
  pool.positions[at + 1] = y;
  pool.positions[at + 2] = z;
  pool.velocity[at] = vx;
  pool.velocity[at + 1] = vy;
  pool.velocity[at + 2] = vz;
  scratchColor.copy(dark).lerp(light, Math.random());
  pool.colors[at] = scratchColor.r;
  pool.colors[at + 1] = scratchColor.g;
  pool.colors[at + 2] = scratchColor.b;
  pool.age[i] = 0;
  pool.maxAge[i] = lifetime * (0.75 + Math.random() * 0.5);
  pool.life[i] = 1;
}

/**
 * Move every live speck. Spray falls with full gravity and stops dead on
 * the ground; clouds drift up, slow down and spread. Returns true if anything
 * is alive, so the GPU upload can be skipped on quiet frames.
 */
function stepPool(
  pool: Pool,
  delta: number,
  heavy: boolean,
  ground: number,
): boolean {
  let alive = false;
  for (let i = 0; i < pool.count; i += 1) {
    if (pool.life[i] <= 0) continue;
    const at = i * 3;
    pool.age[i] += delta;
    const life = 1 - pool.age[i] / pool.maxAge[i];
    // The ground under the rider stands in for the ground under each speck:
    // they all land within a few meters, and it saves a height lookup each.
    const landed =
      heavy && pool.velocity[at + 1] < 0 && pool.positions[at + 1] < ground;
    if (life <= 0 || landed) {
      pool.life[i] = 0;
      pool.positions[at + 1] = PARKED_Y;
      continue;
    }
    alive = true;
    pool.life[i] = life;
    pool.positions[at] += pool.velocity[at] * delta;
    pool.positions[at + 1] += pool.velocity[at + 1] * delta;
    pool.positions[at + 2] += pool.velocity[at + 2] * delta;
    if (heavy) {
      pool.velocity[at + 1] -= 9.8 * delta;
      pool.velocity[at] *= 1 - 0.4 * delta;
      pool.velocity[at + 2] *= 1 - 0.4 * delta;
    } else {
      const drag = 1 - 1.1 * delta;
      pool.velocity[at] *= drag;
      pool.velocity[at + 2] *= drag;
      pool.velocity[at + 1] = pool.velocity[at + 1] * drag + 0.25 * delta;
    }
  }
  return alive;
}

function markDirty(points: THREE.Points | null): void {
  if (!points) return;
  const geometry = points.geometry;
  geometry.getAttribute("position").needsUpdate = true;
  geometry.getAttribute("color").needsUpdate = true;
  geometry.getAttribute("aLife").needsUpdate = true;
}

/**
 * A soft round speck, drawn once into a canvas, so particles are puffs and
 * clods rather than hard squares. Drawn in the browser; no file is loaded.
 */
function makeDustTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size / 2;
  const gradient = ctx.createRadialGradient(half, half, 0, half, half, half);
  gradient.addColorStop(0, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.45, "rgba(255,255,255,0.5)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

/** Four chevron blocks with soft edges and a center drainage gap, authored locally. */
function makeTreadTexture() {
  const width = 96,
    height = 192,
    data = new Uint8Array(width * height * 4);
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const u = ((x + 0.5) / width) * 2 - 1,
        v = (y + 0.5) / height,
        edge = 1 - smooth(0.68, 0.99, Math.abs(u)),
        ends = smooth(0, 0.08, v) * (1 - smooth(0.92, 1, v));
      const phase = (v * 4 + Math.abs(u) * 0.45) % 1,
        block = smooth(0.04, 0.1, phase) * (1 - smooth(0.39, 0.46, phase)),
        groove = smooth(0.035, 0.12, Math.abs(u));
      const grain = 0.86 + 0.14 * Math.sin(x * 12.9898 + y * 78.233),
        alpha = edge * ends * (0.07 + block * groove * 0.83) * grain,
        i = (y * width + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  const texture = new THREE.DataTexture(data, width, height);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Lay one mark flat on the ground under a world point, facing the ride. */
function markMatrix(
  spot: THREE.Vector3,
  quat: THREE.Quaternion,
  widen: number,
  lift: number,
): THREE.Matrix4 {
  spot.y = heightAt(spot.x, spot.z) + lift;
  trackNormal
    .set(
      heightAt(spot.x - 0.2, spot.z) - heightAt(spot.x + 0.2, spot.z),
      0.4,
      heightAt(spot.x, spot.z - 0.2) - heightAt(spot.x, spot.z + 0.2),
    )
    .normalize();
  trackForward.set(0, 0, 1).applyQuaternion(quat);
  trackRight.crossVectors(trackNormal, trackForward).normalize();
  trackForward.crossVectors(trackRight, trackNormal).negate();
  trackBasis.makeBasis(trackRight, trackForward, trackNormal);
  scratchQuat.setFromRotationMatrix(trackBasis);
  scratchScale.set(widen, 1, 1);
  return scratchMatrix.compose(spot, scratchQuat, scratchScale);
}

export function Effects() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();

  const touch = useMemo(() => isTouchDevice(), []);
  /** The particle pools, handed over from their geometries after mount. */
  const spray = useRef<Pool | null>(null);
  const clouds = useRef<Pool | null>(null);
  const sprayPoints = useRef<THREE.Points>(null);
  const cloudPoints = useRef<THREE.Points>(null);
  const tracks = useRef<THREE.InstancedMesh>(null);
  const ruts = useRef<THREE.InstancedMesh>(null);
  const trail = useRef({
    next: 0,
    rutNext: 0,
    sinceLast: 0,
    last: new THREE.Vector3(),
    seeded: false,
  });
  /** Speed and position last frame, for measuring slip. */
  const motion = useRef({
    last: new THREE.Vector3(),
    speed: 0,
    accel: 0,
    seeded: false,
  });
  const markSurfaces = useRef<Array<Surface | null>>(
    Array(TRACK_COUNT).fill(null),
  );
  /** How muddy each print is, 0 a clean print to 1 fresh out of the pit. */
  const markMud = useRef(new Float32Array(TRACK_COUNT));
  /** 1 for a black skid mark on asphalt, 0 for a print. */
  const markSkid = useRef(new Uint8Array(TRACK_COUNT));
  /** How caked the tyres are right now, 1 in a pit fading to 0 after it. */
  const tyreMud = useRef(0);
  const wasSnow = useRef(false);
  /** Fractional clods owed, so a low rate still throws the odd one. */
  const clodCarry = useRef(0);

  // Development only: lets a screenshot walk find an animal to look at.
  useEffect(() => attachWorldHandle(), []);

  const dustTexture = useMemo(() => makeDustTexture(), []);
  const sprayGeometry = useMemo(
    () =>
      poolGeometry(makePool(touch ? SPRAY_COUNT.touch : SPRAY_COUNT.desktop)),
    [touch],
  );
  const cloudGeometry = useMemo(
    () =>
      poolGeometry(makePool(touch ? CLOUD_COUNT.touch : CLOUD_COUNT.desktop)),
    [touch],
  );
  useEffect(() => {
    spray.current = sprayGeometry.userData.pool as Pool;
    clouds.current = cloudGeometry.userData.pool as Pool;
  }, [sprayGeometry, cloudGeometry]);
  const sprayMaterial = useMemo(
    () =>
      particleMaterial(dustTexture, {
        size: 0.2,
        opacity: 1,
        grow: 0.8,
        heavy: true,
      }),
    [dustTexture],
  );
  const cloudMaterial = useMemo(
    () =>
      particleMaterial(dustTexture, {
        size: 1.4,
        opacity: 0.55,
        grow: 3,
        heavy: false,
      }),
    [dustTexture],
  );
  useEffect(
    () => () => {
      dustTexture?.dispose();
      sprayGeometry.dispose();
      cloudGeometry.dispose();
      sprayMaterial.dispose();
      cloudMaterial.dispose();
    },
    [dustTexture, sprayGeometry, cloudGeometry, sprayMaterial, cloudMaterial],
  );

  const treadTexture = useMemo(() => makeTreadTexture(), []);
  const trackGeometry = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(TRACK_WIDTH, TRACK_LENGTH);
    geometry.setAttribute(
      "instanceFade",
      new THREE.InstancedBufferAttribute(new Float32Array(TRACK_COUNT), 1),
    );
    return geometry;
  }, []);
  const trackMaterial = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      map: treadTexture,
      transparent: true,
      opacity: 0.72,
      roughness: 1,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          "#include <common>\nattribute float instanceFade;varying float vTrackFade;",
        )
        .replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvTrackFade=instanceFade;",
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying float vTrackFade;",
        )
        .replace(
          "#include <alphamap_fragment>",
          "#include <alphamap_fragment>\ndiffuseColor.a *= vTrackFade;",
        );
    };
    material.customProgramCacheKey = () => "ground-tread-fade-v1";
    return material;
  }, [treadTexture]);
  // Ruts: wider, darker, wet-glossy and permanent until replaced.
  const rutGeometry = useMemo(
    () => new THREE.PlaneGeometry(TRACK_WIDTH * 1.5, TRACK_LENGTH * 1.05),
    [],
  );
  const rutMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: treadTexture,
        color: "#0f0904",
        transparent: true,
        opacity: 0.9,
        roughness: 0.35,
        metalness: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    [treadTexture],
  );
  useEffect(() => {
    scratchMatrix.makeScale(0, 0, 0);
    for (const [mesh, count] of [
      [tracks.current, TRACK_COUNT],
      [ruts.current, RUT_COUNT],
    ] as const) {
      if (!mesh) continue;
      for (let i = 0; i < count; i++) mesh.setMatrixAt(i, scratchMatrix);
      mesh.instanceMatrix.needsUpdate = true;
    }
    return () => {
      treadTexture.dispose();
      trackGeometry.dispose();
      trackMaterial.dispose();
      rutGeometry.dispose();
      rutMaterial.dispose();
    };
  }, [treadTexture, trackGeometry, trackMaterial, rutGeometry, rutMaterial]);

  useFrame((_, rawDelta) => {
    // A tab that was in the background comes back with a huge delta.
    const delta = Math.min(rawDelta, 0.1);
    const position = playerPos.current;
    const speed = Math.abs(playerSpeedRef.current);
    const store = useFourWheeler3dStore.getState();
    const sprayPool = spray.current;
    const cloudPool = clouds.current;
    if (!store.hasStarted || store.isPaused || !sprayPool || !cloudPool)
      return;

    // ---- What is under the tyres, and how they are moving over it. ----
    const baseSurface = surfaceAt(position.x, position.z);
    const snowy = store.snowLevel > 0.15;
    const surface: Surface =
      snowy && baseSurface !== "water" ? "snow" : baseSurface;
    const drive: DriveSurface = driveSurfaceAt(position.x, position.z);
    const depth = waterDepthAt(position.x, position.z);
    const weather = store.progress.weather;
    const dry = weather === "sunny" || weather === "foggy";
    const ground = heightAt(position.x, position.z);
    const onGround = position.y - ground < 2;
    const riding = store.mode === "vehicle" && onGround;
    const inPit = riding && drive === "mud";

    const m = motion.current;
    if (!m.seeded) {
      m.last.copy(position);
      m.seeded = true;
    }
    velocity.copy(position).sub(m.last).divideScalar(Math.max(delta, 1e-3));
    if (velocity.lengthSq() > 900) velocity.set(0, 0, 0); // a teleport
    m.last.copy(position);
    forward.set(0, 0, 1).applyQuaternion(playerQuat.current);
    right.set(1, 0, 0).applyQuaternion(playerQuat.current);
    const sideways = Math.abs(velocity.dot(right));
    m.accel += ((speed - m.speed) / Math.max(delta, 1e-3) - m.accel) * 0.2;
    m.speed = speed;
    const slide = riding
      ? Math.min(1, Math.max(0, (sideways - SLIDE_START) / 4))
      : 0;
    const spin = riding
      ? Math.min(1, Math.max(0, (m.accel - SPIN_ACCEL) / 4)) +
        (inPit && speed > 1 ? 0.6 : 0)
      : 0;

    if (wasSnow.current && !snowy && tracks.current) {
      for (let i = 0; i < TRACK_COUNT; i++)
        if (markSurfaces.current[i] === "snow") {
          scratchMatrix.makeScale(0, 0, 0);
          tracks.current.setMatrixAt(i, scratchMatrix);
          markSurfaces.current[i] = null;
        }
      tracks.current.instanceMatrix.needsUpdate = true;
    }
    wasSnow.current = snowy;

    // ---- Move what is already flying. ----
    const sprayAlive = stepPool(sprayPool, delta, true, ground - 0.05);
    const cloudAlive = stepPool(cloudPool, delta, false, ground);

    // ---- Throw new spray and puffs off the back tyres. ----
    let sprayRate = 0;
    let clodRate = 0;
    let sprayKind: keyof typeof SPRAY_COLORS = "dirt";
    let cloudRate = 0;
    let cloudKind: keyof typeof CLOUD_COLORS = "dust";
    const pace = Math.min(1, speed / 12);
    if (riding && depth > 0.03 && depth < 1.6 && speed > 1.5) {
      sprayKind = "water";
      sprayRate = 220 * Math.min(1, speed / 8);
    } else if (inPit && (speed > 1 || liveMudFx.churn > 0.3)) {
      // Thick mud: churning tires throw a heavy roost even when the ride
      // barely moves (or is stuck to the axles).
      // Real lumps of mud (components/MudClods.tsx), not soft specks.
      sprayKind = "mud";
      clodRate = 55 * Math.min(1, speed / 9) + 40 * spin + 110 * liveMudFx.churn;
    } else if (riding && snowy && speed > 3) {
      sprayKind = "snow";
      sprayRate = 40 * pace + 80 * (spin + slide);
      cloudKind = "snow";
      cloudRate = 30 * pace;
    } else if (riding && drive === "dirt") {
      sprayKind = "dirt";
      sprayRate = 140 * Math.min(1, spin + slide);
      cloudKind = "dust";
      cloudRate = dry && speed > 3 ? 85 * pace + 40 * slide : 0;
    } else if (riding && drive === "sand") {
      sprayKind = "sand";
      sprayRate = 60 * pace + 120 * Math.min(1, spin + slide);
      cloudKind = "sand";
      cloudRate = speed > 3 ? 30 * pace : 0;
    } else if (riding && drive === "grass") {
      sprayKind = "grass";
      sprayRate = 90 * Math.min(1, spin + slide);
      cloudKind = "dust";
      cloudRate = dry && speed > 9 ? 8 * pace : 0;
    } else if (riding && drive === "asphalt") {
      cloudKind = "smoke";
      cloudRate = 70 * slide + 50 * Math.min(1, spin);
    }
    if (touch) {
      sprayRate *= 0.6;
      cloudRate *= 0.6;
    }

    sprayPool.carry += sprayRate * delta;
    const [sprayDark, sprayLight] = SPRAY_COLORS[sprayKind];
    const water = sprayKind === "water";
    while (sprayPool.carry >= 1) {
      sprayPool.carry -= 1;
      const side = sprayPool.next % 2 === 0 ? rearLeft : rearRight;
      scratchSpot.copy(side).applyQuaternion(playerQuat.current).add(position);
      // Roost goes up and back off the tyre; water fans out to the sides too.
      const back = -(1.5 + speed * 0.3) * (0.5 + Math.random() * 0.7);
      const fan = (Math.random() - 0.5) * (water ? 6 : 2.4);
      emit(
        sprayPool,
        scratchSpot.x,
        ground + (water ? 0.1 : 0.25),
        scratchSpot.z,
        forward.x * back + right.x * fan,
        (water ? 2.8 : 2) + Math.random() * (water ? 3.5 : 3.2),
        forward.z * back + right.z * fan,
        water ? 0.9 : 1.2,
        sprayDark,
        sprayLight,
      );
    }

    // Mud roost: lumps fly up and back off the back tires in an arc.
    if (touch) clodRate *= 0.6;
    clodCarry.current += clodRate * delta;
    while (clodCarry.current >= 1) {
      clodCarry.current -= 1;
      const side = Math.random() < 0.5 ? rearLeft : rearRight;
      scratchSpot.copy(side).applyQuaternion(playerQuat.current).add(position);
      const roost = liveMudFx.churn;
      const back = -(2 + speed * 0.35 + roost * 3) * (0.6 + Math.random() * 0.7);
      const fan = (Math.random() - 0.5) * 1.6;
      throwClod(
        scratchSpot.x,
        ground + 0.2,
        scratchSpot.z,
        forward.x * back + right.x * fan,
        2.5 + roost * 2 + Math.random() * 3,
        forward.z * back + right.z * fan,
      );
    }

    // Out of the pit: for a second the tires spin and fling the caked mud
    // off the tread, up and back off all four wheels.
    const shed = riding && !inPit ? liveMudFx.shed : 0;
    if (shed > 0) {
      clodCarry.current += (touch ? 80 : 145) * shed * delta;
      while (clodCarry.current >= 1) {
        clodCarry.current -= 1;
        const wheel = FOUR_WHEELS[Math.floor(Math.random() * 4)];
        scratchSpot.copy(wheel).applyQuaternion(playerQuat.current).add(position);
        const back = -(1.2 + speed * 0.45) * (0.6 + Math.random() * 0.8);
        const fan = (Math.random() - 0.5) * 2;
        throwClod(
          scratchSpot.x,
          ground + 0.35 + Math.random() * 0.25,
          scratchSpot.z,
          forward.x * back + right.x * fan,
          2.5 + Math.random() * 3,
          forward.z * back + right.z * fan,
        );
      }
    }

    cloudPool.carry += cloudRate * delta;
    const [cloudDark, cloudLight] = CLOUD_COLORS[cloudKind];
    while (cloudPool.carry >= 1) {
      cloudPool.carry -= 1;
      const side = cloudPool.next % 2 === 0 ? rearLeft : rearRight;
      scratchSpot.copy(side).applyQuaternion(playerQuat.current).add(position);
      // The ride's wake drags fresh dust along behind it for a moment, which
      // is what makes a plume hang in the air behind a fast quad.
      const wake = speed * (0.5 + Math.random() * 0.25);
      emit(
        cloudPool,
        scratchSpot.x + (Math.random() - 0.5) * 0.4,
        ground + 0.3,
        scratchSpot.z + (Math.random() - 0.5) * 0.4,
        forward.x * wake + (Math.random() - 0.5) * 1.8,
        0.6 + Math.random() * 0.9,
        forward.z * wake + (Math.random() - 0.5) * 1.8,
        cloudKind === "smoke" ? 1.3 : 2,
        cloudDark,
        cloudLight,
      );
    }

    if (sprayAlive || sprayRate > 0) markDirty(sprayPoints.current);
    if (cloudAlive || cloudRate > 0) markDirty(cloudPoints.current);

    // ---- Prints, skid marks and ruts under the back wheels. ----
    const marks = tracks.current;
    const frameDistance = trail.current.seeded
      ? trail.current.last.distanceTo(position)
      : 0;
    if (!trail.current.seeded || frameDistance > 20) {
      trail.current.last.copy(position);
      trail.current.sinceLast = 0;
      trail.current.seeded = true;
    }
    const skidding = drive === "asphalt" && slide > 0.25;
    const prints =
      riding &&
      surface !== "water" &&
      depth <= 0.03 &&
      (drive !== "asphalt" || skidding);
    if (marks && prints && speed > 1) {
      trail.current.sinceLast += frameDistance > 20 ? 0 : frameDistance;
      tyreMud.current = inPit
        ? 1
        : Math.max(
            0,
            tyreMud.current -
              (frameDistance > 20 ? 1 : frameDistance / MUD_CARRY_METERS),
          );
      let laid = false;
      let rutLaid = false;

      while (trail.current.sinceLast >= TRACK_SPACING) {
        trail.current.sinceLast -= TRACK_SPACING;

        // Distribute marks over the actual traveled segment, even at low frame rates.
        const fraction =
          frameDistance > 0
            ? Math.max(0, 1 - trail.current.sinceLast / frameDistance)
            : 1;

        for (let wheel = 0; wheel < REAR_WHEELS.length; wheel += 1) {
          scratchSpot
            .copy(REAR_WHEELS[wheel])
            .applyQuaternion(playerQuat.current)
            .addScaledVector(trail.current.last, 1 - fraction)
            .addScaledVector(position, fraction);
          if (inPit && ruts.current) {
            // A deep rut in the pit itself, kept until newer ruts replace it.
            const r = trail.current.rutNext;
            trail.current.rutNext = (r + 1) % RUT_COUNT;
            ruts.current.setMatrixAt(
              r,
              markMatrix(scratchSpot, playerQuat.current, 1, 0.012),
            );
            rutLaid = true;
            continue;
          }
          const i = trail.current.next;
          trail.current.next = (i + 1) % TRACK_COUNT;
          marks.setMatrixAt(
            i,
            markMatrix(scratchSpot, playerQuat.current, skidding ? 0.9 : 1, 0.014),
          );
          markSurfaces.current[i] = surface;
          markMud.current[i] = tyreMud.current * 0.85;
          markSkid.current[i] = skidding ? 1 : 0;
          laid = true;
        }
      }

      if (rutLaid && ruts.current) ruts.current.instanceMatrix.needsUpdate = true;
      if (laid) {
        // Repaint the ring from newest to oldest, so the trail tapers off
        // into the ground behind the rider. Muddy prints and skid marks last
        // longer than a print in the grass.
        const fades = trackGeometry.getAttribute("instanceFade");
        for (let step = 0; step < TRACK_COUNT; step += 1) {
          const age = step / TRACK_COUNT;
          const index =
            (trail.current.next - 1 - step + TRACK_COUNT * 2) % TRACK_COUNT;
          const muddy = markMud.current[index];
          const skid = markSkid.current[index];
          scratchColor
            .copy(TRACK_COLORS[markSurfaces.current[index] ?? surface])
            .lerp(MUD_TRACK_COLOR, muddy);
          if (skid) scratchColor.copy(SKID_COLOR);
          const keep = Math.max(muddy, skid * 0.8);
          const fade = 1 - age * (1 - keep * 0.67);
          fades.setX(
            index,
            markSurfaces.current[index]
              ? Math.min(1, fade * fade * (1 + muddy * 0.35))
              : 0,
          );
          marks.setColorAt(index, scratchColor);
        }
        fades.needsUpdate = true;
        marks.instanceMatrix.needsUpdate = true;
        if (marks.instanceColor) marks.instanceColor.needsUpdate = true;
      }
    } else trail.current.sinceLast = 0;
    trail.current.last.copy(position);
  });

  return (
    <>
      <points
        ref={cloudPoints}
        geometry={cloudGeometry}
        material={cloudMaterial}
        frustumCulled={false}
      />
      <points
        ref={sprayPoints}
        geometry={sprayGeometry}
        material={sprayMaterial}
        frustumCulled={false}
      />
      <MudClods />

      <instancedMesh
        ref={tracks}
        args={[trackGeometry, trackMaterial, TRACK_COUNT]}
        receiveShadow
        frustumCulled={false}
      />
      <instancedMesh
        ref={ruts}
        args={[rutGeometry, rutMaterial, RUT_COUNT]}
        receiveShadow
        frustumCulled={false}
      />
    </>
  );
}

export default Effects;
