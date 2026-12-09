import { hopperKind, isHopperLoad } from "./farmHopper";
import {
  createAdventureProgress,
  starterGarageSlot,
  STARTER_GARAGE_TYPES,
  type AdventureProgress,
  type SavedRider,
} from "./adventureTypes";
import { LANDMARKS } from "./landmarks";
import { defaultPaintFor, OLD_DEFAULT_PAINT, starterPaint } from "./paint";
import {
  adventureSchema,
  fleetVehicleSchema,
  MAX_FLEET_VEHICLES,
  MAX_SET_DOWN,
  MAX_SAVED_LOGS,
  MAX_SAVED_STACKS,
  savedFieldSchema,
} from "./adventureSchema";
import { findField } from "./fields";
import { sanitizeSeeded } from "./grassSeedLimits";
import { findCrop } from "./crops";
import { migrateSnacks } from "./snacks";
import {
  findOffer,
  isAirVehicle,
  isLandVehicle,
  isWaterVehicle,
  OFFERS,
} from "./catalog";

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

/**
 * A damaged gas gauge must never cost the kid the ride: a fuel number out of
 * range is clamped, and anything that is not a number means a full tank.
 */
function withSaneFuel(v: Record<string, unknown>): Record<string, unknown> {
  if (!("fuel" in v)) return v;
  const { fuel, ...rest } = v;
  return typeof fuel === "number" && Number.isFinite(fuel)
    ? { ...rest, fuel: Math.max(0, Math.min(100, fuel)) }
    : rest;
}

/** A bad ride must never discard the other independently valid purchases. */
export function migrateAdventure(value: unknown): AdventureProgress {
  const defaults = createAdventureProgress(),
    raw = object(value);
  const merged: Record<string, unknown> = { ...defaults, ...raw };
  for (const key of [
    "activities",
    "hunting",
    "dog",
    "outfit",
    "space",
  ] as const)
    merged[key] = { ...defaults[key], ...object(raw[key]) };
  if (raw.fleet !== undefined) {
    const entries = Object.entries(object(raw.fleet)).flatMap(([id, value]) => {
      const parsed = fleetVehicleSchema.safeParse({
        cornLoad: 0,
        parts: [],
        ...withSaneFuel(object(value)),
        id,
      });
      return id.length <= 80 && parsed.success
        ? [[id, parsed.data] as const]
        : [];
    });
    // Prioritize the active ride if an oversized old save needs trimming.
    entries.sort(
      ([a], [b]) =>
        Number(b === raw.activeVehicleId) - Number(a === raw.activeVehicleId),
    );
    merged.fleet = Object.fromEntries(entries.slice(0, MAX_FLEET_VEHICLES));
  }
  // Trim an oversized log pile instead of losing every log to a failed parse.
  for (const key of ["logs", "stacks"] as const)
    if (Array.isArray(merged[key]))
      merged[key] = (merged[key] as unknown[]).slice(
        -(key === "logs" ? MAX_SAVED_LOGS : MAX_SAVED_STACKS),
      );
  // Keep the newest set-down bags instead of losing all of them.
  if (Array.isArray(merged.setDown))
    merged.setDown = (merged.setDown as unknown[]).slice(-MAX_SET_DOWN);
  // Trim an oversized or damaged lawn record instead of losing all of it.
  merged.seededGrass = sanitizeSeeded(raw.seededGrass);
  // One bad field must never cost the kid the other fields they bought.
  merged.fields = Object.fromEntries(
    Object.entries(object(raw.fields)).flatMap(([id, value]) => {
      const parsed = savedFieldSchema.safeParse(value);
      return findField(id) && parsed.success
        ? [[id, parsed.data] as const]
        : [];
    }),
  );
  const result: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(adventureSchema.shape)) {
    const parsed = schema.safeParse(merged[key]);
    result[key] = parsed.success
      ? parsed.data
      : defaults[key as keyof AdventureProgress];
  }
  const adventure = result as AdventureProgress;
  adventure.silo = Object.fromEntries(
    Object.entries(adventure.silo).filter(
      ([crop, liters]) => findCrop(crop) && liters > 0,
    ),
  );
  for (const v of Object.values(adventure.fleet)) {
    v.cargo = v.cargo.filter(
      (id) => id !== v.id && Object.hasOwn(adventure.fleet, id),
    );
    if (v.hitch && !Object.hasOwn(adventure.fleet, v.hitch)) v.hitch = null;
    // Grain with no known crop cannot be sold or stored, so it is let go.
    // A spreader's grass seed is the one load that is not a crop.
    // A seeder's or sprayer's big-bag hopper is kept too (lib/farmHopper.ts).
    const seed =
      (v.type === "spreader" && v.grainType === "grass-seed") ||
      (isHopperLoad(v.grainType) && hopperKind(v.type) !== null);
    if (!(v.grainLoad > 0) || (!seed && !findCrop(v.grainType))) {
      v.grainLoad = 0;
      v.grainType = null;
    }
  }
  // The chainsaw lives in exactly one place: your hands, or one ride's rack.
  let racked = false;
  for (const v of Object.values(adventure.fleet)) {
    if (!v.rackChainsaw) continue;
    if (racked || !(adventure.inventory.chainsaw ?? 0)) v.rackChainsaw = false;
    else racked = true;
  }
  relocateStarterGarageRides(adventure);
  // Bucky's food bought before the snack bag moves into it (lib/snacks.ts).
  migrateSnacks(adventure);
  recolorRedStarterRides(adventure);
  for (const plot of Object.values(adventure.plots))
    for (const building of plot.buildings)
      building.parkedVehicleIds = building.parkedVehicleIds.filter((id) =>
        Object.hasOwn(adventure.fleet, id),
      );
  if (
    adventure.activeVehicleId &&
    !Object.hasOwn(adventure.fleet, adventure.activeVehicleId)
  )
    adventure.activeVehicleId = null;
  if (adventure.delivery && !findOffer(adventure.delivery.offerId))
    adventure.delivery = null;
  if (
    adventure.helperTask?.kind === "vehicle" &&
    !findOffer(adventure.helperTask.offerId ?? "")
  )
    adventure.helperTask = null;
  return adventure;
}

/** The one-row starter layout that used to poke through the garage walls. */
const OLD_STARTER_ID = /^starter-(?:utv|truck|moto|lambo)-(\d)$/;

/**
 * Move untouched starter rides from the old garage row into the new two rows.
 *
 * Old saves stored these rides at the busted spots, so a fix to the new-game
 * layout alone would leave every existing kid with trucks stuck in the walls.
 * A ride the player has driven somewhere else keeps its spot: only one still
 * parked within 0.75 m of its old formula position counts as untouched.
 */
function relocateStarterGarageRides(adventure: AdventureProgress): void {
  for (const v of Object.values(adventure.fleet)) {
    const match = OLD_STARTER_ID.exec(v.id);
    if (!match || !v.parked) continue;
    const i = Number(match[1]);
    // Only the seven real starter slots have a new spot to move into.
    if (v.id !== `starter-${STARTER_GARAGE_TYPES[i]}-${i}`) continue;
    const oldX = LANDMARKS.garage.x - 14 + i * 5.55,
      oldZ = LANDMARKS.garage.z - 1;
    if (Math.hypot(v.position.x - oldX, v.position.z - oldZ) > 0.75) continue;
    const slot = starterGarageSlot(i);
    v.position = {
      ...v.position,
      x: LANDMARKS.garage.x + slot.x,
      z: LANDMARKS.garage.z + slot.z,
    };
  }
}

/** Any `starter-<type>-<index>` id, so a garage ride can find its slot color. */
const STARTER_SLOT_ID = /^starter-(.+)-(\d+)$/;

/**
 * Repaint the starter rides that are still the old one-size-fits-all red.
 *
 * Old saves were built when every vehicle spawned `#e63946`, so without this
 * an existing kid keeps a garage full of identical red rides. Anything the
 * player already repainted is a different color, and is left alone.
 */
function recolorRedStarterRides(adventure: AdventureProgress): void {
  for (const v of Object.values(adventure.fleet)) {
    if (!v.id.startsWith("starter-")) continue;
    if (v.paint.toLowerCase() !== OLD_DEFAULT_PAINT) continue;
    const match = STARTER_SLOT_ID.exec(v.id);
    const index = match ? Number(match[2]) : -1;
    // Only a real starter slot gets a slot color; the rest take their default.
    const slotted =
      index >= 0 && v.id === `starter-${STARTER_GARAGE_TYPES[index]}-${index}`;
    v.paint = starterPaint(v.type, slotted ? index : -1);
  }
}

type MigratedProgress<T> = {
  [Key in keyof T]: Key extends "adventure" ? AdventureProgress : T[Key];
} & { adventure: AdventureProgress };

/** Translate the original 3D ownership fields before the first new-format save. */
export function migrateProgress<
  T extends {
    adventure?: unknown;
    ownedVehicles?: unknown;
    currentVehicle?: unknown;
    paint?: unknown;
    land?: unknown;
  },
>(progress: T): MigratedProgress<T> {
  if (progress.adventure !== undefined && progress.adventure !== null)
    return {
      ...progress,
      adventure: migrateAdventure(progress.adventure),
    } as MigratedProgress<T>;
  const adventure = createAdventureProgress();
  const types = new Set(
    Array.isArray(progress.ownedVehicles)
      ? progress.ownedVehicles.filter((v): v is string => typeof v === "string")
      : [],
  );
  if (typeof progress.currentVehicle === "string")
    types.add(progress.currentVehicle);
  for (const type of types) {
    if (!isLandVehicle(type) && !isAirVehicle(type) && !isWaterVehicle(type))
      continue;
    let vehicle = Object.values(adventure.fleet).find((v) => v.type === type);
    if (!vehicle) {
      const offer = OFFERS.find((o) => o.key === type && o.kind === "vehicle");
      const template = adventure.fleet["starter-atv"];
      const id = `legacy-${adventure.nextId++}`;
      vehicle = {
        ...template,
        id,
        type,
        // The template is the red quad, so give the copy its own type color.
        paint: defaultPaintFor(type),
        position: {
          ...template.position,
          x: template.position.x + adventure.nextId * 4,
        },
        cargo: [],
        parked: true,
        purchasePrice: offer?.price ?? 0,
      };
      if (isWaterVehicle(type))
        vehicle.position = { ...adventure.fleet["starter-boat"].position };
      if (isAirVehicle(type))
        vehicle.position = { ...adventure.fleet["starter-plane"].position };
      adventure.fleet[id] = vehicle;
    }
    if (isAirVehicle(type)) adventure.aircraftOwned = true;
    if (type === progress.currentVehicle) {
      adventure.activeVehicleId = vehicle.id;
      vehicle.parked = false;
      if (
        typeof progress.paint === "string" &&
        /^#[0-9a-f]{6}$/i.test(progress.paint)
      )
        vehicle.paint = progress.paint;
    }
  }
  for (const [id, value] of Object.entries(object(progress.land))) {
    const plot = Object.hasOwn(adventure.plots, id)
      ? adventure.plots[id]
      : undefined;
    if (!plot) continue;
    const old = object(value);
    plot.owned = true;
    plot.sizeLevel =
      typeof old.size === "number" && Number.isFinite(old.size)
        ? Math.max(0, Math.min(4, Math.floor(old.size)))
        : 0;
    if (Array.isArray(old.slots))
      old.slots.slice(0, 2).forEach((type, slot) => {
        const normalized =
          typeof type === "string" ? type.replaceAll("_", "-") : "";
        const building = normalized === "house" ? "house-small" : normalized;
        if (
          [
            "garage",
            "trophy",
            "house-small",
            "house-medium",
            "house-huge",
          ].includes(building)
        )
          plot.buildings.push({
            slot: slot as 0 | 1,
            type: building as (typeof plot.buildings)[number]["type"],
            doorOpen: false,
            parkedVehicleIds: [],
          });
      });
  }
  return {
    ...progress,
    adventure: migrateAdventure(adventure),
  } as MigratedProgress<T>;
}

/** Shared startup pose for local hydration, cloud hydration and world mounting. */
export function savedRider(adventure: AdventureProgress): SavedRider {
  const rider = adventure.rider;
  const active = adventure.fleet[adventure.activeVehicleId ?? ""];
  if (rider?.mode === "foot") return rider;
  if (!active)
    return {
      mode: "foot",
      position: rider?.position ?? { x: -400, y: 1, z: 14 },
      heading: rider?.heading ?? 0,
    };
  const mode = isWaterVehicle(active.type)
    ? "boat"
    : isAirVehicle(active.type)
      ? "aircraft"
      : "vehicle";
  return {
    mode,
    position: rider?.mode === mode ? rider.position : active.position,
    heading: rider?.mode === mode ? rider.heading : active.heading,
  };
}
