import * as THREE from "three";
import { Kit, type Solid, type V3 } from "./kit";
import {
  M,
  cornerBoards,
  doorway,
  gableEnds,
  gableRoof,
  houseWindow,
} from "./parts";

/** The fields of a hub building this module reads (see Buildings.tsx). */
export type HubShell = {
  id: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  accent: string;
  garage?: boolean;
  home?: boolean;
};

/** Ground floor of every hub building, matching the shell RigidBody. */
export const HUB_FLOOR_Y = 2;
const T = 0.25;
const SKIN = 0.03;
/** Outer face of every exterior wall, measured from its collider line. */
const FACE = T / 2 + SKIN;

/**
 * Each building is drawn as a real American type, looked up from photos of
 * the real thing:
 * - farmhouse: two-story white Gothic farmhouse, center cross gable, 9/12
 *   asphalt-shingle roof, wraparound porch with a metal roof, brick chimneys;
 * - lodge: a log hunting lodge with a fieldstone chimney and metal roof;
 * - barn: red gambrel bank barn, 60/30 degree roof pitches, galvanized roof;
 * - main: a two-story brick Main Street block with storefront, transom,
 *   sign band, upper windows with stone lintels and a bracketed cornice;
 * - gable: a one-story clapboard shop with its gable to the street;
 * - rustic: board-and-batten western false front on a fieldstone wainscot;
 * - showroom: a glass car showroom with metal panels and an entry portal;
 * - steel: a post-frame steel building with R-panel walls and wainscot.
 */
type Style = "farmhouse" | "lodge" | "barn" | "main" | "gable" | "rustic" | "showroom" | "steel" | "shop";
type Look = {
  style: Style;
  wall: string;
  roof?: string;
  trim?: string;
  /** Lower band of steel buildings and rustic stores. */
  wainscot?: string;
  /** Cornice / awning color for Main Street blocks. */
  cornice?: string;
};

const LOOKS: Record<string, Look> = {
  dealership: { style: "showroom", wall: "paint|#d4d6d6|0.35|0.55" },
  boatDealer: { style: "steel", wall: "ribSteel|#b9c3c8", roof: M.galvalume, wainscot: "ribSteel|#2f4a5c", trim: "paint|#2f4a5c|0.45|0.4" },
  anyStore: { style: "main", wall: "brick|#ffffff", cornice: "paint|#2f3b33|0.5" },
  huntStore: { style: "rustic", wall: "barnBoard|#6e5a44", roof: "ribSteel|#7d6b58", wainscot: M.stone, trim: "paint|#3d3328|0.7" },
  flyStore: { style: "gable", wall: "lapSiding|#c4d3d6", roof: M.asphalt },
  standStore: { style: "rustic", wall: "barnBoard|#86745d", roof: M.galvalume, wainscot: M.stone, trim: "paint|#4a4134|0.7" },
  saddleShop: { style: "main", wall: "brick|#c9b4a2", cornice: "paint|#5b3a2e|0.5" },
  bucketShop: { style: "gable", wall: "lapSiding|#ddd3b9", roof: M.darkAsphalt },
  bikeStore: { style: "main", wall: "brick|#e2d2c4", cornice: "paint|#2d4a52|0.5" },
  farmDealer: { style: "steel", wall: "ribSteel|#d8c79c", roof: M.galvalume, wainscot: "ribSteel|#355e2c", trim: "paint|#355e2c|0.45|0.4" },
  garage: { style: "shop", wall: "ribSteel|#5c6870", roof: M.galvalume, wainscot: "ribSteel|#3a3f42", trim: M.trim },
  customGarage: { style: "steel", wall: "ribSteel|#c6cacb", roof: "ribSteel|#3d4347", wainscot: "ribSteel|#2e3236", trim: "paint|#2e3236|0.45|0.4" },
  trophyRoom: { style: "lodge", wall: "logs|#d7b48c", roof: "ribSteel|#46604c" },
  house: { style: "farmhouse", wall: "lapSiding|#f3f1ea", roof: M.darkAsphalt },
  farmBarn: { style: "barn", wall: "barnBoard|#93302a", roof: M.galvalume },
};

function look(b: HubShell): Look {
  return LOOKS[b.id] ?? { style: "gable", wall: `lapSiding|${b.color}`, roof: M.asphalt };
}

const doorOf = (b: HubShell) => (b.garage ? 5 : 2.5);

/**
 * Walls on the exact collider lines: back, two sides, and a front split around
 * the open doorway. Each wall is an interior-painted core with an exterior
 * skin; storefronts leave the glass bays open between knee wall and header.
 */
function walls(k: Kit, b: HubShell, exterior: string, storefront: boolean, knee: string = M.brick) {
  const { width: w, depth: d, height: h } = b,
    door = doorOf(b),
    side = (w - door) / 2;
  const out = T / 2 + SKIN / 2;
  k.box(M.interior, [w, h, T], [0, h / 2, -d / 2]);
  k.box(exterior, [w + T + 2 * SKIN, h, SKIN], [0, h / 2, -d / 2 - out]);
  for (const s of [-1, 1]) {
    k.box(M.interior, [T, h, d], [(s * w) / 2, h / 2, 0]);
    k.box(exterior, [SKIN, h, d + T], [s * (w / 2 + out), h / 2, 0]);
    const cx = s * (door / 2 + side / 2);
    const pieces: [number, number][] = storefront
      ? [
          [0, 1],
          [3, h],
        ]
      : [[0, h]];
    for (const [y0, y1] of pieces) {
      k.box(M.interior, [side, y1 - y0, T], [cx, (y0 + y1) / 2, d / 2]);
      // The outer skin also wraps the side walls' front ends.
      const extra = T + SKIN;
      k.box(
        storefront && y0 === 0 ? knee : exterior,
        [side + extra, y1 - y0, SKIN],
        [cx + (s * extra) / 2, (y0 + y1) / 2, d / 2 + out],
      );
    }
  }
  k.box(M.interior, [door, h - 3, T], [0, (h + 3) / 2, d / 2]);
  k.box(exterior, [door, h - 3, SKIN], [0, (h + 3) / 2, d / 2 + out]);
  // A finished ceiling and floor inside.
  k.box(M.ceiling, [w - T, 0.04, d - T], [0, h - 0.02, 0]);
}

/**
 * Wall above the collider height: a visual upper story or gable-end fill
 * (the colliders stop at the eave; nothing walks up there).
 */
function upperWalls(k: Kit, b: HubShell, exterior: string, y0: number, y1: number) {
  const { width: w, depth: d } = b,
    hgt = y1 - y0,
    y = (y0 + y1) / 2,
    full = T + 2 * SKIN;
  k.box(exterior, [w + full, hgt, full], [0, y, -d / 2]);
  k.box(exterior, [w + full, hgt, full], [0, y, d / 2]);
  for (const s of [-1, 1]) k.box(exterior, [full, hgt, d], [(s * w) / 2, y, 0]);
}

/** The foundation shows outside the walls only (never as a band indoors). */
function frontFoundation(k: Kit, b: HubShell, height = 0.32, key: string = M.concrete) {
  const { width: w, depth: d } = b,
    door = doorOf(b),
    side = (w - door) / 2,
    e = FACE + 0.04,
    inner = T / 2 - 0.01,
    th = e - inner,
    mid = (e + inner) / 2,
    y = height / 2 - 0.06;
  k.box(key, [w + 2 * e, height, th], [0, y, -d / 2 - mid]);
  for (const s of [-1, 1]) {
    k.box(key, [th, height, d + 2 * e], [s * (w / 2 + mid), y, 0]);
    k.box(key, [side + e, height, th], [s * (door / 2 + (side + e) / 2), y, d / 2 + mid]);
  }
}

/** Storefront glass bays, bronze mullions, transom bar and the door frame. */
function storefrontGlazing(k: Kit, b: HubShell, frame: string = M.bronze) {
  const { width: w, depth: d } = b,
    door = doorOf(b),
    side = (w - door) / 2,
    z = d / 2;
  for (const s of [-1, 1]) {
    const cx = s * (door / 2 + side / 2);
    k.box(M.shopGlass, [side - 0.1, 2, 0.02], [cx, 2, z + 0.02]);
    const bays = Math.max(2, Math.round(side / 1.6));
    for (let i = 0; i <= bays; i++) {
      const x = cx - side / 2 + (i * side) / bays;
      k.box(frame, [0.08, 2, 0.16], [x, 2, z + 0.04]);
    }
    for (const y of [1.02, 2.98, 2.55])
      k.box(frame, [side, y === 2.55 ? 0.05 : 0.09, 0.16], [cx, y, z + 0.04]);
    // Sill cap on the knee wall.
    k.box(M.concrete, [side + 0.1, 0.06, T + 0.16], [cx, 1.0, z + 0.06]);
  }
  // Aluminum door surround.
  k.box(frame, [door + 0.16, 0.12, 0.2], [0, 3.0, z + 0.04]);
  for (const s of [-1, 1])
    k.box(frame, [0.08, 3, 0.2], [(s * (door + 0.08)) / 2, 1.5, z + 0.04]);
}

/** The flat metal canopy that matches the front canopy collider exactly. */
function canopy(k: Kit, b: HubShell, metal: string, rods = true) {
  const { width: w, depth: d } = b,
    z = d / 2 + 0.5;
  k.box(metal, [w + 0.35, 0.08, 1.15], [0, 3.12, z]);
  k.box(metal, [w + 0.39, 0.26, 0.05], [0, 3.1, d / 2 + 1.085]);
  for (const s of [-1, 1])
    k.box(metal, [0.05, 0.26, 1.15], [s * (w / 2 + 0.19), 3.1, z]);
  // Soffit with recessed can lights under the canopy.
  k.box(M.ceiling, [w + 0.3, 0.02, 1.1], [0, 3.07, z]);
  for (let i = 0; i < Math.round(w / 2.5); i++)
    k.cylinder(M.lamp, 0.07, 0.07, 0.015, [-w / 2 + 1.25 + i * 2.5, 3.058, z], 10);
  if (rods)
    for (const x of [-w / 2 + 0.6, -w / 6, w / 6, w / 2 - 0.6])
      k.pipe(M.galv, [x, 3.2, d / 2 + 1.0], [x, 4.0, d / 2 + 0.17], 0.018, 6);
}

/** Gooseneck barn lamps over a sign band, each with a lit lens. */
function goosenecks(k: Kit, b: HubShell, y: number, n?: number) {
  const { width: w, depth: d } = b,
    count = n ?? (w > 12 ? 4 : 3);
  for (let i = 0; i < count; i++) {
    const x = count === 1 ? 0 : -w / 2 + 1 + (i * (w - 2)) / (count - 1);
    gooseneck(k, [x, y, d / 2 + FACE]);
  }
}

function gooseneck(k: Kit, at: V3) {
  const [x, y, z] = at;
  k.box(M.darkTrim, [0.16, 0.16, 0.04], [x, y, z + 0.02]);
  k.pipe(M.darkTrim, [x, y, z + 0.04], [x, y + 0.28, z + 0.3], 0.022, 6);
  k.pipe(M.darkTrim, [x, y + 0.28, z + 0.3], [x, y + 0.26, z + 0.5], 0.022, 6);
  k.raw(M.darkTrim, new THREE.ConeGeometry(0.21, 0.16, 14, 1, true), [x, y + 0.18, z + 0.56]);
  k.raw(M.lamp, new THREE.CircleGeometry(0.17, 12).rotateX(Math.PI / 2), [x, y + 0.11, z + 0.56]);
}

/** A wall pack light, lens facing down and out. */
function wallPack(k: Kit, x: number, y: number, z: number) {
  k.box(M.darkTrim, [0.32, 0.26, 0.2], [x, y, z + 0.1]);
  k.box(M.lamp, [0.24, 0.02, 0.14], [x, y - 0.135, z + 0.11]);
}

/** Rooftop air handler with louvers and a fan. */
function rooftopUnit(k: Kit, x: number, y: number, z: number) {
  k.box(M.galv, [1.4, 0.9, 1.8], [x, y + 0.45, z]);
  for (let i = 0; i < 6; i++) k.box(M.darkTrim, [1.42, 0.03, 1.82], [x, y + 0.15 + i * 0.12, z]);
  k.cylinder(M.darkTrim, 0.36, 0.36, 0.06, [x, y + 0.92, z], 16);
  k.box(M.galv, [0.16, 0.12, 2.6], [x - 0.5, y + 0.06, z - 1.6]);
}

function sidewalk(k: Kit, b: HubShell) {
  const { width: w, depth: d } = b;
  k.box(M.concrete, [w + 0.6, 0.06, 2.6], [0, 0.03, d / 2 + 1.3]);
  // Control joints every 1.5 m, the way poured walks are scored.
  for (let x = -w / 2; x <= w / 2 + 0.01; x += 1.5)
    k.box(M.darkConcrete, [0.02, 0.005, 2.6], [x, 0.062, d / 2 + 1.3]);
}

function backDoor(k: Kit, b: HubShell, x: number, color = "paint|#59625f|0.5|0.4") {
  const d = b.depth;
  k.at([x, 0, -d / 2 - FACE], Math.PI, () => {
    k.box(color, [1.0, 2.1, 0.05], [0, 1.05, 0.02]);
    k.box(M.bronze, [1.2, 0.08, 0.08], [0, 2.14, 0.03]);
    k.box(M.galv, [0.04, 0.04, 0.12], [0.38, 1.0, 0.07]);
  });
  k.at([x, 0, -d / 2 - FACE], Math.PI, () => wallPack(k, 0, 2.6, 0));
}

/** Electric meter and service mast on a side wall (every real building has one). */
function meter(k: Kit, b: HubShell, side: number, z: number, top: number) {
  const x = side * (b.width / 2 + FACE);
  k.box(M.galv, [0.08, 0.36, 0.26], [x + side * 0.04, 1.5, z]);
  k.cylinder(M.darkTrim, 0.07, 0.07, 0.06, [x + side * 0.1, 1.55, z], 10);
  k.pipe(M.galv, [x + side * 0.05, 1.7, z], [x + side * 0.05, top, z], 0.03, 6);
}

// ---------------------------------------------------------------------------
// MAIN STREET: two-story brick blocks.
// ---------------------------------------------------------------------------

function mainStreet(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    accent = `paint|${b.accent}|0.45|0.35`,
    cornice = l.cornice ?? accent,
    top = h + 3.2;
  walls(k, b, l.wall, true, l.wall);
  frontFoundation(k, b, 0.22);
  storefrontGlazing(k, b, M.darkTrim);
  canopy(k, b, accent);
  upperWalls(k, b, l.wall, h, top);
  // Brick piers at the front corners, standing proud of the storefront.
  for (const s of [-1, 1]) {
    k.box(l.wall, [0.55, top, 0.14], [s * (w / 2 - 0.1), top / 2, d / 2 + FACE + 0.07]);
    k.box(M.concrete, [0.62, 0.14, 0.2], [s * (w / 2 - 0.1), 0.07, d / 2 + FACE + 0.09]);
  }
  // Stone belt course where the storefront ends and the upper story starts.
  k.box(M.concrete, [w + 0.5, 0.16, 0.12], [0, h + 0.08, d / 2 + FACE + 0.06]);
  // Upper windows: tall one-over-one sash with stone lintels and sills.
  const n = Math.max(2, Math.round((w - 1.4) / 2.5));
  k.at([0, 0, d / 2 + FACE], 0, () => {
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.9 + ((i + 0.5) * (w - 1.8)) / n;
      houseWindow(k, x, h + 1.55, { w: 0.95, h: 1.75, lintel: M.concrete, trim: "paint|#e9e4d8|0.55" });
    }
  });
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, -s * z, h + 1.55, { w: 0.9, h: 1.6, lintel: M.concrete });
    });
  k.at([0, 0, -d / 2 - FACE], Math.PI, () => {
    for (const x of [-w / 4, w / 4]) houseWindow(k, x, h + 1.55, { w: 0.9, h: 1.6, lintel: M.concrete });
  });
  // Bracketed cornice: frieze, corbel brackets, crown and a metal cap.
  const cz = d / 2 + FACE;
  k.box(cornice, [w + 0.3, 0.38, 0.06], [0, top - 0.42, cz + 0.03]);
  k.box(cornice, [w + 0.6, 0.12, 0.4], [0, top - 0.17, cz + 0.2]);
  k.box(cornice, [w + 0.7, 0.1, 0.48], [0, top - 0.05, cz + 0.24]);
  k.box(cornice, [w + 0.4, 0.06, 0.22], [0, top - 0.6, cz + 0.11]);
  for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 0.9))
    k.box(cornice, [0.12, 0.3, 0.3], [x, top - 0.36, cz + 0.15]);
  // Parapet around the flat roof, with a galvanized coping cap.
  const full = T + 2 * SKIN;
  for (const s of [-1, 1]) {
    k.box(l.wall, [full, 0.5, d], [(s * w) / 2, top + 0.25, 0]);
    k.box(M.galv, [full + 0.08, 0.05, d + 0.1], [(s * w) / 2, top + 0.52, 0]);
  }
  k.box(l.wall, [w, 0.5, full], [0, top + 0.25, -d / 2]);
  k.box(M.galv, [w + 0.1, 0.05, full + 0.08], [0, top + 0.52, -d / 2]);
  k.box(M.membrane, [w - 0.1, 0.05, d - 0.1], [0, top + 0.03, 0]);
  rooftopUnit(k, w * 0.2, top, -d * 0.15);
  // Sign band backer and trim between canopy and belt course; the lettering
  // itself is a canvas drawn by Buildings.tsx.
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, d / 2 + FACE + 0.02]);
  k.box(cornice, [w - 0.2, 0.08, 0.1], [0, h - 0.02, d / 2 + FACE + 0.05]);
  k.box(cornice, [w - 0.2, 0.08, 0.1], [0, h - 1.16, d / 2 + FACE + 0.05]);
  goosenecks(k, b, h + 0.32);
  backDoor(k, b, w * 0.3);
  meter(k, b, 1, -d * 0.3, top - 0.3);
  // Downspouts at the back corners from scuppers in the parapet.
  for (const s of [-1, 1]) {
    k.box(M.galv, [0.3, 0.2, 0.2], [s * (w / 2 - 0.4), top - 0.3, -d / 2 - FACE - 0.1]);
    k.box(M.galv, [0.1, top - 0.3, 0.08], [s * (w / 2 - 0.4), (top - 0.3) / 2, -d / 2 - FACE - 0.06]);
  }
  for (const s of [-1, 1])
  {
    k.pipe("paint|#d7b23a|0.5", [s * (doorOf(b) / 2 + 0.5), 0, d / 2 + 1.6], [s * (doorOf(b) / 2 + 0.5), 0.9, d / 2 + 1.6], 0.07, 10);
    k.solid([0.16, 0.9, 0.16], [s * (doorOf(b) / 2 + 0.5), 0.45, d / 2 + 1.6]);
  }
  sidewalk(k, b);
}

// ---------------------------------------------------------------------------
// GABLE-FRONT SHOP: one story, clapboard, gable to the street.
// ---------------------------------------------------------------------------

function gableShop(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    accent = `paint|${b.accent}|0.45|0.35`;
  walls(k, b, l.wall, true, M.stone);
  frontFoundation(k, b, 0.22, M.stone);
  storefrontGlazing(k, b, M.trim);
  canopy(k, b, accent);
  cornerBoards(k, w + 0.06, d + 0.06, h);
  const rise = (w / 2) * (8 / 12);
  // Ridge runs front to back: the gable faces the street.
  gableEnds(k, l.wall, w, d, h, rise);
  gableRoof(k, { w, d, eave: h, rise, roof: l.roof ?? M.asphalt, side: 0.5, end: 0.45 });
  // Gable trim: a frieze under the rake and a louvered attic vent.
  k.at([0, h + rise * 0.42, d / 2 + FACE], 0, () => {
    k.box(M.trim, [1.0, 0.8, 0.05], [0, 0, 0.025]);
    for (let i = 0; i < 7; i++) k.box(M.trim, [0.82, 0.04, 0.07], [0, -0.3 + i * 0.1, 0.05], { rot: [-0.5, 0, 0] });
  });
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, d / 2 + FACE + 0.02]);
  goosenecks(k, b, h + 0.1);
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, z, 1.9, { w: 0.9, h: 1.4, shutter: "paint|#2f3f3a|0.7" });
    });
  backDoor(k, b, w * 0.25);
  meter(k, b, -1, -d * 0.3, h + 0.6);
  sidewalk(k, b);
}

// ---------------------------------------------------------------------------
// RUSTIC: board-and-batten false front on a fieldstone wainscot.
// ---------------------------------------------------------------------------

function rustic(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    trim = l.trim ?? M.darkTrim,
    stone = l.wainscot ?? M.stone;
  walls(k, b, l.wall, true, stone);
  frontFoundation(k, b, 0.25, stone);
  storefrontGlazing(k, b, trim);
  canopy(k, b, "ribSteel|#6b6f6c", false);
  // Fieldstone wainscot wrapping the sides and back.
  const out = FACE + 0.03;
  k.box(stone, [w + 2 * out, 1.0, 0.06], [0, 0.5, -d / 2 - FACE]);
  for (const s of [-1, 1]) k.box(stone, [0.06, 1.0, d + 2 * out], [s * (w / 2 + FACE), 0.5, 0]);
  k.box(trim, [w + 2 * out + 0.04, 0.08, d + 2 * out + 0.04], [0, 1.04, 0]);
  // Battens over the board joints, every 40 cm, on the visible faces.
  for (let x = -w / 2 + 0.2; x < w / 2; x += 0.4)
    for (const z of [-d / 2 - FACE - 0.012])
      k.box(l.wall, [0.06, h - 1.1, 0.025], [x, 1.1 + (h - 1.1) / 2, z]);
  // The false front stands above the roofline with a stepped top.
  const ff = h + 1.6;
  k.box(l.wall, [w + T + 2 * SKIN, ff - h, T + 2 * SKIN], [0, (h + ff) / 2, d / 2]);
  k.box(l.wall, [w * 0.45, 0.5, T + 2 * SKIN], [0, ff + 0.25, d / 2]);
  k.box(trim, [w + 0.5, 0.16, 0.36], [0, ff + 0.02, d / 2 + 0.06]);
  k.box(trim, [w * 0.45 + 0.3, 0.14, 0.36], [0, ff + 0.55, d / 2 + 0.06]);
  for (const s of [-1, 1]) k.box(trim, [0.18, ff, 0.08], [s * (w / 2 + 0.05), ff / 2, d / 2 + FACE + 0.04]);
  // Shed roof behind the false front, sloping to the back.
  const slope = 0.9 / d;
  k.box(l.roof ?? M.galvalume, [w + 0.7, 0.1, d + 0.9], [0, h + 0.55, -0.2], {
    rot: [-Math.atan(slope), 0, 0],
    localUV: true,
    swap: false,
  });
  // Side walls rise to meet the sloped roof.
  for (const s of [-1, 1])
    k.at([s * (w / 2), 0, 0], -Math.PI / 2, () => {
      k.prism(l.wall, [[-d / 2, h], [d / 2, h], [d / 2, h + 1.0], [-d / 2, h + 0.1]], T + 2 * SKIN, -(T + 2 * SKIN) / 2);
    });
  k.box(M.gutter, [w + 0.7, 0.12, 0.13], [0, h + 0.05, -d / 2 - 0.65]);
  // Log posts and knee braces under the canopy's outer corners.
  for (const s of [-1, 1]) {
    const x = s * (w / 2 - 0.1),
      z = d / 2 + 1.0;
    k.solid([0.28, 3.08, 0.28], [x, 1.54, z]);
    k.cylinder("bark|#c8b8a4", 0.12, 0.13, 3.08, [x, 1.54, z], 10);
    k.beam("lumber|#8a6a4c", [x, 2.6, z], [x, 3.06, z - 0.55], 0.09);
  }
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, d / 2 + FACE + 0.02]);
  goosenecks(k, b, h + 0.3);
  backDoor(k, b, w * 0.3, "lumber|#7a5a3e");
  meter(k, b, 1, -d * 0.3, h + 0.5);
  // Board-walk porch in front instead of concrete.
  k.box("lumber|#9d8466", [w + 0.6, 0.08, 2.6], [0, 0.04, d / 2 + 1.3]);
  for (let x = -w / 2; x <= w / 2; x += 0.16) k.box(M.darkTrim, [0.012, 0.004, 2.6], [x, 0.082, d / 2 + 1.3]);
}

// ---------------------------------------------------------------------------
// SHOWROOM: glass car dealership with metal panels and an entry portal.
// ---------------------------------------------------------------------------

function showroom(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    door = doorOf(b),
    side = (w - door) / 2,
    accent = `paint|${b.accent}|0.35|0.55`,
    panel = l.wall,
    z = d / 2,
    out = T / 2 + SKIN / 2;
  // Back and sides: interior core plus metal panel skin.
  k.box(M.interior, [w, h, T], [0, h / 2, -d / 2]);
  k.box(panel, [w + T + 2 * SKIN, h, SKIN], [0, h / 2, -d / 2 - out]);
  for (const s of [-1, 1]) {
    k.box(M.interior, [T, h, d], [(s * w) / 2, h / 2, 0]);
    k.box(panel, [SKIN, h, d + T], [s * (w / 2 + out), h / 2, 0]);
  }
  // Panel joints: 1.2 m modules, the way composite panels are hung.
  const joint = "paint|#7c8083|0.5|0.4";
  for (const s of [-1, 1]) {
    for (let zz = -d / 2 + 1.2; zz < d / 2; zz += 1.2)
      k.box(joint, [0.01, h, 0.02], [s * (w / 2 + FACE + 0.003), h / 2, zz]);
    for (const y of [h / 3, (2 * h) / 3]) k.box(joint, [0.01, 0.02, d + T], [s * (w / 2 + FACE + 0.003), y, 0]);
  }
  for (let x = -w / 2 + 1.2; x < w / 2; x += 1.2) k.box(joint, [0.02, h, 0.01], [x, h / 2, -d / 2 - FACE - 0.003]);
  // Front: floor-to-ceiling glass on both sides of the doorway.
  for (const s of [-1, 1]) {
    const cx = s * (door / 2 + side / 2);
    k.box(M.interior, [side, 0.15, T], [cx, 0.075, z]);
    k.box(M.interior, [side, h - 3.6, T], [cx, (h + 3.6) / 2, z]);
    k.box(panel, [side + T + SKIN, h - 3.6, SKIN], [cx + (s * (T + SKIN)) / 2, (h + 3.6) / 2, z + out]);
    k.box(M.shopGlass, [side, 3.45, 0.02], [cx, 0.15 + 1.725, z]);
    const bays = Math.max(2, Math.round(side / 1.5));
    for (let i = 0; i <= bays; i++)
      k.box(M.galv, [0.07, 3.5, 0.18], [cx - side / 2 + (i * side) / bays, 1.85, z + 0.02]);
    for (const y of [0.12, 3.6]) k.box(M.galv, [side, 0.09, 0.18], [cx, y, z + 0.02]);
  }
  k.box(M.interior, [door, h - 3, T], [0, (h + 3) / 2, z]);
  k.box(M.ceiling, [w - T, 0.04, d - T], [0, h - 0.02, 0]);
  // Entry portal: a tall brand-color frame around the doors.
  const pt = h + 1.8;
  for (const s of [-1, 1]) {
    k.box(accent, [0.6, pt, 0.9], [s * (door / 2 + 0.3), pt / 2, z + 0.6]);
    k.solid([0.6, 3.2, 0.9], [s * (door / 2 + 0.3), 1.6, z + 0.6]);
  }
  k.box(accent, [door + 1.2, 1.6, 0.9], [0, pt - 0.8, z + 0.6]);
  k.box(M.galv, [door + 1.3, 0.06, 1.0], [0, pt + 0.03, z + 0.6]);
  k.box(M.galv, [door, 0.12, 0.2], [0, 3.0, z + 0.06]);
  for (const s of [-1, 1]) k.box(M.galv, [0.08, 3, 0.2], [(s * (door + 0.08)) / 2, 1.5, z + 0.06]);
  canopy(k, b, "paint|#9aa0a3|0.35|0.6", false);
  // Flat roof behind a tall parapet with a metal coping.
  const full = T + 2 * SKIN;
  k.box(panel, [w + full, 0.9, full], [0, h + 0.45, z]);
  k.box(panel, [w + full, 0.9, full], [0, h + 0.45, -d / 2]);
  for (const s of [-1, 1]) k.box(panel, [full, 0.9, d], [(s * w) / 2, h + 0.45, 0]);
  k.box(M.galv, [w + 0.4, 0.06, d + 0.4], [0, h + 0.93, 0]);
  k.box(M.membrane, [w - 0.1, 0.05, d - 0.1], [0, h + 0.03, 0]);
  rooftopUnit(k, -w * 0.25, h, -d * 0.1);
  rooftopUnit(k, w * 0.25, h, -d * 0.1);
  // Sign band backer across the parapet.
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, z + FACE + 0.02]);
  // A service bay door on the side, with its wall packs.
  k.at([w / 2 + FACE, 0, -d * 0.15], Math.PI / 2, () => {
    k.box("paint|#e9e9e6|0.45|0.3", [3.2, 3.0, 0.04], [0, 1.5, 0.02]);
    for (let i = 1; i < 6; i++) k.box("paint|#c9cac7|0.45|0.3", [3.2, 0.02, 0.05], [0, i * 0.5, 0.03]);
    k.box(M.galv, [3.4, 0.12, 0.1], [0, 3.06, 0.04]);
  });
  for (const s of [-1, 1])
    k.at([w / 2 + FACE, 0, -d * 0.15 + s * 2.2], Math.PI / 2, () => wallPack(k, 0, 3.4, 0));
  backDoor(k, b, -w * 0.3);
  sidewalk(k, b);
  for (const s of [-1, 1])
  {
    k.pipe("paint|#d7b23a|0.5", [s * (door / 2 + 0.9), 0, z + 2.3], [s * (door / 2 + 0.9), 0.9, z + 2.3], 0.08, 10);
    k.solid([0.18, 0.9, 0.18], [s * (door / 2 + 0.9), 0.45, z + 2.3]);
  }
}

// ---------------------------------------------------------------------------
// STEEL: post-frame buildings with R-panel walls.
// ---------------------------------------------------------------------------

function steelShed(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    trim = l.trim ?? `paint|${b.accent}|0.45|0.35`;
  const store = !b.garage;
  walls(k, b, l.wall, store, l.wainscot ?? l.wall);
  frontFoundation(k, b, 0.18);
  steelWainscot(k, b, l, trim);
  const rise = (w / 2) * (4 / 12);
  gableEnds(k, l.wall, w, d, h, rise);
  gableRoof(k, { w, d, eave: h, rise, roof: l.roof ?? M.galvalume, side: 0.35, end: 0.3, fascia: trim, gutters: false });
  canopy(k, b, trim);
  if (store) storefrontGlazing(k, b, M.darkTrim);
  else overheadDoor(k, b);
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, d / 2 + FACE + 0.02]);
  sidewalk(k, b);
  // Side windows on the long walls, wall packs and a walk door.
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, z, 2.2, { w: 1.4, h: 0.9, room: false, trim });
    });
  for (const s of [-1, 1])
    k.at([s * (w / 2 - 0.8), 0, -d / 2 - FACE], Math.PI, () => wallPack(k, 0, h - 0.4, 0));
  backDoor(k, b, -w * 0.25, "ribSteel|#e2e2de");
  meter(k, b, -1, d * 0.3, h + 0.4);
}

/** Darker R-panel band at the foot of the walls, capped with a trim line. */
function steelWainscot(k: Kit, b: HubShell, l: Look, trim: string) {
  const { width: w, depth: d } = b,
    out = FACE + 0.008,
    band = l.wainscot ?? "ribSteel|#5d6163",
    door = doorOf(b),
    side = (w - door) / 2;
  k.box(band, [w + 2 * out, 0.95, SKIN], [0, 0.55, -d / 2 - out]);
  for (const s of [-1, 1]) {
    k.box(band, [SKIN, 0.95, d + 2 * out], [s * (w / 2 + out), 0.55, 0]);
    k.box(trim, [0.05, 0.08, d + 2 * out + 0.06], [s * (w / 2 + out + 0.02), 1.06, 0]);
    k.box(band, [side + FACE, 0.95, SKIN], [s * (door / 2 + (side + FACE) / 2), 0.55, d / 2 + out]);
    k.box(trim, [side + FACE + 0.06, 0.08, 0.05], [s * (door / 2 + (side + FACE) / 2), 1.06, d / 2 + out + 0.02]);
  }
  k.box(trim, [w + 2 * out + 0.1, 0.08, 0.05], [0, 1.06, -d / 2 - out - 0.02]);
  // Base trim and corner trim the way steel buildings are flashed.
  cornerBoards(k, w + 0.06, d + 0.06, b.height, trim);
}

/** A sectional overhead door, rolled up in its header, tracks inside. */
function overheadDoor(k: Kit, b: HubShell) {
  const { depth: d } = b,
    door = doorOf(b),
    z = d / 2;
  k.box(M.trim, [door + 0.3, 0.2, 0.08], [0, 3.1, z + FACE + 0.04]);
  for (const s of [-1, 1])
    k.box(M.trim, [0.15, 3, 0.08], [(s * (door + 0.15)) / 2, 1.5, z + FACE + 0.04]);
  // The door's bottom section just shows below the header, with its seal.
  k.box("paint|#e8e6df|0.5|0.2", [door - 0.1, 0.42, 0.05], [0, 2.8, z + 0.02]);
  k.box(M.darkTrim, [door - 0.1, 0.04, 0.06], [0, 2.58, z + 0.02]);
  k.box("paint|#e8e6df|0.5|0.2", [door - 0.1, 0.6, 2.4], [0, 2.75, z - 1.4]);
  for (let i = 0; i < 4; i++) k.box("paint|#cfcdc6|0.5|0.2", [door - 0.1, 0.02, 2.4], [0, 2.46, z - 0.4 - i * 0.6]);
  for (const s of [-1, 1])
    k.box(M.galv, [0.06, 0.1, 3.2], [s * (door / 2 - 0.05), 2.9, z - 1.6]);
  // Weather stripping down both jambs.
  for (const s of [-1, 1]) k.box(M.darkTrim, [0.04, 3, 0.04], [s * (door / 2 - 0.02), 1.5, z + FACE + 0.01]);
}

/** Hank's own shop: a post-frame garage with a wainscot and a cupola. */
function shopGarage(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    rise = (w / 2) * (4 / 12),
    trim = l.trim ?? M.trim;
  walls(k, b, l.wall, false);
  frontFoundation(k, b, 0.3);
  steelWainscot(k, b, l, trim);
  gableEnds(k, l.wall, w, d, h, rise);
  const { ridgeY } = gableRoof(k, { w, d, eave: h, rise, roof: l.roof ?? M.galvalume, side: 0.45, end: 0.35, fascia: trim, gutters: false });
  canopy(k, b, "ribSteel|#3a3f42", false);
  overheadDoor(k, b);
  k.box(M.darkTrim, [w - 0.4, 1.08, 0.04], [0, h - 0.58, d / 2 + FACE + 0.02]);
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, z, 2.1, { w: 1.2, h: 1.1, room: false, trim });
    });
  // Wall packs light the apron; the concrete drive runs out to the yard.
  for (const s of [-1, 1]) wallPack(k, s * (doorOf(b) / 2 + 0.8), 3.6, d / 2 + FACE);
  k.box(M.concrete, [doorOf(b) + 2.5, 0.06, 4], [0, 0.03, d / 2 + 2]);
  // A louvered ridge cupola, the mark of a real farm shop.
  k.box(l.wall, [1.0, 0.8, 1.0], [0, ridgeY + 0.3, 0]);
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
    k.at([0, ridgeY + 0.3, 0], r, () => {
      for (let i = 0; i < 5; i++) k.box(M.trim, [0.7, 0.03, 0.06], [0, -0.22 + i * 0.11, 0.51], { rot: [-0.4, 0, 0] });
    });
  k.raw(l.roof ?? M.galvalume, new THREE.ConeGeometry(0.95, 0.55, 4, 1).rotateY(Math.PI / 4), [0, ridgeY + 0.98, 0]);
  backDoor(k, b, w * 0.3, "ribSteel|#e2e2de");
  meter(k, b, 1, -d * 0.3, h + 0.4);
}

// ---------------------------------------------------------------------------
// HOMES: the farmhouse and the log lodge.
// ---------------------------------------------------------------------------

/**
 * Hank's home: a two-story white Gothic farmhouse. Side-gabled main roof at
 * 9/12, a steep center cross gable over the door, 2-over-2 windows with
 * louvered shutters, brick chimneys at both ends, a fieldstone foundation and
 * a wraparound porch with a metal roof. The ground floor walls are the
 * collider walls; the upper story is a skin above them.
 */
function farmhouse(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    door = doorOf(b),
    eave = 6.4,
    rise = 3.9,
    shutter = "paint|#1f2b26|0.55",
    roof = l.roof ?? M.darkAsphalt;
  walls(k, b, l.wall, false);
  upperWalls(k, b, l.wall, h, eave);
  frontFoundation(k, b, 0.5, M.stone);
  for (const s of [-1, 1]) k.box(M.stone, [0.06, 0.5, d + 2 * FACE], [s * (b.width / 2 + FACE + 0.02), 0.19, 0]);
  cornerBoards(k, w + 0.06, d + 0.06, eave);
  // Frieze boards under the eaves (front and back) and a water table.
  for (const s of [-1, 1]) {
    k.box(M.trim, [w + 0.3, 0.3, 0.04], [0, eave - 0.15, s * (d / 2 + FACE + 0.02)]);
    k.box(M.trim, [w + 0.3, 0.12, 0.05], [0, 0.5, s * (d / 2 + FACE + 0.025)]);
  }
  // Main roof: ridge along the width, gables on the two side walls.
  let ridgeY = 0;
  k.at([0, 0, 0], Math.PI / 2, () => {
    gableEnds(k, l.wall, d, w, eave, rise);
    ridgeY = gableRoof(k, { w: d, d: w, eave, rise, roof, side: 0.5, end: 0.4 }).ridgeY;
  });
  // Side gables: rake frieze and an attic window in each.
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      houseWindow(k, 0, eave + 1.2, { w: 0.7, h: 1.0 });
      for (const z of [-2.4, 2.4]) {
        houseWindow(k, z, 1.75, { w: 0.9, h: 1.75, shutter });
        houseWindow(k, z, 5.0, { w: 0.86, h: 1.5, shutter });
      }
    });
  // Center cross gable, flush with the front wall, steep like a church.
  const cw = 4.4,
    crise = 2.7,
    cEave = eave - 0.1,
    meet = d / 2 - ((cEave + crise - eave) / rise) * (d / 2),
    clen = d / 2 + FACE - meet;
  k.prism(l.wall, [[-cw / 2, cEave], [cw / 2, cEave], [0, cEave + crise]], T + 2 * SKIN, d / 2 - T / 2 - SKIN);
  k.at([0, 0, meet + clen / 2], 0, () =>
    gableRoof(k, { w: cw, d: clen, eave: cEave, rise: crise, roof, side: 0.35, end: 0.3, gutters: false }),
  );
  k.at([0, 0, d / 2 + FACE], 0, () => {
    houseWindow(k, 0, cEave + 1.0, { w: 0.72, h: 1.05 });
    // Pointed Gothic head over the gable window.
    for (const s of [-1, 1]) k.box(M.trim, [0.6, 0.1, 0.06], [s * 0.24, cEave + 1.78, 0.05], { rot: [0, 0, -s * 0.6] });
  });
  // Front and back windows: two bays each side of the door, both floors.
  const bays = [-w / 2 + 1.9, -w / 2 + 4.2, w / 2 - 4.2, w / 2 - 1.9];
  k.at([0, 0, d / 2 + FACE], 0, () => {
    for (const x of bays) {
      houseWindow(k, x, 1.75, { w: 0.92, h: 1.8, shutter });
      houseWindow(k, x, 5.0, { w: 0.88, h: 1.5, shutter });
    }
    houseWindow(k, 0, 5.0, { w: 0.88, h: 1.4 });
    // Double front doors under a transom, both swung open inside.
    doorway(k, door, 3, T + 2 * SKIN, { leaf: false });
    k.box(M.trim, [door, 0.08, 0.06], [0, 2.52, 0.03]);
    k.box(M.windowGlass, [door - 0.1, 0.42, 0.01], [0, 2.77, 0.02]);
    for (const x of [-door / 6, door / 6]) k.box(M.trim, [0.04, 0.42, 0.04], [x, 2.77, 0.03]);
    for (const s of [-1, 1])
      k.at([s * (door / 2 - 0.05), 0, -T - 2 * SKIN - 0.03], s < 0 ? -Math.PI / 2 + 0.2 : Math.PI / 2 - 0.2, () => {
        const lw = 1.12 * -s;
        k.box("paint|#2e4a3d|0.45", [Math.abs(lw), 2.45, 0.05], [lw / 2, 1.23, 0]);
        k.box(M.windowGlass, [Math.abs(lw) * 0.6, 1.0, 0.06], [lw / 2, 1.75, 0]);
        for (const y of [0.45, 0.95]) k.box("paint|#36574a|0.45", [Math.abs(lw) * 0.7, 0.36, 0.06], [lw / 2, y, 0]);
        k.box("paint|#c9a86a|0.3|0.85", [0.05, 0.05, 0.1], [lw * 0.88, 1.05, 0]);
      });
    // Porch lights either side of the doors.
    for (const s of [-1, 1]) {
      k.box(M.darkTrim, [0.14, 0.32, 0.12], [s * (door / 2 + 0.45), 2.15, 0.08]);
      k.box(M.lamp, [0.1, 0.22, 0.1], [s * (door / 2 + 0.45), 2.13, 0.12]);
      k.box(M.darkTrim, [0.2, 0.04, 0.16], [s * (door / 2 + 0.45), 2.33, 0.1]);
    }
    // House number plaque.
    k.box(M.darkTrim, [0.5, 0.18, 0.02], [door / 2 + 0.45, 2.6, 0.04]);
  });
  k.at([0, 0, -d / 2 - FACE], Math.PI, () => {
    for (const x of bays) {
      houseWindow(k, x, 1.75, { w: 0.92, h: 1.8, shutter });
      houseWindow(k, x, 5.0, { w: 0.88, h: 1.5, shutter });
    }
    // Kitchen door with a stoop and a storm door.
    k.box("paint|#2e4a3d|0.45", [0.95, 2.1, 0.05], [0, 1.05 + 0.2, 0.03]);
    k.box(M.windowGlass, [0.6, 0.7, 0.01], [0, 1.75, 0.06]);
    k.box(M.trim, [1.25, 0.15, 0.07], [0, 2.4, 0.04]);
    for (const s of [-1, 1]) k.box(M.trim, [0.11, 2.3, 0.06], [s * 0.53, 1.15, 0.03]);
    k.box(M.concrete, [1.8, 0.2, 1.2], [0, 0.1, 0.6]);
    k.box(M.lamp, [0.1, 0.2, 0.1], [0.75, 2.2, 0.08]);
  });
  // Brick chimneys rising through the ridge near each gable end.
  for (const s of [-1, 1]) {
    const cx = s * (w / 2 - 1.3),
      top = ridgeY + 1.1;
    k.box(M.chimney, [0.75, top - (eave + 1), 0.95], [cx, (top + eave + 1) / 2, 0]);
    k.box(M.chimney, [0.9, 0.18, 1.1], [cx, top - 0.25, 0]);
    k.box(M.darkConcrete, [0.85, 0.08, 1.05], [cx, top + 0.04, 0]);
    for (const z of [-0.2, 0.2]) k.cylinder("paint|#7c4a38|0.85", 0.1, 0.1, 0.3, [cx, top + 0.22, z], 10);
  }
  // Plumbing vent and a ridge vent line.
  k.cylinder(M.darkTrim, 0.05, 0.05, 0.5, [2.2, eave + rise * 0.55, -1.6], 8);
  wraparoundPorch(k, b);
  // Yard details that make a farm home read as lived in.
  const back = -d / 2 - FACE;
  // A/C condenser on a pad by the back corner.
  k.solid([1.1, 1.0, 1.1], [w / 2 - 1.5, 0.5, back - 1.0]);
  k.box(M.concrete, [1.1, 0.1, 1.1], [w / 2 - 1.5, 0.05, back - 1.0]);
  k.box("paint|#d8d8d2|0.5|0.3", [0.85, 0.8, 0.85], [w / 2 - 1.5, 0.5, back - 1.0]);
  k.cylinder(M.darkTrim, 0.32, 0.32, 0.03, [w / 2 - 1.5, 0.92, back - 1.0], 16);
  for (let i = 0; i < 6; i++) k.box(M.darkTrim, [0.86, 0.02, 0.86], [w / 2 - 1.5, 0.2 + i * 0.1, back - 1.0]);
  // A 250-gallon propane tank on blocks along the west side.
  const px = -w / 2 - 3.2;
  k.at([px, 0, -1.5], Math.PI / 2, () => {
    k.solid([2.9, 1.5, 1.0], [0, 0.75, 0]);
    const tank = new THREE.CapsuleGeometry(0.48, 1.9, 6, 16).rotateZ(Math.PI / 2);
    k.raw("paint|#f1f1ec|0.35|0.2", tank, [0, 0.98, 0]);
    for (const x of [-0.7, 0.7]) k.box(M.paintedBlock, [0.4, 0.45, 0.8], [x, 0.22, 0]);
    k.cylinder("paint|#d8d8d2|0.4|0.4", 0.16, 0.16, 0.18, [0, 1.52, 0], 10);
  });
  meter(k, b, -1, 2.6, eave - 0.3);
  // Concrete walk from the porch to the street.
  k.box(M.concrete, [1.6, 0.06, 1.0], [0, 0.03, d / 2 + FACE + 2.3]);
}

/**
 * The wraparound porch: the front run sits exactly where the canopy collider
 * is; the run wraps the east corner and goes back along the side. Posts with
 * brackets, a beadboard ceiling, painted floor boards, railings with square
 * balusters, and an opening at the steps so the walk-in stays clear.
 */
function wraparoundPorch(k: Kit, b: HubShell) {
  const { width: w, depth: d } = b,
    door = doorOf(b),
    z0 = d / 2 + FACE,
    deep = 1.8,
    sideBack = -1.2,
    x0 = w / 2 + FACE,
    metal = "ribSteel|#3e4447",
    lo = 2.98,
    hi = 3.48;
  const slope = Math.atan((hi - lo) / deep);
  // Front roof (wall to post line) and side roof, then the wrapped corner.
  k.box(metal, [w + 0.4, 0.06, deep + 0.35], [0, (hi + lo) / 2 + 0.12, z0 + deep / 2 + 0.1], {
    rot: [slope, 0, 0],
    localUV: true,
    swap: true,
  });
  const sideLen = z0 - sideBack;
  k.box(metal, [deep + 0.35, 0.06, sideLen], [x0 + deep / 2 + 0.1, (hi + lo) / 2 + 0.12, (z0 + sideBack) / 2], {
    rot: [0, 0, -slope],
    localUV: true,
  });
  k.box(metal, [deep + 0.35, 0.06, deep + 0.35], [x0 + deep / 2 + 0.1, lo + 0.18, z0 + deep / 2 + 0.1], { localUV: true });
  // The side run's roof is solid too (the front run is the canopy collider).
  k.solid([deep + 0.35, 0.3, sideLen], [x0 + deep / 2 + 0.1, hi - 0.1, (z0 + sideBack) / 2]);
  // Beadboard ceilings.
  k.box(M.porchCeiling, [w + 0.2, 0.02, deep], [0, lo + 0.04, z0 + deep / 2]);
  k.box(M.porchCeiling, [deep, 0.02, sideLen + deep], [x0 + deep / 2, lo + 0.04, (z0 + deep + sideBack) / 2]);
  // Fascia, gutter and a beam over the posts.
  k.box(M.trim, [w + deep + 0.5, 0.24, 0.06], [deep / 2 + 0.05, lo, z0 + deep + 0.05]);
  k.box(M.gutter, [w + deep + 0.5, 0.11, 0.12], [deep / 2 + 0.05, lo + 0.08, z0 + deep + 0.14]);
  k.box(M.trim, [0.06, 0.24, sideLen + deep + 0.1], [x0 + deep + 0.05, lo, (z0 + deep + sideBack) / 2]);
  k.box(M.gutter, [0.12, 0.11, sideLen + deep + 0.1], [x0 + deep + 0.14, lo + 0.08, (z0 + deep + sideBack) / 2]);
  // Painted floor boards on a low fieldstone edge.
  k.box(M.porchFloor, [w + 0.2, 0.08, deep], [0, 0.04, z0 + deep / 2]);
  k.box(M.porchFloor, [deep, 0.08, sideLen + deep], [x0 + deep / 2, 0.04, (z0 + deep + sideBack) / 2]);
  k.box(M.stone, [w + deep + 0.3, 0.12, 0.12], [deep / 2, 0.02, z0 + deep + 0.02]);
  // Posts: base block, square shaft with a chamfer cap, and two brackets.
  const posts: V3[] = [];
  for (const x of [-(w / 2 - 0.05), -(door / 2 + 0.55), door / 2 + 0.55, w / 2 - 0.05])
    posts.push([x, 0, z0 + deep - 0.1]);
  posts.push([x0 + deep - 0.1, 0, z0 + deep - 0.1]);
  posts.push([x0 + deep - 0.1, 0, (z0 + sideBack) / 2]);
  posts.push([x0 + deep - 0.1, 0, sideBack + 0.15]);
  for (const [x, , z] of posts) {
    k.solid([0.26, lo, 0.26], [x, lo / 2, z]);
    k.box(M.trim, [0.26, 0.24, 0.26], [x, 0.2, z]);
    k.box(M.trim, [0.15, lo - 0.45, 0.15], [x, 0.32 + (lo - 0.45) / 2, z]);
    k.box(M.trim, [0.22, 0.12, 0.22], [x, lo - 0.18, z]);
    // Curved-look brackets: a short brace each way along the beam line.
    const along: number[] = Math.abs(z - (z0 + deep - 0.1)) < 0.01 ? [Math.PI / 2, -Math.PI / 2] : [];
    if (x > x0) along.push(0, Math.PI);
    for (const r of along)
      k.at([x, 0, z], r, () => {
        k.beam(M.trim, [0, lo - 0.5, 0.07], [0, lo - 0.12, 0.42], 0.06, 0.05);
        k.box(M.trim, [0.05, 0.06, 0.36], [0, lo - 0.15, 0.25]);
      });
  }
  // Railings with square balusters between posts, open at the steps.
  const rail = (a: V3, c: V3) => {
    const len = Math.hypot(c[0] - a[0], c[2] - a[2]);
    const yaw = Math.atan2(c[0] - a[0], c[2] - a[2]);
    k.at([(a[0] + c[0]) / 2, 0, (a[2] + c[2]) / 2], yaw, () => {
      k.solid([0.14, 1.0, len], [0, 0.5, 0]);
      k.box(M.trim, [0.1, 0.06, len - 0.16], [0, 0.95, 0]);
      k.box(M.trim, [0.07, 0.05, len - 0.16], [0, 0.18, 0]);
      for (let t = -len / 2 + 0.16; t < len / 2 - 0.1; t += 0.13) k.box(M.trim, [0.04, 0.74, 0.04], [0, 0.56, t]);
    });
  };
  rail(posts[0], posts[1]);
  rail(posts[2], posts[3]);
  rail(posts[3], posts[4]);
  rail(posts[4], posts[5]);
  rail(posts[5], posts[6]);
  // Two rockers by the door and a porch swing on the side run.
  for (const s of [-1, 1]) {
    k.at([s * 3.2, 0, z0 + 0.8], s * 0.3, () => {
      k.solid([0.56, 1.0, 0.56], [0, 0.5, 0]);
      for (const e of [-1, 1]) k.raw("lumber|#5a4632", new THREE.TorusGeometry(0.5, 0.025, 4, 16, Math.PI * 0.35).rotateY(Math.PI / 2).rotateX(Math.PI / 2 + 0.5), [e * 0.24, 0.52, 0.0]);
      k.box("lumber|#5a4632", [0.5, 0.04, 0.46], [0, 0.45, 0]);
      k.box("lumber|#5a4632", [0.5, 0.6, 0.04], [0, 0.82, -0.24], { rot: [-0.2, 0, 0] });
      for (const e of [-1, 1]) for (const f of [-1, 1]) k.box("lumber|#5a4632", [0.04, 0.42, 0.04], [e * 0.22, 0.26, f * 0.18]);
    });
  }
  const swingZ = (z0 + sideBack) / 2 - 0.5;
  k.solid([0.6, 1.0, 1.5], [x0 + deep / 2, 0.5, swingZ]);
  k.box("lumber|#e9e6dc", [0.55, 0.05, 1.5], [x0 + deep / 2, 0.5, swingZ]);
  k.box("lumber|#e9e6dc", [0.05, 0.5, 1.5], [x0 + deep / 2 - 0.25, 0.78, swingZ]);
  for (const z of [-0.7, 0.7]) k.pipe(M.galv, [x0 + deep / 2, 0.5, swingZ + z], [x0 + deep / 2, lo - 0.02, swingZ + z], 0.008, 4);
}

/**
 * The trophy lodge: a log hunting lodge with saddle-notched corners, a
 * fieldstone chimney, a green metal roof and a timber front porch.
 */
function lodge(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    door = doorOf(b),
    roof = l.roof ?? M.galvalume,
    trim = "lumber|#6b4e34";
  walls(k, b, l.wall, false);
  frontFoundation(k, b, 0.45, M.stone);
  for (const s of [-1, 1]) k.box(M.stone, [0.06, 0.45, d + 2 * FACE], [s * (w / 2 + FACE + 0.02), 0.17, 0]);
  // Saddle-notched corners: log ends sticking out both ways at every course.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (let y = 0.55; y < h; y += 0.25) {
        const alt = Math.round(y / 0.25) % 2 === 0;
        const g = new THREE.CylinderGeometry(0.13, 0.13, 0.55, 8).rotateZ(Math.PI / 2);
        if (alt) g.rotateY(Math.PI / 2);
        k.raw("bark|#c9b296", g, [
          sx * (w / 2 + (alt ? 0.08 : 0.3)),
          y,
          sz * (d / 2 + (alt ? 0.3 : 0.08)),
        ]);
      }
  const rise = (w / 2) * (10 / 12);
  gableEnds(k, l.wall, w, d, h, rise);
  const { ridgeY } = gableRoof(k, { w, d, eave: h, rise, roof, side: 0.7, end: 0.6, fascia: trim, gutters: false });
  // Exposed purlin ends under the gable overhangs.
  for (const z of [-1, 1])
    for (const f of [0.3, 0.62])
      for (const s of [-1, 1])
        k.box(trim, [0.16, 0.2, 0.7], [s * (w / 2) * (1 - f), h + rise * f - 0.15, z * (d / 2 + 0.35)]);
  const face = FACE;
  k.at([0, 0, d / 2 + face], 0, () => {
    for (const s of [-1, 1]) houseWindow(k, s * (door / 2 + (w - door) / 4), 1.85, { w: 1.1, h: 1.5, trim });
    // Big gable window wall over the porch, like real lodges.
    for (const x of [-1.1, 0, 1.1]) houseWindow(k, x, h + 1.0, { w: 0.9, h: 1.1, trim });
    doorway(k, door, 3, T + 2 * SKIN, { casing: trim });
    k.box("lumber|#8a6a4c", [0.9, 0.5, 0.04], [0, h + 2.3, 0.05]);
  });
  for (const s of [-1, 1])
    k.at([s * (w / 2 + face), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, z, 1.85, { w: 1.0, h: 1.3, trim });
    });
  k.at([0, 0, -d / 2 - face], Math.PI, () => {
    for (const x of [-w / 3, w / 3]) houseWindow(k, x, 1.85, { w: 1.0, h: 1.3, trim });
  });
  // Fieldstone chimney on the west gable, tapering above the eave.
  const cx = -(w / 2 + face + 0.55),
    cz = -d * 0.12,
    top = ridgeY + 1.0;
  k.solid([1.2, h, 1.8], [cx, h / 2, cz]);
  k.box(M.stone, [1.2, h, 1.8], [cx, h / 2, cz]);
  k.box(M.stone, [0.85, top - h + 0.2, 1.1], [cx + 0.1, h + (top - h) / 2, cz]);
  k.box(M.stone, [1.0, 0.2, 1.25], [cx + 0.1, top, cz]);
  k.box("ribSteel|#2e3236", [0.7, 0.05, 0.9], [cx + 0.1, top + 0.3, cz]);
  for (const s of [-1, 1]) k.box(M.darkTrim, [0.04, 0.3, 0.04], [cx + 0.1 + s * 0.3, top + 0.15, cz]);
  // Timber porch under the canopy collider: log posts and a shed roof.
  const z0 = d / 2 + face,
    deep = 1.2;
  k.box(roof, [w + 0.5, 0.08, deep + 0.3], [0, 3.22, z0 + deep / 2 + 0.05], { rot: [0.22, 0, 0], localUV: true, swap: true });
  k.box("lumber|#9a7a58", [w + 0.3, 0.03, deep], [0, 3.04, z0 + deep / 2]);
  k.box(trim, [w + 0.5, 0.24, 0.08], [0, 3.0, z0 + deep + 0.05]);
  k.box("lumber|#8d6d4e", [w + 0.3, 0.1, deep + 0.3], [0, 0.05, z0 + deep / 2]);
  for (const x of [-(w / 2 - 0.1), -(door / 2 + 0.55), door / 2 + 0.55, w / 2 - 0.1]) {
    k.solid([0.3, 3.0, 0.3], [x, 1.5, z0 + deep - 0.1]);
    k.cylinder("bark|#c9b296", 0.12, 0.14, 2.95, [x, 1.5, z0 + deep - 0.1], 10);
    for (const s of [-1, 1]) k.beam(trim, [x, 2.5, z0 + deep - 0.1], [x + s * 0.5, 2.98, z0 + deep - 0.1], 0.08);
  }
  // Antler mount over the doors, and lanterns.
  k.at([0, 3.55, z0 + 0.05], 0, () => {
    k.box("lumber|#5a4030", [0.5, 0.35, 0.05], [0, 0, 0]);
    for (const s of [-1, 1]) {
      k.pipe("paint|#e8dcc4|0.7", [s * 0.05, 0.05, 0.05], [s * 0.4, 0.45, 0.1], 0.025, 5);
      k.pipe("paint|#e8dcc4|0.7", [s * 0.25, 0.25, 0.08], [s * 0.2, 0.55, 0.1], 0.02, 5);
    }
  });
  for (const s of [-1, 1]) k.box(M.lamp, [0.14, 0.22, 0.14], [s * (door / 2 + 0.35), 2.3, z0 + 0.12]);
  for (let i = 0; i < 4; i++)
    k.box(M.stone, [1.0, 0.05, 0.7], [0, 0.025, d / 2 + 2.0 + i * 0.95]);
}

// ---------------------------------------------------------------------------
// THE BARN
// ---------------------------------------------------------------------------

/**
 * A red gambrel barn the way they stand all over the Midwest: rough-sawn
 * board siding painted barn red with white trim, lower roof slopes at 60
 * degrees and upper slopes at 30, galvanized steel roofing, a hay hood,
 * Z-braced sliding doors on a track, a stone foundation and a cupola.
 */
function barn(k: Kit, b: HubShell, l: Look) {
  const { width: w, depth: d, height: h } = b,
    door = doorOf(b);
  walls(k, b, l.wall, false);
  frontFoundation(k, b, 0.45, M.stone);
  for (const s of [-1, 1]) k.box(M.stone, [0.06, 0.45, d + 2 * FACE], [s * (w / 2 + FACE + 0.02), 0.17, 0]);
  cornerBoards(k, w + 0.06, d + 0.06, h);
  // Gambrel: 60 degree lower slope to the break, 30 degree upper slope.
  const half = w / 2,
    breakX = half * 0.6,
    breakY = h + (half - breakX) * Math.tan(Math.PI / 3),
    ridgeY = breakY + breakX * Math.tan(Math.PI / 6),
    eaveOut = 0.45,
    end = 0.5,
    long = d + end * 2,
    t = 0.12;
  const lowAngle = Math.atan2(breakY - h, half - breakX);
  const lowRun = half - breakX + eaveOut * Math.cos(lowAngle);
  const lowEdgeY = h - eaveOut * Math.sin(lowAngle);
  const upAngle = Math.atan2(ridgeY - breakY, breakX);
  const roof = l.roof ?? M.galvalume;
  for (const s of [-1, 1]) {
    const lowLen = Math.hypot(lowRun, breakY - lowEdgeY);
    k.box(roof, [lowLen + 0.08, t, long], [
      s * ((breakX + half + eaveOut * Math.cos(lowAngle)) / 2) + s * Math.sin(lowAngle) * (t / 2),
      (breakY + lowEdgeY) / 2 + Math.cos(lowAngle) * (t / 2),
      0,
    ], { rot: [0, 0, -s * lowAngle], localUV: true, swap: true });
    const upLen = Math.hypot(breakX, ridgeY - breakY);
    k.box(roof, [upLen + 0.1, t, long], [
      s * (breakX / 2) + s * Math.sin(upAngle) * (t / 2),
      (ridgeY + breakY) / 2 + Math.cos(upAngle) * (t / 2),
      0,
    ], { rot: [0, 0, -s * upAngle], localUV: true, swap: true });
    // White trim on both gambrel rakes, front and back.
    for (const z of [-long / 2 - 0.02, long / 2 + 0.02]) {
      k.box(M.trim, [lowLen + 0.08, 0.24, 0.05], [s * ((breakX + half + eaveOut) / 2), (breakY + lowEdgeY) / 2 - 0.02, z], { rot: [0, 0, -s * lowAngle] });
      k.box(M.trim, [upLen + 0.1, 0.24, 0.05], [s * (breakX / 2), (ridgeY + breakY) / 2 - 0.02, z], { rot: [0, 0, -s * upAngle] });
    }
    k.box(M.trim, [0.05, 0.24, long], [s * (half + eaveOut * Math.cos(lowAngle) + 0.02), lowEdgeY - 0.05, 0]);
    // Soffit under the eave back to the wall.
    k.box(M.trim, [eaveOut, 0.025, long], [s * (half + eaveOut / 2), lowEdgeY - 0.14, 0]);
  }
  k.box(roof, [0.42, 0.1, long], [0, ridgeY + t, 0], { localUV: true, swap: true });
  for (const z of [-d / 2 - T / 2, d / 2 - T / 2])
    k.prism(l.wall, [
      [-half - T / 2, h],
      [half + T / 2, h],
      [breakX + 0.12, breakY + 0.05],
      [0, ridgeY + 0.05],
      [-breakX - 0.12, breakY + 0.05],
    ], T + 2 * SKIN, z - SKIN);
  const face = d / 2 + FACE;
  k.at([0, 0, face], 0, () => {
    // Cased opening, a sliding-door track and both leaves pushed aside.
    k.box(M.trim, [door + 0.4, 0.22, 0.06], [0, 3.11, 0.03]);
    for (const s of [-1, 1]) k.box(M.trim, [0.2, 3, 0.06], [s * (door / 2 + 0.1), 1.5, 0.03]);
    k.box(M.darkTrim, [w - 0.2, 0.12, 0.1], [0, 3.36, 0.14]);
    for (const s of [-1, 1]) {
      const lx = s * (door / 2 + 1.35);
      k.box(l.wall, [2.6, 3.05, 0.07], [lx, 1.6, 0.12]);
      k.box(M.trim, [2.6, 0.16, 0.04], [lx, 3.05, 0.17]);
      k.box(M.trim, [2.6, 0.16, 0.04], [lx, 0.16, 0.17]);
      for (const e of [-1, 1]) k.box(M.trim, [0.16, 3.05, 0.04], [lx + e * 1.22, 1.6, 0.17]);
      k.box(M.trim, [2.3, 0.14, 0.04], [lx, 1.6, 0.17]);
      // Z-brace in each half.
      for (const [y0, y1] of [[0.24, 1.53], [1.67, 2.97]]) {
        const diag = Math.hypot(2.3, y1 - y0),
          ang = Math.atan2(y1 - y0, 2.3);
        k.box(M.trim, [diag, 0.13, 0.035], [lx, (y0 + y1) / 2, 0.19], { rot: [0, 0, s * ang] });
      }
      for (const r of [-0.9, 0.9]) {
        k.box(M.darkTrim, [0.14, 0.14, 0.12], [lx + r, 3.25, 0.18]);
        k.cylinder(M.darkTrim, 0.07, 0.07, 0.05, [lx + r, 3.2, 0.24], 10);
      }
      k.box(M.darkTrim, [0.04, 0.4, 0.06], [lx - s * 1.0, 1.4, 0.22]);
    }
    // Hayloft door with an X, and the hay hood with its pulley beam above.
    const ly = h + 1.6;
    k.box(l.wall, [2, 1.8, 0.05], [0, ly, 0.03]);
    k.box(M.trim, [2.2, 0.14, 0.05], [0, ly + 0.95, 0.06]);
    k.box(M.trim, [2.2, 0.14, 0.05], [0, ly - 0.95, 0.06]);
    for (const e of [-1, 1]) k.box(M.trim, [0.14, 1.9, 0.05], [e * 1.03, ly, 0.06]);
    const diag = Math.hypot(1.9, 1.7),
      ang = Math.atan2(1.7, 1.9);
    for (const e of [-1, 1]) k.box(M.trim, [diag, 0.12, 0.04], [0, ly, 0.08], { rot: [0, 0, e * ang] });
    // Hay hood: a little gabled roof sticking out over the loft.
    const hoodY = ridgeY - 0.25;
    k.at([0, 0, 0.6], 0, () => {
      for (const s of [-1, 1])
        k.box(roof, [0.85, 0.05, 1.4], [s * 0.36, hoodY - 0.2, 0], { rot: [0, 0, -s * 0.55], localUV: true, swap: true });
      k.prism(l.wall, [[-0.7, hoodY - 0.62], [0.7, hoodY - 0.62], [0, hoodY - 0.08]], 0.05, 0.62);
      k.box(M.trim, [0.9, 0.08, 0.05], [-0.36, hoodY - 0.36, 0.7], { rot: [0, 0, 0.6] });
      k.box(M.trim, [0.9, 0.08, 0.05], [0.36, hoodY - 0.36, 0.7], { rot: [0, 0, -0.6] });
    });
    k.box(M.lumber, [0.16, 0.2, 1.4], [0, hoodY - 0.7, 0.6]);
    k.pipe(M.darkTrim, [0, hoodY - 0.8, 1.2], [0, hoodY - 1.5, 1.2], 0.012, 4);
    gooseneck(k, [0, 3.7, 0]);
    // A painted barn quilt square on the gable.
    k.at([0, breakY + 0.5, 0.05], 0, () => {
      k.box(M.trim, [1.3, 1.3, 0.04], [0, 0, 0], { rot: [0, 0, Math.PI / 4] });
      k.box("paint|#2f4a66|0.8", [0.9, 0.9, 0.05], [0, 0, 0.005], { rot: [0, 0, Math.PI / 4] });
      k.box("paint|#e7c74c|0.8", [0.5, 0.5, 0.055], [0, 0, 0.01], { rot: [0, 0, Math.PI / 4] });
    });
  });
  // Four-light barn windows down both long walls, with white trim.
  for (const s of [-1, 1])
    k.at([s * (w / 2 + FACE), 0, 0], (s * Math.PI) / 2, () => {
      for (const z of [-d / 4, d / 4]) houseWindow(k, z, 2.3, { w: 1.0, h: 1.0, room: false });
    });
  // Cupola on the ridge with louvers, a little roof and a weathervane.
  const cy = ridgeY + 0.1;
  k.box(l.wall, [1.1, 1.0, 1.1], [0, cy + 0.5, 0]);
  for (const r of [0, Math.PI / 2, Math.PI, -Math.PI / 2])
    k.at([0, cy + 0.5, 0], r, () => {
      k.box(M.trim, [0.8, 0.7, 0.03], [0, 0, 0.56]);
      for (let i = 0; i < 6; i++) k.box(M.trim, [0.66, 0.03, 0.08], [0, -0.26 + i * 0.105, 0.58], { rot: [-0.5, 0, 0] });
    });
  k.raw(roof, new THREE.ConeGeometry(1.05, 0.6, 4, 1).rotateY(Math.PI / 4), [0, cy + 1.3, 0]);
  k.pipe(M.darkTrim, [0, cy + 1.55, 0], [0, cy + 2.4, 0], 0.02, 6);
  k.box(M.darkTrim, [0.7, 0.03, 0.03], [0, cy + 2.05, 0]);
  k.box(M.darkTrim, [0.03, 0.03, 0.7], [0, cy + 2.05, 0]);
  k.box(M.darkTrim, [0.55, 0.22, 0.02], [0.12, cy + 2.27, 0]);
  canopy(k, b, roof, false);
  k.box(M.concrete, [door + 2, 0.08, 3], [0, 0.04, d / 2 + 1.4]);
  // Lightning rods along the ridge, as on old barns.
  for (const z of [-d / 2 + 0.5, d / 2 - 0.5]) {
    k.pipe(M.galv, [0, ridgeY + 0.15, z], [0, ridgeY + 1.1, z], 0.012, 4);
    k.raw("paint|#5c7f9e|0.2|0.3", new THREE.SphereGeometry(0.07, 8, 6), [0, ridgeY + 0.6, z]);
  }
}

/** Height the visible building mass reaches above its walls (roof solids). */
function roofTop(b: HubShell, l: Look) {
  const h = b.height,
    w = b.width;
  switch (l.style) {
    case "farmhouse":
      return 6.4 + 3.9 * 0.5;
    case "main":
      return h + 3.7;
    case "barn": {
      const breakY = h + w * 0.2 * Math.tan(Math.PI / 3);
      return breakY + w * 0.15 * Math.tan(Math.PI / 6);
    }
    case "lodge":
      return h + (w / 2) * (10 / 12) * 0.5;
    case "rustic":
      return h + 1.6;
    case "showroom":
      return h + 0.9;
    case "gable":
      return h + (w / 2) * (8 / 12) * 0.5;
    default:
      return h + (w / 2) * (4 / 12) * 0.5;
  }
}

/** Where the name sign hangs: the band over the storefront, or for the
 * farmhouse the narrow band between the porch roof and the upstairs windows. */
export function signPlacement(b: HubShell) {
  if (look(b).style === "farmhouse") return { y: 3.82, height: 0.46, width: b.width - 4.6 };
  return { y: b.height - 0.58, height: 0.92, width: b.width - 0.7 };
}

function build(k: Kit, b: HubShell) {
  const l = look(b);
  // The roof and any upper story are solid too, above the wall colliders.
  const top = roofTop(b, l);
  k.solid([b.width + 0.5, top - b.height, b.depth + 0.5], [0, (b.height + top) / 2, 0]);
  switch (l.style) {
    case "farmhouse":
      return farmhouse(k, b, l);
    case "lodge":
      return lodge(k, b, l);
    case "barn":
      return barn(k, b, l);
    case "main":
      return mainStreet(k, b, l);
    case "gable":
      return gableShop(k, b, l);
    case "rustic":
      return rustic(k, b, l);
    case "showroom":
      return showroom(k, b, l);
    case "shop":
      return shopGarage(k, b, l);
    default:
      return steelShed(k, b, l);
  }
}

let lastSolids: Solid[] = [];
/** Every hub building merged into one mesh per material, in world space. */
export function hubArchitecture(buildings: HubShell[]) {
  const k = new Kit();
  for (const b of buildings)
    k.at([b.x, HUB_FLOOR_Y, b.z] as V3, 0, () => build(k, b));
  lastSolids = k.solids();
  return k.build({ atlas: true });
}

/**
 * The solid extras beyond the wall colliders in Buildings.tsx: porch posts
 * and railings, chimneys, tanks, columns, bollards, furniture. World space.
 */
export function hubSolids(buildings: HubShell[]): Solid[] {
  hubArchitecture(buildings).forEach((p) => p.geometry.dispose());
  return lastSolids;
}

/** Sign plane offset so lettering sits proud of the siding and backer. */
export const SIGN_OFFSET = T / 2 + SKIN + 0.05;
