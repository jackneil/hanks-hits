/**
 * RV Town's motorhomes, campers and tents, built in meters with the same kit
 * as the other real bodies (carBodies.ts MeterKit, shapes.ts).
 *
 * Motorhomes (drawn by LandVehicleModel through METER_BODIES):
 *   - Class A: a 40-foot bus-style coach, full-width curved windshield,
 *     basement storage bays, a slide-out, roof air, awning and a back ladder.
 *   - Class B: a high-roof camper van, raked windshield, sliding door,
 *     solar panels and a roof fan.
 * Towed campers and tents (drawn by RvTrailerModel.tsx, ground at TRAILER_GROUND):
 *   fifth wheel, toy hauler, silver travel trailer, pop-up, teardrop, the
 *   rooftop tent trailer, and dome, cabin and family tents.
 *
 * Bucket keys: "paint" is the ride's color, "accent" a second fabric color,
 * the rest are the shared finishes (glass, gloss, dark, chrome, trim...).
 */
import * as THREE from "three";
import { MeterKit, type Wheels } from "./carBodies";
import { archPoints, lathe, roundLoft, sidePanel, type ZY } from "./shapes";
import { FLOOR_Y, GARAGE_FRONT_Z, REAR_Z, TOY_HAULER } from "../../lib/toyHaulerShape";

type K = MeterKit;

/** A window: black frame with the glass set into it, on a side (s = +1/-1). */
function sideWindow(k: K, s: number, x: number, y: number, z: number, h: number, l: number) {
  k.box("gloss", [0.03, h + 0.08, l + 0.08], [s * x, y, z], 0.04);
  k.box("glass", [0.034, h, l], [s * (x + 0.004), y, z], 0.04);
}

// ---------------------------------------------------------------------------
// Class A motorhome.
// ---------------------------------------------------------------------------

export function buildClassABody(k: K, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const zF = 6.1,
    zR = -6.1,
    hw = 1.27,
    roof = up(3.55);
  // Lower band: storage "basement" with the wheel arches cut in.
  const lower: ZY[] = [
    [zR, up(0.48)],
    ...archPoints(w.rz, w.y, w.r + 0.13, 12, up(0.48)),
    ...archPoints(w.fz, w.y, w.r + 0.13, 12, up(0.48)),
    [zF - 0.1, up(0.48)],
    [zF, up(0.7)],
    [zF, up(1.5)],
    [zR, up(1.5)],
  ];
  k.add("paint", sidePanel(lower, hw, 0.08));
  k.wellLiner(w.fz, w, w.r + 0.13, up(0.48), hw - 0.03);
  k.wellLiner(w.rz, w, w.r + 0.13, up(0.48), hw - 0.03);
  // The coach: square sides, a rounded roof edge, the front cap curving in.
  k.add(
    "paint",
    roundLoft([
      [zR, hw, up(1.45), roof, 0.18],
      [zF - 1.2, hw, up(1.45), roof, 0.18],
      [zF - 0.45, hw * 0.985, up(1.45), roof - 0.12, 0.28],
      [zF - 0.08, hw * 0.95, up(1.45), up(3.05), 0.34],
    ], 4),
  );
  // Full-width curved windshield over a dark dash, with the center pillar.
  k.box("gloss", [hw * 1.86, 1.55, 0.04], [0, up(2.25), zF + 0.0], 0.12, [-0.12, 0, 0]);
  k.box("glass", [hw * 1.8, 1.45, 0.04], [0, up(2.25), zF + 0.03], 0.1, [-0.12, 0, 0]);
  k.box("gloss", [0.06, 1.45, 0.05], [0, up(2.25), zF + 0.05], 0.02, [-0.12, 0, 0]);
  // Cap over the windshield with a light bar, wipers.
  k.box("paint", [hw * 1.84, 0.35, 0.3], [0, up(3.15), zF - 0.12], 0.12);
  for (let i = 0; i < 5; i++) k.box("amber", [0.08, 0.05, 0.03], [-0.5 + i * 0.25, up(3.2), zF + 0.03], 0.015);
  k.sides((s) => k.tube("dark", [s * 0.15, up(1.55), zF + 0.05], [s * 0.75, up(1.95), zF + 0.08], 0.012));
  // Front fascia: grille, headlights, chrome bumper, logo badge.
  k.box("dark", [1.6, 0.42, 0.05], [0, up(1.05), zF + 0.02], 0.05);
  for (let i = 0; i < 6; i++) k.box("chrome", [1.5, 0.02, 0.06], [0, up(0.88 + i * 0.07), zF + 0.04], 0.005);
  k.sides((s) => {
    k.lamp("lamp", [0.42, 0.2, 0.05], [s * 0.98, up(1.05), zF + 0.02]);
    k.box("amber", [0.16, 0.08, 0.04], [s * 0.98, up(0.86), zF + 0.03], 0.02);
  });
  k.box("chrome", [hw * 1.95, 0.24, 0.24], [0, up(0.62), zF + 0.06], 0.08, undefined, 2);
  k.box("chrome", [0.42, 0.14, 0.03], [0, up(1.36), zF + 0.03], 0.06);
  // Big bus mirrors on arms.
  k.sides((s) => {
    k.tube("dark", [s * hw, up(2.9), zF - 0.2], [s * (hw + 0.35), up(2.75), zF + 0.35], 0.025);
    k.box("dark", [0.14, 0.5, 0.22], [s * (hw + 0.38), up(2.45), zF + 0.38], 0.04);
    k.box("glass", [0.02, 0.42, 0.17], [s * (hw + 0.38), up(2.45), zF + 0.27], 0.02);
  });
  // Driver and passenger side windows, the window band down the coach.
  k.sides((s) => {
    sideWindow(k, s, hw, up(2.4), zF - 1.0, 0.85, 1.1);
    for (const z of [2.4, 0.4, -2.0, -4.6]) sideWindow(k, s, hw, up(2.5), z, 0.75, z === 0.4 ? 1.8 : 1.2);
    // Swoosh graphics: three swept stripes from the nose to the tail.
    for (let i = 0; i < 3; i++)
      k.box(i === 1 ? "red" : "dark", [0.012, 0.09, 10.2], [s * (hw + 0.005), up(1.75 + i * 0.16), -0.4], 0.004, [0.035 * (i + 1) * 0.3, 0, 0]);
    // Storage bay doors in the basement.
    for (let i = 0; i < 4; i++) k.box("trim", [0.012, 0.62, 1.05], [s * (hw + 0.006), up(1.0), 1.55 - i * 1.2], 0.03);
    k.box("red", [0.04, 0.32, 0.12], [s * (hw - 0.04), up(1.6), zR - 0.02], 0.02);
  });
  // Entry door on the curb side (-X), with its window and grab rail, and the step.
  k.box("trim", [0.03, 2.0, 0.78], [-hw - 0.01, up(2.05), zF - 2.3], 0.03);
  k.box("glass", [0.035, 0.45, 0.5], [-hw - 0.014, up(2.6), zF - 2.3], 0.03);
  k.box("chrome", [0.03, 0.03, 0.12], [-hw - 0.03, up(1.95), zF - 2.62], 0.01);
  k.box("metal", [0.32, 0.05, 0.7], [-hw - 0.16, up(0.62), zF - 2.3], 0.01);
  // The slide-outs and the awnings move: components/models/RvExtrasModel.tsx (lib/rvExtras.ts).
  // Roof: two air conditioners, vents, a satellite dish, edge rails.
  for (const z of [2.6, -2.2]) {
    k.box("trim", [0.75, 0.3, 1.0], [0, roof + 0.15, z], 0.1);
    k.box("dark", [0.6, 0.05, 0.8], [0, roof + 0.31, z], 0.02);
  }
  for (const z of [0.4, -4.2]) k.box("trim", [0.42, 0.1, 0.42], [0, roof + 0.05, z], 0.03);
  k.add("trim", lathe([[0.32, 0], [0.3, 0.05], [0, 0.16]], [0.6, roof + 0.02, -0.4], "y", 16));
  // Back cap: rear window, tail lamps, ladder, spare-wheel cover, hitch.
  k.box("gloss", [1.4, 0.42, 0.03], [0, up(3.0), zR - 0.01], 0.05);
  k.box("glass", [1.32, 0.34, 0.03], [0, up(3.0), zR - 0.02], 0.04);
  k.sides((s) => k.box("red", [0.18, 0.45, 0.05], [s * (hw - 0.18), up(1.35), zR - 0.02], 0.03));
  k.tube("chrome", [0.7, up(1.6), zR - 0.08], [0.7, roof, zR - 0.08], 0.02);
  k.tube("chrome", [1.0, up(1.6), zR - 0.08], [1.0, roof, zR - 0.08], 0.02);
  for (let i = 0; i < 7; i++) k.tube("chrome", [0.7, up(1.75 + i * 0.27), zR - 0.08], [1.0, up(1.75 + i * 0.27), zR - 0.08], 0.012);
  k.box("chrome", [hw * 1.9, 0.2, 0.2], [0, up(0.65), zR - 0.05], 0.06);
  k.box("dark", [0.12, 0.1, 0.3], [0, up(0.55), zR - 0.2], 0.02);
  // Mud flaps behind the rear wheels and a chrome side step under the door.
  k.sides((s) => k.box("rubber", [0.04, 0.45, 0.4], [s * (w.x + 0.05), up(0.4), w.rz - w.r - 0.35], 0.02));
  // The driver sits up front on the left, behind the big windshield.
  k.driverSeat({ pelvis: [0.62, up(1.75), zF - 1.05], wheel: [0.62, up(2.12), zF - 0.62], tilt: -1.1, radius: 0.24 });
}

// ---------------------------------------------------------------------------
// Class B camper van.
// ---------------------------------------------------------------------------

export function buildClassBBody(k: K, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const zF = 3.47,
    zR = -3.47,
    hw = 1.0;
  const shell: ZY[] = [
    [zR, up(0.5)],
    ...archPoints(w.rz, w.y, w.r + 0.1, 12, up(0.5)),
    ...archPoints(w.fz, w.y, w.r + 0.1, 12, up(0.5)),
    [zF - 0.05, up(0.5)],
    [zF, up(0.62)],
    [zF, up(0.98)],
    [zF - 0.2, up(1.14)],
    [zF - 0.85, up(1.3)],
    [zF - 1.55, up(2.02)],
    [zF - 1.8, up(2.62)],
    [zF - 2.05, up(2.7)],
    [zR + 0.06, up(2.7)],
    [zR, up(2.6)],
  ];
  k.add("paint", sidePanel(shell, hw, 0.07));
  k.wellLiner(w.fz, w, w.r + 0.1, up(0.5), hw - 0.03);
  k.wellLiner(w.rz, w, w.r + 0.1, up(0.5), hw - 0.03);
  // Raked windshield, set on a dark backing so it reads as glass.
  const run = 0.7,
    rise = 0.72,
    tilt = Math.atan2(rise, run),
    len = Math.hypot(run, rise);
  const wz = zF - 0.85 - run / 2,
    wy = up(1.3 + rise / 2);
  k.box("gloss", [hw * 1.9, 0.03, len], [0, wy + 0.02, wz + 0.02], 0.04, [tilt, 0, 0]);
  k.box("glass", [hw * 1.82, 0.03, len - 0.06], [0, wy + 0.035, wz + 0.035], 0.04, [tilt, 0, 0]);
  // Black front: grille, bumper, headlights, fog lamps, the badge.
  k.box("dark", [1.3, 0.32, 0.05], [0, up(0.88), zF + 0.01], 0.05);
  k.box("chrome", [0.28, 0.14, 0.03], [0, up(0.9), zF + 0.04], 0.07);
  k.box("dark", [hw * 2, 0.3, 0.2], [0, up(0.6), zF + 0.04], 0.08);
  k.sides((s) => {
    k.lamp("lamp", [0.36, 0.14, 0.05], [s * 0.72, up(1.0), zF - 0.05], [-0.25, 0, 0]);
    k.box("lamp", [0.1, 0.06, 0.03], [s * 0.7, up(0.58), zF + 0.12], 0.02);
  });
  // Cab door windows, the sliding door, two coach windows a side, mirrors.
  k.sides((s) => {
    sideWindow(k, s, hw, up(1.62), zF - 1.3, 0.5, 0.7);
    k.tube("dark", [s * hw, up(1.45), zF - 0.95], [s * (hw + 0.22), up(1.5), zF - 0.88], 0.02);
    k.box("dark", [0.06, 0.3, 0.18], [s * (hw + 0.24), up(1.55), zF - 0.88], 0.02);
    sideWindow(k, s, hw, up(1.9), -0.2, 0.5, 0.9);
    sideWindow(k, s, hw, up(1.9), -2.3, 0.5, 0.75);
    k.box("dark", [0.012, 0.22, zF - zR - 0.4], [s * (hw + 0.004), up(0.62), 0], 0.02);
    k.box("red", [0.05, 0.4, 0.1], [s * (hw - 0.05), up(1.3), zR - 0.01], 0.02);
  });
  // Sliding door seam and rail on the curb side.
  k.box("gap", [0.012, 1.7, 0.012], [-hw - 0.006, up(1.45), 0.75], 0.002);
  k.box("gap", [0.012, 1.7, 0.012], [-hw - 0.006, up(1.45), -0.9], 0.002);
  k.box("dark", [0.02, 0.03, 2.2], [-hw - 0.01, up(2.1), -0.4], 0.01);
  // Back: split doors, windows, the spare and a ladder to the roof.
  k.box("gap", [0.012, 1.8, 0.012], [0, up(1.55), zR - 0.006], 0.002);
  k.sides((s) => {
    k.box("gloss", [0.62, 0.45, 0.03], [s * 0.4, up(2.05), zR - 0.01], 0.04);
    k.box("glass", [0.56, 0.38, 0.03], [s * 0.4, up(2.05), zR - 0.02], 0.03);
  });
  k.box("dark", [hw * 2, 0.22, 0.16], [0, up(0.58), zR - 0.05], 0.06);
  k.tube("metal", [0.75, up(0.9), zR - 0.08], [0.75, up(2.68), zR - 0.08], 0.018);
  k.tube("metal", [0.95, up(0.9), zR - 0.08], [0.95, up(2.68), zR - 0.08], 0.018);
  for (let i = 0; i < 6; i++) k.tube("metal", [0.75, up(1.05 + i * 0.3), zR - 0.08], [0.95, up(1.05 + i * 0.3), zR - 0.08], 0.01);
  // Roof: solar panels, a fan, the awning box on the curb side.
  for (const z of [0.6, -0.9])
    k.box("gloss", [1.5, 0.04, 1.2], [0, up(2.74), z], 0.02);
  for (const z of [0.6, -0.9]) for (let i = 1; i < 4; i++) k.box("metal", [1.5, 0.045, 0.01], [0, up(2.745), z - 0.6 + i * 0.3], 0.002);
  k.box("trim", [0.45, 0.14, 0.45], [0, up(2.76), -2.4], 0.05);
  // The driver sits behind the windshield on the left.
  k.driverSeat({ pelvis: [0.45, up(1.12), zF - 1.75], wheel: [0.45, up(1.45), zF - 1.32], tilt: -1.15, radius: 0.2 });
}

// ---------------------------------------------------------------------------
// Towed campers and tents.
// ---------------------------------------------------------------------------

/** The ground under a towed camper, relative to its body origin. */
export const TRAILER_GROUND = -0.56;
/** Where each camper's wheels sit (z offsets of its axles) and tire size. */
export const TRAILER_AXLES: Record<string, { z: number[]; r: number; x: number }> = {
  // Tucked under the body (x inside the sides)...
  fifthwheel: { z: [-1.1, -2.05], r: 0.38, x: 1.0 },
  toyhauler: { z: [-0.4, -1.35, -2.3], r: 0.38, x: 1.0 },
  silverstream: { z: [-0.45], r: 0.36, x: 0.95 },
  popup: { z: [-0.2], r: 0.34, x: 0.85 },
  // ...or out beside it under fenders.
  teardrop: { z: [-0.2], r: 0.34, x: 0.98 },
  tentroof: { z: [-0.25], r: 0.4, x: 1.06 },
  tentdome: { z: [], r: 0, x: 0 },
  tentcabin: { z: [], r: 0, x: 0 },
  tentfamily: { z: [], r: 0, x: 0 },
};

/** A-frame tongue, coupler, jack and two propane tanks. */
function tongue(k: K, front: number, y: number, tanks = true) {
  const tip = front + 1.3;
  k.sides((s) => k.tube("frame", [s * 0.55, y, front], [0, y, tip - 0.1], 0.045));
  k.box("metal", [0.12, 0.1, 0.3], [0, y + 0.02, tip], 0.03);
  k.tube("dark", [0.16, y + 0.4, tip - 0.45], [0.16, y - 0.45, tip - 0.45], 0.04);
  if (tanks) k.sides((s) => k.add("trim", lathe([[0.15, 0], [0.16, 0.05], [0.16, 0.45], [0.12, 0.52], [0, 0.55]], [s * 0.18, y + 0.05, front + 0.45], "y", 14)));
}

function fenders(k: K, hw: number, zs: number[], r: number, y: number) {
  k.sides((s) => {
    const mid = zs.reduce((a, b) => a + b, 0) / Math.max(1, zs.length);
    const span = (zs.length > 1 ? Math.abs(zs[0] - zs[zs.length - 1]) : 0) + r * 2.3;
    k.box("dark", [0.03, 0.12, span], [s * (hw + 0.02), y + r + 0.12, mid], 0.02);
  });
}

/** Rounded travel-trailer shell: box with a curved front cap. */
function shell(k: K, key: string, len: number, hw: number, bottom: number, top: number, frontRound = 0.6, rearRound = 0.15) {
  k.add(
    key,
    roundLoft([
      [-len / 2, hw, bottom, top - rearRound * 0.4, 0.14],
      [-len / 2 + rearRound, hw, bottom, top, 0.16],
      [len / 2 - frontRound, hw, bottom, top, 0.16],
      [len / 2 - frontRound * 0.35, hw * 0.98, bottom + 0.04, top - frontRound * 0.45, 0.3],
      [len / 2, hw * 0.92, bottom + 0.1, top - frontRound * 1.1, 0.34],
    ], 4),
  );
}

function sideStripes(k: K, hw: number, len: number, y: number) {
  k.sides((s) => {
    k.box("red", [0.012, 0.09, len - 0.5], [s * (hw + 0.004), y, -0.1], 0.004);
    k.box("dark", [0.012, 0.05, len - 0.5], [s * (hw + 0.004), y - 0.12, -0.1], 0.004);
  });
}

function entryDoor(k: K, hw: number, z: number, bottom: number, h = 1.95) {
  k.box("trim", [0.03, h, 0.66], [-hw - 0.01, bottom + h / 2 + 0.05, z], 0.03);
  k.box("glass", [0.035, 0.35, 0.3], [-hw - 0.014, bottom + h * 0.78, z], 0.02);
  k.box("chrome", [0.03, 0.03, 0.1], [-hw - 0.03, bottom + h * 0.5, z - 0.22], 0.01);
  k.box("metal", [0.28, 0.04, 0.6], [-hw - 0.14, bottom - 0.2, z], 0.01);
}

export function buildFifthWheel(k: K) {
  const G = TRAILER_GROUND,
    L = 9.6,
    hw = 1.25,
    bottom = G + 0.82,
    top = G + 3.85;
  shell(k, "paint", L, hw, bottom, top, 0.5, 0.2);
  // The gooseneck: the front of the camper reaching forward over the truck bed.
  const neckBottom = G + 1.45;
  k.add(
    "paint",
    roundLoft([
      [L / 2 - 0.3, hw, neckBottom, top - 0.05, 0.2],
      [L / 2 + 1.2, hw * 0.98, neckBottom, top - 0.25, 0.3],
      [L / 2 + 1.75, hw * 0.92, neckBottom + 0.12, top - 0.75, 0.45],
    ], 4),
  );
  // Pin box down to the hitch, and the landing legs.
  k.box("dark", [0.35, 0.5, 0.45], [0, neckBottom - 0.25, L / 2 + 1.0], 0.04);
  k.sides((s) => k.tube("metal", [s * 0.9, neckBottom, L / 2 + 0.2], [s * 0.9, G + 0.05, L / 2 + 0.2], 0.05));
  // Bedroom window in the nose, the big rear window, side windows.
  k.box("gloss", [1.5, 0.4, 0.04], [0, top - 0.6, L / 2 + 1.72], 0.06, [0.4, 0, 0]);
  k.box("glass", [1.42, 0.32, 0.04], [0, top - 0.6, L / 2 + 1.74], 0.05, [0.4, 0, 0]);
  k.box("gloss", [1.6, 0.6, 0.03], [0, G + 2.6, -L / 2 - 0.01], 0.05);
  k.box("glass", [1.52, 0.52, 0.03], [0, G + 2.6, -L / 2 - 0.02], 0.04);
  k.sides((s) => {
    for (const z of [3.6, 1.0, -1.8, -3.6]) sideWindow(k, s, hw, G + 2.6, z, 0.7, z === 1.0 ? 1.6 : 1.0);
    // Swoosh graphics and the storage hatch under the nose.
    for (let i = 0; i < 3; i++) k.box(i === 1 ? "red" : "dark", [0.012, 0.08, L - 1], [s * (hw + 0.005), G + 1.5 + i * 0.15, -0.3], 0.004, [0.02 * (i + 1), 0, 0]);
    k.box("trim", [0.012, 0.5, 1.0], [s * (hw + 0.006), G + 1.15, 3.9], 0.03);
    k.box("red", [0.04, 0.3, 0.12], [s * (hw - 0.05), G + 1.2, -L / 2 - 0.01], 0.02);
  });
  // The slide-outs and the awnings move: components/models/RvExtrasModel.tsx (lib/rvExtras.ts).
  entryDoor(k, hw, 2.2, bottom);
  // Roof air, vents, ladder and the rolled awning.
  for (const z of [2.0, -2.2]) k.box("trim", [0.72, 0.28, 0.95], [0, top + 0.14, z], 0.1);
  k.box("trim", [0.4, 0.08, 0.4], [0, top + 0.04, 0], 0.03);
  k.tube("chrome", [0.7, G + 1.0, -L / 2 - 0.08], [0.7, top, -L / 2 - 0.08], 0.02);
  k.tube("chrome", [0.95, G + 1.0, -L / 2 - 0.08], [0.95, top, -L / 2 - 0.08], 0.02);
  for (let i = 0; i < 9; i++) k.tube("chrome", [0.7, G + 1.2 + i * 0.3, -L / 2 - 0.08], [0.95, G + 1.2 + i * 0.3, -L / 2 - 0.08], 0.012);
  k.box("chrome", [hw * 1.9, 0.14, 0.14], [0, G + 0.62, -L / 2 - 0.06], 0.04);
}

/**
 * The toy hauler (lib/toyHauler.ts): a 46-foot fifth wheel, the living area up
 * front under the gooseneck and a 9.6 m garage in back with an open rear for
 * the vault door. The door, the patio rails, the stairs and the lights move,
 * so they are built separately (toyHaulerDoor, toyHaulerRail...) and hinged in
 * components/ToyHaulerModel.tsx.
 */
export function buildToyHauler(k: K) {
  const G = TRAILER_GROUND,
    L = TOY_HAULER.length,
    hw = TOY_HAULER.halfWidth,
    bottom = G + 0.75,
    floor = FLOOR_Y,
    top = G + TOY_HAULER.height,
    rear = REAR_Z,
    front = GARAGE_FRONT_Z,
    mid = (rear + front) / 2,
    depth = front - rear,
    inner = TOY_HAULER.innerHalfWidth;
  // Living area: the rounded shell from the garage wall to the front cap.
  k.add(
    "paint",
    roundLoft([
      [front, hw, bottom, top, 0.16],
      [L / 2 - 0.5, hw, bottom, top, 0.16],
      [L / 2 - 0.18, hw * 0.98, bottom + 0.04, top - 0.22, 0.3],
      [L / 2, hw * 0.92, bottom + 0.1, top - 0.55, 0.34],
    ], 4),
  );
  // The gooseneck: the bedroom reaching forward over the truck bed.
  const neckBottom = G + 1.45;
  k.add(
    "paint",
    roundLoft([
      [L / 2 - 0.3, hw, neckBottom, top - 0.05, 0.2],
      [L / 2 + 1.2, hw * 0.98, neckBottom, top - 0.25, 0.3],
      [L / 2 + 1.75, hw * 0.92, neckBottom + 0.12, top - 0.75, 0.45],
    ], 4),
  );
  k.box("dark", [0.35, 0.5, 0.45], [0, neckBottom - 0.25, L / 2 + 1.0], 0.04);
  k.sides((s) => k.tube("metal", [s * 0.9, neckBottom, L / 2 + 0.2], [s * 0.9, G + 0.05, L / 2 + 0.2], 0.05));
  k.box("gloss", [1.5, 0.4, 0.04], [0, top - 0.6, L / 2 + 1.72], 0.06, [0.4, 0, 0]);
  k.box("glass", [1.42, 0.32, 0.04], [0, top - 0.6, L / 2 + 1.74], 0.05, [0.4, 0, 0]);
  // Garage walls, roof and floor: open at the back for the vault.
  k.sides((s) => {
    k.box("paint", [0.06, top - bottom, depth], [s * (hw - 0.03), (top + bottom) / 2, mid], 0.02);
    // Inside: light wall panels and a rubber kick strip.
    k.box("headliner", [0.02, TOY_HAULER.headroom, depth - 0.04], [s * (inner + 0.02), floor + TOY_HAULER.headroom / 2, mid], 0.005);
    k.box("dark", [0.025, 0.3, depth - 0.04], [s * (inner + 0.005), floor + 0.15, mid], 0.005);
    // E-track rails for tie-downs, and the rounded roof edge along the whole box.
    for (const y of [0.9, 1.6]) k.box("metal", [0.02, 0.05, depth - 0.3], [s * (inner + 0.002), floor + y, mid], 0.004);
    k.tube("trim", [s * (hw - 0.05), top - 0.05, rear + 0.05], [s * (hw - 0.05), top - 0.05, L / 2 - 0.5], 0.07);
  });
  k.box("paint", [2 * hw - 0.02, 0.08, depth], [0, top - 0.04, mid], 0.02);
  k.box("headliner", [2 * inner, 0.03, depth - 0.04], [0, floor + TOY_HAULER.headroom, mid], 0.005);
  k.box("dark", [2 * hw - 0.04, 0.2, depth], [0, floor - 0.1, mid], 0.02);
  // Diamond-plate floor with tie-down D-rings.
  k.box("metal", [2 * inner - 0.02, 0.012, depth - 0.06], [0, floor + 0.006, mid], 0.003);
  for (let i = 0; i < 4; i++)
    k.sides((s) => {
      const ring = new THREE.TorusGeometry(0.06, 0.014, 6, 14);
      ring.rotateX(Math.PI / 2 - 0.5);
      ring.translate(s * (inner - 0.25), floor + 0.05, rear + 1.2 + i * 2.4);
      k.add("chrome", ring);
      k.box("dark", [0.12, 0.02, 0.08], [s * (inner - 0.25), floor + 0.014, rear + 1.2 + i * 2.4], 0.005);
    });
  // The garage's front wall (cabinets and a door into the living area).
  k.box("cabin", [2 * inner, TOY_HAULER.headroom, 0.04], [0, floor + TOY_HAULER.headroom / 2, front - 0.03], 0.005);
  k.box("wood", [1.6, 0.7, 0.4], [-0.35, floor + 2.2, front - 0.24], 0.02);
  k.box("gap", [0.78, 2.0, 0.02], [0.7, floor + 1.0, front - 0.06], 0.01);
  k.box("chrome", [0.03, 0.03, 0.12], [0.4, floor + 1.0, front - 0.1], 0.01);
  // The rear: a header over the opening, corner posts, tail lights and bumper.
  const opening = TOY_HAULER.door;
  k.box("paint", [2 * hw, top - (floor + opening), 0.08], [0, (top + floor + opening) / 2, rear + 0.04], 0.02);
  k.sides((s) => {
    k.box("dark", [hw - inner + 0.02, top - bottom, 0.1], [s * (inner + (hw - inner) / 2), (top + bottom) / 2, rear + 0.05], 0.02);
    k.box("red", [0.05, 0.32, 0.05], [s * (hw - 0.05), bottom + 0.35, rear - 0.02], 0.02);
    k.box("amber", [0.05, 0.1, 0.05], [s * (hw - 0.05), bottom + 0.6, rear - 0.02], 0.02);
  });
  k.box("chrome", [2 * hw - 0.1, 0.12, 0.12], [0, bottom - 0.12, rear - 0.1], 0.03);
  // Sides: windows up front, a garage side door, racing graphics.
  k.sides((s) => {
    for (const z of [6.0, 4.1]) sideWindow(k, s, hw, G + 2.55, z, 0.62, 1.1);
    sideWindow(k, s, hw, G + 2.7, -2.6, 0.5, 1.4);
    k.box("accent", [0.012, 0.32, 6.2], [s * (hw + 0.005), G + 1.75, -1.6], 0.01, [0.22, 0, 0]);
    k.box("red", [0.012, 0.14, 5.8], [s * (hw + 0.006), G + 1.35, -1.9], 0.01, [0.22, 0, 0]);
    k.box("dark", [0.012, 0.06, L - 1.2], [s * (hw + 0.006), G + 1.0, 0], 0.004);
  });
  k.box("trim", [0.03, 1.95, 0.85], [hw + 0.01, floor + 1.0, -1.0], 0.03);
  k.box("glass", [0.035, 0.4, 0.4], [hw + 0.014, floor + 1.6, -1.0], 0.02);
  entryDoor(k, hw, 3.2, bottom + 0.25);
  // Roof air, vents, the generator hatch and the rolled awning.
  for (const z of [4.5, 0.5, -3.5]) k.box("trim", [0.72, 0.28, 0.95], [0, top + 0.14, z], 0.1);
  k.box("trim", [0.03, 0.45, 0.8], [hw + 0.01, bottom + 0.3, 5.2], 0.02);
  // (The awning and its roller: components/models/RvExtrasModel.tsx.)
  k.box("red", [0.04, 0.18, 0.18], [-hw - 0.02, bottom + 0.35, -4.0], 0.03);
}

/** The ramp door, hinged at the floor's back edge: built lying flat (the patio), deck up, reaching back along -z. */
export function buildToyHaulerDoor(k: K) {
  const w = 2 * TOY_HAULER.innerHalfWidth,
    len = TOY_HAULER.door;
  k.box("paint", [w, 0.08, len], [0, -0.04, -len / 2], 0.02);
  // The deck: aluminum tread plate with rubber traction bars for the ramp.
  k.box("metal", [w - 0.1, 0.012, len - 0.1], [0, 0.006, -len / 2], 0.003);
  for (let z = -0.25; z > -len + 0.1; z -= 0.3) k.box("dark", [w - 0.2, 0.02, 0.05], [0, 0.016, z], 0.005);
  // Outside face (it faces out when the vault is shut): a graphic and the latches.
  k.box("accent", [w - 0.3, 0.008, 0.28], [0, -0.084, -len * 0.62], 0.004);
  k.box("red", [w - 0.3, 0.008, 0.1], [0, -0.084, -len * 0.5], 0.004);
  k.sides((s) => k.box("chrome", [0.08, 0.03, 0.18], [s * (w / 2 - 0.1), -0.09, -len + 0.15], 0.01));
  // The cable mounts at the tip.
  k.sides((s) => k.box("dark", [0.06, 0.06, 0.1], [s * (w / 2 - 0.04), 0.04, -len + 0.08], 0.01));
}

/** One side rail of the patio, upright, standing on the deck edge (hinge at the origin). */
export function buildToyHaulerRail(k: K) {
  const len = TOY_HAULER.door - 0.1;
  for (let i = 0; i <= 5; i++) k.box("dark", [0.04, 1.0, 0.04], [0, 0.5, -0.05 - (len * i) / 5], 0.01);
  k.tube("metal", [0, 1.0, -0.05], [0, 1.0, -0.05 - len], 0.025);
  k.tube("metal", [0, 0.55, -0.05], [0, 0.55, -0.05 - len], 0.018);
}
/** A short end rail beside the stair gate (`span` meters across x, toward the middle). */
export function buildToyHaulerEndRail(k: K, span: number) {
  k.box("dark", [0.04, 1.0, 0.04], [0, 0.5, 0], 0.01);
  k.box("dark", [0.04, 1.0, 0.04], [span, 0.5, 0], 0.01);
  k.tube("metal", [0, 1.0, 0], [span, 1.0, 0], 0.025);
  k.tube("metal", [0, 0.55, 0], [span, 0.55, 0], 0.018);
}
/** The fold-down steps, hanging from the deck's tip down to the ground. */
export function buildToyHaulerStairs(k: K) {
  const drop = TOY_HAULER.floor,
    run = 1.0;
  k.sides((s) => k.box("dark", [0.05, 0.12, Math.hypot(drop, run)], [s * 0.36, -drop / 2, -run / 2], 0.01, [-Math.atan2(drop, run), 0, 0]));
  for (let i = 1; i <= 4; i++) k.box("metal", [0.7, 0.035, 0.26], [0, -(drop * i) / 5, -(run * i) / 5], 0.008);
}
/** The patio lights (the strip over the opening) and the garage ceiling lights. */
export function buildToyHaulerLights(k: K) {
  const floor = FLOOR_Y;
  for (let i = 0; i < 9; i++) k.box("lamp", [0.12, 0.05, 0.05], [-1.0 + i * 0.25, floor + TOY_HAULER.door + 0.07, REAR_Z - 0.03], 0.01);
  for (let i = 0; i < 4; i++) k.box("lamp", [0.9, 0.025, 0.18], [0, floor + TOY_HAULER.headroom - 0.02, REAR_Z + 1.2 + i * 2.4], 0.01);
}

export function buildSilverStream(k: K) {
  const G = TRAILER_GROUND,
    L = 6.9,
    hw = 1.2,
    bottom = G + 0.78,
    top = G + 2.9;
  // The silver jelly bean: every section rounded, both ends tucked in.
  const sections: number[][] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12,
      z = -L / 2 + t * L;
    const end = Math.min(t, 1 - t) / 0.18;
    const k2 = Math.min(1, end);
    const ease = Math.sin((k2 * Math.PI) / 2);
    sections.push([z, hw * (0.72 + 0.28 * ease), bottom + 0.1 * (1 - ease), bottom + (top - bottom) * (0.62 + 0.38 * ease), 0.55 + 0.1 * (1 - ease)]);
  }
  k.add("metal", roundLoft(sections, 5));
  // Rivet seams wrapped over the body.
  for (let i = 1; i < 12; i++) {
    const z = -L / 2 + (i / 12) * L;
    k.sides((s) => k.box("chrome", [0.01, (top - bottom) * 0.62, 0.012], [s * (hw - 0.02), bottom + (top - bottom) * 0.45, z], 0.003));
  }
  tongue(k, L / 2, G + 0.6);
  // The wraparound front window band, side windows with eyebrows, the door.
  k.box("gloss", [hw * 1.4, 0.38, 0.04], [0, G + 2.05, L / 2 - 0.05], 0.1, [-0.45, 0, 0]);
  k.box("glass", [hw * 1.32, 0.3, 0.04], [0, G + 2.05, L / 2 - 0.03], 0.08, [-0.45, 0, 0]);
  k.sides((s) => {
    for (const z of [1.6, -0.4, -2.2]) {
      sideWindow(k, s, hw - 0.02, G + 2.0, z, 0.5, 0.75);
      k.box("chrome", [0.07, 0.03, 0.85], [s * (hw + 0.03), G + 2.32, z], 0.01);
    }
    k.box("red", [0.05, 0.12, 0.25], [s * (hw - 0.3), G + 1.2, -L / 2 + 0.08], 0.03);
  });
  k.box("chrome", [0.03, 1.7, 0.62], [-hw + 0.01, bottom + 0.9, 0.6], 0.05);
  k.box("glass", [0.035, 0.3, 0.28], [-hw + 0.005, bottom + 1.4, 0.6], 0.1);
  // The "Silver Streak" badge: a chrome oval with a red stripe.
  k.box("chrome", [0.02, 0.18, 0.7], [hw - 0.04, G + 1.45, 2.2], 0.08);
  k.box("red", [0.025, 0.04, 0.6], [hw - 0.035, G + 1.45, 2.2], 0.01);
  k.box("trim", [0.5, 0.18, 0.6], [0, top + 0.05, -0.6], 0.08);
}

export function buildPopup(k: K) {
  const G = TRAILER_GROUND,
    L = 4.3,
    hw = 1.05,
    base = G + 0.72,
    deck = G + 1.5;
  // Hard-sided lower box and the lifted roof on its corner posts.
  k.box("paint", [hw * 2, deck - base, L], [0, (base + deck) / 2, 0], 0.08);
  sideStripes(k, hw, L, base + 0.55);
  k.box("paint", [hw * 2 + 0.05, 0.16, L + 0.05], [0, G + 2.35, 0], 0.06);
  // Canvas walls between, with screen windows.
  k.box("headliner", [hw * 2 - 0.1, G + 2.28 - deck, L - 0.1], [0, (deck + G + 2.28) / 2, 0], 0.04);
  k.sides((s) => k.box("gloss", [0.02, 0.45, 1.6], [s * (hw - 0.04), G + 1.85, 0], 0.05));
  // Bunk ends sliding out front and back, canvas tents over them.
  for (const end of [-1, 1]) {
    const z = end * (L / 2 + 0.75);
    k.box("paint", [hw * 1.9, 0.08, 1.5], [0, deck - 0.05, z], 0.02);
    k.add("headliner", roundLoft([[z - 0.75, hw * 0.92, deck, G + 2.2, 0.35], [z + 0.75, hw * 0.92, deck, G + 2.2, 0.35]], 4));
    k.box("gloss", [hw * 1.3, 0.35, 0.02], [0, G + 1.85, z + end * 0.76], 0.06);
    k.tube("metal", [0, deck - 0.05, z + end * 0.7], [0, G + 0.05, z + end * 0.7], 0.03);
  }
  tongue(k, L / 2, G + 0.55, false);
  entryDoor(k, hw, -0.6, base, 1.6);
}

export function buildTeardrop(k: K) {
  const G = TRAILER_GROUND,
    L = 3.3,
    hw = 0.82,
    bottom = G + 0.45;
  // The teardrop profile: round nose, high crown, a long slope to the tail.
  const profile: ZY[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24,
      a = Math.PI * t;
    // Nose arc at the front, then the slope down to the back.
    const z = L / 2 - 0.75 + Math.cos(a) * 0.75 - (t > 0.5 ? (t - 0.5) * 2 * (L - 1.5) : 0);
    const y = bottom + 0.6 + Math.sin(a) * 0.5 + (t > 0.5 ? -0.15 * (t - 0.5) : 0);
    profile.push([Math.max(-L / 2, z), y]);
  }
  profile.push([-L / 2, bottom + 0.45], [-L / 2 + 0.1, bottom], [L / 2 - 0.2, bottom], [L / 2, bottom + 0.4]);
  k.add("paint", sidePanel(profile, hw, 0.06));
  // Chrome-rimmed round door window, the galley hatch, roof rack.
  k.sides((s) => {
    k.box("dark", [0.02, 0.95, 0.75], [s * (hw + 0.005), bottom + 0.6, 0.25], 0.1);
    k.add("chrome", lathe([[0, -0.01], [0.2, -0.01], [0.2, 0.01], [0, 0.01]], [s * (hw + 0.01), bottom + 0.85, 0.25], "x", 18));
    k.add("glass", lathe([[0, -0.012], [0.17, -0.012], [0.17, 0.012], [0, 0.012]], [s * (hw + 0.016), bottom + 0.85, 0.25], "x", 18));
    k.box("red", [0.04, 0.1, 0.18], [s * (hw - 0.1), bottom + 0.25, -L / 2 + 0.05], 0.02);
  });
  k.box("gap", [hw * 1.8, 0.012, 1.1], [0, bottom + 0.62, -L / 2 + 0.55], 0.002, [0.28, 0, 0]);
  k.sides((s) => k.tube("dark", [s * hw * 0.8, bottom + 1.12, 0.6], [s * hw * 0.8, bottom + 1.12, -0.6], 0.02));
  tongue(k, L / 2, G + 0.55, false);
  fenders(k, hw, [-0.2], 0.34, G);
}

export function buildRooftopTentTrailer(k: K) {
  const G = TRAILER_GROUND,
    L = 3.2,
    hw = 0.88,
    bottom = G + 0.55,
    deck = G + 1.35;
  // The off-road tub with its steel bumper and storage box.
  k.box("paint", [hw * 2, deck - bottom, L], [0, (bottom + deck) / 2, 0], 0.06);
  k.box("dark", [hw * 2 + 0.06, 0.16, 0.12], [0, bottom + 0.05, -L / 2 - 0.04], 0.02);
  k.box("dark", [0.5, 0.45, 0.8], [0, deck - 0.2, L / 2 - 0.45], 0.04);
  // The tent unfolded on a rack: floor overhanging the side, canvas, rain fly.
  const floorY = deck + 0.22;
  k.sides((s) => k.tube("metal", [s * hw, deck, -L / 2 + 0.3], [s * hw, floorY, -L / 2 + 0.3], 0.03));
  k.box("dark", [hw * 2 + 1.4, 0.08, 2.2], [-0.7, floorY, -0.2], 0.03);
  k.add("accent", roundLoft([[-1.3, hw + 0.7, floorY + 0.05, floorY + 1.05, 0.35, hw * 0.55], [0.9, hw + 0.7, floorY + 0.05, floorY + 1.05, 0.35, hw * 0.55]], 4, -0.7));
  k.box("headliner", [hw * 2 + 1.5, 0.05, 2.35], [-0.7, floorY + 1.1, -0.2], 0.04);
  k.sides((s) => k.box("gloss", [0.02, 0.4, 0.8], [-0.7 + s * (hw + 0.71), floorY + 0.6, -0.2], 0.08));
  // The ladder down to the ground on the curb side.
  const lx = -0.7 - hw - 0.7;
  for (const dz of [-0.2, 0.2]) k.tube("metal", [lx, floorY, -0.2 + dz], [lx - 0.4, G + 0.02, -0.2 + dz], 0.025);
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    k.tube("metal", [lx - 0.4 * t, floorY + (G - floorY) * t, -0.4], [lx - 0.4 * t, floorY + (G - floorY) * t, 0], 0.015);
  }
  tongue(k, L / 2, G + 0.55, false);
  fenders(k, hw, [-0.25], 0.4, G);
  k.sides((s) => k.box("red", [0.04, 0.08, 0.15], [s * (hw - 0.1), bottom + 0.15, -L / 2 - 0.02], 0.02));
}

/** Dome tent: two crossed poles under a rounded canopy and a rain fly. */
export function buildDomeTent(k: K) {
  const G = TRAILER_GROUND;
  const canopy = new THREE.SphereGeometry(1.45, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.5 / 1.45, 1).translate(0, G, 0);
  k.add("paint", canopy);
  // The rain fly, a little bigger, open at the door, and the vestibule.
  const fly = new THREE.SphereGeometry(1.5, 20, 8, 0.5, Math.PI * 2 - 1, 0, Math.PI / 2.6).scale(1, 1.08, 1).translate(0, G + 0.1, 0);
  k.add("accent", fly);
  k.box("dark", [0.8, 0.95, 0.04], [0, G + 0.5, 1.42], 0.2);
  // Guy lines and stakes.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    k.tube("trim", [Math.cos(a) * 1.1, G + 1.0, Math.sin(a) * 1.1], [Math.cos(a) * 2.1, G + 0.02, Math.sin(a) * 2.1], 0.006);
    k.box("metal", [0.03, 0.12, 0.03], [Math.cos(a) * 2.1, G + 0.03, Math.sin(a) * 2.1], 0.005);
  }
}

/** Cabin tent: straight canvas walls, a peaked roof, windows and a porch flap. */
export function buildCabinTent(k: K, big = false) {
  const G = TRAILER_GROUND,
    L = big ? 5.6 : 4.3,
    W = big ? 4.2 : 3.1,
    wall = big ? 1.85 : 1.75,
    peak = big ? 2.3 : 2.15;
  k.box("paint", [W, wall, L], [0, G + wall / 2, 0], 0.04);
  // The pitched roof: two slopes meeting at the ridge.
  const slope = Math.atan2(peak - wall, W / 2),
    run = Math.hypot(peak - wall, W / 2);
  k.sides((s) => k.box("accent", [run + 0.12, 0.05, L + 0.2], [s * (W / 4), G + (wall + peak) / 2 + 0.02, 0], 0.02, [0, 0, -s * slope]));
  k.box("paint", [W, peak - wall, 0.04], [0, wall + (peak - wall) / 3 + G, L / 2], 0.01);
  k.box("paint", [W, peak - wall, 0.04], [0, wall + (peak - wall) / 3 + G, -L / 2], 0.01);
  // Big screen windows, the zip door and its rolled flap.
  k.sides((s) => {
    for (const z of big ? [-1.6, 0, 1.6] : [-0.9, 0.9]) k.box("gloss", [0.02, 0.6, 0.9], [s * (W / 2 + 0.005), G + 1.15, z], 0.05);
  });
  k.box("dark", [1.0, 1.55, 0.02], [0, G + 0.8, L / 2 + 0.01], 0.05);
  k.tube("accent", [-0.5, G + 1.62, L / 2 + 0.05], [0.5, G + 1.62, L / 2 + 0.05], 0.08);
  // Porch awning on two poles (the family tent has a screen room instead).
  if (big) {
    k.box("accent", [W * 0.8, 0.04, 1.8], [0, G + 2.0, L / 2 + 0.9], 0.02, [-0.12, 0, 0]);
    k.sides((s) => k.tube("metal", [s * W * 0.38, G, L / 2 + 1.7], [s * W * 0.38, G + 1.9, L / 2 + 1.7], 0.02));
    k.box("gloss", [W * 0.76, 1.6, 0.015], [0, G + 0.85, L / 2 + 1.72], 0.02);
  } else {
    k.box("accent", [W * 0.7, 0.04, 1.3], [0, G + 1.85, L / 2 + 0.6], 0.02, [-0.15, 0, 0]);
    k.sides((s) => k.tube("metal", [s * W * 0.33, G, L / 2 + 1.2], [s * W * 0.33, G + 1.7, L / 2 + 1.2], 0.02));
  }
  // Stakes and guy lines at the corners.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) {
      k.tube("trim", [sx * W / 2, G + wall, sz * L / 2], [sx * (W / 2 + 0.8), G + 0.02, sz * (L / 2 + 0.5)], 0.006);
      k.box("metal", [0.03, 0.12, 0.03], [sx * (W / 2 + 0.8), G + 0.03, sz * (L / 2 + 0.5)], 0.005);
    }
}

/** The builder for one RV Town camper or tent type. */
export const RV_TRAILER_BUILDERS: Record<string, (k: K) => void> = {
  fifthwheel: buildFifthWheel,
  toyhauler: buildToyHauler,
  silverstream: buildSilverStream,
  popup: buildPopup,
  teardrop: buildTeardrop,
  tentroof: buildRooftopTentTrailer,
  tentdome: buildDomeTent,
  tentcabin: (k) => buildCabinTent(k, false),
  tentfamily: (k) => buildCabinTent(k, true),
};
