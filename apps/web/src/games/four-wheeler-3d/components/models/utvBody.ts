/**
 * Can-Am Maverick X3 X rs (72-inch), built to its factory numbers:
 *
 *   length 3.43 m   width 1.83 m   height 1.68 m   wheelbase 2.60 m
 *   track 1.63 m    30-inch tires  ground clearance 0.43 m
 *
 * What makes it read as an X3 and not a golf cart: a long, low, pointed
 * shark nose with slit LED eyes, angular fender pods standing off the body
 * with the tires and long-travel arms showing underneath, a cab set back
 * behind a hood almost as long as the cockpit, half doors that kick up at
 * the back, a sleek cage that sweeps back from the cowl, the big intakes
 * behind the seats, and a short engine deck over the trailing arms.
 *
 * The cockpit: two low racing shells with 4-point harnesses, a wrap dash
 * with the 4.5-inch display in its own hood, a passenger grab handle, the
 * center console with the gated shifter, pedals, door grab handles and the
 * padded cage bars.
 *
 * Heights are from the ground, z from the chassis center (+Z is the nose),
 * +X is the driver's (left) side.
 */
import { rounded, type Point } from "./modelGeometry";
import { archPoints, lathe, roundLoft, sidePanel, type ZY } from "./shapes";
import { coilRings, type MeterKit, type Wheels } from "./carBodies";
import { detailLevel, outlinePlate, place, plate } from "./realBody";

export const MAVERICK_REAL = { length: 3.43, width: 1.83, height: 1.68, wheelbase: 2.6, track: 1.63 };

/** Where bolt-ons sit on the X3, in meters from the chassis center. */
export function maverickAnchors(w: Wheels) {
  const up = (h: number) => w.ground + h;
  return {
    roof: up(1.68),
    flank: up(0.82),
    flankX: 0.88,
    floor: up(0.42),
    deck: up(1.02),
    nose: w.fz + 0.43,
    grille: up(0.6),
    bumper: up(0.45),
  };
}

/** A smooth path through `pts` sampled into straight tube pieces. */
function bentTube(k: MeterKit, key: string, pts: Point[], r: number, steps: number) {
  // Quadratic Bezier through the middle control point.
  if (pts.length === 3 && steps > 1) {
    const [a, c, b] = pts;
    let last = a;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps,
        u = 1 - t;
      const p: Point = [0, 1, 2].map((j) => u * u * a[j] + 2 * u * t * c[j] + t * t * b[j]) as Point;
      k.tube(key, last, p, r);
      last = p;
    }
    return;
  }
  for (let i = 1; i < pts.length; i++) k.tube(key, pts[i - 1], pts[i], r);
}

export function buildMaverickBody(k: MeterKit, w: Wheels) {
  const up = (h: number) => w.ground + h;
  const lod = detailLevel();
  const fz = w.fz,
    rz = w.rz;
  const zNose = fz + 0.37,
    zTail = rz - 0.38;
  const zCowl = 0.7,
    zBack = -0.72;
  const arch = w.r + 0.09;
  // Bevel rounds per panel edge: crisp up close, flat far away.
  const bs = lod >= 2 ? 3 : 1;

  // ------------------------------------------------------------ hood --
  // Long and pointed in plan, falling from the cowl to a low shark nose.
  k.add(
    "paint",
    roundLoft(
      [
        [zCowl, 0.52, up(0.62), up(1.06), 0.07, 0.44],
        [fz - 0.2, 0.47, up(0.6), up(1.0), 0.07, 0.38],
        [fz + 0.2, 0.4, up(0.56), up(0.9), 0.06, 0.29],
        [zNose - 0.08, 0.3, up(0.52), up(0.77), 0.05, 0.19],
        [zNose, 0.2, up(0.54), up(0.7), 0.04, 0.12],
      ],
      lod >= 2 ? 3 : 1,
    ),
  );
  // The power bulge and its dark vent down the middle of the hood.
  k.box("paint", [0.42, 0.06, 0.62], [0, up(1.02), fz - 0.12], 0.025, [0.2, 0, 0], lod >= 2 ? 2 : 1);
  k.add("gloss", place(plate(0.3, 0.2, 0.02, 0.03), [0, up(1.048), fz - 0.08], [-Math.PI / 2 + 0.2, 0, 0]));
  if (lod >= 1)
    for (let i = 0; i < 5; i++)
      k.box("dark", [0.26, 0.012, 0.012], [0, up(1.06) - i * 0.014, fz - 0.16 + i * 0.045], 0.004, [0.2, 0, 0]);

  // ------------------------------------------------- fender pods --
  // Angular shells standing off the hood over each tire, pulled in toward
  // the nose; black plastic behind each wheel joins them to the side pods.
  const wy = w.y;
  const front: ZY[] = [
    [zCowl + 0.04, up(0.66)],
    ...archPoints(fz, wy, arch, lod >= 1 ? 14 : 6, up(0.66)),
    [zNose - 0.02, up(0.6)],
    [zNose - 0.02, up(0.7)],
    [fz + 0.28, up(0.88)],
    [fz - 0.05, up(0.98)],
    [zCowl + 0.14, up(1.01)],
    [zCowl + 0.04, up(0.97)],
  ];
  const rear: ZY[] = [
    [zTail + 0.03, up(0.66)],
    ...archPoints(rz, w.ry, arch, lod >= 1 ? 14 : 6, up(0.66)),
    [zBack - 0.05, up(0.66)],
    [zBack - 0.05, up(1.02)],
    [rz + 0.15, up(1.04)],
    [rz - 0.3, up(0.98)],
    [zTail + 0.03, up(0.84)],
  ];
  const pod = (x: number, y: number, z: number, nose: boolean) => {
    const xIn = 0.6;
    const t = nose ? Math.min(1, Math.max(0, (z - (fz + 0.05)) / 0.45)) : Math.min(1, Math.max(0, (rz - 0.1 - z) / 0.4));
    // The top outer edge is chamfered in, so the pod reads as a wedge.
    const top = Math.min(1, Math.max(0, (y - up(0.78)) / 0.22));
    const sgn = Math.sign(x);
    return sgn * (xIn + (Math.abs(x) - xIn) * (1 - (nose ? 0.45 : 0.2) * t) * (1 - 0.35 * top));
  };
  k.sides((s) => {
    k.add("paint", sidePanel(front, 0.17, 0.03, s * 0.77, lod >= 2 ? 3 : 1, lod >= 1 ? (x, y, z) => pod(x, y, z, true) : undefined));
    k.add("paint", sidePanel(rear, 0.16, 0.03, s * 0.78, lod >= 2 ? 3 : 1, lod >= 1 ? (x, y, z) => pod(x, y, z, false) : undefined));
    // Black arch liners.
    for (const [zc, yc] of [
      [fz, wy],
      [rz, w.ry],
    ]) {
      const band = archPoints(zc, yc, arch - 0.012, lod >= 1 ? 12 : 5, up(0.66)).concat(
        archPoints(zc, yc, arch + 0.012, lod >= 1 ? 12 : 5, up(0.66)).reverse(),
      ) as ZY[];
      k.add("dark", sidePanel(band, 0.17, 0.004, s * 0.75, 1));
    }
    // Black mud guard from the front pod down to the side pod.
    k.add(
      "dark",
      sidePanel(
        [
          [zCowl - 0.1, up(0.48)],
          [fz - arch + 0.02, up(0.48)],
          [fz - arch + 0.05, up(0.72)],
          [zCowl + 0.04, up(0.8)],
          [zCowl - 0.1, up(0.78)],
        ],
        0.05,
        0.015,
        s * 0.86,
        bs,
      ),
    );
  });

  // --------------------------------------------- nose and fascia --
  // Black lower nose with the grille, a skid plate sweeping up under it.
  k.add(
    "dark",
    roundLoft(
      [
        [fz + 0.22, 0.4, up(0.42), up(0.6), 0.04],
        [zNose - 0.02, 0.32, up(0.44), up(0.6), 0.04],
        [zNose + 0.06, 0.26, up(0.47), up(0.57), 0.03],
      ],
      1,
    ),
  );
  k.add("gap", place(plate(0.38, 0.09, 0.02, 0.02), [0, up(0.53), zNose + 0.065]));
  if (lod >= 1)
    for (let i = 0; i < 3; i++) k.box("gloss", [0.34, 0.012, 0.012], [0, up(0.505) + i * 0.025, zNose + 0.074], 0.004);
  k.box("metal", [0.5, 0.02, 0.5], [0, up(0.42), fz + 0.05], 0.01, [-0.15, 0, 0]);
  // Slit LED eyes: thin angular lamps along the top of the nose corners,
  // rising toward the outside, in a dark housing.
  k.sides((s) => {
    const eye = (x0: number, y0: number, x1: number, y1: number, t: number): [number, number][] =>
      [
        [x0, y0 - t],
        [x1, y1 - t * 0.4],
        [x1, y1 + t * 0.4],
        [x0, y0 + t],
      ].map(([x, y]) => [x * s, y] as [number, number]);
    const at: Point = [s * 0.26, up(0.68), zNose - 0.12];
    const rot: Point = [0.35, s * 0.55, 0];
    k.add("gloss", place(outlinePlate(eye(-0.1, -0.02, 0.17, 0.06, 0.045), 0.03, 0), at, rot));
    k.add("lamp", place(outlinePlate(eye(-0.08, -0.018, 0.15, 0.052, 0.012), 0.03, 0), [at[0], at[1], at[2]] as Point, rot).translate(0, 0.004, 0.012));
    // The lower accent lamp in the fender pod.
    k.add("lamp", place(outlinePlate(eye(-0.04, 0, 0.08, 0.03, 0.01), 0.02, 0), [s * 0.66, up(0.74), zNose - 0.22], [0.2, s * 0.6, 0]));
  });
  // Front bumper: a tube hoop with tow loops.
  k.tube("frame", [-0.42, up(0.46), zNose + 0.04], [0.42, up(0.46), zNose + 0.04], 0.028);
  k.sides((s) => k.tube("frame", [s * 0.42, up(0.46), zNose + 0.04], [s * 0.3, up(0.44), fz + 0.12], 0.026));
  k.box("red", [0.03, 0.08, 0.08], [0.12, up(0.42), zNose + 0.02], 0.012);

  // ------------------------------------------------ side and doors --
  k.sides((s) => {
    // Black side pod and rock slider under each door.
    k.add(
      "dark",
      sidePanel(
        [
          [zBack, up(0.44)],
          [zCowl - 0.08, up(0.44)],
          [zCowl - 0.04, up(0.6)],
          [zBack, up(0.62)],
        ],
        0.07,
        0.02,
        s * 0.83,
        bs,
      ),
    );
    k.tube("frame", [s * 0.92, up(0.47), zBack + 0.05], [s * 0.92, up(0.47), zCowl - 0.12], 0.028);
    // Half door: paint above a black lower, kicking up at the back.
    const door: ZY[] = [
      [zBack + 0.05, up(0.6)],
      [zCowl - 0.06, up(0.6)],
      [zCowl - 0.02, up(0.76)],
      [zCowl - 0.12, up(0.98)],
      [0.05, up(0.95)],
      [-0.4, up(1.02)],
      [zBack + 0.05, up(1.1)],
    ];
    k.add("paint", sidePanel(door, 0.04, 0.02, s * 0.85, lod >= 2 ? 2 : 1));
    // The black graphic slash across the door.
    k.add(
      "gloss",
      sidePanel(
        [
          [-0.5, up(0.62)],
          [0.15, up(0.62)],
          [-0.15, up(0.8)],
          [-0.6, up(0.86)],
        ],
        0.005,
        0.002,
        s * 0.892,
        1,
      ),
    );
    // Big intakes behind the seats, high on each side.
    k.add(
      "gloss",
      sidePanel(
        [
          [zBack - 0.5, up(1.0)],
          [zBack + 0.02, up(1.02)],
          [zBack - 0.02, up(1.3)],
          [zBack - 0.34, up(1.24)],
        ],
        0.1,
        0.02,
        s * 0.72,
        bs,
      ),
    );
    if (lod >= 1)
      for (let i = 0; i < 4; i++)
        k.box("dark", [0.012, 0.03, 0.34], [s * 0.825, up(1.07) + i * 0.055, zBack - 0.2], 0.004);
  });

  // -------------------------------------------------- engine deck --
  k.add(
    "dark",
    roundLoft(
      [
        [zBack, 0.6, up(0.62), up(1.0), 0.05],
        [rz - 0.1, 0.6, up(0.62), up(1.0), 0.05],
        [zTail + 0.05, 0.5, up(0.66), up(0.9), 0.05],
      ],
      1,
    ),
  );
  // Cargo tray on the deck.
  k.box("dark", [1.0, 0.04, 0.55], [0, up(1.03), rz + 0.12], 0.01);
  k.sides((s) => k.box("dark", [0.03, 0.1, 0.55], [s * 0.5, up(1.07), rz + 0.12], 0.01));
  k.box("dark", [1.0, 0.1, 0.03], [0, up(1.07), rz - 0.16], 0.01);
  // Thin LED tail lamps on the rear pod ends, the rear bumper and exhaust.
  k.sides((s) => {
    k.add("red", place(outlinePlate([[-0.1, -0.015], [0.1, 0.03], [0.1, 0.05], [-0.1, 0.005]].map(([x, y]) => [x * s, y] as [number, number]), 0.025, 0), [s * 0.74, up(0.86), zTail + 0.02], [0, Math.PI, 0]));
  });
  k.tube("frame", [-0.55, up(0.55), zTail - 0.06], [0.55, up(0.55), zTail - 0.06], 0.03);
  k.sides((s) => k.tube("frame", [s * 0.55, up(0.55), zTail - 0.06], [s * 0.45, up(0.62), zTail + 0.25], 0.026));
  k.box("dark", [0.1, 0.1, 0.18], [0, up(0.58), zTail], 0.015);
  k.add("metal", lathe([[0.045, 0], [0.055, -0.08], [0.05, -0.09]], [0.25, up(0.78), zTail + 0.02], "z", lod >= 1 ? 12 : 6));

  // ---------------------------------------------------- roll cage --
  // Sweeps back from the cowl to a short roof, then down behind the seats
  // with braces running back over the engine.
  const roofY = up(1.66);
  const steps = lod >= 2 ? 4 : lod >= 1 ? 2 : 1;
  const cageR = 0.03;
  const aFoot = (s: number): Point => [s * 0.74, up(1.0), zCowl - 0.06];
  const aTop = (s: number): Point => [s * 0.64, roofY, -0.02];
  const bTop = (s: number): Point => [s * 0.66, roofY - 0.02, zBack + 0.12];
  const bFoot = (s: number): Point => [s * 0.74, up(1.0), zBack - 0.04];
  k.sides((s) => {
    bentTube(k, "frame", [aFoot(s), [s * 0.71, up(1.5), 0.22], aTop(s)], cageR, steps);
    k.tube("frame", aTop(s), bTop(s), cageR);
    bentTube(k, "frame", [bTop(s), [s * 0.71, up(1.3), zBack + 0.02], bFoot(s)], cageR, steps);
    // Rear braces down over the engine deck.
    k.tube("frame", [s * 0.68, up(1.42), zBack + 0.06], [s * 0.5, up(1.02), rz - 0.05], 0.025);
    // Door bar.
    k.tube("frame", [s * 0.78, up(1.08), zCowl - 0.12], [s * 0.78, up(1.12), zBack + 0.02], 0.022);
  });
  k.tube("frame", aTop(-1), aTop(1), cageR);
  k.tube("frame", bTop(-1), bTop(1), cageR);
  // Harness bar across behind the seats, and the X3's roof.
  k.tube("frame", [-0.72, up(1.2), zBack + 0.01], [0.72, up(1.2), zBack + 0.01], 0.028);
  k.add("gloss", place(plate(1.32, 0.66, 0.03, 0.08), [0, roofY + 0.035, (zBack + 0.1) / 2], [-Math.PI / 2, 0, 0]));

  // ---------------------------------------------- suspension ---
  if (lod >= 1) {
    k.sides((s) => {
      const hubF: Point = [s * (w.x - w.tireHalf - 0.04), wy, fz];
      for (const dz of [-0.16, 0.16]) {
        k.tube("frame", [s * 0.3, up(0.44), fz + dz], [hubF[0], wy - 0.06, fz], 0.022);
        k.tube("frame", [s * 0.3, up(0.62), fz + dz * 0.8], [hubF[0], wy + 0.1, fz], 0.018);
      }
      k.box("metal", [0.07, 0.24, 0.1], hubF, 0.02);
      // Rear trailing arm from the chassis middle back to the hub.
      const hubR: Point = [s * (w.rx - w.tireHalf - 0.04), w.ry, rz];
      k.tube("frame", [s * 0.62, up(0.5), zBack + 0.1], hubR, 0.035);
      k.tube("frame", [s * 0.3, up(0.48), rz + 0.1], [hubR[0], w.ry - 0.05, rz], 0.018);
      k.tube("frame", [s * 0.3, up(0.6), rz + 0.1], [hubR[0], w.ry + 0.08, rz], 0.016);
      k.box("metal", [0.07, 0.24, 0.1], hubR, 0.02);
      // Coil-overs with piggyback reservoirs.
      for (const [z, y, x] of [
        [fz, wy, w.x],
        [rz, w.ry, w.rx],
      ]) {
        const top: Point = [s * 0.46, up(0.9), z - Math.sign(z) * 0.22];
        const bottom: Point = [s * (x - w.tireHalf - 0.1), y - 0.02, z - Math.sign(z) * 0.02];
        k.tube("metal", top, bottom, 0.024);
        k.add("spring", ...coilRings(top, bottom, 0.055, lod >= 2 ? 9 : 5));
        k.tube("red", [top[0] + s * 0.06, top[1] - 0.02, top[2]], [top[0] + s * 0.07, top[1] - 0.2, top[2]], 0.028);
      }
    });
  }

  // ------------------------------------------------------- cockpit --
  if (lod === 0) {
    // Far away: two seat blocks and the dash are all that shows.
    k.sides((s) => {
      k.box("seat", [0.46, 0.14, 0.5], [s * 0.36, up(0.66), -0.22], 0.04);
      k.box("seat", [0.46, 0.9, 0.12], [s * 0.36, up(1.1), -0.56], 0.04, [-0.32, 0, 0]);
    });
    k.box("cabin", [1.3, 0.24, 0.26], [0, up(0.92), zCowl - 0.18], 0.04);
    k.driverSeat({ pelvis: [0.36, up(0.78), -0.24], wheel: [0.36, up(1.0), zCowl - 0.48], tilt: -0.75, radius: 0.17, lean: -0.32, floorDrop: 0.3 });
    return;
  }
  const floorY = up(0.45);
  k.box("dark", [1.5, 0.08, zCowl - zBack], [0, floorY - 0.04, (zCowl + zBack) / 2], 0.02);
  // Firewall behind the seats and the front toe board.
  k.box("dark", [1.3, 0.6, 0.04], [0, up(0.75), zBack + 0.01], 0.01);
  k.box("dark", [1.3, 0.3, 0.04], [0, up(0.6), zCowl - 0.06], 0.01, [-0.6, 0, 0]);
  // Center tunnel and console with the gated shifter.
  k.box("dark", [0.28, 0.26, zCowl - zBack - 0.3], [0, floorY + 0.12, (zCowl + zBack) / 2 + 0.05], 0.04);
  const seatX = 0.36;
  const seatZ = -0.22;
  k.sides((s) => {
    const x = s * seatX;
    // Racing shell: low cushion, tall back with a built-in headrest.
    k.add(
      "seat",
      roundLoft(
        [
          [seatZ - 0.24, 0.23, up(0.58), up(0.7), 0.06],
          [seatZ + 0.25, 0.23, up(0.6), up(0.72), 0.06],
        ],
        lod >= 2 ? 3 : 1,
        x,
      ),
    );
    k.box("seat", [0.48, 0.78, 0.12], [x, up(1.06), seatZ - 0.32], 0.06, [-0.32, 0, 0], lod >= 2 ? 2 : 1);
    k.box("seat", [0.34, 0.22, 0.12], [x, up(1.5), seatZ - 0.47], 0.05, [-0.32, 0, 0], lod >= 2 ? 2 : 1);
    if (lod >= 1)
      // Side bolsters on cushion and back.
      for (const b of [-1, 1]) {
        k.box("seat", [0.07, 0.14, 0.46], [x + b * 0.23, up(0.73), seatZ], 0.03);
        k.box("seat", [0.07, 0.5, 0.12], [x + b * 0.23, up(1.0), seatZ - 0.27], 0.03, [-0.32, 0, 0]);
      }
    if (lod >= 2) {
      // Harness slots and the 4-point belt: shoulder straps over the
      // harness bar, a lap belt and the buckle.
      k.box("gap", [0.04, 0.08, 0.02], [x - 0.09, up(1.38), seatZ - 0.39], 0.01, [-0.32, 0, 0]);
      k.box("gap", [0.04, 0.08, 0.02], [x + 0.09, up(1.38), seatZ - 0.39], 0.01, [-0.32, 0, 0]);
      for (const b of [-1, 1]) {
        k.tube("red", [x + b * 0.09, up(1.2), zBack + 0.02], [x + b * 0.09, up(1.36), seatZ - 0.37], 0.012);
        k.tube("red", [x + b * 0.09, up(1.36), seatZ - 0.33], [x + b * 0.07, up(0.8), seatZ + 0.05], 0.012);
        k.tube("red", [x + b * 0.2, up(0.74), seatZ - 0.15], [x + b * 0.04, up(0.78), seatZ + 0.1], 0.012);
      }
      k.box("metal", [0.08, 0.06, 0.03], [x, up(0.79), seatZ + 0.11], 0.01);
      // Seat stitching.
      for (const dz of [-0.1, 0.05, 0.2]) k.box("cabin", [0.36, 0.006, 0.008], [x, up(0.722), seatZ + dz], 0.002);
    }
  });
  // Padded cage bars at head height.
  k.tube("seat", [-0.6, up(1.2), zBack + 0.01], [-0.1, up(1.2), zBack + 0.01], 0.042);
  k.tube("seat", [0.1, up(1.2), zBack + 0.01], [0.6, up(1.2), zBack + 0.01], 0.042);

  // Dash: a wrap panel under the cowl.
  k.add(
    "cabin",
    roundLoft(
      [
        [zCowl - 0.3, 0.68, up(0.82), up(1.02), 0.06, 0.62],
        [zCowl - 0.06, 0.7, up(0.8), up(1.05), 0.06, 0.64],
      ],
      lod >= 2 ? 3 : 1,
    ),
  );
  const dashZ = zCowl - 0.3;
  // Display hood over the 4.5-inch screen, ahead of the driver.
  k.box("gloss", [0.3, 0.06, 0.16], [seatX, up(1.08), dashZ + 0.06], 0.02);
  k.add("lens", place(plate(0.2, 0.11, 0.012, 0.012), [seatX, up(1.0), dashZ - 0.005], [-0.25, Math.PI, 0]));
  k.driverSeat({
    pelvis: [seatX, up(0.78), seatZ - 0.02],
    wheel: [seatX, up(1.0), dashZ - 0.18],
    tilt: -0.75,
    radius: 0.17,
    lean: -0.32,
    floorDrop: 0.3,
  });
  // Steering column into the dash.
  k.tube("dark", [seatX, up(1.0), dashZ - 0.16], [seatX, up(0.95), dashZ + 0.06], 0.035);
  if (lod >= 2) {
    // The screen, glowing.
    k.add("lamp", place(plate(0.17, 0.09, 0.006, 0.008), [seatX, up(1.0), dashZ - 0.012], [-0.25, Math.PI, 0]));
    // Center switch panel, vents, glovebox and the passenger grab handle.
    k.add("gloss", place(plate(0.24, 0.14, 0.012, 0.015), [0, up(0.95), dashZ - 0.005], [-0.2, Math.PI, 0]));
    for (let i = 0; i < 6; i++)
      k.box("metal", [0.025, 0.035, 0.015], [-0.08 + (i % 3) * 0.08, up(0.93) + Math.floor(i / 3) * 0.05, dashZ - 0.02], 0.004);
    k.sides((s) => k.add("dark", lathe([[0.04, 0], [0.042, -0.012], [0.03, -0.015]], [s * 0.6, up(0.98), dashZ - 0.005], "z", 12)));
    k.box("gap", [0.3, 0.12, 0.012], [-seatX, up(0.9), dashZ - 0.006], 0.02);
    // Shifter gate and lever, cup holders.
    k.box("gloss", [0.1, 0.02, 0.18], [0, floorY + 0.26, 0.15], 0.01);
    k.tube("metal", [0, floorY + 0.26, 0.17], [0, floorY + 0.4, 0.12], 0.012);
    k.add("dark", rounded([0.05, 0.05, 0.06], [0, floorY + 0.42, 0.115], 0.02));
    for (const dz of [-0.12, -0.24]) k.add("gap", lathe([[0.035, 0], [0.035, -0.04]], [0, floorY + 0.255, dz], "y", 10));
    // Pedals in the driver footwell, and floor mats.
    k.box("metal", [0.08, 0.14, 0.02], [seatX - 0.08, floorY + 0.12, zCowl - 0.2], 0.01, [-0.5, 0, 0]);
    k.box("metal", [0.06, 0.18, 0.02], [seatX + 0.06, floorY + 0.14, zCowl - 0.2], 0.01, [-0.5, 0, 0]);
    k.sides((s) => k.box("rubber", [0.42, 0.01, 0.6], [s * seatX, floorY + 0.006, 0.25], 0.01));
  }
  // Passenger grab handle and the door grab handles.
  bentTube(k, "frame", [[-seatX - 0.14, up(1.04), dashZ - 0.02], [-seatX, up(1.2), dashZ - 0.1], [-seatX + 0.14, up(1.04), dashZ - 0.02]], 0.016, lod >= 2 ? 4 : 1);
  if (lod >= 1) k.sides((s) => k.tube("dark", [s * 0.8, up(1.0), 0.15], [s * 0.8, up(1.0), -0.2], 0.018));
}
