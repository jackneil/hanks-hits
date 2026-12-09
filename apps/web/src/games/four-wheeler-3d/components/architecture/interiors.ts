import * as THREE from "three";
import { Kit, type Solid } from "./kit";
import { M } from "./parts";

/** Furniture and fittings for the inside of the hub buildings. */
const FABRIC = "paint|#56645a|0.97";
const CUSHION = "paint|#6c7a6e|0.97";
const LEATHER = "paint|#6b4430|0.62";
const RUG = "paint|#8a4f3a|1";
const COUNTERTOP = "concrete|#e9e6df";
const CABINET = "lumber|#cdb79a";
const RED_CHEST = "paint|#a3261d|0.35|0.5";
const STEEL = "paint|#b8bcba|0.35|0.75";
const WHITE_APPLIANCE = "paint|#eef0ee|0.3|0.2";
const LAMP = "paint|#efe5c8|0.8";

export function sofa(k: Kit, x: number, z: number, yaw: number, len = 2.6) {
  k.at([x, 0, z], yaw, () => {
    k.solid([len, 0.9, 0.95], [0, 0.45, 0]);
    k.box(FABRIC, [len, 0.42, 0.95], [0, 0.21, 0]);
    k.box(FABRIC, [len, 0.55, 0.22], [0, 0.69, -0.37]);
    for (const s of [-1, 1]) k.box(FABRIC, [0.22, 0.62, 0.95], [s * (len / 2 - 0.11), 0.31, 0]);
    const n = Math.round(len / 0.9);
    for (let i = 0; i < n; i++) {
      const cx = -len / 2 + 0.22 + ((i + 0.5) * (len - 0.44)) / n;
      k.box(CUSHION, [(len - 0.48) / n - 0.03, 0.14, 0.7], [cx, 0.49, 0.06]);
      k.box(CUSHION, [(len - 0.48) / n - 0.03, 0.45, 0.14], [cx, 0.78, -0.22]);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(M.door, [0.06, 0.06, 0.06], [sx * (len / 2 - 0.1), 0.03, sz * 0.38]);
  });
}

export function table(k: Kit, x: number, z: number, w: number, d: number, h: number, top: string = M.door) {
  k.solid([w, h, d], [x, h / 2, z]);
  k.box(top, [w, 0.05, d], [x, h - 0.025, z]);
  k.box(top, [w - 0.12, 0.08, d - 0.12], [x, h - 0.09, z]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1])
    k.box(top, [0.06, h - 0.05, 0.06], [x + sx * (w / 2 - 0.08), (h - 0.05) / 2, z + sz * (d / 2 - 0.08)]);
}

export function chair(k: Kit, x: number, z: number, yaw: number) {
  k.at([x, 0, z], yaw, () => {
    k.box(M.door, [0.44, 0.04, 0.42], [0, 0.46, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(M.door, [0.04, 0.46, 0.04], [sx * 0.19, 0.23, sz * 0.18]);
    for (const sx of [-1, 1]) k.box(M.door, [0.04, 0.5, 0.04], [sx * 0.19, 0.73, -0.19]);
    for (const y of [0.7, 0.9]) k.box(M.door, [0.4, 0.06, 0.03], [0, y, -0.19]);
  });
}

function floorLamp(k: Kit, x: number, z: number) {
  k.cylinder(M.darkTrim, 0.15, 0.17, 0.03, [x, 0.015, z], 16);
  k.pipe(M.darkTrim, [x, 0, z], [x, 1.45, z], 0.015, 6);
  k.cylinder(LAMP, 0.16, 0.24, 0.3, [x, 1.5, z], 16, true);
}

/** Base cabinets with a top and door seams, along a wall facing +z. */
export function counter(k: Kit, x: number, z: number, len: number) {
  k.solid([len, 0.9, 0.62], [x, 0.45, z]);
  k.box(CABINET, [len, 0.86, 0.6], [x, 0.43, z]);
  k.box(M.darkTrim, [len, 0.1, 0.55], [x, 0.05, z - 0.03]);
  k.box(COUNTERTOP, [len + 0.04, 0.04, 0.64], [x, 0.88, z + 0.02]);
  const n = Math.round(len / 0.6);
  for (let i = 0; i <= n; i++) k.box(M.darkTrim, [0.008, 0.66, 0.01], [x - len / 2 + (i * len) / n, 0.46, z + 0.305]);
  for (let i = 0; i < n; i++) k.box(STEEL, [0.12, 0.015, 0.025], [x - len / 2 + ((i + 0.5) * len) / n, 0.72, z + 0.31]);
  k.box(M.door, [len, 0.06, 0.02], [x, 0.8, z + 0.305]);
}

export function workbench(k: Kit, x: number, z: number, len: number) {
  k.solid([len, 0.95, 0.8], [x, 0.475, z]);
  k.box(M.lumber, [len, 0.07, 0.8], [x, 0.92, z]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(STEEL, [0.06, 0.9, 0.06], [x + sx * (len / 2 - 0.1), 0.45, z + sz * 0.33]);
  k.box(M.lumber, [len - 0.2, 0.03, 0.7], [x, 0.25, z]);
  k.box("paint|#8f8a7b|0.9", [len, 1.2, 0.03], [x, 1.65, z - 0.38]);
  for (let i = 0; i < 9; i++) k.box(STEEL, [0.04, 0.32 + (i % 3) * 0.08, 0.04], [x - len / 2 + 0.3 + (i * (len - 0.6)) / 8, 1.7, z - 0.34]);
}

export function toolChest(k: Kit, x: number, z: number) {
  k.solid([1.2, 1.05, 0.6], [x, 0.525, z]);
  k.box(RED_CHEST, [1.2, 1.0, 0.6], [x, 0.55, z]);
  for (let i = 0; i < 5; i++) {
    k.box(M.darkTrim, [1.16, 0.008, 0.01], [x, 0.2 + i * 0.18, z + 0.305]);
    k.box(STEEL, [0.9, 0.02, 0.03], [x, 0.28 + i * 0.18, z + 0.31]);
  }
  for (const sx of [-1, 1]) k.cylinder(M.darkTrim, 0.05, 0.05, 0.04, [x + sx * 0.5, 0.05, z], 8);
}

export function shelving(k: Kit, x: number, z: number, len: number, deep: number, yaw: number) {
  k.at([x, 0, z], yaw, () => {
    k.solid([len, 2.0, deep], [0, 1.0, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(STEEL, [0.05, 2.0, 0.05], [sx * (len / 2 - 0.03), 1.0, sz * (deep / 2 - 0.03)]);
    for (const y of [0.15, 0.75, 1.35, 1.95]) k.box("paint|#a4a8a5|0.6|0.4", [len, 0.03, deep], [0, y, 0]);
    for (let i = 0; i < Math.floor(len / 0.5); i++) {
      const y = [0.17, 0.77, 1.37][i % 3];
      k.box("paint|#b69a6c|0.95", [0.42, 0.3, deep * 0.8], [-len / 2 + 0.3 + i * 0.5, y + 0.15, 0]);
    }
  });
}

/** A round bale's worth of hay: straw sides and a darker cut face. */
export function roundBale(k: Kit, x: number, y: number, z: number, radius: number, width: number, yaw = 0) {
  k.at([x, y, z], yaw, () => k.solid([width, radius * 1.8, radius * 1.8], [0, radius * 0.9, 0]));
  const g = new THREE.CylinderGeometry(radius, radius, width, 28, 1);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ((Math.PI * 2 * radius) / 1.2), uv.getY(i) * (width / 1.2));
  // Lying on its side with a flattened bottom where it settled.
  g.rotateZ(Math.PI / 2).scale(1, 0.9, 1).rotateY(yaw).translate(x, y + radius * 0.9, z);
  k.raw("straw|#d9c27e", g);
  for (const s of [-1, 1]) {
    const r = new THREE.TorusGeometry(radius * 0.995, 0.012, 4, 28).rotateY(Math.PI / 2).scale(1, 0.9, 1);
    r.translate(s * width * 0.32, 0, 0).rotateY(yaw).translate(x, y + radius * 0.9, z);
    k.raw("paint|#c9c2a6|0.9", r);
  }
}

/** Shops whose goods are stocked on shelves by StoreShelves.tsx. */
const STOCKED = ["anyStore", "huntStore", "saddleShop", "bucketShop", "standStore"];
const ROOM_LAMP = "lamp|in";
const T = 0.25;

/** Baseboards and a chair rail on the inside of the four walls. */
function wallTrim(k: Kit, w: number, d: number, h: number, door: number, trim: string, rail = false) {
  const iw = w - T,
    id = d - T;
  const run = (x: number, z: number, len: number, alongX: boolean) => {
    k.box(trim, alongX ? [len, 0.14, 0.03] : [0.03, 0.14, len], [x, 0.07, z]);
    k.box(trim, alongX ? [len, 0.08, 0.05] : [0.05, 0.08, len], [x, h - 0.08, z]);
    if (rail) k.box(trim, alongX ? [len, 0.06, 0.03] : [0.03, 0.06, len], [x, 0.9, z]);
  };
  run(0, -id / 2 + 0.015, iw, true);
  for (const s of [-1, 1]) {
    run(s * (iw / 2 - 0.015), 0, id, false);
    const seg = (iw - door) / 2;
    run(s * (door / 2 + seg / 2), id / 2 - 0.015, seg, true);
  }
}

/** Ceiling fixtures: lay-in troffers (shops), shop strips (garages), domes (homes). */
export function ceilingLights(k: Kit, w: number, d: number, h: number, kind: "troffer" | "strip" | "dome" | "bulb") {
  const nx = Math.max(2, Math.round(w / 3.2)),
    nz = Math.max(2, Math.round(d / 3.2));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const x = -w / 2 + ((i + 0.5) * w) / nx,
        z = -d / 2 + ((j + 0.5) * d) / nz;
      if (kind === "troffer") {
        k.box(M.galv, [0.66, 0.05, 1.26], [x, h - 0.05, z]);
        k.box(ROOM_LAMP, [0.6, 0.02, 1.2], [x, h - 0.08, z]);
      } else if (kind === "strip") {
        k.box(M.galv, [0.18, 0.08, 2.4], [x, h - 0.25, z]);
        k.box(ROOM_LAMP, [0.12, 0.03, 2.3], [x, h - 0.3, z]);
        for (const e of [-1, 1]) k.pipe(M.darkTrim, [x, h - 0.21, z + e], [x, h - 0.02, z + e], 0.006, 4);
      } else if (kind === "dome") {
        k.raw(ROOM_LAMP, new THREE.SphereGeometry(0.2, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), [x, h - 0.04, z]);
        k.cylinder(M.trim, 0.24, 0.24, 0.03, [x, h - 0.03, z], 14);
      } else {
        k.pipe(M.darkTrim, [x, h, z], [x, h - 0.9, z], 0.008, 4);
        k.raw(M.darkTrim, new THREE.ConeGeometry(0.26, 0.2, 12, 1, true), [x, h - 0.98, z]);
        k.raw(ROOM_LAMP, new THREE.SphereGeometry(0.07, 8, 6), [x, h - 1.05, z]);
      }
    }
}

/** A drop ceiling grid under the real ceiling (2 x 4 ft tiles). */
function dropCeiling(k: Kit, w: number, d: number, h: number) {
  for (let x = -w / 2 + 0.6; x < w / 2; x += 0.61) k.box(M.galv, [0.02, 0.015, d - T], [x, h - 0.045, 0]);
  for (let z = -d / 2 + 1.2; z < d / 2; z += 1.22) k.box(M.galv, [w - T, 0.015, 0.02], [0, h - 0.045, z]);
}

/** A tiled floor: base color and grout lines on a grid. */
export function tileFloor(k: Kit, w: number, d: number, tile: number, color: string, grout: string) {
  k.box(color, [w - 0.3, 0.03, d - 0.3], [0, 0.015, 0]);
  for (let x = -w / 2 + tile; x < w / 2 - 0.1; x += tile) k.box(grout, [0.012, 0.004, d - 0.3], [x, 0.031, 0]);
  for (let z = -d / 2 + tile; z < d / 2 - 0.1; z += tile) k.box(grout, [w - 0.3, 0.004, 0.012], [0, 0.031, z]);
}

/** Checkout: counter, register with screen, card reader, impulse rack. */
export function checkout(k: Kit, cx: number, cz: number, len: number) {
  k.solid([len, 0.95, 0.7], [cx, 0.475, cz]);
  k.box(CABINET, [len, 0.95, 0.7], [cx, 0.475, cz]);
  k.box(COUNTERTOP, [len + 0.08, 0.05, 0.78], [cx, 0.975, cz]);
  k.box(M.darkTrim, [len, 0.1, 0.6], [cx, 0.05, cz]);
  // Register: cash drawer, angled screen, receipt printer, card reader.
  const rx = cx + len * 0.27;
  k.box(M.darkTrim, [0.42, 0.1, 0.4], [rx, 1.05, cz - 0.05]);
  k.box(M.darkTrim, [0.06, 0.3, 0.06], [rx, 1.2, cz - 0.15]);
  k.box(M.darkTrim, [0.36, 0.26, 0.03], [rx, 1.42, cz - 0.12], { rot: [-0.3, 0, 0] });
  k.box("paint|#3a7bd5|0.2", [0.32, 0.21, 0.005], [rx, 1.42, cz - 0.1], { rot: [-0.3, 0, 0] });
  k.box("paint|#e9e9e4|0.5", [0.14, 0.12, 0.18], [rx + 0.32, 1.06, cz - 0.05]);
  k.box(M.darkTrim, [0.08, 0.04, 0.14], [rx - 0.35, 1.02, cz + 0.2], { rot: [0.4, 0, 0] });
  // Impulse rack at the customer side: candy and jerky in bright packs.
  const colors = ["#c8352b", "#e0a526", "#2f7d3c", "#2b5ea8", "#7a3fa0", "#e06d1f"];
  for (let r = 0; r < 3; r++)
    for (let i = 0; i < 6; i++)
      k.box(`paint|${colors[(i + r) % colors.length]}|0.5`, [0.1, 0.13, 0.04], [cx - len * 0.3 + i * 0.13, 0.35 + r * 0.22, cz + 0.37]);
  // Rubber mat where the clerk stands.
  k.box("paint|#2c2f2e|0.95", [1.2, 0.015, 0.7], [rx, 0.035, cz - 0.75]);
}

/** A glass sales office: half-height drywall, glazing above, desk and chairs. */
function salesOffice(k: Kit, x0: number, x1: number, z0: number, z1: number) {
  const cx = (x0 + x1) / 2,
    w = x1 - x0,
    dz = z1 - z0;
  // Front partition with a door gap at the left end.
  const gap = 0.95;
  k.box(M.interior, [w - gap, 1.0, 0.1], [cx + gap / 2, 0.5, z1]);
  k.box(M.windowGlass, [w - gap, 1.4, 0.02], [cx + gap / 2, 1.7, z1]);
  k.box(M.galv, [w - gap, 0.06, 0.12], [cx + gap / 2, 2.43, z1]);
  k.box(M.galv, [0.06, 2.45, 0.12], [x0 + gap, 1.22, z1]);
  k.solid([w - gap, 2.45, 0.12], [cx + gap / 2, 1.22, z1]);
  // Side partition.
  k.box(M.interior, [0.1, 1.0, dz], [x0, 0.5, (z0 + z1) / 2]);
  k.box(M.windowGlass, [0.02, 1.4, dz], [x0, 1.7, (z0 + z1) / 2]);
  k.box(M.galv, [0.12, 0.06, dz], [x0, 2.43, (z0 + z1) / 2]);
  k.solid([0.12, 2.45, dz], [x0, 1.22, (z0 + z1) / 2]);
  // Desk, monitor, office chair and two guest chairs.
  table(k, cx, z0 + 0.8, 1.5, 0.75, 0.75, "lumber|#6e5440");
  k.box(M.darkTrim, [0.55, 0.34, 0.03], [cx, 1.0, z0 + 0.6]);
  k.box(M.darkTrim, [0.05, 0.2, 0.05], [cx, 0.85, z0 + 0.62]);
  k.box(M.darkTrim, [0.5, 0.06, 0.5], [cx, 0.48, z0 + 0.2]);
  k.box(M.darkTrim, [0.48, 0.55, 0.06], [cx, 0.8, z0 + 0.0]);
  for (const s of [-1, 1]) chair(k, cx + s * 0.4, z0 + 1.55, Math.PI);
}

/** A two-post car lift with its arms tucked in. */
function carLift(k: Kit, x: number, z: number) {
  for (const s of [-1, 1]) {
    k.box("paint|#c4352a|0.45|0.3", [0.3, 3.4, 0.3], [x + s * 1.7, 1.7, z]);
    k.box("paint|#c4352a|0.45|0.3", [0.5, 0.06, 0.5], [x + s * 1.7, 0.03, z]);
    k.solid([0.32, 3.4, 0.32], [x + s * 1.7, 1.7, z]);
    for (const e of [-1, 1]) k.box(M.galv, [1.0, 0.08, 0.12], [x + s * 1.15, 0.12, z + e * 0.3], { rot: [0, e * 0.5, 0] });
  }
  k.box("paint|#c4352a|0.45|0.3", [3.7, 0.2, 0.25], [x, 3.5, z]);
}

export function tireRack(k: Kit, x: number, z: number, yaw: number) {
  k.at([x, 0, z], yaw, () => {
    k.solid([2.0, 1.8, 0.5], [0, 0.9, 0]);
    for (const sx of [-1, 1]) k.box(M.galv, [0.05, 1.8, 0.5], [sx, 0.9, 0]);
    for (const y of [0.55, 1.35]) {
      for (const sz of [-1, 1]) k.box(M.galv, [2.0, 0.04, 0.04], [0, y, sz * 0.2]);
      for (let i = 0; i < 6; i++)
        k.raw("paint|#1d1f1e|0.9", new THREE.TorusGeometry(0.28, 0.1, 6, 14), [-0.8 + i * 0.32, y + 0.34, 0]);
    }
  });
}

/** A stair run up the wall to a landing (the house's second floor). */
function staircase(k: Kit, x: number, z0: number, steps: number) {
  for (let i = 0; i < steps; i++) {
    k.box("woodFloor|#b48d64", [1.0, 0.04, 0.3], [x, 0.2 + i * 0.2, z0 - i * 0.26]);
    k.box(M.trim, [1.0, 0.2, 0.02], [x, 0.1 + i * 0.2, z0 - i * 0.26 + 0.14]);
  }
  k.box(M.trim, [0.08, steps * 0.2, steps * 0.26], [x - 0.54, (steps * 0.2) / 2, z0 - (steps * 0.26) / 2]);
  k.beam(M.door, [x + 0.48, 1.05, z0 + 0.1], [x + 0.48, steps * 0.2 + 0.9, z0 - steps * 0.26 + 0.2], 0.06);
  for (let i = 0; i < steps; i += 1)
    k.box(M.trim, [0.03, 0.85, 0.03], [x + 0.48, 0.2 + i * 0.2 + 0.45, z0 - i * 0.26]);
  k.box(M.door, [0.12, 1.1, 0.12], [x + 0.48, 0.55, z0 + 0.12]);
  k.solid([1.1, steps * 0.2, steps * 0.26], [x, (steps * 0.2) / 2, z0 - (steps * 0.26) / 2 + 0.13]);
}

function deerMount(k: Kit, x: number, y: number, z: number, yaw: number) {
  k.at([x, y, z], yaw, () => {
    k.box("lumber|#5a4030", [0.45, 0.6, 0.05], [0, 0, 0.025]);
    k.raw("paint|#7a5a3c|0.9", new THREE.SphereGeometry(0.16, 10, 8).scale(0.9, 1.2, 1.6), [0, 0, 0.2]);
    k.raw("paint|#6b4c31|0.9", new THREE.SphereGeometry(0.09, 8, 6).scale(1, 0.9, 1.7), [0, -0.05, 0.42]);
    for (const s of [-1, 1]) {
      k.pipe("paint|#e3d6bd|0.7", [s * 0.06, 0.15, 0.22], [s * 0.3, 0.55, 0.15], 0.018, 5);
      k.pipe("paint|#e3d6bd|0.7", [s * 0.2, 0.36, 0.18], [s * 0.12, 0.62, 0.2], 0.014, 5);
      k.pipe("paint|#e3d6bd|0.7", [s * 0.27, 0.48, 0.16], [s * 0.42, 0.7, 0.14], 0.014, 5);
    }
  });
}

/**
 * The room's own wall finish just inside the structural walls: paint,
 * beadboard wainscot, steel liner, logs or barn boards. Leaves the doorway
 * open and stops short of the ceiling trim.
 */
function interiorSkin(k: Kit, w: number, d: number, h: number, door: number, finish: string, wainscot?: string, front = true) {
  const iw = w - T,
    id = d - T,
    o = 0.012;
  const panel = (key: string, y0: number, y1: number) => {
    const y = (y0 + y1) / 2,
      hh = y1 - y0;
    k.box(key, [iw, hh, 0.02], [0, y, -id / 2 + o]);
    for (const s of [-1, 1]) {
      k.box(key, [0.02, hh, id], [s * (iw / 2 - o), y, 0]);
      const seg = (iw - door) / 2;
      if (front) k.box(key, [seg, hh, 0.02], [s * (door / 2 + seg / 2), y, id / 2 - o]);
    }
    // Over the doorway.
    if (front && y1 > 3) k.box(key, [door, y1 - Math.max(3, y0), 0.02], [0, (Math.max(3, y0) + y1) / 2, id / 2 - o]);
  };
  if (wainscot) {
    panel(wainscot, 0, 0.9);
    panel(finish, 0.9, h - 0.05);
  } else panel(finish, 0, h - 0.05);
}

/**
 * Windows seen from inside: daylight glass with casing and a sill, at the
 * spots the outside windows are, so the rooms get real windows.
 */
function insideWindows(k: Kit, spots: [number, number, number, number][], size: [number, number] = [0.92, 1.8]) {
  for (const [x, y, z, yaw] of spots)
    k.at([x, 0, z], yaw, () => {
      const [ww, hh] = size;
      k.box("glow|#d9ecf5|0.9", [ww, hh, 0.01], [0, y, 0.02]);
      k.box(M.trim, [ww + 0.28, 0.14, 0.05], [0, y + hh / 2 + 0.07, 0.035]);
      for (const s of [-1, 1]) k.box(M.trim, [0.1, hh, 0.05], [s * (ww / 2 + 0.05), y, 0.035]);
      k.box(M.trim, [ww + 0.34, 0.05, 0.14], [0, y - hh / 2 - 0.025, 0.08]);
      k.box(M.trim, [ww, 0.05, 0.04], [0, y, 0.04]);
      k.box(M.trim, [0.025, hh, 0.03], [0, y, 0.04]);
      // Curtains gathered at the sides.
      for (const s of [-1, 1]) k.box("paint|#d9cdb0|0.95", [0.22, hh + 0.2, 0.03], [s * (ww / 2 + 0.22), y + 0.05, 0.07]);
    });
}

function build(kind: string, width: number, depth: number, height = 4.4) {
  const k = new Kit();
  const w = width,
    d = depth,
    h = height;
  const inner = (x: number) => x - 0.3;
  const door = ["garage", "customGarage", "farmBarn"].includes(kind) ? 5 : 2.5;
  if (kind === "house") {
    // Farmhouse front room: plank floor, baseboards and chair rail, a stair
    // up to the second floor, living room, and the kitchen at the back.
    k.box("woodFloor|#ffffff", [inner(w), 0.03, inner(d)], [0, 0.015, 0]);
    interiorSkin(k, w, d, h, door, "paint|#e6d9bc|0.9", "boardSiding|#f4f2ea");
    wallTrim(k, w, d, h, door, M.trim, true);
    {
      const iz = d / 2 - T / 2 - 0.03,
        ix = w / 2 - T / 2 - 0.03;
      const spots: [number, number, number, number][] = [];
      for (const x of [-w / 2 + 1.9, -w / 2 + 4.2, w / 2 - 4.2, w / 2 - 1.9]) {
        spots.push([x, 1.75, -iz, 0]);
        if (x < w / 2 - 2) spots.push([x, 1.75, iz, Math.PI]);
      }
      for (const z of [-2.4, 2.4]) {
        spots.push([-ix, 1.75, z, Math.PI / 2]);
        if (z < 0) spots.push([ix, 1.75, z, -Math.PI / 2]);
      }
      insideWindows(k, spots);
    }
    ceilingLights(k, w, d, h, "dome");
    k.box(RUG, [3.4, 0.012, 2.4], [-w * 0.2, 0.035, -d * 0.05]);
    k.box("paint|#d8c9a4|1", [3.0, 0.014, 2.0], [-w * 0.2, 0.037, -d * 0.05]);
    sofa(k, -w * 0.26, -d * 0.22, 0, 2.8);
    table(k, -w * 0.26, -d * 0.02, 1.3, 0.7, 0.45);
    floorLamp(k, -w * 0.26 - 1.8, -d * 0.3);
    // Armchair and a bookcase on the west wall.
    k.at([-w / 2 + 1.0, 0, 0.6], Math.PI / 2, () => sofa(k, 0, 0, 0, 1.0));
    k.solid([0.4, 2.0, 1.6], [-w / 2 + 0.35, 1.0, -2.2]);
    k.box(M.door, [0.4, 2.0, 1.6], [-w / 2 + 0.35, 1.0, -2.2]);
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 9; i++)
        k.box(`paint|${["#7a2e26", "#2c4a6b", "#3e5b3a", "#b08a3e", "#4b3b5c"][(i + r) % 5]}|0.8`, [0.2, 0.26 + ((i * 7) % 3) * 0.03, 0.14], [-w / 2 + 0.47, 0.32 + r * 0.45, -2.85 + i * 0.16]);
    // TV console facing the sofa.
    k.solid([1.8, 1.4, 0.45], [-w * 0.26, 0.7, d * 0.28]);
    k.box(M.door, [1.8, 0.55, 0.45], [-w * 0.26, 0.28, d * 0.28]);
    k.box(M.darkTrim, [1.4, 0.8, 0.06], [-w * 0.26, 1.0, d * 0.28]);
    // Kitchen along the back wall: base cabinets, uppers, range, fridge, sink.
    counter(k, w * 0.22, -d / 2 + 0.45, 4.2);
    k.box(CABINET, [4.2, 0.75, 0.35], [w * 0.22, 2.0, -d / 2 + 0.3]);
    for (let i = 0; i <= 6; i++) k.box(M.darkTrim, [0.008, 0.71, 0.01], [w * 0.22 - 2.1 + i * 0.7, 2.0, -d / 2 + 0.48]);
    k.box("paint|#e6e2d8|0.2", [4.2, 0.6, 0.02], [w * 0.22, 1.25, -d / 2 + 0.14]);
    k.box(STEEL, [0.76, 0.03, 0.5], [w * 0.22 - 1.2, 0.92, -d / 2 + 0.45]);
    k.box(M.darkTrim, [0.76, 0.03, 0.56], [w * 0.22 + 0.9, 0.92, -d / 2 + 0.45]);
    for (const e of [-0.18, 0.18]) for (const f of [-0.14, 0.14]) k.cylinder(STEEL, 0.09, 0.09, 0.01, [w * 0.22 + 0.9 + e, 0.94, -d / 2 + 0.45 + f], 12);
    k.solid([0.85, 1.9, 0.75], [w * 0.22 + 2.6, 0.95, -d / 2 + 0.5]);
    k.box(WHITE_APPLIANCE, [0.85, 1.9, 0.75], [w * 0.22 + 2.6, 0.95, -d / 2 + 0.5]);
    k.box(M.darkTrim, [0.02, 0.5, 0.02], [w * 0.22 + 2.25, 1.2, -d / 2 + 0.89]);
    k.box(M.darkTrim, [0.86, 0.01, 0.02], [w * 0.22 + 2.6, 1.3, -d / 2 + 0.88]);
    table(k, w * 0.22, -0.2, 1.8, 0.95, 0.76);
    for (const s of [-1, 1]) {
      chair(k, w * 0.22 + s * 0.45, -0.95, 0);
      chair(k, w * 0.22 + s * 0.45, 0.55, Math.PI);
    }
    // Pendant over the table, a coat rack and the stair to upstairs.
    k.pipe(M.darkTrim, [w * 0.22, h, -0.2], [w * 0.22, h - 1.6, -0.2], 0.008, 4);
    k.raw(M.darkTrim, new THREE.ConeGeometry(0.3, 0.25, 14, 1, true), [w * 0.22, h - 1.7, -0.2]);
    k.raw(ROOM_LAMP, new THREE.SphereGeometry(0.08, 8, 6), [w * 0.22, h - 1.78, -0.2]);
    staircase(k, w / 2 - 0.75, d / 2 - 0.8, 12);
  } else if (kind === "trophyRoom") {
    k.box("woodFloor|#c9a782", [inner(w), 0.03, inner(d)], [0, 0.015, 0]);
    interiorSkin(k, w, d, h, door, "logs|#e2c49c");
    wallTrim(k, w, d, h, door, "lumber|#6b4e34");
    insideWindows(k, [
      [-(door / 2 + (w - door) / 4), 1.85, d / 2 - T / 2 - 0.03, Math.PI],
      [door / 2 + (w - door) / 4, 1.85, d / 2 - T / 2 - 0.03, Math.PI],
    ], [1.1, 1.5]);
    ceilingLights(k, w, d, h, "bulb");
    // Exposed ceiling beams.
    for (let x = -w / 2 + 1.5; x < w / 2; x += 2.5) k.box("lumber|#6b4e34", [0.22, 0.3, d - T], [x, h - 0.17, 0]);
    k.box(RUG, [3, 0.012, 2.2], [0, 0.035, -d * 0.1]);
    // Fieldstone fireplace on the back wall with a heavy mantel and a fire.
    k.solid([2.4, 2.2, 0.6], [0, 1.1, -d / 2 + 0.42]);
    k.box(M.stone, [2.4, 2.2, 0.6], [0, 1.1, -d / 2 + 0.42]);
    k.box(M.stone, [1.6, h - 2.2, 0.45], [0, 2.2 + (h - 2.2) / 2, -d / 2 + 0.35]);
    k.box(M.darkTrim, [1.1, 0.8, 0.1], [0, 0.55, -d / 2 + 0.68]);
    k.box(ROOM_LAMP, [0.7, 0.25, 0.05], [0, 0.3, -d / 2 + 0.66]);
    k.box(M.door, [2.8, 0.14, 0.4], [0, 1.6, -d / 2 + 0.55]);
    deerMount(k, 0, 2.9, -d / 2 + 0.6, 0);
    for (const s of [-1, 1]) {
      deerMount(k, s * (w / 2 - 0.15), 2.5, -1.5, -s * Math.PI / 2);
      deerMount(k, s * (w / 2 - 0.15), 2.5, 1.5, -s * Math.PI / 2);
      k.at([s * 1.6, 0, -d * 0.05], -s * 0.6, () => {
        k.solid([1.0, 0.9, 0.95], [0, 0.45, 0]);
        k.box(LEATHER, [0.95, 0.45, 0.9], [0, 0.23, 0]);
        k.box(LEATHER, [0.95, 0.6, 0.2], [0, 0.75, -0.35]);
        for (const e of [-1, 1]) k.box(LEATHER, [0.18, 0.62, 0.9], [e * 0.48, 0.31, 0]);
      });
    }
    table(k, 0, d * 0.05, 1.1, 0.6, 0.45);
    // Gun cabinet with glass doors (empty racks) by the side wall.
    k.solid([1.2, 2.0, 0.45], [-w / 2 + 0.9, 1.0, -d / 2 + 0.45]);
    k.box("lumber|#5a4030", [1.2, 2.0, 0.45], [-w / 2 + 0.9, 1.0, -d / 2 + 0.45]);
    k.box(M.windowGlass, [1.0, 1.3, 0.02], [-w / 2 + 0.9, 1.25, -d / 2 + 0.68]);
  } else if (kind === "garage" || kind === "customGarage") {
    // Shop floor: gray epoxy with parking lines, strip lights, a lift.
    k.box("paint|#7f8683|0.3|0.1", [inner(w), 0.03, inner(d)], [0, 0.015, 0]);
    k.box("paint|#e3c13a|0.6", [0.1, 0.005, d * 0.6], [-door / 2 - 0.2, 0.032, d * 0.1]);
    k.box("paint|#e3c13a|0.6", [0.1, 0.005, d * 0.6], [door / 2 + 0.2, 0.032, d * 0.1]);
    interiorSkin(k, w, d, h, door, "ribSteel|#e4e6e4", "paint|#4a5052|0.7");
    wallTrim(k, w, d, h, door, "paint|#3a3f42|0.6");
    ceilingLights(k, w, d, h, "strip");
    insideWindows(k, [-d / 4, d / 4].flatMap((z): [number, number, number, number][] => [
      [-(w / 2 - T / 2 - 0.03), kind === "garage" ? 2.1 : 2.2, z, Math.PI / 2],
      [w / 2 - T / 2 - 0.03, kind === "garage" ? 2.1 : 2.2, -z, -Math.PI / 2],
    ]), kind === "garage" ? [1.2, 1.1] : [1.4, 0.9]);
    workbench(k, 0, -d / 2 + 0.6, w * 0.45);
    for (const s of [-1, 1]) toolChest(k, s * (w / 2 - 0.9), -d / 2 + 0.6);
    shelving(k, -w / 2 + 0.5, 0, 3, 0.6, Math.PI / 2);
    for (let i = 0; i < 8; i++)
      k.box(`paint|${["#c8352b", "#2b5ea8", "#e0a526", "#3a3f42"][i % 4]}|0.5`, [0.3, 0.32, 0.32], [-w / 2 + 0.5, [0.32, 0.92, 1.52][i % 3], -1.2 + (i % 4) * 0.8]);
    // Lift and tire rack stand off to the side, clear of the drive-in lane.
    tireRack(k, w / 2 - 0.45, d / 2 - 2.0, Math.PI / 2);
    if (kind === "customGarage") carLift(k, w / 2 - 2.2, -d * 0.15);
    // Air compressor and a creeper.
    k.solid([0.5, 1.2, 0.5], [w / 2 - 0.5, 0.6, -d / 2 + 1.6]);
    k.cylinder("paint|#c4352a|0.45|0.3", 0.22, 0.22, 1.1, [w / 2 - 0.5, 0.6, -d / 2 + 1.6], 14);
    k.box("paint|#2c2f2e|0.9", [1.2, 0.02, 0.9], [w * 0.15, 0.035, 0.5]);
  } else if (kind === "farmBarn") {
    // Straw-bedded floor, box stalls with sliding stall doors, hay, tack.
    k.box(M.concrete, [inner(w), 0.03, inner(d)], [0, 0.015, 0]);
    k.box("straw|#b89a58", [3.6, 0.02, d - 0.6], [w / 2 - 2.0, 0.04, 0]);
    interiorSkin(k, w, d, h, door, "barnBoard|#9a8466");
    ceilingLights(k, w, d, h, "bulb");
    insideWindows(k, [-d / 4, d / 4].map((z): [number, number, number, number] => [-(w / 2 - T / 2 - 0.03), 2.3, z, Math.PI / 2]), [1.0, 1.0]);
    // Exposed rafters and a hayloft floor edge.
    for (let z = -d / 2 + 0.8; z < d / 2; z += 1.6) k.box(M.lumber, [w - T, 0.25, 0.12], [0, h - 0.15, z]);
    for (let i = 0; i < 3; i++) {
      const z = -d / 2 + 1.4 + i * 2.2;
      k.box(M.lumber, [0.08, 1.4, 2.1], [w / 2 - 2.4, 0.7, z]);
      k.solid([0.12, 1.4, 2.1], [w / 2 - 2.4, 0.7, z]);
      for (const y of [0.4, 0.8, 1.2]) k.box(M.lumber, [2.2, 0.16, 0.06], [w / 2 - 1.3, y, z + 1.05]);
      // Stall front: lower boards and black steel bars above.
      for (let b = 0; b < 8; b++) k.pipe(M.darkTrim, [w / 2 - 2.38, 1.4, z - 0.95 + b * 0.27], [w / 2 - 2.38, 2.2, z - 0.95 + b * 0.27], 0.012, 4);
      k.box(M.darkTrim, [0.06, 0.06, 2.1], [w / 2 - 2.38, 2.2, z]);
      // Water bucket and a feed bin in each stall.
      k.cylinder("paint|#2b5ea8|0.5", 0.16, 0.14, 0.3, [w / 2 - 0.4, 1.0, z - 0.6], 12);
      k.box("lumber|#8a6a4c", [0.5, 0.5, 0.8], [w / 2 - 0.5, 0.25, z + 0.3]);
    }
    roundBale(k, -w / 2 + 1.2, 0, -d / 2 + 1.3, 0.75, 1.2, Math.PI / 2);
    roundBale(k, -w / 2 + 2.8, 0, -d / 2 + 1.3, 0.75, 1.2, Math.PI / 2);
    roundBale(k, -w / 2 + 2.0, 1.32, -d / 2 + 1.3, 0.75, 1.2, Math.PI / 2);
    // Square bales stacked by the west wall.
    for (let i = 0; i < 6; i++) {
      const x = -w / 2 + 0.6,
        z = 0.2 + (i % 3) * 0.95,
        y = Math.floor(i / 3) * 0.4;
      k.box("straw|#d9c27e", [0.45, 0.4, 0.9], [x, y + 0.2, z]);
    }
    k.solid([0.5, 0.8, 2.9], [-w / 2 + 0.6, 0.4, 1.15]);
    // Tack wall: saddle racks with saddles and hanging bridles.
    for (const z of [-0.6, 0.3]) {
      k.box(M.lumber, [0.5, 0.08, 0.3], [-w / 2 + 0.4, 1.2, z]);
      k.raw(LEATHER, new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.7, 0.5, 1.2), [-w / 2 + 0.45, 1.25, z]);
    }
    for (const z of [-1.4, -1.2]) k.raw(LEATHER, new THREE.TorusGeometry(0.15, 0.015, 4, 12).rotateY(Math.PI / 2), [-w / 2 + 0.2, 1.7, z]);
  } else {
    const showroom = kind === "dealership" || kind === "boatDealer";
    if (showroom) {
      // Polished showroom tile, a reception desk and a glass sales office.
      tileFloor(k, w, d, 0.9, "paint|#d3d5d4|0.18|0.05", "paint|#a9adac|0.4");
      ceilingLights(k, w, d, h, "troffer");
      salesOffice(k, w / 2 - 3.6, w / 2 - 0.2, -d / 2 + 0.2, -d / 2 + 2.6);
      for (const s of [-1, 1]) chair(k, -w / 2 + 0.7, s * 0.5 + 1.2, Math.PI / 2);
      k.box("paint|#2f3b45|0.6", [0.5, 0.45, 0.5], [-w / 2 + 0.7, 0.22, 1.2]);
    } else {
      // Shop floor: vinyl tile, lay-in ceiling with troffers, slat wall.
      tileFloor(k, w, d, 0.6, "paint|#e2dccd|0.35", "paint|#b8b0a0|0.5");
      dropCeiling(k, w, d, h);
      ceilingLights(k, w, d, h, "troffer");
      k.box("paint|#ece9e2|0.7", [w - T - 0.1, 2.2, 0.03], [0, 1.4, -d / 2 + 0.16]);
      for (let y = 0.5; y < 2.5; y += 0.15) k.box("paint|#c9c4b8|0.7", [w - T - 0.1, 0.02, 0.035], [0, y, -d / 2 + 0.165]);
    }
    interiorSkin(k, w, d, h, door, showroom ? "paint|#f1f1ee|0.6" : "paint|#ece6d6|0.85", undefined, false);
    wallTrim(k, w, d, h, door, "paint|#5b5f5c|0.6");
    // Checkout counter with a register, on the same spot as before.
    checkout(k, -w * 0.15, -d * 0.22, w * 0.45);
    // Shops without stocked shelves keep wall gondolas with goods on them.
    if (!STOCKED.includes(kind) && !showroom)
      for (const s of [-1, 1]) shelving(k, s * (w / 2 - 0.55), -0.3, d * 0.55, 0.6, Math.PI / 2);
    // A welcome mat inside the door.
    k.box("paint|#3a3d3b|0.95", [1.8, 0.012, 1.0], [0, 0.036, d / 2 - 0.8]);
  }
  const solids = k.solids();
  return { parts: k.build({ atlas: true }), solids };
}

const cache = new Map<string, ReturnType<Kit["build"]>>();
const solidCache = new Map<string, Solid[]>();
/** Built once per building kind and size; static thereafter. */
export function hubInterior(kind: string, width: number, depth: number, height = 4.4) {
  const key = `${kind}|${width}|${depth}|${height}`;
  let parts = cache.get(key);
  if (!parts) {
    const built = build(kind, width, depth, height);
    parts = built.parts;
    solidCache.set(key, built.solids);
    cache.set(key, parts);
  }
  return parts;
}

/** The furniture's solid boxes, in the building's own frame. */
export function hubInteriorSolids(kind: string, width: number, depth: number, height = 4.4): Solid[] {
  hubInterior(kind, width, depth, height);
  return solidCache.get(`${kind}|${width}|${depth}|${height}`) ?? [];
}

/**
 * The inside of a house or lodge the player walks into (HomeLife). Furniture
 * sits on the same spots the old blocks did, so every station still lines up:
 * kitchen island at (-3, -4), a bed at (3, -3) and a wardrobe at (4, 4) per
 * bedroom, a rug at each room's middle, the exit door at (-4, 6.9).
 */
export function homeInterior(rooms: number, trophy: boolean) {
  const key = `home|${rooms}|${trophy}`;
  let parts = cache.get(key);
  if (parts) return parts;
  const k = new Kit();
  const width = 12 * rooms,
    cx = width / 2 - 6;
  const wallKey = trophy ? "boardSiding|#9a7652" : "paint|#e4dccb|0.95";
  k.box(trophy ? "woodFloor|#b79670" : "woodFloor|#ffffff", [width, 0.02, 14], [cx, 0.01, 0]);
  // Wall finish, baseboards and crown, just inside the collider walls.
  const inner: [number, number, number, number][] = [
    [cx, -6.89, width, 0],
    [cx, 6.89, width, Math.PI],
    [-5.89, 0, 14, Math.PI / 2],
    [width - 6.11, 0, 14, -Math.PI / 2],
  ];
  for (const [x, z, len, yaw] of inner)
    k.at([x, 0, z], yaw, () => {
      k.box(wallKey, [len, 4, 0.02], [0, 2, 0]);
      k.box(M.trim, [len, 0.16, 0.03], [0, 0.08, 0.02]);
      k.box(M.trim, [len, 0.1, 0.05], [0, 3.92, 0.03]);
      if (!trophy) k.box(M.trim, [len, 0.05, 0.03], [0, 0.95, 0.02]);
    });
  // Daylight windows on the back wall of every room.
  k.at([cx, 0, -6.88], 0, () => {
    for (let i = 0; i < rooms * 2; i++)
      houseWindowInside(k, -width / 2 + 3 + i * 6, 2.1);
  });
  // The front door (the way out), with casing and a brass knob.
  k.at([-4, 0, 6.88], Math.PI, () => {
    k.box("paint|#3e5a4a|0.5", [1.1, 2.15, 0.05], [0, 1.075, 0]);
    for (const y of [0.45, 1.05, 1.7])
      for (const x of [-0.24, 0.24]) k.box("paint|#44604f|0.5", [0.38, y === 1.05 ? 0.42 : 0.5, 0.03], [x, y, 0.035]);
    k.box(M.trim, [1.4, 0.16, 0.05], [0, 2.23, 0.02]);
    for (const s of [-1, 1]) k.box(M.trim, [0.12, 2.15, 0.05], [s * 0.62, 1.075, 0.02]);
    k.box("paint|#c9a86a|0.3|0.85", [0.06, 0.06, 0.08], [0.42, 1.0, 0.06]);
  });
  if (!trophy) {
    // Kitchen island with a stone top and stools; a full kitchen run behind.
    k.box(CABINET, [3, 0.9, 1.2], [-3, 0.45, -4]);
    k.box(M.darkTrim, [3, 0.1, 1.1], [-3, 0.05, -4]);
    k.box(COUNTERTOP, [3.2, 0.05, 1.45], [-3, 0.925, -4]);
    for (let i = 0; i < 5; i++) k.box(M.darkTrim, [0.008, 0.7, 0.01], [-4.5 + i * 0.75, 0.5, -3.39]);
    for (const x of [-4, -3, -2]) {
      k.cylinder("lumber|#8c6a48", 0.19, 0.19, 0.05, [x, 0.66, -2.95], 14);
      for (const a of [0, 1, 2, 3]) {
        const dx = Math.cos(a * (Math.PI / 2) + 0.785) * 0.14,
          dz = Math.sin(a * (Math.PI / 2) + 0.785) * 0.14;
        k.pipe(M.darkTrim, [x + dx * 1.3, 0, -2.95 + dz * 1.3], [x + dx, 0.64, -2.95 + dz], 0.012, 5);
      }
    }
    counter(k, -3, -6.5, 5);
    k.box(CABINET, [5, 0.8, 0.35], [-3, 2.35, -6.7]);
    for (let i = 0; i <= 8; i++) k.box(M.darkTrim, [0.008, 0.76, 0.01], [-5.5 + i * 0.625, 2.35, -6.52]);
    k.box(WHITE_APPLIANCE, [0.9, 1.95, 0.75], [0.1, 0.98, -6.45]);
    k.box(M.darkTrim, [0.02, 0.55, 0.03], [-0.25, 1.25, -6.06]);
    k.box(STEEL, [0.76, 0.03, 0.56], [-3.6, 0.92, -6.48]);
    k.box(STEEL, [0.8, 0.35, 0.5], [-3.6, 1.9, -6.62]);
    for (let r = 0; r < rooms; r++) {
      const ox = r * 12;
      // Bed: frame, headboard, mattress, quilt, two pillows, nightstands.
      k.box("lumber|#8c6a48", [2.5, 0.3, 3.3], [3 + ox, 0.2, -3.05]);
      k.box("lumber|#8c6a48", [2.6, 1.2, 0.1], [3 + ox, 0.6, -4.75]);
      k.box("paint|#f3f1ea|0.95", [2.3, 0.25, 3.1], [3 + ox, 0.47, -3.1]);
      k.box("paint|#3e5d78|0.95", [2.4, 0.08, 2.2], [3 + ox, 0.62, -2.6]);
      k.box("paint|#3e5d78|0.95", [0.06, 0.4, 2.2], [3 + ox - 1.2, 0.45, -2.6]);
      k.box("paint|#3e5d78|0.95", [0.06, 0.4, 2.2], [3 + ox + 1.2, 0.45, -2.6]);
      for (const s of [-1, 1]) {
        k.box("paint|#fbfaf5|0.95", [0.85, 0.16, 0.5], [3 + ox + s * 0.55, 0.68, -4.25]);
        k.box("lumber|#8c6a48", [0.5, 0.6, 0.45], [3 + ox + s * 1.65, 0.3, -4.5]);
        k.cylinder(LAMP, 0.12, 0.17, 0.22, [3 + ox + s * 1.65, 0.98, -4.5], 12, true);
        k.pipe(M.darkTrim, [3 + ox + s * 1.65, 0.6, -4.5], [3 + ox + s * 1.65, 0.9, -4.5], 0.012, 5);
      }
      // Wardrobe with two doors and pulls.
      k.box("lumber|#7a5a3e", [2, 2.4, 1], [4 + ox, 1.2, 4]);
      k.box(M.darkTrim, [0.01, 2.2, 0.02], [4 + ox, 1.2, 3.49]);
      for (const s of [-1, 1]) k.box("paint|#c9a86a|0.3|0.85", [0.03, 0.25, 0.04], [4 + ox + s * 0.09, 1.25, 3.48]);
      // Braided rug with a border.
      k.box(RUG, [4, 0.012, 5], [ox, 0.028, 0]);
      k.box("paint|#d8c9a4|1", [3.4, 0.014, 4.4], [ox, 0.03, 0]);
      k.box("paint|#6f3f30|1", [3, 0.016, 4], [ox, 0.032, 0]);
      floorLamp(k, ox - 4.5, -5.8);
    }
  } else {
    k.box(RUG, [4, 0.012, 5], [0, 0.028, 0]);
    k.box("concrete|#9d9488", [2.6, 2.4, 0.6], [width / 2 - 6, 1.2, -6.55]);
    k.box(M.darkTrim, [1.2, 0.9, 0.1], [width / 2 - 6, 0.6, -6.24]);
    k.box(M.door, [3, 0.14, 0.4], [width / 2 - 6, 1.75, -6.35]);
  }
  parts = k.build({ atlas: true });
  cache.set(key, parts);
  return parts;
}

/** A window seen from indoors: casing, sill and bright daylight glass. */
function houseWindowInside(k: Kit, x: number, y: number) {
  k.box("paint|#d6ebf5|0.3", [1.1, 1.5, 0.02], [x, y, 0.01]);
  k.box(M.trim, [1.4, 0.14, 0.05], [x, y + 0.82, 0.03]);
  for (const s of [-1, 1]) k.box(M.trim, [0.1, 1.5, 0.05], [x + s * 0.6, y, 0.03]);
  k.box(M.trim, [1.5, 0.05, 0.16], [x, y - 0.78, 0.08]);
  k.box(M.trim, [1.1, 0.06, 0.04], [x, y, 0.03]);
  k.box(M.trim, [0.03, 1.5, 0.03], [x, y, 0.03]);
}
