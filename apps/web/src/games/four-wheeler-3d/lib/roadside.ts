/**
 * Roadside cool spots. Hank: "Make the map awesome, not with stuff
 * everywhere, but with just cool stuff, and once in a while on a road and
 * stuff like that."
 *
 * Twelve hand-placed landmarks, each a short way off a road and far apart
 * (at least 300 m), never in a town, the Stunt Park, Mudfest, the army base
 * or the Marina. The spots were found by walking every road and keeping only
 * flat, dry ground off the road with nothing built there
 * (__tests__/roadside.test.ts checks all of that).
 *
 * Drive up and tap "📸 Found it!" for a small reward; find all twelve for the
 * trophy. Two do more: climb the Lookout Tower, and look through the
 * binoculars at the Lake Overlook.
 *
 * Pure data and rules. components/Roadside.tsx draws them and runs the taps;
 * lib/terrain.ts gives each a small flat pad; lib/destinations.ts pins them on
 * the map as ⭐ cool spots. No imports from the terrain, so it can read this.
 */

export type RoadsideKind =
  | "tower"
  | "dino"
  | "boot"
  | "barn"
  | "overlook"
  | "windmill"
  | "watertower"
  | "ufo"
  | "diner"
  | "rocket"
  | "bear"
  | "pumpkins";

export type RoadsideSpot = {
  id: string;
  name: string;
  emoji: string;
  kind: RoadsideKind;
  x: number;
  z: number;
  /** Which way it faces: toward the road (forward is (sin h, cos h)). */
  heading: number;
  /** A fun line when you find it. */
  fact: string;
};

export const ROADSIDE_SPOTS: readonly RoadsideSpot[] = [
  { id: "lookout-tower", name: "Lookout Tower", emoji: "\u{1F5FC}", kind: "tower", x: 979, z: -1006, heading: 0.785, fact: "Fire lookouts watched the forest for smoke. Climb up and see for miles!" },
  { id: "big-rex", name: "Big Rex the Dinosaur", emoji: "\u{1F996}", kind: "dino", x: -441, z: 1114, heading: -1.963, fact: "Big Rex is as long as a school bus. Roar!" },
  { id: "giant-boot", name: "Giant Cowboy Boot", emoji: "\u{1F462}", kind: "boot", x: -795, z: -567, heading: -0.6, fact: "This boot is size 600. Who's missing a shoe?" },
  { id: "quilt-barn", name: "Quilt Barn", emoji: "\u{1F3E0}", kind: "barn", x: 860, z: 377, heading: 2.749, fact: "Farmers paint big quilt squares on barns so travelers can find their way." },
  { id: "lake-overlook", name: "Lake Overlook", emoji: "\u{1F52D}", kind: "overlook", x: 194, z: -406, heading: -0.458, fact: "Look through the binoculars and spot the Marina across the lake!" },
  { id: "old-windmill", name: "Old Windmill", emoji: "\u{1F32C}️", kind: "windmill", x: -875, z: 342, heading: 0.393, fact: "The wind spins the blades to pump water up for the cows." },
  { id: "water-tower", name: "Hank County Water Tower", emoji: "\u{1F6B0}", kind: "watertower", x: -12, z: 449, heading: 3.102, fact: "Water up high flows down to every faucet in town." },
  { id: "crashed-ufo", name: "Crashed UFO", emoji: "\u{1F6F8}", kind: "ufo", x: 391, z: 994, heading: 1.963, fact: "The little green visitors are friendly. They just need a tow truck!" },
  { id: "retro-diner", name: "Retro Diner Sign", emoji: "\u{1F354}", kind: "diner", x: 869, z: -339, heading: -2.749, fact: "Old road signs were huge so drivers could read them at 60 mph." },
  { id: "rocket-ship", name: "Rocket Ship", emoji: "\u{1F680}", kind: "rocket", x: -441, z: -1114, heading: -1.178, fact: "3, 2, 1... It's a replica, so it stays right here." },
  { id: "carved-bear", name: "Carved Bear", emoji: "\u{1F43B}", kind: "bear", x: 1374, z: 19, heading: 3.142, fact: "Carved with a chainsaw from one big log!" },
  { id: "pumpkin-patch", name: "Pumpkin Patch", emoji: "\u{1F383}", kind: "pumpkins", x: -334, z: -301, heading: 0.825, fact: "The biggest pumpkins can weigh more than a car!" },
];

/** Every cool spot's flat pad (lib/terrain.ts): half size and blend, meters. */
export const ROADSIDE_PAD = { half: 7, skirt: 6 } as const;
/** How close to drive or walk up to find one. */
export const FIND_RANGE = 14;
/** What finding one pays, dollars. */
export const FIND_REWARD = 250;
/** The tower's top deck, meters above its pad. */
export const TOWER_DECK = 12;

export const findRoadsideSpot = (id: string) => ROADSIDE_SPOTS.find((s) => s.id === id);

/** The ids found so far (old saves have none). */
export function landmarksFound(a: { landmarksFound?: string[] }): string[] {
  return a.landmarksFound ?? [];
}

/** "Landmarks found 3/12". */
export function landmarksLabel(a: { landmarksFound?: string[] }): string {
  return `Landmarks found ${landmarksFound(a).filter((id) => findRoadsideSpot(id)).length}/${ROADSIDE_SPOTS.length}`;
}

/**
 * Found it: the spot goes in the list and pays once. Returns null when it
 * was already found (or isn't a spot).
 */
export function findLandmark<P extends { money: number; adventure: { landmarksFound?: string[] } }>(
  p: P,
  id: string,
): { progress: P; message: string } | null {
  const spot = findRoadsideSpot(id);
  if (!spot || landmarksFound(p.adventure).includes(id)) return null;
  const adventure = { ...p.adventure, landmarksFound: [...landmarksFound(p.adventure), id] };
  const all = adventure.landmarksFound.length >= ROADSIDE_SPOTS.length;
  return {
    progress: { ...p, money: p.money + FIND_REWARD, adventure },
    message: `\u{1F4F8} You found the ${spot.name}! +$${FIND_REWARD}. ⭐ ${landmarksLabel(adventure)}${all ? " \u{1F3C6} You found them ALL!" : ""}`,
  };
}

type Here = { x: number; y: number; z: number };
export type RoadsideInteraction = { id: string; label: string; icon: string; kind: "roadside"; distance: number; ready: boolean };

/**
 * The button by a cool spot: "📸 Found it!" the first time; at the tower,
 * "🪜 Climb up" (or "Climb down" from the top); at the overlook, "🔭 Look".
 * `ground` is the pad height there (the caller reads the terrain).
 */
export function roadsideInteraction(
  p: Here,
  mode: string,
  a: { landmarksFound?: string[] },
  ground: (x: number, z: number) => number,
): RoadsideInteraction | null {
  if (mode !== "foot" && mode !== "vehicle") return null;
  let best: { spot: RoadsideSpot; d: number } | null = null;
  for (const spot of ROADSIDE_SPOTS) {
    const d = Math.hypot(p.x - spot.x, p.z - spot.z);
    if (d < FIND_RANGE && (!best || d < best.d)) best = { spot, d };
  }
  if (!best) return null;
  const { spot, d } = best;
  const make = (id: string, label: string, icon: string): RoadsideInteraction => ({ id, label, icon, kind: "roadside", distance: d, ready: true });
  if (!landmarksFound(a).includes(spot.id)) return make(`roadside:find:${spot.id}`, `\u{1F4F8} Found it! ${spot.name}`, "\u{1F4F8}");
  if (mode !== "foot") return null;
  if (spot.kind === "tower") {
    const top = p.y > ground(spot.x, spot.z) + TOWER_DECK - 2;
    return top ? make(`roadside:down:${spot.id}`, "\u{1FA9C} Climb down", "\u{1FA9C}") : make(`roadside:climb:${spot.id}`, "\u{1FA9C} Climb the tower", "\u{1F5FC}");
  }
  if (spot.kind === "overlook") return make(`roadside:look:${spot.id}`, "\u{1F52D} Look through the binoculars", "\u{1F52D}");
  return null;
}
