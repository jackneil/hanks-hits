/**
 * Bucky's travel center, built once into merged geometry per material.
 * Everything is in lot meters (lib/buckys.ts): y = 0 is the lot surface,
 * +z points out the front toward the road.
 *
 * The real thing it is modeled on: a giant tan stone-and-stucco store with a
 * red standing-seam awning and a tall entry tower, a huge gas canopy with
 * dozens of pumps out front, and banks of EV chargers under solar shades.
 *
 * Every Bucky's is built from its site (lib/buckys.ts): the layout says
 * where things stand, the theme picks the paint. The "army" theme is olive
 * drab and desert tan with woodland camo walls, camo netting over the pump
 * canopy, sandbag walls and concrete barriers (Hank: "make sure everything
 * there is like camo, and it looks like a real Army base").
 */
import * as THREE from "three";
import { Kit } from "./kit";
import { M } from "./parts";
import { huntyStatue } from "./hunty";
import { BAY, BUCKYS_SITE, type BuckysLayout, type BuckysSite, type BuckysTheme } from "../../lib/buckys";

/** The classic paint: tan stone, red trim, yellow curbs, green EV bays. */
export const B = {
  asphalt: "paint|#3a3c3f|0.95",
  stripe: "paint|#f2f2ec|0.7",
  yellow: "paint|#ffd21f|0.6",
  red: "paint|#c8102e|0.45|0.2",
  stucco: "concrete|#e3d3b0",
  stone: "brick|#d6bf94",
  roof: "paint|#5d6164|0.85",
  steel: "paint|#c9ccce|0.35|0.75",
  white: "paint|#f4f4ef|0.5",
  black: "paint|#1d1f22|0.5",
  screen: "paint|#0f2a33|0.2|0.3",
  hose: "paint|#151617|0.7",
  green: "paint|#2f9e57|0.8",
  evPost: "paint|#eef1f2|0.35|0.3",
  floor: "concrete|#dad5ca",
  shelf: "paint|#8a8f92|0.5|0.4",
  wood: "lumber|#b88a5a",
  stainless: "paint|#d4d8da|0.25|0.9",
  brown: "paint|#7a4b2a|0.8",
  goods: [
    "paint|#d63a2a|0.6",
    "paint|#f0b429|0.6",
    "paint|#2f6fd6|0.6",
    "paint|#3aa84a|0.6",
    "paint|#e86fae|0.6",
    "paint|#7a4b2a|0.7",
    "paint|#f4f1e6|0.6",
  ],
} as const;

/** Material keys that are NOT plain paint: Buckys.tsx draws these itself. */
export const CAMO_WALL = "camo|woodland";
export const CAMO_NET = "camo|net";

/** The army paint: olive drab, desert tan, woodland camo on the walls. */
const ARMY: Palette = {
  asphalt: "paint|#4a4a44|0.95",
  stripe: "paint|#e6dfc2|0.75",
  yellow: "paint|#c2a878|0.75",
  red: "paint|#4b5320|0.7",
  stucco: CAMO_WALL,
  stone: "concrete|#a89a74",
  roof: "paint|#3d4230|0.9",
  steel: "paint|#5b6146|0.6|0.4",
  white: "paint|#6b7445|0.7",
  black: "paint|#1d1f1a|0.6",
  screen: "paint|#0f2a1e|0.2|0.3",
  hose: "paint|#151617|0.7",
  green: "paint|#55662f|0.85",
  evPost: "paint|#4b5320|0.6|0.2",
  floor: "concrete|#bdb59c",
  shelf: "paint|#5b6146|0.6|0.3",
  wood: "lumber|#8b7a55",
  stainless: "paint|#9a9c90|0.35|0.7",
  brown: "paint|#7a4b2a|0.8",
  goods: [
    "paint|#4b5320|0.7",
    "paint|#c2a878|0.7",
    "paint|#6b5a3a|0.7",
    "paint|#2f3324|0.7",
    "paint|#8b8f5a|0.7",
    "paint|#a0522d|0.7",
    "paint|#d8cfae|0.7",
  ],
};
type Palette = { [K in keyof typeof B]: K extends "goods" ? readonly string[] : string };

/** Muddy's walls: tan stucco splattered with mud (drawn by Buckys.tsx). */
export const MUD_WALL = "mud|wall";
/** Muddy's paint: brown and orange, mud everywhere. */
const MUD: Palette = {
  asphalt: "paint|#3d3833|0.95",
  stripe: "paint|#e9dcc4|0.75",
  yellow: "paint|#e8892b|0.6",
  red: "paint|#e0701c|0.5|0.15",
  stucco: MUD_WALL,
  stone: "brick|#9a7b58",
  roof: "paint|#4a3524|0.85",
  steel: "paint|#b9b2a6|0.4|0.65",
  white: "paint|#efe6d6|0.55",
  black: "paint|#2a1d14|0.55",
  screen: "paint|#1d2a2e|0.2|0.3",
  hose: "paint|#151617|0.7",
  green: "paint|#2f9e57|0.8",
  evPost: "paint|#efe6d6|0.35|0.3",
  floor: "concrete|#cbbfa9",
  shelf: "paint|#7d6a55|0.55|0.3",
  wood: "lumber|#9a6a3e",
  stainless: "paint|#cfcac2|0.3|0.85",
  brown: "paint|#5a3a20|0.85",
  goods: [
    "paint|#e0701c|0.6",
    "paint|#6b4423|0.7",
    "paint|#f2c230|0.6",
    "paint|#3a8a4a|0.6",
    "paint|#2f6fd6|0.6",
    "paint|#8b5a2b|0.7",
    "paint|#f1e6d0|0.6",
  ],
};
const PALETTES: Record<BuckysTheme, Palette> = { classic: B, army: ARMY, mud: MUD };

/** The store shell, its front and the parking out front. */
function store(k: Kit, L: BuckysLayout, B: Palette) {
  const S = L.store;
  const back = S.z - S.depth / 2,
    front = S.z + S.depth / 2,
    hw = S.width / 2,
    h = S.height;
  const sx = S.width / 34,
    sy = h / 7.5;
  // Walls: stone below, stucco (or camo) above, thick enough to look solid.
  const wall = (len: number, x: number, z: number, yaw: number) =>
    k.at([x, 0, z], yaw, () => {
      k.box(B.stone, [len, 1.4, 0.45], [0, 0.7, 0]);
      k.box(B.stucco, [len, h - 1.4, 0.4], [0, 1.4 + (h - 1.4) / 2, 0]);
      k.box(B.red, [len + 0.1, 0.5, 0.5], [0, h - 0.25, 0]);
    });
  wall(S.width, 0, back, 0);
  wall(S.depth, -hw, S.z, Math.PI / 2);
  wall(S.depth, hw, S.z, Math.PI / 2);
  // The front: stone piers, a glass storefront, and the door in the middle.
  const side = hw - S.doorWidth / 2;
  for (const s of [-1, 1]) {
    const cx = s * (S.doorWidth / 2 + side / 2);
    k.box(B.stone, [side, 1.0, 0.45], [cx, 0.5, front]);
    k.box(M.shopGlass, [side - 0.4, 2.6, 0.08], [cx, 2.3, front + 0.05]);
    k.box(B.stucco, [side, h - 3.6, 0.4], [cx, 3.6 + (h - 3.6) / 2, front]);
    for (let i = 0; i <= 4; i++)
      k.box(B.black, [0.12, 2.7, 0.14], [cx - side / 2 + 0.2 + (i * (side - 0.4)) / 4, 2.3, front + 0.06]);
  }
  k.box(B.stucco, [S.doorWidth, h - 3.2, 0.4], [0, 3.2 + (h - 3.2) / 2, front]);
  k.box(B.black, [S.doorWidth + 0.3, 0.2, 0.2], [0, 3.15, front + 0.05]);
  // Entry tower with a peaked roof, the way the big stores have them.
  const tw = 9 * Math.max(sx, 0.75),
    th = 10.5 * sy;
  k.box(B.stone, [tw, th, 1.2], [0, th / 2, front + 0.4]);
  k.box(M.shopGlass, [S.doorWidth - 0.2, 3, 0.1], [0, 1.5, front + 1.05]);
  k.box(B.red, [tw + 1, 0.5, 2], [0, th + 0.1, front + 0.4]);
  // A long awning over the storefront on posts.
  k.box(B.red, [S.width + 1, 0.25, 3.2], [0, 3.6, front + 1.6], { rot: [0.12, 0, 0] });
  for (let x = -hw + 1; x <= hw - 1; x += 5.5)
    k.pipe(B.black, [x, 0, front + 3], [x, 3.45, front + 3], 0.09);
  // Flat roof, parapet cap.
  k.box(B.roof, [S.width, 0.3, S.depth], [0, h + 0.05, S.z]);
  // Inside: a polished floor and a pale ceiling.
  k.box(B.floor, [S.width - 0.8, 0.04, S.depth - 0.8], [0, 0.02, S.z]);
  k.box(M.ceiling, [S.width - 0.8, 0.06, S.depth - 0.8], [0, h - 0.6, S.z]);
  // Sidewalk along the front.
  k.box(M.concrete, [S.width + 2, 0.16, 4.6], [0, 0.08, front + 2.3]);
}

/** Where the store's fittings stand, scaled to its size (also the colliders). */
export function storeFittings(L: BuckysLayout) {
  const S = L.store;
  const sx = S.width / 34,
    sz = S.depth / 20;
  const back = S.z - S.depth / 2,
    front = S.z + S.depth / 2;
  return {
    /** Gondola shelves running front to back. */
    shelves: [-13, -9.5, -6, 6, 9.5, 13].map((x) => ({ x: x * sx, z: S.z - 1.5 * sz, len: 9 * sz })),
    /** The jerky wall counter along the back. */
    jerky: { x: -6 * sx, z: back + 1.0, len: 14 * sx },
    /** The brisket carving island. */
    brisket: { x: 7 * sx, z: back + 3.2 * sz, len: 6 * sx },
    /** Drink coolers down the right wall. */
    coolers: { x: S.width / 2 - 0.7, z: S.z - 2 * sz, len: 8 * sz },
    /** Checkout counters by the door. */
    tills: [-5, -9].map((x) => ({ x: x * sx, z: front - 2.4 })),
    /** The plush table. */
    plush: { x: 3 * sx, z: front - 3.2 },
  };
}

/** The classic store's shelves (kept for older callers). */
export const STORE_SHELVES = storeFittings(BUCKYS_SITE.layout).shelves;

/** The aisles: shelves, the jerky wall, the brisket station, coolers, tills. */
function inside(k: Kit, L: BuckysLayout, B: Palette) {
  const S = L.store;
  const f = storeFittings(L);
  const back = S.z - S.depth / 2;
  let n = 0;
  // Gondola shelving running front to back, stocked with colorful goods.
  for (const sh of f.shelves) {
    k.box(B.shelf, [0.9, 0.12, sh.len], [sh.x, 0.06, sh.z]);
    k.box(B.shelf, [0.08, 1.8, sh.len], [sh.x, 0.9, sh.z]);
    const items = Math.max(4, Math.floor((sh.len - 0.5) / 0.74));
    for (const y of [0.35, 0.9, 1.45])
      for (const s of [-1, 1]) {
        k.box(B.shelf, [0.42, 0.04, sh.len], [sh.x + s * 0.25, y, sh.z]);
        for (let i = 0; i < items; i++) {
          const g = B.goods[(n++ * 7 + i) % B.goods.length];
          const hgt = 0.18 + ((n + i) % 3) * 0.06;
          k.box(g, [0.3, hgt, 0.55], [sh.x + s * 0.27, y + 0.02 + hgt / 2, sh.z - sh.len / 2 + 0.4 + i * 0.74]);
        }
      }
  }
  // The jerky wall: a long glass-front counter along the back wall.
  const j = f.jerky;
  k.box(B.wood, [j.len, 1.0, 1.0], [j.x, 0.5, j.z]);
  k.box(B.stainless, [j.len + 0.2, 0.06, 1.1], [j.x, 1.03, j.z]);
  k.box(M.shopGlass, [j.len, 0.5, 0.05], [j.x, 1.3, j.z + 0.5]);
  const strips = Math.floor(j.len / 0.7);
  for (let i = 0; i < strips; i++)
    k.box(i % 2 ? B.brown : "paint|#8a3b22|0.7", [0.55, 0.12, 0.6], [j.x - j.len / 2 + 0.4 + i * 0.7, 1.12, j.z]);
  k.box(B.red, [j.len, 0.8, 0.1], [j.x, Math.min(3.4, S.height - 1.6), back + 0.3]);
  // The brisket carving station: a stainless island with cutting boards.
  const br = f.brisket;
  k.box(B.stainless, [br.len, 1.0, 2.2], [br.x, 0.5, br.z]);
  for (const dx of [-2, 0, 2]) k.box(B.wood, [1.4, 0.05, 0.9], [br.x + dx * (br.len / 6), 1.03, br.z]);
  k.box(B.red, [br.len, 0.6, 0.1], [br.x, Math.min(3.0, S.height - 1.8), back + 0.3]);
  // Drink coolers with glass doors down the right wall.
  const c = f.coolers;
  k.box(B.black, [0.9, 2.3, c.len], [c.x, 1.15, c.z]);
  k.box(M.shopGlass, [0.06, 2.0, c.len - 0.4], [c.x - 0.47, 1.2, c.z]);
  for (let i = 0; i < 8; i++)
    k.box(B.goods[i % B.goods.length], [0.4, 0.3, 0.8], [c.x, 0.6 + (i % 4) * 0.45, c.z - c.len * 0.42 + Math.floor(i / 4) * c.len * 0.44]);
  // Checkout counters by the front door, with registers.
  for (const t of f.tills) {
    k.box(B.wood, [3, 1.0, 0.9], [t.x, 0.5, t.z]);
    k.box(B.stainless, [3.1, 0.05, 1.0], [t.x, 1.02, t.z]);
    k.box(B.black, [0.4, 0.3, 0.35], [t.x, 1.2, t.z]);
  }
  // A mountain of beaver plushes on a round table.
  const pl = f.plush;
  k.cylinder(B.wood, 1.1, 1.1, 0.8, [pl.x, 0.4, pl.z], 24);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    k.raw(B.brown, new THREE.SphereGeometry(0.22, 10, 8), [pl.x + Math.cos(a) * 0.6, 1.0 + (i % 2) * 0.15, pl.z + Math.sin(a) * 0.6]);
  }
  k.raw(B.brown, new THREE.SphereGeometry(0.3, 12, 10), [pl.x, 1.3, pl.z]);
}

/** The gas side: canopy, islands, dispensers, hoses, lane paint. */
function gasSide(k: Kit, L: BuckysLayout, B: Palette, army: boolean) {
  const G = L.gas;
  const cx = (G.minX + G.maxX) / 2,
    cz = (G.minZ + G.maxZ) / 2,
    w = G.maxX - G.minX,
    d = G.maxZ - G.minZ;
  // The canopy: a pale underside and a deep fascia band.
  k.box(B.white, [w, 0.25, d], [cx, G.height, cz]);
  k.box(B.roof, [w - 0.4, 0.4, d - 0.4], [cx, G.height + 0.33, cz]);
  for (const [len, x, z, yaw] of [
    [w, cx, G.maxZ, 0],
    [w, cx, G.minZ, 0],
    [d, G.minX, cz, Math.PI / 2],
    [d, G.maxX, cz, Math.PI / 2],
  ] as const)
    k.at([x, 0, z], yaw, () => {
      k.box(B.red, [len + 0.3, 0.7, 0.3], [0, G.height + 0.55, 0]);
      k.box(B.yellow, [len + 0.32, 0.22, 0.32], [0, G.height + 0.1, 0]);
    });
  if (army) camoNet(k, cx, cz, w, d, G.height + 0.95);
  for (const ix of L.pumpIslandX) {
    const iz = (L.pumpZ[0] + L.pumpZ[1]) / 2;
    // The island curb, with capped bollards at each end.
    k.box(M.concrete, [L.island.width, 0.22, L.island.length], [ix, 0.11, iz]);
    for (const s of [-1, 1]) {
      k.cylinder(B.yellow, 0.14, 0.14, 1.1, [ix, 0.55, iz + s * (L.island.length / 2 - 0.3)], 12);
    }
    // A steel column holds the canopy up between the two pumps.
    k.box(B.steel, [0.45, G.height, 0.45], [ix, G.height / 2, iz]);
    for (const pz of L.pumpZ) {
      // The dispenser: a tall cabinet with a screen and a price on each side.
      k.box(B.white, [0.62, 1.95, 1.15], [ix, 0.22 + 0.975, pz]);
      k.box(B.red, [0.64, 0.3, 1.17], [ix, 2.05, pz]);
      k.box(B.yellow, [0.645, 0.08, 1.175], [ix, 1.86, pz]);
      k.box(B.black, [0.66, 0.2, 1.19], [ix, 0.3, pz]);
      for (const s of [-1, 1]) {
        k.box(B.screen, [0.03, 0.3, 0.42], [ix + s * 0.32, 1.45, pz - 0.18]);
        k.box(B.black, [0.03, 0.22, 0.3], [ix + s * 0.32, 1.05, pz + 0.25]);
        // Three grade buttons and a holstered nozzle with its hose.
        for (let b = 0; b < 3; b++)
          k.box(b === 2 ? B.green : B.yellow, [0.03, 0.06, 0.1], [ix + s * 0.33, 1.22, pz - 0.32 + b * 0.14]);
        k.box(B.hose, [0.12, 0.28, 0.08], [ix + s * 0.36, 1.1, pz + 0.48]);
        const top: [number, number, number] = [ix + s * 0.33, 1.75, pz + 0.48];
        const loop: [number, number, number] = [ix + s * 0.55, 0.45, pz + 0.6];
        const end: [number, number, number] = [ix + s * 0.42, 1.0, pz + 0.48];
        k.pipe(B.hose, top, loop, 0.025, 6);
        k.pipe(B.hose, loop, end, 0.025, 6);
      }
    }
  }
  // Lane paint: white lines between the islands, arrows down each lane.
  const lanes = [G.minX + 1, ...L.pumpIslandX.map((x) => x + 3.5)];
  for (const lx of lanes) k.box(B.stripe, [0.15, 0.012, d - 2], [lx, 0.065, cz]);
  for (const ix of L.pumpIslandX)
    for (const s of [-1, 1]) {
      const ax = ix + s * 1.9;
      k.box(B.stripe, [0.18, 0.012, 2.2], [ax, 0.066, G.maxZ - 2.5]);
      k.raw(B.stripe, new THREE.ConeGeometry(0.5, 0.9, 3).rotateX(-Math.PI / 2).rotateY(Math.PI).scale(1, 0.02, 1), [ax, 0.066, G.maxZ - 4]);
    }
}

/**
 * Camo netting draped over a roof the way the army hides things from the air:
 * held up on short poles, sagging between them, lumpy with leaf scrim, and
 * hanging well down past every edge so you see it from the lot.
 */
function camoNet(k: Kit, cx: number, cz: number, w: number, d: number, y: number) {
  const over = 2.6;
  // Net poles standing up from the roof, in a grid about 6 m apart.
  const nx = Math.max(2, Math.round(w / 6)),
    nz = Math.max(2, Math.round(d / 6));
  const poles: [number, number][] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++)
      poles.push([-w / 2 + (w * (i + 0.5)) / nx, -d / 2 + (d * (j + 0.5)) / nz]);
  for (const [px, pz] of poles)
    k.pipe("paint|#3d4230|0.8", [cx + px, y - 0.5, cz + pz], [cx + px, y + 1.05, cz + pz], 0.05, 6);
  const g = new THREE.PlaneGeometry(w + over * 2, d + over * 2, 48, 48).rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      z = pos.getZ(i);
    // Peaks on the poles, sagging in between.
    let lift = 0;
    for (const [px, pz] of poles) {
      const dd = (x - px) ** 2 + (z - pz) ** 2;
      lift = Math.max(lift, Math.exp(-dd / 4.5));
    }
    const lump = 0.12 * Math.sin(x * 1.7) * Math.cos(z * 1.3) + 0.08 * Math.sin(x * 0.5 + z * 0.9);
    // Past the roof edge it hangs down like a curtain.
    const ex = Math.max(0, Math.abs(x) - w / 2),
      ez = Math.max(0, Math.abs(z) - d / 2);
    const out = Math.max(ex, ez);
    pos.setY(i, 0.15 + lift * 0.9 + lump - out * 0.8 - out * out * 0.12);
  }
  g.computeVertexNormals();
  k.raw(CAMO_NET, g, [cx, y - 0.3, cz]);
}

/** The EV side: charger posts with cables, painted bays, solar shade roofs. */
function evSide(k: Kit, L: BuckysLayout, B: Palette) {
  for (const c of L.chargers) {
    const bayZ = c.z + c.facing * (0.4 + BAY.depth / 2);
    // Painted bay with white side lines and a charging bolt.
    k.box(B.green, [BAY.width - 0.2, 0.012, BAY.depth], [c.x, 0.065, bayZ]);
    for (const s of [-1, 1])
      k.box(B.stripe, [0.12, 0.014, BAY.depth], [c.x + s * (BAY.width / 2), 0.066, bayZ]);
    k.raw(B.stripe, new THREE.ConeGeometry(0.35, 1.1, 3).scale(1, 1, 0.02).rotateX(-Math.PI / 2), [c.x, 0.07, bayZ]);
    // The charger: a slim post on a concrete pad, a screen facing the bay.
    k.box(M.concrete, [0.9, 0.18, 0.7], [c.x, 0.09, c.z]);
    k.box(B.evPost, [0.42, 1.85, 0.32], [c.x, 0.18 + 0.925, c.z]);
    k.box(B.green, [0.44, 0.12, 0.34], [c.x, 1.95, c.z]);
    k.box(B.screen, [0.3, 0.38, 0.02], [c.x, 1.5, c.z + c.facing * 0.17]);
    k.box(B.black, [0.12, 0.2, 0.1], [c.x + 0.12, 1.08, c.z + c.facing * 0.2]);
    // The cable hangs in a loop from the post to the holstered plug.
    const top: [number, number, number] = [c.x - 0.15, 1.6, c.z + c.facing * 0.17];
    const low: [number, number, number] = [c.x - 0.35, 0.4, c.z + c.facing * 0.45];
    const plug: [number, number, number] = [c.x + 0.12, 1.08, c.z + c.facing * 0.25];
    k.pipe(B.hose, top, low, 0.03, 6);
    k.pipe(B.hose, low, plug, 0.03, 6);
    // Concrete wheel stop at the head of the bay.
    k.box(M.concrete, [1.8, 0.14, 0.2], [c.x, 0.07, c.z + c.facing * 1.0]);
  }
  // A shade roof over each row of chargers, on steel posts.
  for (const rowZ of L.chargerRows) {
    const facing = rowZ < (L.ev.minZ + L.ev.maxZ) / 2 ? 1 : -1;
    const cz = rowZ + facing * 2.4;
    const w = L.ev.maxX - L.ev.minX;
    const cx = (L.ev.minX + L.ev.maxX) / 2;
    k.box(B === ARMY ? CAMO_WALL : "paint|#1b2a44|0.25|0.6", [w, 0.12, 6.4], [cx, 4.2, cz], { rot: [facing * 0.08, 0, 0] });
    k.box(B.steel, [w, 0.25, 0.25], [cx, 4.0, cz]);
    for (let x = L.ev.minX + 1; x <= L.ev.maxX - 1; x += 6.4)
      k.box(B.steel, [0.3, 4.0, 0.3], [x, 2.0, rowZ - facing * 0.6]);
  }
}

/** The big sign pole by the road (the round face is a separate textured mesh). */
function signPole(k: Kit, L: BuckysLayout, B: Palette) {
  const { x, z, height, radius } = L.sign;
  for (const s of [-1, 1]) k.box(B.steel, [0.6, height - radius, 0.6], [x + s * 1.2, (height - radius) / 2, z]);
  k.box(B.steel, [3.2, 0.4, 0.5], [x, height - radius * 2 - 1.6, z]);
  // The price board under the round sign.
  k.box(B.black, [5.2, 3.0, 0.4], [x, height - radius * 2 - 3.3, z]);
  k.box(M.concrete, [3.6, 0.8, 1.6], [x, 0.4, z]);
}

/** Bucky the beaver, a cartoon statue by the front door (our own design). */
function beaverStatue(k: Kit, x: number, z: number, army: boolean) {
  const fur = army ? "paint|#8a6a3e|0.8" : B.brown;
  k.cylinder(M.concrete, 1.0, 1.1, 0.5, [x, 0.25, z], 24);
  const body = new THREE.SphereGeometry(0.75, 20, 14).scale(1, 1.35, 0.9);
  k.raw(army ? CAMO_WALL : fur, body, [x, 1.5, z]);
  k.raw("paint|#e8cfa6|0.8", new THREE.SphereGeometry(0.5, 16, 12).scale(1, 1.2, 0.5), [x, 1.45, z + 0.45]);
  k.raw(fur, new THREE.SphereGeometry(0.55, 18, 14), [x, 2.75, z + 0.05]);
  for (const s of [-1, 1]) {
    k.raw(fur, new THREE.SphereGeometry(0.16, 10, 8), [x + s * 0.42, 3.18, z]);
    k.raw("paint|#ffffff|0.4", new THREE.SphereGeometry(0.12, 10, 8), [x + s * 0.2, 2.92, z + 0.46]);
    k.raw(B.black, new THREE.SphereGeometry(0.06, 8, 6), [x + s * 0.2, 2.93, z + 0.56]);
    k.raw(fur, new THREE.SphereGeometry(0.17, 10, 8).scale(1, 2, 1), [x + s * 0.55, 1.55, z + 0.35]);
  }
  k.raw("paint|#e8cfa6|0.8", new THREE.SphereGeometry(0.28, 14, 10).scale(1.2, 0.8, 1), [x, 2.6, z + 0.45]);
  k.raw(B.black, new THREE.SphereGeometry(0.09, 10, 8), [x, 2.72, z + 0.7]);
  k.box("paint|#ffffff|0.4", [0.2, 0.18, 0.06], [x, 2.42, z + 0.66]);
  if (army) {
    // An army helmet instead of the red cap.
    k.raw("paint|#4b5320|0.8", new THREE.SphereGeometry(0.6, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1.05), [x, 3.05, z]);
    k.cylinder("paint|#3d4230|0.8", 0.64, 0.64, 0.06, [x, 3.05, z], 20);
  } else {
    // A red cap.
    k.cylinder(B.red, 0.5, 0.56, 0.22, [x, 3.22, z], 20);
    k.box(B.red, [0.6, 0.05, 0.4], [x, 3.12, z + 0.62]);
  }
  // The flat paddle tail behind.
  k.box("paint|#4e3220|0.9", [0.9, 0.12, 1.2], [x, 0.7, z - 0.95], { rot: [0.35, 0, 0] });
}

/**
 * Muddy the mud monster, a cartoon statue by the front door (our own
 * design): a big lumpy brown blob of a body with mud dripping off it, two
 * stubby arms waving, huge googly eyes and a wide happy grin.
 */
function mudMonsterStatue(k: Kit, x: number, z: number) {
  const mud = ["paint|#5a3a20|0.55", "paint|#6b4626|0.5", "paint|#4a2f19|0.6"];
  k.cylinder(M.concrete, 1.1, 1.2, 0.5, [x, 0.25, z], 24);
  // The lumpy body: a big blob with smaller blobs stuck all over it.
  k.raw(mud[0], new THREE.SphereGeometry(1.0, 22, 16).scale(1, 1.25, 0.9), [x, 1.65, z]);
  const lumps: [number, number, number, number][] = [
    [-0.7, 1.2, 0.3, 0.42], [0.72, 1.35, 0.25, 0.4], [-0.45, 2.3, 0.35, 0.38],
    [0.5, 2.35, 0.3, 0.36], [0, 2.75, 0.1, 0.45], [-0.2, 0.9, 0.6, 0.35],
    [0.35, 1.0, 0.62, 0.3], [0.8, 1.9, -0.2, 0.33], [-0.85, 1.85, -0.1, 0.34],
  ];
  lumps.forEach(([lx, ly, lz, r], i) =>
    k.raw(mud[i % 3], new THREE.SphereGeometry(r, 14, 10), [x + lx, ly, z + lz]),
  );
  // Mud dripping down: long drops hanging off the body.
  for (const [dx, dz, top, len] of [
    [-0.6, 0.55, 1.4, 0.5], [0.55, 0.6, 1.5, 0.6], [-0.2, 0.8, 1.2, 0.45],
    [0.9, 0.1, 1.6, 0.55], [-0.95, 0, 1.55, 0.5],
  ] as [number, number, number, number][]) {
    k.raw(mud[2], new THREE.CylinderGeometry(0.07, 0.11, len, 8), [x + dx, top - len / 2, z + dz]);
    k.raw(mud[2], new THREE.SphereGeometry(0.11, 8, 6), [x + dx, top - len, z + dz]);
  }
  // A puddle at its feet.
  k.raw(mud[2], new THREE.CylinderGeometry(1.35, 1.35, 0.04, 24), [x, 0.52, z]);
  // Arms: two stubby blobs, one waving up.
  k.raw(mud[1], new THREE.SphereGeometry(0.28, 12, 10).scale(1, 2.1, 1), [x - 1.05, 1.9, z + 0.15]);
  k.raw(mud[1], new THREE.SphereGeometry(0.28, 12, 10).scale(1, 2.1, 1), [x + 1.15, 2.55, z + 0.1]);
  // Huge googly eyes with black pupils, a little crooked.
  for (const [s, py] of [[-1, 2.45], [1, 2.55]] as [number, number][]) {
    k.raw("paint|#ffffff|0.3", new THREE.SphereGeometry(0.3, 16, 12), [x + s * 0.34, py, z + 0.78]);
    k.raw("paint|#111111|0.3", new THREE.SphereGeometry(0.13, 12, 10), [x + s * 0.3, py - 0.04, z + 1.02]);
  }
  // A wide grin with two big teeth.
  k.raw(
    "paint|#2a120a|0.6",
    new THREE.TorusGeometry(0.42, 0.07, 8, 20, Math.PI).rotateZ(Math.PI),
    [x, 1.95, z + 0.86],
  );
  k.box("paint|#ffffff|0.4", [0.16, 0.16, 0.06], [x - 0.12, 1.58, z + 0.92]);
  k.box("paint|#ffffff|0.4", [0.16, 0.16, 0.06], [x + 0.12, 1.58, z + 0.92]);
}

/** Mud flung across the lot: splats and puddles on the asphalt. */
function mudSplats(k: Kit, L: BuckysLayout) {
  let seed = 11;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const { x: hx, z: hz } = L.half;
  for (let i = 0; i < 46; i++) {
    const x = (r() * 2 - 1) * (hx - 2),
      z = (r() * 2 - 1) * (hz - 2);
    const rad = 0.4 + r() * r() * 2.6;
    k.raw(
      i % 3 ? "paint|#4a2f19|0.45" : "paint|#3a2414|0.25",
      new THREE.CylinderGeometry(rad, rad * (0.8 + r() * 0.3), 0.02, 14).scale(1, 1, 0.6 + r() * 0.8),
      [x, 0.075, z],
    );
  }
}

/** The asphalt lot, the parking lines and the curbs. */
function lot(k: Kit, L: BuckysLayout, B: Palette) {
  const { x: hx, z: hz } = L.half;
  k.box(B.asphalt, [hx * 2, 0.06, hz * 2 + L.apron], [0, 0.03, L.apron / 4]);
  // Parking spaces in front of the store, either side of the walk.
  for (let i = 0; i < L.parking.count; i++) {
    const x = L.parking.fromX + i * 2.8;
    if (Math.abs(x) < 3) continue;
    k.box(B.stripe, [0.12, 0.012, 5], [x, 0.065, L.parking.z]);
  }
  // Curbs where the lot meets the ground at the back and sides.
  k.box(B.yellow, [hx * 2, 0.18, 0.3], [0, 0.09, -hz - 0.8]);
  for (const s of [-1, 1]) k.box(B.yellow, [0.3, 0.18, hz * 2], [s * (hx - 0.2), 0.09, -1]);
}

/**
 * Army touches: sandbag walls down both sides and across the back, and
 * concrete jersey barriers out front, with gaps to drive in.
 */
function fortify(k: Kit, L: BuckysLayout) {
  const { x: hx, z: hz } = L.half;
  const bag = ["paint|#b8a272|0.95", "paint|#a8925f|0.95", "paint|#c4b07f|0.95"];
  const wallRun = (x1: number, z1: number, x2: number, z2: number) => {
    const len = Math.hypot(x2 - x1, z2 - z1);
    const yaw = Math.atan2(-(z2 - z1), x2 - x1);
    k.at([(x1 + x2) / 2, 0, (z1 + z2) / 2], yaw, () => {
      const n = Math.floor(len / 0.9);
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < n - (row % 2); i++) {
          const x = -len / 2 + 0.45 + i * 0.9 + (row % 2) * 0.45;
          k.box(bag[(i + row) % 3], [0.86, 0.3, 0.55 - row * 0.05], [x, 0.15 + row * 0.29, 0], { rot: [0, 0, ((i % 3) - 1) * 0.02] });
        }
    });
  };
  // Back, and both sides up to the front corner.
  wallRun(-hx + 0.6, -hz - 1.8, hx - 0.6, -hz - 1.8);
  wallRun(-hx - 0.4, -hz - 1.8, -hx - 0.4, hz - 2);
  wallRun(hx + 0.4, -hz - 1.8, hx + 0.4, hz - 2);
  // Jersey barriers out front: in front of the store and at the corners.
  const barrier = (x: number, z: number) => {
    k.box("concrete|#b9b5aa", [3, 0.3, 0.7], [x, 0.15, z]);
    k.box("concrete|#b9b5aa", [3, 0.55, 0.42], [x, 0.57, z]);
    k.box("concrete|#b9b5aa", [3, 0.18, 0.24], [x, 0.93, z]);
    k.box("paint|#e8e2c8|0.8", [0.4, 0.3, 0.25], [x - 0.9, 0.7, z + 0.15]);
  };
  for (const x of [-9, -5.8, 5.8, 9]) barrier(x, hz - 0.8);
  for (const s of [-1, 1]) barrier(s * (hx - 1.8), hz - 0.8);
}

const cache = new Map<string, ReturnType<Kit["build"]>>();
/** Every static piece of one Bucky's, built once per site. */
export function buckysGeometry(site: BuckysSite = BUCKYS_SITE) {
  const hit = cache.get(site.id);
  if (hit) return hit;
  const L = site.layout,
    P = PALETTES[site.theme],
    army = site.theme === "army";
  const k = new Kit();
  lot(k, L, P);
  store(k, L, P);
  inside(k, L, P);
  gasSide(k, L, P, army);
  evSide(k, L, P);
  signPole(k, L, P);
  if (site.theme === "mud") {
    mudMonsterStatue(k, L.statue.x, L.statue.z);
    mudSplats(k, L);
  } else if (army) huntyStatue(k, L.statue.x, L.statue.z);
  else beaverStatue(k, L.statue.x, L.statue.z, false);
  if (army) fortify(k, L);
  const built = k.build();
  cache.set(site.id, built);
  return built;
}
