"use client";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useFrame } from "@react-three/fiber";
import { heightAt } from "../lib/terrain";
import { seesawTilt, type ActivityLocation } from "../lib/activities";
import { useActivitiesSession } from "../lib/activitiesSession";
import { bar } from "./models/modelGeometry";
import { Kit } from "./architecture/kit";
import { materialFor } from "./architecture/materials";
import { roundBale } from "./architecture/interiors";

type P = [number, number, number];
/** Shared material keys (see architecture/materials): real wood, steel, fabric. */
function looks(kind: string): Record<string, string> {
  return {
    wood: "lumber|#c9a983",
    metal: "paint|#727d77|0.48|0.45",
    fabric:
      kind === "trampoline"
        ? "paint|#262b2a|0.9"
        : kind === "castle"
          ? "paint|#3f79a8|0.75"
          : kind === "garden"
            ? "paint|#4a3a2a|1"
            : "paint|#426b70|0.85",
    accent:
      kind === "pumpkins"
        ? "paint|#c0702a|0.7"
        : kind === "garden"
          ? "paint|#496743|0.9"
          : kind === "castle"
            ? "paint|#e0b13e|0.75"
            : "paint|#9d834b|0.8",
  };
}
const SAND = "concrete|#e6d3a3";
const STONE = "concrete|#8f897d";
const CANVAS = "paint|#2f5f69|0.95";

/** A market umbrella: pole, eight ribs, an octagonal canopy with a valance. */
function umbrella(k: Kit) {
  k.cylinder("paint|#3a3d3a|0.5|0.5", 0.32, 0.36, 0.08, [0, 0.04, 0], 16);
  k.pipe("lumber|#b58f68", [0, 0, 0], [0, 2.55, 0], 0.03, 10);
  const canopy = new THREE.ConeGeometry(1.7, 0.5, 8, 1, true);
  k.raw(CANVAS, canopy, [0, 2.55, 0]);
  const under = new THREE.ConeGeometry(1.69, 0.5, 8, 1, true).scale(1, 1, 1);
  under.index && under.setIndex([...Array.from(under.index.array)].reverse());
  k.raw("paint|#24494f|0.95", under, [0, 2.548, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      x = Math.cos(a),
      z = Math.sin(a);
    k.pipe("lumber|#b58f68", [0, 2.75, 0], [x * 1.68, 2.3, z * 1.68], 0.012, 4);
    k.pipe("lumber|#b58f68", [0, 1.95, 0], [x * 0.85, 2.55, z * 0.85], 0.008, 4);
    const next = ((i + 1) * Math.PI) / 4,
      mx = (Math.cos(a) + Math.cos(next)) / 2,
      mz = (Math.sin(a) + Math.sin(next)) / 2,
      len = 2 * 1.7 * Math.sin(Math.PI / 8);
    k.at([mx * 1.7, 2.2, mz * 1.7], -Math.atan2(mz, mx) + Math.PI / 2, () =>
      k.box(CANVAS, [len, 0.16, 0.01], [0, 0, 0]),
    );
  }
  k.cylinder("lumber|#b58f68", 0.03, 0.05, 0.14, [0, 2.86, 0], 8);
}

function build(kind: string) {
  const k = new Kit();
  const key = looks(kind);
  const box = (m: string, s: P, a: P) =>
    k.place(key[m] ?? m, new THREE.BoxGeometry(...s).translate(...a));
  const pole = (m: string, a: P, b: P, r = 0.06) =>
    k.place(key[m] ?? m, bar(a, b, r));
  const sphere = (m: string, r: number, a: P) =>
    k.place(key[m] ?? m, new THREE.SphereGeometry(r, 12, 8).translate(...a));
  if (kind === "picnic" || kind === "seesaw") {
    // The seesaw plank is rendered separately below so it can tilt.
    if (kind === "picnic") {
      // Five 2x6 top boards with gaps, two seat boards a side, A-frame legs.
      for (let i = 0; i < 5; i++)
        k.box("lumber|#b98f63", [2.5, 0.045, 0.14], [0, 0.76, -0.31 + i * 0.155]);
      for (const s of [-1, 1]) {
        for (const z of [0.6, 0.76]) k.box("lumber|#b98f63", [2.5, 0.045, 0.14], [0, 0.45, s * z]);
        for (const x of [-0.85, 0.85]) {
          k.beam("lumber|#a77d55", [x, 0, s * 0.78], [x, 0.74, 0], 0.09, 0.045);
        }
      }
      for (const x of [-0.85, 0.85]) {
        k.box("lumber|#a77d55", [0.045, 0.09, 1.7], [x, 0.41, 0]);
        k.box("lumber|#a77d55", [0.045, 0.09, 0.7], [x, 0.71, 0]);
      }
      k.beam("lumber|#a77d55", [-0.85, 0.41, 0], [0, 0.72, 0], 0.07, 0.045);
      k.beam("lumber|#a77d55", [0.85, 0.41, 0], [0, 0.72, 0], 0.07, 0.045);
    } else
      for (const s of [-1, 1]) {
        pole("wood", [s * 0.8, 0, -0.6], [s * 0.8, 0.95, 0], 0.09);
        pole("wood", [s * 0.8, 0, 0.6], [s * 0.8, 0.95, 0], 0.09);
      }
  } else if (kind === "sandbox") {
    k.box(SAND, [3.4, 0.08, 2.4], [0, 0.1, 0]);
    for (let i = 0; i < 7; i++)
      k.place(SAND, new THREE.SphereGeometry(0.18 + (i % 3) * 0.05, 10, 6).scale(1.4, 0.35, 1).translate(-1.2 + i * 0.4, 0.13, ((i * 37) % 9) / 9 - 0.5));
    for (const s of [-1, 1]) {
      k.box("lumber|#c09a6e", [3.7, 0.26, 0.14], [0, 0.13, s * 1.3]);
      k.box("lumber|#c09a6e", [0.14, 0.26, 2.6], [s * 1.8, 0.13, 0]);
      k.box("lumber|#b08a5e", [3.9, 0.04, 0.3], [0, 0.28, s * 1.3]);
    }
  } else if (kind === "campfire") {
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5;
      k.place(STONE, new THREE.IcosahedronGeometry(0.24, 1).scale(1.2, 0.75, 1).rotateY(i).translate(Math.sin(a) * 0.8, 0.13, Math.cos(a) * 0.8));
    }
    k.box("paint|#2b2724|1", [1.3, 0.03, 1.3], [0, 0.02, 0]);
    for (const s of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.11, 0.13, 1.25, 10).rotateZ(Math.PI / 2).rotateY(s * 0.5).translate(0, 0.16, s * 0.12);
      k.raw("bark|#ffffff", g);
    }
    k.raw("bark|#ffffff", new THREE.CylinderGeometry(0.1, 0.12, 1.1, 10).rotateZ(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.32, 0));
  } else if (kind === "hay") {
    // Real round bales lie in a row, net-wrapped, settled flat at the bottom.
    for (let i = 0; i < 3; i++) roundBale(k, (i - 1) * 1.22, 0, 0, 0.7, 1.15);
    k.place("straw|#c7ad6a", new THREE.CylinderGeometry(1.9, 2.1, 0.04, 20, 1).scale(1, 1, 0.6).translate(0, 0.02, 0));
  } else if (kind === "coop" || kind === "treehouse") {
    const base = kind === "treehouse" ? 2.1 : 0.4,
      siding = kind === "coop" ? "boardSiding|#a3362a" : "boardSiding|#9c7a58";
    k.box(siding, [2.5, 1.8, 2], [0, base + 0.9, 0]);
    k.box("lumber|#a47f59", [2.7, 0.12, 2.2], [0, base, 0]);
    for (const x of [-1, 1])
      for (const z of [-0.8, 0.8]) k.box("lumber|#8f6c49", [0.14, base, 0.14], [x, base / 2, z]);
    const rise = 0.7,
      run = 1.45,
      len = Math.hypot(run, rise),
      ang = Math.atan2(rise, run);
    for (const s of [-1, 1])
      k.box("shingles|#9c8472", [len, 0.06, 2.4], [s * (run / 2), base + 1.8 + rise / 2 + 0.03, 0], {
        rot: [0, 0, -s * ang],
        localUV: true,
        swap: true,
      });
    for (const z of [-1, 0.94])
      k.prism(siding, [[-1.25, base + 1.8], [1.25, base + 1.8], [0, base + 1.8 + rise]], 0.06, z);
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) k.box("paint|#ecebe4|0.6", [0.08, 1.8, 0.08], [sx * 1.25, base + 0.9, sz * 1.0]);
    k.box("paint|#2a2623|0.9", [0.65, 0.8, 0.02], [0, base + 0.6, 1.01]);
    k.box("paint|#ecebe4|0.6", [0.8, 0.08, 0.04], [0, base + 1.04, 1.02]);
    for (const s of [-1, 1]) k.box("paint|#ecebe4|0.6", [0.08, 0.86, 0.04], [s * 0.36, base + 0.6, 1.02]);
    if (kind === "coop") {
      k.beam("lumber|#a47f59", [0, 0, 1.9], [0, base + 0.2, 1.05], 0.5, 0.04);
      k.box("paint|#ecebe4|0.6", [0.5, 0.4, 0.02], [0.8, base + 1.1, 1.01]);
    } else {
      for (let i = 0; i < 7; i++)
        k.pipe("lumber|#a47f59", [-0.5, i * 0.32, 1.25], [0.5, i * 0.32, 1.25], 0.035, 6);
      for (const s of [-1, 1]) k.box("lumber|#8f6c49", [0.08, base + 0.1, 0.08], [s * 0.55, (base + 0.1) / 2, 1.25]);
      // A deck out front gives the climb somewhere to land.
      k.box("lumber|#b08a5e", [3, 0.14, 1], [0, base, 1.35]);
      for (const x of [-1.4, 1.4]) k.box("lumber|#8f6c49", [0.08, 0.85, 0.08], [x, base + 0.42, 1.8]);
      k.box("lumber|#8f6c49", [2.9, 0.07, 0.08], [0, base + 0.85, 1.8]);
      for (let x = -1.3; x <= 1.31; x += 0.2) k.box("lumber|#8f6c49", [0.04, 0.78, 0.04], [x, base + 0.42, 1.8]);
    }
  } else if (kind === "umbrella" || kind === "lemonade") {
    umbrella(k);
    if (kind === "lemonade") {
      // A little plank stand: posts, counter, a painted front and the drinks.
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) k.box("lumber|#a47f59", [0.08, 0.95, 0.08], [sx * 0.95, 0.47, sz * 0.4]);
      k.box("lumber|#c7a173", [2.1, 0.05, 0.95], [0, 0.97, 0]);
      for (let i = 0; i < 6; i++)
        k.box("boardSiding|#f1dc72", [0.33, 0.85, 0.03], [-0.85 + i * 0.34, 0.5, 0.44]);
      k.box("boardSiding|#f1dc72", [2, 0.04, 0.85], [0, 0.25, 0]);
      k.cylinder("glass|shop", 0.11, 0.1, 0.26, [-0.6, 1.13, 0], 16);
      k.cylinder("paint|#f3e38a|0.3", 0.095, 0.09, 0.18, [-0.6, 1.09, 0], 16);
      for (const x of [-0.15, 0.15, 0.45, 0.75])
        k.cylinder("paint|#f4f2ea|0.5", 0.045, 0.035, 0.12, [x, 1.06, 0.1], 12);
    }
  } else if (kind === "bbq") {
    // A kettle grill: bowl, lid, legs, wheels and a side shelf.
    const bowl = new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    k.raw("paint|#1f2120|0.35|0.4", bowl, [0, 0.95, 0]);
    const lid = new THREE.SphereGeometry(0.42, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2.4);
    k.raw("paint|#1f2120|0.35|0.4", lid, [0, 0.96, 0]);
    k.cylinder("paint|#c9c9c3|0.3|0.8", 0.05, 0.05, 0.04, [0, 1.38, 0], 10);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      k.pipe("paint|#c9c9c3|0.3|0.8", [Math.sin(a) * 0.22, 0.7, Math.cos(a) * 0.22], [Math.sin(a) * 0.45, 0.05, Math.cos(a) * 0.45], 0.018, 6);
    }
    k.raw("paint|#222|0.8", new THREE.TorusGeometry(0.09, 0.03, 6, 14).rotateY(Math.PI / 2), [0.43, 0.09, 0]);
    k.box("lumber|#a47f59", [0.45, 0.03, 0.35], [-0.65, 0.85, 0]);
    for (let i = 0; i < 9; i++)
      pole("metal", [-0.36 + i * 0.09, 0.95, -0.3], [-0.36 + i * 0.09, 0.95, 0.3], 0.006);
  } else if (kind === "fountain") {
    k.cylinder(STONE, 1.6, 1.7, 0.45, [0, 0.22, 0], 32);
    k.cylinder("paint|#5f8f92|0.08|0.2", 1.45, 1.45, 0.03, [0, 0.42, 0], 32);
    k.cylinder(STONE, 0.18, 0.24, 1.3, [0, 1.05, 0], 16);
    k.cylinder(STONE, 0.65, 0.3, 0.25, [0, 1.7, 0], 24);
  } else if (kind === "statue") {
    k.box(STONE, [1.4, 0.5, 1.4], [0, 0.25, 0]);
    k.box(STONE, [1.55, 0.08, 1.55], [0, 0.52, 0]);
    pole("paint|#6e5a3a|0.35|0.7", [0, 0.5, 0], [0, 1.7, 0], 0.22);
    sphere("paint|#6e5a3a|0.35|0.7", 0.27, [0, 2, 0]);
    for (const s of [-1, 1])
      pole("paint|#6e5a3a|0.35|0.7", [0, 1.6, 0], [s * 0.7, 1.15, 0], 0.1);
  } else if (kind === "trampoline") {
    k.place(key.fabric, 
      new THREE.CylinderGeometry(1.6, 1.6, 0.08, 32).translate(0, 0.65, 0),
    );
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      pole(
        "metal",
        [Math.sin(a) * 1.5, 0, Math.cos(a) * 1.5],
        [Math.sin(a) * 1.5, 0.64, Math.cos(a) * 1.5],
      );
    }
    k.place(key.accent, 
      new THREE.TorusGeometry(1.6, 0.12, 8, 32)
        .rotateX(Math.PI / 2)
        .translate(0, 0.65, 0),
    );
  } else if (kind === "swings") {
    for (const x of [-1.8, 1.8])
      for (const z of [-1, 1]) pole("wood", [x, 0, z], [x, 3, 0], 0.1);
    pole("metal", [-2, 3, 0], [2, 3, 0], 0.08);
  } else if (kind === "slide") {
    for (const s of [-1, 1]) {
      pole("metal", [s * 0.65, 0, -1.8], [s * 0.65, 2.8, -1.8]);
      pole("metal", [s * 0.65, 2.9, -1.8], [s * 0.65, 0.25, 2.6], 0.04);
    }
    k.place(key.fabric, 
      new THREE.BoxGeometry(1.3, 0.1, 5.1)
        .rotateX(0.54)
        .translate(0, 1.45, 0.4),
    );
    for (let i = 0; i < 8; i++)
      pole("metal", [-0.6, i * 0.35, -1.8], [0.6, i * 0.35, -1.8], 0.03);
  } else if (kind === "goal") {
    for (const s of [-1, 1]) pole("metal", [s * 2, 0, 0], [s * 2, 2.2, 0]);
    pole("metal", [-2, 2.2, 0], [2, 2.2, 0]);
    for (let i = 0; i < 17; i++)
      pole("fabric", [-2 + i * 0.25, 0, -0.7], [-2 + i * 0.25, 2.2, 0], 0.007);
    for (let i = 0; i < 9; i++)
      pole(
        "fabric",
        [-2, i * 0.25, -0.7 + i * 0.08],
        [2, i * 0.25, -0.7 + i * 0.08],
        0.007,
      );
  } else if (kind === "hoop") {
    pole("metal", [0, 0, -0.6], [0, 3.8, -0.6], 0.09);
    box("wood", [1.7, 1, 0.1], [0, 3.45, -0.5]);
    k.place(key.accent, 
      new THREE.TorusGeometry(0.43, 0.027, 8, 24)
        .rotateX(Math.PI / 2)
        .translate(0, 3, 0),
    );
  } else if (kind === "castle") {
    box("fabric", [4, 0.4, 4], [0, 0.2, 0]);
    for (const x of [-1.75, 1.75])
      for (const z of [-1.75, 1.75]) {
        k.place(key.accent, 
          new THREE.CylinderGeometry(0.3, 0.35, 2.4, 12).translate(x, 1.4, z),
        );
        k.place(key.fabric, 
          new THREE.ConeGeometry(0.45, 0.65, 12).translate(x, 2.9, z),
        );
      }
    for (const s of [-1, 1])
      box("accent", [0.25, 1.3, 3.5], [s * 1.75, 0.9, 0]);
    box("accent", [3.5, 1.3, 0.25], [0, 0.9, -1.75]);
  } else if (kind === "garden") {
    box("fabric", [3.4, 0.05, 2.4], [0, 0.08, 0]);
    for (const s of [-1, 1]) {
      box("wood", [3.7, 0.24, 0.14], [0, 0.14, s * 1.3]);
      box("wood", [0.14, 0.24, 2.6], [s * 1.8, 0.14, 0]);
    }
    if (kind === "garden")
      for (let i = 0; i < 12; i++)
        sphere("accent", 0.17, [
          -1.4 + (i % 4) * 0.9,
          0.24,
          -0.75 + Math.floor(i / 4) * 0.75,
        ]);
  } else if (kind === "windmill") {
    for (const s of [-1, 1]) pole("metal", [s * 0.7, 0, 0], [0, 4, 0]);
    // Blades are rendered separately below so they can spin.
    sphere("metal", 0.18, [0, 3.8, 0]);
  } else if (kind === "pumpkins") {
    for (let i = 0; i < 5; i++) {
      const x = ((i % 3) - 1) * 0.7,
        z = Math.floor(i / 3) * 0.75;
      sphere("accent", 0.4, [x, 0.35, z]);
      pole("wood", [x, 0.65, z], [x, 0.88, z], 0.04);
    }
  } else if (kind === "scarecrow") {
    pole("wood", [0, 0, 0], [0, 2.6, 0]);
    pole("wood", [-1, 1.85, 0], [1, 1.85, 0]);
    box("fabric", [0.65, 0.9, 0.25], [0, 1.6, 0]);
    sphere("accent", 0.24, [0, 2.3, 0]);
    k.place(key.wood, new THREE.ConeGeometry(0.45, 0.35, 12).translate(0, 2.6, 0));

  }
  return k.build();
}
type Box = [[number, number, number], [number, number, number]];
/**
 * Solid boxes for every yard toy and prop, matched to the shapes `build`
 * draws, so nothing can be walked or driven through. Low ground-level
 * things (sandbox rim, garden beds, campfire ring) stay step-over. The
 * stand-on surfaces (trampoline, slide, castle floor, treehouse deck) are
 * added separately below.
 */
export const YARD_SOLIDS: Record<string, Box[]> = {
  bbq: [[[0.5, 0.7, 0.5], [0, 0.7, 0]]],
  lemonade: [[[1.1, 0.5, 0.5], [0, 0.5, 0]], [[0.08, 1.3, 0.08], [0, 1.3, 0]]],
  umbrella: [[[0.08, 1.3, 0.08], [0, 1.3, 0]]],
  fountain: [[[1.6, 0.23, 1.6], [0, 0.23, 0]], [[0.3, 0.9, 0.3], [0, 0.9, 0]]],
  statue: [[[0.75, 1.1, 0.75], [0, 1.1, 0]]],
  coop: [[[1.3, 1.45, 1.1], [0, 1.45, 0]]],
  picnic: [[[1.25, 0.4, 0.8], [0, 0.4, 0]]],
  hay: [[[1.85, 0.7, 0.6], [0, 0.7, 0]]],
  seesaw: [[[2.0, 0.55, 0.25], [0, 0.55, 0]], [[0.9, 0.5, 0.7], [0, 0.5, 0]]],
  swings: [
    [[0.15, 1.5, 1.05], [-1.8, 1.5, 0]],
    [[0.15, 1.5, 1.05], [1.8, 1.5, 0]],
    [[2.05, 0.1, 0.1], [0, 3, 0]],
    // The hanging seat and its chains: you cannot ride through the swing.
    [[0.55, 1.25, 0.2], [0, 1.75, 0]],
  ],
  slide: [
    [[0.06, 1.4, 0.06], [-0.65, 1.4, -1.8]],
    [[0.06, 1.4, 0.06], [0.65, 1.4, -1.8]],
  ],
  trampoline: [[[1.6, 0.3, 1.6], [0, 0.3, 0]]],
  goal: [
    [[0.08, 1.1, 0.08], [-2, 1.1, 0]],
    [[0.08, 1.1, 0.08], [2, 1.1, 0]],
    [[2.05, 1.1, 0.08], [0, 1.1, -0.45]],
  ],
  hoop: [[[0.1, 1.9, 0.1], [0, 1.9, -0.6]], [[0.85, 0.5, 0.06], [0, 3.45, -0.5]]],
  castle: [
    [[0.13, 0.65, 1.75], [-1.75, 1.05, 0]],
    [[0.13, 0.65, 1.75], [1.75, 1.05, 0]],
    [[1.75, 0.65, 0.13], [0, 1.05, -1.75]],
    ...[-1.75, 1.75].flatMap((x) =>
      [-1.75, 1.75].map((z): Box => [[0.35, 1.6, 0.35], [x, 1.6, z]]),
    ),
  ],
  treehouse: [
    ...[-1, 1].flatMap((x) => [-0.8, 0.8].map((z): Box => [[0.08, 1.05, 0.08], [x, 1.05, z]])),
    [[1.25, 1.25, 1.0], [0, 3.35, 0]],
  ],
  windmill: [[[0.5, 2.0, 0.2], [0, 2.0, 0]]],
  pumpkins: [[[1.1, 0.45, 0.8], [0, 0.45, 0.35]]],
  scarecrow: [[[0.08, 1.3, 0.08], [0, 1.3, 0]], [[1.0, 0.45, 0.15], [0, 1.6, 0]]],
};

/**
 * One merged model per kind, built once and shared: yard props mount and
 * unmount as you come and go, and a fresh build each time would leave the
 * old GPU buffers behind (the tab ran out of memory after enough trips).
 */
const built = new Map<string, ReturnType<typeof build>>();
function modelFor(kind: string) {
  let parts = built.get(kind);
  if (!parts) {
    parts = build(kind);
    built.set(kind, parts);
  }
  return parts;
}

export function YardProp({ prop: p }: { prop: ActivityLocation }) {
  const parts = useMemo(() => modelFor(p.kind), [p.kind]);
  const seat = useRef<THREE.Group>(null),
    plank = useRef<THREE.Group>(null),
    blades = useRef<THREE.Group>(null),
    frame = useRef<THREE.Group>(null),
    flame = useRef<THREE.Mesh>(null),
    puff = useRef<THREE.Mesh>(null),
    ball = useRef<THREE.Mesh>(null);
  const ground = heightAt(p.x, p.z);
  const built = useActivitiesSession((s) => s.sandcastles.includes(p.id));
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1),
      s = useActivitiesSession.getState(),
      now = Date.now(),
      effect = s.yardEffects[p.id];
    const active = (kind: string) =>
      Boolean(effect && effect.kind === kind && effect.until > now);
    const left = effect ? Math.max(0, (effect.until - now) / 1000) : 0;
    if (seat.current)
      seat.current.rotation.x =
        s.swingId === p.id ? Math.sin((6 - s.swingRemaining) * 3) * 0.65 : 0;
    if (plank.current)
      plank.current.rotation.z =
        s.seesawId === p.id ? seesawTilt(s.seesawRemaining) : 0;
    // The windmill always turns a little; pressing E makes it race for a bit.
    if (blades.current)
      blades.current.rotation.z += dt * (active("spin") ? 9 : 0.8);
    if (frame.current)
      frame.current.rotation.z = active("wobble")
        ? Math.sin(now / 55) * 0.11
        : 0;
    if (flame.current) {
      const target =
        (active("flare") ? 2.2 : 1) * (0.9 + Math.sin(now / 90) * 0.12);
      const at = flame.current.scale.x;
      flame.current.scale.setScalar(at + (target - at) * Math.min(1, dt * 6));
    }
    if (puff.current) {
      const smoke = active("smoke"),
        on = smoke || active("splash");
      puff.current.visible = on;
      if (on) {
        const t = 1 - Math.min(1, left / (smoke ? 4 : 1.5));
        puff.current.position.y = (smoke ? 1.5 : 1.9) + t * 1.3;
        puff.current.scale.setScalar(0.22 + t * 0.45);
      }
    }
    if (ball.current) {
      const on = active("shot");
      ball.current.visible = on;
      if (on) {
        // A quick arc from where you stand toward the hoop or the net.
        const t = 1 - Math.min(1, left / 1.2),
          high = p.kind === "hoop" ? 4.6 : 2.6;
        ball.current.position.set(
          0,
          0.4 + t * high - t * t * high * 0.42,
          3.4 - t * 3.4,
        );
      }
    }
  });
  const solids = YARD_SOLIDS[p.kind] ?? [];
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[p.x, ground, p.z]}
      name={p.id}
    >
      {solids.map(([half, at], i) => (
        <CuboidCollider key={i} args={half} position={at} />
      ))}
      {p.kind === "trampoline" && (
        <CuboidCollider args={[1.5, 0.1, 1.5]} position={[0, 0.6, 0]} />
      )}
      {p.kind === "slide" && (
        <CuboidCollider
          args={[0.65, 0.05, 2.55]}
          position={[0, 1.45, 0.4]}
          rotation={[0.54, 0, 0]}
        />
      )}
      {/* Stand-on surfaces for the two toys you climb. */}
      {p.kind === "castle" && (
        <CuboidCollider args={[2, 0.2, 2]} position={[0, 0.2, 0]} />
      )}
      {p.kind === "treehouse" && (
        <CuboidCollider args={[1.5, 0.07, 0.5]} position={[0, 2.1, 1.35]} />
      )}
      <group ref={frame}>
        {parts.map(({ key, geometry }) => (
          <mesh
            key={key}
            geometry={geometry}
            material={materialFor(key)}
            castShadow
            receiveShadow
          />
        ))}
      </group>
      {p.kind === "swings" && (
        <group ref={seat} position={[0, 3, 0]}>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.4, -1.2, 0]}>
              <cylinderGeometry args={[0.014, 0.014, 2.4, 8]} />
              <meshStandardMaterial color="#9b9c92" metalness={0.8} />
            </mesh>
          ))}
          <mesh position={[0, -2.4, 0]}>
            <boxGeometry args={[1, 0.09, 0.42]} />
            <meshStandardMaterial color="#404b40" />
          </mesh>
        </group>
      )}
      {p.kind === "seesaw" && (
        <group ref={plank} position={[0, 0.95, 0]}>
          <mesh castShadow>
            <boxGeometry args={[4, 0.12, 0.4]} />
            <meshStandardMaterial color="#8d765b" roughness={0.88} />
          </mesh>
          {[-1.6, 1.6].map((x) => (
            <mesh key={x} position={[x, 0.16, 0]}>
              <boxGeometry args={[0.5, 0.2, 0.44]} />
              <meshStandardMaterial color="#c4562f" roughness={0.8} />
            </mesh>
          ))}
        </group>
      )}
      {p.kind === "windmill" && (
        <group ref={blades} position={[0, 3.8, 0.07]}>
          {[0, 1, 2, 3].map((i) => (
            <mesh
              key={i}
              rotation={[0, 0, (i * Math.PI) / 2]}
              position={[
                Math.sin((i * Math.PI) / 2) * 0.7,
                Math.cos((i * Math.PI) / 2) * 0.7,
                0,
              ]}
              castShadow
            >
              <boxGeometry args={[0.3, 1.4, 0.035]} />
              <meshStandardMaterial color="#9d834b" roughness={0.88} />
            </mesh>
          ))}
        </group>
      )}
      {p.kind === "campfire" && (
        <mesh ref={flame} position={[0, 0.62, 0]}>
          <coneGeometry args={[0.34, 0.9, 8]} />
          <meshStandardMaterial
            color="#f4922f"
            emissive="#e0560d"
            emissiveIntensity={0.9}
            roughness={1}
          />
        </mesh>
      )}
      {(p.kind === "bbq" || p.kind === "fountain") && (
        <mesh ref={puff} visible={false} position={[0, 1.5, 0]}>
          <sphereGeometry args={[1, 8, 6]} />
          <meshStandardMaterial
            color={p.kind === "bbq" ? "#cfcfc8" : "#bedfdf"}
            transparent
            opacity={0.6}
          />
        </mesh>
      )}
      {(p.kind === "hoop" || p.kind === "goal") && (
        <mesh ref={ball} visible={false} position={[0, 0.4, 3.4]} castShadow>
          <sphereGeometry args={[0.22, 12, 8]} />
          <meshStandardMaterial
            color={p.kind === "hoop" ? "#be692b" : "#e3dfca"}
            roughness={0.8}
          />
        </mesh>
      )}
      {p.kind === "sandbox" && built && (
        <group position={[0.6, 0.14, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.8, 0.45, 0.8]} />
            <meshStandardMaterial color="#d3c08d" roughness={1} />
          </mesh>
          {[-0.3, 0.3].map((x) =>
            [-0.3, 0.3].map((z) => (
              <mesh key={`${x}:${z}`} position={[x, 0.38, z]} castShadow>
                <coneGeometry args={[0.16, 0.4, 8]} />
                <meshStandardMaterial color="#d3c08d" roughness={1} />
              </mesh>
            )),
          )}
        </group>
      )}
    </RigidBody>
  );
}
