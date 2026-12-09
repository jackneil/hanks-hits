"use client";

/**
 * The farm fields, Farming Simulator 25 style.
 *
 * Draws every field (ground that changes color as it is worked, crops that
 * grow taller each game day, a corner sign), the grain elevator and the farm
 * silo, and runs the little watcher that does the field work: drive a tractor
 * with a tool hitched across a field you own and the ground changes under the
 * tool; drive a combine over ripe crop and the grain pours into its tank.
 *
 * Field cells change many times a second while you work, so they live here in
 * a live copy and are written to the save in small batches (see flushFields).
 */

import { cutCheck, TANK_FULL, TOO_FAST, useHarvestSession } from "../lib/harvester";
import { harvestCut } from "../lib/harvestFx";
import { useEffect, useMemo, useRef, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { create } from "zustand";

import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { elevatorParts, farmSiloParts, elevatorSolids, farmSiloSolids } from "./architecture/grain";
import { SolidBoxes } from "./architecture/SolidBoxes";
import { materialFor } from "./architecture/materials";
import { LANDMARKS } from "../lib/landmarks";
import { trailerTransforms } from "../lib/activitiesSession";
import { FIELD_SOIL_ALPHA, makeFieldSoilMaterial } from "./fieldSoil";
import {
  cropKind,
  cropMaterial,
  cropPatchGeometry,
  tickCropWind,
} from "./cropGeometry";
import { implementSpec } from "../lib/implements";
import { hopperLevel, takeFromHopper } from "../lib/farmHopper";
import type { AdventureProgress } from "../lib/adventureTypes";
import {
  applyLime,
  applyWork,
  advanceGrowth,
  CELL,
  CELLS_PER_BAG,
  COMBINES,
  CULTIVATED,
  decodeField,
  encodeField,
  fieldAt,
  fieldProgress,
  FIELDS,
  grainCapacity,
  hasCrop,
  HARVESTED,
  harvestAt,
  isCombine,
  limeableCells,
  PLOWED,
  RIPE,
  SOWN,
  STUBBLE,
  workableCells,
  type FieldDef,
  type LiveField,
} from "../lib/fields";
import {
  bestPriceHint,
  CROPS,
  FERTILIZER_KEY,
  findCrop,
  LIME_KEY,
  priceFor,
  priceTrend,
  seedKey,
  TREND_ARROW,
  type CropId,
} from "../lib/crops";
import { ELEVATOR_RANGE } from "../lib/interactions";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";

/* -------------------------------------------------------------------------
 * The live field copy and its batched save.
 * ---------------------------------------------------------------------- */

const live = new Map<string, LiveField>();
/** The saved `fields` object the live copy was last read from or written to. */
let liveSource: AdventureProgress["fields"] | null = null;
const dirtyFields = new Set<string>();
/** Grain harvested into one combine since the last save. */
let pendingGrain: { id: string; liters: number; cropId: CropId } | null = null;
/** Repaint hooks, one per drawn field, so work shows up the same frame. */
const painters = new Map<string, () => void>();

/** Re-read the live copy from the save whenever the save moved on without us. */
function syncLive(fields: AdventureProgress["fields"]) {
  if (fields === liveSource) return;
  if (dirtyFields.size || pendingGrain) flushFields();
  const latest = useFourWheeler3dStore.getState().progress.adventure.fields;
  for (const def of FIELDS) live.set(def.id, decodeField(def, latest[def.id]));
  liveSource = latest;
  for (const paint of painters.values()) paint();
}

/** Grain in a combine's tank right now, counting what was cut since the last save. */
export function liveGrainLoad(id: string): number {
  const v = useFourWheeler3dStore.getState().progress.adventure.fleet[id];
  return (v?.grainLoad ?? 0) + (pendingGrain?.id === id ? pendingGrain.liters : 0);
}

/** The live field behind an id, decoded from the save on first use. */
export function liveField(id: string): LiveField | undefined {
  syncLive(useFourWheeler3dStore.getState().progress.adventure.fields);
  return live.get(id);
}

/**
 * Write the live field work and the combine's new grain to the save. Every E
 * action that reads fields or grain calls this first, so a sale always counts
 * the grain you just harvested.
 */
export function flushFields(
  extra?: (adventure: AdventureProgress) => AdventureProgress,
) {
  if (!dirtyFields.size && !pendingGrain && !extra) return;
  const ids = [...dirtyFields],
    grain = pendingGrain;
  dirtyFields.clear();
  pendingGrain = null;
  useFourWheeler3dStore.getState().updateProgress((p) => {
    const fields = { ...p.adventure.fields };
    for (const id of ids) {
      const f = live.get(id);
      if (f?.owned) fields[id] = encodeField(f);
    }
    let fleet = p.adventure.fleet;
    const v = grain && fleet[grain.id];
    if (grain && v)
      fleet = {
        ...fleet,
        [grain.id]: {
          ...v,
          grainLoad: Math.min(
            grainCapacity(v.type),
            (v.grainType === grain.cropId ? v.grainLoad : 0) + grain.liters,
          ),
          grainType: grain.cropId,
        },
      };
    const adventure = { ...p.adventure, fields, fleet };
    return { ...p, adventure: extra ? extra(adventure) : adventure };
  });
  liveSource = useFourWheeler3dStore.getState().progress.adventure.fields;
}

/** Use one bag from the kid's inventory, saving right away so it is never lost. */
function openBag(key: string): boolean {
  const have =
    useFourWheeler3dStore.getState().progress.adventure.inventory[key];
  if (!(have > 0)) return false;
  flushFields((a) => ({
    ...a,
    inventory: {
      ...a.inventory,
      [key]: Math.max(0, (a.inventory[key] ?? 0) - 1),
    },
  }));
  return true;
}

/* ---- FS25 big-bag hoppers (lib/farmHopper.ts), farm-store agent ---------
 * A seeder or sprayer filled from a big bag works from its own hopper first,
 * then from loose bags. Kept in this one block so the harvest code above and
 * below never has to know about it.
 */
function openHopper(toolId: string, cells: number): number {
  const a = useFourWheeler3dStore.getState().progress.adventure;
  const { taken } = takeFromHopper(a, toolId, cells);
  if (!taken) return 0;
  flushFields((next) => takeFromHopper(next, toolId, cells).adventure);
  return taken;
}
/** Crop a hopper of universal seed sows: the field's pick, else wheat. */
function hopperCrop(field: LiveField, tool: { type: string; grainLoad: number; grainType: string | null }): CropId | null {
  return hopperLevel(tool) > 0 ? (field.cropId ?? "wheat") : null;
}
/* ---- end FS25 big-bag hoppers ------------------------------------------ */

/* -------------------------------------------------------------------------
 * Little UI state the HUD does not need to know about.
 * ---------------------------------------------------------------------- */

export const useFarmUi = create<{ priceBoard: boolean }>(() => ({
  priceBoard: false,
}));

/** Kid hints, at most one new one every few seconds so they can be read. */
let lastHint = "",
  lastHintAt = 0;
function farmHint(message: string, force = false) {
  const now = performance.now();
  if (!force && message === lastHint && now - lastHintAt < 9000) return;
  if (!force && message !== lastHint && now - lastHintAt < 2500) return;
  lastHint = message;
  lastHintAt = now;
  useFourWheeler3dStore.getState().setHint(message);
}

/* -------------------------------------------------------------------------
 * Field work.
 * ---------------------------------------------------------------------- */

/** How far the tool or header sits from the middle of the machine, in meters. */
const TOOL_BEHIND = 4.2,
  HEADER_AHEAD = 3.6;
/** Below this speed nothing happens, so parking on a field never works it. */
const WORK_SPEED = 1;
const WORK_HZ = 8;

/** Which seed the field sows: what is growing, else its pick, else what you own. */
function sowingCrop(
  field: LiveField,
  inventory: Record<string, number>,
): CropId | null {
  if (
    field.cropId &&
    (hasCrop(field) ||
      field.seedLeft > 0 ||
      (inventory[seedKey(field.cropId)] ?? 0) > 0)
  )
    return field.cropId;
  return CROPS.find((c) => (inventory[seedKey(c.id)] ?? 0) > 0)?.id ?? null;
}

/** One work tick: the active machine, where its tool is and what it does there. */
function workTick(x: number, z: number, heading: number, day: number, speed = 0) {
  const store = useFourWheeler3dStore.getState();
  const a = store.progress.adventure;
  const car = a.fleet[a.activeVehicleId ?? ""];
  if (!car) return;
  const fx = Math.sin(heading),
    fz = Math.cos(heading);
  if (isCombine(car.type)) {
    // FS25 style: nothing is cut until you tap Start Harvesting, and only at
    // working speed with room in the tank (lib/harvester.ts).
    const session = useHarvestSession.getState();
    const check = cutCheck(session.on === car.id, speed, liveGrainLoad(car.id), COMBINES[car.type].tank);
    if (session.state !== check) useHarvestSession.setState({ state: check });
    const hx = x + fx * HEADER_AHEAD,
      hz = z + fz * HEADER_AHEAD;
    const def = fieldAt(hx, hz);
    if (!def) return;
    if (check === "off" || check === "slow") {
      // Driving over ripe crop with the header up: say which button cuts it.
      const ripe = check === "off" && liveField(def.id)?.owned && liveField(def.id)?.cells.includes(RIPE);
      if (ripe) farmHint("Tap 🌾 Start Harvesting to cut the crop!");
      return;
    }
    const field = liveField(def.id)!;
    if (!field.owned)
      return farmHint(
        `Field ${def.number} is for sale. Buy it at the corner sign!`,
      );
    const crop = findCrop(field.cropId);
    if (!crop || !field.cells.includes(RIPE)) {
      if (hasCrop(field))
        farmHint(
          `Field ${def.number} is still growing. Come back when it turns gold!`,
        );
      return;
    }
    // Over ripe crop: too fast, or nowhere to put it.
    if (check === "too-fast") return farmHint(TOO_FAST);
    if (check === "full") return farmHint(TANK_FULL);
    const loaded =
      car.grainLoad + (pendingGrain?.id === car.id ? pendingGrain.liters : 0);
    // Grain cut a moment ago may not be saved yet, so it counts here too.
    const tankCrop =
      car.grainLoad > 0
        ? car.grainType
        : pendingGrain?.id === car.id
          ? pendingGrain.cropId
          : null;
    if (tankCrop && tankCrop !== crop.id)
      return farmHint(
        `Your tank has ${findCrop(tankCrop)?.label ?? "other grain"} in it. Unload it before you harvest ${crop.label}!`,
      );
    const room = COMBINES[car.type].tank - loaded;
    if (room < 1)
      return farmHint(
        "Your grain tank is full! Unload into a grain trailer or sell it at the grain elevator.",
      );
    const result = harvestAt(
      field,
      hx,
      hz,
      COMBINES[car.type].header,
      heading,
      room,
    );
    if (!result.cells) {
      if (room < 200) farmHint("Your grain tank is full! Go unload it.");
      return;
    }
    pendingGrain = {
      id: car.id,
      liters:
        (pendingGrain?.id === car.id ? pendingGrain.liters : 0) + result.liters,
      cropId: crop.id,
    };
    dirtyFields.add(def.id);
    painters.get(def.id)?.();
    // The straw swath and the dust behind the header (components/HarvestFx.tsx).
    harvestCut(x, z, heading, COMBINES[car.type].header);
    farmHint(crop.harvestHint ?? `Harvesting ${crop.label}! ${crop.emoji}`);
    return;
  }
  const tool = car.hitch ? a.fleet[car.hitch] : undefined;
  const spec = tool ? implementSpec(tool.type) : undefined;
  if (!tool || !spec || spec.work === "haul" || spec.work === "spread") return;
  // A towed tool reports where it really is; fall back to just behind the hitch.
  const at = trailerTransforms.get(tool.id)?.position;
  const tx = at?.x ?? x - fx * TOOL_BEHIND,
    tz = at?.z ?? z - fz * TOOL_BEHIND;
  const def = fieldAt(tx, tz);
  if (!def) return;
  const field = liveField(def.id)!;
  if (!field.owned)
    return farmHint(
      `Field ${def.number} is for sale. Buy it at the corner sign!`,
    );
  const width = spec.workWidth;
  const work = spec.work;
  let changed = 0;
  if (work === "sow") {
    // FS25 big bags: a hopper of universal seed sows the field's pick.
    const cropId =
      (hopperLevel(tool) > 0 ? hopperCrop(field, tool) : null) ??
      sowingCrop(field, a.inventory);
    const crop = findCrop(cropId);
    if (!crop)
      return farmHint(
        "Hitch a seeder and buy seed to sow! Seed is at the Anything Store and the Farm Equipment store.",
      );
    if (!workableCells(field, "sow", tx, tz, width, heading)) {
      const under = field.cells[cellIndexAt(def, tx, tz)];
      if (under === STUBBLE || under === HARVESTED)
        farmHint("Cultivate first, then sow! Hitch a cultivator or a plow.");
      return;
    }
    if (field.cropId && field.cropId !== crop.id && !hasCrop(field))
      field.seedLeft = 0;
    if (field.seedLeft <= 0) {
      // FS25 big bags: the seeder's own hopper first (lib/farmHopper.ts).
      const fromHopper = openHopper(tool.id, CELLS_PER_BAG);
      if (fromHopper > 0) field.seedLeft += fromHopper;
      else if (!openBag(seedKey(crop.id)))
        return farmHint(
          `You are out of ${crop.label} seed. Fill the seeder from a Seed Big Bag, or buy seed bags at the Farm Equipment store!`,
        );
      else field.seedLeft += CELLS_PER_BAG;
      dirtyFields.add(def.id);
    }
    changed = applyWork(field, "sow", tx, tz, width, heading, {
      cropId: crop.id,
      day,
      limit: field.seedLeft,
    });
    field.seedLeft -= changed;
    if (changed) farmHint(`Sowing ${crop.label}! ${crop.emoji}`);
    else if (field.cropId !== crop.id)
      farmHint(
        `Field ${def.number} already has ${findCrop(field.cropId)?.label} growing.`,
      );
  } else if (work === "fertilize") {
    if (workableCells(field, "fertilize", tx, tz, width, heading)) {
      if (field.fertLeft <= 0) {
        // FS25 big bags: the sprayer's own hopper first (lib/farmHopper.ts).
        const fromHopper = openHopper(tool.id, CELLS_PER_BAG);
        if (fromHopper > 0) field.fertLeft += fromHopper;
        else if (openBag(FERTILIZER_KEY)) field.fertLeft += CELLS_PER_BAG;
        dirtyFields.add(def.id);
      }
      if (field.fertLeft > 0) {
        changed = applyWork(field, "fertilize", tx, tz, width, heading, {
          limit: field.fertLeft,
        });
        field.fertLeft -= changed;
      }
    }
    // Lime rides along in the same sprayer when you have some.
    if (
      field.limeLeft <= 0 &&
      limeableCells(field, tx, tz, width, heading) > 0 &&
      openBag(LIME_KEY)
    ) {
      field.limeLeft += CELLS_PER_BAG;
      dirtyFields.add(def.id);
    }
    if (field.limeLeft > 0) {
      const limed = applyLime(field, tx, tz, width, heading, field.limeLeft);
      field.limeLeft -= limed;
      changed += limed;
    }
    if (changed) farmHint("Spraying! Fed crops grow bigger.");
    else if (
      field.fertLeft <= 0 &&
      !(store.progress.adventure.inventory[FERTILIZER_KEY] > 0)
    )
      farmHint(
        "Out of fertilizer! Fill up from a Fertilizer Big Bag, or buy fertilizer bags at the Farm Equipment store.",
      );
  } else {
    changed = applyWork(field, work, tx, tz, width, heading);
    if (changed)
      farmHint(
        work === "cultivate"
          ? "Cultivating! Next, hitch a seeder to sow."
          : work === "plow"
            ? "Plowing! Plowed ground grows more for three harvests."
            : "Rolling! Flat ground grows a little more.",
      );
    else if (work !== "roll" && hasCrop(field)) {
      const under = field.cells[cellIndexAt(def, tx, tz)];
      if (under >= SOWN && under <= RIPE)
        farmHint("This part is already planted. Your tool will not hurt it!");
    }
  }
  if (changed) {
    dirtyFields.add(def.id);
    painters.get(def.id)?.();
  }
}

function cellIndexAt(def: FieldDef, x: number, z: number) {
  const col = Math.min(
      def.cols - 1,
      Math.max(0, Math.floor((x - def.rect.minX) / CELL)),
    ),
    row = Math.min(
      def.rows - 1,
      Math.max(0, Math.floor((z - def.rect.minZ) / CELL)),
    );
  return row * def.cols + col;
}

/** Grow every owned field to today, and cheer when one turns ripe. */
function growFields(day: number, announce: boolean) {
  syncLive(useFourWheeler3dStore.getState().progress.adventure.fields);
  const ripened: number[] = [];
  for (const def of FIELDS) {
    const field = live.get(def.id);
    if (!field?.owned) continue;
    const wasRipe = field.cells.includes(RIPE);
    if (!advanceGrowth(field, day)) continue;
    dirtyFields.add(def.id);
    painters.get(def.id)?.();
    if (!wasRipe && field.cells.includes(RIPE)) ripened.push(def.number);
  }
  flushFields();
  if (announce && ripened.length)
    farmHint(
      `\u{1F33E} Field ${ripened.join(" and ")} ${ripened.length > 1 ? "are" : "is"} ripe! Bring a combine.`,
      true,
    );
}

/* -------------------------------------------------------------------------
 * Drawing.
 * ---------------------------------------------------------------------- */

/** Ground colors as sRGB bytes, written straight into the field texture. */
const bytes = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];
const GROUND_COLORS: Record<number, [number, number, number]> = {
  [STUBBLE]: bytes("#9a8c5a"),
  [CULTIVATED]: bytes("#6e5435"),
  [PLOWED]: bytes("#4f3922"),
  [HARVESTED]: bytes("#b3a161"),
};
const PLANTED_GROUND = bytes("#5c4630");
/** How tall each crop stands when ripe, in meters. */
const CROP_HEIGHT: Partial<Record<CropId, number>> = {
  corn: 2.4,
  sunflower: 2,
  sorghum: 1.8,
  canola: 1.4,
  potatoes: 0.6,
  sugarbeet: 0.55,
  spinach: 0.4,
  greenbeans: 0.7,
  peas: 0.7,
  soybeans: 0.9,
};
/** Share of full height at sown, growing 1 to 4, ripe. */
const STAGE_HEIGHT = [0.08, 0.2, 0.42, 0.66, 0.88, 1];

const scratch = new THREE.Object3D(),
  tint = new THREE.Color();

/** Repaint one field's ground texture and crop instances from the live copy. */
function paintField(
  def: FieldDef,
  texture: THREE.DataTexture,
  heights: Float32Array,
  mesh: THREE.InstancedMesh | null,
) {
  const field = live.get(def.id);
  if (!field) return;
  const crop = findCrop(field.cropId);
  // Rows of real stalks, cornstalks or leafy plants, by crop (cropGeometry.ts).
  if (mesh) {
    const patch = cropPatchGeometry(cropKind(crop?.id));
    if (mesh.geometry !== patch) mesh.geometry = patch;
  }
  const data = texture.image.data as Uint8Array;
  const tall = crop ? (CROP_HEIGHT[crop.id] ?? 1.1) : 1;
  for (let row = 0; row < def.rows; row++)
    for (let col = 0; col < def.cols; col++) {
      const i = row * def.cols + col,
        code = field.cells[i];
      const rgb =
        code >= SOWN && code <= RIPE
          ? PLANTED_GROUND
          : (GROUND_COLORS[code] ?? GROUND_COLORS[STUBBLE]);
      // Darker where fertilizer went down, so a kid can see the sprayer work.
      const shade = field.bonus[i] & 1 ? 0.85 : 1;
      // The texture's first row is the far (+z) edge of the plane.
      const t = ((def.rows - 1 - row) * def.cols + col) * 4;
      data[t] = rgb[0] * shade;
      data[t + 1] = rgb[1] * shade;
      data[t + 2] = rgb[2] * shade;
      // Alpha tags how the soil was worked, for the furrows in fieldSoil.ts.
      data[t + 3] =
        code >= SOWN && code <= RIPE
          ? FIELD_SOIL_ALPHA.planted
          : code === PLOWED
            ? FIELD_SOIL_ALPHA.plowed
            : code === CULTIVATED
              ? FIELD_SOIL_ALPHA.cultivated
              : FIELD_SOIL_ALPHA.stubble;
      if (!mesh) continue;
      const planted = crop && code >= SOWN && code <= RIPE;
      const stage = planted ? code - SOWN : 0;
      // A little height wobble per cell, so a field never looks like one slab.
      // The crop shader adds smooth patchy height on top, across cells.
      const wobble = 0.96 + ((i * 7919) % 23) / 280;
      scratch.position.set(
        def.rect.minX + (col + 0.5) * CELL,
        heights[i] - 0.25,
        def.rect.minZ + (row + 0.5) * CELL,
      );
      scratch.scale.set(
        1,
        planted ? STAGE_HEIGHT[stage] * tall * wobble + 0.25 : 0.0001,
        1,
      );
      scratch.updateMatrix();
      mesh.setMatrixAt(i, scratch.matrix);
      mesh.setColorAt(i, tint.set(planted ? crop.colors[stage] : "#ffffff"));
    }
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  if (mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}

function FieldPatch({ def, owned }: { def: FieldDef; owned: boolean }) {
  const count = def.cols * def.rows;
  const { geometry, texture, heights, soilMaterial } = useMemo(() => {
    const w = def.rect.maxX - def.rect.minX,
      d = def.rect.maxZ - def.rect.minZ;
    const g = new THREE.PlaneGeometry(w, d, def.cols * 2, def.rows * 2);
    g.rotateX(-Math.PI / 2);
    const cx = (def.rect.minX + def.rect.maxX) / 2,
      cz = (def.rect.minZ + def.rect.maxZ) / 2;
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + cx,
        z = pos.getZ(i) + cz;
      pos.setXYZ(i, x, heightAt(x, z) + 0.16, z);
    }
    g.computeVertexNormals();
    const data = new Uint8Array(count * 4);
    const t = new THREE.DataTexture(data, def.cols, def.rows);
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.NearestFilter;
    t.colorSpace = THREE.SRGBColorSpace;
    const h = new Float32Array(count);
    for (let row = 0; row < def.rows; row++)
      for (let col = 0; col < def.cols; col++)
        h[row * def.cols + col] = heightAt(
          def.rect.minX + (col + 0.5) * CELL,
          def.rect.minZ + (row + 0.5) * CELL,
        );
    const soilMaterial = makeFieldSoilMaterial(
      t,
      { width: w, depth: d },
      { cols: def.cols, rows: def.rows },
    );
    return { geometry: g, texture: t, heights: h, soilMaterial };
  }, [def, count]);
  const crops = useRef<THREE.InstancedMesh>(null);
  // Shared, never disposed here: paintField swaps in the right crop's rows.
  const cropGeometry = cropPatchGeometry("grain");

  useEffect(() => {
    const paint = () => paintField(def, texture, heights, crops.current);
    painters.set(def.id, paint);
    paint();
    return () => {
      if (painters.get(def.id) === paint) painters.delete(def.id);
    };
  }, [def, texture, heights, owned]);

  useEffect(
    () => () => {
      geometry.dispose();
      texture.dispose();
      soilMaterial.dispose();
    },
    [geometry, texture, soilMaterial],
  );

  if (!owned) return <FieldCorners def={def} />;
  return (
    <group>
      <mesh
        geometry={geometry}
        material={soilMaterial}
        receiveShadow
        renderOrder={1}
      />
      <instancedMesh
        ref={crops}
        args={[cropGeometry, cropMaterial(), count]}
        frustumCulled={false}
        receiveShadow
        onBeforeRender={tickCropWind}
      >
        {/* Made up front, so the shader always knows crops have colors. */}
        <instancedBufferAttribute
          attach="instanceColor"
          args={[new Float32Array(count * 3).fill(1), 3]}
        />
      </instancedMesh>
    </group>
  );
}

/** A field for sale: four white corner stakes, so the kid can see its edges. */
function FieldCorners({ def }: { def: FieldDef }) {
  const { minX, maxX, minZ, maxZ } = def.rect;
  return (
    <group>
      {[
        [minX, minZ],
        [maxX, minZ],
        [minX, maxZ],
        [maxX, maxZ],
      ].map(([x, z]) => (
        <mesh key={`${x}:${z}`} position={[x, heightAt(x, z) + 0.6, z]}>
          <boxGeometry args={[0.2, 1.2, 0.2]} />
          <meshStandardMaterial color="#f4f0e5" />
        </mesh>
      ))}
    </group>
  );
}

/** The corner sign: "Field 3", plus a for-sale tag or what is growing. */
function FieldSign({
  def,
  detail,
  forSale,
  near,
}: {
  def: FieldDef;
  detail: string;
  forSale: boolean;
  near: boolean;
}) {
  const y = heightAt(def.sign.x, def.sign.z);
  return (
    <group position={[def.sign.x, y, def.sign.z]}>
      <mesh position={[0, 1.2, 0]} castShadow>
        <boxGeometry args={[0.17, 2.4, 0.17]} />
        <meshStandardMaterial color="#746047" roughness={1} />
      </mesh>
      <mesh position={[0, 2.45, 0]} castShadow>
        <boxGeometry args={[3.2, 1.4, 0.13]} />
        <meshStandardMaterial color={forSale ? "#9a3b2a" : "#3e6650"} />
      </mesh>
      {near && (
        <Html
          position={[0, 2.5, 0.1]}
          center
          distanceFactor={20}
          style={{ pointerEvents: "none" }}
        >
          <div className="w-36 text-center text-xs font-bold text-white">
            <p>Field {def.number}</p>
            <p className="mt-1 text-[10px] font-normal">{detail}</p>
          </div>
        </Html>
      )}
    </group>
  );
}

const ELEVATOR_SOLIDS = elevatorSolids(),
  SILO_SOLIDS = farmSiloSolids();
const grainCache = new Map<() => unknown, ReturnType<typeof farmSiloParts>>();
/** Corrugated bins, roofs, ladders and towers: one draw per material. */
function GrainStructure({ build }: { build: typeof farmSiloParts }) {
  let parts = grainCache.get(build);
  if (!parts) {
    parts = build();
    grainCache.set(build, parts);
  }
  return (
    <group>
      {parts.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key, true)}
          castShadow={!key.startsWith("glass")}
          receiveShadow
          dispose={null}
        />
      ))}
    </group>
  );
}

/** The grain elevator: three tall bins and a leg tower, the sell point. */
function GrainElevator({ near }: { near: boolean }) {
  const at = LANDMARKS.grainElevator;
  const y = heightAt(at.x, at.z);
  const day = useFourWheeler3dStore((s) => s.progress.day);
  return (
    <group position={[at.x, y, at.z]}>
      <RigidBody type="fixed" colliders={false}>
        {[-5, 0, 5].map((dz) => (
          <CylinderCollider key={dz} args={[6, 2.3]} position={[0, 6, dz]} />
        ))}
      </RigidBody>
      <SolidBoxes solids={ELEVATOR_SOLIDS} name="grain-elevator-solids" />
      <GrainStructure build={elevatorParts} />
      {near && (
        <Html
          position={[3.2, 6, 0]}
          center
          distanceFactor={30}
          style={{ pointerEvents: "none" }}
        >
          <div className="w-44 rounded bg-slate-950/85 px-3 py-2 text-center text-xs font-bold text-white">
            <p>GRAIN ELEVATOR</p>
            <p className="mt-1 text-[10px] font-normal">
              Sell grain here. Today&apos;s best: {bestCrop(day).emoji}{" "}
              {bestCrop(day).label}
            </p>
          </div>
        </Html>
      )}
    </group>
  );
}

function bestCrop(day: number) {
  return CROPS.reduce((best, crop) =>
    priceFor(crop, day) / crop.basePrice > priceFor(best, day) / best.basePrice
      ? crop
      : best,
  );
}

/** The farm silo by the barn, where grain waits for a better price. */
function FarmSilo({ near, stored }: { near: boolean; stored: number }) {
  const at = LANDMARKS.farmSilo;
  const y = heightAt(at.x, at.z);
  return (
    <group position={[at.x, y, at.z]}>
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[5, 2.6]} position={[0, 5, 0]} />
      </RigidBody>
      <SolidBoxes solids={SILO_SOLIDS} name="farm-silo-solids" />
      <GrainStructure build={farmSiloParts} />
      {near && (
        <Html
          position={[0, 7, 2.8]}
          center
          distanceFactor={25}
          style={{ pointerEvents: "none" }}
        >
          <div className="whitespace-nowrap rounded bg-slate-950/85 px-3 py-1 text-xs font-bold text-white">
            FARM SILO · {Math.round(stored).toLocaleString("en-US")} L
          </div>
        </Html>
      )}
    </group>
  );
}

/* -------------------------------------------------------------------------
 * The price board. A real panel with a big close button, so it works by tap
 * alone on an iPad with no Escape key.
 * ---------------------------------------------------------------------- */

function PriceBoard({ day, onClose }: { day: number; onClose: () => void }) {
  const rows = CROPS.map((crop) => ({
    crop,
    price: priceFor(crop, day),
    trend: priceTrend(crop, day),
  }));
  const hint = bestPriceHint(day);
  const spoken = `Crop prices for day ${day}. ${hint} ${rows
    .map((r) => `${r.crop.label}, ${r.price} dollars, ${r.trend}.`)
    .join(" ")}`;
  return (
    <div className="fw-panel-backdrop">
      <div
        className="fw-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Crop prices"
      >
        <header>
          <div>
            <small>GRAIN ELEVATOR</small>
            <h2>Today&apos;s crop prices</h2>
          </div>
          <button onClick={onClose} aria-label="Close panel">
            ×
          </button>
        </header>
        <div className="fw-panel-body">
          <ReadAloudButton variant="icon" text={() => spoken} />
          <p className="fw-muted">
            Prices per 1,000 L, day {day}. {hint}
          </p>
          <div>
            {rows.map(({ crop, price, trend }) => (
              <div
                key={crop.id}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  minHeight: 44,
                  alignItems: "center",
                  padding: "0 6px",
                  borderBottom: "1px solid #ffffff18",
                }}
              >
                <span>
                  {crop.emoji} {crop.label}
                </span>
                <strong
                  style={{
                    color:
                      trend === "up"
                        ? "#9be38a"
                        : trend === "down"
                          ? "#ffb3a0"
                          : undefined,
                  }}
                >
                  ${price.toLocaleString("en-US")} {TREND_ARROW[trend]}
                </strong>
              </div>
            ))}
          </div>
          <button
            className="fw-primary"
            onClick={onClose}
            style={{ marginTop: 16, width: "100%" }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The board lives in its own little DOM root beside the canvas: this whole
 * file runs inside the 3D scene, where normal page elements cannot go.
 */
function PriceBoardHost() {
  const gl = useThree((s) => s.gl);
  const open = useFarmUi((s) => s.priceBoard);
  const day = useFourWheeler3dStore((s) => s.progress.day);
  const root = useRef<Root | null>(null);
  useEffect(() => {
    const host = document.createElement("div");
    // Same layer rules as the HUD (.fw-ui), one step above it.
    host.className = "fw-ui";
    host.style.zIndex = "46";
    (gl.domElement.parentElement?.parentElement ?? document.body).appendChild(
      host,
    );
    const r = createRoot(host);
    root.current = r;
    return () => {
      root.current = null;
      // Unmount after this render pass finishes, as React asks.
      setTimeout(() => {
        r.unmount();
        host.remove();
      }, 0);
    };
  }, [gl]);
  useEffect(() => {
    root.current?.render(
      open ? (
        <PriceBoard
          day={day}
          onClose={() => useFarmUi.setState({ priceBoard: false })}
        />
      ) : null,
    );
  }, [open, day]);
  return null;
}

/* -------------------------------------------------------------------------
 * The whole farm.
 * ---------------------------------------------------------------------- */

/** Draw distance for signs and labels, in meters. */
const LABEL_RANGE = 140;

export function Fields() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const saved = useFourWheeler3dStore((s) => s.progress.adventure.fields);
  const silo = useFourWheeler3dStore((s) => s.progress.adventure.silo);
  const inventory = useFourWheeler3dStore(
    (s) => s.progress.adventure.inventory,
  );
  const [near, setNear] = useState<Record<string, boolean>>({});
  const tick = useRef(0),
    labelTick = useRef(0),
    flushTick = useRef(0);

  // The live copy follows the save (a fresh game, a cloud load, a purchase),
  // and a save from somewhere else catches up on the days it missed.
  useEffect(() => {
    if (saved === liveSource) return;
    syncLive(saved);
    growFields(useFourWheeler3dStore.getState().progress.day, false);
  }, [saved]);

  useEffect(() => {
    // Catch up on growth from days that passed while this was not mounted.
    growFields(useFourWheeler3dStore.getState().progress.day, false);
    const unsubscribe = useFourWheeler3dStore.subscribe((state, previous) => {
      if (state.progress.day !== previous.progress.day)
        growFields(state.progress.day, true);
      // Save the field work whenever the game pauses or the ride changes.
      if (
        (state.isPaused && !previous.isPaused) ||
        state.mode !== previous.mode ||
        state.progress.adventure.activeVehicleId !==
          previous.progress.adventure.activeVehicleId
      )
        flushFields();
    });
    const save = () => flushFields();
    window.addEventListener("pagehide", save);
    return () => {
      unsubscribe();
      window.removeEventListener("pagehide", save);
      flushFields();
      live.clear();
      liveSource = null;
      useFarmUi.setState({ priceBoard: false });
    };
  }, []);

  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    if (!store.hasStarted || store.isPaused) return;
    const dt = Math.min(delta, 0.1);
    tick.current += dt;
    labelTick.current += dt;
    flushTick.current += dt;
    if (flushTick.current >= 1.5) {
      flushTick.current = 0;
      flushFields();
    }
    const p = playerPos.current;
    if (labelTick.current >= 0.5) {
      labelTick.current = 0;
      let changed = false;
      const next: Record<string, boolean> = {};
      const check = (key: string, x: number, z: number) => {
        next[key] = Math.hypot(p.x - x, p.z - z) < LABEL_RANGE;
        if (next[key] !== (near[key] ?? false)) changed = true;
      };
      for (const def of FIELDS) check(def.id, def.sign.x, def.sign.z);
      check("elevator", LANDMARKS.grainElevator.x, LANDMARKS.grainElevator.z);
      check("silo", LANDMARKS.farmSilo.x, LANDMARKS.farmSilo.z);
      if (changed) setNear(next);
      // Walk or drive away and the price board tidies itself up.
      if (
        useFarmUi.getState().priceBoard &&
        Math.hypot(
          p.x - LANDMARKS.grainElevator.x,
          p.z - LANDMARKS.grainElevator.z,
        ) >
          ELEVATOR_RANGE + 12
      )
        useFarmUi.setState({ priceBoard: false });
    }
    if (tick.current < 1 / WORK_HZ) return;
    tick.current = 0;
    if (store.mode !== "vehicle" || useAdventureSession.getState().panel)
      return;
    if (Math.abs(playerSpeedRef.current) < WORK_SPEED) return;
    const q = playerQuat.current;
    const heading = Math.atan2(
      2 * (q.w * q.y + q.x * q.z),
      1 - 2 * (q.x * q.x + q.y * q.y),
    );
    workTick(p.x, p.z, heading, store.progress.day, playerSpeedRef.current);
  });

  const stored = Object.values(silo).reduce((sum, l) => sum + l, 0);
  return (
    <>
      {FIELDS.map((def) => {
        const s = saved[def.id];
        const owned = Boolean(s?.owned);
        return (
          <group key={def.id}>
            <FieldPatch def={def} owned={owned} />
            <FieldSign
              def={def}
              forSale={!owned}
              near={Boolean(near[def.id])}
              detail={signDetail(def, owned, inventory)}
            />
          </group>
        );
      })}
      <GrainElevator near={Boolean(near.elevator)} />
      <FarmSilo near={Boolean(near.silo)} stored={stored} />
      <PriceBoardHost />
    </>
  );
}

/** The small line under "Field N" on its sign. */
function signDetail(
  def: FieldDef,
  owned: boolean,
  inventory: Record<string, number>,
): string {
  if (!owned) return `FOR SALE · $${def.price.toLocaleString("en-US")}`;
  const field = live.get(def.id);
  if (!field) return "Yours!";
  const crop = findCrop(field.cropId);
  if (crop && hasCrop(field)) {
    const progress = fieldProgress(field);
    return progress.ripe
      ? `${crop.emoji} ${crop.label} is ripe!`
      : `${crop.emoji} ${crop.label} ${Math.round(progress.grown * 100)}% grown`;
  }
  const next = findCrop(sowingCrop(field, inventory));
  const worked = field.cells.some((c) => c === CULTIVATED || c === PLOWED);
  return worked
    ? `Ready to sow${next ? ` ${next.label}` : ""}!`
    : "Yours! Cultivate it first.";
}

export default Fields;
