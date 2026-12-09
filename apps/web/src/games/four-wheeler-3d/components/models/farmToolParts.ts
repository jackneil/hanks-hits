/**
 * Shapes for the FS25-store tools (lib/farmModels.ts) that the original six
 * farm tools did not already have: disc harrows, power harrows, subsoilers,
 * mulchers, row planters, potato planters, twin-disc fertilizer spreaders,
 * manure spreaders, slurry tankers, auger wagons and forage wagons.
 *
 * One parametrized builder per kind, sized from the model's work width,
 * length and capacity, so a 3 m and a 10 m disc harrow are the same family
 * at different sizes. Same space and helpers as ImplementModel.tsx: meters
 * around the trailer origin (about 0.7 m above the dirt), +Z toward the
 * tractor, merged into one geometry per material.
 */
import * as THREE from "three";
import { bar, rounded, type Point } from "./modelGeometry";
import type { ImplementSpec } from "../../lib/implements";

export type ToolMaterial = "paint" | "frame" | "steel" | "tire" | "light";
export type ToolParts = Record<ToolMaterial, THREE.BufferGeometry[]>;

/** Where the dirt is, measured from the trailer origin. */
export const TOOL_GROUND = -0.7;

/** The drawing helpers every builder shares. */
export function toolKit(p: ToolParts, length: number) {
  const box = (m: ToolMaterial, s: Point, a: Point, r = 0.02, rot?: Point) =>
    p[m].push(rounded(s, a, r, rot));
  const tube = (m: ToolMaterial, a: Point, b: Point, r = 0.04) => p[m].push(bar(a, b, r));
  const wheel = (x: number, z: number, radius: number, width = 0.28) => {
    p.tire.push(
      new THREE.CylinderGeometry(radius, radius, width, 20)
        .rotateZ(Math.PI / 2)
        .translate(x, TOOL_GROUND + radius, z),
    );
    p.steel.push(
      new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, width + 0.02, 14)
        .rotateZ(Math.PI / 2)
        .translate(x, TOOL_GROUND + radius, z),
    );
  };
  const disc = (m: ToolMaterial, x: number, y: number, z: number, radius: number) =>
    p[m].push(
      new THREE.CylinderGeometry(radius, radius, 0.03, 16)
        .rotateZ(Math.PI / 2)
        .translate(x, y, z),
    );
  /** A drum rolling along Z, axle across X. */
  const drum = (m: ToolMaterial, width: number, y: number, z: number, radius: number) =>
    p[m].push(
      new THREE.CylinderGeometry(radius, radius, width, 20)
        .rotateZ(Math.PI / 2)
        .translate(0, y, z),
    );
  const front = length / 2;
  const tongueTip = front + 0.35;
  /** An A-frame drawbar to the hitch eye. */
  const aFrame = (fromZ: number, spread: number, y = 0) => {
    for (const s of [-1, 1]) tube("frame", [s * spread, y, fromZ], [0, y, tongueTip - 0.1], 0.05);
    box("steel", [0.12, 0.06, 0.18], [0, y, tongueTip - 0.05], 0.02);
  };
  /** A single straight drawbar (trailers). */
  const drawbar = (fromZ: number, y = -0.12) => {
    tube("frame", [0, y, fromZ], [0, y, tongueTip - 0.1], 0.07);
    box("steel", [0.12, 0.06, 0.18], [0, y, tongueTip - 0.05], 0.02);
  };
  /** Axles under a trailer body: 2 or 3 of them, tires peeking out. */
  const axles = (centerZ: number, count: number, half: number, radius = 0.5, width = 0.4) => {
    for (let i = 0; i < count; i++) {
      const z = centerZ + (i - (count - 1) / 2) * (radius * 2 + 0.15);
      for (const s of [-1, 1]) wheel(s * half, z, radius, width);
      tube("frame", [-half, TOOL_GROUND + radius, z], [half, TOOL_GROUND + radius, z], 0.05);
    }
  };
  /** Rear lights on a trailer's back corners. */
  const tailLights = (half: number, back: number, y = 0.05) => {
    for (const s of [-1, 1]) box("light", [0.14, 0.08, 0.04], [s * (half - 0.15), y, back - 0.03], 0.01);
  };
  return { box, tube, wheel, disc, drum, aFrame, drawbar, axles, tailLights, front, tongueTip };
}

/**
 * Build one of the new families into `p`. Returns false for a family this
 * file does not draw (ImplementModel draws the original shapes itself).
 */
export function buildFarmTool(
  p: ToolParts,
  family: string,
  spec: ImplementSpec,
  length: number,
): boolean {
  const k = toolKit(p, length);
  const { box, tube, disc, drum, wheel, aFrame, drawbar, axles, tailLights, front } = k;
  const W = spec.workWidth;
  const half = W / 2;
  const G = TOOL_GROUND;
  switch (family) {
    case "discharrow": {
      // Main beam, two gangs of concave discs, a crumbler roller behind.
      box("paint", [W, 0.16, 0.18], [0, 0, 0.3], 0.03);
      box("paint", [W, 0.12, 0.14], [0, 0, -0.4], 0.03);
      for (const s of [-1, 1]) box("paint", [0.12, 0.14, 1.2], [s * (half - 0.06), 0, -0.05], 0.02);
      for (const [row, z] of [0.3, -0.4].entries())
        for (let x = -half + 0.2 + row * 0.12; x < half - 0.1; x += 0.25) {
          tube("frame", [x, -0.02, z], [x, G + 0.32, z - 0.05], 0.022);
          disc("steel", x, G + 0.27, z - 0.08, 0.27);
        }
      drum("steel", W - 0.2, G + 0.2, -1.05, 0.2);
      for (let x = -half + 0.2; x < half - 0.1; x += 0.22) disc("frame", x, G + 0.2, -1.05, 0.23);
      for (const s of [-1, 1]) tube("paint", [s * (half - 0.1), 0, -0.4], [s * (half - 0.1), G + 0.2, -1.05], 0.04);
      for (const s of [-1, 1]) wheel(s * 0.6, -0.1, 0.36, 0.26);
      aFrame(0.3, 0.6);
      return true;
    }
    case "powerharrow": {
      // A long low gearbox housing with spinning tine pairs and a packer roller.
      box("paint", [W, 0.32, 0.55], [0, G + 0.42, 0.1], 0.05);
      box("frame", [W + 0.06, 0.05, 0.6], [0, G + 0.6, 0.1], 0.02);
      for (let x = -half + 0.14; x < half - 0.05; x += 0.28)
        for (const dz of [-0.08, 0.08]) tube("steel", [x + dz, G + 0.28, 0.1 + dz], [x + dz, G + 0.04, 0.12 + dz], 0.02);
      for (const s of [-1, 1]) box("paint", [0.05, 0.5, 0.7], [s * (half + 0.03), G + 0.34, 0.1], 0.02);
      drum("steel", W - 0.1, G + 0.22, -0.55, 0.22);
      for (let x = -half + 0.12; x < half - 0.05; x += 0.16) disc("frame", x, G + 0.22, -0.55, 0.245);
      for (const s of [-1, 1]) tube("paint", [s * (half - 0.05), G + 0.55, 0.1], [s * (half - 0.05), G + 0.22, -0.55], 0.04);
      box("frame", [0.35, 0.3, 0.3], [0, G + 0.75, 0.25], 0.03);
      tube("steel", [0, G + 0.75, 0.4], [0, -0.05, front + 0.2], 0.03);
      aFrame(0.35, 0.5, G + 0.6);
      return true;
    }
    case "subsoiler": {
      // A heavy beam, deep curved shanks, a packer behind.
      box("paint", [W, 0.22, 0.22], [0, 0, 0.35], 0.04);
      box("paint", [W * 0.6, 0.18, 0.18], [0, 0, -0.25], 0.04);
      const n = Math.max(2, Math.round(W / 0.5));
      for (let i = 0; i < n; i++) {
        const x = -half + 0.2 + ((W - 0.4) * i) / (n - 1);
        const z = i % 2 ? 0.35 : -0.25;
        tube("steel", [x, -0.05, z], [x, G + 0.3, z - 0.1], 0.04);
        tube("steel", [x, G + 0.3, z - 0.1], [x, G + 0.03, z + 0.15], 0.035);
        box("frame", [0.06, 0.04, 0.22], [x, G + 0.03, z + 0.22], 0.01);
      }
      drum("steel", W - 0.1, G + 0.26, -1.0, 0.26);
      for (const s of [-1, 1]) tube("paint", [s * (half - 0.1), 0, 0.35], [s * (half - 0.1), G + 0.26, -1.0], 0.05);
      for (const s of [-1, 1]) wheel(s * (half - 0.25), 0.9, 0.3, 0.2);
      aFrame(0.35, 0.6);
      return true;
    }
    case "mulcher": {
      // A wide hood over spinning flails, a rear roller and side skids.
      box("paint", [W, 0.5, 0.9], [0, G + 0.5, 0], 0.08);
      box("paint", [W, 0.2, 0.5], [0, G + 0.78, 0.15], 0.06, [-0.35, 0, 0]);
      for (const s of [-1, 1]) box("frame", [0.06, 0.55, 1.0], [s * (half + 0.03), G + 0.3, 0], 0.02);
      drum("steel", W - 0.1, G + 0.18, -0.65, 0.18);
      box("frame", [0.4, 0.35, 0.35], [0, G + 0.95, 0.35], 0.03);
      aFrame(0.4, 0.5, G + 0.8);
      return true;
    }
    case "planter": {
      // A toolbar with a row unit every 75 cm: seed box, opener discs, press wheel.
      box("frame", [W, 0.16, 0.16], [0, 0, 0.35], 0.03);
      const rows = Math.max(4, Math.round(W / 0.75));
      for (let i = 0; i < rows; i++) {
        const x = -half + 0.375 + ((W - 0.75) * i) / Math.max(1, rows - 1);
        tube("frame", [x, 0, 0.35], [x, G + 0.35, -0.05], 0.03);
        box("paint", [0.32, 0.36, 0.4], [x, 0.3, 0.05], 0.05);
        disc("steel", x - 0.04, G + 0.2, 0.1, 0.18);
        disc("steel", x + 0.04, G + 0.2, 0.1, 0.18);
        disc("tire", x, G + 0.13, -0.35, 0.13);
      }
      // A big central bulk tank on wide planters.
      if (W > 6) box("paint", [1.6, 0.8, 1.0], [0, 0.75, 0.55], 0.08);
      for (const s of [-1, 1]) {
        tube("paint", [s * half, 0, 0.35], [s * (half - 0.15), 1.3, 0.35], 0.035);
        disc("steel", s * (half - 0.15), 1.35, 0.35, 0.16);
      }
      for (const s of [-1, 1]) wheel(s * 0.9, 0.7, 0.38, 0.3);
      aFrame(0.35, 0.8);
      return true;
    }
    case "potatoplanter": {
      // A big open hopper of seed potatoes over ridging discs.
      const hw = Math.min(W, 3) * 0.95;
      box("paint", [hw, 0.85, 1.6], [0, 0.45, 0], 0.06);
      box("frame", [hw + 0.05, 0.06, 1.65], [0, 0.9, 0], 0.02);
      box("frame", [W, 0.14, 0.16], [0, -0.1, -0.95], 0.03);
      const rows = Math.max(2, Math.round(W / 0.75));
      for (let i = 0; i < rows; i++) {
        const x = -half + 0.375 + ((W - 0.75) * i) / Math.max(1, rows - 1);
        tube("frame", [x, -0.1, -0.95], [x, G + 0.25, -1.1], 0.03);
        disc("steel", x - 0.18, G + 0.22, -1.15, 0.22);
        disc("steel", x + 0.18, G + 0.22, -1.15, 0.22);
      }
      axles(-0.1, 1, Math.min(W, 3) / 2 + 0.1, 0.45, 0.35);
      aFrame(0.6, 0.6, -0.1);
      return true;
    }
    case "discspreader": {
      // A square funnel hopper over two spinning discs. Its work width is how
      // far it throws, so the body stays narrow like the real thing.
      const big = (spec.hopper ?? 0) >= 3000;
      const hw = big ? 2.2 : 1.8;
      p.paint.push(
        new THREE.CylinderGeometry(hw * 0.7, 0.25, 0.9, 4, 1)
          .rotateY(Math.PI / 4)
          .translate(0, 0.35, big ? 0.3 : 0),
      );
      box("paint", [hw, 0.35, hw * 0.8], [0, 0.95, big ? 0.3 : 0], 0.04);
      box("frame", [hw + 0.04, 0.05, hw * 0.8 + 0.04], [0, 1.13, big ? 0.3 : 0], 0.02);
      for (const s of [-1, 1]) {
        p.steel.push(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 20).translate(s * 0.38, -0.2, big ? -0.3 : -0.45));
        for (let i = 0; i < 4; i++)
          box("frame", [0.3, 0.05, 0.02], [s * 0.38, -0.17, big ? -0.3 : -0.45], 0.005, [0, (i * Math.PI) / 4, 0]);
      }
      if (big) {
        axles(-0.3, 1, 1.0, 0.55, 0.4);
        drawbar(0.9, -0.1);
        box("frame", [0.8, 0.14, 2.6], [0, -0.2, 0], 0.02);
      } else {
        for (const s of [-1, 1]) tube("steel", [s * 0.42, -0.25, 0.3], [s * 0.38, -0.3, k.tongueTip], 0.035);
        tube("steel", [0, 1.0, 0.5], [0, 0.6, k.tongueTip], 0.035);
      }
      return true;
    }
    case "manure": {
      // A low open box with vertical beaters at the back and a moving floor.
      const back = -length / 2;
      const bw = 2.2,
        top = 1.1,
        long = front - 0.3 - back;
      const mid = (front - 0.3 + back) / 2;
      box("frame", [0.8, 0.18, long + 0.2], [0, -0.15, mid], 0.03);
      box("paint", [bw, 0.08, long], [0, 0.02, mid], 0.02);
      for (const s of [-1, 1]) box("paint", [0.07, top, long], [s * bw / 2, top / 2, mid], 0.02);
      box("paint", [bw, top + 0.2, 0.07], [0, (top + 0.2) / 2, front - 0.3], 0.02);
      for (const s of [-1, 1]) {
        p.steel.push(new THREE.CylinderGeometry(0.16, 0.16, top + 0.2, 12).translate(s * 0.5, top / 2, back - 0.15));
        for (let y = 0.1; y < top; y += 0.2) box("steel", [0.5, 0.03, 0.06], [s * 0.5, y, back - 0.15], 0.01, [0, y * 3, 0]);
      }
      box("paint", [bw, 0.3, 0.5], [0, top + 0.05, back - 0.1], 0.03);
      axles(mid - long * 0.15, 2, 1.0, 0.55, 0.45);
      tailLights(bw / 2, back - 0.35);
      drawbar(front - 0.3);
      return true;
    }
    case "slurry": {
      // A round tank along the trailer with a spreading boom across the back.
      const back = -length / 2;
      const r = 0.85,
        long = front - 0.4 - back;
      const mid = (front - 0.4 + back) / 2;
      p.paint.push(new THREE.CylinderGeometry(r, r, long, 28).rotateX(Math.PI / 2).translate(0, r - 0.05, mid));
      for (const z of [front - 0.4, back]) p.paint.push(new THREE.SphereGeometry(r, 24, 12).scale(1, 1, 0.25).translate(0, r - 0.05, z));
      for (let z = back + 0.6; z < front - 0.6; z += 1.1)
        p.frame.push(new THREE.TorusGeometry(r + 0.01, 0.025, 6, 28).translate(0, r - 0.05, z));
      tube("steel", [0, 2 * r - 0.05, mid + 0.6], [0, 2 * r + 0.15, mid + 0.6], 0.15);
      box("frame", [0.8, 0.18, long], [0, -0.12, mid], 0.03);
      // Boom with trailing hoses.
      const by = 0.0,
        bz = back - 0.45;
      tube("frame", [-half, by, bz], [half, by, bz], 0.05);
      for (let x = -half + 0.25; x < half; x += 0.3) tube("tire", [x, by, bz], [x, G + 0.05, bz - 0.15], 0.018);
      axles(mid - long * 0.2, length > 6 ? 3 : 2, 1.0, 0.6, 0.45);
      tailLights(1.0, back - 0.4, 0.2);
      drawbar(front - 0.4);
      return true;
    }
    case "auger": {
      // A big tub with a sloped floor, a folding auger at the front corner and
      // one axle of huge tires, like a real grain cart.
      const back = -length / 2;
      const bw = Math.max(2.8, W),
        top = 2.2 + (spec.capacity ?? 30000) / 80000,
        long = front - 0.3 - back;
      const mid = (front - 0.3 + back) / 2;
      box("paint", [bw, top - 0.9, long], [0, (top + 0.9) / 2, mid], 0.06);
      box("paint", [bw * 0.55, 0.9, long * 0.85], [0, 0.45, mid], 0.05);
      box("frame", [bw + 0.06, 0.08, long + 0.06], [0, top, mid], 0.02);
      box("frame", [0.8, 0.2, long + 0.4], [0, -0.1, mid], 0.03);
      // The auger: up the front left corner, then folded across the front.
      const ax = -bw / 2 - 0.1,
        az = front - 0.35;
      tube("steel", [ax + 0.4, 0.1, az], [ax, top + 0.6, az], 0.17);
      tube("steel", [ax, top + 0.6, az], [ax + bw * 0.9, top + 0.9, az + 0.05], 0.16);
      box("frame", [0.4, 0.3, 0.4], [ax + bw * 0.9, top + 0.8, az + 0.05], 0.04);
      for (const s of [-1, 1]) wheel(s * (bw / 2 + 0.3), mid - 0.2, 0.85, 0.7);
      tube("frame", [-(bw / 2 + 0.3), G + 0.85, mid - 0.2], [bw / 2 + 0.3, G + 0.85, mid - 0.2], 0.08);
      tailLights(bw / 2, back);
      drawbar(front - 0.3);
      return true;
    }
    case "forage": {
      // Tall sides with a slatted top half, a pickup reel under the front.
      const back = -length / 2;
      const bw = 2.5,
        top = 2.6 + (spec.capacity ?? 25000) / 60000,
        long = front - 1.0 - back;
      const mid = (front - 1.0 + back) / 2;
      box("frame", [0.8, 0.18, long], [0, -0.1, mid], 0.03);
      box("paint", [bw, 0.08, long], [0, 0.05, mid], 0.02);
      for (const s of [-1, 1]) {
        box("paint", [0.07, 1.3, long], [s * bw / 2, 0.7, mid], 0.02);
        for (let z = back + 0.3; z < front - 1.1; z += 0.5)
          tube("frame", [s * bw / 2, 1.35, z], [s * bw / 2, top, z], 0.025);
        box("frame", [0.06, 0.06, long], [s * bw / 2, top, mid], 0.01);
        box("frame", [0.06, 0.06, long], [s * bw / 2, (1.35 + top) / 2, mid], 0.01);
      }
      box("paint", [bw, top - 0.05, 0.07], [0, top / 2, front - 1.0], 0.02);
      // The back door swings up on its own hinge (BackDoorModel.tsx, lib/backDoors.ts).
      // Pickup reel and the drawbar swan neck over it.
      drum("steel", 2.0, G + 0.3, front - 0.6, 0.3);
      for (let x = -0.9; x <= 0.9; x += 0.15) tube("frame", [x, G + 0.3, front - 0.6], [x, G + 0.05, front - 0.35], 0.012);
      tube("frame", [0, 0.6, front - 1.0], [0, 0.9, front - 0.3], 0.07);
      tube("frame", [0, 0.9, front - 0.3], [0, -0.12, k.tongueTip - 0.1], 0.07);
      box("steel", [0.12, 0.06, 0.18], [0, -0.12, k.tongueTip - 0.05], 0.02);
      axles(mid - long * 0.15, 2, 1.0, 0.55, 0.45);
      tailLights(bw / 2, back);
      void wheel;
      return true;
    }
  }
  return false;
}

/** Where a crop trailer's load sits, to draw the heap: tub width, floor, top, front and back. */
export function cropTub(family: string, length: number, spec: ImplementSpec) {
  const front = length / 2,
    back = -length / 2;
  if (family === "auger") {
    const bw = Math.max(2.8, spec.workWidth);
    return { width: bw - 0.2, floor: 0.9, top: 2.2 + (spec.capacity ?? 30000) / 80000, front: front - 0.4, back: back + 0.1 };
  }
  if (family === "forage") {
    return { width: 2.36, floor: 0.09, top: 2.6 + (spec.capacity ?? 25000) / 60000, front: front - 1.1, back: back + 0.1 };
  }
  return { width: 2.36, floor: 0.09, top: tipperTop(spec), front: front - 0.2, back: back + 0.05 };
}

/** How tall a tipper's sides stand, growing with what it holds. */
export function tipperTop(spec: ImplementSpec): number {
  if (!spec.family) return 1.55; // the original grain trailer
  return Math.round((1.15 + (spec.capacity ?? 12000) / 40000) * 100) / 100;
}
