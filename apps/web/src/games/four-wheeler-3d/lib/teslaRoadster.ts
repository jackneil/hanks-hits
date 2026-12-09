/**
 * THE TESLA ROADSTER: Hank's flying electric supercar.
 *
 * Hank: "Make the Tesla Roadster $150,000, and make it so it can fly and do
 * all the same stuff that the real Tesla Roadster can." and "It doesn't
 * give me the actual speed of the Tesla Roadster when I ask it, or can it
 * actually fly?"
 *
 * The real numbers are Tesla's announced specs for the second-generation
 * Roadster (it has not come out yet). The game drives to them: 0-60 mph in
 * about 1.9 s and 250 mph flat out (lib/vehicles.ts, measured in real Rapier
 * by __tests__/teslaRoadster.test.ts), and a battery that lasts far longer
 * than any other electric ride.
 *
 * FLYING. Every Roadster comes with the SpaceX package: cold-gas thrusters.
 *   - 🚀 Thrusters (key O): a launch boost on the ground, a speed boost in the air.
 *   - ✈️ Fly: the thrusters lift it off the ground, and it flies with the
 *     same Climb / Level / Descend controls as every aircraft (lib/transport.ts).
 *   - 🛬 Land: it sinks softly onto its wheels and drives again.
 * Pure rules live here; Vehicle.tsx, Transport.tsx and the HUD call them.
 */

export const TESLA = "tesla";
export const TESLA_PRICE = 150_000;
/** Jump, roll, fans and the stunt ramp physics: lib/roadsterPhysics.ts. */

/**
 * What Tesla showed when it revealed the new Roadster on October 15, 2026,
 * near Waco, Texas (Car and Driver, AP, CNN): SpaceX cold-gas thrusters fed
 * by high-pressure air tanks, suction fans that held it to an upside-down
 * curved ramp, a barrel roll, a leap over other Teslas, a soft landing in
 * white smoke, 0-60 mph in under a second with the thrusters, and "over 230
 * mph". Production is planned to start in 2028.
 */
export const ROADSTER_SPECS = {
  revealed: "October 15, 2026",
  zeroToSixtyThrusters: 0.9,
  zeroToSixty: 1.9,
  topSpeedMph: 250,
  claimedTopSpeedMph: 230,
  rangeMiles: 620,
  buildStarts: 2028,
} as const;

/** The info card at the dealership and in Help, in kid words. */
export const ROADSTER_CARD = {
  title: "Tesla Roadster",
  facts: [
    "🎬 Tesla showed it off on October 15, 2026, near Waco, Texas.",
    "🏁 0 to 60 mph in under 1 second with its rocket thrusters! (About 1.9 seconds without them.)",
    "💨 Top speed: over 230 mph. In your game it tops out at 250 mph.",
    "🚀 SpaceX thrusters blast super-squished air out of little nozzles. No fire, just air!",
    "🌬️ Suction fans under the car hold it to the road, even upside down on a curvy ramp.",
    "🌀 At the show it did a barrel roll in the air, jumped right over other Teslas, and landed softly in a big white cloud.",
    "🔋 Tesla says one charge goes about 620 miles.",
    "🏭 Tesla plans to start building them in 2028.",
  ],
  honest: "In your game, it can really fly!",
} as const;

/** The thrusters' key on a keyboard (O was the only free letter). */
export const THRUST_KEY = "KeyO";
/** A ground launch kick, in m/s added along the nose. */
export const THRUST_KICK = 9;
/** Seconds between thruster blasts. */
export const THRUST_COOLDOWN = 2.5;
/**
 * Hank: "Should eat up the battery really fast. It should run the battery
 * out pretty quick." Normal driving keeps the long 620-mile range; the
 * rocket stuff costs a lot, in percent of a full battery:
 *   flying: a full battery lasts about 3 minutes in the air
 *   thrusters: 2% every second they blast
 *   suction fans: 1% every second they are on
 *   one thruster jump: 5%
 */
export const ROADSTER_BURN = {
  flightPerSecond: 100 / 180,
  thrustPerSecond: 2,
  fansPerSecond: 1,
  jump: 5,
} as const;

/**
 * Extra battery per second (percent) for what the Roadster is doing right
 * now. With the long-lasting battery it pays nothing extra: just the
 * normal driving drain.
 */
export function roadsterBurnRate(
  now: { flying?: boolean; thrusting?: boolean; fans?: boolean },
  long = false,
): number {
  if (long) return 0;
  return (
    (now.flying ? ROADSTER_BURN.flightPerSecond : 0) +
    (now.thrusting ? ROADSTER_BURN.thrustPerSecond : 0) +
    (now.fans ? ROADSTER_BURN.fansPerSecond : 0)
  );
}
/**
 * The Roadster's battery drains this much slower than the other electric
 * rides: at highway speed a full charge goes about 620 miles.
 */
export const ROADSTER_RANGE_FACTOR = 0.17;
/** How high the thrusters lift it on take-off before it levels off, in m. */
export const TAKEOFF_HEIGHT = 8;

/**
 * The long-lasting battery. Hank: "Go in the Tesla Roadster. It should give
 * you a question: 'Would you like the regular or the long-lasting battery?'
 * If you click the long-lasting battery, then it takes the same amount of
 * time for the car to run out of battery while driving as it does while
 * flying." It is a part on the ride (no new ride type, old saves untouched):
 * $200,000 new, or a $50,000 upgrade for a regular Roadster.
 */
export const LONG_BATTERY = "battery-long";
export const LONG_BATTERY_PRICE = 200_000;
export const LONG_BATTERY_UPGRADE = LONG_BATTERY_PRICE - 150_000;
export const hasLongBattery = (parts: readonly string[] | null | undefined) => !!parts?.includes(LONG_BATTERY);
/** One thruster jump's battery cost (none with the long-lasting battery). */
export const jumpCost = (long: boolean) => (long ? 0 : ROADSTER_BURN.jump);

/**
 * A Roadster: the Tesla Roadster, and King of the Sea (Hank: "King of the
 * Sea should be able to fly and do all that stuff"). Flight, thrusters,
 * barrel rolls, Autopilot fly-there, summon flight and the battery rules
 * all key off this.
 */
export const isRoadster = (type: string | null | undefined) => type === TESLA || type === "kingofsea";

export type RoadsterMode = "drive" | "fly" | "landing";

/** What a tap on Fly / Land does, and what to tell the kid. */
export function roadsterToggle(
  mode: RoadsterMode,
  ctx: { battery: number; speedMs: number },
): { mode: RoadsterMode; hint: string } {
  if (mode === "drive") {
    if (ctx.battery <= 0)
      return { mode, hint: "The battery is empty. Charge up at Bucky's to fly!" };
    return {
      mode: "fly",
      hint: "🚀 Thrusters on! Up you go. Climb, Level and Descend to fly, and tap Land to come down.",
    };
  }
  if (mode === "fly") return { mode: "landing", hint: "🛬 Landing. Easy does it..." };
  return { mode, hint: "Already landing!" };
}

/** Landing ends when the wheels are back on the ground. */
export function landingDone(heightAboveGround: number): boolean {
  return heightAboveGround <= 0.15;
}

/** Can the thrusters fire? A kid-word hint when they cannot, "wait" on cooldown. */
export function thrustCheck(
  type: string | null | undefined,
  battery: number,
  cooldownLeft: number,
): { ok: boolean; hint?: string } {
  if (!isRoadster(type)) return { ok: false, hint: "Only the Tesla Roadster has thrusters." };
  if (battery <= 0) return { ok: false, hint: "The battery is empty. Charge up at Bucky's!" };
  if (cooldownLeft > 0) return { ok: false };
  return { ok: true };
}
