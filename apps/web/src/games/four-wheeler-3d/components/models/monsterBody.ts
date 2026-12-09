/**
 * A Ram 2500 monster truck, built like the real ones: a one-piece
 * fiberglass replica body (the 2019+ Ram Heavy Duty face: a huge grille with
 * a thick bar across it carrying the RAM letters, squared headlamps with an
 * LED line over and outside the projectors, a raised power-dome hood) riding
 * high on a tube chassis over 66-inch tires.
 *
 * Inside, also like the real ones, the driver sits in the CENTER of the cab
 * in an aluminum containment seat with a 5-point harness, behind a center
 * steering wheel, a gauge panel and a toggle-switch panel, inside a roll
 * cage, with the fire extinguisher by the seat. The engine sits behind the
 * driver, its supercharger and injector hat poking up through the bed.
 *
 * Positions are chassis meters (y = 0 is the chassis center).
 */
import type { Point } from "./modelGeometry";
import { lathe } from "./shapes";
import { coilRings, type MeterKit, type Wheels } from "./carBodies";
import { stampedLetters } from "./f250Body";
import { band, BodySurface, detailLevel, endCap, outlinePlate, place, plate, sidePatch, smooth, U } from "./realBody";

/** Where bolt-ons sit on the monster body (chassis meters). */
export const MONSTER_ANCHORS = { roof: 0.99, flank: -0.05, flankX: 1.0, floor: -0.6, deck: 0.33, nose: 2.5, grille: 0.0, bumper: -0.38 };

/** The monster's tailgate: where it hinges (its bottom edge) and how tall it is. */
export const RAM_GATE = { y: -0.38, z: -1.77, height: 0.68, width: 1.9, zGate: -1.75 } as const;

/** The tailgate plate, drawn where it sits closed. */
export function ramTailgate(k: MeterKit) {
  const g = RAM_GATE;
  k.add("paint", place(plate(g.width, g.height, 0.07, 0.03, 0.012), [0, g.y + g.height / 2, g.z]));
  k.box("gloss", [0.3, 0.06, 0.03], [0, g.y + g.height - 0.1, g.z - 0.045], 0.01);
  // RAM pressed into it.
  if (detailLevel() >= 2) stampedLetters(k, "RAM", 0.7, 0.16, [0, g.y + g.height / 2 + 0.04, g.zGate - 0.064], "paint");
}

export function buildRamMonsterBody(k: MeterKit, w: Wheels) {
  const lod = detailLevel();
  // Short and cab-forward, like a fiberglass Monster Jam body.
  const zFace = 2.3,
    zBumper = 2.38,
    zCowl = 1.35,
    zRoofF = 0.78,
    zB = 0.15,
    zCab = -0.42,
    zBedF = -0.46,
    zGate = -1.75;
  const bottom = -0.46,
    belt = 0.3,
    roof = 0.98;
  const half = 1.0;

  // ------------------------------------------------------------ body --
  const body = new BodySurface(
    [
      { z: zFace, y0: bottom + 0.04, y1: 0.2, wb: 0.95, ws: 0.975, wt: 0.93, ys: 0.08, rb: 0.04, rt: 0.025, crown: 0.01 },
      { z: zFace - 0.08, y0: bottom, y1: 0.245, wb: half, ws: half, wt: 0.965, ys: 0.08, rb: 0.06, rt: 0.06, crown: 0.015, bulge: 0.01 },
      { z: zCowl + 0.12, y0: bottom, y1: belt, wb: half, ws: half, wt: 0.965, ys: 0.08, rb: 0.06, rt: 0.06, crown: 0.02, bulge: 0.01 },
      { z: zCab, y0: bottom, y1: belt, wb: 0.99, ws: 0.99, wt: 0.955, ys: 0.08, rb: 0.06, rt: 0.06, crown: 0, bulge: 0.01 },
    ],
    // The Ram HD power dome: a broad raised center with crisp edges.
    (x, z) => {
      if (z < zCowl - 0.02) return 0;
      const across = 1 - smooth(0.42, 0.5, Math.abs(x));
      const along = smooth(zCowl - 0.02, zCowl + 0.25, z) * (1 - smooth(zFace - 0.2, zFace - 0.01, z) * 0.5);
      return 0.05 * across * along;
    },
  );
  k.add("paint", ...band(body, zCowl, zFace, 0, U.bottom));
  k.add("paint", ...band(body, zCab, zCowl, U.top, U.bottom));
  k.add("dark", ...band(body, zCab, zFace, U.bottom, 1));
  k.add("paint", endCap(body, zFace, 1));
  k.add("dark", endCap(body, zCab, -1));

  // ------------------------------------------------------ greenhouse --
  const gy = belt - 0.01;
  const g = new BodySurface([
    { z: zCowl + 0.04, y0: gy, y1: belt + 0.03, wb: 0.94, ws: 0.94, wt: 0.91, ys: gy + 0.004, rb: 0.002, rt: 0.02 },
    { z: zRoofF + 0.15, y0: gy, y1: roof - 0.07, wb: 0.94, ws: 0.94, wt: 0.87, ys: gy + 0.004, rb: 0.002, rt: 0.08 },
    { z: zRoofF, y0: gy, y1: roof, wb: 0.94, ws: 0.94, wt: 0.85, ys: gy + 0.004, rb: 0.002, rt: 0.11, crown: 0.016 },
    { z: zCab + 0.1, y0: gy, y1: roof, wb: 0.94, ws: 0.94, wt: 0.85, ys: gy + 0.004, rb: 0.002, rt: 0.11, crown: 0.016 },
    { z: zCab, y0: gy, y1: belt + 0.05, wb: 0.94, ws: 0.94, wt: 0.86, ys: gy + 0.004, rb: 0.002, rt: 0.02 },
  ]);
  k.add("paint", ...band(g, zCab + 0.06, zRoofF, 0, U.corner + 0.02));
  k.add("glass", ...band(g, zRoofF + 0.03, zCowl + 0.04, 0, U.top - 0.03, { offset: -0.004 }));
  k.add("gloss", ...band(g, zRoofF, zCowl + 0.04, U.top - 0.03, U.top, { offset: -0.003 }));
  k.add("paint", ...band(g, zRoofF, zCowl + 0.04, U.top, U.corner + 0.02));
  k.add("glass", ...band(g, zCab, zCab + 0.06, 0, U.top - 0.04, { offset: -0.004 }));
  k.add("paint", ...band(g, zCab, zCab + 0.06, U.top - 0.04, U.corner + 0.02));
  k.add("paint", ...band(g, zCab, zCowl + 0.04, U.corner + 0.02, U.corner + 0.035));
  for (const side of [-1, 1]) {
    // Door glass with black pillars, front and rear doors.
    const glass = (a: number, b: number, key: string, off: number) => k.add(key, sidePatch(g, a, b, U.corner + 0.035, U.bottom, side, { nz: 1, nu: lod >= 1 ? 6 : 2, offset: off }));
    glass(zB + 0.06, zCowl - 0.1, "glass", -0.006);
    glass(zCab + 0.1, zB - 0.06, "glass", -0.006);
    glass(zB - 0.06, zB + 0.06, "gloss", 0.001);
    glass(zCowl - 0.1, zCowl + 0.04, "gloss", 0.001);
    glass(zCab, zCab + 0.1, "paint", 0);
  }
  k.add("headliner", ...band(g, zCab + 0.06, zRoofF - 0.02, 0, U.corner, { offset: -0.03, inside: true, nz: 6, nu: 4 }));

  // ------------------------------------------------------------- bed --
  const bed = new BodySurface([
    { z: zGate, y0: bottom + 0.06, y1: belt + 0.02, wb: 0.99, ws: half, wt: 0.99, ys: 0.08, rb: 0.06, rt: 0.045, bulge: 0.01 },
    { z: zBedF, y0: bottom, y1: belt + 0.02, wb: 0.99, ws: half, wt: 0.99, ys: 0.08, rb: 0.06, rt: 0.045, bulge: 0.01 },
  ]);
  k.add("paint", ...band(bed, zGate, zBedF, U.top, U.bottom));
  k.add("dark", ...band(bed, zGate, zBedF, U.bottom, 1));
  const railIn = Math.abs(bed.uAtTopX(zBedF, 0.87));
  k.add("paint", ...band(bed, zGate, zBedF, railIn, U.top));
  const bedFloor = bottom + 0.2;
  const bedLen = zBedF - zGate,
    bedMid = (zBedF + zGate) / 2;
  k.sides((s) => k.box("cabin", [0.035, belt - bedFloor, bedLen - 0.06], [s * 0.885, (belt + bedFloor) / 2, bedMid], 0.008));
  k.box("cabin", [1.76, 0.03, bedLen - 0.06], [0, bedFloor, bedMid], 0.008);
  k.box("paint", [1.98, belt - bottom, 0.03], [0, (belt + bottom) / 2, zBedF - 0.01], 0.01);
  k.box("gap", [1.9, belt - bottom - 0.04, 0.03], [0, (belt + bottom) / 2, zCab - 0.015], 0.005);
  // The tailgate swings down on its own hinge (ramTailgate below, drawn by
  // BackDoorModel.tsx, lib/backDoors.ts). The taillamps stay on the bed.
  k.sides((s) => {
    k.add("red", place(plate(0.12, 0.42, 0.05, 0.03), [s * 0.94, 0.05, zGate - 0.02]));
    if (lod >= 1) k.add("lamp", place(plate(0.06, 0.08, 0.02, 0.01, 0), [s * 0.94, -0.06, zGate - 0.05]));
  });

  // ------------------------------------------------------- the face --
  const gz = zFace + 0.05;
  if (lod === 0) {
    k.add("chrome", place(plate(1.46, 0.5, 0.05, 0), [0, -0.07, gz]));
    k.sides((s) => k.add("lamp", place(plate(0.24, 0.2, 0.05, 0), [s * 0.86, 0.06, gz])));
    k.box("paint", [1.98, 0.18, 0.2], [0, -0.38, zBumper - 0.06], 0.02);
  } else {
    // Huge grille: chrome surround, black honeycomb behind, a thick bar
    // across the middle for the letters.
    k.add("chrome", place(plate(1.5, 0.58, 0.06, 0.05), [0, -0.06, gz - 0.02]));
    k.add("gloss", place(plate(1.4, 0.49, 0.04, 0.035), [0, -0.06, gz + 0.005]));
    if (lod >= 2)
      for (let row = 0; row < 6; row++)
        for (let i = 0; i < 16; i++) {
          const x = -0.62 + i * 0.083 + (row % 2) * 0.04;
          if (Math.abs(x) > 0.66 || Math.abs(-0.27 + row * 0.085 + 0.1) < 0.09) continue;
          k.add("dark", lathe([[0.03, 0], [0.03, 0.012]], [x, -0.27 + row * 0.085, gz + 0.022], "z", 6));
        }
    k.add("chrome", place(plate(1.44, 0.15, 0.08, 0.03, 0.015), [0, -0.1, gz + 0.03]));
    k.add("gloss", place(plate(0.62, 0.1, 0.02, 0.02, 0), [0, -0.1, gz + 0.072]));
    // Headlamps: dark housings with two projectors and an LED line over
    // the top and down the outer edge.
    k.sides((s) => {
      const x = s * 0.86;
      k.add("metal", place(plate(0.24, 0.32, 0.05, 0.03), [x, 0.03, gz - 0.03]));
      k.add("gloss", place(plate(0.2, 0.28, 0.02, 0.025, 0), [x, 0.03, gz - 0.003]));
      const L: [number, number][] = [
        [-0.09, 0.125],
        [0.09, 0.125],
        [0.09, -0.12],
        [0.07, -0.12],
        [0.07, 0.105],
        [-0.09, 0.105],
      ];
      k.add("lamp", place(outlinePlate(L.map(([px, py]) => [px * s, py] as [number, number]), 0.012, 0), [x, 0.03, gz + 0.012]));
      for (const dx of [-0.055, 0.025]) {
        const at: Point = [x + s * dx * 0.6, 0.06 - (dx > 0 ? 0.1 : 0), gz + 0.008];
        k.add("chrome", lathe([[0.04, 0], [0.044, 0.01], [0.038, 0.014]], at, "z", lod >= 2 ? 14 : 6));
        k.add("lens", lathe([[0.03, 0.004], [0.016, 0.016], [0, 0.02]], at, "z", lod >= 2 ? 12 : 6));
      }
    });
    // Body-color molded bumper with fog lamps, a black lower lip and the
    // tow hooks.
    k.add("paint", place(plate(2.0, 0.2, 0.22, 0.06, 0.02), [0, -0.38, zBumper - 0.06]));
    k.add("dark", place(plate(1.8, 0.08, 0.2, 0.03, 0.01), [0, -0.51, zBumper - 0.08]));
    k.sides((s) => {
      k.add("gap", place(plate(0.2, 0.09, 0.02, 0.03), [s * 0.68, -0.4, zBumper + 0.052]));
      k.add("lamp", lathe([[0.034, 0], [0.038, 0.01], [0, 0.018]], [s * 0.68, -0.4, zBumper + 0.055], "z", 10));
      k.add("red", place(plate(0.05, 0.1, 0.1, 0.02), [s * 0.4, -0.52, zBumper - 0.02]));
    });
    // The hood's front edge over the grille.
    k.box("paint", [1.6, 0.04, 0.08], [0, 0.21, gz - 0.04], 0.015);
  }

  // ------------------------------------------------------ graphics --
  // Our own hot-rod flames licking back from the nose along each side: an
  // orange outer flame with a yellow core.
  const flame = (scale: number): [number, number][] => {
    const front = zFace - 0.05;
    const tips = [0.05, -0.55, 0.25, -0.85, -0.1, 0.4];
    const pts: [number, number][] = [
      [front, 0.16],
      [front, -0.36],
    ];
    tips.forEach((tip, i) => {
      const y0 = -0.36 + (i * 0.52) / tips.length;
      const tz = front - (front - tip) * scale;
      pts.push([tz, y0 + 0.03], [front - (front - 1.2) * scale, y0 + 0.52 / tips.length]);
    });
    pts[pts.length - 1] = [front - 0.25 * scale, 0.16];
    return pts;
  };
  if (lod >= 1)
    k.sides((s) => {
      for (const [key, sc, off] of [
        ["flame", 1, 0.016],
        ["flameCore", 0.62, 0.022],
      ] as const) {
        const shape = outlinePlate(flame(sc).map(([z, y]) => [z, y * (key === "flame" ? 1 : 0.7) - (key === "flame" ? 0 : 0.03)] as [number, number]), 0.004, 0);
        // Shape x is body z: turn it to lie on the flank.
        shape.rotateY(-Math.PI / 2);
        k.add(key, shape.translate(s * (half + off), 0, 0));
      }
    });

  // ------------------------------------------------------- cockpit --
  // Center seat, center wheel: the driver sits on the truck's centerline.
  const seatZ = 0.0;
  const pelvisY = -0.02;
  k.driverSeat({ pelvis: [0, pelvisY, seatZ], wheel: [0, 0.32, seatZ + 0.55], tilt: -0.9, radius: 0.16, lean: -0.1, floorDrop: 0.4 });
  k.box("dark", [1.7, 0.05, zCowl - zCab - 0.1], [0, bottom + 0.06, (zCowl + zCab) / 2], 0.01);
  if (lod === 0) {
    k.box("metal", [0.5, 0.8, 0.5], [0, 0.15, seatZ - 0.05], 0.05);
    return;
  }
  // Aluminum containment seat: shell, head wings, shoulder supports.
  k.box("metal", [0.5, 0.06, 0.48], [0, pelvisY - 0.12, seatZ + 0.02], 0.02);
  k.box("metal", [0.5, 0.82, 0.05], [0, pelvisY + 0.28, seatZ - 0.24], 0.02, [-0.08, 0, 0]);
  k.sides((s) => {
    k.box("metal", [0.04, 0.3, 0.42], [s * 0.25, pelvisY - 0.02, seatZ], 0.01);
    k.box("metal", [0.04, 0.22, 0.24], [s * 0.2, pelvisY + 0.58, seatZ - 0.15], 0.01);
  });
  k.box("seat", [0.42, 0.05, 0.42], [0, pelvisY - 0.08, seatZ + 0.02], 0.02);
  k.box("seat", [0.4, 0.6, 0.04], [0, pelvisY + 0.26, seatZ - 0.205], 0.02, [-0.08, 0, 0]);
  // Steering column from the floor, the gauge panel above the wheel, the
  // switch panel beside it.
  k.tube("frame", [0, 0.32, seatZ + 0.58], [0, -0.05, seatZ + 0.85], 0.03);
  k.box("dark", [0.5, 0.18, 0.04], [0, 0.48, seatZ + 0.72], 0.02, [-0.3, 0, 0]);
  if (lod >= 2) {
    for (let i = 0; i < 4; i++) {
      const at: Point = [-0.18 + i * 0.12, 0.48, seatZ + 0.695];
      k.add("chrome", lathe([[0.04, 0], [0.042, -0.01], [0.034, -0.012]], at, "z", 12));
      k.add("lamp", lathe([[0.032, -0.006], [0, -0.008]], at, "z", 12));
    }
    k.box("dark", [0.26, 0.2, 0.04], [0.42, 0.2, seatZ + 0.6], 0.02, [-0.4, -0.5, 0]);
    for (let i = 0; i < 8; i++)
      k.box(i === 0 ? "red" : "metal", [0.016, 0.03, 0.02], [0.36 + (i % 4) * 0.04, 0.17 + Math.floor(i / 4) * 0.07, seatZ + 0.58 + (i % 4) * 0.022], 0.004);
    // 5-point harness: shoulder straps, lap belts, the crotch strap and the
    // cam-lock buckle.
    for (const s of [-1, 1]) {
      k.tube("red", [s * 0.09, pelvisY + 0.62, seatZ - 0.2], [s * 0.08, pelvisY + 0.2, seatZ + 0.12], 0.012);
      k.tube("red", [s * 0.22, pelvisY - 0.06, seatZ - 0.05], [s * 0.04, pelvisY + 0.03, seatZ + 0.16], 0.012);
    }
    k.tube("red", [0, pelvisY - 0.08, seatZ + 0.2], [0, pelvisY + 0.03, seatZ + 0.17], 0.012);
    k.add("metal", lathe([[0.04, 0], [0.04, 0.02], [0, 0.022]], [0, pelvisY + 0.04, seatZ + 0.18], "z", 12));
    // Fire extinguisher beside the seat, pedals and the kill switch.
    k.add("red", lathe([[0.05, 0], [0.05, 0.32], [0.03, 0.36], [0, 0.37]], [-0.38, bottom + 0.1, seatZ + 0.25], "y", 12));
    k.box("metal", [0.06, 0.12, 0.02], [-0.08, bottom + 0.2, seatZ + 0.9], 0.01, [-0.5, 0, 0]);
    k.box("metal", [0.08, 0.1, 0.02], [0.08, bottom + 0.2, seatZ + 0.9], 0.01, [-0.5, 0, 0]);
    k.add("red", lathe([[0.03, 0], [0.03, 0.03], [0, 0.04]], [0.6, 0.45, zCab + 0.05], "z", 10));
  }
  // The cage inside the cab, round the driver.
  const cy = roof - 0.08;
  k.sides((s) => {
    k.tube("frame", [s * 0.62, bottom + 0.1, zCab + 0.12], [s * 0.6, cy, zCab + 0.14], 0.035);
    k.tube("frame", [s * 0.62, bottom + 0.1, zCowl - 0.2], [s * 0.6, cy, zRoofF - 0.02], 0.035);
    k.tube("frame", [s * 0.6, cy, zCab + 0.14], [s * 0.6, cy, zRoofF - 0.02], 0.03);
    k.tube("frame", [s * 0.62, pelvisY + 0.18, zCab + 0.13], [s * 0.62, pelvisY + 0.18, zCowl - 0.22], 0.03);
  });
  k.tube("frame", [-0.6, cy, zCab + 0.14], [0.6, cy, zCab + 0.14], 0.03);
  k.tube("frame", [-0.6, cy, zRoofF - 0.02], [0.6, cy, zRoofF - 0.02], 0.03);
  // Padding on the main hoop at head height.
  k.tube("seat", [-0.3, pelvisY + 0.7, zCab + 0.14], [0.3, pelvisY + 0.7, zCab + 0.14], 0.045);
  k.tube("frame", [-0.6, pelvisY + 0.7, zCab + 0.14], [0.6, pelvisY + 0.7, zCab + 0.14], 0.03);

  // Supercharged engine behind the driver: the blower and its injector
  // hat with chrome butterflies poking up through the bed.
  const ez = -1.02;
  k.box("metal", [0.55, 0.28, 0.6], [0, belt + 0.04, ez], 0.04);
  for (let i = 0; i < (lod >= 2 ? 10 : 3); i++) k.box("dark", [0.57, 0.012, 0.012], [0, belt - 0.05 + i * 0.022, ez + 0.3], 0.004);
  k.box("chrome", [0.32, 0.14, 0.4], [0, belt + 0.25, ez], 0.03);
  k.sides((s) => {
    k.add("chrome", lathe([[0.07, 0], [0.07, 0.1], [0.06, 0.11]], [s * 0.08, belt + 0.32, ez], "y", lod >= 2 ? 14 : 8));
    if (lod >= 2) k.box("dark", [0.11, 0.01, 0.01], [s * 0.08, belt + 0.42, ez], 0.002, [0, s * 0.6, 0]);
    // Headers dumping out of the bed sides behind the cab.
    for (let i = 0; i < 2; i++) {
      const p0: Point = [s * 0.3, belt - 0.15, ez + 0.2 - i * 0.25];
      k.tube("metal", p0, [s * 0.75, belt + 0.25 + i * 0.03, ez - 0.25 - i * 0.2], 0.04);
    }
  });
  // Bypass shocks beside each coil-over, with their reservoirs.
  if (lod >= 1)
    for (const z of [w.fz, w.rz])
      k.sides((s) => {
        for (const dz of [-0.38, 0.38]) {
          const top: Point = [s * 0.3, bottom + 0.1, z + dz];
          const bot: Point = [s * 0.4, w.y + 0.1, z + dz * 0.7];
          k.tube("metal", top, bot, 0.05);
          k.tube("red", [top[0] + s * 0.06, top[1] - 0.05, top[2]], [top[0] + s * 0.08, top[1] - 0.35, top[2]], 0.04);
          if (lod >= 2) k.add("spring", ...coilRings(top, [bot[0], (top[1] + bot[1]) / 2, bot[2]], 0.07, 4));
        }
      });
}
