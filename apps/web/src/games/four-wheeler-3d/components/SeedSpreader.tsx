"use client";

/**
 * Grass seed in the world: the spreader at work, and what grows after.
 *
 *   - While you drive with a filled spreader on the hitch, its spinner throws
 *     a fan of seed up and out behind you, and a SPREAD_WIDTH swath of 4 m
 *     cells is sown (saved as adventure.seededGrass) as the hopper empties.
 *   - Driving a running mower lays light and dark lawn stripes.
 *   - The shared seed-ground texture (seedGround.ts) is rebuilt when any of
 *     that changes, when you move far, and as the game hours tick by, so the
 *     ground and the near grass show each growth stage.
 *   - Grass pulled out by hand (pullGrassAt) pops up, roots and dirt and all,
 *     and tumbles down beside its bare spot.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import {
  trailerTransforms,
  useActivitiesSession,
} from "../lib/activitiesSession";
import { heightAt } from "../lib/terrain";
import { regrowPatches, savePatches, treeSpinLive } from "../lib/treeSpin";
import {
  gameHour,
  GRASS_SEED_KEY,
  hopperSeed,
  isSpreader,
  pruneSeeded,
  pulledTufts,
  seedLive,
  spreadSwath,
  spreaderLive,
} from "../lib/grassSeed";
import {
  loadMowStripes,
  markMowed,
  rebuildSeedGround,
  saveMowStripes,
  SEED_SPAN,
  seedGroundStats,
} from "./seedGround";
import { SPINNER_AT } from "./models/ImplementModel";
import { isTouchDevice } from "./quality";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

const SEEDS = 1400;
const TOUCH_SEEDS = 760;
/** Soft dust puffs in the fan, so the throw reads from the chase camera. */
const HAZE = 160;
const TOUCH_HAZE = 80;
/** Seed lands this far behind the spinner, so that is where the swath is sown. */
const THROW_BACK = 3;
/** Sow a new swath every this many meters. */
const SOW_STEP = 1.5;
/** Write the sown cells and the hopper into the save this often (seconds). */
const FLUSH_EVERY = 0.6;
const TUFTS = 12;

type Seeds = {
  pos: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  next: number;
};

/** A clump of grass with its root ball, roots and a crumb of dirt, about 25 cm. */
function tuftGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, rgb: [number, number, number]) => {
    const n = g.getAttribute("position").count;
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.set(rgb, i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.deleteAttribute("uv");
    return g.index ? g.toNonIndexed() : g;
  };
  // Root ball of dirt.
  parts.push(
    paint(
      new THREE.IcosahedronGeometry(0.075, 1).scale(1.2, 0.8, 1.1),
      [0.16, 0.1, 0.05],
    ),
  );
  // Blades fanning up.
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const lean = 0.25 + (i % 3) * 0.12;
    const h = 0.22 + (i % 4) * 0.05;
    const blade = new THREE.ConeGeometry(0.012, h, 3)
      .translate(0, h / 2, 0)
      .rotateZ(lean)
      .rotateY(a)
      .translate(Math.cos(a) * 0.03, 0.04, Math.sin(a) * 0.03);
    parts.push(
      paint(blade, i % 2 ? [0.1, 0.2, 0.03] : [0.15, 0.27, 0.05]),
    );
  }
  // Pale stringy roots hanging under the dirt.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    const l = 0.08 + (i % 3) * 0.03;
    const root = new THREE.CylinderGeometry(0.004, 0.002, l, 3)
      .translate(0, -l / 2, 0)
      .rotateZ(0.5 + (i % 2) * 0.3)
      .rotateY(a)
      .translate(0, -0.04, 0);
    parts.push(paint(root, [0.55, 0.47, 0.33]));
  }
  const merged = mergeGeometries(parts)!;
  merged.computeVertexNormals();
  parts.forEach((p) => p.dispose());
  return merged;
}

/** A soft round dot for the seed points (alpha in the green channel). */
function roundDot(): THREE.DataTexture {
  const n = 16;
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const a = Math.max(0, Math.min(255, Math.round((1.15 - d) * 400)));
      px.set([a, a, a, 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(px, n, n);
  t.needsUpdate = true;
  return t;
}

/** Points parked far below the world, with the arrays that fly them. */
function particlePool(
  count: number,
  tint: (i: number) => THREE.Color,
): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3).fill(-1e4);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = tint(i);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  g.userData.seeds = {
    pos,
    vel: new Float32Array(count * 3),
    life: new Float32Array(count),
    next: 0,
  } satisfies Seeds;
  return g;
}

const scratch = new THREE.Object3D();
const color = new THREE.Color();

export function SeedSpreader() {
  const { playerPos } = useGameContext();
  const touch = useMemo(() => isTouchDevice(), []);
  const seedGeometry = useMemo(
    () =>
      particlePool(touch ? TOUCH_SEEDS : SEEDS, (i) =>
        // Light tan hulls, every seventh one catching the sun.
        i % 7 === 0
          ? color.setHSL(0.11, 0.5, 0.86)
          : color.setHSL(0.1 + (i % 5) * 0.007, 0.48, 0.6 + (i % 4) * 0.05),
      ),
    [touch],
  );
  const hazeGeometry = useMemo(
    () =>
      particlePool(touch ? TOUCH_HAZE : HAZE, (i) =>
        color.setHSL(0.1, 0.3, 0.68 + (i % 3) * 0.04),
      ),
    [touch],
  );
  const seedMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        // Round seeds, not square pixels.
        alphaMap: roundDot(),
        alphaTest: 0.4,
        size: 0.12,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: false,
      }),
    [],
  );
  const hazeMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        alphaMap: roundDot(),
        size: 0.9,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      }),
    [],
  );
  const tuftGeo = useMemo(() => tuftGeometry(), []);
  const tuftMat = useMemo(
    () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
    [],
  );
  const tuftMesh = useRef<THREE.InstancedMesh>(null);
  const seeds = useRef<Seeds | null>(null);
  const haze = useRef<Seeds | null>(null);
  useEffect(() => {
    seeds.current = seedGeometry.userData.seeds as Seeds;
    haze.current = hazeGeometry.userData.seeds as Seeds;
    loadMowStripes();
    if (process.env.NODE_ENV !== "production")
      (window as Window & { __fw3dSeed?: unknown }).__fw3dSeed = () => ({
        ...seedGroundStats(),
        cells: Object.keys(seedLive.cells).length,
        hour: seedLive.hour,
      });
    return () => {
      seedGeometry.dispose();
      seedMaterial.dispose();
      hazeGeometry.dispose();
      hazeMaterial.dispose();
      tuftGeo.dispose();
      tuftMat.dispose();
      saveMowStripes();
    };
  }, [seedGeometry, seedMaterial, hazeGeometry, hazeMaterial, tuftGeo, tuftMat]);

  const work = useRef({
    pending: null as Record<string, number> | null,
    used: 0,
    spreaderId: "",
    flush: 0,
    last: null as { x: number; z: number } | null,
    texCenter: null as { x: number; z: number } | null,
    texDirty: true,
    texStamp: -1,
    texClock: 0,
    mowDirty: false,
    mowSave: 0,
    regrowStamp: -1,
    alive: 0,
    toldSeed: false,
    toldEmpty: false,
  });

  // Anything that changes the sown record redraws the ground.
  const sown = useFourWheeler3dStore((s) => s.progress.adventure.seededGrass);
  useEffect(() => {
    work.current.texDirty = true;
  }, [sown]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const w = work.current;
    const store = useFourWheeler3dStore.getState();
    const a = store.progress.adventure;
    const hour = gameHour(store.progress.day, store.clock);
    const cells = w.pending ?? a.seededGrass ?? {};
    seedLive.cells = cells;
    seedLive.hour = hour;

    const car =
      store.mode === "vehicle" && a.activeVehicleId
        ? a.fleet[a.activeVehicleId]
        : null;
    const towed = car?.hitch ? a.fleet[car.hitch] : null;
    const live = towed ? trailerTransforms.get(towed.id) : undefined;
    const speed = Math.abs(useAdventureSession.getState().playerSnapshot.speed);

    // ---- The spreader at work -------------------------------------------
    spreaderLive.spinning.clear();
    const seedLeft = towed && isSpreader(towed) ? hopperSeed(towed) - w.used : 0;
    if (towed && isSpreader(towed) && live && speed > 0.8 && seedLeft > 0) {
      spreaderLive.spinning.add(towed.id);
      const h = live.heading;
      const fx = Math.sin(h),
        fz = Math.cos(h);
      const [, sy, sz] = SPINNER_AT;
      const px = live.position.x + fx * sz,
        pz = live.position.z + fz * sz,
        py = live.position.y + sy;
      emitSeeds(seeds.current, px, py, pz, h, dt, speed);
      emitHaze(haze.current, px, py, pz, h, dt, speed);
      const throwX = px - fx * THROW_BACK,
        throwZ = pz - fz * THROW_BACK;
      if (
        !w.last ||
        Math.hypot(throwX - w.last.x, throwZ - w.last.z) >= SOW_STEP
      ) {
        w.last = { x: throwX, z: throwZ };
        const result = spreadSwath(cells, throwX, throwZ, h, hour, seedLeft);
        if (result.used) {
          w.pending = result.cells;
          w.used += result.used;
          w.spreaderId = towed.id;
          w.texDirty = true;
        }
      }
      if (!w.toldSeed) {
        w.toldSeed = true;
        store.setHint(
          "Seed is flying! New grass will grow there in 2 days. \u{1F331}",
        );
      }
    } else if (towed && isSpreader(towed) && speed > 0.8 && seedLeft <= 0) {
      if (!w.toldEmpty) {
        w.toldEmpty = true;
        store.setHint(
          (a.inventory[GRASS_SEED_KEY] ?? 0) > 0
            ? isCoarsePointer()
              ? "The spreader is empty. Walk up to it and tap its button to pour in a bag of grass seed!"
              : "The spreader is empty. Press E to pour in a bag of grass seed!"
            : "The spreader is empty. Buy grass seed at the Anything Store!",
        );
      }
    } else w.last = null;
    if (seedLeft > 0) w.toldEmpty = false;

    // Save the sowing in small batches, not every frame.
    w.flush += dt;
    if (w.pending && w.flush >= FLUSH_EVERY) {
      w.flush = 0;
      const sownCells = w.pending,
        used = w.used,
        id = w.spreaderId;
      w.pending = null;
      w.used = 0;
      store.updateProgress((p) => {
        const v = p.adventure.fleet[id];
        const fleet = v
          ? {
              ...p.adventure.fleet,
              [id]: {
                ...v,
                grainLoad: Math.max(0, hopperSeed(v) - used),
                grainType: GRASS_SEED_KEY,
              },
            }
          : p.adventure.fleet;
        return {
          ...p,
          adventure: {
            ...p.adventure,
            fleet,
            seededGrass: pruneSeeded(
              { ...p.adventure.seededGrass, ...sownCells },
              hour,
            ),
          },
        };
      });
    }

    // ---- Mowing stripes ----------------------------------------------------
    const mowerOn =
      useActivitiesSession.getState().liveActivities?.mowerOn ??
      a.activities.mowerOn;
    if (towed?.type === "mower" && live && mowerOn && speed > 0.3) {
      if (markMowed(live.position.x, live.position.z, live.heading, hour)) {
        w.mowDirty = true;
        w.texDirty = true;
      }
    }
    w.mowSave += dt;
    if (w.mowDirty && w.mowSave > 5) {
      w.mowSave = 0;
      w.mowDirty = false;
      saveMowStripes();
    }

    // ---- Bare spots grow back (tire patches and pulled grass) -------------
    // Wait a moment after loading, so the saved clock is in before the
    // regrow clock starts on any spot.
    w.alive += dt;
    const regrowStamp = Math.floor(hour * 2);
    if (w.alive > 2 && regrowStamp !== w.regrowStamp) {
      w.regrowStamp = regrowStamp;
      const next = regrowPatches(treeSpinLive.patches, hour);
      if (next !== treeSpinLive.patches) {
        treeSpinLive.patches = next;
        savePatches();
      }
      // Redraw even when nothing was dropped: each spot looks a bit greener.
      if (treeSpinLive.patches.length) treeSpinLive.version++;
    }

    // ---- The seed-ground texture -----------------------------------------
    const player = playerPos.current;
    const c = w.texCenter;
    const stamp = Math.floor(hour * 2); // growth moves every half game hour
    w.texClock += dt;
    if (
      !c ||
      Math.hypot(player.x - c.x, player.z - c.z) > SEED_SPAN / 4 ||
      stamp !== w.texStamp ||
      (w.texDirty && w.texClock > 0.25)
    ) {
      w.texCenter = { x: player.x, z: player.z };
      w.texDirty = false;
      w.texStamp = stamp;
      w.texClock = 0;
      rebuildSeedGround(w.texCenter, cells, hour);
    }

    stepSeeds(seeds.current, seedGeometry, dt, 9.8);
    stepSeeds(haze.current, hazeGeometry, dt, 0.6);
    stepTufts(tuftMesh.current);
  });

  return (
    <group>
      <points
        geometry={hazeGeometry}
        material={hazeMaterial}
        frustumCulled={false}
        raycast={() => null}
      />
      <points
        geometry={seedGeometry}
        material={seedMaterial}
        frustumCulled={false}
        raycast={() => null}
      />
      <instancedMesh
        ref={tuftMesh}
        args={[tuftGeo, tuftMat, TUFTS]}
        castShadow
        frustumCulled={false}
        raycast={() => null}
      />
    </group>
  );
}

/** A spinner throws a wide fan backwards and out to both sides. */
function emitSeeds(
  s: Seeds | null,
  x: number,
  y: number,
  z: number,
  heading: number,
  dt: number,
  speed: number,
): void {
  if (!s) return;
  const n = Math.min(80, Math.ceil(dt * (520 + speed * 50)));
  const count = s.life.length;
  for (let k = 0; k < n; k++) {
    const i = s.next;
    s.next = (s.next + 1) % count;
    // Out the back in a 200 degree fan, faster toward the middle.
    const spread = (Math.random() - 0.5) * Math.PI * 1.1;
    const dir = heading + Math.PI + spread;
    const v = 7 + Math.random() * 5 - Math.abs(spread) * 1.5;
    s.pos[i * 3] = x + (Math.random() - 0.5) * 0.3;
    s.pos[i * 3 + 1] = y;
    s.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.3;
    // Carry the ride's own speed, so seed trails behind it.
    s.vel[i * 3] = Math.sin(dir) * v + Math.sin(heading) * speed * 0.6;
    // Up in an arc as high as about 1.5 m before it falls.
    s.vel[i * 3 + 1] = 3.2 + Math.random() * 2.3;
    s.vel[i * 3 + 2] = Math.cos(dir) * v + Math.cos(heading) * speed * 0.6;
    s.life[i] = 1.9;
  }
}

/** A thin dusty haze drifting out of the fan with the seed. */
function emitHaze(
  s: Seeds | null,
  x: number,
  y: number,
  z: number,
  heading: number,
  dt: number,
  speed: number,
): void {
  if (!s) return;
  const n = Math.min(6, Math.ceil(dt * (45 + speed * 3)));
  const count = s.life.length;
  for (let k = 0; k < n; k++) {
    const i = s.next;
    s.next = (s.next + 1) % count;
    const dir = heading + Math.PI + (Math.random() - 0.5) * Math.PI * 0.9;
    const v = 2 + Math.random() * 3;
    s.pos[i * 3] = x;
    s.pos[i * 3 + 1] = y + 0.2;
    s.pos[i * 3 + 2] = z;
    s.vel[i * 3] = Math.sin(dir) * v + Math.sin(heading) * speed * 0.5;
    s.vel[i * 3 + 1] = 0.6 + Math.random() * 0.9;
    s.vel[i * 3 + 2] = Math.cos(dir) * v + Math.cos(heading) * speed * 0.5;
    s.life[i] = 0.9 + Math.random() * 0.5;
  }
}

function stepSeeds(
  s: Seeds | null,
  geometry: THREE.BufferGeometry,
  dt: number,
  gravity: number,
): void {
  if (!s) return;
  let alive = false;
  for (let i = 0; i < s.life.length; i++) {
    if (s.life[i] <= 0) continue;
    alive = true;
    s.life[i] -= dt;
    const o = i * 3;
    // Light seed: gravity, plus air drag that soon kills the throw.
    const drag = Math.exp(-dt * 1.6);
    s.vel[o] *= drag;
    s.vel[o + 2] *= drag;
    s.vel[o + 1] -= gravity * dt;
    s.pos[o] += s.vel[o] * dt;
    s.pos[o + 1] += s.vel[o + 1] * dt;
    s.pos[o + 2] += s.vel[o + 2] * dt;
    const ground = heightAt(s.pos[o], s.pos[o + 2]);
    if (s.pos[o + 1] < ground + 0.02 || s.life[i] <= 0) {
      s.life[i] = 0;
      s.pos[o + 1] = -1e4;
    }
  }
  if (alive) geometry.getAttribute("position").needsUpdate = true;
}

/** Each pulled clump pops up, tumbles, lands by its hole and fades after a while. */
function stepTufts(mesh: THREE.InstancedMesh | null): void {
  if (!mesh) return;
  const now = performance.now();
  let shown = 0;
  for (const t of pulledTufts.list) {
    const age = (now - t.born) / 1000;
    if (age > 30 || shown >= TUFTS) continue;
    const ground = heightAt(t.x, t.z);
    // Side it tumbles to is fixed per tuft.
    const side = ((Math.abs(t.x * 13.7 + t.z * 7.3) % 6.28) + 6.28) % 6.28;
    const flight = Math.min(1, age / 0.7);
    const hop = Math.sin(flight * Math.PI) * 0.75;
    const out = flight * 0.55;
    scratch.position.set(
      t.x + Math.cos(side) * out,
      ground + 0.06 + hop,
      t.z + Math.sin(side) * out,
    );
    // Spins in the air, then lies on its side in the grass.
    scratch.rotation.set(
      flight * 1.45 + (age > 0.7 ? 0 : Math.sin(age * 20) * 0.2),
      side,
      flight * 0.3,
    );
    const fade = age > 25 ? Math.max(0.01, 1 - (age - 25) / 5) : 1;
    scratch.scale.setScalar(1.15 * fade);
    scratch.updateMatrix();
    mesh.setMatrixAt(shown++, scratch.matrix);
  }
  if (mesh.count !== shown || shown) {
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

export default SeedSpreader;
