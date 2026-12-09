/**
 * KING OF THE SEA and the sea-going Tesla Roadsters.
 *
 * Hank: "Add a car to the dealership called King of the Sea. You can get in
 * the car, and you can drive on land and drive on water. It should be able
 * to go super fast on land and super fast on water. Put a Tesla logo on it,
 * make it electric, and make it a Tesla. It should be $201,000 to buy."
 * Then: the Roadster comes in three versions (Normal, Boat, Boat/Submarine),
 * each still with the regular or long-lasting battery; and "when you go in
 * the water, you can click 'Turn into boat.' After you turn into a boat, you
 * can click 'Turn into submarine,' and then you can go underwater".
 *
 * The versions are parts on the ride (like the long-lasting battery), so
 * there is still one Roadster type and old saves don't change:
 *   AMPHIBIOUS  floats, and turns into a boat in the water
 *   SUBMARINE   the boat can also dive (always fitted with AMPHIBIOUS)
 * King of the Sea is its own ride type and is always amphibious.
 *
 * Everything here is pure (the tests call it); components/SeaCar.tsx does
 * the switching, Transport.tsx sails it and Vehicle.tsx floats it.
 */
import { create } from "zustand";
import { buyOffer, type EconomyProgress, type TransactionResult } from "./economy";
import { adventureSchema } from "./adventureSchema";
import type { AdventurePosition, FleetVehicle } from "./adventureTypes";
import { LONG_BATTERY, LONG_BATTERY_UPGRADE, TESLA_PRICE, hasLongBattery } from "./teslaRoadster";

export const KING = "kingofsea";
/**
 * Hank: "It costs $430,000 to buy the car." It flies like the Roadster and
 * is always a boat AND a submarine; the long-lasting battery adds the same
 * $50,000 as on the Roadster.
 */
export const KING_PRICE = 430_000;
export const KING_LONG_PRICE = KING_PRICE + LONG_BATTERY_UPGRADE;
export const KING_OFFER = "dealership:kingofsea";
/** What a new King of the Sea costs, with either battery. */
export const kingPrice = (long: boolean) => (long ? KING_LONG_PRICE : KING_PRICE);

export const AMPHIBIOUS = "amphibious";
export const SUBMARINE = "submarine";

export type RoadsterVersion = "normal" | "boat" | "sub";
export const ROADSTER_VERSIONS: Record<RoadsterVersion, { label: string; short: string; price: number; parts: string[] }> = {
  normal: { label: "Tesla Roadster Normal", short: "Normal", price: TESLA_PRICE, parts: [] },
  boat: { label: "Tesla Roadster Boat", short: "Boat", price: 340_000, parts: [AMPHIBIOUS] },
  sub: { label: "Tesla Roadster Boat/Submarine", short: "Boat/Submarine", price: 450_000, parts: [AMPHIBIOUS, SUBMARINE] },
};
export const VERSION_ORDER: readonly RoadsterVersion[] = ["normal", "boat", "sub"];

/** What a new Roadster costs: its version, plus $50,000 for the long-lasting battery. */
export function roadsterPrice(version: RoadsterVersion, long: boolean): number {
  return ROADSTER_VERSIONS[version].price + (long ? LONG_BATTERY_UPGRADE : 0);
}

/** What this ride can do in the water. */
export function seaAbility(type: string | null | undefined, parts: readonly string[] | null | undefined) {
  // King of the Sea is always a boat and a submarine (old saves with or
  // without the "submarine" part included: nothing to migrate or charge).
  if (type === KING) return { boat: true, sub: true };
  const sub = !!parts?.includes(SUBMARINE);
  const boat = type === KING || (type === "tesla" && (sub || !!parts?.includes(AMPHIBIOUS)));
  return { boat, sub: boat && sub };
}
export const canFloat = (type: string | null | undefined, parts: readonly string[] | null | undefined) =>
  seaAbility(type, parts).boat;

/** Which version a Roadster (or King) is. */
export function versionOf(v: Pick<FleetVehicle, "type" | "parts">): RoadsterVersion {
  const a = seaAbility(v.type, v.parts);
  return a.sub ? "sub" : a.boat ? "boat" : "normal";
}

/** The ride's full name with its version, for the Tesla app and the cards. */
export function seaVersionLabel(v: Pick<FleetVehicle, "type" | "parts">): string | null {
  if (v.type === KING) return hasLongBattery(v.parts) ? "King of the Sea (long-lasting battery)" : "King of the Sea";
  if (v.type !== "tesla") return null;
  return ROADSTER_VERSIONS[versionOf(v)].label;
}

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;
const round = (n: number) => Math.round(n * 100) / 100;

/** Buy a Roadster version (Normal, Boat, Boat/Submarine) with either battery. */
export function buyRoadsterVersion(
  p: EconomyProgress,
  at: AdventurePosition,
  version: RoadsterVersion,
  long: boolean,
): TransactionResult {
  const total = roadsterPrice(version, long);
  const name = ROADSTER_VERSIONS[version].label;
  if (!(p.money >= total)) return { ok: false, message: `You need ${dollars(total)} for the ${name}.` };
  const extraParts = [...ROADSTER_VERSIONS[version].parts, ...(long ? [LONG_BATTERY] : [])];
  return buyWithParts(p, "dealership:tesla", "tesla", at, total - TESLA_PRICE, extraParts, `Bought the ${name}${long ? " with the long-lasting battery" : ""}! ⚡`);
}

/** Buy King of the Sea with the regular or the long-lasting battery. */
export function buyKingOfSea(p: EconomyProgress, at: AdventurePosition, long: boolean): TransactionResult {
  const total = kingPrice(long);
  if (!(p.money >= total)) return { ok: false, message: `You need ${dollars(total)} for King of the Sea.` };
  return buyWithParts(
    p,
    KING_OFFER,
    KING,
    at,
    total - KING_PRICE,
    long ? [LONG_BATTERY] : [],
    `Bought King of the Sea${long ? " with the long-lasting battery" : ""}! It flies, drives, and turns into a boat and a submarine. \u{1F30A}`,
  );
}

function buyWithParts(
  p: EconomyProgress,
  offerId: string,
  type: string,
  at: AdventurePosition,
  extra: number,
  parts: string[],
  message: string,
): TransactionResult {
  const result = buyOffer(p, offerId, at);
  if (!result.ok) return result;
  const fleet = result.patch.adventure.fleet;
  const fresh = Object.keys(fleet).find((id) => !Object.hasOwn(p.adventure.fleet, id) && fleet[id].type === type);
  // buyOffer always parks a bought car straight into the fleet. If that ever
  // changes (a delivery), refuse rather than sell the version or battery
  // without charging for it or fitting its parts.
  if (!fresh) return { ok: false, message: "That ride can't be bought here right now." };
  if (parts.length) fleet[fresh] = { ...fleet[fresh], parts: [...fleet[fresh].parts, ...parts] };
  return { ok: true, patch: { ...result.patch, money: round(result.patch.money - extra) }, message };
}

/** What moving a ride up to a better version costs (the price difference), or null if it can't. */
export function upgradeCost(v: Pick<FleetVehicle, "type" | "parts">, to: RoadsterVersion): number | null {
  // King of the Sea comes with everything (its only upgrade is the battery).
  if (v.type === KING) return null;
  if (v.type !== "tesla") return null;
  const from = versionOf(v);
  if (VERSION_ORDER.indexOf(to) <= VERSION_ORDER.indexOf(from)) return null;
  return ROADSTER_VERSIONS[to].price - ROADSTER_VERSIONS[from].price;
}

/** The rides a kid owns that could move up a version, with the best next step. */
export function upgradeableSeaRides(p: EconomyProgress): { id: string; to: RoadsterVersion; cost: number }[] {
  const out: { id: string; to: RoadsterVersion; cost: number }[] = [];
  for (const v of Object.values(p.adventure.fleet))
    for (const to of VERSION_ORDER) {
      const cost = upgradeCost(v, to);
      if (cost !== null) {
        out.push({ id: v.id, to, cost });
        break;
      }
    }
  return out;
}

/** Upgrade a Roadster (or King) to a better version for the price difference. */
export function upgradeSeaVersion(
  p: EconomyProgress & { land?: Record<string, { size: number; slots: string[] }> },
  vehicleId: string,
  to: RoadsterVersion,
): TransactionResult {
  const v = Object.hasOwn(p.adventure.fleet, vehicleId) ? p.adventure.fleet[vehicleId] : undefined;
  if (!v) return { ok: false, message: "That ride isn't yours." };
  const cost = upgradeCost(v, to);
  if (cost === null) return { ok: false, message: "That ride already has this!" };
  if (!(p.money >= cost)) return { ok: false, message: `You need ${dollars(cost)} for the upgrade.` };
  const want = ROADSTER_VERSIONS[to].parts;
  const adventure = structuredClone(p.adventure);
  adventure.fleet[vehicleId] = { ...v, parts: [...v.parts, ...want.filter((x) => !v.parts.includes(x))] };
  if (!adventureSchema.safeParse(adventure).success) return { ok: false, message: "That ride can't take any more parts." };
  return {
    ok: true,
    patch: { money: round(p.money - cost), totalEarned: p.totalEarned, ownedVehicles: p.ownedVehicles, adventure, land: p.land ?? {} },
    message: `Your Roadster is the ${ROADSTER_VERSIONS[to].label} now!`,
  };
}

// ---------------------------------------------------------------------------
// Car, boat, submarine
// ---------------------------------------------------------------------------

export type SeaMode = "car" | "boat" | "sub";

/** Water at least this deep (m): "🚤 Turn into boat" shows. */
export const BOAT_DEPTH = 0.8;
/** Water shallower than this: "🚗 Turn into car" shows (the wheels reach the bottom). */
export const CAR_DEPTH = 1.4;
/** A boat in water this shallow drives up onto land: it turns back into a car by itself. */
export const BEACH_DEPTH = 0.45;
/** Water at least this deep: "🫧 Turn into submarine" shows. */
export const SUB_DEPTH = 4;
/** The submarine stays this far under the surface, and this far off the bottom. */
export const SUB_TOP = 1.4;
export const SUB_KEEL = 1.6;
/** How fast it dives and rises, in m/s. */
export const SUB_DIVE_SPEED = 3.2;
/** How long the change (wheels up, propeller out, nose into a bow) takes, in seconds. */
export const MORPH_SECONDS = 1.5;
/** Extra battery per second (percent) out on the water, unless it has the long-lasting battery. */
export const SEA_BURN = 0.2;
export const seaBurnRate = (long: boolean) => (long ? 0 : SEA_BURN);

export type SeaButton = "boat" | "car" | "sub" | "surface";

/** The buttons for this mode at this water depth. */
export function seaButtons(mode: SeaMode, ability: { boat: boolean; sub: boolean }, depth: number): SeaButton[] {
  if (!ability.boat) return [];
  if (mode === "car") return depth >= BOAT_DEPTH ? ["boat"] : [];
  if (mode === "sub") return ["surface"];
  const out: SeaButton[] = [];
  if (ability.sub && depth >= SUB_DEPTH) out.push("sub");
  if (depth < CAR_DEPTH) out.push("car");
  return out;
}

/** What a tap does: the next mode and what to tell the kid, or a hint and no change. */
export function seaTap(
  mode: SeaMode,
  tap: SeaButton,
  ability: { boat: boolean; sub: boolean },
  depth: number,
): { mode: SeaMode; hint: string } {
  const allowed = seaButtons(mode, ability, depth).includes(tap);
  if (tap === "boat")
    return allowed
      ? { mode: "boat", hint: "\u{1F6A4} Boat mode! Wheels up, propeller out. Zoom!" }
      : { mode, hint: "Drive into deeper water first!" };
  if (tap === "car")
    return allowed
      ? { mode: "car", hint: "\u{1F697} Wheels down! Back to a car." }
      : { mode, hint: "Get to the shallow water first, so the wheels reach the bottom." };
  if (tap === "sub")
    return allowed
      ? { mode: "sub", hint: "\u{1FAE7} Submarine mode! Hold ⬇️ Down to dive. Look for the coral and the shipwreck!" }
      : { mode, hint: ability.sub ? "Find deeper water to dive!" : "This one isn't a submarine." };
  return mode === "sub" ? { mode: "boat", hint: "⬆️ Up to the surface!" } : { mode, hint: "" };
}

/** A boat that ran up the beach turns back into a car; a sub in shallow water comes up. */
export function seaAuto(mode: SeaMode, depth: number): SeaMode {
  if (mode === "boat" && depth < BEACH_DEPTH) return "car";
  if (mode === "sub" && depth < SUB_DEPTH - 1) return "boat";
  return mode;
}

/** How deep under the surface the submarine may go here: [shallowest, deepest]. */
export function subDepthRange(floorDepth: number): [number, number] {
  return [SUB_TOP, Math.max(SUB_TOP, floorDepth - SUB_KEEL)];
}

/** One step of diving (+1) or rising (-1), kept between the surface and the bottom. */
export function stepSubDepth(depth: number, dive: number, floorDepth: number, dt: number): number {
  const [top, bottom] = subDepthRange(floorDepth);
  return Math.min(bottom, Math.max(top, depth + Math.sign(dive) * SUB_DIVE_SPEED * dt));
}

/** 0 → 1 over the change, eased. */
export function morphAmount(since: number, now: number): number {
  const t = Math.min(1, Math.max(0, (now - since) / (MORPH_SECONDS * 1000)));
  return t * t * (3 - 2 * t);
}

/** Feet, for the depth gauge. */
export const feetDeep = (m: number) => Math.round(m * 3.281);

/** The sea ride right now (session only, never saved). */
export const useSea = create<{
  rideId: string | null;
  mode: SeaMode;
  /** When the last change started (performance.now ms): drives the morph. */
  since: number;
  /** The mode it changed from, so the morph can play backward too. */
  from: SeaMode;
  /** Meters under the surface (submarine). */
  depth: number;
  /** -1 rise, 0 hold, 1 dive. */
  dive: number;
  /** Water depth under the ride, for the buttons. */
  water: number;
}>(() => ({ rideId: null, mode: "car", since: 0, from: "car", depth: 0, dive: 0, water: 0 }));

/** Set by a car ↔ boat switch, so the boat's goodbye doesn't park the ride. */
export const seaHandoff = { until: 0 };

/** The info card in the dealership viewer, in kid words. */
export const KING_CARD = {
  title: "King of the Sea: flies, drives, turns into a boat and a submarine!",
  facts: [
    "\u{1F30A} A Tesla Roadster with a big wave painted on it. $430,000, or $480,000 with the long-lasting battery.",
    "\u2708\uFE0F It flies just like the Roadster: thrusters, barrel rolls, Autopilot flies you there.",
    "\u{1F6A4} Drive it into the lake: it floats! Tap Turn into boat: wheels up, propeller out.",
    "\u{1FAE7} It's a submarine too: dive under the lake to see coral, fish, a turtle, dolphins, a whale and a sunken ship!",
    "\u{1F50C} It's electric: charge it at the green chargers at any Bucky's.",
  ],
} as const;
