import * as THREE from "three";
import { Kit, type Solid } from "./kit";
import { M, doorway, gableEnds, gableRoof, houseWindow } from "./parts";
import {
  ceilingLights,
  chair,
  checkout,
  shelving,
  sofa,
  table,
  tileFloor,
  tireRack,
  toolChest,
  workbench,
} from "./interiors";

/**
 * Mudfest's buildings, built like the real ones (components/MudfestRow.tsx,
 * components/MudfestCampground.tsx):
 * - the Mud Shop: a pre-engineered steel building (tan ribbed panels, a
 *   slate wainscot, brown roof, roll-up doors) with red-iron frames, white
 *   vinyl insulation, shop lights, a parts counter, benches, chests and racks;
 * - the Mud Trucks sales office: a modular office on skirting with a wood
 *   deck and steps, a drop ceiling, desks, a sofa and a water cooler;
 * - the campground bathhouse: a log comfort station on a fieldstone
 *   foundation with a green metal roof, men's and women's sides, stalls,
 *   sinks, mirrors and dryers.
 * Each returns merged parts plus solid boxes, shell and inside separately so
 * the inside only draws when you are close.
 */
export type KitParts = { key: string; geometry: THREE.BufferGeometry }[];
export type Built = { shell: KitParts; inside: KitParts; solids: Solid[] };

const cache = new Map<string, Built>();
function cached(name: string, make: () => Built) {
  let b = cache.get(name);
  if (!b) {
    b = make();
    cache.set(name, b);
  }
  return b;
}

/** Builds shell and inside with separate kits; solids from both. */
function twoKits(shell: (k: Kit) => void, inside: (k: Kit) => void): Built {
  const a = new Kit(),
    b = new Kit();
  shell(a);
  inside(b);
  return {
    shell: a.build({ atlas: true }),
    inside: b.build({ atlas: true }),
    solids: [...a.solids(), ...b.solids()],
  };
}

// ---------------------------------------------------------------------------
// The Mud Shop
// ---------------------------------------------------------------------------

export const MUD_SHOP_SIZE = { w: 20, d: 14, h: 6, doorL: -4.5, doorR: 4.5, doorW: 6, doorH: 4.6 };
const SHOP_WALL = "ribSteel|#d8c9a6";
const SHOP_WAINSCOT = "ribSteel|#5b4a3b";
const SHOP_ROOF = "ribSteel|#7a5640";
const SHOP_TRIM = "paint|#e8892b|0.5|0.2";
const RED_IRON = "paint|#9c3f2b|0.6|0.2";
const LINER = "paint|#f3eee2|0.85";
const ROLLUP = "paint|#e9e7e0|0.45|0.35";
const RUBBER = "paint|#1b1b1b|0.92";

/** One wall run along x at depth z, outer face toward `out` (+1 / -1). */
function steelRun(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, out: number) {
  const len = x1 - x0,
    cx = (x0 + x1) / 2,
    h = y1 - y0,
    cy = (y0 + y1) / 2;
  // Ribbed skin outside, vinyl-faced insulation inside, studs (girts) between.
  k.box(SHOP_WALL, [len, h, 0.04], [cx, cy, z + out * 0.08]);
  k.box(LINER, [len, h, 0.1], [cx, cy, z - out * 0.03]);
  if (y0 < 1.1) k.box(SHOP_WAINSCOT, [len + 0.01, Math.min(1.1, y1) - y0, 0.045], [cx, (y0 + Math.min(1.1, y1)) / 2, z + out * 0.105]);
}

function mudShop(): Built {
  const { w: W, d: D, h: H, doorL, doorR, doorW, doorH } = MUD_SHOP_SIZE;
  const rise = 0.9;
  return twoKits(
    (k) => {
      // Slab and apron (the floor inside and the pad out front).
      k.box(M.concrete, [W + 6, 0.12, D + 8], [0, 0.06, 0]);
      for (let x = -W / 2 - 3; x <= W / 2 + 3.01; x += 3.25) k.box(M.darkConcrete, [0.02, 0.004, D + 8], [x, 0.121, 0]);
      // Back wall and gable ends (ridge runs front to back).
      steelRun(k, -W / 2, W / 2, 0.12, H, -D / 2, -1);
      for (const s of [-1, 1])
        k.at([(s * W) / 2, 0, 0], (s * Math.PI) / 2, () => {
          steelRun(k, -D / 2, D / 2, 0.12, H, 0, 1);
          for (const z of [-3.5, 3.5]) houseWindow(k, z, 2.4, { w: 1.5, h: 0.95, room: false, trim: SHOP_TRIM });
        });
      // Front: three piers and two headers around the roll-up doors.
      const openings = [doorL - doorW / 2, doorL + doorW / 2, doorR - doorW / 2, doorR + doorW / 2];
      const piers: [number, number][] = [
        [-W / 2, openings[0]],
        [openings[1], openings[2]],
        [openings[3], W / 2],
      ];
      for (const [x0, x1] of piers) steelRun(k, x0, x1, 0.12, H, D / 2, 1);
      for (const x of [doorL, doorR]) steelRun(k, x - doorW / 2, x + doorW / 2, doorH, H, D / 2, 1);
      gableEnds(k, SHOP_WALL, W - 0.1, D + 0.2, H, rise, 0.12);
      // gableEnds runs the ridge along z: it wants the span as width.
      gableRoof(k, { w: W, d: D, eave: H, rise, roof: SHOP_ROOF, side: 0.45, end: 0.35, fascia: SHOP_TRIM });
      // Flashing: orange base trim, corner trim and the eave line.
      for (const s of [-1, 1]) {
        k.box(SHOP_TRIM, [0.14, H, 0.14], [s * (W / 2 + 0.06), H / 2, D / 2 + 0.06]);
        k.box(SHOP_TRIM, [0.14, H, 0.14], [s * (W / 2 + 0.06), H / 2, -D / 2 - 0.06]);
      }
      k.box(SHOP_TRIM, [W + 0.3, 0.08, 0.05], [0, 1.12, D / 2 + 0.13]);
      // Roll-up doors: guides both sides, coil hood up top; left door half down.
      for (const x of [doorL, doorR]) {
        for (const s of [-1, 1]) k.box(M.galv, [0.1, doorH, 0.14], [x + s * (doorW / 2 + 0.05), doorH / 2, D / 2 - 0.12]);
        k.box(M.galv, [doorW + 0.3, 0.55, 0.55], [x, doorH + 0.3, D / 2 - 0.4]);
        k.box(M.darkTrim, [doorW, 0.12, 0.06], [x, doorH - 0.05, D / 2 + 0.06]);
      }
      const down = 2.4;
      k.box(ROLLUP, [doorW - 0.05, down, 0.05], [doorL, doorH - down / 2, D / 2 - 0.08]);
      for (let i = 0; i <= Math.round(down / 0.08); i++) k.box("paint|#c9c6bd|0.5|0.35", [doorW - 0.05, 0.012, 0.055], [doorL, doorH - 0.04 - i * 0.08, D / 2 - 0.075]);
      k.box(M.darkTrim, [doorW - 0.05, 0.06, 0.07], [doorL, doorH - down, D / 2 - 0.08]);
      k.box(M.galv, [0.3, 0.06, 0.04], [doorL, doorH - down + 0.25, D / 2 - 0.04]);
      // Steel walk door with a window in the left pier, wall packs over doors.
      k.box("ribSteel|#e2e2de", [0.95, 2.1, 0.05], [-W / 2 + 1.25, 1.17, D / 2 + 0.13]);
      k.box(M.windowGlass, [0.35, 0.5, 0.02], [-W / 2 + 1.25, 1.65, D / 2 + 0.16]);
      k.box(M.galv, [0.14, 0.04, 0.06], [-W / 2 + 1.6, 1.05, D / 2 + 0.17]);
      for (const x of [doorL, doorR, -W / 2 + 1.25]) {
        k.box(M.darkTrim, [0.32, 0.26, 0.2], [x, x === -W / 2 + 1.25 ? 2.75 : doorH + 0.95, D / 2 + 0.2]);
        k.box(M.lamp, [0.24, 0.02, 0.14], [x, (x === -W / 2 + 1.25 ? 2.75 : doorH + 0.95) - 0.135, D / 2 + 0.21]);
      }
      // Mud tires stacked by the corner, a pair of 54s leaned on the wall.
      for (let i = 0; i < 4; i++)
        k.raw(RUBBER, new THREE.TorusGeometry(0.62 - i * 0.04, 0.3, 10, 22).rotateX(Math.PI / 2), [-W / 2 - 1.6, 0.32 + i * 0.62, D / 2 + 1.5]);
      k.solid([1.9, 2.6, 1.9], [-W / 2 - 1.6, 1.3, D / 2 + 1.5]);
      for (let i = 0; i < 2; i++) {
        k.raw(RUBBER, new THREE.TorusGeometry(0.85, 0.42, 10, 24), [W / 2 + 1.8, 1.05, D / 2 - 1 - i * 2.4]);
        k.solid([2.5, 2.5, 0.9], [W / 2 + 1.8, 1.25, D / 2 - 1 - i * 2.4]);
      }
      // Solid walls (the same boxes as ever): back, sides, piers, the door.
      k.solid([W, H, 0.4], [0, H / 2, -D / 2]);
      for (const s of [-1, 1]) k.solid([0.4, H, D], [(s * W) / 2, H / 2, 0]);
      for (const [x0, x1] of piers) k.solid([x1 - x0, H, 0.4], [(x0 + x1) / 2, H / 2, D / 2]);
      k.solid([doorW, 2.4, 0.4], [doorL, doorH - 1.2, D / 2]);
      k.solid([W + 1, 0.4, D + 1], [0, H + rise / 2 + 0.2, 0]);
    },
    (k) => {
      // Red-iron rigid frames: columns on the side walls, rafters to the ridge.
      for (const z of [-D / 2 + 0.3, 0, D / 2 - 0.3]) {
        for (const s of [-1, 1]) {
          k.box(RED_IRON, [0.3, H, 0.22], [s * (W / 2 - 0.3), H / 2, z]);
          k.beam(RED_IRON, [s * (W / 2 - 0.3), H - 0.35, z], [0, H + rise - 0.4, z], 0.4, 0.2);
        }
      }
      // Purlins and the white liner under the roof panels.
      const slope = Math.atan2(rise, W / 2);
      for (const s of [-1, 1]) {
        const L = Math.hypot(W / 2, rise);
        k.box(LINER, [L, 0.03, D - 0.2], [(s * W) / 4, H + rise / 2 - 0.2, 0], { rot: [0, 0, -s * slope] });
        for (let i = 1; i < 5; i++) {
          const x = (s * (W / 2) * i) / 5;
          k.box(M.galv, [0.08, 0.2, D - 0.2], [x, H + rise * (1 - Math.abs(x) / (W / 2)) - 0.32, 0]);
        }
      }
      ceilingLights(k, W - 2, D - 2, H - 0.2, "strip");
      // Oil stains and a floor drain under the lift; the lift's top beam.
      k.cylinder("paint|#3d3a35|0.4", 1.2, 1.2, 0.005, [doorR, 0.124, 0.4], 18);
      k.box(M.galv, [0.5, 0.01, 0.5], [doorR, 0.126, -1.6]);
      // Two-post lift: posts either side of the truck, the overhead beam, arms.
      for (const s of [-1, 1]) {
        k.box(SHOP_TRIM, [0.32, 4.4, 0.32], [doorR, 2.32, s * 1.85]);
        k.box(SHOP_TRIM, [0.55, 0.06, 0.55], [doorR, 0.15, s * 1.85]);
        k.box(M.galv, [0.12, 0.12, 4.3], [doorR + s * 0.25, 4.3, 0]);
        for (const e of [-1, 1]) k.box(M.galv, [1.3, 0.1, 0.14], [doorR + e * 0.75, 0.95, s * 1.45], { rot: [0, e * s * 0.35, 0] });
      }
      k.box(SHOP_TRIM, [0.35, 0.28, 4.0], [doorR, 4.55, 0]);
      // Parts counter by the left door, register and a parts catalog.
      k.at([0, 0.12, 0], 0, () => checkout(k, -5.5, -1.2, 2.6));
      // Shelves of parts boxes and a mud tire rack down the left wall.
      k.at([-W / 2 + 0.75, 0.12, 0], 0, () => {
        shelving(k, 0, -3.6, 3.2, 0.6, Math.PI / 2);
        tireRack(k, 0.1, 2.6, Math.PI / 2);
      });
      // Benches, chests and a compressor along the back wall.
      k.at([0, 0.12, 0], 0, () => {
        workbench(k, -6.2, -D / 2 + 0.75, 3.4);
        toolChest(k, -2.8, -D / 2 + 0.6);
        toolChest(k, 8.2, -D / 2 + 0.6);
        k.cylinder("paint|#2c5d8f|0.4|0.3", 0.32, 0.32, 1.5, [-1.0, 0.85, -D / 2 + 0.6], 16);
        k.box(M.darkTrim, [0.5, 0.3, 0.4], [-1.0, 1.75, -D / 2 + 0.6]);
        k.solid([0.7, 1.9, 0.7], [-1.0, 0.95, -D / 2 + 0.6]);
        // Tire changer and wheel balancer by the right wall.
        k.box("paint|#c4352a|0.45|0.3", [0.9, 1.0, 0.8], [W / 2 - 1.0, 0.5, -2.2]);
        k.cylinder(M.galv, 0.42, 0.42, 0.06, [W / 2 - 1.0, 1.04, -2.2], 18);
        k.box(M.darkTrim, [0.12, 1.2, 0.12], [W / 2 - 0.65, 1.6, -2.2]);
        k.solid([1.0, 1.5, 0.9], [W / 2 - 1.0, 0.75, -2.2]);
        k.box("paint|#2f6fb0|0.45|0.3", [0.7, 1.1, 0.6], [W / 2 - 1.0, 0.55, -4.0]);
        k.cylinder(M.darkTrim, 0.04, 0.04, 0.4, [W / 2 - 1.0, 1.15, -3.75], 8);
        k.solid([0.8, 1.2, 0.7], [W / 2 - 1.0, 0.6, -4.0]);
      });
      // Parts posters and a clock on the back wall.
      for (const [x, c] of [[-3.8, "#c8352b"], [3.5, "#2f6fb0"], [5.3, "#e0a526"]] as [number, string][])
        k.box(`paint|${c}|0.7`, [1.0, 1.4, 0.02], [x, 2.6, -D / 2 + 0.2]);
      k.cylinder("paint|#f4f2ea|0.5", 0.25, 0.25, 0.04, [0, 3.6, -D / 2 + 0.2], 20);
    },
  );
}

export function mudShopArchitecture(): Built {
  return cached("mudShop", mudShop);
}

// ---------------------------------------------------------------------------
// The Mud Trucks sales office (dealer lot local coordinates)
// ---------------------------------------------------------------------------

/** Center of the office floor and its size; the front faces +z. */
export const MUD_OFFICE = { x: 0, z: -14, w: 12, d: 5, floor: 0.6, wall: 2.6 };
const OFFICE_SIDING = "lapSiding|#e4dccb";
const SKIRT = "ribSteel|#7d7368";
const OFFICE_WALL_IN = "paint|#efe4cc|0.9";

function mudOffice(): Built {
  const { w, d, floor, wall } = MUD_OFFICE,
    top = floor + wall,
    door = 0.95,
    T = 0.15;
  return twoKits(
    (k) =>
      k.at([MUD_OFFICE.x, 0, MUD_OFFICE.z], 0, () => {
        // Skirting around the blocks it sits on, then the walls.
        k.box(SKIRT, [w, floor, d], [0, floor / 2, 0]);
        const run = (x0: number, x1: number, z: number) => {
          k.box(OFFICE_SIDING, [x1 - x0, wall, T], [(x0 + x1) / 2, floor + wall / 2, z]);
        };
        run(-w / 2, w / 2, -d / 2 + T / 2);
        run(-w / 2, -door / 2, d / 2 - T / 2);
        run(door / 2, w / 2, d / 2 - T / 2);
        k.box(OFFICE_SIDING, [door, wall - 2.05, T], [0, floor + 2.05 + (wall - 2.05) / 2, d / 2 - T / 2]);
        for (const s of [-1, 1]) k.box(OFFICE_SIDING, [T, wall, d], [s * (w / 2 - T / 2), floor + wall / 2, 0]);
        // Flat roof: membrane, a metal fascia all round, a drip edge.
        k.box(M.membrane, [w + 0.3, 0.25, d + 0.3], [0, top + 0.13, 0]);
        k.box(M.galv, [w + 0.36, 0.3, 0.04], [0, top + 0.12, d / 2 + 0.17]);
        k.box(M.galv, [w + 0.36, 0.3, 0.04], [0, top + 0.12, -d / 2 - 0.17]);
        for (const s of [-1, 1]) k.box(M.galv, [0.04, 0.3, d + 0.36], [s * (w / 2 + 0.17), top + 0.12, 0]);
        // Corner trim, the door (open, swung in) and sliding windows.
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(M.trim, [0.1, wall, 0.1], [sx * (w / 2), floor + wall / 2, sz * (d / 2)]);
        k.at([0, floor, d / 2], 0, () => doorway(k, door, 2.05, T, { casing: M.trim }));
        for (const x of [-3.5, 3.5]) {
          k.at([x, floor, d / 2], 0, () => {
            k.box("glow|#cfe2ea|0.25", [2.2, 1.2, 0.02], [0, 1.5, -0.12]);
            k.box(M.windowGlass, [2.2, 1.2, 0.02], [0, 1.5, 0.01]);
            k.box(M.trim, [2.36, 1.36, 0.04], [0, 1.5, -0.005]);
            k.box(M.trim, [0.05, 1.2, 0.05], [0, 1.5, 0.03]);
          });
        }
        for (const s of [-1, 1])
          k.at([s * (w / 2), floor, 0], (s * Math.PI) / 2, () => {
            k.box(M.windowGlass, [1.2, 0.9, 0.02], [0, 1.6, 0.01]);
            k.box(M.trim, [1.34, 1.04, 0.04], [0, 1.6, -0.005]);
          });
        // A wall pack and the AC unit hanging on the end wall.
        k.box(M.darkTrim, [0.3, 0.24, 0.18], [0, top - 0.1, d / 2 + 0.1]);
        k.box(M.lamp, [0.22, 0.02, 0.12], [0, top - 0.23, d / 2 + 0.12]);
        k.box("paint|#d7d6cf|0.6|0.2", [0.8, 1.4, 0.45], [w / 2 + 0.25, floor + 1.4, -0.8]);
        for (let i = 0; i < 8; i++) k.box(M.darkTrim, [0.82, 0.02, 0.46], [w / 2 + 0.25, floor + 0.85 + i * 0.13, -0.8]);
        // Wood deck with steps and rails at the door.
        const deckD = 1.8,
          dz = d / 2 + deckD / 2;
        k.box(M.deck, [3.6, 0.05, deckD], [0, floor - 0.05, dz]);
        for (let i = 0; i < 9; i++) k.box(M.deck, [0.12, floor - 0.08, 0.12], [-1.7 + (i % 3) * 1.7, (floor - 0.08) / 2, d / 2 + 0.1 + Math.floor(i / 3) * 0.8]);
        k.solid([3.6, floor - 0.03, deckD], [0, (floor - 0.03) / 2, dz]);
        for (let i = 0; i < 3; i++) {
          const y = ((i + 1) * floor) / 4,
            z = d / 2 + deckD + 0.84 - i * 0.28;
          k.box(M.deck, [1.4, 0.04, 0.3], [0, y, z]);
          k.solid([1.4, y, 0.28], [0, y / 2, z]);
        }
        for (const s of [-1, 1]) {
          k.box(M.deck, [0.06, 0.9, deckD], [s * 1.77, floor + 0.45, dz]);
          k.box(M.deck, [0.1, 0.06, deckD + 0.04], [s * 1.77, floor + 0.92, dz]);
          for (let i = 0; i < 6; i++) k.box(M.deck, [0.04, 0.85, 0.04], [s * 1.77, floor + 0.42, d / 2 + 0.15 + i * 0.3]);
          k.solid([0.12, 1.0, deckD], [s * 1.77, floor + 0.5, dz]);
          k.beam(M.deck, [s * 0.75, 0.1, d / 2 + deckD + 0.95], [s * 0.75, floor + 0.9, d / 2 + deckD], 0.08);
        }
        // Solids: the floor you walk on, walls with the door gap, the roof.
        k.solid([w, floor, d], [0, floor / 2, 0]);
        k.solid([w, wall, 0.3], [0, top - wall / 2, -d / 2 + T / 2]);
        for (const s of [-1, 1]) {
          k.solid([0.3, wall, d], [s * (w / 2 - T / 2), top - wall / 2, 0]);
          k.solid([w / 2 - door / 2, wall, 0.3], [s * (door / 2 + (w / 2 - door / 2) / 2), top - wall / 2, d / 2 - T / 2]);
        }
        k.solid([w, 0.3, d], [0, top + 0.13, 0]);
      }),
    (k) =>
      k.at([MUD_OFFICE.x, floor, MUD_OFFICE.z], 0, () => {
        const iw = w - 2 * T,
          id = d - 2 * T,
          h = wall - 0.2;
        // Plank floor, painted walls with a chair rail, a drop ceiling.
        k.box("woodFloor|#a88a68", [iw, 0.02, id], [0, 0.01, 0]);
        for (const [sx, sz, lx, lz] of [
          [0, -id / 2 + 0.01, iw, 0.02],
          [-iw / 2 + 0.01, 0, 0.02, id],
          [iw / 2 - 0.01, 0, 0.02, id],
        ] as [number, number, number, number][]) {
          k.box(OFFICE_WALL_IN, [lx, h, lz], [sx, h / 2, sz]);
          k.box(M.trim, [lx + 0.01, 0.1, lz + 0.01], [sx, 0.05, sz]);
          k.box(M.trim, [lx + 0.01, 0.06, lz + 0.01], [sx, 0.9, sz]);
        }
        for (const s of [-1, 1]) k.box(OFFICE_WALL_IN, [iw / 2 - door / 2, h, 0.02], [s * (door / 2 + (iw / 2 - door / 2) / 2), h / 2, id / 2 - 0.01]);
        k.box("paint|#f1efe8|0.95", [iw, 0.02, id], [0, h, 0]);
        for (let x = -iw / 2 + 0.6; x < iw / 2; x += 0.61) k.box(M.galv, [0.02, 0.015, id], [x, h - 0.015, 0]);
        for (let z = -id / 2 + 1.2; z < id / 2; z += 1.22) k.box(M.galv, [iw, 0.015, 0.02], [0, h - 0.015, z]);
        ceilingLights(k, iw, id, h + 0.03, "troffer");
        // Salesman's desk with a computer, his chair and two for buyers.
        table(k, -3.4, -1.2, 1.7, 0.8, 0.76, "lumber|#6e5440");
        k.box(M.darkTrim, [0.55, 0.34, 0.03], [-3.4, 1.03, -1.45]);
        k.box(M.darkTrim, [0.05, 0.2, 0.05], [-3.4, 0.86, -1.47]);
        k.box(M.darkTrim, [0.45, 0.02, 0.15], [-3.4, 0.77, -1.05]);
        k.box(M.darkTrim, [0.5, 0.08, 0.5], [-3.4, 0.48, -1.95]);
        k.box(M.darkTrim, [0.48, 0.55, 0.06], [-3.4, 0.82, -2.18]);
        for (const s of [-1, 1]) chair(k, -3.4 + s * 0.45, -0.35, Math.PI);
        // Finance desk at the other end.
        table(k, 3.6, -1.3, 1.5, 0.75, 0.76, "lumber|#6e5440");
        k.box(M.darkTrim, [0.5, 0.32, 0.03], [3.6, 1.02, -1.5]);
        chair(k, 3.6, -0.5, Math.PI);
        // Filing cabinets, a water cooler, a brochure rack and a sofa.
        for (const x of [-5.2, -4.7]) {
          k.box("paint|#8d918f|0.5|0.4", [0.45, 1.3, 0.6], [x, 0.65, -id / 2 + 0.32]);
          for (let i = 0; i < 4; i++) k.box(M.galv, [0.2, 0.03, 0.02], [x, 0.3 + i * 0.3, -id / 2 + 0.63]);
        }
        k.solid([1.0, 1.3, 0.6], [-4.95, 0.65, -id / 2 + 0.32]);
        k.box("paint|#eeeeea|0.4", [0.32, 0.95, 0.32], [5.3, 0.475, 1.4]);
        k.cylinder("paint|#7fb6dc|0.15", 0.13, 0.13, 0.45, [5.3, 1.18, 1.4], 14);
        k.solid([0.36, 1.4, 0.36], [5.3, 0.7, 1.4]);
        k.box(M.darkTrim, [0.6, 1.4, 0.2], [-5.4, 0.7, 1.2]);
        for (let i = 0; i < 4; i++)
          k.box(`paint|${["#e8892b", "#3a7a3a", "#2f6fb0", "#c8352b"][i]}|0.6`, [0.2, 0.28, 0.02], [-5.4 + (i % 2 ? 0.14 : -0.14), 0.6 + Math.floor(i / 2) * 0.4, 1.31]);
        k.solid([0.6, 1.4, 0.3], [-5.4, 0.7, 1.2]);
        sofa(k, 1.0, -id / 2 + 0.55, 0, 2.0);
        // Truck posters and a key board on the back wall.
        for (const [x, c] of [[-1.4, "#3a2616"], [3.4, "#2f6fb0"]] as [number, string][]) {
          k.box(M.darkTrim, [1.3, 0.9, 0.02], [x, 1.6, -id / 2 + 0.02]);
          k.box(`paint|${c}|0.6`, [1.2, 0.8, 0.02], [x, 1.6, -id / 2 + 0.03]);
        }
        k.box("lumber|#c9a77c", [0.7, 0.5, 0.03], [5.4, 1.5, -id / 2 + 0.03]);
        for (let i = 0; i < 8; i++) k.box(M.galv, [0.03, 0.08, 0.04], [5.15 + (i % 4) * 0.16, 1.4 + Math.floor(i / 4) * 0.2, -id / 2 + 0.06]);
      }),
  );
}

export function mudOfficeArchitecture(): Built {
  return cached("mudOffice", mudOffice);
}

// ---------------------------------------------------------------------------
// The campground bathhouse (bathhouse local frame: front door side is +z)
// ---------------------------------------------------------------------------

export const BATHHOUSE = { w: 6, d: 4, wall: 2.85, door: 0.95, doors: [-1.5, 1.5] as const };
const LOG_WALL = "logs|#ffffff";
const LOG_END = "bark|#b39a7c";
const BATH_ROOF = "ribSteel|#3f6a4e";
const PARTITION = "paint|#8fa3ad|0.35|0.35";
const PORCELAIN = "paint|#f3f2ee|0.18";
const FRP = "paint|#ebe6da|0.45";
const MIRROR = "paint|#b7bfc2|0.12|1";

/** One side of the bathhouse: a stall, a second stall or urinal, a sink. */
function restroomSide(k: Kit, cx: number, men: boolean, iw: number, id: number) {
  // Stall in the back corner on the outer wall side: partitions and a door.
  const outer = cx < 0 ? -1 : 1,
    sx = cx + outer * (iw / 2 - 0.5);
  const stall = (x: number) => {
    k.box(PARTITION, [0.03, 1.6, 1.5], [x - outer * 0.5, 1.0, -id / 2 + 0.75]);
    k.box(PARTITION, [0.6, 1.6, 0.03], [x - outer * 0.2, 1.0, -id / 2 + 1.5]);
    k.box(PARTITION, [0.4, 1.6, 0.03], [x + outer * 0.35, 1.0, -id / 2 + 1.5 - 0.15], { rot: [0, outer * 0.9, 0] });
    k.box(M.galv, [0.05, 0.05, 1.5], [x - outer * 0.5, 1.82, -id / 2 + 0.75]);
    k.solid([0.06, 1.8, 1.5], [x - outer * 0.5, 0.9, -id / 2 + 0.75]);
    k.solid([0.62, 1.8, 0.06], [x - outer * 0.2, 0.9, -id / 2 + 1.5]);
    // The toilet: bowl, seat and tank, and a roll holder.
    k.cylinder(PORCELAIN, 0.17, 0.13, 0.4, [x, 0.2, -id / 2 + 0.45], 16);
    k.cylinder("paint|#e6e4de|0.3", 0.2, 0.2, 0.04, [x, 0.42, -id / 2 + 0.47], 16);
    k.box(PORCELAIN, [0.44, 0.38, 0.18], [x, 0.62, -id / 2 + 0.12]);
    k.cylinder(M.galv, 0.06, 0.06, 0.11, [x + outer * 0.35, 0.65, -id / 2 + 0.6], 10);
    k.solid([0.45, 0.8, 0.6], [x, 0.4, -id / 2 + 0.3]);
  };
  stall(sx);
  if (men) {
    // A wall-hung urinal next to the stall, with a privacy screen.
    const ux = sx - outer * 1.0;
    k.box(PORCELAIN, [0.38, 0.6, 0.3], [ux, 0.8, -id / 2 + 0.16]);
    k.box(M.galv, [0.04, 0.3, 0.04], [ux, 1.25, -id / 2 + 0.05]);
    k.box(PARTITION, [0.03, 1.2, 0.5], [ux - outer * 0.4, 1.0, -id / 2 + 0.25]);
    k.solid([0.4, 0.7, 0.35], [ux, 0.8, -id / 2 + 0.17]);
  } else {
    k.box("paint|#9aa79a|0.6", [0.6, 0.6, 0.02], [sx - outer * 1.1, 1.4, -id / 2 + 0.02]);
  }
  // Sink on the side wall by the door, mirror over it, dryer and towels.
  const wallX = cx - outer * (iw / 2),
    face = outer;
  k.at([wallX, 0, 0.1], (face * Math.PI) / 2, () => {
    k.box(PORCELAIN, [0.55, 0.2, 0.45], [0, 0.82, 0.25]);
    k.box(M.galv, [0.04, 0.2, 0.04], [0, 0.98, 0.08]);
    k.box(M.galv, [0.04, 0.02, 0.14], [0, 1.07, 0.14]);
    k.box(M.galv, [0.05, 0.65, 0.05], [0, 0.4, 0.15]);
    k.box(MIRROR, [0.6, 0.75, 0.02], [0, 1.55, 0.02]);
    k.box(M.galv, [0.64, 0.79, 0.015], [0, 1.55, 0.01]);
    k.box("paint|#d9dad6|0.3|0.5", [0.28, 0.22, 0.16], [-0.75, 1.15, 0.08]);
    k.box(M.darkTrim, [0.32, 0.36, 0.12], [0.75, 1.4, 0.06]);
    k.solid([0.6, 1.0, 0.5], [0, 0.5, 0.25]);
  });
  // Trash can by the door.
  k.cylinder("paint|#3c4a3f|0.6", 0.2, 0.18, 0.6, [cx + outer * 0.2, 0.3, id / 2 - 0.4], 14);
  k.solid([0.4, 0.6, 0.4], [cx + outer * 0.2, 0.3, id / 2 - 0.4]);
}

/** A restroom pictogram plate: white figure on blue, a skirt for women. */
function pictogram(k: Kit, x: number, y: number, z: number, women: boolean) {
  k.box("paint|#2a5c9a|0.5", [0.3, 0.42, 0.02], [x, y, z]);
  k.cylinder("paint|#f4f4f0|0.5", 0.035, 0.035, 0.01, [x, y + 0.12, z + 0.012], 12);
  if (women) k.prism("paint|#f4f4f0|0.5", [[-0.07, -0.1], [0.07, -0.1], [0, 0.08]], 0.01, z + 0.012);
  else k.box("paint|#f4f4f0|0.5", [0.1, 0.18, 0.01], [x, y - 0.01, z + 0.012]);
  for (const s of [-1, 1]) k.box("paint|#f4f4f0|0.5", [0.025, 0.12, 0.01], [x + s * 0.03, y - 0.15, z + 0.012]);
}

function bathhouse(): Built {
  const { w, d, wall, door, doors } = BATHHOUSE,
    T = 0.3,
    rise = 1.25,
    iw = w / 2 - T - 0.05,
    id = d - 2 * T;
  return twoKits(
    (k) => {
      // Fieldstone foundation, then log walls with doorways in the front.
      k.box(M.stone, [w + 0.5, 0.3, d + 0.5], [0, 0.15, 0]);
      const logRun = (x0: number, x1: number, y0: number, y1: number, z: number) =>
        k.box(LOG_WALL, [x1 - x0, y1 - y0, T], [(x0 + x1) / 2, (y0 + y1) / 2, z]);
      logRun(-w / 2, w / 2, 0.3, wall, -d / 2 + T / 2);
      for (const s of [-1, 1]) k.box(LOG_WALL, [T, wall - 0.3, d], [s * (w / 2 - T / 2), (wall + 0.3) / 2, 0], { swap: true });
      const edges = [-w / 2, doors[0] - door / 2, doors[0] + door / 2, doors[1] - door / 2, doors[1] + door / 2, w / 2];
      for (let i = 0; i < edges.length; i += 2) logRun(edges[i], edges[i + 1], 0.3, wall, d / 2 - T / 2);
      for (const x of doors) logRun(x - door / 2, x + door / 2, 2.35, wall, d / 2 - T / 2);
      // Saddle-notched log ends sticking out at every corner.
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          for (let y = 0.45; y < wall; y += 0.3) {
            const g = new THREE.CylinderGeometry(0.15, 0.15, 0.5, 10).rotateZ(Math.PI / 2);
            if (y % 0.6 < 0.3) g.rotateY(Math.PI / 2);
            k.raw(LOG_END, g, [sx * (w / 2 - 0.05), y, sz * (d / 2 - 0.05)]);
          }
      // Log gables and a green metal roof, ridge along the long side.
      k.at([0, 0, 0], Math.PI / 2, () => {
        gableEnds(k, LOG_WALL, d, w - 0.02, wall, rise, T);
        gableRoof(k, { w: d, d: w, eave: wall, rise, roof: BATH_ROOF, side: 0.55, end: 0.45, fascia: "paint|#2c4a37|0.5", gutters: false });
      });
      // Doorways with doors swung in, pictograms and a light over each.
      doors.forEach((x, i) => {
        k.at([x, 0.3, d / 2], 0, () => doorway(k, door, 2.05, T, { casing: "lumber|#6b4a30" }));
        pictogram(k, x + door / 2 + 0.35, 1.6, d / 2 + 0.01, i === 1);
        k.box(M.darkTrim, [0.24, 0.2, 0.16], [x, 2.62, d / 2 + 0.08]);
        k.box(M.lamp, [0.18, 0.02, 0.12], [x, 2.51, d / 2 + 0.1]);
        k.box("concrete|#b8b4ab", [door + 0.6, 0.15, 0.7], [x, 0.075, d / 2 + 0.35]);
        k.solid([door + 0.6, 0.15, 0.7], [x, 0.075, d / 2 + 0.35]);
      });
      // Small high windows on the back for light and air.
      for (const x of [-1.5, 1.5])
        k.at([x, 0, -d / 2], Math.PI, () => {
          k.box("glow|#e4edf0|0.5", [0.8, 0.35, 0.02], [0, 2.3, 0.01]);
          k.box("lumber|#6b4a30", [0.92, 0.47, 0.03], [0, 2.3, -0.005]);
        });
      // Solids: walls with the two door gaps, the center wall, the roof.
      k.solid([w, wall, T], [0, wall / 2, -d / 2 + T / 2]);
      for (const s of [-1, 1]) k.solid([T, wall, d], [s * (w / 2 - T / 2), wall / 2, 0]);
      for (let i = 0; i < edges.length; i += 2) k.solid([edges[i + 1] - edges[i], wall, T], [(edges[i] + edges[i + 1]) / 2, wall / 2, d / 2 - T / 2]);
      for (const x of doors) k.solid([door, wall - 2.35, T], [x, (wall + 2.35) / 2, d / 2 - T / 2]);
      k.solid([0.12, wall, d - 2 * T], [0, wall / 2, 0]);
      k.solid([w + 1, 0.4, d + 1], [0, wall + rise / 2, 0]);
      k.solid([w + 0.5, 0.3, d + 0.5], [0, 0.15, 0]);
    },
    (k) =>
      k.at([0, 0.3, 0], 0, () => {
        const h = wall - 0.3;
        // Center block wall, FRP wainscot, tile floors, plank ceilings.
        k.box(M.paintedBlock, [0.12, h, d - 2 * T], [0, h / 2, 0]);
        for (const cx of [-(w / 4), w / 4]) {
          k.at([cx, 0, 0], 0, () => tileFloor(k, iw + 0.3, id + 0.3, 0.3, "paint|#9a9c98|0.5", "paint|#6e706c|0.9"));
          k.box(FRP, [iw, 1.2, 0.02], [cx, 0.6, -id / 2 + 0.01]);
          for (const side of [-1, 1]) k.box(FRP, [0.02, 1.2, id], [cx + side * (iw / 2 - 0.01), 0.6, 0]);
          k.box("lumber|#c9a77c", [iw + 0.04, 0.03, id + 0.04], [cx, h - 0.02, 0]);
          k.raw("lamp|in", new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), [cx, h - 0.04, 0.2]);
          k.cylinder(M.trim, 0.2, 0.2, 0.03, [cx, h - 0.035, 0.2], 14);
          restroomSide(k, cx, cx < 0, iw, id);
        }
      }),
  );
}

export function bathhouseArchitecture(): Built {
  return cached("bathhouse", bathhouse);
}
