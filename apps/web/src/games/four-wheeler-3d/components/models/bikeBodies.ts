/**
 * Bicycles and the motorcycle, built in meters around the real wheel mounts.
 *
 * The rider model was posed for a quad, so these frames are laid out around
 * where the rider's hips, hands and feet land: the saddle sits under the
 * hips and the bars under the hands. Bicycles get a proper diamond frame
 * (head tube, top and down tubes, seat tube, stays), a fork, cranks with a
 * chainring and chain, disc brakes and per-style bars. The motorcycle is a
 * KTM-style enduro (see buildMotorcycle).
 */
import * as THREE from "three";
import { lathe, roundLamp, roundLoft } from "./shapes";
import { MeterKit, wheelsOf, coilRings } from "./carBodies";
import type { Point } from "./modelGeometry";

/** Rider offset (meters, bike space) so they sit on the seat and hold the bars. */
export function bikeRiderOffset(id: string): Point {
  return id === "moto" ? [0, -0.22, 0.08] : [0, 0, 0];
}

/** Bottom bracket (crank axle) in bike space; the same on every bicycle. */
export function bottomBracket(id: string): Point {
  return [0, wheelsOf(id === "bike" ? "bike" : id).ground + 0.32, -0.08];
}
export const CRANK_LENGTH = 0.17;
/** Crank angle the parked bike shows (radians from straight up, toward +Z). */
export const CRANK_REST = 0.4;

/** Pedal centers for a crank angle, left (-X) then right (+X), in bike space. */
export function pedalPoints(id: string, angle: number): [Point, Point] {
  const bb = bottomBracket(id);
  // The Sur-Ron has no pedals: both feet rest on the footpegs.
  if (id === "supere") return [SURRON_PEG(-1, bb), SURRON_PEG(1, bb)];
  const at = (s: number, a: number): Point => [s * 0.17, bb[1] + Math.cos(a) * CRANK_LENGTH, bb[2] + Math.sin(a) * CRANK_LENGTH];
  return [at(-1, angle + Math.PI), at(1, angle)];
}

/** A Sur-Ron footpeg, a little ahead of where a bicycle's crank would be. */
const SURRON_PEG = (s: number, bb: Point): Point => [s * 0.2, bb[1] - 0.04, bb[2] + 0.02];

/** Bikes with pedals and a crank that turns; the Sur-Ron has neither. */
export function hasCrank(id: string) {
  return id !== "supere";
}

/**
 * Crank arms and pedals around the bottom bracket (origin at the axle), at
 * CRANK_REST, so a group at bottomBracket() can spin them with rotation.x.
 */
export function crankParts(k: MeterKit) {
  for (const [s, a] of [
    [1, CRANK_REST],
    [-1, CRANK_REST + Math.PI],
  ] as const) {
    const pedal: Point = [s * 0.12, Math.cos(a) * CRANK_LENGTH, Math.sin(a) * CRANK_LENGTH];
    k.tube("metal", [s * 0.06, 0, 0], pedal, 0.012);
    k.box("dark", [0.09, 0.02, 0.07], [s * 0.17, pedal[1], pedal[2]], 0.006);
  }
}

/** Where a cyclist sits and holds on, in bike space. */
export function cyclistPoints(id: string) {
  const road = id === "road",
    cruiser = id === "cruiser" || id === "ebike";
  const lean = road ? 0.72 : cruiser ? 0.22 : id === "bmx" || id === "kids" ? 0.5 : 0.45;
  return {
    pelvis: [0, 0.4, -0.27] as Point,
    lean,
    grips: [
      road ? [-0.36, 0.585, 0.17] : [-0.405, 0.59, 0.16],
      road ? [0.36, 0.585, 0.17] : [0.405, 0.59, 0.16],
    ] as [Point, Point],
  };
}

export function buildBicycle(k: MeterKit, id: string) {
  if (id === "supere") return buildSurRon(k);
  const w = wheelsOf(id === "bike" ? "bike" : id);
  const g = w.ground;
  const road = id === "road",
    cruiser = id === "cruiser" || id === "ebike",
    bmx = id === "bmx" || id === "kids",
    electric = ["ebike", "emtb", "supere"].includes(id),
    mtb = id === "mtb" || id === "emtb" || id === "supere";
  const rear: Point = [0, w.y, w.rz],
    front: Point = [0, w.y, w.fz];
  const bb: Point = [0, g + 0.32, -0.08];
  const seat: Point = [0, bmx ? 0.02 : 0.14, -0.22];
  const headTop: Point = [0, cruiser ? 0.22 : 0.2, w.fz - 0.36];
  const headBot: Point = [0, cruiser ? 0.02 : 0.03, w.fz - 0.3];
  const tube = road ? 0.02 : electric ? 0.032 : 0.026;
  // Diamond frame (a step-through on the cruisers).
  k.tube("paint", bb, seat, tube);
  k.tube("paint", bb, headBot, electric ? 0.045 : tube * 1.2);
  if (cruiser) k.tube("paint", [0, -0.15, -0.12], headTop, tube);
  else k.tube("paint", seat, headTop, tube);
  k.tube("paint", headBot, headTop, 0.032);
  k.sides((s) => {
    k.tube("paint", [s * 0.03, bb[1], bb[2]], [s * 0.065, rear[1], rear[2]], 0.014);
    k.tube("paint", [s * 0.02, seat[1] - 0.02, seat[2]], [s * 0.065, rear[1], rear[2]], 0.012);
    // Fork legs, suspension lowers on the mountain bikes.
    k.tube(mtb ? "metal" : "paint", [s * 0.05, headBot[1], headBot[2]], [s * 0.06, front[1], front[2]], mtb ? 0.02 : 0.014);
    if (mtb) k.tube("dark", [s * 0.05, headBot[1], headBot[2]], [s * 0.055, headBot[1] - 0.2, headBot[2] + 0.12], 0.024);
    // Disc brake rotors.
    k.add("metal", lathe([[0.08, -0.002], [0.08, 0.002]], [s * 0.075, w.y, s > 0 ? front[2] : rear[2]], "x", 20));
  });
  // Fork crown, hubs.
  k.box("paint", [0.13, 0.04, 0.05], [0, headBot[1] - 0.01, headBot[2]], 0.012);
  for (const z of [w.fz, w.rz]) k.tube("metal", [-0.07, w.y, z], [0.07, w.y, z], 0.022);
  if (electric) {
    k.box("dark", [0.09, 0.09, 0.42], [0, -0.22, w.fz * 0.2 - 0.05], 0.03, [-0.75, 0, 0]);
    k.add("dark", lathe([[0.08, -0.04], [0.09, 0], [0.08, 0.04]], [0, w.y, w.rz], "x", 18));
  }
  // Seatpost and saddle under the rider's hips.
  // The saddle top (0.29) is where the cyclist's seat rests (cyclistPoints).
  k.tube("metal", seat, [0, 0.25, -0.24], 0.014);
  k.add(
    "seat",
    roundLoft([
      [-0.37, 0.085, 0.235, 0.29, 0.03, 0.075],
      [-0.25, 0.07, 0.235, 0.29, 0.03, 0.06],
      [-0.08, 0.025, 0.245, 0.28, 0.012],
    ]),
  );
  // Stem and bars under the rider's hands.
  const bar: Point = [0, cruiser ? 0.56 : 0.55, 0.26];
  k.tube("metal", headTop, [0, headTop[1] + 0.06, headTop[2] - 0.01], 0.018);
  k.tube("metal", [0, headTop[1] + 0.06, headTop[2] - 0.01], bar, 0.02);
  k.sides((s) => {
    const grip: Point = [s * 0.36, 0.58, 0.17];
    k.tube("dark", bar, [s * 0.2, bar[1] + 0.01, 0.23], 0.012);
    k.tube("dark", [s * 0.2, bar[1] + 0.01, 0.23], grip, 0.012);
    if (road) {
      // Drop bars curl down and back from the hoods.
      k.tube("dark", grip, [s * 0.36, 0.48, 0.25], 0.012);
      k.tube("dark", [s * 0.36, 0.48, 0.25], [s * 0.36, 0.44, 0.16], 0.012);
    } else {
      k.tube("rubber", grip, [s * 0.44, 0.585, 0.15], 0.017);
    }
    // Brake levers.
    k.tube("metal", [s * 0.3, 0.6, 0.18], [s * 0.38, 0.59, 0.24], 0.006);
  });
  // Drivetrain: chainring, cranks and pedals, cassette, chain.
  k.add("metal", lathe([[0.1, -0.003], [0.1, 0.003], [0.02, 0.003]], [0.05, bb[1], bb[2]], "x", 28));
  k.add("metal", lathe([[0.045, -0.015], [0.045, 0.015]], [0.065, w.y, w.rz], "x", 16));
  // The crank arms and pedals turn, so they are drawn on their own (crankParts).
  k.tube("dark", [0.055, bb[1] + 0.1, bb[2]], [0.065, w.y + 0.045, w.rz], 0.005);
  k.tube("dark", [0.055, bb[1] - 0.1, bb[2]], [0.065, w.y - 0.045, w.rz], 0.005);
  if (bmx)
    for (const z of [w.fz, w.rz]) k.tube("metal", [-0.16, w.y, z], [0.16, w.y, z], 0.016);
  if (cruiser) {
    // Rear rack and fenders.
    k.box("metal", [0.16, 0.015, 0.36], [0, w.y + w.r + 0.12, w.rz + 0.08], 0.005);
    k.sides((s) => k.tube("metal", [s * 0.07, w.y + w.r + 0.12, w.rz + 0.1], [s * 0.065, w.y, w.rz], 0.008));
    for (const z of [w.fz, w.rz])
      k.add(
        "paint",
        new THREE.TorusGeometry(w.r + 0.05, 0.03, 4, 18, Math.PI * 0.6)
          .rotateY(Math.PI / 2)
          .rotateX(z > 0 ? -0.1 : 0.9)
          .scale(1.6, 1, 1)
          .translate(0, w.y, z)
          .toNonIndexed(),
      );
  }
  // Rear derailleur hanging under the cassette, cables along the down tube,
  // brake calipers on the rotors, a bottle cage, a kickstand on the
  // around-town bikes.
  if (!bmx) {
    k.box("dark", [0.025, 0.06, 0.05], [0.075, w.y - 0.06, w.rz - 0.01], 0.01);
    k.box("metal", [0.015, 0.12, 0.045], [0.08, w.y - 0.15, w.rz + 0.01], 0.008, [0.25, 0, 0]);
    k.tube("dark", [0.03, headTop[1] - 0.02, headTop[2]], [0.02, bb[1] + 0.03, bb[2] + 0.05], 0.004);
    k.tube("dark", [0.02, bb[1] - 0.02, bb[2] - 0.03], [0.07, w.y - 0.04, w.rz + 0.05], 0.004);
    k.box("dark", [0.035, 0.05, 0.08], [-0.08, w.y + 0.08, w.rz + 0.05], 0.012);
    k.box("dark", [0.035, 0.05, 0.08], [0.08, w.y + 0.08, w.fz - 0.05], 0.012);
    if (!cruiser) {
      const mid: Point = [0, bb[1] + (headBot[1] - bb[1]) * 0.45, bb[2] + (headBot[2] - bb[2]) * 0.45];
      // The bottle lies along the down tube, on top of it.
      const tilt = Math.atan2(headBot[1] - bb[1], headBot[2] - bb[2]);
      k.add("dark", lathe([[0.034, -0.1], [0.036, 0.1], [0.012, 0.12]], [0, 0, 0], "z", 10).rotateX(-tilt).translate(0, mid[1] + 0.05 * Math.cos(tilt), mid[2] - 0.05 * Math.sin(tilt)));
    }
  }
  if (cruiser || id === "bike") k.tube("dark", [-0.05, bb[1], bb[2] - 0.05], [-0.12, g + 0.01, bb[2] - 0.22], 0.01);
  // Lights: a small front lamp and a red rear reflector.
  const l = roundLamp(0.025, [0, headTop[1] - 0.05, headTop[2] + 0.06]);
  k.add("chrome", l.bezel);
  k.add("lamp", l.lens);
  k.box("red", [0.04, 0.03, 0.01], [0, 0.22, -0.4], 0.005);
}

/**
 * Sur-Ron Light Bee X: an electric dirt bike, not a pedal bike. A silver
 * forged frame wrapped round the black battery case, the motor down by the
 * swingarm pivot with a chain to the rear wheel, an upside-down fork, a
 * long flat seat, fenders and a headlamp mask, footpegs where a bicycle's
 * cranks would be, and wide moto bars with the display. Laid out on the
 * same saddle, bar and peg points the cyclist is posed to.
 */
function buildSurRon(k: MeterKit) {
  const w = wheelsOf("supere");
  const g = w.ground;
  const bb: Point = [0, g + 0.32, -0.08];
  const headTop: Point = [0, 0.24, w.fz - 0.34];
  const headBot: Point = [0, 0.04, w.fz - 0.28];
  const pivot: Point = [0, g + 0.36, -0.3];
  // Frame spars from the head tube round the battery to the pivot.
  k.tube("alloy", headBot, headTop, 0.035);
  k.sides((s) => {
    k.tube("alloy", [s * 0.06, headTop[1] - 0.04, headTop[2] - 0.03], [s * 0.1, 0.17, -0.2], 0.03);
    k.tube("alloy", [s * 0.1, 0.17, -0.2], [s * 0.09, pivot[1], pivot[2]], 0.03);
    k.tube("alloy", [s * 0.05, headBot[1], headBot[2]], [s * 0.09, g + 0.3, 0.05], 0.026);
    k.tube("alloy", [s * 0.09, g + 0.3, 0.05], [s * 0.09, pivot[1], pivot[2]], 0.026);
    k.tube("dark", [s * 0.07, 0.17, -0.2], [s * 0.06, 0.2, -0.72], 0.014);
    // Swingarm, upside-down fork, footpegs.
    k.tube("alloy", [s * 0.09, pivot[1], pivot[2]], [s * 0.08, w.y, w.rz], 0.024);
    k.tube("dark", [s * 0.075, headTop[1] + 0.04, headTop[2] - 0.01], [s * 0.08, w.y + 0.25, w.fz - 0.1], 0.028);
    k.tube("chrome", [s * 0.08, w.y + 0.26, w.fz - 0.1], [s * 0.082, w.y, w.fz], 0.019);
    k.box("metal", [0.1, 0.025, 0.06], SURRON_PEG(s, bb), 0.008);
    k.add("metal", lathe([[0.06, -0.003], [s < 0 ? 0.11 : 0.1, -0.003], [s < 0 ? 0.11 : 0.1, 0.003], [0.06, 0.003]], [s * 0.075, w.y, s < 0 ? w.fz : w.rz], "x", 16));
    // Wide moto bars, grips, levers, hand guards.
    k.tube("dark", [0, 0.56, 0.2], [s * 0.2, 0.575, 0.18], 0.013);
    k.tube("dark", [s * 0.2, 0.575, 0.18], [s * 0.36, 0.59, 0.16], 0.013);
    k.tube("rubber", [s * 0.36, 0.59, 0.16], [s * 0.45, 0.59, 0.15], 0.018);
    k.tube("metal", [s * 0.3, 0.61, 0.17], [s * 0.4, 0.6, 0.23], 0.006);
  });
  k.box("alloy", [0.2, 0.035, 0.07], [0, headTop[1] + 0.03, headTop[2]], 0.012);
  k.box("alloy", [0.2, 0.035, 0.07], [0, headBot[1] - 0.02, headBot[2] + 0.02], 0.012);
  k.tube("metal", [0, headTop[1] + 0.05, headTop[2]], [0, 0.56, 0.2], 0.018);
  k.box("gloss", [0.09, 0.06, 0.02], [0, 0.6, 0.17], 0.01, [-0.5, 0, 0]);
  // Battery case filling the frame, with the paint on its side covers.
  k.add("dark", roundLoft([[-0.24, 0.085, g + 0.4, 0.15, 0.03], [0.02, 0.085, g + 0.34, 0.12, 0.03], [headBot[2] - 0.02, 0.07, 0.0, 0.1, 0.03]]));
  k.sides((s) => k.add("paint", roundLoft([[-0.2, 0.012, g + 0.46, 0.14, 0.01], [0.0, 0.012, g + 0.4, 0.11, 0.01], [headBot[2] - 0.06, 0.012, 0.03, 0.08, 0.01]], 2, s * 0.095)));
  // Motor under the battery by the pivot, chain to the rear sprocket.
  k.add("metal", lathe([[0.08, -0.07], [0.085, 0.06], [0.04, 0.075]], [0.0, g + 0.3, -0.18], "x", 16));
  k.add("dark", lathe([[0.04, 0.0], [0.04, 0.02]], [0.08, g + 0.3, -0.18], "x", 10));
  k.add("metal", lathe([[0.09, -0.004], [0.09, 0.004]], [0.09, w.y, w.rz], "x", 20));
  k.tube("dark", [0.09, g + 0.34, -0.18], [0.09, w.y + 0.08, w.rz], 0.007);
  k.tube("dark", [0.09, g + 0.26, -0.18], [0.09, w.y - 0.08, w.rz], 0.007);
  // Rear shock with a red spring.
  k.tube("metal", [0, 0.16, -0.26], [0, g + 0.42, -0.5], 0.018);
  k.add("red", ...coilRings([0, 0.14, -0.27], [0, g + 0.46, -0.47], 0.036, 7));
  // Long flat seat, rear fender with the tail light, front fender, lamp mask.
  k.add("seat", roundLoft([[-0.72, 0.07, 0.22, 0.28, 0.03, 0.06], [-0.35, 0.12, 0.2, 0.29, 0.04, 0.1], [0.0, 0.11, 0.17, 0.28, 0.04, 0.09], [0.1, 0.08, 0.17, 0.25, 0.03]]));
  k.add("paint", roundLoft([[-0.98, 0.03, 0.27, 0.29, 0.01], [-0.72, 0.09, 0.2, 0.24, 0.02], [-0.45, 0.1, 0.17, 0.2, 0.02]]));
  k.box("red", [0.07, 0.03, 0.02], [0, 0.26, -0.97], 0.008);
  k.add("paint", roundLoft([[w.fz - 0.3, 0.05, headBot[1] - 0.05, headBot[1] - 0.02, 0.02], [w.fz - 0.05, 0.08, headBot[1] - 0.07, headBot[1] - 0.03, 0.03], [w.fz + 0.3, 0.03, headBot[1] - 0.2, headBot[1] - 0.18, 0.01]]));
  k.add("dark", roundLoft([[headTop[2] + 0.08, 0.1, 0.0, 0.3, 0.03, 0.08], [headTop[2] + 0.14, 0.09, 0.04, 0.26, 0.03, 0.06]], 2));
  const lamp = roundLamp(0.045, [0, 0.16, headTop[2] + 0.16]);
  k.add("chrome", lamp.bezel);
  k.add("lamp", lamp.lens);
}

/**
 * KTM 500 EXC-F enduro. Built in meters; the caller squeezes Z to the model
 * box. The frame and shock spring are always KTM orange ("flame"); the
 * paint color goes on the tank and shrouds. The rider's contact points stay where the rider was posed (seat at
 * about 0.95 m, pegs 0.4 m, grips 1.15 m), and around them: the painted
 * chrome-moly frame, radiator shrouds and radiators on both sides of the
 * liquid-cooled single (no cooling fins), an upside-down fork with chrome
 * stanchions and guards, a high front fender off the bottom clamp, the
 * angular headlamp mask with an LED lamp, white side number plates under a
 * long flat seat, a long upswept rear fender, the linkless rear shock with
 * its spring, skid plate, wavy brake rotors, hand guards, and the exhaust
 * header wrapping round to a silencer high on the right.
 */
export function buildMotorcycle(k: MeterKit) {
  const w = wheelsOf("moto");
  const g = w.ground;
  const up = (h: number) => g + h;
  const head: Point = [0, up(1.02), w.fz - 0.42];
  const pivot: Point = [0, up(0.48), -0.28];
  // Frame: twin spars from the steering head over the engine to the swingarm
  // pivot, a single downtube splitting into cradle rails, the subframe.
  k.tube("flame", [0, head[1] - 0.1, head[2] + 0.02], [0, up(0.5), 0.3], 0.024);
  k.sides((s) => {
    k.tube("flame", [s * 0.05, head[1] - 0.04, head[2] - 0.04], [s * 0.1, up(0.8), -0.14], 0.022);
    k.tube("flame", [s * 0.1, up(0.8), -0.14], [s * 0.09, pivot[1], pivot[2]], 0.022);
    k.tube("flame", [0, up(0.5), 0.3], [s * 0.07, up(0.3), 0.12], 0.018);
    k.tube("flame", [s * 0.07, up(0.3), 0.12], [s * 0.08, up(0.34), -0.24], 0.018);
    k.tube("dark", [s * 0.07, up(0.86), -0.2], [s * 0.065, up(0.9), -0.85], 0.014);
    k.tube("dark", [s * 0.08, up(0.55), -0.3], [s * 0.065, up(0.88), -0.65], 0.012);
    // Swingarm (cast alloy) to the rear axle, with the chain slider.
    k.tube("alloy", [s * 0.09, pivot[1], pivot[2]], [s * 0.08, w.y, w.rz], 0.026);
    k.box("dark", [0.02, 0.04, 0.35], [s * 0.1, pivot[1] + 0.02, pivot[2] - 0.2], 0.01, [0.2, 0, 0]);
    // Upside-down fork: fat outer tubes up top, chrome stanchions below,
    // plastic guards over them.
    k.tube("dark", [s * 0.08, head[1] + 0.07, head[2] - 0.02], [s * 0.084, up(0.7), w.fz - 0.12], 0.03);
    k.tube("chrome", [s * 0.084, up(0.72), w.fz - 0.12], [s * 0.086, w.y, w.fz], 0.021);
    k.box("dark", [0.03, 0.26, 0.05], [s * 0.098, w.y + 0.16, w.fz - 0.045], 0.012, [-0.3, 0, 0]);
    // Footpegs.
    k.box("metal", [0.11, 0.025, 0.06], [s * 0.17, up(0.4), -0.16], 0.008);
    // Radiators either side of the downtube, behind the shrouds.
    k.box("dark", [0.04, 0.22, 0.17], [s * 0.115, up(0.68), 0.2], 0.01, [-0.25, 0, 0]);
    for (let i = 0; i < 5; i++) k.box("metal", [0.005, 0.2, 0.012], [s * 0.138, up(0.68), 0.14 + i * 0.03], 0.002, [-0.25, 0, 0]);
    // Radiator shrouds: angular wings off the tank's front.
    const shroud = new THREE.Shape([
      new THREE.Vector2(0.38 - 0.06, up(0.98)),
      new THREE.Vector2(0.05, up(0.92)),
      new THREE.Vector2(0.02, up(0.66)),
      new THREE.Vector2(0.28, up(0.52)),
      new THREE.Vector2(0.4, up(0.74)),
    ]);
    const sh = new THREE.ExtrudeGeometry(shroud, { depth: 0.02, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 1 })
      .rotateY(-Math.PI / 2)
      .rotateY(s * 0.12)
      .translate(s * 0.15, 0, 0);
    k.add("paint", sh.toNonIndexed());
    sh.dispose();
    // White side number plates under the seat.
    k.add("trim", roundLoft([[-0.72, 0.02, up(0.74), up(0.92), 0.02], [-0.22, 0.02, up(0.62), up(0.9), 0.02]], 2, s * 0.14));
    // Hand guards wrapping the grips.
    k.tube("trim", [s * 0.28, up(1.16), head[2] - 0.12], [s * 0.44, up(1.2), head[2] - 0.08], 0.022);
    k.tube("trim", [s * 0.44, up(1.2), head[2] - 0.08], [s * 0.45, up(1.16), head[2] - 0.17], 0.018);
    // Wavy (petal) brake rotors: front on the left, rear on the right.
    const disc = lathe([[0.065, -0.003], [s < 0 ? 0.13 : 0.11, -0.003], [s < 0 ? 0.13 : 0.11, 0.003], [0.065, 0.003]], [0, 0, 0], "x", 14);
    const pos = disc.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i),
        z = pos.getZ(i),
        r = Math.hypot(y, z);
      if (r > 0.1) {
        const f = 1 + 0.06 * Math.cos(Math.atan2(y, z) * 7);
        pos.setY(i, y * f);
        pos.setZ(i, z * f);
      }
    }
    if (s < 0) k.add("metal", disc.translate(-0.065, w.y, w.fz));
    else k.add("metal", disc.translate(0.07, w.y, w.rz));
    k.box("dark", [0.03, 0.08, 0.06], s < 0 ? [-0.07, w.y + 0.11, w.fz - 0.06] : [0.075, w.y + 0.09, w.rz + 0.06], 0.01);
  });
  k.tube("flame", [0, head[1] + 0.04, head[2] + 0.01], [0, head[1] - 0.12, head[2] + 0.05], 0.035);
  // Triple clamps and the tapered bar on risers.
  k.box("alloy", [0.24, 0.035, 0.08], [0, head[1] + 0.07, head[2]], 0.012);
  k.box("alloy", [0.24, 0.035, 0.08], [0, head[1] - 0.14, head[2] + 0.04], 0.012);
  k.sides((s) => {
    k.tube("dark", [0, up(1.13), head[2] - 0.02], [s * 0.2, up(1.14), head[2] - 0.08], 0.013);
    k.tube("dark", [s * 0.2, up(1.14), head[2] - 0.08], [s * 0.32, up(1.15), head[2] - 0.13], 0.013);
    k.tube("rubber", [s * 0.32, up(1.15), head[2] - 0.13], [s * 0.42, up(1.15), head[2] - 0.15], 0.018);
    k.tube("metal", [s * 0.28, up(1.17), head[2] - 0.11], [s * 0.38, up(1.16), head[2] - 0.05], 0.007);
  });
  k.box("dark", [0.06, 0.05, 0.05], [0, up(1.13), head[2] - 0.04], 0.01);
  // Narrow tank between the shrouds, the long flat seat, the tail fender.
  k.add(
    "paint",
    roundLoft([
      [-0.14, 0.11, up(0.84), up(0.97), 0.05, 0.08],
      [0.1, 0.13, up(0.82), up(1.0), 0.06, 0.09],
      [head[2] - 0.08, 0.1, up(0.88), up(1.02), 0.05, 0.07],
    ]),
  );
  k.add(
    "seat",
    roundLoft([
      [-0.86, 0.06, up(0.92), up(0.97), 0.03, 0.05],
      [-0.45, 0.12, up(0.9), up(0.97), 0.05, 0.1],
      [-0.1, 0.12, up(0.9), up(0.99), 0.05, 0.1],
      [0.12, 0.1, up(0.95), up(1.02), 0.04, 0.08],
    ]),
  );
  k.add("trim", roundLoft([[-1.12, 0.03, up(1.0), up(1.02), 0.01], [-0.86, 0.1, up(0.89), up(0.94), 0.02], [-0.6, 0.12, up(0.86), up(0.9), 0.02]]));
  k.box("red", [0.08, 0.035, 0.02], [0, up(0.97), -1.05], 0.008);
  // High front fender off the bottom clamp, long and pointed both ways.
  k.add(
    "trim",
    roundLoft([
      [w.fz - 0.35, 0.05, head[1] - 0.2, head[1] - 0.17, 0.02],
      [w.fz - 0.15, 0.085, head[1] - 0.2, head[1] - 0.16, 0.03],
      [w.fz + 0.2, 0.07, head[1] - 0.24, head[1] - 0.21, 0.025],
      [w.fz + 0.36, 0.03, head[1] - 0.33, head[1] - 0.31, 0.01],
    ]),
  );
  // Engine: dark cylinder and head (liquid cooled, smooth), cases, clutch
  // cover, the skid plate underneath.
  k.box("metal", [0.24, 0.28, 0.4], [0, up(0.46), 0.04], 0.06);
  k.box("dark", [0.2, 0.26, 0.2], [0, up(0.72), 0.14], 0.04, [-0.25, 0, 0]);
  k.box("dark", [0.16, 0.07, 0.17], [0, up(0.86), 0.16], 0.03, [-0.25, 0, 0]);
  k.add("dark", lathe([[0.11, -0.03], [0.12, 0], [0.1, 0.03], [0, 0.035]], [-0.13, up(0.44), 0.02], "x", 16));
  k.add("frame", roundLoft([[-0.2, 0.12, up(0.27), up(0.3), 0.02], [0.28, 0.13, up(0.3), up(0.33), 0.02], [0.38, 0.1, up(0.42), up(0.44), 0.02]]));
  // Linkless rear shock with its painted spring and reservoir.
  const shockTop: Point = [0, up(0.88), -0.33],
    shockBot: Point = [0, up(0.52), -0.52];
  k.tube("metal", shockTop, shockBot, 0.02);
  k.add("flame", ...coilRings(shockTop, shockBot, 0.042, 8));
  k.tube("dark", [0.04, up(0.86), -0.3], [0.05, up(0.78), -0.24], 0.022);
  // Rear sprocket, chain, chain guide.
  k.add("alloy", lathe([[0.1, -0.004], [0.1, 0.004]], [0.1, w.y, w.rz], "x", 24));
  k.tube("dark", [0.1, up(0.42), 0.0], [0.1, w.y + 0.08, w.rz], 0.008);
  k.tube("dark", [0.1, up(0.34), 0.0], [0.1, w.y - 0.08, w.rz], 0.008);
  k.box("dark", [0.02, 0.1, 0.12], [0.1, w.y - 0.12, w.rz + 0.2], 0.01);
  // Exhaust: header out of the cylinder's front, round the right side and
  // back to a silencer tucked high under the rear fender.
  k.tube("metal", [0.04, up(0.74), 0.26], [0.13, up(0.6), 0.3], 0.022);
  k.tube("metal", [0.13, up(0.6), 0.3], [0.16, up(0.52), 0.0], 0.024);
  k.tube("metal", [0.16, up(0.52), 0.0], [0.17, up(0.7), -0.42], 0.026);
  k.tube("metal", [0.17, up(0.74), -0.46], [0.16, up(0.88), -0.9], 0.05);
  k.add("chrome", lathe([[0.05, 0], [0.04, -0.06], [0.02, -0.065]], [0.16, up(0.88), -0.9], "z", 12));
  // Headlamp mask: an angular plate over the fork with an LED lamp.
  k.add("trim", roundLoft([[head[2] + 0.1, 0.12, up(0.9), up(1.18), 0.04, 0.09], [head[2] + 0.17, 0.11, up(0.92), up(1.12), 0.04, 0.07]], 2));
  const lamp = roundLamp(0.05, [0, up(1.02), head[2] + 0.19]);
  k.add("chrome", lamp.bezel);
  k.add("lamp", lamp.lens);
  k.box("dark", [0.14, 0.02, 0.02], [0, up(1.12), head[2] + 0.18], 0.006);
}
