/**
 * Keep the follow camera inside a room. Hank, in the yacht cabin: "I turn
 * to look a different way or move forward and move backwards, my screen
 * just goes completely white." The indoor camera orbits a few meters up and
 * back from you; with nothing to stop it, it rose through the ceiling and
 * looked down at the ceiling's white top. A room that registers its box
 * here (components/YachtInterior.tsx) always keeps the lens inside it.
 */

export type RoomBox = { minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number };

/** The room the camera must stay inside right now, in world meters (null outdoors). */
export const interiorCamera: { room: RoomBox | null } = { room: null };

/** How far the lens stays off every wall, the floor and the ceiling. */
export const ROOM_MARGIN = 0.35;

/** Pull a camera position back inside the room box (with a margin). Mutates and returns `p`. */
export function clampToRoom<T extends { x: number; y: number; z: number }>(p: T, room: RoomBox, margin = ROOM_MARGIN): T {
  p.x = Math.max(room.minX + margin, Math.min(room.maxX - margin, p.x));
  p.y = Math.max(room.minY + margin, Math.min(room.maxY - margin, p.y));
  p.z = Math.max(room.minZ + margin, Math.min(room.maxZ - margin, p.z));
  return p;
}
