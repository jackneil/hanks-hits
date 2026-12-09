/**
 * Borrowed rides: scenery rides you climbed into (lib/sceneryRides.ts). Kept
 * in its own tiny module so the economy can check it without pulling in the
 * scenery helper (which depends on lib/transport.ts, which depends on the
 * economy).
 */
/** Fleet ids of borrowed scenery rides start with this. */
export const BORROWED_PREFIX = "borrowed-";
export function isBorrowedRide(fleetId: string): boolean {
  return fleetId.startsWith(BORROWED_PREFIX);
}
