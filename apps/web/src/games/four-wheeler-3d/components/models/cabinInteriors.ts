/**
 * Real car interiors, seen through the glass and from Rider Eyes.
 *
 * Hank: "focus on the interior of stuff a ton... make those realistic too."
 * One builder lays out a cabin from a few measurements: a dash with a
 * gauge hood, two round dials and the center screen, vents, the steering
 * column (the wheel itself turns, People.tsx SteeringWheel), the center
 * console with cupholders and the shifter, bucket seats with bolsters,
 * stitched seams and headrests on posts, a rear bench, door cards with the
 * pull handle, armrest, window switches and a speaker, pedals, floor mats,
 * sun visors, the dome light and the rear-view mirror.
 *
 * Close-up builds only (detailLevel 2): a parked ride gets just the seats
 * and a dash slab, a far one none of it.
 */
import { bar, rounded, type Point } from "./modelGeometry";
import { lathe } from "./shapes";
import type { MeterKit } from "./carBodies";
import { detailLevel, place, plate } from "./realBody";

export type CabinSpec = {
  /** Floor and cushion-top heights, meters in body space. */
  floorY: number;
  seatY: number;
  /** Driver's seat center (x > 0 is the driver's side, US left). */
  seatX: number;
  /** Front cushion center z, and the dash's rear face z. */
  seatZ: number;
  dashZ: number;
  /** Top of the dash pad. */
  dashY: number;
  /** Half width inside the doors. */
  innerX: number;
  /** Front door card span along z, and the rear door's when there is one. */
  frontDoor: [number, number];
  rearDoor?: [number, number];
  /** Rear seat: cushion center z (a bench across), none for two-seaters. */
  rearSeatZ?: number;
  /** Center console: a big truck console, a sports tunnel, or none. */
  console: "truck" | "sport" | "none";
  /** Steering wheel radius and tip (People.tsx SteeringWheel draws it). */
  wheelRadius: number;
  wheelTilt: number;
  /** Driver's back recline, and how high the seat is over the floor. */
  lean?: number;
  /** Roof inside height (visors, dome light), when there is a roof. */
  roofY?: number;
  /** Windshield top z, for the mirror and visors. */
  roofFrontZ?: number;
  /** Seat width (buckets). */
  seatWidth?: number;
};

/** A bucket seat: cushion, bolstered back, stitched seams, headrest on posts. */
function bucket(k: MeterKit, x: number, y: number, z: number, w: number, fine: boolean, recline = -0.18) {
  const back = Math.sin(-recline);
  k.add("seat", rounded([w, 0.13, 0.52], [x, y - 0.065, z], 0.05, [0, 0, 0], 1));
  k.add("seat", rounded([w, 0.66, 0.14], [x, y + 0.3, z - 0.27 - back * 0.3], 0.06, [recline, 0, 0], 1));
  if (!fine) return;
  // Side bolsters on cushion and back.
  for (const s of [-1, 1]) {
    k.add("seat", rounded([0.08, 0.09, 0.48], [x + s * (w / 2 - 0.04), y + 0.01, z], 0.035));
    k.add("seat", rounded([0.08, 0.56, 0.1], [x + s * (w / 2 - 0.04), y + 0.3, z - 0.22 - back * 0.3], 0.035, [recline, 0, 0]));
  }
  // Stitched seams: a groove down the middle panels.
  for (const dx of [-w * 0.18, w * 0.18]) {
    k.box("gap", [0.006, 0.004, 0.44], [x + dx, y + 0.002, z], 0.001);
    k.box("gap", [0.006, 0.5, 0.004], [x + dx, y + 0.32, z - 0.2 - back * 0.3], 0.001, [recline, 0, 0]);
  }
  // Headrest on two chrome posts.
  // Headrests follow the recline, so a laid-back sports seat stays under the roof.
  const hy = y + 0.72 * Math.cos(recline),
    hz = z - 0.34 - back * 0.7;
  for (const dx of [-0.07, 0.07]) k.tube("chrome", [x + dx, hy - 0.12, hz + 0.02], [x + dx, hy - 0.03, hz], 0.007);
  k.add("seat", rounded([0.28, 0.17, 0.1], [x, hy + 0.05, hz], 0.045, [recline * 0.5, 0, 0], 2));
}

/** Lay out a whole cabin. Registers the driver's seat on the kit. */
export function carCabin(k: MeterKit, c: CabinSpec) {
  const lod = detailLevel();
  const fine = lod >= 2;
  const sw = c.seatWidth ?? 0.54;
  // Seats are always there (they show through the glass from far away).
  k.sides((s) => bucket(k, s * c.seatX, c.seatY, c.seatZ, sw, fine, Math.max(-0.75, c.lean ?? -0.18)));
  if (c.rearSeatZ !== undefined) {
    const bw = c.innerX * 2 - 0.1;
    k.add("seat", rounded([bw, 0.13, 0.5], [0, c.seatY - 0.065, c.rearSeatZ], 0.05, [0, 0, 0], 1));
    k.add("seat", rounded([bw, 0.62, 0.14], [0, c.seatY + 0.3, c.rearSeatZ - 0.28], 0.06, [-0.12, 0, 0], 1));
    if (fine)
      for (const x of [-bw / 3, 0, bw / 3]) {
        k.box("gap", [0.006, 0.004, 0.42], [x - bw / 6, c.seatY + 0.002, c.rearSeatZ], 0.001);
        k.add("seat", rounded([0.26, 0.15, 0.09], [x, c.seatY + 0.74, c.rearSeatZ - 0.36], 0.04));
      }
  }
  // Dash: a deep padded slab across the cabin.
  const dashDepth = 0.42;
  k.add("cabin", rounded([c.innerX * 2, 0.26, dashDepth], [0, c.dashY - 0.13, c.dashZ + dashDepth / 2], 0.06, [0, 0, 0], 1));
  k.driverSeat({
    pelvis: [c.seatX, c.seatY + 0.07, c.seatZ - 0.06],
    wheel: [c.seatX, c.dashY - 0.06, c.dashZ - 0.2],
    tilt: c.wheelTilt,
    radius: c.wheelRadius,
    lean: c.lean ?? -0.18,
    floorDrop: c.seatY - c.floorY,
  });
  if (!fine) return;
  // Floor carpet and rubber mats.
  k.box("cabin", [c.innerX * 2, 0.03, c.dashZ - (c.rearSeatZ ?? c.seatZ) + 0.6], [0, c.floorY, (c.dashZ + (c.rearSeatZ ?? c.seatZ) - 0.4) / 2], 0.01);
  k.sides((s) => k.box("rubber", [0.46, 0.012, 0.5], [s * c.seatX, c.floorY + 0.02, c.seatZ + 0.45], 0.02));
  const rz = c.rearSeatZ;
  if (rz !== undefined) k.sides((s) => k.box("rubber", [0.5, 0.012, 0.4], [s * c.seatX, c.floorY + 0.02, rz + 0.42], 0.02));
  // Gauge hood over two round dials and the info screen between them.
  const gx = c.seatX,
    gz = c.dashZ - 0.005,
    gy = c.dashY - 0.08;
  k.add("cabin", rounded([0.44, 0.08, 0.16], [gx, c.dashY + 0.02, c.dashZ + 0.04], 0.035, [0.15, 0, 0], 2));
  k.add("gloss", place(plate(0.4, 0.14, 0.01, 0.02), [gx, gy, gz], [Math.PI, 0.2, 0]));
  for (const dx of [-0.11, 0.11]) {
    k.add("chrome", lathe([[0.052, 0], [0.056, -0.008], [0.05, -0.012]], [gx + dx, gy, gz - 0.006], "z", 20));
    k.add("trim", place(plate(0.006, 0.04, 0.002, 0.002), [gx + dx, gy + 0.01, gz - 0.012], [Math.PI, 0, 0.6]));
  }
  k.add("lens", place(plate(0.09, 0.07, 0.004, 0.004), [gx, gy, gz - 0.012], [Math.PI, 0, 0]));
  // Steering column shroud from the dash to the wheel.
  k.add("cabin", bar([gx, c.dashY - 0.16, c.dashZ + 0.02], [gx, c.dashY - 0.1, c.dashZ - 0.14], 0.05, 0.04));
  // Center stack: the big touch screen and the climate panel below it.
  k.add("gloss", place(plate(0.3, 0.2, 0.012, 0.015), [0, c.dashY - 0.08, c.dashZ - 0.01], [Math.PI + 0.12, 0, 0]));
  k.add("trim", place(plate(0.26, 0.004, 0.002, 0.001), [0, c.dashY - 0.185, c.dashZ - 0.02], [Math.PI, 0, 0]));
  for (let i = 0; i < 3; i++)
    k.add("chrome", lathe([[0.02, 0], [0.02, -0.02], [0.016, -0.024]], [-0.08 + i * 0.08, c.dashY - 0.23, c.dashZ - 0.012], "z", 12));
  // Air vents: two in the middle, one at each end.
  for (const x of [-0.12, 0.12, -(c.innerX - 0.14), c.innerX - 0.14]) {
    k.add("gap", place(plate(0.12, 0.05, 0.01, 0.008), [x, c.dashY - 0.03, c.dashZ - 0.004], [Math.PI, 0, 0]));
    for (let i = 0; i < 3; i++) k.add("cabin", place(plate(0.11, 0.006, 0.012, 0.002), [x, c.dashY - 0.045 + i * 0.015, c.dashZ - 0.008], [Math.PI, 0, 0]));
  }
  // Glovebox seam on the passenger side.
  k.add("gap", place(plate(0.36, 0.004, 0.002, 0.001), [-c.seatX, c.dashY - 0.16, c.dashZ - 0.004], [Math.PI, 0, 0]));
  // Pedals under the dash: brake and gas.
  for (const [dx, w, h] of [
    [0.06, 0.09, 0.07],
    [-0.1, 0.05, 0.11],
  ] as const) {
    const p: Point = [c.seatX + dx - 0.03, c.floorY + 0.14, c.dashZ + 0.12];
    k.add("rubber", rounded([w, h, 0.015], p, 0.006, [0.5, 0, 0]));
    k.tube("frame", [p[0], p[1] + h / 2, p[2]], [p[0], p[1] + 0.22, p[2] + 0.08], 0.008);
  }
  // Center console.
  if (c.console === "truck") {
    const z0 = c.dashZ + 0.05,
      z1 = c.seatZ - 0.35;
    k.add("cabin", rounded([0.34, c.seatY - c.floorY + 0.1, z0 - z1], [0, (c.seatY + c.floorY) / 2 + 0.05, (z0 + z1) / 2], 0.05, [0, 0, 0], 2));
    k.add("seat", rounded([0.32, 0.07, 0.4], [0, c.seatY + 0.14, c.seatZ - 0.12], 0.03, [0, 0, 0], 2));
    for (const dx of [-0.07, 0.07]) k.add("gap", lathe([[0.04, 0], [0.04, -0.08]], [dx, c.seatY + 0.105, c.seatZ + 0.22], "y", 14));
    // The shifter.
    k.tube("chrome", [0, c.seatY + 0.1, c.seatZ + 0.42], [0, c.seatY + 0.22, c.seatZ + 0.4], 0.012);
    k.add("gloss", rounded([0.07, 0.1, 0.05], [0, c.seatY + 0.26, c.seatZ + 0.4], 0.02));
  } else if (c.console === "sport") {
    const z0 = c.dashZ + 0.05,
      z1 = c.seatZ - 0.25;
    k.add("cabin", rounded([0.26, 0.2, z0 - z1], [0, c.floorY + 0.12, (z0 + z1) / 2], 0.05, [0, 0, 0], 2));
    k.tube("chrome", [0, c.floorY + 0.22, c.seatZ + 0.35], [0, c.floorY + 0.36, c.seatZ + 0.32], 0.01);
    k.add("gloss", rounded([0.05, 0.06, 0.05], [0, c.floorY + 0.38, c.seatZ + 0.32], 0.02));
  }
  // Door cards: armrest, pull handle, window switches and a speaker.
  const doors = [c.frontDoor, ...(c.rearDoor ? [c.rearDoor] : [])];
  k.sides((s) => {
    for (const [z0, z1] of doors) {
      const zm = (z0 + z1) / 2;
      const x = s * (c.innerX + 0.01);
      k.add("cabin", rounded([0.05, 0.42, z1 - z0 - 0.06], [x, c.seatY + 0.05, zm], 0.02));
      k.add("seat", rounded([0.09, 0.05, (z1 - z0) * 0.5], [x - s * 0.06, c.seatY + 0.2, zm - (z1 - z0) * 0.08], 0.02));
      k.add("chrome", rounded([0.02, 0.03, 0.12], [x - s * 0.035, c.seatY + 0.33, zm + (z1 - z0) * 0.25], 0.01));
      k.add("gloss", rounded([0.06, 0.012, 0.14], [x - s * 0.06, c.seatY + 0.228, zm + (z1 - z0) * 0.12], 0.004));
      k.add("gap", lathe([[0.075, 0], [0.078, 0.006], [0, 0.006]], [x - s * 0.028, c.seatY - 0.08, zm + (z1 - z0) * 0.22], "x", 18).rotateZ(0));
    }
  });
  // Roof bits: visors, dome light, rear-view mirror.
  const roofY = c.roofY,
    roofZ = c.roofFrontZ;
  if (roofY !== undefined && roofZ !== undefined) {
    k.sides((s) => k.add("headliner", rounded([0.36, 0.025, 0.17], [s * c.seatX, roofY - 0.04, roofZ - 0.1], 0.01, [-0.15, 0, 0])));
    k.add("trim", rounded([0.16, 0.02, 0.08], [0, roofY - 0.035, roofZ - 0.25], 0.008));
    k.tube("cabin", [0, roofY - 0.03, roofZ - 0.06], [0, roofY - 0.1, roofZ - 0.08], 0.01);
    k.add("gloss", rounded([0.25, 0.07, 0.03], [0, roofY - 0.13, roofZ - 0.09], 0.02));
  }
}
