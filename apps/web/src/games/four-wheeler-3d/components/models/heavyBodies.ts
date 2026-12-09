/**
 * Big road rigs with real proportions, built in meters like carBodies.ts:
 * a long-hood semi tractor, a cab-forward fire engine and a class C camper.
 *
 * Reference shapes (generic, no brands): a conventional semi has a long hood
 * about 1.9 m tall, a tall chrome grille, a cab about 3 m tall, a raised
 * sleeper, chrome fuel tanks and twin stacks. A pumper has a flat-faced crew
 * cab over the front axle, roll-up compartment doors, a pump panel and a
 * ladder rack. A class C camper is a van cab with a bunk over it and a tall
 * boxy coach behind.
 */
import { lathe, roundLoft, sidePanel, type ZY } from "./shapes";
import type { MeterKit, Wheels } from "./carBodies";
import { detailLevel } from "./realBody";
import { fenderArc } from "./farmBodies";
import { archPoints } from "./shapes";
import { mudFlap } from "./accessories";

/** Overhangs ahead of the front axle and behind the rear one, in meters. */
export const HEAVY_OVERHANG: Record<string, [number, number]> = {
  semi: [0.8, 0.7],
  firetruck: [1.0, 1.25],
  rv: [0.85, 1.25],
};


/** Conventional long-hood semi tractor with a sleeper. */
/** Two seats, a dash and the driver's seat on the left (+X), for a tall cab. */
function cabInterior(
  k: MeterKit,
  o: { x: number; seatY: number; seatZ: number; wheelY: number; wheelZ: number; dashZ: number; dashY: number; dashW: number },
) {
  k.sides((s) => {
    k.box("seat", [0.5, 0.12, 0.5], [s * o.x, o.seatY, o.seatZ], 0.05);
    k.box("seat", [0.5, 0.66, 0.13], [s * o.x, o.seatY + 0.38, o.seatZ - 0.29], 0.06, [-0.1, 0, 0]);
  });
  k.box("dark", [o.dashW, 0.3, 0.22], [0, o.dashY, o.dashZ], 0.05);
  k.tube("dark", [o.x, o.dashY - 0.05, o.dashZ - 0.08], [o.x, o.wheelY - 0.02, o.wheelZ + 0.03], 0.03);
  k.driverSeat({
    pelvis: [o.x, o.seatY + 0.14, o.seatZ - 0.03],
    wheel: [o.x, o.wheelY, o.wheelZ],
    tilt: -0.95,
    radius: 0.22,
    lean: -0.1,
    floorDrop: 0.45,
  });
}

export function buildSemiBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const far = detailLevel() === 0;
  const [fo, ro] = HEAVY_OVERHANG.semi;
  const zF = w.fz + fo,
    zR = w.rz - ro;
  const cowl = w.fz - 1.55,
    cabBack = cowl - 1.35,
    sleeperBack = cabBack - 1.5;
  // Frame rails the whole length, with the fifth wheel over the drive axle.
  k.sides((s) => k.box("frame", [0.16, 0.3, zF - zR], [s * 0.45, up(0.9), (zF + zR) / 2], 0.02));
  k.box("dark", [1.2, 0.12, 1.2], [0, up(1.12), w.rz + 0.2], 0.04);
  k.box("metal", [0.9, 0.06, 0.9], [0, up(1.2), w.rz + 0.2], 0.04);
  // Long hood, a little narrower and lower toward the grille.
  k.add(
    "paint",
    roundLoft([
      [cowl - 0.05, 0.78, up(1.15), up(2.0), 0.16, 0.66],
      [w.fz, 0.74, up(1.15), up(1.92), 0.16, 0.6],
      [zF - 0.15, 0.7, up(1.15), up(1.86), 0.14, 0.58],
    ], far ? 1 : 3),
  );
  // Front fenders sweeping over the steer tires.
  k.sides((s) => fenderArc(k, "paint", w.fz, w.y, w.r + 0.1, s * w.x, w.tireHalf * 2.6, 0.08, w.y - 0.15));
  // Tall chrome grille with vertical bars, and the headlamps beside it.
  k.box("chrome", [1.15, 0.95, 0.08], [0, up(1.45), zF - 0.12], 0.04);
  k.box("dark", [1.0, 0.82, 0.08], [0, up(1.45), zF - 0.09], 0.02);
  if (!far) for (let i = 0; i < 11; i++) k.box("chrome", [0.03, 0.8, 0.03], [-0.45 + i * 0.09, up(1.45), zF - 0.05], 0.008);
  k.sides((s) => {
    // 389 headlamps: chrome bullet housings hugging each side of the grille,
    // the amber turn lamp tucked on the fender below.
    k.box("chrome", [0.3, 0.17, 0.2], [s * 0.74, up(1.42), zF - 0.2], 0.07, undefined, far ? 1 : 3);
    k.box("lamp", [0.24, 0.12, 0.03], [s * 0.74, up(1.42), zF - 0.09], 0.05);
    k.box("amber", [0.16, 0.06, 0.04], [s * 0.86, up(1.1), w.fz + 0.62], 0.015);
  });
  k.box("chrome", [2.45, 0.4, 0.3], [0, up(0.62), zF], 0.08, undefined, far ? 1 : 2);
  // Cab: painted lower half, glass band, roof; then a taller sleeper behind.
  const belt = up(2.15),
    roof = up(2.95);
  // Cab lower: hollow, so the cab inside shows through the glass. Side
  // walls, the firewall under the dash, and the floor.
  const wallH = belt - up(1.0);
  k.sides((s) => k.box("paint", [0.08, wallH, cowl - cabBack], [s * 1.14, (belt + up(1.0)) / 2, (cowl + cabBack) / 2], 0.04));
  k.box("paint", [2.36, wallH, 0.08], [0, (belt + up(1.0)) / 2, cowl - 0.04], 0.04);
  k.box("paint", [2.36, 0.2, cowl - cabBack], [0, up(1.08), (cowl + cabBack) / 2], 0.04);
  k.add(
    "glass",
    roundLoft([
      [cabBack + 0.05, 1.12, belt - 0.02, roof - 0.05, 0.1, 1.02],
      [cowl - 0.45, 1.12, belt - 0.02, roof - 0.05, 0.1, 1.02],
      [cowl, 1.12, belt - 0.02, belt + 0.03, 0.05, 1.1],
    ], far ? 1 : 3),
  );
  k.add("paint", roundLoft([[cabBack, 1.05, roof - 0.08, roof, 0.05, 1.0], [cowl - 0.4, 1.05, roof - 0.08, roof, 0.05, 1.0]], far ? 1 : 3));
  k.sides((s) => {
    k.tube("paint", [s * 1.13, belt, cowl - 0.02], [s * 1.04, roof - 0.04, cowl - 0.42], 0.05);
    k.tube("paint", [s * 1.12, belt, cabBack + 0.25], [s * 1.04, roof - 0.04, cabBack + 0.25], 0.06);
    k.box("chrome", [0.03, 0.04, 0.18], [s * 1.19, belt - 0.15, cabBack + 0.55], 0.012);
    // West-coast mirror on two arms.
    k.tube("chrome", [s * 1.15, belt + 0.05, cowl - 0.15], [s * 1.45, belt + 0.1, cowl - 0.2], 0.015);
    k.tube("chrome", [s * 1.15, belt + 0.55, cowl - 0.15], [s * 1.45, belt + 0.55, cowl - 0.2], 0.015);
    k.box("dark", [0.07, 0.6, 0.2], [s * 1.48, belt + 0.3, cowl - 0.2], 0.02);
    // Chrome fuel tank, steps and the cab door handle.
    k.add("chrome", lathe([[0.3, -0.55], [0.32, -0.5], [0.32, 0.5], [0.3, 0.55], [0, 0.56]], [s * 1.0, up(0.85), cabBack + 0.6], "z", far ? 8 : 18));
    k.add("chrome", lathe([[0, -0.56], [0.3, -0.55]], [s * 1.0, up(0.85), cabBack + 0.6], "z", far ? 8 : 18));
    if (!far) for (let i = 0; i < 2; i++) k.box("metal", [0.25, 0.03, 0.3], [s * 1.12, up(0.45 + i * 0.35), cowl - 0.25], 0.01);
    // Twin stacks behind the sleeper.
    k.tube("chrome", [s * 1.12, up(1.0), sleeperBack + 0.1], [s * 1.12, up(4.05), sleeperBack + 0.1], 0.08);
    k.box("chrome", [0.2, 0.9, 0.2], [s * 1.12, up(2.2), sleeperBack + 0.1], 0.05);
    // Rear quarter fenders, mud flaps and tail lamps on the frame end.
    fenderArc(k, "dark", w.rz, w.y, w.r + 0.08, s * w.x, w.tireHalf * 2.4, 0.03, w.y);
    if (!far) mudFlap(k, s * w.x, up(0.95), w.rz - w.r - 0.18, 0.62, 0.7);
    k.box("red", [0.18, 0.08, 0.04], [s * 0.45, up(0.95), zR - 0.02], 0.015);
  });
  cabInterior(k, { x: 0.55, seatY: up(1.62), seatZ: cabBack + 0.5, wheelY: up(2.02), wheelZ: cowl - 0.42, dashZ: cowl - 0.12, dashY: up(1.98), dashW: 2.0 });
  semiDetails(k, up, cowl, cabBack, sleeperBack, belt, roof);
  // Sleeper with a little window, and a roof fairing up to it.
  // Sleeper: a hollow box (walls, back, roof, floor) so the bunk inside
  // is really there when you look in.
  const sH = up(3.45) - up(1.0),
    sMid = (up(3.45) + up(1.0)) / 2,
    sLen = cabBack + 0.02 - sleeperBack,
    sZ = (cabBack + 0.02 + sleeperBack) / 2;
  k.sides((s) => k.box("paint", [0.08, sH, sLen], [s * 1.16, sMid, sZ], 0.06));
  k.box("paint", [2.4, sH, 0.08], [0, sMid, sleeperBack + 0.04], 0.06);
  k.box("paint", [2.4, 0.1, sLen], [0, up(3.4), sZ], 0.06);
  k.box("paint", [2.4, 0.2, sLen], [0, up(1.08), sZ], 0.04);
  // The upper wall between the cab roof and the taller sleeper roof.
  k.box("paint", [2.3, up(3.45) - roof, 0.08], [0, (up(3.45) + roof) / 2, cabBack + 0.02], 0.04);
  k.add("paint", roundLoft([[cabBack, 1.05, roof - 0.05, up(3.45), 0.1, 1.0], [cowl - 0.45, 1.02, roof - 0.05, roof + 0.02, 0.05, 0.98]], far ? 1 : 3));
  k.sides((s) => k.box("glass", [0.02, 0.3, 0.45], [s * 1.2, up(2.3), sleeperBack + 0.7], 0.05));
  for (let i = 0; i < 5; i++) k.box("amber", [0.06, 0.05, 0.05], [-0.4 + i * 0.2, roof + 0.03, cowl - 0.38], 0.01);
}

/**
 * What makes the long-hood rig a Peterbilt 389 and its cab a place to live:
 * the big round chrome air cleaners on the hood sides, the two-piece flat
 * windshield with its center post and the drop visor, then inside the
 * wraparound dash with its wings of round gauges, air-ride seats with
 * armrests, the tall 18-speed shifter, the yellow and red air-brake knobs
 * and the CB radio; and the sleeper: a made-up bunk with a pillow and a
 * blanket, cabinets, a TV, a little fridge and the privacy curtain.
 */
function semiDetails(
  k: MeterKit,
  up: (h: number) => number,
  cowl: number,
  cabBack: number,
  sleeperBack: number,
  belt: number,
  roof: number,
) {
  const lod = detailLevel();
  // Air cleaners: big chrome drums standing on brackets off the hood sides.
  k.sides((s) => {
    const at: [number, number, number] = [s * 0.98, up(1.72), cowl + 0.25];
    k.add("chrome", lathe([[0.2, -0.35], [0.22, -0.3], [0.22, 0.3], [0.2, 0.35], [0, 0.36]], at, "z", lod >= 1 ? 20 : 8));
    k.add("chrome", lathe([[0, -0.36], [0.2, -0.35]], at, "z", lod >= 1 ? 20 : 8));
    if (lod >= 2) for (const dz of [-0.2, 0.2]) k.add("dark", lathe([[0.225, -0.015], [0.225, 0.015]], [at[0], at[1], at[2] + dz], "z", 20));
    k.tube("dark", [s * 0.78, up(1.72), cowl + 0.25], [s * 0.86, up(1.72), cowl + 0.25], 0.06);
  });
  // Windshield center post and the drop visor over the glass.
  k.tube("paint", [0, belt + 0.02, cowl - 0.01], [0, roof - 0.06, cowl - 0.43], 0.035);
  k.box("paint", [2.1, 0.04, 0.3], [0, roof - 0.08, cowl - 0.32], 0.015, [-0.45, 0, 0]);
  if (lod === 0) {
    // Far away: one block for the bunk, nothing else inside.
    k.box("seat", [2.0, 0.2, 0.85], [0, up(1.55), sleeperBack + 0.55], 0.04);
    return;
  }
  const seatY = up(1.62);
  // Dash wings: a gauge panel ahead of the driver and a wing toward the middle.
  const dz = cowl - 0.2;
  k.box("gloss", [0.75, 0.34, 0.04], [0.55, up(2.02), dz], 0.03, [-0.2, 0, 0]);
  k.box("gloss", [0.6, 0.3, 0.04], [0.0, up(2.0), dz + 0.04], 0.03, [-0.2, -0.35, 0]);
  if (lod >= 2) {
    for (let i = 0; i < 12; i++) {
      const x = 0.28 + (i % 6) * 0.11,
        y = up(1.94) + Math.floor(i / 6) * 0.15;
      k.add("chrome", lathe([[0.042, 0], [0.045, -0.012], [0.038, -0.014]], [x, y, dz - 0.03], "z", 12));
      k.add("trim", lathe([[0.035, -0.008], [0, -0.01]], [x, y, dz - 0.03], "z", 10));
    }
    for (let i = 0; i < 8; i++)
      k.add("chrome", lathe([[0.035, 0], [0, -0.01]], [-0.18 + (i % 4) * 0.12, up(1.94) + Math.floor(i / 4) * 0.13, dz + 0.0], "z", 10));
    // Air-brake knobs: the yellow parking brake diamond and the red trailer
    // knob, on the dash wing by the driver's right hand.
    k.box("accent", [0.07, 0.07, 0.05], [0.12, up(1.84), dz - 0.06], 0.01, [0, 0, Math.PI / 4]);
    k.box("red", [0.07, 0.07, 0.05], [0.0, up(1.84), dz - 0.06], 0.01, [0, 0, Math.PI / 4]);
    // CB radio under the dash, its mic on a hook.
    k.box("dark", [0.22, 0.07, 0.18], [0.05, up(1.68), dz - 0.12], 0.01);
    k.box("dark", [0.05, 0.09, 0.03], [0.2, up(1.68), dz - 0.22], 0.01);
  }
  // The 18-speed shifter beside the driver's seat.
  k.tube("metal", [0.25, up(1.25), cabBack + 0.95], [0.22, up(1.85), cabBack + 0.85], 0.018);
  k.add("dark", lathe([[0.04, -0.05], [0.045, 0], [0.04, 0.06], [0, 0.07]], [0.22, up(1.88), cabBack + 0.85], "y", 10));
  // Armrests on the air-ride seats, their suspension bases.
  k.sides((s) => {
    k.box("frame", [0.4, 0.3, 0.4], [s * 0.55, seatY - 0.2, cabBack + 0.5], 0.03);
    if (lod >= 2) k.box("seat", [0.07, 0.06, 0.32], [s * 0.55 - s * 0.29, seatY + 0.22, cabBack + 0.5], 0.02);
  });
  // Cab floor and the doorway into the sleeper.
  k.box("rubber", [2.1, 0.03, cowl - cabBack - 0.1], [0, up(1.18), (cowl + cabBack) / 2], 0.01);
  // Sleeper: bunk with mattress, pillow and blanket.
  const bunkZ = sleeperBack + 0.55;
  k.box("frame", [2.1, 0.35, 0.85], [0, up(1.32), bunkZ], 0.03);
  k.box("seat", [2.0, 0.16, 0.8], [0, up(1.57), bunkZ], 0.06);
  k.box("trim", [0.45, 0.1, 0.32], [0.72, up(1.7), bunkZ - 0.1], 0.04);
  k.box("red", [1.3, 0.05, 0.82], [-0.25, up(1.66), bunkZ + 0.02], 0.02);
  // Cabinets up high along the back wall, the TV, and a fridge by the bunk.
  k.box("cabin", [2.1, 0.45, 0.4], [0, up(2.9), sleeperBack + 0.25], 0.03);
  if (lod >= 2) for (const x of [-0.7, 0, 0.7]) k.box("metal", [0.12, 0.02, 0.02], [x, up(2.8), sleeperBack + 0.46], 0.005);
  k.box("gloss", [0.55, 0.33, 0.05], [0.55, up(2.4), sleeperBack + 0.08], 0.02);
  k.box("cabin", [0.45, 0.55, 0.45], [-0.8, up(1.3), cabBack - 0.3], 0.03);
  // Curtain drawn back at the sleeper doorway.
  k.sides((s) => k.box("trim", [0.25, 1.2, 0.06], [s * 0.9, up(2.15), cabBack - 0.05], 0.03));
  // Headliner over cab and sleeper.
  k.box("headliner", [2.1, 0.03, cabBack - sleeperBack - 0.1], [0, up(3.38), (cabBack + sleeperBack) / 2], 0.01);
  k.box("headliner", [2.0, 0.03, cowl - 0.5 - cabBack], [0, roof - 0.1, (cowl - 0.45 + cabBack) / 2], 0.01);
}

/** Cab-forward pumper: tall flat crew cab, compartments, pump panel, ladders. */
export function buildFireTruckBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const [fo, ro] = HEAVY_OVERHANG.firetruck;
  const zF = w.fz + fo,
    zR = w.rz - ro;
  const half = 1.24;
  const cabBack = w.fz - 1.6;
  // Hollow, so the crew seats and dash show through the glass: the side
  // walls below the window line, the posts between the windows, the front
  // panel under the windshield, the back wall, the floor and the roof.
  const sill = up(1.9);
  const lower: ZY[] = [
    [cabBack, up(0.75)],
    ...archPoints(w.fz, w.y, w.r + 0.1, 12, up(0.75)),
    [zF, up(0.75)],
    [zF, sill],
    [cabBack, sill],
  ];
  k.sides((s) => {
    k.add("paint", sidePanel(lower, 0.05, 0.03, s * (half - 0.05)));
    // Posts: back corner, between the doors, behind the front door, front corner.
    for (const [z, wd] of [
      [cabBack + 0.08, 0.16],
      [w.fz - 0.15 - 0.47, 0.22],
      [zF - 0.08, 0.16],
    ] as const)
      k.box("paint", [0.1, up(2.75) - sill, wd], [s * (half - 0.05), (up(2.75) + sill) / 2, z], 0.03);
  });
  k.box("paint", [half * 2, sill - up(0.75), 0.1], [0, (sill + up(0.75)) / 2, zF - 0.05], 0.05);
  k.box("paint", [half * 2, up(3.05) - up(0.75), 0.1], [0, (up(3.05) + up(0.75)) / 2, cabBack + 0.05], 0.05);
  k.box("paint", [half * 2, 0.3, zF - cabBack - 0.25], [0, up(2.9), (zF - 0.25 + cabBack) / 2], 0.05);
  k.add("paint", sidePanel([[zF - 0.27, up(2.75)], [zF, up(2.7)], [zF - 0.25, up(3.05)], [zF - 0.27, up(3.05)]], half, 0.03));
  k.box("rubber", [half * 2 - 0.1, 0.06, zF - cabBack - 0.1], [0, up(1.08), (zF + cabBack) / 2], 0.02);
  k.box("headliner", [half * 2 - 0.12, 0.03, zF - cabBack - 0.3], [0, up(2.74), (zF - 0.25 + cabBack) / 2], 0.01);
  // Rear crew bench facing forward, and the SCBA air packs in its back.
  k.box("seat", [half * 2 - 0.3, 0.14, 0.5], [0, up(1.48), cabBack + 0.4], 0.05);
  k.box("seat", [half * 2 - 0.3, 0.6, 0.14], [0, up(1.86), cabBack + 0.15], 0.05);
  if (detailLevel() >= 2)
    for (const x of [-0.7, 0, 0.7]) k.add("metal", lathe([[0.09, 0], [0.09, 0.5], [0.05, 0.56], [0, 0.57]], [x, up(1.62), cabBack + 0.24], "y", 12));
  k.wellLiner(w.fz, w, w.r + 0.1, up(0.75), half - 0.03);
  cabInterior(k, { x: 0.6, seatY: up(1.48), seatZ: w.fz - 0.35, wheelY: up(1.86), wheelZ: w.fz + 0.12, dashZ: zF - 0.18, dashY: up(1.75), dashW: half * 2 - 0.3 });
  // Big windshield and side windows, a white roof cap and the light bar.
  k.box("glass", [half * 2 - 0.25, 0.85, 0.04], [0, up(2.25), zF + 0.005], 0.06, [-0.08, 0, 0]);
  k.sides((s) => {
    k.box("glass", [0.03, 0.7, 0.85], [s * (half + 0.003), up(2.3), w.fz - 0.15], 0.05);
    k.box("glass", [0.03, 0.6, 0.7], [s * (half + 0.003), up(2.35), cabBack + 0.5], 0.05);
    k.box("chrome", [0.03, 0.04, 0.2], [s * (half + 0.01), up(1.7), w.fz - 0.25], 0.012);
    k.tube("chrome", [s * half, up(2.6), zF - 0.3], [s * (half + 0.3), up(2.55), zF - 0.35], 0.015);
    k.box("dark", [0.07, 0.5, 0.2], [s * (half + 0.33), up(2.3), zF - 0.35], 0.02);
    // Square headlamp pairs and turn signals.
    k.lamp("lamp", [0.2, 0.15, 0.04], [s * 0.85, up(1.15), zF + 0.01]);
    k.lamp("lamp", [0.2, 0.15, 0.04], [s * 0.6, up(1.15), zF + 0.01]);
    k.box("amber", [0.2, 0.08, 0.04], [s * 0.72, up(0.98), zF + 0.012], 0.015);
    // White stripe along the body.
    k.box("trim", [0.015, 0.14, zF - zR - 0.3], [s * (half + 0.005), up(1.05), (zF + zR) / 2], 0.005);
  });
  k.add("trim", roundLoft([[cabBack, half - 0.05, up(3.0), up(3.1), 0.04], [zF - 0.2, half - 0.05, up(3.0), up(3.1), 0.04]]));
  k.box("red", [1.9, 0.14, 0.32], [0, up(3.17), zF - 0.4], 0.05);
  k.box("chrome", [1.6, 0.5, 0.06], [0, up(1.55), zF + 0.01], 0.04);
  for (let i = 0; i < 8; i++) k.box("dark", [1.5, 0.025, 0.02], [0, up(1.35) + i * 0.055, zF + 0.04], 0.008);
  k.box("chrome", [2.55, 0.35, 0.35], [0, up(0.6), zF + 0.12], 0.08, undefined, 2);
  // Pump panel between the cab and the body.
  k.sides((s) => {
    k.box("metal", [0.06, 1.4, 0.5], [s * (half - 0.02), up(1.6), cabBack - 0.28], 0.03);
    for (let i = 0; i < 3; i++)
      k.add("chrome", lathe([[0.07, 0], [0.07, 0.03], [0, 0.035]], [s * (half + 0.01), up(1.9) - i * 0.3, cabBack - 0.28], "x", 12));
  });
  // Body: compartments with roll-up doors, the rear arch cut out.
  const bodyFront = cabBack - 0.55;
  const bodySide: ZY[] = [
    [zR, up(0.75)],
    ...archPoints(w.rz, w.y, w.r + 0.1, 12, up(0.75)),
    [bodyFront, up(0.75)],
    [bodyFront, up(2.6)],
    [zR, up(2.6)],
  ];
  k.add("paint", sidePanel(bodySide, half, 0.06));
  k.wellLiner(w.rz, w, w.r + 0.1, up(0.75), half - 0.03);
  k.sides((s) => {
    const bays = [
      [bodyFront - 0.15, w.rz + w.r + 0.25],
      [w.rz - w.r - 0.2, zR + 0.15],
    ];
    for (const [a, b] of bays) {
      const n = Math.max(1, Math.round((a - b) / 1.05));
      const bw = (a - b) / n;
      for (let i = 0; i < n; i++) {
        const z = a - bw * (i + 0.5);
        k.box("metal", [0.02, 1.25, bw - 0.12], [s * (half + 0.006), up(1.75), z], 0.02);
        for (let j = 0; j < 10; j++) k.box("dark", [0.008, 0.01, bw - 0.16], [s * (half + 0.017), up(1.2) + j * 0.12, z], 0.003);
      }
    }
    // Low compartment over the rear wheel.
    k.box("metal", [0.02, 0.5, w.r * 2 + 0.2], [s * (half + 0.006), up(2.25), w.rz], 0.02);
    k.box("red", [0.08, 0.35, 0.05], [s * (half - 0.12), up(1.5), zR - 0.02], 0.015);
  });
  // Hose bed, ladder rack and a tail step.
  k.box("dark", [half * 2 - 0.3, 0.05, bodyFront - zR - 0.3], [0, up(2.62), (bodyFront + zR) / 2], 0.01);
  for (const x of [-0.45, 0.45]) k.tube("metal", [x, up(2.85), bodyFront], [x, up(2.85), zR + 0.1], 0.04);
  for (let i = 0; i < 18; i++) {
    const z = bodyFront - 0.15 - i * ((bodyFront - zR - 0.3) / 17);
    k.tube("metal", [-0.45, up(2.85), z], [0.45, up(2.85), z], 0.02);
  }
  k.box("metal", [half * 2, 0.06, 0.45], [0, up(0.65), zR - 0.2], 0.02);
  // Mud flaps behind both axles.
  k.sides((s) => {
    mudFlap(k, s * w.x, up(0.75), w.rz - w.r - 0.18, 0.55, 0.5);
    mudFlap(k, s * w.x, up(0.75), w.fz - w.r - 0.2, 0.5, 0.45, false);
  });
  k.sides((s) => k.box("frame", [0.16, 0.3, zF - zR], [s * 0.45, up(0.85), (zF + zR) / 2], 0.02));
}

/** Class C camper: van cab and nose, cab-over bunk, tall coach with windows. */
export function buildRvBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const [fo, ro] = HEAVY_OVERHANG.rv;
  const zF = w.fz + fo,
    zR = w.rz - ro;
  const cabHalf = 1.0,
    half = 1.2;
  const cowl = w.fz - 0.35,
    cabBack = cowl - 1.0;
  // Van nose and cab, arch cut around the front wheels.
  const nose: ZY[] = [
    [cabBack, up(0.55)],
    ...archPoints(w.fz, w.y, w.r + 0.1, 12, up(0.55)),
    [zF, up(0.55)],
    [zF, up(1.05)],
    [zF - 0.15, up(1.2)],
    [cowl + 0.1, up(1.35)],
    [cowl, up(1.45)],
    // Behind the cowl the solid nose stops at the cab floor, so the cab is
    // hollow and its seats and dash show through the glass.
    [cowl, up(0.8)],
    [cabBack, up(0.8)],
  ];
  k.add("paint", sidePanel(nose, cabHalf, 0.1));
  k.sides((s) =>
    k.add(
      "paint",
      sidePanel(
        [
          [cabBack, up(0.78)],
          [cowl + 0.02, up(0.78)],
          [cowl + 0.02, up(1.45)],
          [cabBack, up(1.45)],
        ],
        0.04,
        0.02,
        s * (cabHalf - 0.04),
      ),
    ),
  );
  k.box("paint", [cabHalf * 2 - 0.1, up(1.45) - up(0.8), 0.06], [0, (up(1.45) + up(0.8)) / 2, cowl + 0.01], 0.02);
  k.box("rubber", [cabHalf * 2 - 0.1, 0.03, cowl - cabBack], [0, up(0.81), (cowl + cabBack) / 2], 0.01);
  k.wellLiner(w.fz, w, w.r + 0.1, up(0.55), cabHalf - 0.03);
  k.add(
    "glass",
    roundLoft([
      [cabBack + 0.05, cabHalf - 0.04, up(1.42), up(2.15), 0.06, cabHalf - 0.1],
      [cowl - 0.55, cabHalf - 0.04, up(1.42), up(2.15), 0.06, cabHalf - 0.1],
      [cowl, cabHalf - 0.02, up(1.42), up(1.48), 0.03, cabHalf - 0.04],
    ]),
  );
  cabInterior(k, { x: 0.48, seatY: up(1.0), seatZ: cabBack + 0.38, wheelY: up(1.4), wheelZ: cowl - 0.25, dashZ: cowl - 0.08, dashY: up(1.38), dashW: cabHalf * 2 - 0.15 });
  k.box("dark", [1.4, 0.35, 0.05], [0, up(0.85), zF + 0.005], 0.04);
  k.box("chrome", [2.05, 0.22, 0.22], [0, up(0.5), zF + 0.05], 0.07, undefined, 2);
  k.sides((s) => {
    k.lamp("lamp", [0.3, 0.16, 0.05], [s * 0.72, up(1.0), zF - 0.02]);
    k.tube("paint", [s * (cabHalf - 0.04), up(1.45), cowl - 0.02], [s * (cabHalf - 0.1), up(2.15), cowl - 0.55], 0.04);
    k.tube("dark", [s * cabHalf, up(1.7), cowl - 0.25], [s * (cabHalf + 0.25), up(1.75), cowl - 0.3], 0.015);
    k.box("dark", [0.07, 0.35, 0.16], [s * (cabHalf + 0.28), up(1.65), cowl - 0.3], 0.02);
  });
  // The coach box, from behind the cab doors to the back, with the bunk over the cab.
  const coachSide: ZY[] = [
    [zR, up(0.65)],
    ...archPoints(w.rz, w.y, w.r + 0.1, 12, up(0.65)),
    [cabBack, up(0.65)],
    [cabBack, up(2.2)],
    [cowl - 0.45, up(2.22)],
    [cowl + 0.25, up(2.4)],
    [cowl + 0.3, up(2.9)],
    [cowl - 0.1, up(3.35)],
    [zR + 0.1, up(3.35)],
    [zR, up(3.25)],
  ];
  if (detailLevel() >= 2) rvCoach(k, up, w, half, cowl, cabBack, zR);
  else k.add("paint", sidePanel(coachSide, half, 0.1));
  k.wellLiner(w.rz, w, w.r + 0.1, up(0.65), half - 0.03);
  k.sides((s) => {
    // Window band, storage bays, the stripe swoosh and tail lamps.
    for (let i = 0; i < 4; i++)
      k.box("glass", [0.03, 0.55, 0.8], [s * (half + 0.002), up(2.3), cabBack - 0.7 - i * 1.25], 0.06);
    k.box("glass", [0.03, 0.3, 0.6], [s * (half + 0.002), up(2.85), cowl - 0.2], 0.05);
    for (let i = 0; i < 3; i++)
      k.box("dark", [0.02, 0.45, 0.9], [s * (half + 0.004), up(1.05), w.rz + w.r + 0.7 + i * 1.1], 0.03);
    k.box("accent", [0.012, 0.12, cabBack - zR], [s * (half + 0.005), up(1.75), (zR + cabBack) / 2], 0.005);
    k.box("trim", [0.012, 0.06, cabBack - zR], [s * (half + 0.005), up(1.6), (zR + cabBack) / 2], 0.005);
    k.box("red", [0.1, 0.35, 0.05], [s * (half - 0.1), up(1.2), zR - 0.02], 0.015);
  });
  // Entry door, awning, roof air conditioner, vents and the back ladder.
  k.box("trim", [0.02, 1.8, 0.7], [half + 0.006, up(1.6), w.rz + w.r + 0.6], 0.03);
  k.box("glass", [0.025, 0.4, 0.35], [half + 0.01, up(2.1), w.rz + w.r + 0.6], 0.03);
  // (Its awnings and slide-outs move: components/models/RvExtrasModel.tsx.)
  k.box("metal", [0.75, 0.3, 0.9], [0, up(3.5), cabBack - 1.5], 0.08);
  k.box("trim", [0.5, 0.12, 0.5], [0, up(3.42), zR + 1.4], 0.04);
  for (const x of [-0.25, 0.25]) k.tube("metal", [x, up(0.9), zR - 0.05], [x, up(3.35), zR - 0.05], 0.025);
  for (let i = 0; i < 8; i++) k.tube("metal", [-0.25, up(1.0) + i * 0.3, zR - 0.05], [0.25, up(1.0) + i * 0.3, zR - 0.05], 0.02);
  k.box("chrome", [2.3, 0.2, 0.2], [0, up(0.55), zR - 0.1], 0.06, undefined, 2);
  k.sides((s) => {
    mudFlap(k, s * w.x, up(0.65), w.rz - w.r - 0.18, 0.5, 0.45);
    mudFlap(k, s * w.x, up(0.55), w.fz - w.r - 0.15, 0.42, 0.35, false);
  });
  k.sides((s) => k.box("frame", [0.16, 0.28, zF - zR - 0.5], [s * 0.5, up(0.6), (zF + zR) / 2], 0.02));
}

/**
 * The camper coach up close: a hollow shell with real window openings, and
 * a home inside. Up front a dinette booth faces the kitchenette (sink with
 * a faucet, a two-burner stove, cabinet doors), then the fridge and a couch,
 * the entry kept clear, the bathroom behind its own door, and the bed across
 * the back with a quilt and pillows. Overhead cabinets run both walls,
 * curtains hang by every window, and lights dot the ceiling.
 */
/** The RV cab is 0.2 m narrower each side than the coach behind it. */
const cabHalfOf = (half: number) => half - 0.2;
function rvCoach(k: MeterKit, up: (h: number) => number, w: Wheels, half: number, cowl: number, cabBack: number, zR: number) {
  const winLo = up(2.02),
    winHi = up(2.58),
    floor = up(0.85);
  const wins = [0, 1, 2, 3].map((i) => cabBack - 0.7 - i * 1.25);
  // The bunk over the cab stays one solid piece.
  k.add(
    "paint",
    sidePanel(
      [
        [cabBack, up(2.2)],
        [cowl - 0.45, up(2.22)],
        [cowl + 0.25, up(2.4)],
        [cowl + 0.3, up(2.9)],
        [cowl - 0.1, up(3.35)],
        [cabBack, up(3.35)],
      ],
      half,
      0.1,
    ),
  );
  const wallX = half - 0.03;
  k.sides((s) => {
    // Below the windows (with the rear arch), above them, and the posts.
    k.add("paint", sidePanel([[zR, up(0.65)], ...archPoints(w.rz, w.y, w.r + 0.1, 12, up(0.65)), [cabBack, up(0.65)], [cabBack, winLo], [zR, winLo]], 0.03, 0.02, s * wallX));
    k.add("paint", sidePanel([[zR + 0.1, up(3.35)], [zR, up(3.25)], [zR, winHi], [cabBack, winHi], [cabBack, up(3.35)]], 0.03, 0.02, s * wallX));
    const edges = [cabBack, ...wins.flatMap((z) => [z + 0.4, z - 0.4]), zR];
    for (let i = 0; i < edges.length; i += 2) {
      const a = edges[i],
        b = edges[i + 1];
      if (a - b > 0.01) k.box("paint", [0.06, winHi - winLo, a - b], [s * wallX, (winHi + winLo) / 2, (a + b) / 2], 0.01);
    }
    // Curtains tied back beside every window.
    for (const z of wins)
      for (const dz of [0.43, -0.43]) k.box("cushion", [0.04, winHi - winLo + 0.1, 0.1], [s * (wallX - 0.06), (winHi + winLo) / 2, z + dz], 0.02);
    // Overhead cabinets with wood doors.
    k.box("wood", [0.36, 0.4, cabBack - (zR + 1.1)], [s * (wallX - 0.21), up(2.85), (cabBack + zR + 1.1) / 2], 0.02);
    for (let z = cabBack - 0.3; z > zR + 1.2; z -= 0.6) k.box("metal", [0.012, 0.02, 0.1], [s * (wallX - 0.395), up(2.72), z], 0.004);
  });
  // Front wall stubs where the wide coach meets the narrower cab.
  k.sides((s) => k.box("paint", [half - cabHalfOf(half), up(2.2) - up(0.65), 0.06], [s * (half + cabHalfOf(half)) / 2, (up(2.2) + up(0.65)) / 2, cabBack - 0.03], 0.02));
  // Back wall, roof, floor.
  k.box("paint", [half * 2, up(3.3) - up(0.65), 0.06], [0, (up(3.3) + up(0.65)) / 2, zR + 0.03], 0.02);
  k.box("paint", [half * 2, 0.06, cabBack - zR], [0, up(3.32), (cabBack + zR) / 2], 0.02);
  k.box("wood", [half * 2 - 0.06, 0.2, cabBack - zR], [0, floor - 0.1, (cabBack + zR) / 2], 0.01);
  k.box("headliner", [half * 2 - 0.08, 0.02, cabBack - zR], [0, up(3.28), (cabBack + zR) / 2], 0.005);
  // Ceiling lights.
  for (let z = cabBack - 0.6; z > zR + 0.4; z -= 1.3) k.add("lamp", lathe([[0.09, 0], [0.08, -0.025], [0, -0.03]], [0, up(3.27), z], "y", 12));
  // Rear wheel tubs inside.
  k.sides((s) => k.box("dark", [0.32, 0.35, 1.2], [s * (w.x - 0.05), floor + 0.17, w.rz], 0.04));
  const xIn = half - 0.06;
  // Dinette (left, -x): two benches facing each other and the table.
  for (const [z, face] of [
    [cabBack - 0.2, -1],
    [cabBack - 1.4, 1],
  ] as const) {
    k.box("cushion", [0.8, 0.14, 0.45], [-xIn + 0.42, floor + 0.42, z + face * 0.05], 0.04);
    k.box("cushion", [0.8, 0.55, 0.12], [-xIn + 0.42, floor + 0.75, z - face * 0.15], 0.04);
    k.box("wood", [0.8, 0.35, 0.5], [-xIn + 0.42, floor + 0.18, z], 0.02);
  }
  k.box("trim", [0.75, 0.04, 0.6], [-xIn + 0.42, floor + 0.74, cabBack - 0.8], 0.015);
  k.tube("metal", [-xIn + 0.5, floor, cabBack - 0.8], [-xIn + 0.5, floor + 0.72, cabBack - 0.8], 0.025);
  // Kitchenette (right, +x): counter, sink and faucet, stove, cabinet doors.
  const kz0 = cabBack - 0.15,
    kz1 = cabBack - 1.75;
  k.box("wood", [0.6, 0.88, kz0 - kz1], [xIn - 0.3, floor + 0.44, (kz0 + kz1) / 2], 0.02);
  k.box("trim", [0.64, 0.04, kz0 - kz1 + 0.02], [xIn - 0.3, floor + 0.9, (kz0 + kz1) / 2], 0.01);
  k.box("metal", [0.4, 0.03, 0.42], [xIn - 0.32, floor + 0.905, cabBack - 0.45], 0.02);
  k.box("gap", [0.34, 0.03, 0.36], [xIn - 0.32, floor + 0.91, cabBack - 0.45], 0.02);
  k.tube("chrome", [xIn - 0.08, floor + 0.92, cabBack - 0.45], [xIn - 0.08, floor + 1.15, cabBack - 0.45], 0.012);
  k.tube("chrome", [xIn - 0.08, floor + 1.15, cabBack - 0.45], [xIn - 0.25, floor + 1.12, cabBack - 0.45], 0.01);
  k.box("dark", [0.5, 0.02, 0.5], [xIn - 0.3, floor + 0.93, cabBack - 1.25], 0.01);
  for (const dz of [-0.12, 0.12]) k.add("metal", lathe([[0.08, 0], [0.08, 0.008], [0.06, 0.012]], [xIn - 0.3, floor + 0.94, cabBack - 1.25 + dz], "y", 12));
  for (let z = kz0 - 0.1; z > kz1; z -= 0.4) k.box("metal", [0.012, 0.08, 0.012], [xIn - 0.61, floor + 0.6, z - 0.2], 0.004);
  // Fridge: a tall door with its handle.
  k.box("trim", [0.6, 1.65, 0.62], [xIn - 0.3, floor + 0.83, cabBack - 2.1], 0.03);
  k.box("gap", [0.01, 0.01, 0.6], [xIn - 0.605, floor + 1.15, cabBack - 2.1], 0.002);
  k.tube("metal", [xIn - 0.63, floor + 0.9, cabBack - 1.85], [xIn - 0.63, floor + 1.4, cabBack - 1.85], 0.012);
  // Couch along the left wall.
  const cz = cabBack - 2.6;
  k.box("cushion", [0.55, 0.42, 1.6], [-xIn + 0.28, floor + 0.21, cz], 0.06);
  k.box("cushion", [0.18, 0.5, 1.6], [-xIn + 0.09, floor + 0.65, cz], 0.06);
  for (const dz of [-0.85, 0.85]) k.box("cushion", [0.55, 0.3, 0.12], [-xIn + 0.28, floor + 0.55, cz + dz], 0.05);
  // Bathroom: a partition and its door behind the entry, on the right.
  const bz0 = w.rz + w.r + 0.6 - 0.45,
    bz1 = bz0 - 0.95;
  k.box("trim", [0.06, up(3.25) - floor, bz0 - bz1], [0.12, (up(3.25) + floor) / 2, (bz0 + bz1) / 2], 0.01);
  k.box("trim", [xIn - 0.12, up(3.25) - floor, 0.06], [(xIn + 0.12) / 2, (up(3.25) + floor) / 2, bz0], 0.01);
  k.box("wood", [0.62, 1.9, 0.03], [(xIn + 0.12) / 2, floor + 0.97, bz0 + 0.035], 0.01);
  k.add("chrome", lathe([[0.025, 0], [0.025, 0.03], [0, 0.035]], [(xIn + 0.12) / 2 - 0.22, floor + 1.0, bz0 + 0.05], "z", 10));
  // The bed across the back: base, mattress, quilt, pillows, headboard.
  const bedZ0 = Math.min(bz1 - 0.05, zR + 1.55),
    bedZ1 = zR + 0.08;
  const bedMid = (bedZ0 + bedZ1) / 2,
    bedLen = bedZ0 - bedZ1;
  k.box("wood", [half * 2 - 0.14, 0.45, bedLen], [0, floor + 0.22, bedMid], 0.02);
  k.box("trim", [half * 2 - 0.18, 0.2, bedLen - 0.05], [0, floor + 0.55, bedMid], 0.06);
  k.box("red", [half * 2 - 0.15, 0.06, bedLen * 0.7], [0, floor + 0.67, bedMid + bedLen * 0.15], 0.03);
  for (const x of [-0.45, 0.45]) k.box("trim", [0.6, 0.14, 0.32], [x, floor + 0.72, bedZ1 + 0.22], 0.06);
  k.box("wood", [half * 2 - 0.1, 0.6, 0.06], [0, floor + 0.85, bedZ1 + 0.02], 0.02);
}

/** Bolt-on anchors in meters for these bodies (see LandVehicleModel ANCHORS). */
export function heavyAnchorMeters(id: string, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const zF = w.fz + HEAVY_OVERHANG[id][0];
  if (id === "semi")
    return { roof: up(3.45), flank: up(1.6), flankX: 1.2, floor: up(0.7), deck: up(1.2), nose: zF, grille: up(1.45), bumper: up(0.62) };
  if (id === "firetruck")
    return { roof: up(3.1), flank: up(1.8), flankX: 1.25, floor: up(0.7), deck: up(2.6), nose: zF, grille: up(1.5), bumper: up(0.6) };
  return { roof: up(3.35), flank: up(1.75), flankX: 1.21, floor: up(0.55), deck: up(3.35), nose: zF, grille: up(0.85), bumper: up(0.5) };
}
