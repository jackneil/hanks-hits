/**
 * The army base's buildings and ground, merged into one draw call per
 * material with the town's geometry kit (components/architecture/kit.ts):
 * weathered concrete, olive and tan corrugated steel, tan block, glass.
 *
 * Coordinates are base-local meters (x east, z south of the base center,
 * y up from the base floor), the same "u, v" used in lib/armyBase.ts.
 */

import * as THREE from "three";
import { Kit, type V3 } from "../architecture/kit";
import {
  ARMY_BASE,
  ARMY_BUILDINGS,
  ARMY_GATE,
  ARMY_HELIPADS,
  GARAGE_COLUMNS,
  ARMY_ROADS,
  ARMY_RUNWAY,
  FLAGPOLE,
  HELIPAD_R,
  PARADE,
  TARGET_HOUSES,
  armyFenceSegments,
  type ArmyBuilding,
} from "../../lib/armyBase";

export const MAT = {
  gravel: "concrete|#b3a789",
  asphalt: "concrete|#56575a",
  pad: "concrete|#c7c1b2",
  concrete: "concrete|#cfc8b8",
  darkConcrete: "concrete|#8e8a80",
  block: "concrete|#c9b58f",
  oliveSteel: "steel|#8f9a6a",
  tanSteel: "steel|#cdbf98",
  roofSteel: "steel|#a8aba2",
  olive: "paint|#4c5632|0.85",
  tan: "paint|#b9a57a|0.85",
  dark: "paint|#2a2d27|0.7|0.2",
  door: "paint|#59613f|0.6|0.35",
  trim: "paint|#e7e3d6|0.6",
  white: "paint|#f2f0e8|0.75",
  yellow: "paint|#e8c22a|0.7",
  galv: "paint|#9fa29c|0.4|0.8",
  earth: "paint|#6c5a3e|1",
  wood: "lumber|#b89670",
  glass: "glass|shop",
  houseGlass: "glass|house",
} as const;

const local = (b: { x: number; z: number }): [number, number] => [
  b.x - ARMY_BASE.x,
  b.z - ARMY_BASE.z,
];

type Opening = { at: number; width: number; bottom: number; top: number; glass?: boolean };

/**
 * A wall along local x (from -len/2 to len/2), its outer face toward +z,
 * with doors and windows cut out of it, glass in the windows and trim.
 */
function wall(
  k: Kit,
  key: string,
  len: number,
  height: number,
  thick: number,
  openings: Opening[],
  glassKey: string = MAT.glass,
) {
  const sorted = [...openings].sort((a, b) => a.at - b.at);
  let x = -len / 2;
  for (const o of sorted) {
    const left = o.at - o.width / 2,
      right = o.at + o.width / 2;
    if (left > x) k.box(key, [left - x, height, thick], [(x + left) / 2, height / 2, 0]);
    if (o.bottom > 0) k.box(key, [o.width, o.bottom, thick], [o.at, o.bottom / 2, 0]);
    if (o.top < height) k.box(key, [o.width, height - o.top, thick], [o.at, (height + o.top) / 2, 0]);
    if (o.glass) {
      k.box(glassKey, [o.width - 0.1, o.top - o.bottom - 0.1, 0.04], [o.at, (o.top + o.bottom) / 2, 0]);
      k.box(MAT.dark, [o.width + 0.1, 0.08, thick + 0.08], [o.at, o.bottom, 0]);
      k.box(MAT.dark, [0.06, o.top - o.bottom, thick + 0.04], [o.at, (o.top + o.bottom) / 2, 0]);
    }
    x = right;
  }
  if (x < len / 2) k.box(key, [len / 2 - x, height, thick], [(x + len / 2) / 2, height / 2, 0]);
}

/** Four walls of a box building; the door side gets `doorOpenings`. */
function shell(
  k: Kit,
  b: ArmyBuilding,
  key: string,
  height: number,
  windows: (len: number) => Opening[],
  doorOpenings: Opening[],
  glassKey: string = MAT.glass,
) {
  const sides: { yaw: number; len: number; off: V3; side: ArmyBuilding["door"] }[] = [
    { yaw: 0, len: b.w, off: [0, 0, b.d / 2], side: "s" },
    { yaw: Math.PI, len: b.w, off: [0, 0, -b.d / 2], side: "n" },
    { yaw: Math.PI / 2, len: b.d, off: [b.w / 2, 0, 0], side: "e" },
    { yaw: -Math.PI / 2, len: b.d, off: [-b.w / 2, 0, 0], side: "w" },
  ];
  for (const s of sides)
    k.at(s.off, s.yaw, () =>
      wall(k, key, s.len, height, 0.3, [...windows(s.len), ...(b.door === s.side ? doorOpenings : [])].filter(
        (o, i, all) => all.every((p, j) => j >= i || Math.abs(p.at - o.at) > (p.width + o.width) / 2 + 0.2),
      ), glassKey),
    );
}

const windowRow = (len: number, every: number, bottom: number, top: number, skip = 0): Opening[] => {
  const n = Math.max(1, Math.floor((len - 2) / every));
  return Array.from({ length: n }, (_, i) => ({
    at: -((n - 1) * every) / 2 + i * every,
    width: 1.1,
    bottom,
    top,
    glass: true,
  })).filter((o) => Math.abs(o.at) >= skip);
};

/** A low-pitched steel gable roof along x, with fascia trim. */
function gableRoof(k: Kit, w: number, d: number, eave: number, rise: number, key: string, overhang = 0.5) {
  const half = d / 2 + overhang,
    slope = Math.hypot(half, rise),
    pitch = Math.atan2(rise, half);
  for (const s of [-1, 1])
    k.box(key, [w + overhang * 2, 0.12, slope], [0, eave + rise / 2, (s * half) / 2], { rot: [s * pitch, 0, 0], localUV: true, swap: true });
  // Gable ends.
  for (const s of [-1, 1])
    k.at([(s * w) / 2, 0, 0], Math.PI / 2, () =>
      k.prism(MAT.tanSteel, [[-d / 2, eave], [d / 2, eave], [0, eave + rise]], 0.12, -0.06),
    );
}

function flatRoof(k: Kit, w: number, d: number, h: number) {
  k.box(MAT.darkConcrete, [w + 0.3, 0.3, d + 0.3], [0, h + 0.15, 0]);
  k.box(MAT.trim, [w + 0.4, 0.12, d + 0.4], [0, h + 0.3, 0]);
  // Rooftop units.
  k.box(MAT.galv, [1.8, 1, 1.4], [w * 0.2, h + 0.8, -d * 0.15]);
  k.box(MAT.galv, [1.2, 0.8, 1.2], [-w * 0.25, h + 0.7, d * 0.1]);
}

function archShell(k: Kit, w: number, d: number, h: number, key: string, openFront: boolean) {
  // Half cylinder along z, squashed to the hangar's height (Quonset style).
  const g = new THREE.CylinderGeometry(w / 2, w / 2, d, 40, 1, true, -Math.PI / 2, Math.PI)
    .rotateX(-Math.PI / 2)
    .scale(1, (h / (w / 2)), 1);
  const uv = g.attributes.uv;
  const arc = Math.PI * (w / 2 + h) * 0.5;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getY(i) * d) / 2, (uv.getX(i) * arc) / 2);
  k.raw(key, g);
  // The back end wall (and the front around a big door when closed).
  const end = new THREE.Shape();
  end.moveTo(-w / 2, 0);
  for (let i = 0; i <= 24; i++) {
    const a = Math.PI - (i / 24) * Math.PI;
    end.lineTo(Math.cos(a) * (w / 2), Math.sin(a) * h);
  }
  end.lineTo(-w / 2, 0);
  const back = new THREE.ShapeGeometry(end);
  back.translate(0, 0, -d / 2);
  k.place(MAT.tanSteel, back);
  const back2 = new THREE.ShapeGeometry(end).rotateY(Math.PI).translate(0, 0, -d / 2 + 0.05);
  k.place(MAT.tanSteel, back2);
  if (!openFront) {
    const front = new THREE.ShapeGeometry(end).translate(0, 0, d / 2);
    k.place(MAT.tanSteel, front);
  }
  // Ribs every 3 m.
  for (let z = -d / 2 + 1.5; z < d / 2; z += 3)
    k.raw(
      MAT.dark,
      new THREE.TorusGeometry(w / 2 + 0.04, 0.05, 4, 32, Math.PI)
        .scale(1, h / (w / 2), 1)
        .translate(0, 0, z),
    );
}

function guardTower(k: Kit) {
  for (const x of [-1.6, 1.6])
    for (const z of [-1.6, 1.6]) k.beam(MAT.wood, [x, 0, z], [x * 0.8, 6, z * 0.8], 0.25);
  // Cross bracing.
  for (const s of [-1, 1]) {
    k.beam(MAT.wood, [-1.6, 0.5, s * 1.6], [1.4, 5.5, s * 1.4], 0.12);
    k.beam(MAT.wood, [s * 1.6, 0.5, -1.6], [s * 1.4, 5.5, 1.4], 0.12);
  }
  k.box(MAT.wood, [3.6, 0.2, 3.6], [0, 6, 0]);
  // Cabin: half walls of plywood, then open windows, then a steel roof.
  for (const s of [-1, 1]) {
    k.box(MAT.olive, [3.6, 1.1, 0.1], [0, 6.65, s * 1.75]);
    k.box(MAT.olive, [0.1, 1.1, 3.6], [s * 1.75, 6.65, 0]);
  }
  for (const x of [-1.7, 1.7]) for (const z of [-1.7, 1.7]) k.box(MAT.wood, [0.15, 2.0, 0.15], [x, 7.2, z]);
  k.box(MAT.roofSteel, [4.4, 0.12, 4.4], [0, 8.25, 0], { rot: [0, 0, 0.05] });
  // Ladder and the searchlight.
  for (const x of [-0.25, 0.25]) k.beam(MAT.galv, [x, 0, 2.4], [x, 6, 1.8], 0.06);
  for (let i = 1; i < 12; i++) k.box(MAT.galv, [0.5, 0.04, 0.04], [0, i * 0.5, 2.4 - i * 0.05]);
  k.cylinder(MAT.dark, 0.2, 0.22, 0.35, [1.2, 8.55, 1.2], 12);
}

/** Every building on the base. */
export function armyArchitecture(): { key: string; geometry: THREE.BufferGeometry }[] {
  const k = new Kit();

  // ---------------- Ground ----------------
  const H = ARMY_BASE.half;
  k.box(MAT.gravel, [H * 2, 0.04, H * 2], [0, 0.02, 0]);
  // The parade ground, and the paving under the base streets. The streets
  // are real roads (lib/armyBase.ts ARMY_ROADS in the road network): the road
  // renderer paints their lines, and this asphalt (exactly as wide) sits under
  // them so the gravel yard does not hide the pavement.
  k.box(MAT.asphalt, [PARADE.half * 2, 0.05, PARADE.half * 2], [0, 0.045, 0]);
  for (const r of ARMY_ROADS) {
    if (r.dirt) continue;
    r.points.slice(1).forEach((b, i) => {
      const [ax, az] = local(r.points[i]),
        [bx, bz] = local(b);
      const len = Math.hypot(bx - ax, bz - az);
      k.box(MAT.asphalt, [r.half * 2, 0.05, len + r.half], [(ax + bx) / 2, 0.044, (az + bz) / 2], {
        rot: [0, Math.atan2(bx - ax, bz - az), 0],
      });
    });
  }
  // Parade ground edge stripes.
  for (const s of [-1, 1]) {
    k.box(MAT.white, [PARADE.half * 2, 0.02, 0.25], [0, 0.08, s * (PARADE.half - 1)]);
    k.box(MAT.white, [0.25, 0.02, PARADE.half * 2], [s * (PARADE.half - 1), 0.08, 0]);
  }
  // Store lot and motor pool apron.
  k.box(MAT.pad, [80, 0.05, 16], [-100, 0.05, 24]);
  k.box(MAT.pad, [30, 0.05, 50], [66, 0.05, 63]);
  // Army Bucky's (lib/armyBase.ts ARMY_BUCKYS) is drawn by components/Buckys.tsx;
  // nothing of ours goes on that lot.
  // The airstrip with its markings.
  const [rx, rz] = local(ARMY_RUNWAY);
  k.box(MAT.asphalt, [ARMY_RUNWAY.length, 0.05, ARMY_RUNWAY.width], [rx, 0.05, rz]);
  for (let x = -ARMY_RUNWAY.length / 2 + 20; x < ARMY_RUNWAY.length / 2 - 20; x += 12)
    k.box(MAT.white, [6, 0.02, 0.4], [rx + x + 3, 0.085, rz]);
  for (const s of [-1, 1]) {
    k.box(MAT.white, [ARMY_RUNWAY.length - 4, 0.02, 0.3], [rx, 0.085, rz + s * (ARMY_RUNWAY.width / 2 - 1)]);
    for (let i = 0; i < 6; i++)
      k.box(MAT.white, [8, 0.02, 0.8], [rx + s * (ARMY_RUNWAY.length / 2 - 8), 0.085, rz - 7 + i * 2.8]);
  }
  // Helipads: a concrete disc, a white ring and a big H.
  for (const h of ARMY_HELIPADS) {
    const [hx, hz] = local(h);
    k.cylinder(MAT.pad, HELIPAD_R, HELIPAD_R, 0.08, [hx, 0.05, hz], 32);
    k.raw(MAT.white, new THREE.RingGeometry(HELIPAD_R - 0.9, HELIPAD_R - 0.5, 40).rotateX(-Math.PI / 2), [hx, 0.1, hz]);
    k.box(MAT.white, [0.6, 0.02, 4.4], [hx - 1.4, 0.1, hz]);
    k.box(MAT.white, [0.6, 0.02, 4.4], [hx + 1.4, 0.1, hz]);
    k.box(MAT.white, [2.4, 0.02, 0.6], [hx, 0.1, hz]);
  }
  // The helipad apron and hangar aprons.
  k.box(MAT.pad, [80, 0.05, 30], [45, 0.048, -103]);

  // ---------------- Buildings ----------------
  for (const b of ARMY_BUILDINGS) {
    const [x, z] = local(b);
    k.at([x, 0, z], 0, () => {
      switch (b.kind) {
        case "house": {
          k.box(MAT.darkConcrete, [b.w + 0.6, 0.35, b.d + 0.6], [0, 0.17, 0]);
          shell(k, b, "brick|#d9c3a0", b.h, (len) => windowRow(len, 3.2, 1.0, 2.3, 1.2), [
            { at: 0, width: 1.2, bottom: 0.35, top: 2.4 },
          ], MAT.houseGlass);
          gableRoof(k, b.w, b.d, b.h, 1.6, MAT.oliveSteel);
          k.box(MAT.door, [1.1, 2.0, 0.08], [0, 1.35, b.d / 2 - 0.05]);
          // Porch roof on posts, steps.
          k.box(MAT.roofSteel, [4, 0.1, 2.2], [0, 2.9, b.d / 2 + 1.1], { rot: [0.1, 0, 0] });
          for (const s of [-1, 1]) k.box(MAT.wood, [0.15, 2.8, 0.15], [s * 1.8, 1.4, b.d / 2 + 2.0]);
          k.box(MAT.concrete, [3, 0.3, 1.4], [0, 0.15, b.d / 2 + 0.8]);
          // Chimney pipe and a sign over the door.
          k.cylinder(MAT.galv, 0.15, 0.15, 2.2, [b.w * 0.3, b.h + 1.3, -1], 10);
          break;
        }
        case "garage": {
          // The garage ROOMS (lib/armyBase.ts GARAGE_ROOMS): four walk-in
          // bays, wide open on the road (south) side,
          // with walls between them. Your stored rides park inside.
          shell(k, b, MAT.oliveSteel, b.h, () => [], GARAGE_COLUMNS.map((at) => ({ at, width: 7.4, bottom: 0, top: 6.8 })));
          k.box(MAT.roofSteel, [b.w + 0.6, 0.15, b.d + 0.6], [0, b.h + 0.08, 0]);
          k.box(MAT.concrete, [b.w - 0.4, 0.1, b.d - 0.4], [0, 0.05, 0]);
          for (const dx of [-8.5, 0, 8.5]) k.box(MAT.tanSteel, [0.2, b.h - 0.4, b.d - 0.6], [dx, (b.h - 0.4) / 2, 0]);
          for (const dx of GARAGE_COLUMNS)
            for (const dz of [-8.25, 0.25, 8.75]) k.box(MAT.yellow, [6.4, 0.02, 0.12], [dx, 0.11, dz]);
          for (const dx of GARAGE_COLUMNS) k.box(MAT.white, [0.4, 0.1, b.d - 4], [dx, b.h - 0.3, 0]);
          k.box(MAT.concrete, [b.w + 2, 0.12, 4], [0, 0.06, b.d / 2 + 2]);
          break;
        }
        case "store": {
          k.box(MAT.concrete, [b.w, 0.12, b.d], [0, 0.06, 0]);
          // Glass storefront on the north (road) side with a wide door.
          shell(k, b, MAT.block, b.h, (len) => (len === b.w ? [] : windowRow(len, 4, 1.5, 3.4)), [
            { at: 0, width: 6, bottom: 0, top: 3.6 },
            { at: -9, width: 7, bottom: 0.6, top: 3.6, glass: true },
            { at: 9, width: 7, bottom: 0.6, top: 3.6, glass: true },
          ]);
          flatRoof(k, b.w, b.d, b.h);
          // Awning over the entrance and a sign band.
          k.box(MAT.olive, [b.w + 0.4, 0.25, 1.4], [0, 3.95, -b.d / 2 - 0.7]);
          // Inside: a sales counter, display racks along the walls.
          k.box(MAT.wood, [5, 1.05, 1], [0, 0.6, b.d / 2 - 3]);
          k.box(MAT.dark, [5.2, 0.06, 1.2], [0, 1.15, b.d / 2 - 3]);
          for (const s of [-1, 1]) {
            k.box(MAT.galv, [0.6, 2.2, 8], [s * (b.w / 2 - 0.8), 1.2, 2]);
            for (let y = 0.5; y < 2.3; y += 0.6) k.box(MAT.olive, [0.5, 0.25, 7.6], [s * (b.w / 2 - 0.8), y, 2]);
          }
          break;
        }
        case "canopy": {
          for (const px of [-b.w / 2, 0, b.w / 2])
            for (const pz of [-b.d / 2, b.d / 2]) k.box(MAT.galv, [0.18, b.h, 0.18], [px, b.h / 2, pz]);
          k.box(MAT.galv, [b.w, 0.15, 0.15], [0, b.h, -b.d / 2]);
          k.box(MAT.galv, [b.w, 0.15, 0.15], [0, b.h, b.d / 2]);
          k.box(MAT.concrete, [b.w + 2, 0.1, b.d + 2], [0, 0.07, 0]);
          // The kiosk: a little booth with a screen.
          k.box(MAT.olive, [1.4, 1.3, 0.8], [0, 0.65, -3]);
          k.box(MAT.dark, [1.0, 0.7, 0.08], [0, 1.6, -2.75], { rot: [-0.3, 0, 0] });
          break;
        }
        case "command": {
          k.box(MAT.darkConcrete, [b.w + 0.6, 0.3, b.d + 0.6], [0, 0.15, 0]);
          shell(k, b, MAT.concrete, b.h, (len) => [
            ...windowRow(len, 2.6, 1.0, 2.8, 2),
            ...windowRow(len, 2.6, 5.3, 7.2),
          ], []);
          for (let y = 4.2; y < 4.6; y += 0.3) k.box(MAT.darkConcrete, [b.w + 0.2, 0.18, b.d + 0.2], [0, y, 0]);
          flatRoof(k, b.w, b.d, b.h);
          // Antenna mast and dishes on the roof.
          k.beam(MAT.galv, [b.w * 0.35, b.h, b.d * 0.2], [b.w * 0.35, b.h + 9, b.d * 0.2], 0.12);
          for (let i = 1; i < 4; i++) k.box(MAT.galv, [1.6 - i * 0.3, 0.06, 0.06], [b.w * 0.35, b.h + i * 2.2, b.d * 0.2]);
          k.raw(MAT.white, new THREE.SphereGeometry(1.2, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4).rotateX(-1.2), [-b.w * 0.3, b.h + 1.6, b.d * 0.15]);
          // Entrance canopy (north side) and steps.
          k.box(MAT.olive, [6, 0.3, 2.4], [0, 3.2, -b.d / 2 - 1.2]);
          k.box(MAT.door, [2.2, 2.4, 0.1], [0, 1.5, -b.d / 2 - 0.1]);
          break;
        }
        case "barracks": {
          k.box(MAT.darkConcrete, [b.w + 0.5, 0.4, b.d + 0.5], [0, 0.2, 0]);
          shell(k, b, MAT.block, b.h - 0.4, (len) => windowRow(len, 2.8, 1.1, 2.3), []);
          gableRoof(k, b.w, b.d, b.h - 0.4, 1.3, MAT.oliveSteel);
          for (const dx of [-b.w / 4, b.w / 4]) {
            k.box(MAT.door, [1.1, 2.1, 0.08], [dx, 1.45, -b.d / 2 - 0.1]);
            k.box(MAT.concrete, [2.2, 0.4, 1.4], [dx, 0.2, -b.d / 2 - 0.7]);
          }
          break;
        }
        case "shed": {
          for (const pz of [-b.d / 2, 0, b.d / 2]) k.box(MAT.galv, [0.25, b.h, 0.25], [-b.w / 2 + 0.2, b.h / 2, pz]);
          k.box(MAT.oliveSteel, [0.15, b.h, b.d], [b.w / 2, b.h / 2, 0]);
          k.box(MAT.oliveSteel, [b.w, b.h, 0.15], [0, b.h / 2, -b.d / 2]);
          k.box(MAT.oliveSteel, [b.w, b.h, 0.15], [0, b.h / 2, b.d / 2]);
          k.box(MAT.roofSteel, [b.w + 1, 0.12, b.d + 1], [0, b.h + 0.2, 0], { rot: [0, 0, 0.06] });
          k.box(MAT.concrete, [b.w, 0.1, b.d], [0, 0.07, 0]);
          // Tool benches along the back wall.
          k.box(MAT.olive, [0.8, 1, b.d - 2], [b.w / 2 - 0.6, 0.5, 0]);
          break;
        }
        case "hut": {
          // A Quonset briefing hut, open at its west end.
          k.box(MAT.concrete, [b.w + 1, 0.15, b.d + 1], [0, 0.07, 0]);
          k.at([0, 0, 0], Math.PI / 2, () => archShell(k, b.d, b.w, b.h, MAT.oliveSteel, true));
          // Inside: the radio table, a map board, benches.
          k.box(MAT.wood, [1.8, 0.85, 0.9], [2.6, 0.45, 0]);
          k.box(MAT.dark, [0.7, 0.45, 0.45], [2.6, 1.1, -0.1]);
          k.box(MAT.galv, [0.04, 1.1, 0.04], [2.85, 1.6, 0.25]);
          k.box(MAT.white, [0.05, 1.3, 2.4], [b.w / 2 - 0.25, 1.6, 0]);
          for (const s of [-1, 1]) k.box(MAT.wood, [2.6, 0.45, 0.4], [-0.6, 0.25, s * 1.6]);
          break;
        }
        case "booth": {
          shell(k, b, MAT.tan, 2.5, () => [{ at: 0, width: 1.6, bottom: 1.0, top: 2.1, glass: true }], [
            { at: 0, width: 0.9, bottom: 0, top: 2.1 },
          ]);
          k.box(MAT.roofSteel, [b.w + 0.6, 0.15, b.d + 0.6], [0, 2.6, 0]);
          break;
        }
        case "tower":
          guardTower(k);
          break;
        case "firing": {
          for (const pz of [-b.d / 2, -b.d / 4, 0, b.d / 4, b.d / 2]) k.box(MAT.wood, [0.2, b.h, 0.2], [b.w / 2 - 0.3, b.h / 2, pz]);
          for (const pz of [-b.d / 2, 0, b.d / 2]) k.box(MAT.wood, [0.2, b.h + 0.4, 0.2], [-b.w / 2 + 0.3, (b.h + 0.4) / 2, pz]);
          k.box(MAT.roofSteel, [b.w + 0.6, 0.12, b.d + 0.6], [0, b.h + 0.25, 0], { rot: [0, 0, -0.07] });
          k.box(MAT.concrete, [b.w, 0.12, b.d], [0, 0.07, 0]);
          // Shooting benches and lane numbers.
          for (let i = 0; i < 6; i++) k.box(MAT.wood, [0.9, 0.85, 1.6], [b.w / 2 - 1, 0.45, -b.d / 2 + 3 + i * 5.6]);
          break;
        }
        case "radar": {
          for (const sx of [-1, 1])
            for (const sz of [-1, 1]) k.beam(MAT.galv, [sx * 2.6, 0, sz * 2.6], [sx * 0.9, 12, sz * 0.9], 0.18);
          for (let y = 2; y < 12; y += 2.5)
            for (const s of [-1, 1]) {
              const w = 2.6 - (y / 12) * 1.7;
              k.beam(MAT.galv, [-w, y, s * w], [w, y + 2.4, s * w], 0.08);
              k.beam(MAT.galv, [s * w, y, -w], [s * w, y + 2.4, w], 0.08);
            }
          k.box(MAT.olive, [2.6, 1.8, 2.6], [0, 12.9, 0]);
          break;
        }
        case "fuel": {
          for (const dx of [-10, 0, 10]) {
            k.cylinder(MAT.white, 3.8, 3.8, 5.6, [dx, 2.8, 0], 28);
            k.cylinder(MAT.galv, 3.9, 3.9, 0.25, [dx, 5.7, 0], 28);
            k.beam(MAT.galv, [dx + 3.9, 0, 0], [dx + 3.9, 5.8, 0], 0.08);
          }
          k.pipe(MAT.galv, [-14, 0.8, 4.5], [14, 0.8, 4.5], 0.15);
          // A low concrete spill wall around the tanks.
          for (const s of [-1, 1]) {
            k.box(MAT.darkConcrete, [b.w + 2, 0.9, 0.3], [0, 0.45, s * (b.d / 2 + 1)]);
            k.box(MAT.darkConcrete, [0.3, 0.9, b.d + 2], [s * (b.w / 2 + 1), 0.45, 0]);
          }
          break;
        }
        case "berm": {
          k.prism(MAT.earth, [[-b.w / 2 - 2, 0], [b.w / 2 + 2, 0], [b.w / 4, b.h], [-b.w / 4, b.h]], b.d, -b.d / 2);
          break;
        }
        case "hangar": {
          k.box(MAT.concrete, [b.w, 0.12, b.d + 4], [0, 0.07, -2]);
          archShell(k, b.w, b.d, b.h, MAT.tanSteel, true);
          // Big sliding doors folded open at the sides.
          for (const s of [-1, 1]) k.box(MAT.oliveSteel, [4, 7, 0.2], [s * (b.w / 2 - 2.5), 3.5, -b.d / 2 - 0.3]);
          k.box(MAT.olive, [b.w * 0.5, 1.2, 0.2], [0, b.h * 0.72, -b.d / 2 - 0.2]);
          break;
        }
      }
    });
  }

  // ---------------- The fence ----------------
  for (const s of armyFenceSegments()) {
    const [x1, z1] = local({ x: s.x1, z: s.z1 }),
      [x2, z2] = local({ x: s.x2, z: s.z2 });
    const len = Math.hypot(x2 - x1, z2 - z1),
      n = Math.max(1, Math.round(len / 3.5));
    const nx = (z2 - z1) / len,
      nz = -(x2 - x1) / len; // outward-ish normal (for the barbed wire arms)
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        x = x1 + (x2 - x1) * t,
        z = z1 + (z2 - z1) * t;
      k.cylinder(MAT.galv, 0.045, 0.045, 2.6, [x, 1.3, z], 6);
      k.beam(MAT.galv, [x, 2.55, z], [x + nx * 0.45, 3.0, z + nz * 0.45], 0.04);
    }
    for (const [h, out] of [[2.62, 0.12], [2.8, 0.25], [2.97, 0.4]] as const)
      k.beam(MAT.galv, [x1 + nx * out, h, z1 + nz * out], [x2 + nx * out, h, z2 + nz * out], 0.025);
    k.beam(MAT.galv, [x1, 2.5, z1], [x2, 2.5, z2], 0.04);
    k.beam(MAT.galv, [x1, 0.08, z1], [x2, 0.08, z2], 0.03);
  }
  // Concertina coils on top of the gate posts and gate pillars.
  const g = local({ x: ARMY_BASE.x - ARMY_BASE.half, z: ARMY_BASE.z });
  for (const s of [-1, 1]) {
    k.box(MAT.darkConcrete, [0.8, 3.2, 0.8], [g[0], 1.6, g[1] + s * 7.4]);
    k.box(MAT.yellow, [0.82, 0.3, 0.82], [g[0], 2.2, g[1] + s * 7.4]);
  }
  return k.build();
}

/** Fence and building colliders, as center + half sizes in base-local meters. */
/**
 * The closed gate's collider (base-local), or null once the base is yours.
 * It fills the whole gap in the west fence, so nobody walks or drives in.
 */
export function gateCollider(owned: boolean): { at: V3; half: V3 } | null {
  if (owned) return null;
  const [x, z] = local(ARMY_GATE);
  return { at: [x + 0.6, 2, z], half: [0.6, 2, ARMY_GATE.halfWidth + 0.3] };
}

export function armyColliders(): { at: V3; half: V3 }[] {
  const out: { at: V3; half: V3 }[] = [];
  for (const b of ARMY_BUILDINGS) {
    const [x, z] = local(b);
    if (b.kind === "canopy") {
      // The posts and the kiosk booth.
      for (const px of [-b.w / 2, 0, b.w / 2])
        for (const pz of [-b.d / 2, b.d / 2]) out.push({ at: [x + px, b.h / 2, z + pz], half: [0.15, b.h / 2, 0.15] });
      out.push({ at: [x, 0.65, z - 3], half: [0.7, 0.65, 0.4] });
      continue;
    }
    if (b.kind === "firing") continue;
    if (b.kind === "tower") {
      out.push({ at: [x, 4, z], half: [1.7, 4, 1.7] });
      continue;
    }
    if (b.kind === "garage") {
      // Walk-in rooms: back, side and in-between walls, and the front wall
      // only between the four open bays.
      const h = b.h / 2,
        t = 0.2;
      out.push({ at: [x, h, z - b.d / 2], half: [b.w / 2, h, t] });
      for (const sx of [-1, 1]) out.push({ at: [x + (sx * b.w) / 2, h, z], half: [t, h, b.d / 2] });
      for (const dx of [-8.5, 0, 8.5]) out.push({ at: [x + dx, h, z], half: [0.15, h, b.d / 2 - 0.3] });
      const edges = [-b.w / 2, ...GARAGE_COLUMNS.flatMap((c) => [c - 3.7, c + 3.7]), b.w / 2];
      for (let i = 0; i < edges.length; i += 2) {
        const a = edges[i],
          c = edges[i + 1];
        if (c - a > 0.05) out.push({ at: [x + (a + c) / 2, h, z + b.d / 2], half: [(c - a) / 2, h, t] });
      }
      // Above the bay doors.
      out.push({ at: [x, b.h - 1, z + b.d / 2], half: [b.w / 2, 1, t] });
      continue;
    }
    if (b.door && (b.kind === "store" || b.kind === "hut" || b.kind === "shed" || b.kind === "hangar")) {
      // Walk-in: three walls plus the front either side of the opening.
      const t = 0.2,
        h = b.h / 2,
        doorHalf =
          b.kind === "store" ? 3 : b.kind === "hut" ? 1.4 : b.kind === "hangar" ? b.w / 2 - 1.2 : b.d / 2;
      const walls: { at: V3; half: V3 }[] = [];
      const sides = { n: [0, -b.d / 2], s: [0, b.d / 2], e: [b.w / 2, 0], w: [-b.w / 2, 0] } as const;
      for (const [side, [ox, oz]] of Object.entries(sides) as [keyof typeof sides, readonly [number, number]][]) {
        const alongX = side === "n" || side === "s";
        const len = alongX ? b.w : b.d;
        if (side === b.door) {
          const piece = (len / 2 - doorHalf) / 2;
          if (piece > 0.05)
            for (const s of [-1, 1]) {
              const off = s * (doorHalf + piece);
              walls.push({
                at: [x + ox + (alongX ? off : 0), h, z + oz + (alongX ? 0 : off)],
                half: alongX ? [piece, h, t] : [t, h, piece],
              });
            }
        } else
          walls.push({ at: [x + ox, h, z + oz], half: alongX ? [len / 2, h, t] : [t, h, len / 2] });
      }
      out.push(...walls);
      continue;
    }
    out.push({ at: [x, b.h / 2, z], half: [b.w / 2, b.h / 2, b.d / 2] });
  }
  // Target houses (solid; when one is blown up its rubble still blocks).
  for (const h of TARGET_HOUSES) {
    const [x, z] = local(h);
    out.push({ at: [x, h.h / 2, z], half: [h.w / 2, h.h / 2, h.d / 2] });
  }
  // The flagpole.
  {
    const [x, z] = local(FLAGPOLE);
    out.push({ at: [x, 6, z], half: [0.2, 6, 0.2] });
  }
  for (const s of armyFenceSegments()) {
    const [x1, z1] = local({ x: s.x1, z: s.z1 }),
      [x2, z2] = local({ x: s.x2, z: s.z2 });
    out.push({
      at: [(x1 + x2) / 2, 1.5, (z1 + z2) / 2],
      half: [Math.max(0.15, Math.abs(x2 - x1) / 2), 1.5, Math.max(0.15, Math.abs(z2 - z1) / 2)],
    });
  }
  return out;
}
