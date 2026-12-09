/**
 * Farm Equipment dealer machines: the field tractor, the giant articulated
 * 4WD tractor and the two combine harvesters.
 *
 * These are builders for LandVehicleModel, drawn in the same normalized
 * chassis box (X, Y and Z run -0.5..0.5 and +Z is the nose), so they get the
 * same paint, mud, wheels and bolt-on parts as every other land ride.
 * No brand names or logos: just the shapes a kid knows from the farm.
 */
import type { Kit, Mounts } from "./LandVehicleModel";

export const FARM_MACHINE_IDS = [
  "midtractor",
  "bigtractor",
  "combine",
  "bigcombine",
] as const;

export function isFarmMachine(id: string): boolean {
  return (FARM_MACHINE_IDS as readonly string[]).includes(id);
}

/** Second color for stripes and the header reel, picked to suit each default paint. */
const ACCENTS: Record<string, string> = {
  midtractor: "#f2c230", // green and yellow, the classic farm look
  bigtractor: "#2a2c2e", // red with black trim
  combine: "#f2c230", // lime with a yellow reel
  bigcombine: "#d33a2c", // cream and silver with a red reel
};
export function farmAccent(id: string): string {
  return ACCENTS[id] ?? "#f2c230";
}

/** Cab roof heights, so roof bolt-ons land on top of the cab and not inside it. */
const ROOF_Y: Record<string, number> = {
  midtractor: 0.47,
  bigtractor: 0.45,
  combine: 0.46,
  bigcombine: 0.46,
};
export function farmRoofY(id: string): number | undefined {
  return ROOF_Y[id];
}

export function buildFarmMachine(id: string, k: Kit, m: Mounts) {
  if (id === "midtractor") buildFieldTractor(k, m);
  else if (id === "bigtractor") buildArticulatedTractor(k, m);
  else if (id === "combine") buildCombine(k, m, false);
  else if (id === "bigcombine") buildCombine(k, m, true);
}

/** Flat fender over one tire, with short drop skirts front and back. */
function wheelArch(k: Kit, m: Mounts, z: number, width: number, drop = 0.6) {
  const long = m.lz * 2.6;
  k.sides((s) => {
    k.box(
      "paint",
      [width, 0.045, long],
      [s * m.x, m.y + m.r + 0.035, z],
      0.015,
    );
    for (const end of [-1, 1])
      k.box(
        "paint",
        [width, m.r * drop, 0.035],
        [s * m.x, m.y + m.r * (1 - drop / 2), z + (end * long) / 2],
        0.01,
      );
  });
}

/** Glass cab on four posts with a roof, a seat and two work lights. */
function cab(
  k: Kit,
  {
    back,
    front,
    floor,
    roof,
    half,
  }: { back: number; front: number; floor: number; roof: number; half: number },
) {
  k.loft("glass", [
    [back, half - 0.02, floor, roof - 0.03],
    [back + 0.03, half, floor, roof - 0.01],
    [front - 0.03, half, floor, roof - 0.01],
    [front, half - 0.02, floor, roof - 0.07],
  ]);
  k.sides((s) => {
    for (const z of [back + 0.02, front - 0.02])
      k.tube("paint", [s * half, floor, z], [s * half, roof, z], 0.02);
    k.box(
      "lamp",
      [0.07, 0.05, 0.04],
      [s * (half - 0.06), roof + 0.035, front],
      0.01,
    );
  });
  k.box(
    "paint",
    [half * 2 + 0.06, 0.045, front - back + 0.06],
    [0, roof + 0.01, (front + back) / 2],
    0.02,
  );
  // Amber beacon on the roof: every real farm machine has one.
  k.box(
    "accent",
    [0.05, 0.04, 0.03],
    [0, roof + 0.05, (front + back) / 2],
    0.01,
  );
  k.box(
    "seat",
    [0.18, 0.06, 0.12],
    [0, floor + 0.08, (front + back) / 2 - 0.04],
    0.02,
  );
  k.box(
    "seat",
    [0.18, 0.18, 0.04],
    [0, floor + 0.17, (front + back) / 2 - 0.1],
    0.02,
  );
  k.tube(
    "dark",
    [0, floor + 0.1, front - 0.06],
    [0, floor + 0.2, front - 0.09],
    0.012,
  );
}

/** Lower links, top link and a drawbar at the back: where the farm tools hook on. */
function threePointHitch(k: Kit, z: number, y: number) {
  k.box("dark", [0.34, 0.12, 0.08], [0, y + 0.06, z + 0.03], 0.02);
  k.sides((s) =>
    k.tube(
      "metal",
      [s * 0.12, y, z + 0.02],
      [s * 0.15, y - 0.1, z - 0.07],
      0.02,
    ),
  );
  k.tube("metal", [0, y + 0.12, z + 0.02], [0, y + 0.06, z - 0.07], 0.016);
  k.tube("metal", [0, y - 0.08, z + 0.02], [0, y - 0.08, z - 0.08], 0.02);
}

/** Field Tractor: long hood, big glass cab, yellow stripe and big rear fenders. */
function buildFieldTractor(k: Kit, m: Mounts) {
  const roof = ROOF_Y.midtractor;
  // Frame rails under everything, then the long narrow hood.
  k.box("dark", [0.32, 0.12, 0.92], [0, -0.52, 0.02], 0.02);
  k.loft("paint", [
    [0.02, 0.2, -0.5, 0.02],
    [0.32, 0.19, -0.5, 0.0],
    [0.5, 0.16, -0.48, -0.1],
  ]);
  k.box("dark", [0.27, 0.3, 0.03], [0, -0.3, 0.495], 0.01);
  for (let i = 0; i < 6; i++)
    k.box("metal", [0.025, 0.26, 0.02], [-0.1 + i * 0.04, -0.3, 0.505], 0.005);
  k.sides((s) => {
    k.box("lamp", [0.07, 0.05, 0.03], [s * 0.1, -0.1, 0.505], 0.01);
    // The stripe down the hood side.
    k.box("accent", [0.012, 0.045, 0.42], [s * 0.195, -0.12, 0.26], 0.005);
    k.box("red", [0.05, 0.06, 0.02], [s * 0.2, -0.2, -0.43], 0.008);
  });
  // Front weight stack hung on the nose.
  for (let i = 0; i < 4; i++)
    k.box("dark", [0.34, 0.055, 0.07], [0, -0.44 + i * 0.065, 0.53], 0.01);
  // Exhaust stack on the right of the hood and an air intake on the left.
  k.tube("metal", [-0.13, -0.02, 0.36], [-0.13, roof + 0.05, 0.36], 0.022);
  k.box("metal", [0.06, 0.02, 0.05], [-0.13, roof + 0.07, 0.36], 0.008);
  k.tube("dark", [0.13, -0.02, 0.24], [0.13, 0.12, 0.24], 0.03);
  // Cab sits over the rear axle.
  k.box("paint", [0.56, 0.12, 0.44], [0, -0.42, -0.2], 0.02);
  cab(k, { back: -0.42, front: 0.03, floor: -0.36, roof, half: 0.27 });
  // Steps up to the cab door on the left.
  for (let i = 0; i < 3; i++)
    k.box("metal", [0.1, 0.015, 0.08], [0.3, -0.45 - i * 0.07, -0.06], 0.005);
  // Axles and fenders: big over the rear drive wheels, small up front.
  k.tube("dark", [-m.x, m.y, m.fz], [m.x, m.y, m.fz], 0.03);
  k.tube("dark", [-m.x, m.y, m.rz], [m.x, m.y, m.rz], 0.04);
  wheelArch(k, m, m.rz, 0.16, 0.7);
  k.sides((s) =>
    k.box(
      "paint",
      [0.1, 0.03, m.lz * 2.2],
      [s * m.x, m.y + m.r + 0.05, m.fz],
      0.01,
    ),
  );
  threePointHitch(k, -0.5, -0.4);
}

/**
 * Giant 4WD Tractor: two frames joined by a pivot in the middle, a huge
 * engine up front, the cab over the joint and four equal fendered wheels.
 */
function buildArticulatedTractor(k: Kit, m: Mounts) {
  const roof = ROOF_Y.bigtractor;
  // Front frame: the big boxy engine hood and grille.
  k.box("dark", [0.3, 0.12, 0.42], [0, -0.52, 0.28], 0.02);
  k.loft("paint", [
    [0.14, 0.24, -0.5, 0.06],
    [0.4, 0.24, -0.5, 0.04],
    [0.52, 0.22, -0.46, -0.06],
  ]);
  k.box("dark", [0.38, 0.32, 0.03], [0, -0.26, 0.515], 0.01);
  for (let i = 0; i < 4; i++)
    k.box("metal", [0.34, 0.02, 0.02], [0, -0.38 + i * 0.08, 0.53], 0.005);
  k.sides((s) => {
    k.box("lamp", [0.08, 0.05, 0.03], [s * 0.16, -0.02, 0.52], 0.01);
    k.box("accent", [0.012, 0.05, 0.36], [s * 0.245, -0.1, 0.33], 0.005);
  });
  // Heavy front bumper weight.
  k.box("dark", [0.5, 0.1, 0.06], [0, -0.48, 0.55], 0.02);
  // Exhaust stack and an air precleaner bowl on top of the hood.
  k.tube("metal", [-0.15, 0.04, 0.32], [-0.15, roof + 0.1, 0.32], 0.026);
  k.tube("dark", [0.15, 0.04, 0.4], [0.15, 0.18, 0.4], 0.035);
  // The pivot: a fat vertical pin through two hinge plates.
  k.tube("dark", [0, -0.6, 0.0], [0, -0.3, 0.0], 0.05);
  k.box("metal", [0.26, 0.04, 0.14], [0, -0.55, 0.0], 0.01);
  k.box("metal", [0.26, 0.04, 0.14], [0, -0.36, 0.0], 0.01);
  k.sides((s) =>
    k.tube("metal", [s * 0.1, -0.45, 0.1], [s * 0.12, -0.45, -0.1], 0.02),
  );
  // Cab sits right over the joint so the driver sees both ends.
  k.box("paint", [0.5, 0.12, 0.3], [0, -0.42, 0.0], 0.02);
  cab(k, { back: -0.13, front: 0.15, floor: -0.36, roof, half: 0.22 });
  for (let i = 0; i < 4; i++)
    k.box("metal", [0.08, 0.015, 0.07], [0.26, -0.5 - i * 0.06, -0.04], 0.005);
  // Rear frame: fuel tank, rear deck and the heavy hitch.
  k.box("paint", [0.44, 0.3, 0.34], [0, -0.36, -0.3], 0.03);
  k.box("dark", [0.3, 0.12, 0.38], [0, -0.52, -0.28], 0.02);
  k.sides((s) =>
    k.box("dark", [0.06, 0.16, 0.22], [s * 0.24, -0.4, -0.26], 0.02),
  );
  k.sides((s) =>
    k.box("red", [0.05, 0.05, 0.02], [s * 0.18, -0.22, -0.475], 0.008),
  );
  threePointHitch(k, -0.48, -0.42);
  // Four big fenders, one per tire: front and rear are the same size.
  for (const z of [m.fz, m.rz]) {
    k.tube("dark", [-m.x, m.y, z], [m.x, m.y, z], 0.04);
    wheelArch(k, m, z, 0.15, 0.45);
  }
}

/**
 * Combine Harvester: wide grain header with a reel out front, feeder house,
 * cab up high, grain tank behind it and the long unloading auger folded
 * along the left side. The big one has a wider header and a taller tank.
 */
function buildCombine(k: Kit, m: Mounts, big: boolean) {
  const roof = ROOF_Y[big ? "bigcombine" : "combine"];
  const ground = m.y - m.r;
  const hw = big ? 0.95 : 0.78; // header half width, past the chassis on purpose
  const hz = 0.64; // header centre, just ahead of the front tires
  // Header: back wall, cutter bar, end plates and pointed crop dividers.
  k.box("paint", [hw * 2, 0.17, 0.025], [0, ground + 0.15, hz - 0.06], 0.01);
  k.box("dark", [hw * 2, 0.025, 0.13], [0, ground + 0.05, hz], 0.005);
  k.box("metal", [hw * 2, 0.012, 0.02], [0, ground + 0.06, hz + 0.065], 0.003);
  k.tube(
    "metal",
    [-hw + 0.03, ground + 0.1, hz - 0.02],
    [hw - 0.03, ground + 0.1, hz - 0.02],
    0.02,
  );
  k.sides((s) => {
    k.box("paint", [0.02, 0.17, 0.13], [s * hw, ground + 0.12, hz], 0.005);
    k.box(
      "accent",
      [0.05, 0.05, 0.06],
      [s * hw, ground + 0.06, hz + 0.09],
      0.01,
      [0.5, 0, 0],
    );
  });
  // The reel and its arms move: components/models/HarvesterRig.tsx.
  for (const x of [-hw + 0.06, hw - 0.06])
    k.tube("paint", [x, ground + 0.24, hz - 0.07], [x, ground + 0.3, hz + 0.01], 0.012);
  // Feeder house carries the crop up into the machine.
  k.box(
    "paint",
    [0.3, 0.16, 0.16],
    [0, ground + 0.24, 0.5],
    0.02,
    [-0.35, 0, 0],
  );
  // Main body and the stripe along it.
  k.box("paint", [0.62, 0.64, 0.8], [0, -0.2, -0.06], 0.03);
  k.sides((s) => {
    k.box("accent", [0.012, 0.05, 0.74], [s * 0.311, 0.0, -0.06], 0.005);
    // Round access hatches on the sides.
    k.box("dark", [0.012, 0.12, 0.08], [s * 0.311, -0.25, -0.22], 0.02);
    k.box("red", [0.04, 0.05, 0.015], [s * 0.26, 0.0, -0.46], 0.006);
  });
  // Cab perched up front, over the feeder house, with a platform and rails.
  k.box("paint", [0.46, 0.05, 0.2], [0, 0.13, 0.36], 0.015);
  cab(k, { back: 0.26, front: 0.5, floor: 0.15, roof, half: 0.21 });
  k.sides((s) =>
    k.tube("metal", [s * 0.23, 0.2, 0.27], [s * 0.23, 0.2, 0.47], 0.008),
  );
  // Ladder up the left side to the cab.
  k.tube("metal", [0.33, ground + 0.15, 0.3], [0.27, 0.14, 0.3], 0.01);
  k.tube("metal", [0.33, ground + 0.15, 0.24], [0.27, 0.14, 0.24], 0.01);
  for (let i = 0; i < 6; i++) {
    const t = i / 5,
      y = ground + 0.15 + t * (0.14 - ground - 0.15),
      x = 0.33 - t * 0.06;
    k.tube("metal", [x, y, 0.24], [x, y, 0.3], 0.007);
  }
  // Grain tank on top behind the cab, with a rim and a peek window.
  const tankTop = big ? 0.44 : 0.4;
  k.box(
    "paint",
    [big ? 0.62 : 0.58, tankTop - 0.12, 0.46],
    [0, (tankTop + 0.12) / 2, -0.06],
    0.02,
  );
  k.box(
    "dark",
    [big ? 0.56 : 0.52, 0.012, 0.4],
    [0, tankTop + 0.003, -0.06],
    0.004,
  );
  k.sides((s) =>
    k.tube(
      "metal",
      [s * (big ? 0.31 : 0.29), tankTop + 0.02, -0.29],
      [s * (big ? 0.31 : 0.29), tankTop + 0.02, 0.17],
      0.008,
    ),
  );
  k.box("glass", [0.15, 0.06, 0.012], [0, tankTop - 0.08, 0.172], 0.005);
  // The unloading pipe swings out to fill a trailer: HarvesterRig.tsx.
  // Engine deck, radiator grille and exhaust at the back.
  k.box("dark", [0.5, 0.04, 0.18], [0, 0.13, -0.38], 0.01);
  k.tube("metal", [-0.2, 0.12, -0.4], [-0.2, tankTop + 0.08, -0.4], 0.016);
  k.sides((s) =>
    k.box("dark", [0.012, 0.2, 0.16], [s * 0.311, -0.0, -0.34], 0.01),
  );
  // Straw chopper and spreader hanging off the tail.
  k.box("dark", [0.5, 0.12, 0.07], [0, -0.42, -0.48], 0.02);
  k.sides((s) =>
    k.box("metal", [0.18, 0.012, 0.08], [s * 0.14, -0.49, -0.53], 0.004, [
      0,
      s * 0.4,
      0,
    ]),
  );
  // Axles and fenders: big drive wheels up front, steering wheels behind.
  k.tube("dark", [-m.x, m.y, m.fz], [m.x, m.y, m.fz], 0.03);
  k.tube("dark", [-m.x, m.y, m.rz], [m.x, m.y, m.rz], 0.025);
  wheelArch(k, m, m.fz, 0.13, 0.4);
  k.sides((s) =>
    k.box(
      "paint",
      [0.1, 0.03, m.lz * 2.2],
      [s * m.x, m.y + m.r + 0.04, m.rz],
      0.01,
    ),
  );
  if (big)
    // The big one gets extension walls on the tank so it holds even more.
    k.sides((s) =>
      k.box(
        "metal",
        [0.012, 0.06, 0.42],
        [s * 0.3, tankTop + 0.05, -0.06],
        0.004,
        [0, 0, s * -0.3],
      ),
    );
}
