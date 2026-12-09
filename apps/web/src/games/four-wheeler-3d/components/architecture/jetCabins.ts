import * as THREE from "three";
import { Kit, type Solid } from "./kit";
import {
  AIRLINER_CABIN,
  AIRLINER_ROWS,
  AIRLINER_SEAT_X,
  G700_CABIN,
  airlinerRowZ,
  type CabinKind,
  type CabinSpec,
} from "../../lib/jetCabins";

/**
 * The walk-in jet cabins (lib/jetCabins.ts has the real measurements and the
 * stations). Built once per kind and cached, like the yacht's cabin.
 *
 *   G700: the cockpit (two seats, sidesticks, four big screens), the galley
 *   at the entry door, four cream leather club recliners facing across two
 *   tables, a divan with a credenza and TV, the dining table, the aft
 *   bedroom with a real bed, and the shower lav at the back. Oval windows
 *   all down both sides.
 *
 *   737: the cockpit (two seats, yokes, six screens, the overhead panel),
 *   the forward galley and lav at the L1 door, 26 rows of 3-3 seats with an
 *   aisle and overhead bins, two aft lavs and the aft galley.
 *
 * Room meters: floor y = 0, +Z toward the nose, +X the door (left) side. The
 * ceiling faces down only, so the follow camera can look in from above it
 * (the RV's dollhouse view).
 */

const WALL = "paint|#efe9df|0.7";
const HEADLINER = "paint|#f7f4ef|0.85";
const BLACK = "paint|#16191c|0.35";
const DARK = "paint|#2b2f35|0.5";
const CHROME = "paint|#c9ccd0|0.2|0.9";
const WALNUT = "lumber|#6e4a32";
const SCREEN = "glow|#2f78a8|0.9";
const AMBER = "glow|#e3a33a|0.8";
const SKY = "glow|#d4ecff|0.85";
const STEEL = "paint|#b9bec4|0.35|0.6";
const WHITE = "paint|#fbfaf6|0.6";

type Built = { parts: { key: string; geometry: THREE.BufferGeometry }[]; solids: Solid[] };
const CACHE = new Map<CabinKind, Built>();

export function jetCabin(kind: CabinKind): Built {
  const hit = CACHE.get(kind);
  if (hit) return hit;
  const k = new Kit();
  if (kind === "g700") g700(k);
  else airliner(k);
  const built = { parts: k.build(), solids: k.solids() };
  CACHE.set(kind, built);
  return built;
}

/** An oval window seen from inside, on the wall at side s (+1 left, -1 right). */
function window(k: Kit, s: number, halfX: number, z: number, y: number, long: number, tall: number) {
  const pane = new THREE.CircleGeometry(1, 22).scale(long / 2, tall / 2, 1).rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
  k.raw(SKY, pane, [s * (halfX - 0.035), y, z]);
  // A deep bezel round it.
  const bezel = new THREE.RingGeometry(1, 1.22, 22).scale(long / 2, tall / 2, 1).rotateY(s > 0 ? -Math.PI / 2 : Math.PI / 2);
  k.raw(WHITE, bezel, [s * (halfX - 0.04), y, z]);
}

/** Floor, walls, ceiling, the cockpit bulkhead and the cockpit shell, with their colliders. */
function shell(k: Kit, c: CabinSpec, carpet: string, windows: { z: number[]; y: number; long: number; tall: number }) {
  const { halfX, back, bulkhead, front, cockpitHalfX, ceiling } = c.room;
  const len = bulkhead - back,
    mid = (bulkhead + back) / 2;
  const cLen = front - bulkhead,
    cMid = (front + bulkhead) / 2;
  // Floors (carpet) and the ceiling (faces down: a dollhouse from above).
  k.box(carpet, [halfX * 2, 0.04, len], [0, 0.02, mid]);
  k.box(DARK, [cockpitHalfX * 2, 0.04, cLen], [0, 0.02, cMid]);
  k.add(HEADLINER, new THREE.PlaneGeometry(halfX * 2, len).rotateX(Math.PI / 2).translate(0, ceiling, mid));
  k.add(HEADLINER, new THREE.PlaneGeometry(cockpitHalfX * 2, cLen).rotateX(Math.PI / 2).translate(0, ceiling - 0.1, cMid));
  // Ceiling light strips down both sides of the aisle.
  for (const s of [-1, 1]) k.box("glow|#fff3dc|0.7", [0.06, 0.01, len - 1], [s * (halfX - 0.55), ceiling - 0.012, mid]);
  // Side walls, the back wall, the bulkhead (with the cockpit doorway), the cockpit walls.
  for (const s of [-1, 1]) {
    k.box(WALL, [0.08, ceiling, len], [s * (halfX + 0.04), ceiling / 2, mid]);
    k.solid([0.08, ceiling + 0.4, len], [s * (halfX + 0.04), ceiling / 2, mid]);
    // A soft cove where the wall meets the ceiling, and a dado rail.
    k.box(HEADLINER, [0.3, 0.06, len], [s * (halfX - 0.15), ceiling - 0.22, mid]);
    k.box(DARK, [0.03, 0.06, len], [s * (halfX - 0.015), 0.55, mid]);
    k.box(DARK, [0.08, ceiling - 0.1, cLen], [s * (cockpitHalfX + 0.04), (ceiling - 0.1) / 2, cMid]);
    k.solid([0.08, ceiling + 0.4, cLen], [s * (cockpitHalfX + 0.04), ceiling / 2, cMid]);
    for (const z of windows.z) window(k, s, halfX, z, windows.y, windows.long, windows.tall);
  }
  k.box(WALL, [halfX * 2, ceiling, 0.08], [0, ceiling / 2, back - 0.04]);
  k.solid([halfX * 2, ceiling + 0.4, 0.08], [0, ceiling / 2, back - 0.04]);
  const door = 0.36;
  for (const s of [-1, 1]) {
    const w = halfX - door;
    k.box(WALL, [w, ceiling, 0.08], [s * (door + w / 2), ceiling / 2, bulkhead]);
    k.solid([w, ceiling + 0.4, 0.08], [s * (door + w / 2), ceiling / 2, bulkhead]);
  }
  k.box(WALL, [door * 2, ceiling - 1.95, 0.08], [0, (ceiling + 1.95) / 2, bulkhead]);
  // The cockpit nose wall: windshields above the glareshield.
  k.box(DARK, [cockpitHalfX * 2, ceiling, 0.08], [0, ceiling / 2, front + 0.04]);
  k.solid([cockpitHalfX * 2, ceiling + 0.4, 0.08], [0, ceiling / 2, front + 0.04]);
  for (const x of [-0.62, 0, 0.62].map((v) => v * cockpitHalfX))
    k.box(SKY, [cockpitHalfX * 0.56, 0.5, 0.01], [x, ceiling - 0.45, front - 0.01]);
  for (const s of [-1, 1]) k.box(SKY, [0.01, 0.42, 0.7], [s * (cockpitHalfX - 0.01), ceiling - 0.5, front - 0.6]);
}

/** The entry door on the left wall: frame, the closed door, its handle. */
function entryDoor(k: Kit, halfX: number, z: number, tall: number) {
  k.box(WHITE, [0.03, tall, 0.92], [halfX - 0.02, tall / 2, z]);
  k.box(DARK, [0.03, tall + 0.05, 0.05], [halfX - 0.03, tall / 2, z - 0.48]);
  k.box(DARK, [0.03, tall + 0.05, 0.05], [halfX - 0.03, tall / 2, z + 0.48]);
  k.box(CHROME, [0.04, 0.06, 0.3], [halfX - 0.05, tall * 0.52, z - 0.2]);
  k.box("glow|#3fd07a|0.9", [0.01, 0.12, 0.4], [halfX - 0.03, tall + 0.12, z]);
}

/** The flight deck: two pilot seats, controls, the panel of screens, the glareshield. */
function flightDeck(k: Kit, c: CabinSpec, stick: "sidestick" | "yoke", screens: number) {
  const { bulkhead, front, cockpitHalfX: hx, ceiling } = c.room;
  const seatZ = bulkhead + (front - bulkhead) * 0.42;
  const panelZ = front - 0.42;
  for (const s of [-1, 1]) {
    const x = s * hx * 0.5;
    k.box(BLACK, [0.5, 0.12, 0.52], [x, 0.48, seatZ]);
    k.box(BLACK, [0.5, 0.8, 0.12], [x, 0.95, seatZ - 0.3]);
    k.box(BLACK, [0.28, 0.2, 0.1], [x, 1.42, seatZ - 0.32]);
    k.box(STEEL, [0.14, 0.42, 0.14], [x, 0.21, seatZ]);
    k.solid([0.5, 0.6, 0.55], [x, 0.3, seatZ]);
    if (stick === "yoke") {
      k.box(DARK, [0.05, 0.05, 0.45], [x, 0.78, panelZ - 0.25]);
      k.box(DARK, [0.34, 0.05, 0.04], [x, 0.85, panelZ - 0.48]);
      for (const t of [-1, 1]) k.box(DARK, [0.05, 0.14, 0.04], [x + t * 0.16, 0.8, panelZ - 0.48]);
    } else k.box(DARK, [0.04, 0.2, 0.04], [s * (hx - 0.12), 0.8, seatZ + 0.15]);
  }
  // The center pedestal with the thrust levers.
  k.box(DARK, [0.34, 0.75, 0.9], [0, 0.38, seatZ + 0.2]);
  for (const t of [-1, 1]) k.box(CHROME, [0.03, 0.16, 0.04], [t * 0.05, 0.83, seatZ + 0.35]);
  k.solid([0.34, 0.75, 0.9], [0, 0.38, seatZ + 0.2]);
  // The panel and its screens, the glareshield over them, the overhead panel.
  k.box(DARK, [hx * 2 - 0.1, 0.9, 0.3], [0, 0.85, panelZ]);
  k.solid([hx * 2 - 0.1, 0.9, 0.3], [0, 0.45, panelZ]);
  k.box(BLACK, [hx * 2 - 0.1, 0.08, 0.4], [0, 1.32, panelZ + 0.05]);
  const w = (hx * 2 - 0.3) / screens;
  for (let i = 0; i < screens; i++) k.box(SCREEN, [w * 0.86, 0.36, 0.01], [-hx + 0.15 + w * (i + 0.5), 1.0, panelZ - 0.16]);
  k.box(DARK, [hx * 1.2, 0.05, 0.8], [0, ceiling - 0.13, seatZ + 0.1]);
  for (let i = 0; i < 6; i++) k.box(AMBER, [hx * 1.0, 0.008, 0.02], [0, ceiling - 0.16, seatZ - 0.2 + i * 0.12]);
}

/** A cream leather club recliner facing +Z (facing 1) or -Z (-1). */
function recliner(k: Kit, x: number, z: number, facing: 1 | -1) {
  const LEATHER = "paint|#e8decb|0.5";
  const PIPING = "paint|#9c8566|0.6";
  k.box(LEATHER, [0.62, 0.2, 0.62], [x, 0.42, z]);
  k.box(LEATHER, [0.62, 0.72, 0.18], [x, 0.86, z - facing * 0.32]);
  k.box(LEATHER, [0.36, 0.2, 0.14], [x, 1.3, z - facing * 0.36]);
  for (const t of [-1, 1]) {
    k.box(LEATHER, [0.1, 0.22, 0.58], [x + t * 0.33, 0.6, z - facing * 0.02]);
    k.box(PIPING, [0.11, 0.02, 0.58], [x + t * 0.33, 0.72, z - facing * 0.02]);
  }
  k.box(DARK, [0.42, 0.3, 0.42], [x, 0.16, z]);
  k.solid([0.72, 0.9, 0.7], [x, 0.45, z - facing * 0.05]);
}

function table(k: Kit, x: number, z: number, long: number) {
  k.box(WALNUT, [0.55, 0.05, long], [x, 0.72, z]);
  k.box(CHROME, [0.06, 0.7, 0.06], [x, 0.36, z]);
  k.solid([0.55, 0.75, long], [x, 0.37, z]);
}

function g700(k: Kit) {
  const c = G700_CABIN;
  const { halfX: hx, back, bulkhead, ceiling } = c.room;
  // Eight big oval windows a side are the real G700's; the cabin here runs
  // them every 1.45 m from the galley to the bedroom.
  const winZ = Array.from({ length: 11 }, (_, i) => 6.6 - i * 1.45).filter((z) => z > back + 0.8);
  shell(k, c, "paint|#bfae95|0.95", { z: winZ, y: 1.1, long: 0.71, tall: 0.5 });
  // A runner down the aisle.
  k.box("paint|#8f7d64|0.95", [0.62, 0.01, bulkhead - back - 3], [0, 0.045, (bulkhead + back) / 2 + 0.5]);
  flightDeck(k, c, "sidestick", 4);

  // ---- Entry: the airstair door on the left, the galley on the right.
  entryDoor(k, hx, 7.9, 1.85);
  k.box(WALNUT, [0.65, 0.92, 1.7], [-hx + 0.33, 0.46, 7.75]);
  k.box("paint|#e9e4dc|0.25", [0.67, 0.04, 1.72], [-hx + 0.33, 0.94, 7.75]);
  k.box(WALNUT, [0.4, 0.55, 1.7], [-hx + 0.2, 1.55, 7.75]);
  k.box(CHROME, [0.3, 0.28, 0.35], [-hx + 0.25, 1.12, 7.3]);
  k.box(BLACK, [0.02, 0.3, 0.45], [-hx + 0.66, 0.55, 8.2]);
  k.solid([0.7, 1.9, 1.75], [-hx + 0.35, 0.95, 7.75]);
  // Bulkhead between the galley and the club.
  k.box(WALNUT, [0.6, ceiling, 0.08], [-hx + 0.3, ceiling / 2, 6.85]);
  k.solid([0.6, ceiling, 0.08], [-hx + 0.3, ceiling / 2, 6.85]);

  // ---- Club: four recliners facing across two tables.
  for (const x of [0.73, -0.73]) {
    recliner(k, x, 6.05, -1);
    recliner(k, x, 4.35, 1);
    table(k, x * 1.08, 5.2, 0.7);
  }

  // ---- Divan zone: a three-seat couch on the left, a credenza and TV on the right.
  k.box("paint|#d8ccb6|0.6", [0.7, 0.42, 2.4], [hx - 0.36, 0.21, 1.9]);
  k.box("paint|#d8ccb6|0.6", [0.2, 0.6, 2.4], [hx - 0.1, 0.62, 1.9]);
  for (const z of [1.15, 1.9, 2.65]) k.box("paint|#b59a73|0.7", [0.16, 0.32, 0.4], [hx - 0.24, 0.62, z]);
  k.solid([0.72, 0.9, 2.4], [hx - 0.36, 0.45, 1.9]);
  k.box(WALNUT, [0.48, 0.75, 1.8], [-hx + 0.25, 0.38, 1.9]);
  k.box(BLACK, [0.04, 0.6, 1.0], [-hx + 0.5, 1.2, 1.9]);
  k.box(SCREEN, [0.01, 0.52, 0.92], [-hx + 0.53, 1.2, 1.9]);
  k.solid([0.5, 1.6, 1.8], [-hx + 0.25, 0.8, 1.9]);

  // ---- Dining: a long walnut table on the right with four seats round it.
  table(k, -0.8, -1.5, 1.4);
  recliner(k, -0.8, -0.35, -1);
  recliner(k, -0.8, -2.65, 1);
  // Two more across the aisle, facing each other over a side table.
  recliner(k, 0.85, -0.65, -1);
  recliner(k, 0.85, -2.35, 1);
  k.box(WALNUT, [0.35, 0.05, 0.5], [hx - 0.2, 0.62, -1.5]);
  k.solid([0.35, 0.65, 0.5], [hx - 0.2, 0.32, -1.5]);
  k.cylinder("lamp|in", 0.18, 0.22, 0.12, [-0.8, ceiling - 0.12, -1.5], 16, true);

  // ---- The bedroom bulkhead with its door (open), then the bedroom.
  for (const s of [-1, 1]) {
    const w = hx - 0.4;
    k.box(WALNUT, [w, ceiling, 0.08], [s * (0.4 + w / 2), ceiling / 2, -3.55]);
    k.solid([w, ceiling + 0.4, 0.08], [s * (0.4 + w / 2), ceiling / 2, -3.55]);
  }
  k.box(WALNUT, [0.8, ceiling - 1.9, 0.08], [0, (ceiling + 1.9) / 2, -3.55]);
  // The bed: a real double bed along the right wall, headboard aft.
  const bedX = -0.45,
    bedZ = -5.3;
  k.box(WALNUT, [1.45, 0.32, 2.05], [bedX, 0.18, bedZ]);
  k.box(WHITE, [1.38, 0.24, 1.98], [bedX, 0.44, bedZ]);
  k.box("paint|#2f4b6e|0.9", [1.42, 0.07, 1.25], [bedX, 0.58, bedZ + 0.3]);
  k.box("paint|#d6c7ad|0.6", [1.45, 0.95, 0.12], [bedX, 0.72, bedZ - 1.08]);
  for (const t of [-1, 1]) k.box(WHITE, [0.55, 0.16, 0.38], [bedX + t * 0.36, 0.62, bedZ - 0.78]);
  k.solid([1.45, 0.75, 2.1], [bedX, 0.37, bedZ]);
  // A nightstand with a lamp beside the bed, and the wardrobe.
  k.box(WALNUT, [0.4, 0.55, 0.4], [0.5, 0.28, -6.2]);
  k.cylinder("lamp|in", 0.09, 0.13, 0.22, [0.5, 0.68, -6.2], 12, true);
  k.solid([0.4, 0.6, 0.4], [0.5, 0.3, -6.2]);
  k.box(WALNUT, [0.6, 1.8, 1.0], [hx - 0.32, 0.9, -7.0]);
  k.box(CHROME, [0.01, 1.6, 0.9], [hx - 0.63, 0.9, -7.0]);
  k.solid([0.6, 1.8, 1.0], [hx - 0.32, 0.9, -7.0]);

  // ---- The aft lav with its shower, behind its own wall.
  for (const s of [-1, 1]) {
    const w = hx - 0.38;
    k.box(WALL, [w, ceiling, 0.08], [s * (0.38 + w / 2), ceiling / 2, -7.7]);
    k.solid([w, ceiling + 0.4, 0.08], [s * (0.38 + w / 2), ceiling / 2, -7.7]);
  }
  k.box(WHITE, [0.45, 0.45, 0.6], [-hx + 0.3, 0.23, -8.25]);
  k.box(WHITE, [0.7, 0.08, 0.45], [hx - 0.4, 0.85, -8.3]);
  k.box(CHROME, [0.05, 0.25, 0.05], [hx - 0.4, 1.0, -8.45]);
  k.box("glass|shop", [0.02, 1.8, 0.85], [-0.05, 0.9, -8.25]);
  k.solid([0.45, 0.45, 0.6], [-hx + 0.3, 0.23, -8.25]);
}

function airliner(k: Kit) {
  const c = AIRLINER_CABIN;
  const { halfX: hx, back, bulkhead, ceiling } = c.room;
  // A small window at every seat row, one row apart.
  const winZ: number[] = [];
  for (let z = 10.9; z > back + 2.5; z -= 0.508) winZ.push(z);
  shell(k, c, "paint|#33456b|0.95", { z: winZ, y: 1.12, long: 0.24, tall: 0.34 });
  flightDeck(k, c, "yoke", 6);

  // ---- Forward: the L1 door on the left, the lav beside it, the galley on the right.
  entryDoor(k, hx, 11.9, 1.85);
  k.box(WALL, [0.95, ceiling, 0.06], [hx - 0.47, ceiling / 2, 12.55]);
  k.box(WALL, [0.06, ceiling, 0.9], [hx - 0.95, ceiling / 2, 13.0]);
  k.box("paint|#d23b3b|0.6", [0.3, 0.05, 0.01], [hx - 0.47, 1.9, 12.52]);
  k.solid([1.0, ceiling, 0.95], [hx - 0.5, ceiling / 2, 13.0]);
  const galley = (z0: number, z1: number) => {
    const z = (z0 + z1) / 2,
      d = z1 - z0;
    k.box(STEEL, [0.8, 0.95, d], [-hx + 0.4, 0.48, z]);
    k.box(STEEL, [0.55, 0.7, d], [-hx + 0.28, 1.55, z]);
    for (let zz = z0 + 0.25; zz < z1 - 0.1; zz += 0.42) k.box(DARK, [0.02, 0.85, 0.36], [-hx + 0.81, 0.48, zz]);
    k.box(CHROME, [0.3, 0.25, 0.3], [-hx + 0.3, 1.1, z]);
    k.solid([0.82, ceiling, d], [-hx + 0.41, ceiling / 2, z]);
  };
  galley(11.1, 13.45);

  // ---- The rows: 3-3 with an aisle, overhead bins above.
  const SEAT = "paint|#2d4f8f|0.8";
  const COVER = "paint|#e8eef6|0.9";
  for (let row = 1; row <= AIRLINER_ROWS; row++) {
    const z = airlinerRowZ(row);
    for (const x of AIRLINER_SEAT_X) {
      k.box(SEAT, [0.44, 0.12, 0.46], [x, 0.44, z]);
      k.box(SEAT, [0.44, 0.72, 0.1], [x, 0.84, z - 0.26]);
      k.box(COVER, [0.4, 0.16, 0.11], [x, 1.14, z - 0.26]);
      k.box(DARK, [0.05, 0.2, 0.42], [x + 0.245, 0.6, z - 0.02]);
      k.box(STEEL, [0.05, 0.38, 0.05], [x, 0.19, z]);
    }
    for (const s of [-1, 1]) {
      k.box(DARK, [0.05, 0.2, 0.42], [s * 0.255, 0.6, z - 0.02]);
      // One solid block per three seats: you walk the aisle, not the rows.
      k.solid([1.5, 1.0, 0.62], [s * 1.02, 0.5, z - 0.05]);
    }
  }
  // Overhead bins down both sides, with the reading-light panel under them.
  const binFront = airlinerRowZ(1) + 0.5,
    binBack = airlinerRowZ(AIRLINER_ROWS) - 0.6;
  for (const s of [-1, 1]) {
    k.box(WHITE, [0.62, 0.42, binFront - binBack], [s * (hx - 0.31), ceiling - 0.3, (binFront + binBack) / 2]);
    k.box(DARK, [0.02, 0.36, binFront - binBack], [s * (hx - 0.63), ceiling - 0.3, (binFront + binBack) / 2]);
    for (let row = 1; row <= AIRLINER_ROWS; row++)
      k.box("glow|#fff6e0|0.5", [0.3, 0.01, 0.06], [s * (hx - 0.4), ceiling - 0.52, airlinerRowZ(row)]);
  }
  // Exit signs over the overwing exits.
  for (const row of [14, 15]) for (const s of [-1, 1]) k.box("glow|#3fd07a|0.9", [0.01, 0.1, 0.3], [s * (hx - 0.02), 1.6, airlinerRowZ(row) + 0.4]);

  // ---- Aft: two lavs, then the aft galley and the aft door.
  const lavZ = airlinerRowZ(AIRLINER_ROWS) - 1.4;
  for (const s of [-1, 1]) {
    k.box(WALL, [1.15, ceiling, 0.06], [s * (hx - 0.58), ceiling / 2, lavZ + 0.6]);
    k.box(WALL, [0.06, ceiling, 1.2], [s * (hx - 1.15), ceiling / 2, lavZ]);
    k.box("paint|#3a7bd5|0.6", [0.02, 0.18, 0.18], [s * (hx - 1.18), 1.5, lavZ + 0.3]);
    k.solid([1.2, ceiling, 1.25], [s * (hx - 0.6), ceiling / 2, lavZ]);
  }
  const galleyBack = back + 0.1,
    galleyFront = back + 2.2;
  k.box(STEEL, [hx * 2 - 1.2, 0.95, 0.8], [0, 0.48, galleyBack + 0.4]);
  k.box(STEEL, [hx * 2 - 1.2, 0.7, 0.5], [0, 1.6, galleyBack + 0.25]);
  for (let x = -hx + 0.9; x < hx - 0.8; x += 0.42) k.box(DARK, [0.36, 0.85, 0.02], [x, 0.48, galleyBack + 0.81]);
  k.solid([hx * 2 - 1.2, ceiling, 0.85], [0, ceiling / 2, galleyBack + 0.42]);
  // Aft doors on both sides.
  entryDoor(k, hx, galleyFront - 0.2, 1.85);
  k.at([0, 0, galleyFront - 0.2], Math.PI, () => entryDoor(k, hx, 0, 1.85));
}
