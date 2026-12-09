import * as THREE from "three";
import { Kit, type Solid, type V3 } from "./kit";
import { M } from "./parts";

/**
 * Farm grain storage built like the real thing: corrugated galvanized bins
 * with stiffeners, a ~30 degree conical roof, peak collar, roof and wall
 * ladders with a safety cage, aeration fans, and a country elevator with a
 * bucket-elevator leg tower, spouts, a catwalk, a dump pit and a truck scale.
 * Sizes match the colliders in Fields.tsx exactly.
 */
const BIN = "steel|#eef0ec";
const ROOF = "steel|#e2e5e1";
const RAIL = "paint|#b9bcb7|0.4|0.75";
const DARK = "paint|#3a3e3c|0.55|0.4";
const FAN = "paint|#c9ccc6|0.45|0.5";

type BinOpts = {
  ladder?: number | null;
  fan?: number | null;
  roofLadder?: boolean;
  pad?: boolean;
};

/** One bin standing at `at` (ground level), wall from 0 to `eave`. */
export function grainBin(k: Kit, at: V3, r: number, eave: number, o: BinOpts = {}) {
  k.at(at, 0, () => {
    if (o.pad !== false) k.cylinder(M.concrete, r + 0.55, r + 0.65, 0.35, [0, 0.08, 0], 40);
    k.ring(BIN, r, eave - 0.2, [0, 0.1 + (eave - 0.2) / 2, 0], 40);
    // Inside face so the open-ended wall never shows the sky through it.
    const inner = new THREE.CylinderGeometry(r - 0.01, r - 0.01, eave - 0.2, 24, 1, true);
    inner.index && inner.setIndex(Array.from(inner.index.array).reverse());
    k.raw(DARK, inner, [0, 0.1 + (eave - 0.2) / 2, 0]);
    // Vertical stiffeners and the bolted ring seams between sheet courses.
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      k.at([Math.cos(a) * (r + 0.025), 0, Math.sin(a) * (r + 0.025)], -a, () =>
        k.box(RAIL, [0.06, eave - 0.3, 0.05], [0, (eave - 0.3) / 2 + 0.2, 0]),
      );
    }
    for (let y = 1.1; y < eave - 0.2; y += 1.1)
      k.raw(RAIL, new THREE.TorusGeometry(r + 0.008, 0.018, 4, 48).rotateX(Math.PI / 2), [0, y, 0]);
    k.raw(RAIL, new THREE.TorusGeometry(r + 0.05, 0.06, 6, 48).rotateX(Math.PI / 2), [0, eave, 0]);
    // Roof: steel cone, closed underneath, with the peak collar and vent.
    const rr = r + 0.28,
      rise = rr * 0.58;
    k.cone(ROOF, rr, rise, [0, eave + rise / 2 - 0.05, 0], 40);
    k.raw(DARK, new THREE.CircleGeometry(rr, 32).rotateX(Math.PI / 2), [0, eave - 0.04, 0]);
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      k.beam(RAIL, [Math.cos(a) * rr, eave - 0.03, Math.sin(a) * rr], [Math.cos(a) * 0.5, eave + rise - 0.31, Math.sin(a) * 0.5], 0.035, 0.03);
    }
    const peak = eave + rise - 0.05;
    k.cylinder(RAIL, 0.5, 0.55, 0.35, [0, peak - 0.25, 0], 20);
    k.raw(ROOF, new THREE.ConeGeometry(0.42, 0.3, 20, 1), [0, peak + 0.06, 0]);
    k.cylinder(DARK, 0.4, 0.4, 0.08, [0, peak - 0.06, 0], 20);
    if (o.roofLadder !== false) {
      // Roof ladder from the eave up to the peak, along +x.
      for (const z of [-0.22, 0.22])
        k.pipe(RAIL, [rr - 0.1, eave + 0.08, z], [0.55, peak - 0.12, z], 0.02, 6);
      const steps = 8;
      for (let i = 1; i < steps; i++) {
        const t = i / steps,
          x = rr - 0.1 + (0.55 - rr + 0.1) * t,
          y = eave + 0.08 + (peak - 0.12 - eave - 0.08) * t;
        k.pipe(RAIL, [x, y + 0.04, -0.22], [x, y + 0.04, 0.22], 0.014, 5);
      }
    }
    if (o.ladder != null) {
      // Caged wall ladder up to the eave.
      const a = o.ladder;
      k.at([Math.cos(a) * r, 0, Math.sin(a) * r], -a + Math.PI / 2, () => {
        for (const x of [-0.22, 0.22]) k.box(RAIL, [0.05, eave - 1.0, 0.05], [x, (eave + 1.0) / 2, 0.28]);
        for (let y = 1.2; y < eave; y += 0.3) k.box(RAIL, [0.44, 0.025, 0.025], [0, y, 0.28]);
        for (let y = 1.2; y < eave; y += 1.2) k.box(RAIL, [0.06, 0.06, 0.32], [0, y, 0.12]);
        for (let y = 2.6; y < eave; y += 0.75) {
          const hoop = new THREE.TorusGeometry(0.36, 0.015, 4, 16, Math.PI).rotateX(Math.PI / 2);
          k.raw(RAIL, hoop, [0, y, 0.28]);
        }
        for (const x of [-0.36, 0, 0.36])
          k.box(RAIL, [0.04, eave - 2.6, 0.012], [x, (eave + 2.6) / 2, x === 0 ? 0.64 : 0.3]);
      });
    }
    if (o.fan != null) {
      // Aeration fan on a transition duct at the foot of the bin.
      const a = o.fan;
      k.at([Math.cos(a) * r, 0, Math.sin(a) * r], -a + Math.PI / 2, () => {
        k.box(FAN, [0.9, 0.7, 0.5], [0, 0.65, 0.2]);
        k.pipe(FAN, [0, 0.7, 0.4], [0, 0.7, 1.15], 0.42, 18);
        k.raw(DARK, new THREE.TorusGeometry(0.38, 0.03, 6, 18), [0, 0.7, 1.16]);
        for (const r2 of [0.12, 0.24]) k.raw(DARK, new THREE.TorusGeometry(r2, 0.012, 4, 14), [0, 0.7, 1.17]);
        k.pipe(DARK, [0, 1.12, 0.7], [0, 1.4, 0.7], 0.16, 12);
        k.box(DARK, [0.6, 0.5, 0.06], [0, 0.4, 0.06]);
        for (const x of [-0.35, 0.35]) k.box(DARK, [0.06, 0.4, 0.06], [x, 0.2, 1.0]);
      });
    }
  });
  return { peak: at[1] + eave + (r + 0.28) * 0.58 - 0.05 };
}

/** The farm silo by the barn: one 5.2 m bin, 10 m to the eave. */
export function farmSiloParts() {
  const k = new Kit();
  grainBin(k, [0, 0, 0], 2.6, 10, { ladder: Math.PI * 0.75, fan: -Math.PI * 0.5 });
  // Bin door near the ground and a portable auger up to the fill cap.
  k.at([0, 0, 2.6], 0, () => {
    k.box(DARK, [0.9, 0.9, 0.05], [0.8, 0.75, 0.04]);
    k.box(RAIL, [1.0, 0.06, 0.07], [0.8, 1.22, 0.05]);
  });
  k.pipe(FAN, [7.2, 0.7, -1.6], [0.55, 12.0, -0.4], 0.13, 12);
  k.pipe(DARK, [7.6, 0.45, -1.68], [7.2, 0.75, -1.6], 0.22, 12);
  k.box(DARK, [0.8, 0.5, 0.8], [7.7, 0.35, -1.7]);
  k.pipe(RAIL, [4.4, 0, -2.4], [4.2, 5.4, -1.1], 0.04, 6);
  k.pipe(RAIL, [4.4, 0, -0.2], [4.2, 5.4, -1.1], 0.04, 6);
  for (const z of [-2.4, -0.2]) k.cylinder(DARK, 0.28, 0.28, 0.16, [4.4, 0.28, z], 14);
  return k.build({ atlas: true });
}

/** The country elevator: three tall bins, the leg tower, spouts and the scale. */
export function elevatorParts() {
  const k = new Kit();
  const bins = [-5, 0, 5];
  let peak = 0;
  bins.forEach((dz, i) =>
    (peak = grainBin(k, [0, 0, dz], 2.3, 12, {
      ladder: i === 2 ? Math.PI * 0.6 : null,
      fan: i === 0 ? Math.PI : null,
      roofLadder: false,
    }).peak),
  );
  // Leg: twin casings from the boot pit to the head, inside a braced tower.
  const lx = 3,
    top = 17;
  for (const z of [-0.32, 0.32]) k.box("paint|#9b3328|0.5|0.35", [0.5, top, 0.5], [lx, top / 2, z]);
  k.box("paint|#9b3328|0.5|0.35", [1.3, 1.1, 1.4], [lx, 0.55, 0]);
  k.box("paint|#9b3328|0.5|0.35", [1.5, 1.4, 1.6], [lx, top + 0.7, 0]);
  k.box(ROOF, [1.7, 0.08, 1.8], [lx, top + 1.45, 0]);
  for (const [cx, cz] of [[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]])
    k.box(RAIL, [0.09, top, 0.09], [lx + cx, top / 2, cz]);
  for (let y = 2; y < top; y += 2.5) {
    for (const s of [-0.75, 0.75]) {
      k.box(RAIL, [1.5, 0.06, 0.06], [lx, y, s]);
      k.box(RAIL, [0.06, 0.06, 1.5], [lx + s, y, 0]);
      k.beam(RAIL, [lx - 0.75, y, s], [lx + 0.75, y + 2.5, s], 0.04, 0.04);
      k.beam(RAIL, [lx + s, y, -0.75], [lx + s, y + 2.5, 0.75], 0.04, 0.04);
    }
  }
  // Tower ladder on the outside face.
  for (const z of [-0.22, 0.22]) k.box(RAIL, [0.05, top - 0.5, 0.05], [lx + 1.1, (top + 0.5) / 2, z]);
  for (let y = 0.8; y < top; y += 0.3) k.box(RAIL, [0.03, 0.025, 0.44], [lx + 1.1, y, 0]);
  // Distributor and gravity spouts down to each bin's peak.
  k.cylinder(RAIL, 0.35, 0.35, 0.5, [lx - 0.9, top + 0.2, 0], 14);
  for (const dz of bins) k.pipe(FAN, [lx - 0.9, top, 0], [0, peak + 0.15, dz], 0.11, 10);
  // Catwalk across the bin tops with handrails, joined to the tower.
  const cy = peak + 0.55;
  k.box(RAIL, [0.8, 0.06, 12.4], [0, cy, 0]);
  k.box(RAIL, [lx - 0.4, 0.06, 0.8], [(lx - 0.4) / 2, cy, 0]);
  for (const s of [-1, 1]) {
    k.pipe(RAIL, [s * 0.4, cy + 1.05, -6.2], [s * 0.4, cy + 1.05, 6.2], 0.022, 6);
    k.pipe(RAIL, [s * 0.4, cy + 0.55, -6.2], [s * 0.4, cy + 0.55, 6.2], 0.016, 6);
    for (let z = -6; z <= 6.01; z += 1.5) k.pipe(RAIL, [s * 0.4, cy, z], [s * 0.4, cy + 1.05, z], 0.02, 6);
    k.box(RAIL, [0.04, 0.12, 12.4], [s * 0.4, cy - 0.15, 0]);
  }
  for (const z of [-6.2, 6.2]) k.pipe(RAIL, [-0.4, cy + 1.05, z], [0.4, cy + 1.05, z], 0.022, 6);
  for (const dz of [-2.5, 2.5]) k.beam(RAIL, [0, peak - 0.1, dz], [0, cy - 0.03, dz], 0.08, 0.5);
  // Dump pit: steel grating in a concrete apron, with a drive-on scale deck.
  k.box(M.concrete, [5.4, 0.1, 22], [6, 0.03, -2]);
  k.box(DARK, [4, 0.04, 6], [6, 0.1, 0]);
  for (let z = -2.9; z <= 2.9; z += 0.18) k.box(RAIL, [3.9, 0.03, 0.03], [6, 0.125, z]);
  for (const x of [4, 8]) k.box(DARK, [0.1, 0.06, 6.1], [x, 0.12, 0]);
  k.box("paint|#6d716d|0.6|0.6", [3.4, 0.06, 9], [6, 0.11, -8.5]);
  for (let z = -12.8; z <= -4.2; z += 0.6) k.box(DARK, [3.4, 0.015, 0.03], [6, 0.145, z]);
  for (const x of [4.25, 7.75]) k.box("paint|#e3c13a|0.6", [0.12, 0.16, 9], [6 + (x - 6) * 1.02, 0.16, -8.5]);
  // Scale readout on a post where a driver can read it.
  k.box(RAIL, [0.1, 2.4, 0.1], [8.8, 1.2, -8.5]);
  k.box(DARK, [0.9, 0.6, 0.15], [8.8, 2.5, -8.5]);
  k.box("paint|#d8402c|0.3", [0.7, 0.18, 0.02], [8.72, 2.55, -8.5]);
  return k.build({ atlas: true });
}

/**
 * Solid parts beyond the bin cylinders Fields.tsx already gives colliders:
 * roofs, the leg tower, the catwalk, fans, the auger and the scale readout.
 * The dump pit grate and scale deck stay drive-on.
 */
export function elevatorSolids(): Solid[] {
  const box = (half: V3, center: V3): Solid => ({ center, half, yaw: 0 });
  return [
    box([0.85, 9.3, 0.9], [3, 9.3, 0]),
    ...[-5, 0, 5].map((dz) => box([1.7, 0.8, 1.7], [0, 12.8, dz])),
    box([0.45, 0.6, 6.2], [0, 14.4, 0]),
    box([0.65, 0.75, 0.5], [-3.0, 0.75, -5]),
    box([0.12, 1.45, 0.15], [8.8, 1.45, -8.5]),
  ];
}

export function farmSiloSolids(): Solid[] {
  const box = (half: V3, center: V3): Solid => ({ center, half, yaw: 0 });
  const out: Solid[] = [
    box([1.9, 0.9, 1.9], [0, 10.9, 0]),
    box([0.5, 0.75, 0.65], [0, 0.75, -3.2]),
    box([0.4, 0.3, 0.4], [7.7, 0.35, -1.7]),
    box([0.15, 2.7, 1.2], [4.3, 2.7, -1.3]),
  ];
  // The auger tube, stepped in short boxes from the hopper up to the bin.
  for (let t = 0.08; t < 0.7; t += 0.12) {
    const x = 7.2 + (0.55 - 7.2) * t,
      y = 0.7 + (12 - 0.7) * t,
      z = -1.6 + (-0.4 + 1.6) * t;
    out.push(box([0.3, 0.3, 0.2], [x, y, z]));
  }
  return out;
}
