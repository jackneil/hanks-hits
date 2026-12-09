/**
 * Army stuck hints. Hank: "it should give you a hint whenever somebody gets
 * stuck on something. If somebody doesn't know how to start the war or
 * something like that, it should tell them."
 *
 * Same idea as lib/stuckHints.ts: plain rules fed one sample a frame
 * (components/army/ArmyWorld.tsx), each hint waits a few minutes before it
 * can show again, and nothing shows while a window is open.
 */

import { ARMY_BASE_PRICE } from "./armyBase";
import { STUCK_COOLDOWN_MS, createStuckTracker, type StuckTracker } from "./stuckHints";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

export type ArmyHintId =
  | "gate-no-money"
  | "first-inside"
  | "idle-base"
  | "tank-not-firing"
  | "war-no-fire"
  | "knocked-back"
  | "war-going-badly";

const money = (n: number) => `$${Math.ceil(n).toLocaleString("en-US")}`;

export function armyHintText(id: ArmyHintId, s: Pick<ArmyHintSample, "money">): string {
  switch (id) {
    case "gate-no-money":
      return `You need ${money(ARMY_BASE_PRICE - s.money)} more for the army base. Tap ❓ Help and ask “How do I make money?”`;
    case "first-inside":
      return "Walk into the briefing hut in the middle and tap 📻 Talk to your soldiers to start World War III!";
    case "idle-base":
      return "Try the shooting range, the Army Garage, or start World War III in the hut in the middle!";
    case "tank-not-firing":
      return isCoarsePointer()
        ? "Drag to aim, then tap FIRE!"
        : "Aim with the mouse (or drag on a phone), then press Space or tap FIRE!";
    case "war-no-fire":
      return "Robots are coming from the north! Aim at them and fire!";
    case "knocked-back":
      return "You're back at the base. Your 3 blue dots refilled!";
    case "war-going-badly":
      return "Tip: hop in a tank or a helicopter. They're much stronger!";
  }
}

/** Seconds a situation must last before its hint speaks up. */
export const ARMY_HINT_AFTER: Record<ArmyHintId, number> = {
  "gate-no-money": 2,
  "first-inside": 3,
  "idle-base": 45,
  "tank-not-firing": 25,
  "war-no-fire": 20,
  "knocked-back": 1.5,
  "war-going-badly": 4,
};

export type ArmyHintSample = {
  /** A window, menu, card or the pause screen is open. */
  busy: boolean;
  atGate: boolean;
  owned: boolean;
  money: number;
  /** Inside the base fence. */
  inside: boolean;
  war: boolean;
  /** Riding an army ride with a gun. */
  armedRide: boolean;
  /** Moving faster than a slow walk. */
  moving: boolean;
  /** Seconds since you last fired anything. */
  firedAgo: number;
  /** You just got back up at the base after being knocked out. */
  justRespawned: boolean;
  /** Team still unhurt (of 50) during a war. */
  unhurt: number;
  onFoot: boolean;
};

export type ArmyHintTracker = StuckTracker & { seenInside: boolean };
export const createArmyHintTracker = (): ArmyHintTracker => ({ ...createStuckTracker(), seenInside: false });

/** Which hint situations are true right now. */
export function armyHintConditions(s: ArmyHintSample): Record<ArmyHintId, boolean> {
  return {
    "gate-no-money": s.atGate && !s.owned && s.money < ARMY_BASE_PRICE,
    "first-inside": s.inside && s.owned && !s.war,
    "idle-base": s.inside && !s.war && !s.moving && s.firedAgo > 45,
    "tank-not-firing": s.armedRide && !s.war && s.firedAgo > 25,
    "war-no-fire": s.war && s.firedAgo > 20,
    "knocked-back": s.war && s.justRespawned,
    "war-going-badly": s.war && s.onFoot && s.unhurt < 25,
  };
}

/** Feed one sample; returns the hint to show now, or null. */
export function stepArmyHints(
  t: ArmyHintTracker,
  s: ArmyHintSample,
  dt: number,
  now: number,
): ArmyHintId | null {
  if (s.busy) {
    t.timers = {};
    return null;
  }
  const c = armyHintConditions(s);
  // "First time inside" only ever fires once per visit to the game.
  if (t.seenInside) c["first-inside"] = false;
  let show: ArmyHintId | null = null;
  for (const id of Object.keys(c) as ArmyHintId[]) {
    if (!c[id]) {
      t.timers[id] = 0;
      continue;
    }
    t.timers[id] = (t.timers[id] ?? 0) + dt;
    if (t.timers[id] < ARMY_HINT_AFTER[id]) continue;
    t.timers[id] = 0;
    const last = t.lastShown[id];
    if (show || (last !== undefined && now - last < STUCK_COOLDOWN_MS)) continue;
    t.lastShown[id] = now;
    if (id === "first-inside") t.seenInside = true;
    show = id;
  }
  return show;
}
