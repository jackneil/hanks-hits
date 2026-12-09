import { type AdventureProgress, type Horse } from "./adventureTypes";
import type { FourWheeler3dProgress } from "./store";

export function eatMeal(
  p: FourWheeler3dProgress,
): FourWheeler3dProgress | null {
  return p.money < 100 ? null : { ...p, money: p.money - 100, hunger: 0 };
}
export function feedDog(
  p: FourWheeler3dProgress,
): FourWheeler3dProgress | null {
  // Food can't bring a dog back: a new puppy comes from adoptDog.
  return p.money < 10 || !p.adventure.dog.alive
    ? null
    : {
        ...p,
        money: p.money - 10,
        adventure: { ...p.adventure, dog: { hungerHours: 0, alive: true } },
      };
}

/** What a new puppy costs after your dog has died (Hank's rule: only the dog dies). */
export const ADOPT_DOG_PRICE = 500;

/** Your dog ran out of food: only the dog dies. You, your rides and your money stay. */
export function dogStarves(p: FourWheeler3dProgress): FourWheeler3dProgress {
  return {
    ...p,
    adventure: { ...p.adventure, dog: { hungerHours: HUNGER_HOURS, alive: false } },
  };
}

/** A brand-new, full puppy. Null if you still have your dog or can't pay. */
export function adoptDog(
  p: FourWheeler3dProgress,
): FourWheeler3dProgress | null {
  if (p.adventure.dog.alive || p.money < ADOPT_DOG_PRICE) return null;
  return {
    ...p,
    money: p.money - ADOPT_DOG_PRICE,
    adventure: { ...p.adventure, dog: { hungerHours: 0, alive: true } },
  };
}
/** Empty. Hunger counts UP in game hours, so 24 means the meter reads 0%. */
export const HUNGER_HOURS = 24;
/** The friendly warning card appears under 25% fullness. */
export const HUNGER_WARN = HUNGER_HOURS * 0.75;
/** Under 10% the same card turns red and ignores a snooze. */
export const HUNGER_CRITICAL = HUNGER_HOURS * 0.9;
/** Tapping the X hides the card for this many game hours. */
export const HUNGER_SNOOZE_HOURS = 2;

/** How full a meter reads, 0 to 100, for the bars and the warning card. */
export function fullnessPercent(hours: number): number {
  return Math.max(0, Math.round(100 - (hours / HUNGER_HOURS) * 100));
}

/** One always-rising number, so a snooze can be timed in game hours. */
export function gameHours(day: number, clock: number): number {
  return day * 24 + clock;
}

/** What the X button remembers: when the card may come back, and how bad it was. */
export type HungerSnooze = { untilHours: number; critical: boolean };

export type HungerAlert = {
  /** The kid needs a meal. */
  you: boolean;
  /** The dog needs its bowl filled. */
  dog: boolean;
  /** Under 10%: red card, and a snooze no longer hides it. */
  critical: boolean;
};

/**
 * Whether the hunger card should be on screen. Pure so the thresholds and the
 * snooze can be tested without rendering the game.
 */
export function hungerAlert(
  hunger: number,
  dogHunger: number,
  nowHours: number,
  snooze: HungerSnooze | null,
): HungerAlert | null {
  const you = hunger >= HUNGER_WARN,
    dog = dogHunger >= HUNGER_WARN;
  if (!you && !dog) return null;
  const critical = hunger >= HUNGER_CRITICAL || dogHunger >= HUNGER_CRITICAL;
  // A snooze taken while things were merely low does not silence the red card.
  if (snooze && nowHours < snooze.untilHours && (!critical || snooze.critical))
    return null;
  return { you, dog, critical };
}

/** A fresh snooze, set when the kid taps the X. */
export function snoozeHunger(
  nowHours: number,
  critical: boolean,
): HungerSnooze {
  return { untilHours: nowHours + HUNGER_SNOOZE_HOURS, critical };
}

/** How long the eating and chomping animations play, in milliseconds. */
export const EAT_MS = 2000;
/** The dog gets a proper five-second dinner at the bowl (Hank's rule). */
export const DOG_EAT_MS = 5000;

/** Who ran all the way out of food, or null while everyone is still fed. */
export function starvedBy(
  hunger: number,
  dogHunger: number,
  dogAlive = true,
): "you" | "dog" | null {
  if (hunger >= HUNGER_HOURS) return "you";
  // A dog that already died can't run out of food again.
  if (dogAlive && dogHunger >= HUNGER_HOURS) return "dog";
  return null;
}

export function saddleHorse(
  a: AdventureProgress,
  id: string,
): AdventureProgress | null {
  const horse = a.horses.find((h) => h.id === id),
    key = Object.keys(a.inventory).find(
      (k) => k.startsWith("saddle-") && a.inventory[k] > 0,
    );
  if (!horse || horse.saddle || !key) return null;
  return {
    ...a,
    inventory: { ...a.inventory, [key]: a.inventory[key] - 1 },
    horses: a.horses.map((h) => (h.id === id ? { ...h, saddle: key } : h)),
  };
}

/** Nearest horse within range that passes `accept`. Pure so the pickers stay testable. */
function nearestMatch(
  horses: Horse[],
  player: { x: number; z: number },
  range: number,
  accept: (h: Horse) => boolean,
): Horse | null {
  let found: Horse | null = null,
    best = range;
  for (const horse of horses) {
    if (!accept(horse)) continue;
    const d = Math.hypot(
      horse.position.x - player.x,
      horse.position.z - player.z,
    );
    if (d < best) {
      best = d;
      found = horse;
    }
  }
  return found;
}
/** Saddling only ever targets a horse that still needs a saddle. */
export function pickHorseToSaddle(
  horses: Horse[],
  player: { x: number; z: number },
  range = 8.4,
): Horse | null {
  return nearestMatch(horses, player, range, (h) => !h.saddle);
}
/**
 * Riding only ever targets a SADDLED horse. The herd wanders, so the plain
 * nearest horse is often not the one you just saddled - that was the bug.
 */
export function pickHorseToRide(
  horses: Horse[],
  player: { x: number; z: number },
  range = 8.4,
): Horse | null {
  return nearestMatch(horses, player, range, (h) => !!h.saddle);
}

export type SaddleStyle = {
  /** Main seat color. */
  seat: string;
  /** Trim / edging color. */
  trim: string;
  /** Blanket under the saddle, or null for none. */
  blanket: string | null;
  /** Western-style saddle horn on the front. */
  horn: boolean;
  stirrups: "long" | "short" | "none";
  /** Racing number patch on the side. */
  patch: boolean;
  /** Slim racing seat instead of a wide one. */
  slim: boolean;
  /** Low roughness reads as glossy leather. */
  roughness: number;
};
const DEFAULT_SADDLE_STYLE: SaddleStyle = {
  seat: "#714a2c",
  trim: "#4a2f18",
  blanket: null,
  horn: false,
  stirrups: "long",
  patch: false,
  slim: false,
  roughness: 0.8,
};
/** Every saddle in the shop looks different. Keys match the inventory keys. */
export const SADDLE_STYLES: Record<string, SaddleStyle> = {
  "saddle-western": {
    seat: "#8b5a2b",
    trim: "#5a3717",
    blanket: "#c14b3a",
    horn: true,
    stirrups: "long",
    patch: false,
    slim: false,
    roughness: 0.85,
  },
  "saddle-racing": {
    seat: "#e01b24",
    trim: "#8c0f16",
    blanket: null,
    horn: false,
    stirrups: "short",
    patch: true,
    slim: true,
    roughness: 0.5,
  },
  "saddle-brown": {
    seat: "#7a4f2c",
    trim: "#5d3a1e",
    blanket: null,
    horn: false,
    stirrups: "long",
    patch: false,
    slim: false,
    roughness: 0.85,
  },
  "saddle-black": {
    seat: "#1d1d20",
    trim: "#3d3d44",
    blanket: null,
    horn: false,
    stirrups: "long",
    patch: false,
    slim: false,
    roughness: 0.2,
  },
  "saddle-pink": {
    seat: "#f04ba8",
    trim: "#b52277",
    blanket: "#ffc2e4",
    horn: false,
    stirrups: "long",
    patch: false,
    slim: false,
    roughness: 0.6,
  },
  "saddle-show": {
    seat: "#f6f3ea",
    trim: "#e0b53c",
    blanket: "#3b64c8",
    horn: false,
    stirrups: "long",
    patch: false,
    slim: false,
    roughness: 0.35,
  },
};
export function saddleStyle(key: string | null | undefined): SaddleStyle {
  return (key && SADDLE_STYLES[key]) || DEFAULT_SADDLE_STYLE;
}
/** Racing saddles are fastest, show saddles a little quicker than plain ones. */
export function mountSpeedFactor(key: string | null | undefined): number {
  if (key === "saddle-racing") return 3.4;
  if (key === "saddle-show") return 2.4;
  return 2;
}
