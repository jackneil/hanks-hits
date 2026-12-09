/**
 * WORLD WAR III against the Robot Army. Pure rules, no React, no Three.
 *
 * Hank's rules:
 *   - Your team is you plus 49 soldiers (50). The Robot Army has exactly 100
 *     robots (soldiers and robot-driven jeeps, tanks, helicopters and base
 *     turrets all count), and robots NEVER come back.
 *   - Your people can come back: a knocked out soldier (or you) gets back up
 *     at your base a few seconds later.
 *   - You LOSE only when every one of your 50 has been knocked out at least
 *     once. You WIN when all 100 robots are destroyed: $100,000,000, paid
 *     once for each war you win (a new war can be won again).
 *   - Regular soldiers are knocked out by 1 robot hit, the 4 special soldiers
 *     (red, green, orange, yellow) by 2, and you (the blue special) by 3.
 *
 * Kid-safe: people are only ever "knocked out" (they kneel and fade, then
 * get back up). Robots spark and fall apart into metal parts. Your soldiers
 * only ever shoot at robots.
 */

import { ARMY_BASE, BASE_DEFENSES, PARADE, ROBOT_BASE } from "./armyBase";
import { squadRoster, type SquadMember } from "./armySquad";

export type RobotKind = "soldier" | "jeep" | "tank" | "heli" | "turret";

export type RobotStats = {
  hp: number;
  /** m/s. */
  speed: number;
  /** How far it shoots. */
  range: number;
  /** Seconds between shots. */
  reload: number;
  /** Chance a shot at close range lands. */
  accuracy: number;
  /** Flying height above the ground. */
  fly: number;
  /** Body radius for shell hits. */
  radius: number;
  /** Heavy guns get through a vehicle's armor; small ones bounce off. */
  heavy: boolean;
};

export const ROBOT_STATS: Record<RobotKind, RobotStats> = {
  soldier: { hp: 5, speed: 5, range: 55, reload: 2.2, accuracy: 0.3, fly: 0, radius: 0.9, heavy: false },
  jeep: { hp: 11, speed: 9, range: 60, reload: 1.5, accuracy: 0.26, fly: 0, radius: 2.4, heavy: false },
  tank: { hp: 32, speed: 3.2, range: 85, reload: 4, accuracy: 0.4, fly: 0, radius: 3.6, heavy: true },
  heli: { hp: 18, speed: 11, range: 90, reload: 2.4, accuracy: 0.32, fly: 32, radius: 3.5, heavy: true },
  turret: { hp: 22, speed: 0, range: 95, reload: 3, accuracy: 0.34, fly: 0, radius: 2.2, heavy: true },
};

/** The turrets guarding the Robot Army base, there from the start. */
export const ROBOT_TURRETS = 4;

/** The attack waves. With the turrets, exactly 100 robots. */
export const WAVES: readonly Record<Exclude<RobotKind, "turret">, number>[] = [
  { soldier: 18, jeep: 0, tank: 0, heli: 0 },
  { soldier: 16, jeep: 4, tank: 0, heli: 0 },
  { soldier: 14, jeep: 3, tank: 3, heli: 0 },
  { soldier: 10, jeep: 3, tank: 3, heli: 3 },
  { soldier: 8, jeep: 2, tank: 4, heli: 5 },
];
export const TOTAL_ROBOTS =
  ROBOT_TURRETS +
  WAVES.reduce((n, w) => n + w.soldier + w.jeep + w.tank + w.heli, 0);

/** Seconds a knocked out soldier waits before getting back up at the base. */
export const KO_SECONDS = 7;
/** You get back up a little quicker. */
export const PLAYER_KO_SECONDS = 4;
/** Next wave comes when this many attackers are left, or after this long. */
export const NEXT_WAVE_AT = 4;
export const WAVE_SECONDS = 80;

/** How your soldiers fight: regulars, and the stronger glowing specials. */
export const SOLDIER_FIRE = {
  regular: { reload: 1.7, damage: 1, accuracy: 0.42, range: 60 },
  special: { reload: 1.0, damage: 2.4, accuracy: 0.58, range: 70 },
} as const;
/** The base's own anti-aircraft guns (and turrets you set up). */
export const DEFENSE_FIRE = { reload: 2.2, damage: 2, accuracy: 0.5, range: 110 } as const;

export type Robot = {
  id: number;
  kind: RobotKind;
  x: number;
  y: number;
  z: number;
  heading: number;
  hp: number;
  alive: boolean;
  cooldown: number;
  wave: number;
  /** A little personal offset so a wave spreads out instead of stacking. */
  side: number;
};

export type Member = SquadMember & {
  x: number;
  z: number;
  heading: number;
  hitsLeft: number;
  ko: boolean;
  /** Seconds until a knocked out member gets back up. */
  koTimer: number;
  /** Has been knocked out at least once this war (the lose rule). */
  everKO: boolean;
  timesKO: number;
  cooldown: number;
  moving: boolean;
  /** Seconds since the last shot (for the muzzle flash and pose). */
  sinceShot: number;
};

/** A laser bolt or tracer in flight. Damage is decided when it is fired. */
export type Bolt = {
  team: "robot" | "squad" | "defense";
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  /** 0..1 along the way. */
  t: number;
  /** Seconds to get there. */
  duration: number;
  hit: boolean;
  /** Robot id (squad/defense bolts) or member id (robot bolts). */
  target: number | string;
  damage: number;
  heavy: boolean;
};

export type WarEvent =
  | { type: "wave"; wave: number }
  | { type: "robotDown"; id: number; kind: RobotKind; x: number; y: number; z: number }
  | { type: "robotHit"; id: number; x: number; y: number; z: number }
  | { type: "memberKO"; id: string; name: string }
  | { type: "memberUp"; id: string }
  | { type: "playerHit"; hitsLeft: number }
  | { type: "playerBlocked" }
  | { type: "playerKO" }
  | { type: "playerUp" }
  | { type: "won" }
  | { type: "lost" };

export type WarState = {
  phase: "fighting" | "won" | "lost";
  wave: number;
  waveTimer: number;
  robots: Robot[];
  members: Member[];
  bolts: Bolt[];
  /** Robots made so far (never more than TOTAL_ROBOTS). */
  spawned: number;
  destroyed: number;
  prizePaid: boolean;
  elapsed: number;
  events: WarEvent[];
  nextRobotId: number;
  gunCooldown: number[];
};

export type Rng = () => number;

/** Where your soldiers get back up: in rows on the parade ground. */
export function rallyPoint(index: number): { x: number; z: number } {
  const col = index % 10,
    row = Math.floor(index / 10);
  return { x: PARADE.x + 8 + row * 3, z: PARADE.z - 22 + col * 4.8 };
}

/** Where the player gets back up: in front of the Army House. */
export const PLAYER_RALLY = { x: ARMY_BASE.x - 122, z: ARMY_BASE.z - 20 };

/** Where each wave appears (world z): over the ridge north of the base. */
export const ROBOT_WAVE_LINE = ARMY_BASE.z + ARMY_BASE.half + 110;

/** Robots that never come back: make a new one, only while under 100. */
function spawnRobot(s: WarState, kind: RobotKind, wave: number, rng: Rng, at?: { x: number; z: number }) {
  if (s.spawned >= TOTAL_ROBOTS) return;
  // Waves roll in over the near ridge of the valley, about 110 m past your
  // north fence, so the fight reaches the base in under half a minute.
  const p = at ?? {
    x: ARMY_BASE.x + (rng() - 0.5) * 220,
    z: ROBOT_WAVE_LINE + rng() * 40,
  };
  const st = ROBOT_STATS[kind];
  s.robots.push({
    id: s.nextRobotId++,
    kind,
    x: p.x,
    y: st.fly,
    z: p.z,
    heading: Math.PI,
    hp: st.hp,
    alive: true,
    cooldown: 2 + rng() * 3,
    wave,
    side: rng() * 2 - 1,
  });
  s.spawned++;
}

function spawnWave(s: WarState, wave: number, rng: Rng) {
  const w = WAVES[wave - 1];
  if (!w) return;
  for (const kind of ["soldier", "jeep", "tank", "heli"] as const)
    for (let i = 0; i < w[kind]; i++) spawnRobot(s, kind, wave, rng);
  s.wave = wave;
  s.waveTimer = 0;
  s.events.push({ type: "wave", wave });
}

/** Start a war: your 50 on the parade ground, the robot turrets, wave 1. */
export function createWar(rng: Rng = Math.random, playerName?: string): WarState {
  const s: WarState = {
    phase: "fighting",
    wave: 0,
    waveTimer: 0,
    robots: [],
    members: squadRoster(playerName).map((m, i) => {
      const p = m.player ? PLAYER_RALLY : rallyPoint(i - 1);
      return {
        ...m,
        x: p.x,
        z: p.z,
        heading: 0,
        hitsLeft: m.maxHits,
        ko: false,
        koTimer: 0,
        everKO: false,
        timesKO: 0,
        cooldown: rng() * 2,
        moving: false,
        sinceShot: 9,
      };
    }),
    bolts: [],
    spawned: 0,
    destroyed: 0,
    prizePaid: false,
    elapsed: 0,
    events: [],
    nextRobotId: 1,
    gunCooldown: [],
  };
  for (let i = 0; i < ROBOT_TURRETS; i++) {
    const a = (i / ROBOT_TURRETS) * Math.PI * 2 + Math.PI / 4;
    spawnRobot(s, "turret", 0, rng, {
      x: ROBOT_BASE.x + Math.cos(a) * ROBOT_BASE.half * 0.75,
      z: ROBOT_BASE.z + Math.sin(a) * ROBOT_BASE.half * 0.75,
    });
  }
  spawnWave(s, 1, rng);
  return s;
}

export const robotsLeft = (s: WarState) => TOTAL_ROBOTS - s.destroyed;
/** Team members never knocked out this war. */
export const teamUnhurt = (s: WarState) => s.members.filter((m) => !m.everKO).length;
/** The lose rule: all 50 have been knocked out at least once. */
export const everyoneKnockedOut = (s: WarState) => s.members.every((m) => m.everKO);

/** Pay the prize once: true the first time it is asked after a win. */
export function claimPrize(s: WarState): boolean {
  if (s.phase !== "won" || s.prizePaid) return false;
  s.prizePaid = true;
  return true;
}

export type PlayerInfo = {
  x: number;
  y: number;
  z: number;
  /** Inside armor (tank, truck, aircraft): small robot guns bounce off. */
  armored: boolean;
};

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Knock a team member out (or take one hit off). */
function hitMember(s: WarState, m: Member) {
  if (m.ko || s.phase !== "fighting") return;
  m.hitsLeft -= 1;
  if (m.player) s.events.push({ type: "playerHit", hitsLeft: Math.max(0, m.hitsLeft) });
  if (m.hitsLeft > 0) return;
  m.ko = true;
  m.everKO = true;
  m.timesKO++;
  m.koTimer = m.player ? PLAYER_KO_SECONDS : KO_SECONDS;
  s.events.push(m.player ? { type: "playerKO" } : { type: "memberKO", id: m.id, name: m.name });
  if (everyoneKnockedOut(s)) {
    s.phase = "lost";
    s.events.push({ type: "lost" });
  }
}

/** Damage robots near a point (a shell, rocket or a squad shot). */
export function damageRobotsAt(
  s: WarState,
  x: number,
  y: number,
  z: number,
  damage: number,
  splash: number,
): number {
  if (s.phase !== "fighting") return 0;
  let downed = 0;
  for (const r of s.robots) {
    if (!r.alive) continue;
    const st = ROBOT_STATS[r.kind];
    const ry = r.y + (st.fly ? 0 : st.radius * 0.6);
    const d = Math.max(0, Math.hypot(r.x - x, ry - y, r.z - z) - st.radius);
    const amount = d <= 0.5 ? damage : splash > 0 && d < splash ? damage * (1 - d / splash) : 0;
    if (amount <= 0) continue;
    if (hurtRobot(s, r, amount)) downed++;
  }
  return downed;
}

function hurtRobot(s: WarState, r: Robot, amount: number): boolean {
  if (!r.alive) return false;
  r.hp -= amount;
  if (r.hp > 0) {
    s.events.push({ type: "robotHit", id: r.id, x: r.x, y: r.y, z: r.z });
    return false;
  }
  r.alive = false;
  s.destroyed++;
  s.events.push({ type: "robotDown", id: r.id, kind: r.kind, x: r.x, y: r.y, z: r.z });
  if (s.destroyed >= TOTAL_ROBOTS && s.phase === "fighting") {
    s.phase = "won";
    s.events.push({ type: "won" });
  }
  return true;
}

function fire(s: WarState, bolt: Omit<Bolt, "t" | "duration">) {
  const d = Math.hypot(bolt.tx - bolt.fx, bolt.ty - bolt.fy, bolt.tz - bolt.fz);
  s.bolts.push({ ...bolt, t: 0, duration: Math.max(0.08, d / (bolt.team === "robot" ? 70 : 110)) });
}

/** Chance a shot lands, falling off with distance. */
const chance = (accuracy: number, distance: number, range: number) =>
  accuracy * Math.max(0.25, 1 - distance / (range * 1.4));

/**
 * Advance the war. `player` is where you are; `groundAt` is the terrain;
 * `extraDefenses` are turrets you set up on your base's sandbag rings.
 */
export function stepWar(
  s: WarState,
  dt: number,
  player: PlayerInfo,
  groundAt: (x: number, z: number) => number,
  rng: Rng = Math.random,
  extraDefenses: readonly { x: number; z: number }[] = [],
): void {
  if (s.phase !== "fighting") {
    s.bolts.length = 0;
    return;
  }
  s.elapsed += dt;
  s.waveTimer += dt;
  const you = s.members[0];
  if (!you.ko) {
    you.x = player.x;
    you.z = player.z;
  }

  // Next wave.
  const attackers = s.robots.filter((r) => r.alive && r.kind !== "turret").length;
  if (s.wave < WAVES.length && (attackers <= NEXT_WAVE_AT || s.waveTimer > WAVE_SECONDS))
    spawnWave(s, s.wave + 1, rng);

  const live = s.robots.filter((r) => r.alive);
  const standing = s.members.filter((m) => !m.ko);

  // Robots: march on your base, stop to shoot whoever is close.
  for (const r of live) {
    const st = ROBOT_STATS[r.kind];
    let target: Member | null = null,
      best = st.range * 1.8;
    for (const m of standing) {
      const d = flat(r, m);
      if (d < best) {
        best = d;
        target = m;
      }
    }
    const goal = target ?? {
      x: ARMY_BASE.x + r.side * 60,
      z: ARMY_BASE.z + ARMY_BASE.half * 0.3,
    };
    const d = flat(r, goal);
    const stopAt = target ? st.range * (r.kind === "soldier" ? 0.7 : 0.5) : 20;
    if (st.speed > 0 && d > stopAt) {
      const want = Math.atan2(goal.x - r.x, goal.z - r.z) + r.side * 0.25;
      r.heading = want;
      const step = Math.min(st.speed * dt, d - stopAt);
      r.x += Math.sin(want) * step;
      r.z += Math.cos(want) * step;
    } else if (target) {
      r.heading = Math.atan2(target.x - r.x, target.z - r.z);
    }
    r.y = st.fly ? groundAt(r.x, r.z) + st.fly + Math.sin(s.elapsed + r.id) * 1.5 : groundAt(r.x, r.z);
    r.cooldown -= dt;
    if (target && best <= st.range && r.cooldown <= 0) {
      r.cooldown = st.reload * (0.85 + rng() * 0.3);
      const blocked = target.player && player.armored && !st.heavy;
      const hit = rng() < chance(st.accuracy, best, st.range);
      const miss = hit ? 0 : 2 + rng() * 3;
      fire(s, {
        team: "robot",
        fx: r.x,
        fy: r.y + (st.fly ? 0 : r.kind === "soldier" ? 1.5 : 2.2),
        fz: r.z,
        tx: target.x + (rng() - 0.5) * miss,
        ty: (target.player ? player.y : groundAt(target.x, target.z)) + 1.2 + (hit ? 0 : rng() * 2),
        tz: target.z + (rng() - 0.5) * miss,
        hit: hit && !blocked,
        target: target.id,
        damage: 1,
        heavy: st.heavy,
      });
      if (hit && blocked) s.events.push({ type: "playerBlocked" });
    }
  }

  // Your soldiers: go after the nearest robot and fire when in range.
  for (let i = 1; i < s.members.length; i++) {
    const m = s.members[i];
    m.sinceShot += dt;
    if (m.ko) {
      m.koTimer -= dt;
      if (m.koTimer <= 0) {
        const p = rallyPoint(i - 1);
        m.ko = false;
        m.hitsLeft = m.maxHits;
        m.x = p.x;
        m.z = p.z;
        s.events.push({ type: "memberUp", id: m.id });
      }
      continue;
    }
    const fireStats = m.special ? SOLDIER_FIRE.special : SOLDIER_FIRE.regular;
    let target: Robot | null = null,
      best = Infinity;
    for (const r of live) {
      const d = flat(m, r);
      if (d < best) {
        best = d;
        target = r;
      }
    }
    m.moving = false;
    if (!target) continue;
    // Spread out in a line instead of all walking down one path.
    const slot = ((i % 10) - 4.5) * 6;
    const gx = target.x + slot * Math.cos(Math.atan2(target.x - m.x, target.z - m.z)),
      gz = target.z;
    if (best > fireStats.range * 0.8) {
      const want = Math.atan2(gx - m.x, gz - m.z);
      m.heading = want;
      const speed = 5;
      m.x += Math.sin(want) * speed * dt;
      m.z += Math.cos(want) * speed * dt;
      m.moving = true;
    } else m.heading = Math.atan2(target.x - m.x, target.z - m.z);
    m.cooldown -= dt;
    if (best <= fireStats.range && m.cooldown <= 0) {
      m.cooldown = fireStats.reload * (0.85 + rng() * 0.3);
      m.sinceShot = 0;
      const hit = rng() < chance(fireStats.accuracy, best, fireStats.range);
      const ty = target.y + (ROBOT_STATS[target.kind].fly ? 0 : 1);
      fire(s, {
        team: "squad",
        fx: m.x,
        fy: groundAt(m.x, m.z) + 1.4,
        fz: m.z,
        tx: target.x + (hit ? 0 : (rng() - 0.5) * 4),
        ty: ty + (hit ? 0 : rng() * 2),
        tz: target.z + (hit ? 0 : (rng() - 0.5) * 4),
        hit,
        target: target.id,
        damage: fireStats.damage,
        heavy: false,
      });
    }
  }

  // You get back up at the base after a knock out.
  if (you.ko) {
    you.koTimer -= dt;
    if (you.koTimer <= 0) {
      you.ko = false;
      you.hitsLeft = you.maxHits;
      you.x = PLAYER_RALLY.x;
      you.z = PLAYER_RALLY.z;
      s.events.push({ type: "playerUp" });
    }
  }

  // The base guns shoot anything that comes in range.
  const guns = [...BASE_DEFENSES, ...extraDefenses];
  guns.forEach((g, i) => {
    s.gunCooldown[i] = (s.gunCooldown[i] ?? rng() * DEFENSE_FIRE.reload) - dt;
    if (s.gunCooldown[i] > 0) return;
    s.gunCooldown[i] = DEFENSE_FIRE.reload;
    let target: Robot | null = null,
      best: number = DEFENSE_FIRE.range;
    for (const r of live) {
      const d = flat(g, r);
      if (d < best) {
        best = d;
        target = r;
      }
    }
    if (!target) return;
    const hit = rng() < chance(DEFENSE_FIRE.accuracy, best, DEFENSE_FIRE.range);
    fire(s, {
      team: "defense",
      fx: g.x,
      fy: groundAt(g.x, g.z) + 2.6,
      fz: g.z,
      tx: target.x,
      ty: target.y + 1,
      tz: target.z,
      hit,
      target: target.id,
      damage: DEFENSE_FIRE.damage,
      heavy: true,
    });
  });

  // Bolts land.
  for (const b of s.bolts) {
    b.t += dt / b.duration;
    if (b.t < 1 || !b.hit) continue;
    if (b.team === "robot") {
      const m = s.members.find((x) => x.id === b.target);
      if (m) hitMember(s, m);
    } else {
      const r = s.robots.find((x) => x.id === b.target);
      if (r) hurtRobot(s, r, b.damage);
    }
    b.hit = false;
  }
  s.bolts = s.bolts.filter((b) => b.t < 1);
}

/** Robots the war is still waiting on, by kind (for the HUD). */
export function robotCounts(s: WarState): Record<RobotKind, number> {
  const out: Record<RobotKind, number> = { soldier: 0, jeep: 0, tank: 0, heli: 0, turret: 0 };
  for (const r of s.robots) if (r.alive) out[r.kind]++;
  return out;
}
