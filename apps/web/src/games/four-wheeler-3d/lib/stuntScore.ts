/**
 * The stunt meter and everything that counts in Hank's Stunt Park
 * (design/games/four-wheeler-3d-stunt-park.md), as pure logic:
 *   - the air tracker: airtime, flips, barrel rolls, spins and distance, fed
 *     one pose per physics step, scored when the wheels come back down
 *   - the loop tracker, the dirt-track lap timer, the Long Launch distance
 *   - boost pads (once per pass, capped), crushable junk cars
 *   - the Stunt Challenges and the saved bests
 * No allocation per step: every tracker mutates its own state object.
 */
import {
  BOOST_CAP,
  BOOST_KICK,
  BOOST_PADS,
  CLIMB_WALL,
  corridorLocal,
  CRUSH_RESET,
  DIRT_TRACK,
  JUNK_CAR,
  JUNK_CARS,
  LAUNCH,
  LAUNCH_LIP_D,
  LOOP,
  MEGA,
  MEGA_BUS,
  PARK_GROUND,
  WALL_MIN_SPEED,
  WALL_RIDE,
  WALL_RIDE_R,
  WALL_RIDE_START_Z,
} from "./stuntPark";

const TAU = Math.PI * 2;

/* ============================ THE AIR TRACKER ============================ */

export type AirState = {
  airborne: boolean;
  /** Seconds in the air so far. */
  air: number;
  /** Turned so far, radians, about the ride's own right (flips), forward (rolls) and up (spins). */
  pitch: number;
  roll: number;
  yaw: number;
  fromX: number;
  fromZ: number;
  /** Steps in a row with wheels down (a landing needs a couple, not one bounce). */
  down: number;
  /** Steps in a row with no wheels down (taking off needs a few). */
  up: number;
};
export const newAirState = (): AirState => ({ airborne: false, air: 0, pitch: 0, roll: 0, yaw: 0, fromX: 0, fromZ: 0, down: 0, up: 0 });

export type StuntResult = {
  air: number;
  flips: number;
  /** True when the flips went backwards (nose up and over). */
  back: boolean;
  rolls: number;
  spins: number;
  distance: number;
  buses: number;
  clean: boolean;
  points: number;
  cash: number;
  from: { x: number; z: number };
  to: { x: number; z: number };
};

/** Air shorter than this is just a bump. */
export const MIN_AIR = 0.6;
/** The most one landing ever pays. */
export const MAX_STUNT_CASH = 1500;

/** Whole turns, forgiving: landing 300° round still counts as one. */
export const turns = (radians: number, slack = Math.PI / 3) => Math.floor((Math.abs(radians) + slack) / TAU);

/** Score one landing. Pure. */
export function scoreStunt(r: Omit<StuntResult, "points" | "cash">): { points: number; cash: number } {
  let points = 0;
  if (r.air > MIN_AIR) points += Math.round((r.air - MIN_AIR) * 100);
  points += r.flips * 300 + r.rolls * 300 + r.spins * 150;
  if (r.distance > 15) points += Math.round((r.distance - 15) * 4);
  points += r.buses * 200;
  if (r.clean) points = Math.round(points * 1.25);
  const cash = Math.min(MAX_STUNT_CASH, Math.round(points / 4 / 5) * 5);
  return { points, cash };
}

/**
 * One physics step. `wheels` = wheels touching the ground; rates are the
 * ride's own angular velocity about its right, forward and up axes (rad/s);
 * `upY` is how upright it is (1 = wheels down). Returns a result on landing.
 */
export function stepAir(
  s: AirState,
  wheels: number,
  x: number,
  z: number,
  pitchRate: number,
  rollRate: number,
  yawRate: number,
  upY: number,
  dt: number,
  buses: (fromX: number, fromZ: number, toX: number, toZ: number) => number = () => 0,
): StuntResult | null {
  if (!s.airborne) {
    if (wheels === 0) {
      s.up += 1;
      if (s.up === 1) {
        s.fromX = x;
        s.fromZ = z;
        s.air = 0;
        s.pitch = 0;
        s.roll = 0;
        s.yaw = 0;
      }
      s.air += dt;
      s.pitch += pitchRate * dt;
      s.roll += rollRate * dt;
      s.yaw += yawRate * dt;
      if (s.up >= 3) s.airborne = true;
    } else s.up = 0;
    return null;
  }
  if (wheels === 0) {
    s.down = 0;
    s.air += dt;
    s.pitch += pitchRate * dt;
    s.roll += rollRate * dt;
    s.yaw += yawRate * dt;
    return null;
  }
  s.down += 1;
  if (s.down < 2) return null;
  // Landed.
  s.airborne = false;
  s.up = 0;
  s.down = 0;
  if (s.air < MIN_AIR) return null;
  const base = {
    air: s.air,
    flips: turns(s.pitch),
    back: s.pitch > 0,
    rolls: turns(s.roll),
    spins: turns(s.yaw, Math.PI / 4),
    distance: Math.hypot(x - s.fromX, z - s.fromZ),
    buses: buses(s.fromX, s.fromZ, x, z),
    clean: upY > 0.7,
    from: { x: s.fromX, z: s.fromZ },
    to: { x, z },
  };
  return { ...base, ...scoreStunt(base) };
}

const NUMBER_WORD = ["", "", "Double", "Triple", "Quad", "Quint"];
const times = (n: number, one: string) => (n >= 2 ? `${NUMBER_WORD[Math.min(n, 5)] || `${n}x`} ${one}` : one);

/** The celebration line for a landing ("🔥 Double flip! +$500"). */
export function stuntMessage(r: StuntResult): string {
  const bits: string[] = [];
  if (r.buses > 0) bits.push(`\u{1F68C} x${r.buses} bus${r.buses === 1 ? "" : "es"}!`);
  if (r.flips > 0) bits.push(`\u{1F525} ${times(r.flips, r.back ? "backflip" : "front flip")}!`);
  if (r.rolls > 0) bits.push(`\u{1F300} ${times(r.rolls, "barrel roll")}!`);
  if (r.spins > 0) bits.push(`\u{1F504} ${r.spins * 360} spin!`);
  if (!bits.length) bits.push(r.air >= 2 ? `\u{1F680} Huge air! ${r.air.toFixed(1)} s` : `✨ Nice air! ${r.air.toFixed(1)} s`);
  if (r.distance >= 25) bits.push(`${Math.round(r.distance)} m`);
  if (!r.clean) bits.push("(wobbly landing)");
  return `${bits.join(" ")} +$${r.cash.toLocaleString("en-US")}`;
}

/** How many Mega Ramp buses a jump went right over (take off west of them, land east). */
export function busesCleared(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const inLane = (z: number) => Math.abs(z - MEGA.z) <= MEGA.halfWidth + 2;
  if (!inLane(fromZ) || !inLane(toZ) || toX <= fromX) return 0;
  return MEGA.busXs.filter((bx) => bx - MEGA_BUS.width / 2 > fromX && bx + MEGA_BUS.width / 2 < toX).length;
}

/* ============================ THE LOOP ================================== */

export type LoopState = { inside: boolean; last: number; turned: number };
export const newLoopState = (): LoopState => ({ inside: false, last: 0, turned: 0 });
const HUB_Y = PARK_GROUND + 0.06 + LOOP.radius;
/** Angle round the loop (0 at the bottom, increasing up the far side). */
export const loopAngle = (x: number, y: number) => Math.atan2(x - LOOP.x, HUB_Y - y);
/** Inside the loop's own space (near its ring, between its sides). */
export function inLoop(x: number, y: number, z: number): boolean {
  const r = Math.hypot(x - LOOP.x, y - HUB_Y);
  return Math.abs(z - LOOP.z) <= LOOP.shift / 2 + LOOP.width / 2 + 1 && r > LOOP.radius - 3.5 && r < LOOP.radius + 1.5;
}
/** Returns true the step a ride completes the loop. */
export function stepLoop(s: LoopState, x: number, y: number, z: number): boolean {
  if (!inLoop(x, y, z)) {
    s.inside = false;
    s.turned = 0;
    return false;
  }
  const a = loopAngle(x, y);
  if (!s.inside) {
    s.inside = true;
    s.last = a;
    s.turned = 0;
    return false;
  }
  let d = a - s.last;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  s.last = a;
  s.turned += d;
  if (s.turned >= TAU - 0.35) {
    s.turned = -1e9; // count once until it leaves
    return true;
  }
  return false;
}

/* ============================ THE DIRT TRACK LAP ======================== */

/** Checkpoints round the oval, in order (the finish line is the first). */
export const LAP_GATES = [
  { x: DIRT_TRACK.x - DIRT_TRACK.halfLength, z: DIRT_TRACK.z - DIRT_TRACK.halfWidth },
  { x: DIRT_TRACK.x + DIRT_TRACK.halfLength + DIRT_TRACK.halfWidth, z: DIRT_TRACK.z },
  { x: DIRT_TRACK.x, z: DIRT_TRACK.z + DIRT_TRACK.halfWidth },
  { x: DIRT_TRACK.x - DIRT_TRACK.halfLength - DIRT_TRACK.halfWidth, z: DIRT_TRACK.z },
] as const;
export const GATE_RADIUS = 6;
export type LapState = { started: boolean; next: number; time: number };
export const newLapState = (): LapState => ({ started: false, next: 0, time: 0 });
/** Returns a finished lap's time, else null. Gates must be passed in order. */
export function stepLap(s: LapState, x: number, z: number, dt: number): number | null {
  if (s.started) s.time += dt;
  // Back over the start line without finishing the lap: start a fresh one.
  const start = LAP_GATES[0];
  if (s.started && s.next !== 0 && s.time > 3 && Math.hypot(x - start.x, z - start.z) <= GATE_RADIUS) {
    s.time = 0;
    s.next = 1;
    return null;
  }
  const g = LAP_GATES[s.next];
  if (Math.hypot(x - g.x, z - g.z) > GATE_RADIUS) return null;
  if (s.next === 0) {
    const done = s.started ? s.time : null;
    s.started = true;
    s.time = 0;
    s.next = 1;
    return done;
  }
  s.next = (s.next + 1) % LAP_GATES.length;
  return null;
}

/* ============================ THE LONG LAUNCH =========================== */

export type LaunchState = { lipD: number | null; lastD: number };
export const newLaunchState = (): LaunchState => ({ lipD: null, lastD: -1e9 });
/**
 * Track a ride over the launch lip. Call every step; `landed` is true the
 * step it lands. Returns the launch distance on landing (else null).
 */
export function stepLaunch(s: LaunchState, x: number, z: number, landed: boolean): number | null {
  const l = corridorLocal(LAUNCH, x, z);
  const onRun = Math.abs(l.o) <= LAUNCH.half;
  if (onRun && s.lastD < LAUNCH_LIP_D && l.d >= LAUNCH_LIP_D) s.lipD = LAUNCH_LIP_D;
  s.lastD = onRun ? l.d : -1e9;
  if (landed && s.lipD !== null) {
    const out = Math.max(0, l.d - s.lipD);
    s.lipD = null;
    return out;
  }
  return null;
}

/* ============================ BOOST PADS ================================ */

export type BoostState = { on: number };
export const newBoostState = (): BoostState => ({ on: -1 });
/** Which boost pad a point is on (-1 if none). */
export function boostPadAt(x: number, z: number): number {
  const l = corridorLocal(LAUNCH, x, z);
  return BOOST_PADS.findIndex((p) => Math.abs(l.o) <= p.half && Math.abs(l.d - p.d) <= p.length / 2);
}
/**
 * The extra forward speed a boost pad gives this step (0 if none): once per
 * pass over each pad, and never past BOOST_CAP.
 */
export function stepBoost(s: BoostState, x: number, z: number, speed: number): number {
  const pad = boostPadAt(x, z);
  if (pad === -1) {
    s.on = -1;
    return 0;
  }
  if (pad === s.on) return 0;
  s.on = pad;
  return Math.max(0, Math.min(BOOST_KICK, BOOST_CAP - speed));
}

/* ============================ CRUSHABLE CARS ============================ */

/** Game time each junk car stays crushed until (0 = standing). */
export type CrushState = Record<string, number>;
export const newCrushState = (): CrushState => Object.fromEntries(JUNK_CARS.map((c) => [c.id, 0]));
/** Is (x, z) on top of this junk car? */
export function onJunkCar(c: { x: number; z: number; heading: number }, x: number, z: number, margin = 0): boolean {
  const dx = x - c.x,
    dz = z - c.z;
  const along = dx * Math.sin(c.heading) + dz * Math.cos(c.heading),
    across = dx * Math.cos(c.heading) - dz * Math.sin(c.heading);
  return Math.abs(along) <= JUNK_CAR.length / 2 + margin && Math.abs(across) <= JUNK_CAR.width / 2 + margin;
}
/**
 * A big-tire ride over a standing car squashes it (returns the ids crushed
 * this step); flat cars pop back after CRUSH_RESET, but never under a ride.
 */
export function stepCrush(s: CrushState, x: number, z: number, bigTires: boolean, now: number): string[] {
  const crushed: string[] = [];
  for (const c of JUNK_CARS) {
    const until = s[c.id] ?? 0;
    const on = onJunkCar(c, x, z, 0.6);
    if (until === 0) {
      if (bigTires && on) {
        s[c.id] = now + CRUSH_RESET;
        crushed.push(c.id);
      }
    } else if (now >= until) {
      if (on) s[c.id] = now + 2;
      else s[c.id] = 0;
    }
  }
  return crushed;
}

/** On top of the monster climb wall's platform. */
export function onClimbWallTop(x: number, y: number, z: number): boolean {
  const run = CLIMB_WALL.height / Math.tan(CLIMB_WALL.angle);
  const start = CLIMB_WALL.x - run - CLIMB_WALL.platform / 2;
  return (
    x >= start + run - 0.5 &&
    x <= start + run + CLIMB_WALL.platform + 0.5 &&
    Math.abs(z - CLIMB_WALL.z) <= CLIMB_WALL.width / 2 + 0.5 &&
    y >= PARK_GROUND + CLIMB_WALL.height - 0.5
  );
}

/* ============================ BESTS AND CHALLENGES ====================== */

export type StuntProgress = {
  bestScore: number;
  bestAir: number;
  mostFlips: number;
  backflips: number;
  rolls: number;
  spins: number;
  mostBuses: number;
  bestJump: number;
  bestLaunch: number;
  /** Seconds; 0 = no lap yet. */
  bestLap: number;
  loops: number;
  bikeLoops: number;
  crushed: number;
  climbedWall: boolean;
  /** Longest wall ride, seconds (optional: saves from before the wall-ride had none). */
  bestWallRide?: number;
  /** Challenge ids already won (their cash paid once). */
  stars: string[];
};
export const emptyStuntProgress = (): StuntProgress => ({
  bestScore: 0,
  bestAir: 0,
  mostFlips: 0,
  backflips: 0,
  rolls: 0,
  spins: 0,
  mostBuses: 0,
  bestJump: 0,
  bestLaunch: 0,
  bestLap: 0,
  loops: 0,
  bikeLoops: 0,
  crushed: 0,
  climbedWall: false,
  bestWallRide: 0,
  stars: [],
});

export type Challenge = { id: string; emoji: string; label: string; reward: number; done: (p: StuntProgress) => boolean };
export const CHALLENGES: readonly Challenge[] = [
  { id: "air1", emoji: "✨", label: "Get 1 second of air", reward: 500, done: (p) => p.bestAir >= 1 },
  { id: "air3", emoji: "\u{1F680}", label: "Get 3 seconds of air", reward: 1500, done: (p) => p.bestAir >= 3 },
  { id: "backflip", emoji: "\u{1F525}", label: "Land a backflip", reward: 1500, done: (p) => p.backflips >= 1 },
  { id: "roll", emoji: "\u{1F300}", label: "Land a barrel roll", reward: 1000, done: (p) => p.rolls >= 1 },
  { id: "spin", emoji: "\u{1F504}", label: "Land a 360 spin", reward: 1000, done: (p) => p.spins >= 1 },
  { id: "buses5", emoji: "\u{1F68C}", label: "Clear 5 buses on the Mega Ramp", reward: 3000, done: (p) => p.mostBuses >= 5 },
  { id: "loop", emoji: "\u{1F504}", label: "Complete the loop", reward: 1500, done: (p) => p.loops >= 1 },
  { id: "loopBike", emoji: "\u{1F3CD}️", label: "Complete the loop on a dirt bike", reward: 3000, done: (p) => p.bikeLoops >= 1 },
  { id: "lap45", emoji: "⏱️", label: "Beat a 45 second lap on the dirt track", reward: 2500, done: (p) => p.bestLap > 0 && p.bestLap < 45 },
  { id: "jump30", emoji: "\u{1F4CF}", label: "Jump 30 m on the long jump", reward: 1500, done: (p) => p.bestJump >= 30 },
  { id: "launch300", emoji: "\u{1F3AF}", label: "Launch 300 m!", reward: 5000, done: (p) => p.bestLaunch >= 300 },
  { id: "crush10", emoji: "\u{1F699}", label: "Crush 10 cars!", reward: 2500, done: (p) => p.crushed >= 10 },
  { id: "climbWall", emoji: "\u{1F9D7}", label: "Climb the monster wall!", reward: 1500, done: (p) => p.climbedWall },
  { id: "wallRide", emoji: "\u{1F9F1}", label: "Ride the wall for 1.5 seconds", reward: 1500, done: (p) => (p.bestWallRide ?? 0) >= 1.5 },
  { id: "score5000", emoji: "\u{1F31F}", label: "Score 5,000 in one stunt", reward: 3000, done: (p) => p.bestScore >= 5000 },
];

/* ----------------------------- the wall-ride ----------------------------- */

/** The middle of the wall-ride's curve (it is a circle arc round this line along x). */
const WALL_HUB_Y = PARK_GROUND + WALL_RIDE_R;
/** How far up the wall-ride's curve a point is, radians: 0 at the flat, 70° at the top. */
export const wallRideAngle = (y: number, z: number) => Math.atan2(WALL_RIDE_START_Z - z, WALL_HUB_Y - y);
/** On the wall-ride's curve (started up it, near its surface, within its length). */
export function onWallRide(x: number, y: number, z: number): boolean {
  if (Math.abs(x - WALL_RIDE.x) > WALL_RIDE.length / 2 + 0.3) return false;
  const th = wallRideAngle(y, z);
  const r = Math.hypot(z - WALL_RIDE_START_Z, y - WALL_HUB_Y);
  return th >= 0.12 && th <= WALL_RIDE.angle + 0.1 && r > WALL_RIDE_R - 2.8 && r < WALL_RIDE_R + 0.6;
}
/** On a Stunt Park feature with a grip assist (Park never holds a ride there). */
export const onGripFeature = (x: number, y: number, z: number) => inLoop(x, y, z) || onWallRide(x, y, z);
/** The share of gravity's pull down the curve the grip cancels (the rest slowly brings you down). */
export const WALL_HOLD = 0.88;
/** How hard the grip presses a ride onto the wall at the top (m/s²). */
export const WALL_PRESS = 4;
/** Past this angle up the wall, speed up the curve is bled away (nobody goes over the top). */
export const WALL_TOP_GUARD = (60 * Math.PI) / 180;
/**
 * The wall-ride grip for one step: the velocity change (m/s, in y and z)
 * that cancels most of gravity's pull down the curve and presses the ride on,
 * plus the surface normal to turn the ride's wheels to. Near the top, speed
 * up the curve is taken away so a ride runs along the top edge instead of
 * cresting it. Null off the wall or when the ride is slower than WALL_MIN_SPEED
 * (then gravity wins and you slide down).
 */
export function wallGrip(x: number, y: number, z: number, speed: number, vy: number, vz: number, dt: number) {
  if (!onWallRide(x, y, z) || Math.abs(speed) < WALL_MIN_SPEED) return null;
  const th = Math.min(WALL_RIDE.angle, wallRideAngle(y, z));
  // Up the curve is (y: sin, z: -cos); the normal off the surface is (y: cos, z: sin).
  const upSpeed = vy * Math.sin(th) - vz * Math.cos(th);
  const guard = th > WALL_TOP_GUARD && upSpeed > 0 ? -upSpeed * Math.min(1, dt * 10) : 0;
  const lift = 9.81 * Math.sin(th) * WALL_HOLD * dt + guard;
  const press = WALL_PRESS * Math.sin(th) * dt;
  return { dy: lift * Math.sin(th) - press * Math.cos(th), dz: -lift * Math.cos(th) - press * Math.sin(th), ny: Math.cos(th), nz: Math.sin(th), th };
}

/** A wall ride must last this long to count (seconds), and may lose grip this long without ending. */
export const WALL_MIN_TIME = 0.8;
const WALL_GRACE = 0.3;
export type WallState = { on: boolean; time: number; gap: number };
export const newWallState = (): WallState => ({ on: false, time: 0, gap: 0 });
/**
 * Time spent riding high on the wall with the grip on. Returns the ride's
 * seconds the step it ends (when it lasted WALL_MIN_TIME), else null.
 */
export function stepWallRide(s: WallState, riding: boolean, dt: number): number | null {
  if (riding) {
    if (!s.on) {
      s.on = true;
      s.time = 0;
    }
    s.gap = 0;
    s.time += dt;
    return null;
  }
  if (!s.on) return null;
  s.gap += dt;
  if (s.gap < WALL_GRACE) return null;
  s.on = false;
  return s.time >= WALL_MIN_TIME ? s.time : null;
}
/** Cash for a wall ride of `seconds` (rounded to $5, capped). */
export const wallRideCash = (seconds: number) => Math.min(1000, Math.round((60 + 90 * seconds) / 5) * 5);

/** Newly finished challenges (not yet starred), in board order. */
export function newlyDone(p: StuntProgress): Challenge[] {
  return CHALLENGES.filter((c) => !p.stars.includes(c.id) && c.done(p));
}

/** Fold a landing into the bests. Returns the new progress (never mutates). */
export function recordStunt(p: StuntProgress, r: StuntResult, longJump: boolean): StuntProgress {
  return {
    ...p,
    bestScore: Math.max(p.bestScore, r.points),
    bestAir: Math.max(p.bestAir, Math.round(r.air * 10) / 10),
    mostFlips: Math.max(p.mostFlips, r.flips),
    backflips: p.backflips + (r.back ? r.flips : 0),
    rolls: p.rolls + r.rolls,
    spins: p.spins + r.spins,
    mostBuses: Math.max(p.mostBuses, r.buses),
    bestJump: longJump ? Math.max(p.bestJump, Math.round(r.distance)) : p.bestJump,
  };
}

/** Is a ride a dirt bike for the "loop on a dirt bike" challenge? */
export const isDirtBike = (type: string) => type === "moto";
