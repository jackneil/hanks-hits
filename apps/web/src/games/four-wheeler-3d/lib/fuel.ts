/**
 * Gas and charge.
 *
 * Hank's rules: "The cars all have a little thing at the top of the screen
 * when you get in them that says how much gas you have left. When it gets to
 * 10%, then it'll send you a warning that says, 'Quick, go to Bucky's.' Use
 * the gas pump or the car charger: you have to go to them, get out of the
 * car, and click Fuel, and it'll fill your car up with gas for $200 but
 * Electricity is $300, and you run out of battery slower than you run out of
 * gas. And it depends on how fast you're going."
 *
 * So: every land ride with a motor has a tank (gas) or a battery (electric),
 * 0 to 100 percent. Driving drains it, faster the faster you go; parked and
 * idling only sips. Batteries drain at 0.7x. Pedal bikes use nothing.
 * Never strand a kid: an empty ride still crawls along at 8 mph.
 *
 * Old saves have no fuel number, which means full. Pure functions, so the
 * tests read the same numbers the game uses.
 */

import { isElectric, isPedal } from "./brands";
import { isAirVehicle, isLandVehicle } from "./catalog";
import { militarySpec } from "./armyCatalog";

export type FuelKind = "gas" | "electric" | "none";

/**
 * What a ride runs on. Land rides with a motor, every aircraft, and every
 * army ride that moves (tanks, trucks, army jets and helicopters, the patrol
 * boat) run on gas. Hank: "Make them have the gas thing. Make it work like
 * all of the others." Turrets never move, pedal bikes use muscle, and the
 * everyday boats are not counted.
 */
export function fuelKindFor(type: string): FuelKind {
  if (isAirVehicle(type)) return "gas";
  const army = militarySpec(type);
  if (army) return army.cls === "turret" ? "none" : "gas";
  if (!isLandVehicle(type) || isPedal(type)) return "none";
  return isElectric(type) ? "electric" : "gas";
}

/** Planes, jets and helicopters, the army's too (they fly, so they glide when empty). */
export function fliesType(type: string): boolean {
  const cls = militarySpec(type)?.cls;
  return isAirVehicle(type) || cls === "heli" || cls === "jet";
}

/** Full, in percent. */
export const FULL = 100;
/**
 * Real seconds a full gas tank lasts at "normal" driving: half of the ride's
 * top speed the whole time. Flat out it is about a third of this; crawling
 * around or sitting still it lasts far longer.
 */
export const TANK_SECONDS = 27 * 60;
/** Batteries drain slower than gas tanks (Hank's rule). */
export const ELECTRIC_DRAIN = 0.7;
/** The empty-tank crawl, in meters per second: 8 mph. */
export const EMPTY_CRAWL_MS = 8 / 2.237;
/** At or below this the "Quick, go to Bucky's!" warning goes off. */
export const LOW_FUEL = 10;
/** Seconds the pump or charger takes to fill a ride up. */
export const FILL_SECONDS = 4;
/** Hank's prices: a fill-up of gas, and a full charge. Flat, any ride. */
export const GAS_FILL_PRICE = 200;
export const CHARGE_PRICE = 300;
/** The warning, word for word. */
export const LOW_FUEL_WARNING = "Quick, go to Bucky's!";

/** The saved level, with old saves (no number) reading full. */
export function fuelLevel(v: { fuel?: number } | undefined | null): number {
  const level = v?.fuel;
  return typeof level === "number" && Number.isFinite(level)
    ? Math.max(0, Math.min(FULL, level))
    : FULL;
}

/**
 * How hard the motor works at a share of top speed (0..1). A tiny sip when
 * idling, then rising faster than speed itself, like real drag: flat out
 * uses about three times what half speed uses.
 */
export function drainLoad(fraction: number): number {
  const x = Math.max(0, Math.min(1.5, Number.isFinite(fraction) ? fraction : 0));
  return 0.04 + x * (0.5 + 1.5 * x);
}
const NORMAL_LOAD = drainLoad(0.5);

/** Percent used per second at this speed (m/s) for a ride with this top speed. */
export function drainRate(speed: number, maxSpeed: number, kind: FuelKind): number {
  if (kind === "none") return 0;
  const fraction = maxSpeed > 0 ? Math.abs(speed) / maxSpeed : 0;
  const rate = (FULL / TANK_SECONDS) * (drainLoad(fraction) / NORMAL_LOAD);
  return kind === "electric" ? rate * ELECTRIC_DRAIN : rate;
}

/** What is left after `dt` seconds at this speed. */
export function drainFuel(
  level: number,
  dt: number,
  speed: number,
  maxSpeed: number,
  kind: FuelKind,
  /** Extra multiplier: a long-range battery (below 1) or flying (above 1). */
  factor = 1,
): number {
  if (kind === "none" || !(dt > 0)) return level;
  return Math.max(0, level - drainRate(speed, maxSpeed, kind) * factor * dt);
}

/**
 * How much slower than its kind a ride drains. The Tesla Roadster's big
 * battery goes about 620 miles (lib/teslaRoadster.ts); every other ride is 1.
 */
export function rangeFactorFor(type: string): number {
  return RANGE_FACTORS[type] ?? 1;
}

/**
 * The Teslas' real ranges at 70 mph: Roadster about 620 miles, Model S 410,
 * Model X 335, Model Y 357, Cybertruck 320 (lib/teslaModels.ts, lib/cybertruck.ts; checked in the tests).
 */
const RANGE_FACTORS: Record<string, number> = {
  tesla: 0.17,
  teslas: 0.183,
  teslax: 0.168,
  teslay: 0.106,
  cybertruck: 0.126,
  // King of the Sea: about 550 miles, nearly the Roadster's range.
  kingofsea: 0.19,
};

/**
 * Extra gas an aircraft burns while it is up in the air, in percent per
 * second: hovering or flying slow still works the engine as hard as normal
 * cruising, so a helicopter can't hang in the sky for free. Flying fast
 * already burns at least that much, so it adds nothing.
 */
export function airborneBurn(speed: number, maxSpeed: number): number {
  return Math.max(0, drainRate(maxSpeed / 2, maxSpeed, "gas") - drainRate(speed, maxSpeed, "gas"));
}

/**
 * Out of gas in the air: never a crash. The share of top speed an empty
 * aircraft glides at; fast enough for a plane's wings to keep holding it up.
 */
export const GLIDE_SHARE = 0.35;
/** Below this height (meters above its landed height) an aircraft counts as down. */
export const LANDED_HEIGHT = 0.5;

/**
 * What an empty aircraft does this step: it glides down at a gentle, steady
 * rate (slower for the last few meters) and lands itself. On the ground it
 * can only crawl, like an empty car, and can't climb again until it gets gas.
 */
export function emptyFlight(
  above: number,
  throttle: number,
  maxSpeed: number,
): { throttle: number; climb: number } {
  // Always a gentle sink: a helicopter would otherwise hover just off the pad.
  const climb = above > 6 ? -0.35 : -0.15;
  if (above > LANDED_HEIGHT) return { throttle: Math.min(throttle, GLIDE_SHARE), climb };
  const crawl = maxSpeed > 0 ? Math.min(1, EMPTY_CRAWL_MS / maxSpeed) : 1;
  return { throttle: Math.min(throttle, crawl), climb };
}

/** The 10% warning, word for word for a car; aircraft and army rides are told where to go. */
export function lowFuelHint(type: string): string {
  if (fliesType(type))
    return "\u26FD Low on gas! Land at the airport or the army base and tap Fuel. Tap \"Go get gas\" by your gas gauge.";
  return `\u26FD ${LOW_FUEL_WARNING} Tap "Go to Bucky's" by your gas gauge.`;
}

/** What to say the moment the tank runs dry. */
export function emptyFuelHint(type: string): string {
  if (fliesType(type))
    return "\u26FD Out of gas! Your ride is gliding down to land by itself. \u{1F6EC} Then get gas at the airport or the army base.";
  return `${LOW_FUEL_WARNING} Your ${fuelKindFor(type) === "electric" ? "battery" : "tank"} is empty, so you can only go slow.`;
}

/**
 * The share of its normal top speed a ride may use. Only an empty ride is
 * held back, to the 8 mph crawl, so it can always limp to Bucky's.
 */
export function fuelSpeedFactor(level: number, maxSpeed: number): number {
  if (level > 0 || !(maxSpeed > 0)) return 1;
  return Math.min(1, EMPTY_CRAWL_MS / maxSpeed);
}

/** What a fill-up costs this ride: $200 of gas or a $300 charge. */
export function fillPrice(type: string): number {
  return fuelKindFor(type) === "electric" ? CHARGE_PRICE : GAS_FILL_PRICE;
}

/** One step of the pump: the level climbs from empty to full in FILL_SECONDS. */
export function fillStep(level: number, dt: number): number {
  return Math.min(FULL, level + (FULL / FILL_SECONDS) * Math.max(0, dt));
}

/**
 * Where a ride can fill up, and what to tell a kid who is in the wrong spot.
 * A "depot" is the airport, the army base or the Marina, where aircraft and
 * army rides fill up with gas (lib/fuelStops.ts).
 */
export type FuelStop = "pump" | "charger" | "depot";
export function fuelStopMessage(type: string, stop: FuelStop): string | null {
  const kind = fuelKindFor(type);
  if (kind === "none") return "This ride runs on muscle power. No gas needed!";
  if (kind === "electric" && stop === "pump")
    return "This ride is electric! Park it in a green charging spot on the other side of Bucky's.";
  if (kind === "gas" && stop === "charger")
    return "This ride needs gas! Park it at a gas pump on the other side of Bucky's.";
  if (kind === "electric" && stop === "depot")
    return "This ride is electric! Charge it at the green spots at Bucky's.";
  return null;
}

/**
 * Can the kid fuel right now? Hank's rule: you have to get out of the car
 * first. Returns the hint to show, or null when the pump may start.
 */
/**
 * What to tell a kid who parked at a pump or a charger in a ride. An
 * electric ride (every Tesla) always points to the chargers.
 */
export function parkedAtStopHint(stop: "pump" | "charger", type: string): string {
  if (fuelKindFor(type) === "electric")
    return stop === "charger"
      ? "Hop out of your ride, then tap \u26A1 Charge at the charger!"
      : "This ride is electric! Park at the \u26A1 chargers, hop out, and tap Charge.";
  return stop === "pump"
    ? "Hop out of your ride, then tap \u26FD Fuel at the pump!"
    : "This ride runs on gas! Park at the \u26FD pumps, hop out, and tap Fuel.";
}

export function fuelBlocker(
  mode: string,
  type: string,
  stop: FuelStop,
  level: number,
  money: number,
): string | null {
  if (mode !== "foot")
    return fuelKindFor(type) === "electric"
      ? "Hop out of your ride first, then tap Charge at the charger."
      : "Hop out of your ride first, then tap Fuel at the pump.";
  const wrong = fuelStopMessage(type, stop);
  if (wrong) return wrong;
  if (level >= FULL - 0.5)
    return fuelKindFor(type) === "electric" ? "The battery is already full!" : "The tank is already full!";
  if (money < fillPrice(type))
    return `A ${fuelKindFor(type) === "electric" ? "charge" : "fill-up"} costs $${fillPrice(type)}. Earn a little more money first!`;
  return null;
}
