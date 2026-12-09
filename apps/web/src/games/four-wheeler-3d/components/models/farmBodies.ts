/**
 * Tractors and combines with real farm-machine proportions, built in meters.
 *
 * Like carBodies.ts, these work around the real axles from lib/vehicles.ts
 * (which give farm machines different front and rear tire sizes) and
 * LandVehicleModel squeezes the result back into the chassis box.
 *
 * Reference shapes (generic, no brands): a row-crop tractor has 1.3 m front
 * and 1.9 m rear tires, a long narrow hood with a grille and side vents, a
 * glass cab over the rear axle, big fenders over the rear wheels, an exhaust
 * stack by the windshield pillar, an amber beacon, front weights and a
 * three-point hitch. A combine has big drive wheels under the cab, small
 * steering wheels at the back, a wide header with a reel on a sloping feeder
 * house, a tall grain tank with an unloading auger folded along its side, a
 * straw chopper at the tail and a ladder up to the cab platform.
 */
import { lathe, roundLoft, sidePanel, archPoints, type ZY } from "./shapes";
import type { MeterKit, Wheels } from "./carBodies";
import type { Point } from "./modelGeometry";
import { detailLevel } from "./realBody";

/** A fender band over a tire: an arc of the given sweep, `width` across. */
export function fenderArc(
  k: MeterKit,
  key: string,
  z: number,
  y: number,
  r: number,
  x0: number,
  width: number,
  thick = 0.06,
  bottom = y,
) {
  const n = detailLevel() >= 1 ? 14 : 6;
  const band: ZY[] = archPoints(z, y, r + thick, n, bottom).concat(
    archPoints(z, y, r, n, bottom).reverse(),
  );
  k.add(key, sidePanel(band, width / 2, Math.min(0.025, thick / 3), x0, detailLevel() >= 1 ? 2 : 1));
}

/** Row-crop or utility tractor. */
export function buildTractorBody(k: MeterKit, w: Wheels) {
  const g = w.ground;
  // Everything scales off the big rear tire, so the small tractor is a
  // smaller copy of the big one.
  const s = w.rr / 0.95;
  const up = (h: number) => g + h * s;
  const hoodHalf = 0.42 * s;
  const cabFront = w.rz + 0.55 * s,
    cabBack = w.rz - 0.5 * s;
  const nose = w.fz + 0.75 * s;
  const hoodTop = up(1.72),
    hoodBottom = up(0.95);
  const lod = detailLevel();
  // John Deere hood: long and narrow, sloping down at the front over a tall
  // black grille, with the headlamps set in the slope and big black side
  // screens down each side.
  const slopeTop = hoodTop - 0.06 * s,
    noseTop = hoodTop - 0.32 * s;
  k.add(
    "paint",
    roundLoft(
      [
        [cabFront - 0.05, hoodHalf, hoodBottom, hoodTop + 0.05 * s, 0.13 * s, hoodHalf * 0.86],
        [w.fz, hoodHalf, hoodBottom, hoodTop, 0.13 * s, hoodHalf * 0.86],
        [nose - 0.32 * s, hoodHalf * 0.97, hoodBottom + 0.02, slopeTop, 0.12 * s, hoodHalf * 0.82],
        [nose, hoodHalf * 0.92, hoodBottom + 0.05, noseTop, 0.1 * s, hoodHalf * 0.74],
      ],
      lod >= 2 ? 3 : 1,
    ),
  );
  // The grille: a black mesh face, its top tipped back under the nose.
  const gh = noseTop - hoodBottom - 0.1 * s;
  const gy = hoodBottom + 0.07 * s + gh / 2;
  k.box("gloss", [hoodHalf * 1.72, gh, 0.05], [0, gy, nose + 0.005], 0.03, [-0.08, 0, 0]);
  if (lod >= 1)
    for (let i = 0; i < (lod >= 2 ? 9 : 4); i++)
      k.box("dark", [hoodHalf * 1.62, 0.012, 0.03], [0, hoodBottom + 0.12 * s + (i * gh) / (lod >= 2 ? 9 : 4), nose + 0.03], 0.004);
  // Green frame round the grille, and the leaper plate up top.
  k.box("paint", [hoodHalf * 1.8, 0.05 * s, 0.07], [0, hoodBottom + 0.06 * s, nose + 0.01], 0.02);
  k.sides((side) => {
    // Headlamps in the sloping front of the hood: a slim LED bar over a
    // pair of round lamps in a dark pocket.
    const lx = side * hoodHalf * 0.5;
    const ly = (slopeTop + noseTop) / 2;
    const lz = nose - 0.16 * s;
    const tip: Point = [-0.68, 0, 0];
    k.box("gloss", [hoodHalf * 0.62, 0.13 * s, 0.05], [lx, ly, lz], 0.03, tip);
    k.box("lamp", [hoodHalf * 0.55, 0.02 * s, 0.03], [lx, ly + 0.04 * s, lz + 0.02], 0.008, tip);
    if (lod >= 1)
      for (const dx of [-0.07, 0.07])
        k.add("lamp", lathe([[0.035 * s, 0], [0.04 * s, 0.015], [0, 0.025]], [lx + dx * s, ly - 0.02 * s, lz + 0.015], "z", lod >= 2 ? 14 : 6));
    // Big black side screen with its perforated look.
    k.box("gloss", [0.02, (hoodTop - hoodBottom) * 0.62, (w.fz - cabFront) + 0.6 * s], [side * hoodHalf * 0.99, hoodBottom + (hoodTop - hoodBottom) * 0.42, (w.fz + cabFront) / 2 + 0.2 * s], 0.02);
    if (lod >= 2)
      for (let i = 0; i < 10; i++)
        k.box("dark", [0.012, (hoodTop - hoodBottom) * 0.55, 0.012], [side * hoodHalf * 1.002, hoodBottom + (hoodTop - hoodBottom) * 0.42, cabFront + 0.35 * s + i * ((w.fz - cabFront + 0.4 * s) / 10)], 0.003);
    // The yellow stripe along the top of the hood side.
    k.box("accent", [0.012, 0.04 * s, (nose - cabFront) * 0.85], [side * hoodHalf * 0.985, hoodTop - 0.14 * s, (nose + cabFront) / 2 - 0.1 * s], 0.004);
  });
  // Front weights on a bracket ahead of the grille.
  k.box("frame", [0.5 * s, 0.12 * s, 0.4 * s], [0, up(0.78), nose + 0.12 * s], 0.02);
  if (lod === 0) k.box("dark", [0.95 * s, 0.32 * s, 0.45 * s], [0, up(0.98), nose + 0.31 * s], 0.025);
  else
    for (let i = 0; i < 6; i++)
      k.box("dark", [0.95 * s, 0.32 * s, 0.07 * s], [0, up(0.98), nose + 0.12 * s + i * 0.075 * s], 0.025);
  // Engine block and frame under the hood, and the front axle beam.
  k.box("frame", [hoodHalf * 1.6, 0.4 * s, nose - cabBack], [0, up(0.8), (nose + cabBack) / 2], 0.05);
  k.tube("frame", [-w.x + 0.2 * s, w.y, w.fz], [w.x - 0.2 * s, w.y, w.fz], 0.07 * s);
  k.box("frame", [0.3 * s, 0.3 * s, 0.4 * s], [0, w.y + 0.12 * s, w.fz], 0.05);
  // Front fender flaps: narrow guards hugging the top of each steering
  // tire (on the real tractor they ride on the hub and turn with it).
  k.sides((side) => {
    fenderArc(k, "paint", w.fz, w.y, w.r + 0.05, side * w.x, w.tireHalf * 2.15, 0.025 * s, w.y + w.r * 0.62);
    // The bracket down to the hub.
    k.tube("frame", [side * (w.x - w.tireHalf - 0.05), w.y + w.r + 0.02, w.fz - 0.1], [side * (w.x - w.tireHalf - 0.05), w.y + 0.05, w.fz], 0.025 * s);
  });
  // Rear fenders: wide arches over the big drive tires.
  const fenderInner = w.rx - w.rr * 0.48;
  k.sides((side) => {
    // A slim guard hugging the top of the big tire, just wider than the
    // tread, ending above the axle so most of the tire shows.
    fenderArc(k, "paint", w.rz, w.ry, w.rr + 0.05 * s, side * w.rx, w.rr * 0.42 * 2.1, 0.03 * s, w.ry + w.rr * 0.12);
    // Fender side plate down to the cab floor, and a red lamp on the back edge.
    k.box("paint", [0.04, 0.5 * s, 1.1 * s], [side * (fenderInner + 0.02), up(1.6), w.rz], 0.02);
    k.box("red", [0.1 * s, 0.08 * s, 0.04], [side * (w.rx + w.rr * 0.3), w.ry + w.rr * 0.55, w.rz - w.rr * 0.82], 0.015);
    k.box("amber", [0.1 * s, 0.08 * s, 0.04], [side * (w.rx + w.rr * 0.3), w.ry + w.rr * 0.55, w.rz + w.rr * 0.82], 0.015);
  });
  // Transmission housing between the rear wheels.
  k.box("paint", [fenderInner * 1.8, 0.7 * s, cabFront - cabBack + 0.4 * s], [0, w.ry + 0.1 * s, w.rz], 0.08);
  k.tube("frame", [-w.rx + 0.25 * s, w.ry, w.rz], [w.rx - 0.25 * s, w.ry, w.rz], 0.12 * s);
  // Cab over the rear axle: deck, big glass, corner posts, white roof.
  const floor = up(1.55),
    roof = up(3.0);
  const half = Math.min(0.62 * s, fenderInner + 0.08);
  k.box("dark", [half * 2 + 0.1, 0.1, cabFront - cabBack + 0.1], [0, floor - 0.05, (cabFront + cabBack) / 2], 0.03);
  k.add(
    "glass",
    roundLoft([
      [cabBack, half - 0.02, floor, roof - 0.05, 0.08, half - 0.08],
      [cabFront, half, floor, roof - 0.05, 0.08, half - 0.06],
    ], lod >= 1 ? 3 : 1),
  );
  k.sides((side) => {
    for (const z of [cabBack + 0.03, cabFront - 0.03])
      k.tube("dark", [side * (half - 0.01), floor, z], [side * (half - 0.07), roof - 0.04, z], 0.045 * s);
    // Door frame on the left (driver's door), a handrail beside it.
    if (side > 0) {
      k.tube("dark", [half - 0.01, floor + 0.05, cabFront - 0.6 * s], [half - 0.06, roof - 0.06, cabFront - 0.6 * s], 0.018);
      k.tube("accent", [half + 0.05, floor - 0.6 * s, cabFront + 0.06], [half + 0.05, floor + 0.7 * s, cabFront + 0.02], 0.018);
    }
    if (lod === 0) return;
    // Door handle, and steps up to the cab in front of the rear fender.
    k.box("chrome", [0.025, 0.12 * s, 0.03], [side * (half + 0.01), floor + 0.5 * s, cabFront - 0.25 * s], 0.008);
    for (let i = 0; i < 3; i++)
      k.box("frame", [0.22 * s, 0.03, 0.18 * s], [side * (fenderInner + 0.08), up(0.55 + i * 0.34), cabFront + 0.12 * s], 0.01);
    // Mirror on an arm off the front post.
    k.tube("frame", [side * half, roof - 0.35 * s, cabFront], [side * (half + 0.35 * s), roof - 0.4 * s, cabFront + 0.05], 0.015);
    k.box("dark", [0.06, 0.24 * s, 0.14 * s], [side * (half + 0.38 * s), roof - 0.5 * s, cabFront + 0.05], 0.02);
    // Work lights along the roof front.
    for (const x of [0.2, 0.42])
      k.lamp("lamp", [0.1 * s, 0.06 * s, 0.04], [side * x * s, roof + 0.02, cabFront + 0.16 * s]);
  });
  // Green roof over a black band with the work lights, and the StarFire
  // GPS receiver dome on top.
  k.add(
    "dark",
    roundLoft([
      [cabBack - 0.1 * s, half + 0.08, roof - 0.06, roof + 0.03 * s, 0.03, half + 0.08],
      [cabFront + 0.18 * s, half + 0.08, roof - 0.06, roof + 0.03 * s, 0.03, half + 0.08],
    ], 1),
  );
  k.add(
    "paint",
    roundLoft([
      [cabBack - 0.12 * s, half + 0.1, roof + 0.02 * s, roof + 0.14 * s, 0.05, half - 0.02],
      [cabFront + 0.2 * s, half + 0.1, roof + 0.02 * s, roof + 0.14 * s, 0.05, half - 0.02],
    ], lod >= 1 ? 3 : 1),
  );
  k.add("accent", lathe([[0.14 * s, 0], [0.14 * s, 0.05 * s], [0.1 * s, 0.12 * s], [0, 0.14 * s]], [0, roof + 0.14 * s, cabFront - 0.05 * s], "y", lod >= 2 ? 16 : 8));
  k.box("dark", [0.3 * s, 0.03 * s, 0.3 * s], [0, roof + 0.15 * s, cabFront - 0.05 * s], 0.01);
  // Amber beacon on the roof.
  const beacon = lathe([[0.07 * s, 0], [0.07 * s, 0.1 * s], [0.05 * s, 0.16 * s], [0, 0.17 * s]], [half * 0.5, roof + 0.1 * s, (cabFront + cabBack) / 2], "y", 12);
  k.add("amber", beacon);
  // The cab inside: air-ride seat, steering console, CommandARM, display.
  if (lod >= 1) tractorCab(k, s, floor, roof, half, cabFront, cabBack, lod);
  else k.box("seat", [0.5 * s, 0.7 * s, 0.45 * s], [0, floor + 0.6 * s, cabBack + 0.35 * s], 0.05);
  k.driverSeat({
    pelvis: [0, floor + 0.6 * s, cabBack + 0.36 * s],
    wheel: [0, floor + 0.9 * s, cabFront - 0.32 * s],
    tilt: -0.75,
    radius: 0.19 * s,
    lean: -0.12,
    floorDrop: 0.55 * s,
  });
  // Exhaust stack up the right front post, with a curved cap.
  const ex: Point = [hoodHalf * 0.7, hoodTop, cabFront + 0.15 * s];
  k.tube("metal", [ex[0], hoodTop - 0.1, ex[2]], [ex[0], roof + 0.15 * s, ex[2]], 0.05 * s);
  k.tube("frame", [ex[0], roof + 0.15 * s, ex[2]], [ex[0], roof + 0.22 * s, ex[2] - 0.08 * s], 0.055 * s);
  if (lod === 0) return;
  // Three-point hitch, top link, PTO and drawbar at the back.
  const hz = w.rz - w.rr * 0.65;
  k.box("frame", [0.6 * s, 0.35 * s, 0.25 * s], [0, w.ry + 0.05, hz + 0.15 * s], 0.04);
  k.sides((side) => {
    k.tube("metal", [side * 0.22 * s, w.ry - 0.2 * s, hz + 0.15 * s], [side * 0.38 * s, up(0.45), hz - 0.55 * s], 0.04 * s);
    k.tube("frame", [side * 0.3 * s, w.ry + 0.25 * s, hz + 0.1 * s], [side * 0.34 * s, up(0.55), hz - 0.35 * s], 0.025 * s);
    k.box("red", [0.05, 0.05, 0.05], [side * 0.15 * s, w.ry + 0.32 * s, hz + 0.02], 0.01);
  });
  k.tube("metal", [0, w.ry + 0.35 * s, hz + 0.1 * s], [0, w.ry + 0.3 * s, hz - 0.4 * s], 0.035 * s);
  k.tube("metal", [0, w.ry - 0.1 * s, hz], [0, w.ry - 0.1 * s, hz - 0.15 * s], 0.04 * s);
  k.box("frame", [0.12 * s, 0.06 * s, 0.5 * s], [0, up(0.5), hz - 0.1 * s], 0.015);
}

/**
 * A modern John Deere cab inside: the air-ride seat with armrests on its
 * suspension base, the buddy seat on the left, the steering console with
 * its instrument cluster, the CommandARM console on the right with the
 * joystick and buttons, the touch display on its arm, the corner-post
 * display, pedals and a floor mat.
 */
function tractorCab(k: MeterKit, s: number, floor: number, roof: number, half: number, cabFront: number, cabBack: number, lod: number) {
  const seatZ = cabBack + 0.4 * s;
  k.box("dark", [half * 2 - 0.08, 0.04, cabFront - cabBack - 0.06], [0, floor + 0.02, (cabFront + cabBack) / 2], 0.01);
  // Seat: cushion, back, headrest on a black suspension base.
  k.box("seat", [0.52 * s, 0.13 * s, 0.48 * s], [0, floor + 0.47 * s, seatZ], 0.05);
  k.box("seat", [0.5 * s, 0.6 * s, 0.13 * s], [0, floor + 0.82 * s, cabBack + 0.16 * s], 0.06, [-0.12, 0, 0]);
  k.box("seat", [0.3 * s, 0.16 * s, 0.1 * s], [0, floor + 1.2 * s, cabBack + 0.12 * s], 0.04, [-0.12, 0, 0]);
  k.box("frame", [0.4 * s, 0.32 * s, 0.38 * s], [0, floor + 0.24 * s, seatZ], 0.03);
  // Steering column and its console.
  k.tube("frame", [0, floor + 0.2, cabFront - 0.1], [0, floor + 0.85 * s, cabFront - 0.3 * s], 0.03);
  k.box("dark", [0.34 * s, 0.6 * s, 0.22 * s], [0, floor + 0.32 * s, cabFront - 0.18 * s], 0.04);
  // CommandARM on the right: a long armrest console.
  const ax = -0.3 * s;
  k.box("dark", [0.16 * s, 0.12 * s, 0.6 * s], [ax, floor + 0.62 * s, seatZ + 0.1 * s], 0.03);
  k.box("seat", [0.12 * s, 0.05 * s, 0.32 * s], [ax, floor + 0.7 * s, seatZ - 0.02 * s], 0.02);
  // The big touch display on its arm ahead of the armrest.
  k.tube("frame", [ax - 0.02, floor + 0.62 * s, seatZ + 0.38 * s], [ax - 0.05 * s, floor + 0.95 * s, seatZ + 0.45 * s], 0.015);
  k.box("gloss", [0.3 * s, 0.22 * s, 0.04], [ax - 0.06 * s, floor + 1.02 * s, seatZ + 0.47 * s], 0.02, [0.25, 0.5, 0]);
  if (lod >= 2) {
    k.box("lamp", [0.26 * s, 0.18 * s, 0.01], [ax - 0.068 * s, floor + 1.02 * s, seatZ + 0.452 * s], 0.01, [0.25, 0.5, 0]);
    // Joystick, hand throttle, button rows on the armrest.
    k.tube("dark", [ax, floor + 0.68 * s, seatZ + 0.28 * s], [ax, floor + 0.78 * s, seatZ + 0.3 * s], 0.02);
    k.box("dark", [0.06 * s, 0.08 * s, 0.07 * s], [ax, floor + 0.8 * s, seatZ + 0.3 * s], 0.02);
    k.box("accent", [0.04 * s, 0.03 * s, 0.1 * s], [ax + 0.05 * s, floor + 0.7 * s, seatZ + 0.18 * s], 0.01);
    for (let i = 0; i < 8; i++)
      k.box(i % 3 === 0 ? "red" : "metal", [0.025 * s, 0.012, 0.025 * s], [ax - 0.04 * s + (i % 2) * 0.05 * s, floor + 0.685 * s, seatZ + 0.05 * s + Math.floor(i / 2) * 0.04 * s], 0.004);
    // Instrument cluster on the steering console, facing the driver.
    k.box("gloss", [0.26 * s, 0.12 * s, 0.03], [0, floor + 0.66 * s, cabFront - 0.3 * s], 0.02, [-0.5, 0, 0]);
    k.box("lamp", [0.2 * s, 0.08 * s, 0.006], [0, floor + 0.66 * s, cabFront - 0.318 * s], 0.01, [-0.5, 0, 0]);
    // Corner-post display on the right front post.
    k.box("gloss", [0.12 * s, 0.1 * s, 0.03], [-(half - 0.1), floor + 1.0 * s, cabFront - 0.08], 0.015, [0, -0.6, 0]);
    // Pedals: two brakes and the clutch / inching pedal.
    for (const x of [-0.12, -0.04, 0.16])
      k.box("metal", [0.07 * s, 0.12 * s, 0.02], [x * s, floor + 0.14 * s, cabFront - 0.2 * s], 0.01, [-0.6, 0, 0]);
    // Buddy seat folded against the left wall, and the sun visor.
    k.box("seat", [0.12 * s, 0.32 * s, 0.4 * s], [half - 0.12, floor + 0.55 * s, seatZ + 0.05], 0.04);
    k.box("cabin", [half * 1.4, 0.015, 0.25 * s], [0, roof - 0.15 * s, cabFront - 0.15 * s], 0.006, [0.3, 0, 0]);
    k.box("headliner", [half * 2 - 0.12, 0.02, cabFront - cabBack - 0.1], [0, roof - 0.07, (cabFront + cabBack) / 2], 0.01);
  }
}

/** Combine harvester. `big` picks the giant one's proportions. */
export function buildCombineBody(k: MeterKit, w: Wheels, big: boolean) {
  const g = w.ground;
  const s = big ? 1.12 : 1;
  const up = (h: number) => g + h * s;
  const headerHalf = big ? 3.9 : 3.05;
  const zTail = w.rz - 1.15 * s;
  const bodyFront = w.fz + 0.35 * s;
  // Lower body between the drive wheels, upper body out over them.
  const lowHalf = w.x - w.tireHalf - 0.08;
  k.add(
    "paint",
    roundLoft([
      [zTail + 0.25, lowHalf * 0.95, up(0.95), up(2.3), 0.1],
      [bodyFront, lowHalf, up(0.85), up(2.3), 0.1],
    ]),
  );
  const upHalf = 1.32 * s;
  k.add(
    "paint",
    roundLoft([
      [zTail, upHalf * 0.92, up(2.2), up(3.35), 0.14, upHalf * 0.88],
      [zTail + 0.3, upHalf, up(2.2), up(3.45), 0.14, upHalf * 0.96],
      [bodyFront - 0.25, upHalf, up(2.2), up(3.45), 0.14, upHalf * 0.96],
    ]),
  );
  // Side doors, engine louvres at the back and an accent stripe.
  k.sides((side) => {
    for (let i = 0; i < 4; i++)
      k.box("dark", [0.012, 0.95 * s, 0.012], [side * upHalf * 1.0, up(2.8), zTail + 0.8 + i * 0.95 * s], 0.003);
    for (let i = 0; i < 8; i++)
      k.box("dark", [0.03, 0.04, 1.0 * s], [side * upHalf * 0.99, up(2.45) + i * 0.1 * s, zTail + 0.75 * s], 0.008);
    k.box("accent", [0.015, 0.1 * s, bodyFront - zTail - 0.5], [side * upHalf * 1.002, up(3.25), (bodyFront + zTail) / 2], 0.004);
  });
  // Grain tank with flared sides and fold-up extensions.
  const tankBack = zTail + 0.9 * s,
    tankFront = bodyFront - 0.9 * s;
  k.add(
    "paint",
    roundLoft([
      [tankBack, upHalf * 0.95, up(3.4), up(4.05), 0.08, upHalf * 1.08],
      [tankFront, upHalf * 0.95, up(3.4), up(4.05), 0.08, upHalf * 1.08],
    ]),
  );
  // Tank extensions: green on the John Deere, the light trim color on the big one.
  k.add(
    big ? "trim" : "paint",
    roundLoft([
      [tankBack - 0.05, upHalf * 1.1, up(4.03), up(4.35), 0.04, upHalf * 1.16],
      [tankFront + 0.05, upHalf * 1.1, up(4.03), up(4.35), 0.04, upHalf * 1.16],
    ]),
  );
  k.box("dark", [upHalf * 2, 0.04, tankFront - tankBack - 0.2], [0, up(4.3), (tankFront + tankBack) / 2], 0.01);
  // Unloading auger folded back along the left side, resting in a cradle.
  const augerX = -(upHalf + 0.2 * s);
  k.tube("paint", [augerX + 0.25, up(3.3), tankBack + 0.3], [augerX, up(3.75), w.fz + 0.4 * s], 0.13 * s);
  k.tube("dark", [augerX, up(3.75), w.fz + 0.4 * s], [augerX, up(3.45), w.fz + 0.6 * s], 0.1 * s);
  k.tube("frame", [augerX + 0.2, up(2.4), w.fz - 0.2], [augerX, up(3.65), w.fz - 0.1], 0.04);
  // Straw chopper and spreader discs at the tail.
  k.box("dark", [1.7 * s, 0.8 * s, 0.5 * s], [0, up(1.65), zTail - 0.15], 0.06);
  k.sides((side) =>
    k.add("frame", lathe([[0.32 * s, 0], [0.32 * s, 0.04], [0, 0.05]], [side * 0.45 * s, up(1.2), zTail - 0.3], "y", 16)),
  );
  k.sides((side) => k.box("red", [0.16, 0.08, 0.04], [side * upHalf * 0.85, up(2.6), zTail - 0.01], 0.015));
  // Rear steering axle and its mudguards.
  k.tube("frame", [-w.rx + 0.2, w.ry, w.rz], [w.rx - 0.2, w.ry, w.rz], 0.09 * s);
  k.box("frame", [0.6 * s, 0.4 * s, 0.4 * s], [0, w.ry + 0.25, w.rz], 0.05);
  k.sides((side) =>
    fenderArc(k, "paint", w.rz, w.ry, w.rr + 0.06, side * w.rx, w.rr * 0.9, 0.05, w.ry + w.rr * 0.2),
  );
  // Drive axle and big fenders over the front tires.
  k.tube("frame", [-w.x + 0.25, w.y, w.fz], [w.x - 0.25, w.y, w.fz], 0.14 * s);
  k.sides((side) =>
    fenderArc(k, "paint", w.fz, w.y, w.r + 0.08, side * w.x, w.r * 0.95, 0.06, w.y + w.r * 0.1),
  );
  // Feeder house sloping from the body down to the header.
  const headerZ = w.fz + w.r + 1.25 * s;
  const feed: ZY[] = [
    [bodyFront - 0.3, up(1.05)],
    [headerZ - 0.4, up(0.45)],
    [headerZ - 0.25, up(0.95)],
    [bodyFront - 0.1, up(2.0)],
  ];
  k.add("paint", sidePanel(feed, 0.65 * s, 0.05));
  // Header: floor, back wall, the cross auger and pointed crop dividers.
  k.box("dark", [headerHalf * 2, 0.08, 1.1 * s], [0, up(0.28), headerZ + 0.3], 0.02);
  k.box("paint", [headerHalf * 2, 0.85 * s, 0.12], [0, up(0.68), headerZ - 0.25], 0.03);
  k.box("metal", [headerHalf * 2 - 0.1, 0.05, 0.06], [0, up(0.27), headerZ + 0.88 * s], 0.015);
  k.tube("metal", [-headerHalf + 0.1, up(0.5), headerZ + 0.05], [headerHalf - 0.1, up(0.5), headerZ + 0.05], 0.15 * s);
  k.sides((side) => {
    k.box("paint", [0.08, 0.75 * s, 1.15 * s], [side * (headerHalf - 0.02), up(0.65), headerZ + 0.3], 0.03);
    k.add(
      "paint",
      roundLoft(
        [
          [headerZ - 0.2, 0.12, up(0.25), up(0.7), 0.05],
          [headerZ + 0.9 * s, 0.1, up(0.25), up(0.45), 0.04],
          [headerZ + 1.35 * s, 0.03, up(0.2), up(0.26), 0.012],
        ],
        2,
        side * (headerHalf - 0.06),
      ),
    );
    // Reel arms on each end.
    k.tube("frame", [side * (headerHalf - 0.1), up(1.0), headerZ - 0.2], [side * (headerHalf - 0.1), up(1.3), headerZ + 0.55], 0.05);
  });
  // The reel: a center tube and six bats in the accent color.
  const reelZ = headerZ + 0.55,
    reelY = up(1.25),
    reelR = 0.5 * s;
  k.tube("accent", [-headerHalf + 0.15, reelY, reelZ], [headerHalf - 0.15, reelY, reelZ], 0.08);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const y = reelY + Math.sin(a) * reelR,
      z = reelZ + Math.cos(a) * reelR;
    k.tube("accent", [-headerHalf + 0.2, y, z], [headerHalf - 0.2, y, z], 0.035);
    for (const x of [-headerHalf * 0.6, 0, headerHalf * 0.6])
      k.tube("accent", [x, reelY, reelZ], [x, y, z], 0.02);
  }
  // Cab out front over the feeder, on a railed platform with a ladder.
  const cabBack = bodyFront - 0.45 * s,
    cabFront = bodyFront + 0.85 * s,
    floor = up(2.45),
    roof = up(3.75);
  const cabHalf = 0.88 * s; // the wide glass cab, nearly as wide as the body
  k.box("frame", [cabHalf * 2 + 0.6, 0.08, cabFront - cabBack + 0.5], [-0.15, floor - 0.08, (cabFront + cabBack) / 2 + 0.1], 0.02);
  k.add(
    "glass",
    roundLoft([
      [cabBack, cabHalf, floor, roof - 0.05, 0.08, cabHalf - 0.06],
      [cabFront - 0.2, cabHalf + 0.05, floor, roof - 0.05, 0.1, cabHalf - 0.02],
      [cabFront, cabHalf, floor + 0.3, roof - 0.15, 0.08, cabHalf - 0.06],
    ]),
  );
  k.sides((side) => {
    for (const z of [cabBack + 0.04, cabFront - 0.22])
      k.tube("paint", [side * cabHalf, floor, z], [side * (cabHalf - 0.04), roof - 0.05, z], 0.045);
    k.tube("frame", [side * (cabHalf + 0.3), floor + 0.9, cabBack - 0.1], [side * (cabHalf + 0.3), floor + 0.9, cabFront + 0.2], 0.025);
    // Mirror and roof work lights.
    k.tube("frame", [side * cabHalf, roof - 0.2, cabFront - 0.25], [side * (cabHalf + 0.45), roof - 0.25, cabFront - 0.2], 0.02);
    k.box("dark", [0.07, 0.3, 0.16], [side * (cabHalf + 0.48), roof - 0.4, cabFront - 0.2], 0.02);
    for (const x of [0.2, 0.5])
      k.lamp("lamp", [0.12, 0.07, 0.04], [side * x * s, roof + 0.03, cabFront + 0.08]);
    // Beacons at the back corners of the tank.
    k.add("amber", lathe([[0.08, 0], [0.08, 0.12], [0.05, 0.19], [0, 0.2]], [side * upHalf * 0.8, up(4.35), tankBack + 0.1], "y", 12));
  });
  // Cab roof: green on the John Deere (it carries the work lights), the
  // light trim color on the big machine.
  k.add(
    big ? "trim" : "paint",
    roundLoft([
      [cabBack - 0.08, cabHalf + 0.1, roof - 0.05, roof + 0.12, 0.05, cabHalf + 0.06],
      [cabFront + 0.12, cabHalf + 0.1, roof - 0.05, roof + 0.12, 0.05, cabHalf + 0.06],
    ]),
  );
  // Ladder from the platform down beside the left drive wheel.
  const lx = -(cabHalf + 0.45);
  for (const dz of [-0.2, 0.2])
    k.tube("frame", [lx, floor, cabBack + 0.2 + dz], [lx - 0.1, up(0.6), w.fz + w.r + 0.25 + dz], 0.025);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const y = floor + (up(0.6) - floor) * t,
      z = cabBack + 0.2 + (w.fz + w.r + 0.25 - cabBack - 0.2) * t,
      x = lx - 0.1 * t;
    k.tube("frame", [x, y, z - 0.2], [x, y, z + 0.2], 0.018);
  }
  // The same John Deere cab inside as the tractors: air-ride seat, the
  // CommandARM with the multi-function lever, the touch display, the
  // steering console with its cluster, pedals and the buddy seat.
  tractorCab(k, 0.85, floor, roof, cabHalf, cabFront - 0.2, cabBack, detailLevel());
  k.driverSeat({
    pelvis: [0, floor + 0.5, cabBack + 0.42],
    wheel: [0, floor + 0.79, cabFront - 0.52],
    tilt: -0.8,
    radius: 0.19,
    lean: -0.12,
    floorDrop: 0.46,
  });
  k.sides((side) => k.lamp("lamp", [0.2, 0.1, 0.05], [side * 0.9 * s, up(2.1), bodyFront + 0.02]));
}

/**
 * Bolt-on anchor heights for these bodies, in meters from the chassis center:
 * roof, flank, flank X, underside, deck, nose Z, grille and bumper heights.
 */
export function farmAnchorMeters(id: string, w: Wheels) {
  if (id === "combine" || id === "bigcombine") {
    const s = id === "bigcombine" ? 1.12 : 1;
    const up = (h: number) => w.ground + h * s;
    return { roof: up(3.87), flank: up(2.8), flankX: 1.33 * s, floor: up(0.9), deck: up(4.05), nose: w.fz + 0.4 * s, grille: up(2.1), bumper: up(1.2) };
  }
  const s = w.rr / 0.95;
  const up = (h: number) => w.ground + h * s;
  return { roof: up(3.1), flank: up(1.35), flankX: 0.43 * s, floor: up(0.7), deck: up(1.77), nose: w.fz + 0.86 * s, grille: up(1.35), bumper: up(0.98) };
}
