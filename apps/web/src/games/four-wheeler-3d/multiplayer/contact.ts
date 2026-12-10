/**
 * Multiplayer contact guard. Another player's ride is moved by the network,
 * so physics treats it like a wall that moves: drive into it, or have it
 * drive into you, and the push is real. While one is close, components/
 * Vehicle.tsx applies the same anti-launch clamp it uses for towing rigs
 * (lib/driving.ts clampSpike): a one-step speed jump is thrown away, so
 * nobody is ever flung across the map.
 */
let nearUntil = 0;

/** Another player's body (or parked ride) is within reach this frame. */
export function markRemoteContact(now = performance.now()) {
  nearUntil = now + 250;
}

/** True while another player's body is close enough to touch you. */
export function remoteContactNear(now = performance.now()): boolean {
  return now < nearUntil;
}
