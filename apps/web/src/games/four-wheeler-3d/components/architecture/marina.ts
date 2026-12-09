import * as THREE from "three";
import { Kit, type Solid, type V3 } from "./kit";
import { M } from "./parts";
import { GANGWAY_STEPS, MARINA, SLIPS, deckHeightAt } from "../../lib/marina";
import { SHORE_STOP_X, TRACK_Z, TRAM_LANE, trackHeightAt } from "../../lib/dockTram";

/**
 * The Marina dock (lib/marina.ts), built like a real fixed wooden dock:
 * weathered deck planks on stringers over round pilings, a stepped gangway
 * from the shore, cleats and rope coils at every slip, lamp posts, life-ring
 * stands, and a railed platform at the far end. Everything is in world
 * meters and merged per material, so the whole dock is a handful of draws.
 */
const PLANK = "lumber|#a8927a";
const STRINGER = "lumber|#6f5a46";
const PILING = "lumber|#5d4a3a";
const RAIL = "lumber|#c2ad93";
const CLEAT = "paint|#d9dad6|0.35|0.7";
const ROPE = "paint|#e8dcc0|0.95";
const LAMP_POLE = "paint|#24292b|0.5|0.6";
const RING_RED = "paint|#e2542b|0.6";
const RING_WHITE = "paint|#f2efe6|0.6";
const STEEL = "paint|#8d9294|0.35|0.85";

/** Bottom of every piling, well into the lake bed. */
const PILE_FOOT = -(MARINA.bedDepth + 1.2);

function planks(k: Kit, x0: number, x1: number, y: number, width: number) {
  for (let x = x0 + 0.15; x < x1 - 0.1; x += 0.32) k.box(PLANK, [0.28, 0.08, width], [x, y - 0.04, MARINA.z]);
  for (const s of [-1, 1]) k.box(STRINGER, [x1 - x0, 0.22, 0.12], [(x0 + x1) / 2, y - 0.19, MARINA.z + s * (width / 2 - 0.25)]);
}

function railing(k: Kit, a: [number, number], b: [number, number], y: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const posts = Math.max(1, Math.round(len / 2));
  for (let i = 0; i <= posts; i++) {
    const t = i / posts,
      x = a[0] + (b[0] - a[0]) * t,
      z = a[1] + (b[1] - a[1]) * t;
    k.box(RAIL, [0.12, 1.05, 0.12], [x, y + 0.52, z]);
  }
  for (const h of [0.55, 1.02]) k.beam(RAIL, [a[0], y + h, a[1]], [b[0], y + h, b[1]], 0.08, 0.12);
}

function piling(k: Kit, x: number, z: number, top: number) {
  k.cylinder(PILING, 0.17, 0.19, top - PILE_FOOT, [x, (top + PILE_FOOT) / 2, z], 8);
  k.cylinder(STRINGER, 0.2, 0.2, 0.04, [x, top + 0.01, z], 8);
}

function lampPost(k: Kit, x: number, z: number, y: number) {
  k.cylinder(LAMP_POLE, 0.06, 0.08, 3.4, [x, y + 1.7, z], 8);
  k.box(LAMP_POLE, [0.36, 0.08, 0.36], [x, y + 3.42, z]);
  k.box(M.lamp, [0.26, 0.32, 0.26], [x, y + 3.22, z]);
  k.box(LAMP_POLE, [0.32, 0.06, 0.32], [x, y + 3.03, z]);
}

function lifeRing(k: Kit, x: number, z: number, y: number) {
  k.box(RAIL, [0.12, 1.5, 0.12], [x, y + 0.75, z]);
  k.box(RAIL, [0.7, 0.1, 0.1], [x, y + 1.45, z]);
  for (let i = 0; i < 4; i++) {
    const g = new THREE.TorusGeometry(0.34, 0.08, 6, 6, Math.PI / 2).rotateZ((i * Math.PI) / 2);
    k.raw(i % 2 ? RING_WHITE : RING_RED, g, [x, y + 1.05, z + 0.1]);
  }
}

function cleat(k: Kit, x: number, z: number, y: number) {
  k.box(CLEAT, [0.36, 0.06, 0.1], [x, y + 0.1, z]);
  k.box(CLEAT, [0.08, 0.08, 0.08], [x - 0.1, y + 0.04, z]);
  k.box(CLEAT, [0.08, 0.08, 0.08], [x + 0.1, y + 0.04, z]);
  k.raw(ROPE, new THREE.TorusGeometry(0.18, 0.035, 5, 12).rotateX(Math.PI / 2), [x + 0.45, y + 0.04, z]);
}

let cached: { parts: { key: string; geometry: THREE.BufferGeometry }[]; solids: Solid[] } | null = null;

/** The whole dock, built once: merged parts and its colliders. */
export function marinaParts() {
  if (cached) return cached;
  const k = new Kit();
  const { z, width, headX, endX, tipX, tipWidth, deckY, landX } = MARINA;
  const gw = width;
  // Gangway: gentle steps down from the shore, railed both sides.
  const stepLen = (headX - landX) / GANGWAY_STEPS;
  for (let i = 0; i < GANGWAY_STEPS; i++) {
    const x0 = landX + i * stepLen,
      y = deckHeightAt(x0 + stepLen / 2);
    for (let x = x0 + 0.15; x < x0 + stepLen - 0.1; x += 0.32) k.box(PLANK, [0.28, 0.08, gw], [x, y - 0.04, z]);
    for (const s of [-1, 1]) k.box(STRINGER, [stepLen, 0.22, 0.12], [x0 + stepLen / 2, y - 0.19, z + s * (gw / 2 - 0.1)]);
    k.solid([stepLen, 0.3, gw], [x0 + stepLen / 2, y - 0.15, z]);
    if (i % 2 === 0) for (const s of [-1, 1]) piling(k, x0 + stepLen / 2, z + s * (gw / 2 + 0.1), y + 0.05);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < GANGWAY_STEPS; i++) {
      const x0 = landX + i * stepLen,
        y = deckHeightAt(x0 + stepLen / 2);
      railing(k, [x0, z + s * (gw / 2 + 0.05)], [x0 + stepLen, z + s * (gw / 2 + 0.05)], y);
    }
    k.solid([headX - landX, 1.2, 0.12], [(landX + headX) / 2, MARINA.landY + 0.6, z + s * (gw / 2 + 0.05)]);
  }
  // Main deck and its pilings.
  planks(k, headX, endX, deckY, width);
  k.solid([endX - headX, 0.3, width], [(headX + endX) / 2, deckY - 0.15, z]);
  for (let x = headX + 2; x <= endX; x += 4) for (const s of [-1, 1]) piling(k, x, z + s * (width / 2 + 0.08), deckY + 0.35);
  // End platform with railings on three sides.
  for (let x = endX + 0.15; x < tipX - 0.1; x += 0.32) k.box(PLANK, [0.28, 0.08, tipWidth], [x, deckY - 0.04, z]);
  k.box(STRINGER, [tipX - endX, 0.22, tipWidth], [(endX + tipX) / 2, deckY - 0.19, z]);
  k.solid([tipX - endX, 0.3, tipWidth], [(endX + tipX) / 2, deckY - 0.15, z]);
  for (const [px, pz] of [
    [endX + 0.3, -tipWidth / 2 + 0.2],
    [endX + 0.3, tipWidth / 2 - 0.2],
    [tipX - 0.3, -tipWidth / 2 + 0.2],
    [tipX - 0.3, tipWidth / 2 - 0.2],
    [tipX - 0.3, 0],
  ] as const)
    piling(k, px, z + pz, deckY + 0.35);
  const half = tipWidth / 2;
  railing(k, [tipX, z - half], [tipX, z + half], deckY);
  for (const s of [-1, 1]) {
    railing(k, [endX + 0.6, z + s * half], [tipX, z + s * half], deckY);
    k.solid([tipX - endX - 0.6, 1.2, 0.12], [(endX + 0.6 + tipX) / 2, deckY + 0.6, z + s * half]);
  }
  k.solid([0.12, 1.2, tipWidth], [tipX, deckY + 0.6, z]);
  // Cleats and rope coils at both ends of every slip.
  for (const slip of SLIPS) {
    const side = Math.sign(slip.z - z),
      cz = z + side * (width / 2 - 0.2);
    for (const dx of [-slip.length / 2 + 0.8, slip.length / 2 - 0.8]) cleat(k, slip.x + dx, cz, deckY);
  }
  // Lamp posts down the dock, and life-ring stands between them.
  // (all on the north edge: the south side is the tram lane)
  for (let x = headX + 6; x < endX; x += 24) lampPost(k, x, z + (width / 2 - 0.15), deckY);
  for (const s of [-1, 1]) lampPost(k, tipX - 0.5, z + s * (half - 0.4), deckY);
  for (let x = headX + 18; x < endX; x += 36) lifeRing(k, x + 12, z + (width / 2 - 0.25), deckY);
  lifeRing(k, tipX - 1.2, z, deckY);
  // The dock tram's track (lib/dockTram.ts): two steel rails on sleepers
  // down the lane along the south side, with a red buffer stop at each end.
  const railY = (x: number) => trackHeightAt(x) + 0.08;
  for (const dz of [-0.5, 0.5]) {
    k.beam(STEEL, [landX + 0.2, railY(landX + 0.2), TRACK_Z + dz], [headX, railY(headX), TRACK_Z + dz], 0.08, 0.1);
    k.beam(STEEL, [headX, railY(headX), TRACK_Z + dz], [endX - 0.1, railY(endX), TRACK_Z + dz], 0.08, 0.1);
  }
  for (let x = landX + 0.5; x < endX; x += 0.9) k.box(STRINGER, [0.18, 0.05, 1.4], [x, trackHeightAt(x) + 0.02, TRACK_Z]);
  for (const x of [landX + 0.35, endX - 0.25]) k.box("paint|#c8372b|0.5", [0.3, 0.45, 1.4], [x, trackHeightAt(x) + 0.25, TRACK_Z]);
  // The tram stop at the shore: a post with a blue board.
  k.box(LAMP_POLE, [0.1, 2.4, 0.1], [SHORE_STOP_X, MARINA.landY + 1.2, TRACK_Z - TRAM_LANE / 2 - 0.15]);
  k.box("paint|#1f4f7a|0.5", [1.1, 0.5, 0.06], [SHORE_STOP_X, MARINA.landY + 2.2, TRACK_Z - TRAM_LANE / 2 - 0.15]);
  cached = { parts: k.build({ atlas: true }), solids: k.solids() };
  return cached;
}

/** Where the MARINA sign arch stands, over the top of the gangway. */
export const MARINA_SIGN: V3 = [MARINA.landX + 0.6, MARINA.landY, MARINA.z];
