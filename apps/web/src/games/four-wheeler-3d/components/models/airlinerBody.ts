/**
 * The Boeing 737-800 style airliner, built in real meters at its real size
 * (lib/transport.ts "airliner"): 39.5 m nose to tail, 35.9 m wingtip to
 * wingtip, a 3.76 m round fuselage with its axis 3.2 m off the ground.
 *
 * Outside: the long barrel with a row of small passenger windows a side,
 * the pointed nose with the six-pane cockpit glass, low swept wings with
 * blended winglets, the two big round engines hung under the wings, the
 * swept fin and the tailplane on the tail cone, the forward left door with
 * its boarding stairs, tricycle gear. Our own livery: white with a blue
 * cheatline and a blue tail, no real airline's logos.
 *
 * The fuselage axis is y = 0 and the nose faces +Z; the wheels touch
 * y = -AXIS_HEIGHT. The walk-in cabin is its own room
 * (components/architecture/jetCabins.ts).
 */
import * as THREE from "three";
import { MeterKit } from "./carBodies";
import { ellipsoid } from "./modelGeometry";
import { lathe } from "./shapes";
import { mirrorX, surface } from "./jetBody";

export const AIRLINER_LENGTH = 39.5;
export const AIRLINER_SPAN = 35.9;
/** Fuselage outer radius (3.76 m across) and the axis height, real meters. */
const R = 1.88;
export const AIRLINER_AXIS_HEIGHT = 3.2;
const GROUND = -AIRLINER_AXIS_HEIGHT;
const NOSE = AIRLINER_LENGTH / 2;
const TAIL = -AIRLINER_LENGTH / 2;
/** The round barrel runs between these stations. */
const BARREL_BACK = -10.5,
  BARREL_FRONT = 13.6;
/** The forward left (L1) door and its stairs: z, the sill height, how far the stairs reach out. */
export const AIRLINER_DOOR = { z: 14.6, sill: -0.55, out: 3.4 } as const;

/** The tail cone rises toward the tail. */
function upsweep(g: THREE.BufferGeometry) {
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    if (z < BARREL_BACK) pos.setY(i, pos.getY(i) + 0.085 * (BARREL_BACK - z));
  }
  g.computeVertexNormals();
  return g;
}

export function buildAirliner(k: MeterKit) {
  // ---- Fuselage: nose, barrel, upswept tail cone -----------------------------
  k.add(
    "paint",
    lathe(
      [
        [R, BARREL_FRONT],
        [R * 0.985, 15.0],
        [R * 0.92, 16.4],
        [R * 0.8, 17.5],
        [R * 0.62, 18.5],
        [R * 0.38, 19.2],
        [R * 0.12, 19.65],
        [0.02, NOSE],
      ],
      [0, 0, 0],
      "z",
      32,
    ),
  );
  k.add(
    "paint",
    new THREE.CylinderGeometry(R, R, BARREL_FRONT - BARREL_BACK, 40, 1, true)
      .rotateX(Math.PI / 2)
      .translate(0, 0, (BARREL_FRONT + BARREL_BACK) / 2),
  );
  k.add(
    "paint",
    upsweep(
      lathe(
        [
          [0.16, TAIL],
          [0.5, -19.0],
          [0.95, -17.4],
          [1.4, -15.2],
          [1.72, -12.8],
          [R, BARREL_BACK],
        ],
        [0, 0, 0],
        "z",
        32,
      ),
    ),
  );
  // Wing-to-body fairing and the belly.
  k.add("paint", ellipsoid([2.05, 1.05, 7.4], [0, -1.15, 0.4]));
  // Our own livery: a blue cheatline down each side and a blue belly band.
  k.sides((s) => {
    k.box("livery", [0.03, 0.16, BARREL_FRONT - BARREL_BACK + 2.5], [s * Math.sqrt(R * R - 0.1 * 0.1) + s * 0.01, -0.1, 1.4], 0.01);
    k.box("livery", [0.03, 0.06, BARREL_FRONT - BARREL_BACK + 2.2], [s * Math.sqrt(R * R - 0.18 * 0.18) + s * 0.01, -0.28, 1.4], 0.01);
  });

  // ---- Passenger windows: one row a side, about every half meter ------------
  const winY = 0.32;
  const winX = Math.sqrt(R * R - winY * winY) + 0.006;
  k.sides((s) => {
    for (let z = 12.2; z > -9.6; z -= 0.508) {
      // Over the wing the overwing exits replace two windows.
      if (Math.abs(z - 0.4) < 0.3) continue;
      k.box("glass", [0.03, 0.34, 0.24], [s * winX, winY, z], 0.08);
    }
    // Doors: forward and aft passenger doors, the overwing exits.
    for (const [z, w, h] of [
      [AIRLINER_DOOR.z, 0.86, 1.83],
      [-9.0, 0.76, 1.83],
      [0.6, 0.51, 0.97],
      [-0.2, 0.51, 0.97],
    ] as const) {
      const x = Math.sqrt(R * R - 0.2 * 0.2);
      k.box("gap", [0.03, h, w], [s * (x + 0.012), h > 1.5 ? -0.1 + 0.2 : 0.28, z], 0.08);
    }
  });

  // ---- Cockpit glass: three panes a side wrapping round the nose ------------
  k.sides((s) => {
    const panes: [number, number, number, number, number][] = [
      // x, y, z, yaw, width
      [s * 0.42, 0.98, 18.0, s * 0.18, 0.72],
      [s * 0.98, 0.9, 17.55, s * 0.62, 0.66],
      [s * 1.36, 0.78, 16.75, s * 1.05, 0.58],
    ];
    for (const [x, y, z, yaw, w] of panes) k.box("glass", [w, 0.46, 0.04], [x, y, z], 0.03, [-0.55, yaw, 0]);
  });

  // ---- Wings with blended winglets -----------------------------------------
  const rootY = -1.25;
  const span = AIRLINER_SPAN / 2;
  k.sides((s) => {
    const tip = span - 0.6;
    const wing = surface(
      [
        [0, 3.4],
        [tip, -6.6],
        [tip, -8.0],
        [5.3, -5.6],
        [0, -4.4],
      ],
      0.5,
    );
    wing.rotateX(Math.PI / 2);
    if (s < 0) mirrorX(wing);
    // Dihedral: six degrees, tips higher.
    const pos = wing.getAttribute("position");
    for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + rootY + Math.abs(pos.getX(i)) * 0.1);
    wing.computeVertexNormals();
    k.add("paint", wing);
    const tipX = s * tip,
      tipY = rootY + tip * 0.1;
    const wl = surface(
      [
        [-6.6, 0],
        [-8.0, 0],
        [-8.9, 2.4],
        [-8.2, 2.4],
      ],
      0.12,
    ).rotateY(-Math.PI / 2);
    wl.rotateZ(-s * 0.12).translate(tipX, tipY, 0);
    k.add("livery", wl);
    k.add(s > 0 ? "navGreen" : "navRed", ellipsoid([0.09, 0.07, 0.12], [tipX + s * 0.06, tipY + 0.06, -6.7]));

    // ---- Engine under the wing on its pylon (CFM56: big and round, flat-bottomed).
    const ex = s * 4.9,
      ey = -2.05,
      zf = 2.6,
      zr = -1.9;
    k.add("paint", lathe([[0.62, zr - 0.5], [0.8, zr], [0.98, zr + 1.4], [1.03, zf - 1.2], [1.0, zf - 0.3], [0.92, zf]], [ex, ey, 0], "z", 28));
    k.add("chrome", lathe([[0.92, zf - 0.1], [0.96, zf - 0.05], [0.88, zf + 0.04]], [ex, ey, 0], "z", 28));
    k.add("dark", lathe([[0.0, zf - 0.35], [0.88, zf - 0.3]], [ex, ey, 0], "z", 24));
    k.add("metal", lathe([[0.22, zf - 0.34], [0.0, zf - 0.02]], [ex, ey, 0], "z", 12));
    k.add("dark", lathe([[0.0, zr - 1.0], [0.36, zr - 0.85], [0.6, zr - 0.5]], [ex, ey, 0], "z", 16));
    k.box("paint", [0.32, 0.9, 3.6], [ex, ey + 0.95, 0.2], 0.1);
    for (const f of [0.35, 0.6, 0.82]) {
      const x = s * (2.2 + f * (tip - 2.2));
      const zte = -4.4 - f * 3.4;
      k.add("paint", ellipsoid([0.14, 0.16, 1.0], [x, rootY + Math.abs(x) * 0.1 - 0.22, zte - 0.1]));
    }
  });

  // ---- Tail: swept fin and the tailplane low on the cone -------------------
  const fin = surface(
    [
      [-12.4, 1.2],
      [-18.6, 1.4],
      [-19.6, 8.0],
      [-17.2, 8.0],
    ],
    0.36,
  ).rotateY(-Math.PI / 2);
  k.add("livery", upsweep(fin));
  k.sides((s) => {
    const stab = surface(
      [
        [0, -15.4],
        [6.4, -18.5],
        [6.4, -19.5],
        [0, -18.8],
      ],
      0.22,
    ).rotateX(Math.PI / 2);
    if (s < 0) mirrorX(stab);
    stab.translate(0, 0.25 + 0.085 * 6, 0);
    stab.computeVertexNormals();
    k.add("paint", stab);
  });
  k.add("lamp", ellipsoid([0.1, 0.1, 0.1], [0, 0.6 + 0.085 * 9.2, TAIL - 0.05]));

  // ---- Boarding stairs at the forward left door -------------------------------
  const { z: dz, sill, out } = AIRLINER_DOOR;
  const dw = 0.86,
    steps = 9;
  k.box("gap", [0.05, 1.83, dw], [R - 0.02, sill + 0.92, dz], 0.06);
  for (let i = 0; i < steps; i++) {
    const t = (i + 1) / steps;
    k.box("trim", [0.4, 0.06, dw + 0.2], [R + t * out - 0.12, sill + (GROUND - sill) * t + 0.03, dz], 0.01);
  }
  k.sides((side) => {
    const zz = dz + side * (dw / 2 + 0.1);
    k.tube("metal", [R + 0.05, sill, zz], [R + out, GROUND + 0.05, zz], 0.05);
    k.tube("chrome", [R + 0.1, sill + 0.95, zz], [R + out, GROUND + 1.0, zz], 0.025);
    k.tube("chrome", [R + out, GROUND + 0.05, zz], [R + out, GROUND + 1.0, zz], 0.025);
  });

  // ---- Landing gear -----------------------------------------------------------
  const wheel = (x: number, z: number, r: number, w: number) =>
    k.add("rubber", lathe([[r * 0.55, -w / 2], [r, -w / 2 + 0.04], [r, w / 2 - 0.04], [r * 0.55, w / 2]], [x, GROUND + r, z], "x", 18));
  k.tube("metal", [0, -1.5, 15.9], [0, GROUND + 0.35, 15.9], 0.09);
  for (const x of [-0.2, 0.2]) wheel(x, 15.9, 0.35, 0.24);
  k.sides((s) => {
    k.tube("metal", [s * 2.85, rootY + 0.1, -1.2], [s * 2.85, GROUND + 0.56, -1.2], 0.13);
    for (const dx of [-0.32, 0.32]) wheel(s * 2.85 + dx, -1.2, 0.56, 0.34);
  });
  k.add("lamp", ellipsoid([0.08, 0.08, 0.08], [0, -1.6, 16.2]));
  // A red anti-collision beacon on the belly and the roof.
  k.add("red", ellipsoid([0.12, 0.06, 0.12], [0, R + 0.03, 2.0]));
  k.add("red", ellipsoid([0.12, 0.06, 0.12], [0, -R - 0.32, -3.0]));
}
