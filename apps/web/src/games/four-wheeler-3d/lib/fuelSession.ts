/**
 * The live gas gauge of the ride you are driving.
 *
 * Vehicle.tsx calls `fuelTick` every physics step. The level lives here
 * between saves (writing the save every frame would be wasteful) and is
 * written to the fleet every two seconds and when you hop off. The HUD
 * gauge reads `useFuelGauge`, which only changes when the shown percent does.
 */
import { create } from "zustand";
import {
  drainFuel,
  emptyFuelHint,
  fliesType,
  rangeFactorFor,
  fuelKindFor,
  fuelLevel,
  fuelSpeedFactor,
  lowFuelHint,
  LOW_FUEL,
  type FuelKind,
} from "./fuel";
import { useFourWheeler3dStore } from "./store";
import { sounds } from "./sounds";

/**
 * The low-fuel warning, once per drop below LOW_FUEL: it is armed again only
 * after the level climbs back above it (a fill-up). Pure, for the tests.
 */
export function lowFuelAlarm(
  level: number,
  armed: boolean,
): { fire: boolean; armed: boolean } {
  if (level > LOW_FUEL) return { fire: false, armed: true };
  return { fire: armed, armed: false };
}

export const useFuelGauge = create<{
  kind: FuelKind;
  level: number;
  /** An aircraft: it gets gas at the airport or the army base, not Bucky's. */
  flies: boolean;
}>(() => ({
  kind: "none",
  level: 100,
  flies: false,
}));

const live = {
  rideId: null as string | null,
  type: "",
  level: 100,
  sinceSave: 0,
  warnedLow: false,
  warnedEmpty: false,
  /** Miles driven since the last save (the Tesla app shows the total). */
  miles: 0,
};

/** Write the live level into the save. */
export function saveFuel() {
  const id = live.rideId;
  if (!id || fuelKindFor(live.type) === "none") return;
  const level = Math.round(live.level * 100) / 100;
  useFourWheeler3dStore.getState().updateProgress((p) => {
    const v = Object.hasOwn(p.adventure.fleet, id)
      ? p.adventure.fleet[id]
      : undefined;
    const miles = live.miles;
    if (!v || (fuelLevel(v) === level && miles < 0.01)) return p;
    // Small bits of distance wait until there's at least 0.01 mile to add.
    if (miles >= 0.01) live.miles = 0;
    const total = Math.min(10_000_000, Math.round(((v.miles ?? 0) + miles) * 10000) / 10000);
    return {
      ...p,
      adventure: {
        ...p.adventure,
        fleet: { ...p.adventure.fleet, [id]: { ...v, fuel: level, ...(miles >= 0.01 ? { miles: total } : {}) } },
      },
    };
  });
}

/** Start reading a ride's gauge (when you climb in). */
export function startFuel(rideId: string | null, type: string) {
  if (live.rideId && live.rideId !== rideId) saveFuel();
  const v = rideId
    ? useFourWheeler3dStore.getState().progress.adventure.fleet[rideId]
    : undefined;
  live.rideId = rideId;
  live.type = type;
  live.level = fuelLevel(v);
  live.sinceSave = 0;
  // Climbing into a ride that is already low warns once, too.
  live.warnedLow = false;
  live.warnedEmpty = live.level <= 0;
  useFuelGauge.setState({
    kind: fuelKindFor(type),
    level: Math.round(live.level),
    flies: fliesType(type),
  });
}

/** Stop reading it (when you hop off): save what is left. */
export function stopFuel() {
  saveFuel();
  live.rideId = null;
  useFuelGauge.setState({ kind: "none", level: 100, flies: false });
}

/** The live level of the ride you are in. */
export function liveFuelLevel(): number {
  return live.level;
}
/** Which ride the live battery or tank belongs to. */
export function liveFuelRide(): string | null {
  return live.rideId;
}

/** Set the level directly: the pump and the charger do this while filling. */
export function setLiveFuel(level: number) {
  live.level = Math.max(0, Math.min(100, level));
  if (live.level > LOW_FUEL) live.warnedLow = false;
  if (live.level > 0) live.warnedEmpty = false;
  useFuelGauge.setState({ level: Math.round(live.level) });
}

/**
 * One step of driving. Returns the share of top speed the ride may use:
 * 1 normally, the 8 mph crawl when the tank is empty.
 */
export function fuelTick(
  dt: number,
  speed: number,
  _throttle: number,
  maxSpeed: number,
  /** A multiplier on the normal driving drain. */
  extraDrain = 1,
  /**
   * Extra battery used per second on top of driving, in percent: the
   * Roadster's flying, thrusters and fans (lib/teslaRoadster.ts ROADSTER_BURN).
   */
  burnPerSecond = 0,
): number {
  const kind = fuelKindFor(live.type);
  if (!live.rideId || kind === "none") return 1;
  // Odometer: real meters, counted the same way the speedometer reads them.
  live.miles += (Math.abs(speed) * dt) / 1609.344;
  live.level = Math.max(
    0,
    drainFuel(live.level, dt, speed, maxSpeed, kind, rangeFactorFor(live.type) * extraDrain) -
      burnPerSecond * dt,
  );
  fuelAlarms();
  live.sinceSave += dt;
  if (live.sinceSave >= 2) {
    live.sinceSave = 0;
    saveFuel();
  }
  return fuelSpeedFactor(live.level, maxSpeed);
}

/** Spend a lump of fuel at once (a Roadster thruster jump): with the same warnings. */
export function spendFuel(percent: number) {
  const kind = fuelKindFor(live.type);
  if (!live.rideId || kind === "none") return;
  live.level = Math.max(0, live.level - percent);
  fuelAlarms();
}

/** The gauge, the 10% chime and the empty warning. */
function fuelAlarms() {
  const shown = Math.round(live.level);
  if (shown !== useFuelGauge.getState().level)
    useFuelGauge.setState({ level: shown });
  const store = useFourWheeler3dStore.getState();
  const alarm = lowFuelAlarm(live.level, !live.warnedLow);
  live.warnedLow = !alarm.armed;
  if (alarm.fire) {
    sounds.setEnabled(store.progress.settings.soundEnabled);
    sounds.playChime();
    store.setHint(lowFuelHint(live.type));
  }
  if (!live.warnedEmpty && live.level <= 0) {
    live.warnedEmpty = true;
    store.setHint(emptyFuelHint(live.type));
  }
}

/**
 * A parked ride used some battery with nobody in it (a Tesla driving itself
 * to you from the phone): take it off that ride's gauge and add the miles.
 */
export function spendParkedRideBattery(rideId: string, percent: number, miles: number) {
  useFourWheeler3dStore.getState().updateProgress((p) => {
    const v = Object.hasOwn(p.adventure.fleet, rideId) ? p.adventure.fleet[rideId] : undefined;
    if (!v) return p;
    const level = Math.max(0, Math.round((fuelLevel(v) - percent) * 100) / 100);
    const total = Math.min(10_000_000, Math.round(((v.miles ?? 0) + miles) * 10000) / 10000);
    return {
      ...p,
      adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [rideId]: { ...v, fuel: level, miles: total } } },
    };
  });
}
