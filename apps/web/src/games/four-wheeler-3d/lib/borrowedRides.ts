/**
 * Borrowed rides: scenery rides you climbed into (lib/sceneryRides.ts). Kept
 * in its own tiny module so the economy can check it without pulling in the
 * scenery helper (which depends on lib/transport.ts, which depends on the
 * economy).
 */
import { create } from "zustand";

/** Fleet ids of borrowed scenery rides start with this. */
export const BORROWED_PREFIX = "borrowed-";
export function isBorrowedRide(fleetId: string): boolean {
  return fleetId.startsWith(BORROWED_PREFIX);
}

// ---------------------------------------------------------------------------
// Multiplayer: driving another player's ride, and yours driven by a friend
// (components/multiplayer/SharedCars.tsx).
// ---------------------------------------------------------------------------

/**
 * Another player's ride you are driving joins your fleet under this prefix
 * for as long as you drive it (`mp-<owner>-<key>`), and leaves it when you
 * get out. It is never yours: no selling, painting, upgrades, repairs,
 * storing or fuel bought for it.
 */
export const VISITOR_PREFIX = "mp-";
export function isVisitorRide(fleetId: string): boolean {
  return fleetId.startsWith(VISITOR_PREFIX);
}
export const VISITOR_RIDE_HINT = "This is your friend's ride! Only they can change it. \u{1F60A}";

/**
 * Your own rides a friend is driving right now: drawn where they drive them
 * (not parked), and you can't get in until they stop or you take it back.
 * Session only, never in the save.
 */
export const useLentRidesStore = create<{ ids: Record<string, true> }>(() => ({ ids: {} }));
export const isLentRide = (fleetId: string) => Boolean(useLentRidesStore.getState().ids[fleetId]);
