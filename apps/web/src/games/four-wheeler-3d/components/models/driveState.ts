/**
 * What the player's ride is doing this frame, for the bits of the model that
 * move with it: the steering wheel and the bicycle cranks. Vehicle.tsx writes
 * it every frame; only one ride is driven at a time, so one shared object is
 * enough and nothing re-renders.
 */
export const driveState = {
  /** Front wheel steer angle in radians (positive turns toward +X). */
  steer: 0,
  /** How far the wheels have rolled, in radians. */
  spin: 0,
};
