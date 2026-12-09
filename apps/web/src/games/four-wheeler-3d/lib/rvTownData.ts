/**
 * RV Town, the RV and tent store beside the Mudfest campground: what it
 * sells and where everything stands. Plain data with no imports, so the
 * catalog, the terrain and the landmarks can all read it without a cycle.
 *
 * Hank: "At the Mudfest, you should be able to Buy an RV when you're at the
 * RV campsite, and it'll spawn in one of the spots... you could click Rent
 * instead of Buy... The store should be called RV Town. And make a bunch
 * more RVs and put them in there that look cool, and tents."
 *
 * Layout (world meters), on the flat ground east of the campground:
 *   - the lineup row (north): every RV, trailer and the rooftop tent, noses
 *     facing the lane, each with a price card;
 *   - the lane between the rows;
 *   - the campsites (south): numbered pull-in spots with a hookup post and a
 *     picnic table. Bought and rented rides park here;
 *   - the sales office at the east end, with the tall RV TOWN sign, and the
 *     tents pitched out front of it.
 */

export type RvTownKind = "vehicle" | "trailer";

/** One thing RV Town sells. */
export type RvTownItem = {
  key: string;
  kind: RvTownKind;
  label: string;
  price: number;
  emoji: string;
  blurb: string;
  color: string;
};

/** Motorhomes you drive. `rv` is the game's original Class C. */
export const RV_MOTORHOMES = ["classa", "rv", "classb"] as const;
/** Campers you tow. */
export const RV_TRAILERS = ["fifthwheel", "toyhauler", "silverstream", "popup", "teardrop", "tentroof"] as const;
/** Tents: pitched at a campsite, never towed. */
export const TENT_TYPES = ["tentdome", "tentcabin", "tentfamily"] as const;
/** The new ride types RV Town adds to the game (not counting the old Class C). */
export const RV_TOWN_TYPES: readonly string[] = ["classa", "classb", ...RV_TRAILERS, ...TENT_TYPES];

export function isTent(type: string): boolean {
  return (TENT_TYPES as readonly string[]).includes(type);
}
export function isRvTownTrailer(type: string): boolean {
  return (RV_TRAILERS as readonly string[]).includes(type) || isTent(type);
}

/**
 * Rides with a walk-in room (the "Enter RV" coach room): the motorhomes use
 * the RV room you can drive away from, the big campers the camper room.
 */
const RV_ROOM: readonly string[] = ["rv", "classa", "classb"];
const CAMPER_ROOM: readonly string[] = ["camper", "fifthwheel", "toyhauler", "silverstream"];
export function hasRvRoom(type: string): boolean {
  return RV_ROOM.includes(type) || CAMPER_ROOM.includes(type);
}
export function rvRoomKind(type: string): "rv" | "camper" {
  return RV_ROOM.includes(type) ? "rv" : "camper";
}
/** True for the drivable motorhomes (the "Go inside your RV" button). */
export function isMotorhome(type: string): boolean {
  return RV_ROOM.includes(type);
}

export const RV_TOWN_ITEMS: readonly RvTownItem[] = [
  { key: "classa", kind: "vehicle", label: "Class A Motorhome", price: 180000, emoji: "\u{1F68C}", color: "#ece7dc", blurb: "A 40-foot rolling house with a giant windshield, slide-outs and a bedroom in back." },
  { key: "rv", kind: "vehicle", label: "Class C Motorhome", price: 45000, emoji: "\u{1F690}", color: "#f1ede4", blurb: "The classic camper with a bed in the bunk over the cab." },
  { key: "classb", kind: "vehicle", label: "Camper Van", price: 85000, emoji: "\u{1F690}", color: "#5b6670", blurb: "A tall-roof van with a bed and a little kitchen. Parks anywhere a truck can." },
  { key: "fifthwheel", kind: "trailer", label: "Fifth Wheel", price: 95000, emoji: "\u{1F3D5}️", color: "#f2efe8", blurb: "Big, tall and fancy. Its nose rides over a pickup bed. Tow it with a truck." },
  { key: "toyhauler", kind: "trailer", label: "Toy Hauler", price: 110000, emoji: "\u{1F3CD}️", color: "#2b2f33", blurb: "A long fifth-wheel camper with a garage in back. Open the vault for a patio, put the ramp down and drive two rides inside!" },
  { key: "silverstream", kind: "trailer", label: "Silver Streak Trailer", price: 70000, emoji: "✨", color: "#c9ced3", blurb: "A shiny riveted silver trailer, round like a jelly bean. Classic road-trip style." },
  { key: "popup", kind: "trailer", label: "Pop-Up Camper", price: 15000, emoji: "⛺", color: "#e7e2d6", blurb: "Small on the road. At camp the roof cranks up and canvas beds fold out." },
  { key: "teardrop", kind: "trailer", label: "Teardrop Trailer", price: 12000, emoji: "\u{1F4A7}", color: "#3c7fb0", blurb: "A tiny camper shaped like a teardrop, with a camp kitchen under the back hatch." },
  { key: "tentroof", kind: "trailer", label: "Rooftop Tent Trailer", price: 6500, emoji: "\u{1F6D6}", color: "#55603f", blurb: "An off-road mini trailer with a tent that unfolds on top. Climb the ladder to bed!" },
  { key: "tentdome", kind: "trailer", label: "Dome Tent", price: 300, emoji: "⛺", color: "#2f7a3e", blurb: "A two-person dome tent with a rain fly. Pitched for you at your campsite." },
  { key: "tentcabin", kind: "trailer", label: "Cabin Tent", price: 650, emoji: "\u{1F3D5}️", color: "#c7a76b", blurb: "Tall canvas walls you can stand up in, with a front porch flap." },
  { key: "tentfamily", kind: "trailer", label: "Big Family Tent", price: 1200, emoji: "\u{1F3D5}️", color: "#2f5f9c", blurb: "Three rooms and a screen porch. Room for the whole family and the dog." },
];

/** Real-ish size of each towed camper or tent, meters: box length, width, height. */
export const RV_TRAILER_SPECS: Record<string, { length: number; width: number; height: number }> = {
  fifthwheel: { length: 9.6, width: 2.5, height: 3.85 },
  // A 46-foot fifth-wheel toy hauler with a two-ride garage (lib/toyHauler.ts).
  toyhauler: { length: 14, width: 2.5, height: 4.0 },
  silverstream: { length: 6.9, width: 2.4, height: 2.9 },
  popup: { length: 4.3, width: 2.1, height: 2.4 },
  teardrop: { length: 3.3, width: 1.65, height: 1.55 },
  tentroof: { length: 3.2, width: 1.75, height: 2.35 },
  tentdome: { length: 2.9, width: 2.9, height: 1.5 },
  tentcabin: { length: 4.3, width: 3.1, height: 2.15 },
  tentfamily: { length: 5.6, width: 4.2, height: 2.3 },
};

// ---------------------------------------------------------------------------
// Renting.
// ---------------------------------------------------------------------------

/** Day choices on the rent card. */
export const RENT_DAYS = [1, 2, 3, 5, 7] as const;
/** A rental goes back to RV Town at this hour on its last day. */
export const RENTAL_END_HOUR = 7;
/** From this hour the evening before, RV Town reminds you it is due back. */
export const RENTAL_WARN_HOUR = 18;
/** Rent costs about 5 percent of the price a day, never under $100. */
export function rentPerDay(price: number): number {
  return Math.max(100, Math.round((price * 0.05) / 10) * 10);
}
export function rentTotal(price: number, days: number): number {
  return rentPerDay(price) * Math.max(1, Math.floor(days));
}
/**
 * Rented today for `days` days: it is yours until the morning of
 * day + days (one day means "until tomorrow morning").
 */
export function rentalEndDay(today: number, days: number): number {
  return today + Math.max(1, Math.floor(days));
}
/** True once the game clock has passed the end of a rental. */
export function rentalOver(until: number, day: number, clock: number): boolean {
  return day > until || (day === until && clock >= RENTAL_END_HOUR);
}
/** True the evening before a rental ends (time to say so). */
export function rentalEndsTomorrow(until: number, day: number, clock: number): boolean {
  return day === until - 1 && clock >= RENTAL_WARN_HOUR;
}

// ---------------------------------------------------------------------------
// Where things stand.
// ---------------------------------------------------------------------------

/**
 * The sales office: middle and size on the ground (width across x, depth
 * along z), and its door on the west side, facing the lot.
 */
export const RV_TOWN_OFFICE = { x: -1013, z: -633, width: 5, depth: 12 } as const;
export const RV_TOWN_DOOR = { x: RV_TOWN_OFFICE.x - RV_TOWN_OFFICE.width / 2 - 1.5, z: RV_TOWN_OFFICE.z } as const;
/** The tall RV TOWN sign by the corner of the lot. */
export const RV_TOWN_SIGN = { x: -1006, z: -617 } as const;
/** The whole RV Town footprint, for keeping trees, trails and signs off it. */
export const RV_TOWN_AREA = { minX: -1058, maxX: -1001, minZ: -653, maxZ: -612 } as const;

export type RvSpot = { x: number; z: number; heading: number; n: number };

/** The "(...)" after "back on the morning of day N", from the days left. */
export function rentalCountdown(daysLeft: number): string {
  if (daysLeft <= 0) return " (today!)";
  if (daysLeft === 1) return " (tomorrow!)";
  return ` (${daysLeft} days)`;
}

/** The lineup row: one show unit per slot, noses facing the lane (south). */
export const RV_LINEUP: readonly RvSpot[] = ["classa", "rv", "classb", "fifthwheel", "toyhauler", "silverstream", "popup", "teardrop", "tentroof"].map(
  (_, i) => ({ x: -1052 + i * 4.7, z: -620, heading: Math.PI, n: i + 1 }),
);
/** Which item stands in each lineup slot (same order as RV_LINEUP). */
export const RV_LINEUP_KEYS = ["classa", "rv", "classb", "fifthwheel", "toyhauler", "silverstream", "popup", "teardrop", "tentroof"] as const;
/** The tents pitched out front of the office, on show. */
export const RV_TENT_SHOW: readonly (RvSpot & { key: string })[] = [
  { key: "tentdome", x: -1015, z: -644, heading: Math.PI, n: 1 },
  { key: "tentcabin", x: -1009, z: -645, heading: Math.PI, n: 2 },
  { key: "tentfamily", x: -1015, z: -650.5, heading: 0, n: 3 },
];

/**
 * The campsites: numbered pull-in spots along the south side, noses north
 * to the lane. A bought or rented ride parks in the first free one.
 * 8 m apart, so a big rig's patio awning and the next one's slide-side
 * awning (lib/rvExtras.ts) both fit out all the way without meeting.
 */
export const RV_CAMPSITE_SPACING = 8;
export const RV_CAMPSITES: readonly RvSpot[] = Array.from({ length: 5 }, (_, i) => ({
  x: -1053 + i * RV_CAMPSITE_SPACING,
  z: -644.5,
  heading: 0,
  n: i + 1,
}));
/** When every campsite is taken: room along the lane by the lot. */
export const RV_OVERFLOW: readonly RvSpot[] = Array.from({ length: 3 }, (_, i) => ({
  x: -1052 + i * 12.5,
  z: -632,
  heading: Math.PI / 2,
  n: 6 + i,
}));
