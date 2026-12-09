import { MUDFEST_MUD } from "./mudfest";
import { RV_TRAILER_SPECS, isTent } from "./rvTownData";
import { implementSpec } from "./implements";
import type {
  AdventureProgress,
  AdventurePosition,
  FleetVehicle,
} from "./adventureTypes";
import { isWaterVehicle, isTrailer } from "./catalog";
import { isArmyGround } from "./armyCatalog";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";
import { LANDMARKS, WONDERLAND } from "./landmarks";
import { mudSpeedFactor } from "./parts";
import { mudRating, mudSpeedKept } from "./mudRig";
import { inSwamp, swampSpeed } from "./swamp";
import {
  clampGooseneckSwing,
  couplerAhead,
  gooseneckPoint,
  hasGooseneck,
  isTowRide,
  rideLength,
  HEAVY_TOW_HINT,
  NEEDS_PICKUP_HINT,
  isGooseneckTrailer,
  isHeavyTow,
} from "./gooseneck";

export type ActivitiesProgress = {
  mowerOn: boolean;
  cutGrass: Record<string, number>;
  plowVehicleId: string | null;
  plowDown: boolean;
  plowLoad: number;
  snowPiles: { x: number; z: number; size: number }[];
  brokenProps: string[];
  goals: number;
};
export const createActivitiesProgress = (): ActivitiesProgress => ({
  mowerOn: false,
  cutGrass: {},
  plowVehicleId: null,
  plowDown: false,
  plowLoad: 0,
  snowPiles: [],
  brokenProps: [],
  goals: 0,
});
export const GRASS_CELL = 110 / 18;
export type ActivityLocation = {
  id: string;
  x: number;
  z: number;
  kind: string;
};
export const YARD_NAMES = [
  "trampoline",
  "hoop",
  "goal",
  "slide",
  "seesaw",
  "castle",
  "sandbox",
  "campfire",
  "bbq",
  "picnic",
  "umbrella",
  "lemonade",
  "fountain",
  "statue",
  "windmill",
  "garden",
  "pumpkins",
  "hay",
  "scarecrow",
  "coop",
  "swings",
  "treehouse",
];
// A dedicated recreation lawn south of the hub keeps physical toys clear of all shop doors.
export const YARD_PROPS: ActivityLocation[] = YARD_NAMES.map((kind, i) => ({
  id: `yard-${kind}`,
  kind,
  x: -504 + (i % 6) * 10,
  z: 22 + Math.floor(i / 6) * 11,
}));
export const WINTER_SLIDE = {
  id: "winter-slide",
  kind: "slide",
  x: WONDERLAND.x + 5,
  z: WONDERLAND.z,
};
export const WINTER_SWINGS = {
  id: "winter-swings",
  kind: "swings",
  x: WONDERLAND.x - 5,
  z: WONDERLAND.z,
};
export const PLAY_LOCATIONS = [...YARD_PROPS, WINTER_SLIDE, WINTER_SWINGS];
export const NOZZLE = {
  x: LANDMARKS.carWash.x - 3.2,
  z: LANDMARKS.carWash.z + 3.1,
};
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
export function trailerLength(t: FleetVehicle) {
  // RV Town's campers and tents carry their own real sizes.
  const rv = RV_TRAILER_SPECS[t.type];
  if (rv) return rv.length;
  // The FS25-store tools carry their own body length (lib/farmModels.ts).
  const toolLength = implementSpec(t.type)?.length;
  if (toolLength) return toolLength;
  return t.type === "megatrailer"
    ? 21.1
    : t.type === "lumbertrailer"
      ? 5.6 // a real flatbed, long enough for the 24-log stack
      : t.type === "trailer" && t.capacity > 1
        ? 7.33
        : t.type === "camper"
          ? 3.56
          : t.type === "boattrailer"
            ? 2.78
            : t.type === "graintrailer"
              ? 5.3 // matches the drawn tipping box, so its back half is solid
              : 2.45;
}
export function hitchPosition(v: FleetVehicle) {
  // Army rides use their real length (they have no driving tuning).
  const l = rideLength(v.type) / 2 + 0.45;
  return {
    x: v.position.x - Math.sin(v.heading) * l,
    z: v.position.z - Math.cos(v.heading) * l,
  };
}
function trailerReach(v: FleetVehicle, p: AdventurePosition) {
  const l = trailerLength(v) / 2;
  return Math.min(
    distance(v.position, p),
    ...[-1, 1].map((s) =>
      distance(
        {
          x: v.position.x + s * Math.sin(v.heading) * l,
          z: v.position.z + s * Math.cos(v.heading) * l,
        },
        p,
      ),
    ),
  );
}
export type ActivityResult = {
  adventure: AdventureProgress;
  message: string;
  exitVehicle?: boolean;
};
/** How far a hitch (bumper ball or gooseneck ball) may reach to its coupler: 44 feet. */
export const HITCH_REACH = 13.34;
/** The ball this trailer couples to: a pickup's gooseneck for a fifth-wheel, else the bumper. */
export function hitchPointFor(car: FleetVehicle, trailer: FleetVehicle) {
  return isGooseneckTrailer(trailer.type) && !isArmyGround(car.type) ? gooseneckPoint(car) : hitchPosition(car);
}
/** The trailer's coupler (a fifth-wheel's pin box, a bumper-pull's tongue) in the world. */
export function couplerPoint(trailer: FleetVehicle) {
  const ahead = couplerAhead(trailer.type, trailerLength(trailer));
  return {
    x: trailer.position.x + Math.sin(trailer.heading) * ahead,
    z: trailer.position.z + Math.cos(trailer.heading) * ahead,
  };
}
/** Ball to coupler, measured from the right ball for this trailer. */
export function hitchReach(car: FleetVehicle, trailer: FleetVehicle) {
  return distance(hitchPointFor(car, trailer), couplerPoint(trailer));
}
/** A towed trailer's place behind the ball, facing `heading`. */
export function trailerBehind(
  car: FleetVehicle,
  trailer: FleetVehicle,
  heading: number,
): FleetVehicle {
  const ball = hitchPointFor(car, trailer),
    gap = couplerAhead(trailer.type, trailerLength(trailer));
  return {
    ...trailer,
    heading,
    position: {
      ...trailer.position,
      x: ball.x - Math.sin(heading) * gap,
      z: ball.z - Math.cos(heading) * gap,
    },
  };
}
/**
 * The ride you are driving where it really is right now. The saved fleet
 * spot only updates every few seconds while moving (and never once you stop),
 * so hitching from it missed a trailer you had just backed up to.
 */
export function withLiveRide(
  a: AdventureProgress,
  live: { x: number; y: number; z: number; heading: number } | null,
): AdventureProgress {
  const id = a.activeVehicleId;
  const car = id ? a.fleet[id] : null;
  if (!car || !live || !id) return a;
  return {
    ...a,
    fleet: {
      ...a.fleet,
      [id]: { ...car, position: { x: live.x, y: live.y, z: live.z }, heading: live.heading },
    },
  };
}
/**
 * What T (or E on "Hitch to trailer") would grab: the nearest free trailer by
 * its coupler, or a snow plow when the plow is nearer. Shared by the prompt
 * and the toggle so the button never promises something else.
 */
export function hitchCandidate(
  a: { fleet: Record<string, FleetVehicle>; activities: { plowVehicleId: string | null } },
  car: FleetVehicle,
): { kind: "plow" | "trailer" | "needsPickup"; vehicle: FleetVehicle; reach: number } | null {
  const rides = Object.values(a.fleet);
  const plow = rides
    .filter((v) => v.type === "plow" && distance(v.position, car.position) < HITCH_REACH)
    .sort((l, r) => distance(l.position, car.position) - distance(r.position, car.position))[0];
  const free = rides
    .filter(
      (v) =>
        isTrailer(v.type) &&
        v.type !== "plow" &&
        // Tents are pitched at a campsite, never towed (lib/rvTownData.ts).
        !isTent(v.type) &&
        v.id !== car.id &&
        !rides.some((c) => c.hitch === v.id) &&
        hitchReach(car, v) < HITCH_REACH,
    )
    .sort((l, r) => hitchReach(car, l) - hitchReach(car, r));
  // A fifth-wheel or toy hauler couples to a pickup's gooseneck. Army ground
  // rides pull it from their bumper ball (Hank: "the army Humvee and all of
  // the army cars should have trailer hitches to pull trailers").
  const fits = (v: FleetVehicle) => !isGooseneckTrailer(v.type) || hasGooseneck(car.type) || isArmyGround(car.type);
  const trailer = free.find(fits);
  const plowFree = plow && a.activities.plowVehicleId !== car.id;
  if (plowFree && (!trailer || distance(plow.position, car.position) <= hitchReach(car, trailer)))
    return { kind: "plow", vehicle: plow, reach: distance(plow.position, car.position) };
  if (trailer) return { kind: "trailer", vehicle: trailer, reach: hitchReach(car, trailer) };
  const camper = free[0];
  return camper ? { kind: "needsPickup", vehicle: camper, reach: hitchReach(car, camper) } : null;
}
export function toggleHitch(
  a: AdventureProgress,
  activeId: string | null,
): ActivityResult {
  const car = activeId ? a.fleet[activeId] : null;
  if (!car || !isTowRide(car.type))
    return {
      adventure: a,
      message: "Enter a land vehicle to hitch equipment.",
    };
  if (car.hitch)
    return {
      adventure: {
        ...a,
        fleet: { ...a.fleet, [car.id]: { ...car, hitch: null } },
      },
      message: "Trailer detached.",
    };
  const pick = hitchCandidate(a, car);
  if (pick?.kind === "plow")
    return {
      adventure: {
        ...a,
        activities: { ...a.activities, plowVehicleId: car.id, plowDown: false },
        fleet: { ...a.fleet, [pick.vehicle.id]: { ...pick.vehicle, parked: false } },
      },
      message: "Snow plow attached. Lower it to clear snow.",
    };
  if (pick?.kind === "needsPickup") return { adventure: a, message: NEEDS_PICKUP_HINT };
  const trailer = pick?.vehicle;
  if (!trailer)
    return {
      adventure: a,
      message: "Back up within 44 feet of a trailer to hitch.",
    };
  return {
    adventure: {
      ...a,
      fleet: {
        ...a.fleet,
        [car.id]: { ...car, hitch: trailer.id },
        [trailer.id]: trailerBehind(car, trailer, car.heading),
      },
    },
    message: isHeavyTow(car.type, trailer.type)
      ? `Trailer hitched. ${HEAVY_TOW_HINT}`
      : isCoarsePointer()
        ? "Trailer hitched. Open Activities to detach."
        : "Trailer hitched. Press T to detach.",
  };
}
/** May this ride go on this vehicle-carrying trailer? */
export function canCarry(trailerType: string, rideType: string): boolean {
  if (isWaterVehicle(rideType)) return trailerType === "boattrailer";
  return isTowRide(rideType);
}
export function loadOrUnload(
  a: AdventureProgress,
  position: AdventurePosition,
  activeId: string | null,
): ActivityResult {
  const car = activeId ? a.fleet[activeId] : null;
  const trailers = Object.values(a.fleet)
    .filter((v) => v.capacity > 0 && v.id !== activeId && trailerReach(v, position) < 9)
    .sort((l, r) => trailerReach(l, position) - trailerReach(r, position));
  if (car) {
    // Hank: "every single car can get on any of the trailers". Boats ride
    // the boat trailer; every land ride (army ones too) rides any of them.
    const trailer = trailers.find((t) => canCarry(t.type, car.type));
    if (!trailer)
      return {
        adventure: a,
        message: isTowRide(car.type) || isWaterVehicle(car.type)
          ? "Park right beside a trailer to load up. \u{1F69A}"
          : "Only cars, trucks and boats ride on trailers.",
      };
    if (
      car.hitch ||
      car.id === trailer.id ||
      Object.values(a.fleet).some((v) => v.cargo.includes(car.id))
    )
      return { adventure: a, message: "Detach your trailer before loading." };
    if (trailer.cargo.length >= trailer.capacity)
      return { adventure: a, message: "That trailer is full." };
    return {
      adventure: {
        ...a,
        activeVehicleId: null,
        fleet: {
          ...a.fleet,
          [trailer.id]: { ...trailer, cargo: [...trailer.cargo, car.id] },
          [car.id]: { ...car, parked: true },
        },
      },
      message: "Vehicle loaded. Step alongside to unload.",
      exitVehicle: true,
    };
  }
  const trailer = trailers.find((t) => t.cargo.length);
  if (!trailer) return { adventure: a, message: "No loaded trailer nearby." };
  const id = trailer.cargo.at(-1)!,
    cargo = a.fleet[id];
  if (!cargo) return { adventure: a, message: "Cargo is unavailable." };
  const at = {
    x: trailer.position.x + Math.cos(trailer.heading) * 5.12,
    y: trailer.position.y,
    z: trailer.position.z - Math.sin(trailer.heading) * 5.12,
  };
  return {
    adventure: {
      ...a,
      fleet: {
        ...a.fleet,
        [trailer.id]: { ...trailer, cargo: trailer.cargo.slice(0, -1) },
        [id]: {
          ...cargo,
          position: at,
          heading: trailer.heading,
          parked: true,
        },
      },
    },
    message: "Vehicle unloaded beside the trailer.",
  };
}
export function advanceTrailer(
  car: FleetVehicle,
  trailer: FleetVehicle,
  dt: number,
): FleetVehicle {
  const ball = hitchPointFor(car, trailer),
    heading = Math.atan2(
      ball.x - trailer.position.x,
      ball.z - trailer.position.z,
    );
  const wrap = Math.atan2(
    Math.sin(heading - trailer.heading),
    Math.cos(heading - trailer.heading),
  );
  let angle = trailer.heading + wrap * (1 - Math.exp(-8 * dt));
  // A fifth-wheel swings round the ball in the bed only as far as the cab allows.
  if (isGooseneckTrailer(trailer.type)) angle = clampGooseneckSwing(angle, car.heading);
  return trailerBehind(car, trailer, angle);
}
/** Original grassClock resets the entire lawn every 96 game hours. Compact 8x6 tiles use exact 48-bit integer masks. */
export function regrowGrass(cells: Record<string, number>, gameHours: number) {
  if (cells["@epoch"] !== undefined)
    return Math.floor(gameHours / 96) > cells["@epoch"] ? {} : cells;
  return Object.fromEntries(
    Object.entries(cells).filter(([, cut]) => gameHours - cut < 96),
  );
}
function grassAddress(x: number, z: number) {
  const cx = Math.floor(x / GRASS_CELL),
    cz = Math.floor(z / GRASS_CELL);
  return {
    legacy: `${cx},${cz}`,
    key: `b:${Math.floor(cx / 8)},${Math.floor(cz / 6)}`,
    bit: 2 ** ((((cz % 6) + 6) % 6) * 8 + (((cx % 8) + 8) % 8)),
  };
}
export function isGrassCut(
  cells: Record<string, number>,
  x: number,
  z: number,
) {
  const a = grassAddress(x, z);
  return (
    cells[a.legacy] !== undefined ||
    Math.floor((cells[a.key] ?? 0) / a.bit) % 2 === 1
  );
}
export function cutGrassCount(cells: Record<string, number>) {
  let count = 0;
  for (const [key, value] of Object.entries(cells)) {
    if (key === "@epoch") continue;
    if (!key.startsWith("b:")) {
      count++;
      continue;
    }
    let bits = value;
    while (bits > 0) {
      count += bits % 2;
      bits = Math.floor(bits / 2);
    }
  }
  return count;
}
export function mowSwath(
  cells: Record<string, number>,
  trailer: FleetVehicle,
  gameHours: number,
) {
  const next: Record<string, number> = {
    ...regrowGrass(cells, gameHours),
    "@epoch": Math.floor(gameHours / 96),
  };
  for (let o = -1.5; o <= 1.5; o += 0.75) {
    const x = trailer.position.x + Math.cos(trailer.heading) * o * GRASS_CELL,
      z = trailer.position.z - Math.sin(trailer.heading) * o * GRASS_CELL;
    if (Math.hypot(x, z) <= 365 || Math.abs(x) > 2000 || Math.abs(z) > 2000)
      continue;
    const a = grassAddress(x, z),
      old = next[a.key] ?? 0;
    if (Math.floor(old / a.bit) % 2 === 0) next[a.key] = old + a.bit;
  }
  return next;
}
export type MudPatch = {
  x: number;
  z: number;
  radius: number;
  /**
   * A "really, really muddy" pit: thick, deep slop that swallows a ride to
   * its axles if it slows down inside, so it needs a winch to get out
   * (lib/stuck.ts). Drawn deeper and wetter (components/DeepMud.tsx).
   */
  deep?: boolean;
  /**
   * A muddy trail patch (Mudfest's rutted loop): shallow, sloppy mud you can
   * keep moving through, not a bog.
   */
  trail?: boolean;
};
/**
 * Mud pits, hand placed so every one is somewhere you can actually splash
 * through. The spread started from an even ring around the lake, then each
 * pit was checked and nudged until it is: at least 70 m outside the hub
 * compound (so it clears the animal force field and the car wash), off the
 * road dirt, out of the lake, and never overlapping another pit. The last
 * three sit 100 to 141 m from the hub on the ways you naturally drive out,
 * so a mud bath is a short ride from home. `__tests__/mudPatches.test.ts`
 * guards all of it, so re-run it after moving any of these numbers.
 */
export const MUD_PATCHES: MudPatch[] = [
  { x: 0, z: 470, radius: 8 },
  { x: 334, z: -365, radius: 10 },
  { x: -486, z: 258, radius: 12 },
  { x: 480, z: 368, radius: 14 },
  { x: -115, z: -650, radius: 8 },
  { x: -384, z: 603, radius: 10 },
  { x: 744, z: -200, radius: 12 },
  { x: -414, z: -242, radius: 14 },
  { x: 170, z: 465, radius: 8 },
  { x: 260, z: -485, radius: 10 },
  { x: -548, z: 256, radius: 12 },
  { x: 630, z: 198, radius: 14 },
  // Moved out of the way of Hank's Stunt Park (lib/stuntPark.ts).
  { x: -318, z: -662, radius: 8 },
  { x: -165, z: 752, radius: 10 },
  { x: 393, z: -276, radius: 12 },
  { x: -780, z: -270, radius: 14 },
  { x: 354, z: 421, radius: 8 },
  { x: 25, z: -604, radius: 10 },
  { x: -510, z: 419, radius: 12 },
  { x: 714, z: -33, radius: 14 },
  // Moved out of Hank's Stunt Park (lib/stuntPark.ts).
  { x: -642, z: -520, radius: 8 },
  { x: 63, z: 466, radius: 10 },
  { x: 283, z: -406, radius: 12 },
  { x: -537, z: 121, radius: 14 },
  { x: 525, z: 301, radius: 8 },
  { x: -201, z: -629, radius: 10 },
  // Close to home: west past the yard, north of the compound, and southeast
  // on the run toward the ring road.
  { x: -620, z: -75, radius: 12 },
  { x: -580, z: 110, radius: 11 },
  { x: -300, z: -240, radius: 10 },
  // Three deep, get-stuck pits: south of the farm, beside the country road
  // to the northwest, and out in the southwest woods.
  { x: -464, z: -218, radius: 9, deep: true },
  { x: -694, z: 312, radius: 9, deep: true },
  { x: -800, z: -400, radius: 10, deep: true },
  // Mudfest: its bogs, its own deep pit and the rutted trail loop.
  ...MUDFEST_MUD,
];
export function inMud(x: number, z: number) {
  return MUD_PATCHES.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius);
}
export function surfaceFactorAt(
  x: number,
  z: number,
  progress: AdventureProgress,
  snow = 0,
) {
  void snow;
  const s = progress.activities ?? createActivitiesProgress();
  const plow =
    s.plowDown && s.plowVehicleId === progress.activeVehicleId
      ? Math.max(0, 1 - s.plowLoad / 5)
      : 1;
  const winter = distance({ x, z }, WONDERLAND) < WONDERLAND.r ? 1.7 : 1;
  // Chunky mud tires cut the mud slowdown in half (see lib/parts.ts).
  const ride = progress.activeVehicleId
    ? progress.fleet[progress.activeVehicleId]
    : null;
  // Tires set the floor; a great mudder (lib/mudRig.ts) keeps even more speed.
  const mud = mudSpeedKept(mudRating(ride), mudSpeedFactor(ride));
  // The Mudfest Swamp is the slowest slop of all (lib/swamp.ts).
  const ground = inSwamp(x, z) ? swampSpeed(ride) : inMud(x, z) ? mud : 1;
  return ground * plow * winter;
}
export function scrapeSnow(
  s: ActivitiesProgress,
  position: AdventurePosition,
  heading: number,
  dt: number,
  snow: number,
) {
  const x = position.x + Math.sin(heading) * 3,
    z = position.z + Math.cos(heading) * 3,
    piles = s.snowPiles.map((p) => ({ ...p }));
  const near = piles.find((p) => Math.hypot(x - p.x, z - p.z) < 4.45);
  if (near) near.size = Math.min(2.78, near.size + dt * 0.4);
  else if (piles.length < 150) piles.push({ x, z, size: 0.5 });
  return {
    ...s,
    plowLoad: Math.min(5, s.plowLoad + dt * snow * 1.3),
    snowPiles: piles,
  };
}

export function sceneryId(kind: string, p: { x: number; z: number }) {
  return `${kind}:${p.x.toFixed(3)}:${p.z.toFixed(3)}`;
}

/** Concurrent contacts and ball goals must survive a delayed equipment snapshot. */
export function mergeActivitiesSnapshot(
  latest: ActivitiesProgress,
  pending: ActivitiesProgress,
): ActivitiesProgress {
  return {
    ...pending,
    goals: Math.max(latest.goals, pending.goals),
    brokenProps: Array.from(
      new Set([...latest.brokenProps, ...pending.brokenProps]),
    ),
  };
}

/**
 * Once-a-day yard rewards (garden, pumpkins, egg coop) are keyed by prop id and
 * remembered for the current game day, so a kid cannot stand there farming $5.
 */
export function canClaimToday(
  claims: Record<string, number>,
  id: string,
  day: number,
) {
  return claims[id] !== day;
}
export function claimToday(
  claims: Record<string, number>,
  id: string,
  day: number,
) {
  return { ...claims, [id]: day };
}

export type ToyShot = { scored: boolean; message: string; reward: number };
/**
 * Shooting hoops and kicking goals land about three times in five. Forgiving on
 * purpose: a miss always says "try again", never "you failed".
 */
export function shotResult(kind: "hoop" | "goal", roll: number): ToyShot {
  const scored = roll < 0.6;
  if (kind === "hoop")
    return scored
      ? { scored, message: "Swish! Two points. +$10", reward: 10 }
      : { scored, message: "So close! Shoot it again.", reward: 0 };
  return scored
    ? { scored, message: "GOAL! What a kick. +$10", reward: 10 }
    : { scored, message: "Just wide! Kick it again.", reward: 0 };
}

/** Silly plaques on the yard statue. One is picked at random each read. */
export const STATUE_PLAQUES = [
  "The plaque says: Hank County, home of the biggest mud puddle on earth.",
  "The plaque says: Built by kids, for kids. No bedtime here.",
  "The plaque says: World record - 1,000 laps around this yard.",
  "The plaque says: In honor of every truck that made it up the hill.",
  "The plaque says: Free lemonade for anyone who can beat the seesaw.",
];
export function plaqueLine(roll: number) {
  const i = Math.floor(roll * STATUE_PLAQUES.length);
  return STATUE_PLAQUES[Math.min(STATUE_PLAQUES.length - 1, Math.max(0, i))];
}

/** Seesaw tilt part way through a four second ride. Shared by the prop and the rider. */
export function seesawTilt(remaining: number) {
  return Math.sin((4 - remaining) * 3.2) * 0.3;
}

/**
 * One tap can arrive twice (the E key and the prompt bubble, or a phone's
 * double tap): hitch, then instantly "Trailer detached". An unhitch this soon
 * after hitching is that echo, so it is ignored.
 */
export const HITCH_GRACE_MS = 1000;
export function isHitchEcho(hitched: boolean, msSinceHitch: number): boolean {
  return hitched && msSinceHitch >= 0 && msSinceHitch < HITCH_GRACE_MS;
}

/**
 * A ride that takes off flying or turns into a boat leaves its trailer behind
 * (it can't follow into the sky or the sea). Returns the ride unhitched and
 * the hint to show, or null when nothing changes.
 */
export function unhitchForMode(
  v: FleetVehicle,
  to: string,
): { vehicle: FleetVehicle; hint: string } | null {
  if (!v.hitch || to === "vehicle") return null;
  const hint =
    to === "aircraft" ? "Trailer unhitched so you can fly! ✈️" : "Trailer unhitched so you can swim! \u{1F6A4}";
  return { vehicle: { ...v, hitch: null }, hint };
}
