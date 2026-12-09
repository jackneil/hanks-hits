/**
 * The Marina: a long wooden dock out into the lake, with a slip for every
 * boat. Hank: "When I buy the Mega Yacht, it should spawn in the water and
 * make a dock, and put that boat. Make it spawn right at the dock, make the
 * dock really long, and make the biggest boats go at the back."
 *
 * Plain data and pure functions, so tests can check the layout without a
 * browser. components/Marina.tsx draws it; lib/terrain.ts deepens the water
 * along it; lib/transport.ts keeps boats out of its pilings; lib/economy.ts
 * parks every bought boat in its slip.
 *
 * The dock runs east (+x) from the shore by the hub, along z = MARINA.z:
 *   - a gangway steps down from the shore to the deck,
 *   - the long main deck (pilings, cleats, lamps, life rings),
 *   - a railed platform at the far end.
 * Slips line both sides. Small boats moor near the shore, bigger ones
 * further out, and the Mega Yacht at the very end, all facing out (+x).
 */

export const MARINA = {
  /** The dock's center line. */
  z: -14,
  /** Where the gangway leaves the shore (on the hub's flat ground). */
  landX: -352,
  /** Where the gangway meets the main deck. */
  headX: -330,
  /** The far end of the main deck (and the start of the end platform). */
  endX: -150,
  /** The end platform reaches this far. */
  tipX: -144,
  /** Deck top heights. */
  landY: 2.05,
  deckY: 1.1,
  /**
   * Deck width (gangway and main deck). The south 2 m are the dock tram's
   * lane (lib/dockTram.ts); the rest is the walkway. The end platform is wider.
   */
  width: 5.4,
  tipWidth: 11,
  /** The water bed along the dock is dug at least this deep (lib/terrain.ts). */
  bedDepth: 3.6,
  /** How far each side of the center line the dug channel reaches. */
  channelHalf: 22,
} as const;

/** The gangway is a gentle staircase of this many steps (each under 0.1 m). */
export const GANGWAY_STEPS = 10;

/** The deck height at a point along the dock (gangway steps, then flat). */
export function deckHeightAt(x: number): number {
  if (x >= MARINA.headX) return MARINA.deckY;
  const t = Math.max(0, Math.min(1, (x - MARINA.landX) / (MARINA.headX - MARINA.landX)));
  const step = Math.min(GANGWAY_STEPS - 1, Math.floor(t * GANGWAY_STEPS));
  return MARINA.landY + ((MARINA.deckY - MARINA.landY) * (step + 0.5)) / GANGWAY_STEPS;
}

/** Boat size classes, smallest (nearest shore) to biggest (the end). */
export type SlipTier = 0 | 1 | 2 | 3;

const TIER_OF: Record<string, SlipTier> = {
  jetski: 0,
  canoe: 0,
  pontoon: 1,
  boat: 1,
  minifishingboat: 1,
  sailboat: 1,
  fishingboat: 2,
  tugboat: 2,
  yacht: 3,
};

/** How big a boat is, for picking its slip. Unknown boats count as medium. */
export function slipTier(type: string): SlipTier {
  return TIER_OF[type] ?? 1;
}

export type Slip = {
  id: string;
  tier: SlipTier;
  /** Where the boat's middle sits, and which way it faces (out, +x). */
  x: number;
  z: number;
  heading: number;
  /** The berth's length along the dock and its width out from the dock. */
  length: number;
  beam: number;
  /** How deep the water must be under it (checked in the tests). */
  minDepth: number;
};

/** The berths: [tier, first meter along the deck, berth length, count per side, beam, min depth]. */
const TIERS: readonly [SlipTier, number, number, number, number, number][] = [
  [0, 1, 6, 5, 2.6, 0.6],
  [1, 32, 10, 6, 3.6, 1.0],
  [2, 94, 15, 3, 5.4, 1.6],
  [3, 141, 36, 1, 8.4, 2.6],
];

/** Every slip, nearest the shore first. */
export const SLIPS: readonly Slip[] = TIERS.flatMap(([tier, from, length, count, beam, minDepth]) => {
  const out: Slip[] = [];
  for (let i = 0; i < count; i++)
    for (const side of [1, -1]) {
      const along = from + length * i + length / 2;
      out.push({
        id: `slip-${tier}-${i}-${side > 0 ? "n" : "s"}`,
        tier,
        x: MARINA.headX + along,
        z: MARINA.z + side * (MARINA.width / 2 + 0.9 + beam / 2),
        heading: Math.PI / 2,
        length,
        beam,
        minDepth,
      });
    }
  return out;
});

/** Small and medium boats fit on a boat trailer; bigger ones live at the dock. */
export function trailerable(type: string): boolean {
  return slipTier(type) <= 1;
}

/** The toast when a boat lands in its slip. */
export function marinaMessage(type: string, label: string): string {
  if (type === "yacht") return "🛥️ Your Mega Yacht is waiting at the end of the dock!";
  return slipTier(type) >= 2
    ? `🛥️ Your ${label} is waiting near the end of the Marina dock!`
    : `🚤 Your ${label} is waiting at the Marina dock!`;
}

/** Boats closer than this to a slip's middle are in it. */
const IN_SLIP = 2.5;

/** True when a parked boat sits in this slip. */
export function inSlip(slip: Slip, p: { x: number; z: number }): boolean {
  return Math.hypot(p.x - slip.x, p.z - slip.z) < IN_SLIP;
}

/**
 * The slip for a boat of this type: the free slip of its own size nearest
 * the shore, or the next bigger size when those are full. With every slip
 * taken it anchors just past the end of the dock. `occupied` is where the
 * other boats sit right now.
 */
export function dockSlotFor(
  type: string,
  occupied: readonly { x: number; z: number }[],
): { x: number; y: number; z: number; heading: number; slip: Slip | null } {
  const tier = slipTier(type);
  const free = (s: Slip) => !occupied.some((o) => inSlip(s, o));
  for (let t = tier; t <= 3; t++) {
    const slip = SLIPS.find((s) => s.tier === t && free(s));
    if (slip) return { x: slip.x, y: 0, z: slip.z, heading: slip.heading, slip };
  }
  // Anchored out past the end, one after another.
  for (let n = 0; n < 40; n++) {
    const x = MARINA.tipX + 26 + (n % 5) * 18,
      z = MARINA.z + (Math.floor(n / 5) - 2) * 16;
    if (!occupied.some((o) => Math.hypot(o.x - x, o.z - z) < 8))
      return { x, y: 0, z, heading: Math.PI / 2, slip: null };
  }
  return { x: MARINA.tipX + 30, y: 0, z: MARINA.z, heading: Math.PI / 2, slip: null };
}

/**
 * The dock's solid footprint on the water (main deck and end platform), as
 * rectangles. Boats can't sail through it (lib/transport.ts).
 */
export const DOCK_RECTS: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[] = [
  { minX: MARINA.landX, maxX: MARINA.endX, minZ: MARINA.z - MARINA.width / 2, maxZ: MARINA.z + MARINA.width / 2 },
  { minX: MARINA.endX, maxX: MARINA.tipX, minZ: MARINA.z - MARINA.tipWidth / 2, maxZ: MARINA.z + MARINA.tipWidth / 2 },
];

/** True when a circle of radius `r` at (x, z) touches the dock. */
export function hitsDock(x: number, z: number, r: number): boolean {
  return DOCK_RECTS.some((d) => x > d.minX - r && x < d.maxX + r && z > d.minZ - r && z < d.maxZ + r);
}

/** How far a point is from the dock (negative: that deep inside it). */
export function dockGap(x: number, z: number): number {
  let best = Infinity;
  for (const d of DOCK_RECTS) {
    const dx = Math.max(d.minX - x, x - d.maxX),
      dz = Math.max(d.minZ - z, z - d.maxZ);
    best = Math.min(best, dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz));
  }
  return best;
}

/**
 * How far the channel along the dock is dug, 0..1: full along the dock,
 * fading out at the shore end and at the sides (lib/terrain.ts).
 */
export function channelWeight(x: number, z: number): number {
  const s = (e0: number, e1: number, v: number) => {
    const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const along = s(MARINA.headX - 14, MARINA.headX + 6, x) * (1 - s(MARINA.tipX + 50, MARINA.tipX + 80, x));
  const across = 1 - s(MARINA.channelHalf - 8, MARINA.channelHalf, Math.abs(z - MARINA.z));
  return along * across;
}

/** The Marina GPS pin: on the shore by the dock road, just inland of the gangway. */
export const MARINA_PIN = { x: MARINA.landX - 14, z: MARINA.z } as const;
