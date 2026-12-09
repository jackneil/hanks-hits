/**
 * Live army state that is never saved: the war, shells in the air, burn
 * marks, blown-up target houses, and what the HUD shows.
 *
 * Per-frame things live in the plain `armyRuntime` object (written and read
 * inside useFrame, no re-renders). The HUD reads the small `useArmyHud`
 * store, which the 3D side refreshes a few times a second. Reloading the page
 * ends any war, as Hank's rules say ("War state itself is not saved").
 */

import { create } from "zustand";
import type { Shot, Scorch } from "./armyWeapons";
import { clearWarScorches } from "./armyWeapons";
import {
  createWar,
  robotsLeft,
  teamUnhurt,
  TOTAL_ROBOTS,
  type WarState,
} from "./armyWar";
import { playArmy } from "./armyAudio";

export type Blast = {
  x: number;
  y: number;
  z: number;
  size: number;
  /** Seconds since it went off. */
  age: number;
  kind: "fire" | "spark" | "dirt" | "water" | "muzzle";
};

export type Debris = {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  spin: number;
  age: number;
  size: number;
  /** 0 = wood/concrete chunk, 1 = robot metal part. */
  metal: number;
};

export const armyRuntime = {
  war: null as WarState | null,
  shots: [] as Shot[],
  blasts: [] as Blast[],
  debris: [] as Debris[],
  scorches: [] as Scorch[],
  /** Target house id -> seconds left until it is rebuilt. */
  housesDown: new Map<string, number>(),
  /** Pop-up target id -> seconds left lying down. */
  popupsDown: new Map<string, number>(),
  /** Held by the on-screen FIRE button or the mouse. */
  fireHeld: false,
  /** Set once by a tap of FIRE (so a quick tap always shoots). */
  fireTap: false,
  /** Bumped whenever scorches change, so the decal mesh re-uploads. */
  scorchVersion: 0,
  /** Seconds the player has been knocked out (for the screen fade). */
  koFade: 0,
  /** performance.now() of your last shot (stuck hints: "aim and fire"). */
  lastFiredAt: 0,
  /** performance.now() when you last got back up after a knockout. */
  respawnedAt: -1e9,
};

export function addBlast(b: Omit<Blast, "age">) {
  armyRuntime.blasts.push({ ...b, age: 0 });
  if (armyRuntime.blasts.length > 48) armyRuntime.blasts.shift();
}

export function addDebris(
  x: number,
  y: number,
  z: number,
  count: number,
  power: number,
  metal: number,
) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2,
      up = 0.4 + Math.random() * 0.8;
    armyRuntime.debris.push({
      x,
      y,
      z,
      vx: Math.cos(a) * power * (0.4 + Math.random()),
      vy: power * up * 1.3,
      vz: Math.sin(a) * power * (0.4 + Math.random()),
      rx: Math.random() * 6,
      ry: Math.random() * 6,
      spin: (Math.random() - 0.5) * 12,
      age: 0,
      size: 0.2 + Math.random() * (metal ? 0.35 : 0.7),
      metal,
    });
  }
  if (armyRuntime.debris.length > 220)
    armyRuntime.debris.splice(0, armyRuntime.debris.length - 220);
}

export type ArmyHud = {
  /** A war is running (or just ended in a win or loss card). */
  war: boolean;
  phase: "fighting" | "won" | "lost" | null;
  robotsLeft: number;
  robotsTotal: number;
  unhurt: number;
  wave: number;
  hitsLeft: number;
  maxHits: number;
  knockedOut: boolean;
  /** Squad roster for the panel: name, color, status. */
  roster: { id: string; name: string; special: string | null; status: "ok" | "ko" | "back"; hitsLeft: number; maxHits: number }[];
  /** The army ride you are in: its gun and how loaded it is (0..1). */
  weapon: string | null;
  reload: number;
  /** A short line for the war ticker ("Wave 2 is coming!"). */
  ticker: string;
  prizePaid: boolean;
  /** What the win really paid (less than the prize when the bank was nearly full). */
  prizeAmount: number;
  /** You wear the army uniform (at the base and in a war). */
  uniform: boolean;
  /** Standing or driving at the closed gate of a base you do not own. */
  atGate: boolean;
  /** Tapped "No thanks" at the gate (asks again after you drive away). */
  gateDismissed: boolean;
};

export const useArmyHud = create<ArmyHud & { set: (p: Partial<ArmyHud>) => void }>((set) => ({
  war: false,
  phase: null,
  robotsLeft: TOTAL_ROBOTS,
  robotsTotal: TOTAL_ROBOTS,
  unhurt: 50,
  wave: 0,
  hitsLeft: 3,
  maxHits: 3,
  knockedOut: false,
  roster: [],
  weapon: null,
  reload: 1,
  ticker: "",
  prizePaid: false,
  prizeAmount: 0,
  uniform: false,
  atGate: false,
  gateDismissed: false,
  set: (p) => set(p),
}));

/** Copy the war into the HUD store (a few times a second). */
export function syncWarHud(ticker?: string) {
  const w = armyRuntime.war;
  const hud = useArmyHud.getState();
  if (!w) {
    if (hud.war) hud.set({ war: false, phase: null, roster: [], ticker: "" });
    return;
  }
  const you = w.members[0];
  hud.set({
    war: true,
    phase: w.phase,
    robotsLeft: robotsLeft(w),
    unhurt: teamUnhurt(w),
    wave: w.wave,
    hitsLeft: Math.max(0, you.hitsLeft),
    maxHits: you.maxHits,
    knockedOut: you.ko,
    prizePaid: w.prizePaid,
    roster: w.members.map((m) => ({
      id: m.id,
      name: m.name,
      special: m.special,
      status: m.ko ? "ko" : m.everKO ? "back" : "ok",
      hitsLeft: Math.max(0, m.hitsLeft),
      maxHits: m.maxHits,
    })),
    ...(ticker !== undefined ? { ticker } : {}),
  });
}

/** "Start World War III": the siren, the Robot Army, your 49 soldiers. */
/**
 * The name on your war tag: the text on your shirt (Gear), when it is a
 * short plain name ("HANK" shows as "Hank"). The hut and Try Again both use it.
 */
export function warTagName(shirtText: string | undefined): string | undefined {
  const name = shirtText ?? "";
  return /^[A-Za-z]{1,6}$/.test(name) ? name[0] + name.slice(1).toLowerCase() : undefined;
}

export function startWar(playerName?: string) {
  if (armyRuntime.war?.phase === "fighting") return;
  armyRuntime.war = createWar(Math.random, playerName);
  armyRuntime.shots = armyRuntime.shots.filter((s) => !s.war);
  playArmy("siren");
  syncWarHud("World War III has started! The Robot Army is coming across the valley!");
}

/**
 * "End War": everything goes back to normal. The robots are gone, every war
 * burn mark is cleaned off, blown-up target houses stand again, your hits
 * are back to full, and the siren and battle stop.
 */
export function endWar() {
  armyRuntime.war = null;
  armyRuntime.shots = armyRuntime.shots.filter((s) => !s.war);
  armyRuntime.scorches = clearWarScorches(armyRuntime.scorches);
  armyRuntime.scorchVersion++;
  armyRuntime.housesDown.clear();
  armyRuntime.popupsDown.clear();
  armyRuntime.blasts.length = 0;
  armyRuntime.debris.length = 0;
  armyRuntime.koFade = 0;
  useArmyHud.getState().set({
    war: false,
    phase: null,
    robotsLeft: TOTAL_ROBOTS,
    unhurt: 50,
    wave: 0,
    hitsLeft: 3,
    knockedOut: false,
    roster: [],
    ticker: "",
    prizePaid: false,
  });
}
