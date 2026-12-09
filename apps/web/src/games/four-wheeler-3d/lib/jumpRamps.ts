import { corridorLocal, inPark, LAUNCH } from "./stuntPark";

/**
 * The wooden jump ramps scattered over the countryside (drawn by
 * components/Activities.tsx). A golden-angle spiral, so they spread out
 * evenly. Kept here so places that need clear ground (the Tesla Speed Strip,
 * the stunt ramp, the little Bucky's) can test that they miss every one.
 */
export const JUMP_RAMPS = Array.from({ length: 84 }, (_, i) => {
  const angle = i * 2.3999632297,
    radius = 490 + (i % 13) * 110;
  return {
    x: Math.sin(angle) * radius,
    z: Math.cos(angle) * radius,
    heading: angle + Math.PI / 2,
  };
})
  // None inside Hank's Stunt Park or on the Long Launch: there a lone ramp
  // sat in a run-out, and a ride landing off the Mega Ramp hit its back.
  .filter((r) => {
    if (inPark(r.x, r.z, 12)) return false;
    const l = corridorLocal(LAUNCH, r.x, r.z);
    return !(Math.abs(l.o) <= LAUNCH.half + 12 && l.d >= -12 && l.d <= LAUNCH.length + 12);
  });

/** A ramp is 5 m wide and 10 m long: this reaches past its corners. */
export const JUMP_RAMP_REACH = 6;
