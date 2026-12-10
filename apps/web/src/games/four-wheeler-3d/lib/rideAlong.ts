/**
 * Multiplayer: riding along in a ride somebody else drives (a friend's car,
 * or yours while a friend drives it). components/multiplayer/SharedCars.tsx
 * moves this seat with the ride every frame; components/Player.tsx keeps you
 * in it (like the dock tram seat) and hides your standing body (you are drawn
 * sitting in the car instead). No physics of your own while you ride along.
 */
export const rideAlong = { active: false, x: 0, y: 0, z: 0, heading: 0 };
