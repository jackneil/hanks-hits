/**
 * The soldiers who live on the army base when there is no war.
 *
 * Hank: "You should see guards guarding the front gate to the army base, and
 * there should be army people all inside of it. There should be 50 to 100
 * army people in it, but when you do the war, only 50 people fight in the
 * war."
 *
 * So the base has 80 people: your 49 squad soldiers (the same names who fight
 * with you in World War III), 27 more base soldiers, and 4 gate guards. Each
 * one has a job: marching in formation on the parade ground, jogging laps,
 * standing in groups talking, fixing rides at the motor pool, watching from a
 * guard tower, or practicing at the range. Plain data and a tiny step
 * function, so the tests can count them and the view stays cheap.
 *
 * When a war starts, only you and your 49 fight; everyone else goes into the
 * barracks (the view hides the whole garrison and the war draws the squad).
 */

import { ARMY_BUILDINGS, GATE_GUARDS, PARADE, at } from "./armyBase";
import { SQUAD_NAMES, squadRoster, validSquadName } from "./armySquad";

export type GarrisonJob = "march" | "jog" | "talk" | "work" | "tower" | "range" | "guard";

export type GarrisonSoldier = {
  name: string;
  job: GarrisonJob;
  /** In the war squad (fights in World War III) or a base-only soldier. */
  squad: boolean;
  skin: string;
  build: number;
  height: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  moving: boolean;
  /** Job data: a loop phase (0..1) or a fixed spot. */
  phase: number;
  home: { x: number; z: number; heading: number; y: number };
};

/** 27 base soldiers and 4 guards: more unique names, six letters or fewer. */
export const BASE_SOLDIER_NAMES: readonly string[] = [
  "Abel", "Bryce", "Chase", "Dean", "Evan", "Finn", "Gus", "Hugo", "Ira",
  "Joel", "Kurt", "Lane", "Max", "Ned", "Otis", "Pete", "Ray", "Seth",
  "Troy", "Uriel", "Vince", "Walt", "Yusuf", "Zeke", "Andre", "Boone", "Clay",
  // The gate guards.
  "Duke", "Earl", "Frank", "Glenn",
];

export const GARRISON_SIZE = SQUAD_NAMES.length + BASE_SOLDIER_NAMES.length; // 80
export const WAR_TEAM_SIZE = SQUAD_NAMES.length + 1; // you + 49

const SKINS = ["#f1c7a5", "#e0ac85", "#c68a62", "#a86f4b", "#8a5a3c", "#6b4430", "#f5d0b5", "#b67a55"];

/** The parade-ground march: a 4 by 6 block walking a square. */
const MARCH_HALF = PARADE.half - 8;
/** The jogging lap just inside the fence. */
const JOG_HALF = 136;

/** A point on a square loop (half size h) at phase t (0..1), and its heading. */
export function squareLoop(cx: number, cz: number, h: number, t: number) {
  const s = ((t % 1) + 1) % 1;
  const side = Math.floor(s * 4),
    f = s * 4 - side;
  const corners = [
    [cx - h, cz - h],
    [cx + h, cz - h],
    [cx + h, cz + h],
    [cx - h, cz + h],
  ];
  const [x1, z1] = corners[side],
    [x2, z2] = corners[(side + 1) % 4];
  return { x: x1 + (x2 - x1) * f, z: z1 + (z2 - z1) * f, heading: Math.atan2(x2 - x1, z2 - z1) };
}

/** Everyone on the base and their job. Deterministic, so tests can count. */
export function createGarrison(): GarrisonSoldier[] {
  const roster = squadRoster().slice(1); // the 49, without you
  const people = [
    ...roster.map((m) => ({ name: m.name, squad: true, skin: m.skin, build: m.build, height: m.height })),
    ...BASE_SOLDIER_NAMES.map((name, i) => ({
      name,
      squad: false,
      skin: SKINS[(i * 5) % SKINS.length],
      build: 0.92 + ((i * 7) % 5) * 0.04,
      height: 0.95 + ((i * 3) % 5) * 0.025,
    })),
  ];
  const towers = ARMY_BUILDINGS.filter((b) => b.kind === "tower");
  const talkSpots = [at(-40, 30), at(30, -40), at(-30, 80), at(20, 84)];
  const out: GarrisonSoldier[] = [];
  const add = (
    p: (typeof people)[number],
    job: GarrisonJob,
    home: GarrisonSoldier["home"],
    phase = 0,
  ) =>
    out.push({ ...p, job, ...home, moving: job === "march" || job === "jog", phase, home });
  let i = 0;
  // 24 marching in formation.
  for (; i < 24; i++) add(people[i], "march", { x: PARADE.x, z: PARADE.z, heading: 0, y: 0 }, i);
  // 12 jogging laps, spread around the loop in pairs.
  for (let j = 0; j < 12; j++, i++)
    // home.heading holds the lane (-1 or 1) so pairs jog side by side.
    add(people[i], "jog", { x: 0, z: 0, heading: j % 2 ? 1 : -1, y: 0 }, Math.floor(j / 2) / 6);
  // 16 standing in four groups, talking.
  for (let j = 0; j < 16; j++, i++) {
    const c = talkSpots[j % 4],
      a = (Math.floor(j / 4) / 4) * Math.PI * 2 + (j % 4);
    const x = c.x + Math.cos(a) * 1.3,
      z = c.z + Math.sin(a) * 1.3;
    add(people[i], "talk", { x, z, heading: Math.atan2(c.x - x, c.z - z), y: 0 });
  }
  // 8 fixing rides at the motor pool (kneeling in front of the sheds).
  for (let j = 0; j < 8; j++, i++) {
    const p = at(64 + (j % 2) * 2.5, 46 + Math.floor(j / 2) * 9);
    add(people[i], "work", { x: p.x, z: p.z, heading: Math.PI / 2, y: 0 });
  }
  // 6 watching from the guard towers.
  for (let j = 0; j < 6; j++, i++) {
    const t = towers[j % towers.length];
    add(people[i], "tower", { x: t.x, z: t.z, heading: Math.atan2(t.x - at(0, 0).x, t.z - at(0, 0).z), y: t.h });
  }
  // 10 practicing on the firing line (aiming down range, east).
  for (let j = 0; j < 10; j++, i++) {
    const p = at(52, -10 + j * 3.4);
    add(people[i], "range", { x: p.x, z: p.z, heading: Math.PI / 2, y: 0 });
  }
  // The 4 gate guards.
  GATE_GUARDS.forEach((g, j) => add(people[i + j], "guard", { ...g, y: 0 }));
  return out;
}

/**
 * Move everyone along. `time` is seconds since the base appeared. Cheap:
 * marching and jogging follow square loops, everyone else stays put.
 */
export function stepGarrison(g: GarrisonSoldier[], time: number): void {
  for (const s of g) {
    if (s.job === "march") {
      // A 4 wide, 6 deep block: the leader walks the square, the rest follow.
      const row = Math.floor(s.phase / 4),
        col = s.phase % 4;
      const lead = squareLoop(PARADE.x, PARADE.z, MARCH_HALF, time / 70 - row * 0.012);
      const side = (col - 1.5) * 1.3;
      s.x = lead.x + Math.cos(lead.heading) * side;
      s.z = lead.z - Math.sin(lead.heading) * side;
      s.heading = lead.heading;
    } else if (s.job === "jog") {
      const p = squareLoop(PARADE.x, PARADE.z, JOG_HALF, s.phase + time / 260);
      const side = s.home.heading * 0.9;
      s.x = p.x + Math.cos(p.heading) * side;
      s.z = p.z - Math.sin(p.heading) * side;
      s.heading = p.heading;
    }
  }
}

/** The soldiers seen on the base right now (none of them during a war). */
export function visibleGarrison(g: GarrisonSoldier[], war: boolean): GarrisonSoldier[] {
  return war ? [] : g;
}

export const garrisonNamesValid = () =>
  [...SQUAD_NAMES, ...BASE_SOLDIER_NAMES].every(validSquadName);
