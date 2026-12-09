"use client";

import * as THREE from "three";
import { bar, combine, rounded } from "./modelGeometry";
import { lathe } from "./shapes";
import { finish, solidFinish, tireMudFinish } from "./materials";
import { treadForParts, type TireTread } from "../../lib/parts";
import { BIKES } from "../../lib/catalog";
import { ConceptWheel } from "./conceptCar";

/**
 * Every tread WheelModel knows how to build: the bought tires from
 * lib/parts.ts, plus "ag", the tall chevron-bar tire farm machines wear.
 */
/** "hd": the heavy-duty pickup wheel (8 lugs, 18 in rim, all-terrain tire). */
export type WheelTread = TireTread | "ag" | "bicycle" | "moto" | "concept" | "hd" | "aero" | "monster";

/** Tire, rim, and (for steel farm wheels) a separate bare-metal hub and nuts. */
type WheelParts = {
  tire: THREE.BufferGeometry;
  rim: THREE.BufferGeometry;
  hub?: THREE.BufferGeometry;
};
const wheelCache = new Map<string, WheelParts>();
/** Geometry belongs to this bounded catalog cache, never to an individual wheel. */
export function wheelGeometry(
  radius: number,
  tread: WheelTread = "knobby",
): WheelParts {
  // Radii that differ by float noise (lift-kit math) share one wheel.
  radius = Math.round(radius * 1000) / 1000;
  const cacheKey = `${radius}:${tread}`;
  const cached = wheelCache.get(cacheKey);
  if (cached) return cached;
  const parts =
    tread === "street"
      ? streetWheel(radius)
      : tread === "aero"
        ? aeroWheel(radius)
      : tread === "paddle"
        ? paddleWheel(radius)
        : tread === "bare"
          ? bareWheel(radius)
          : tread === "ag"
            ? agWheel(radius)
            : tread === "bicycle"
              ? spokedWheel(radius, 0.09, 32, false)
              : tread === "moto"
                ? spokedWheel(radius, 0.3, 36, true)
            : tread === "hd"
              ? hdWheel(radius)
            : tread === "monster"
              ? monsterWheel(radius)
            : // Mud tires are the trail tire with fat, tall, open lugs.
            knobbyWheel(radius, tread === "mud");
  wheelCache.set(cacheKey, parts);
  return parts;
}

/**
 * The tire carcass: a profile spun around the axle (local X). `half` is half
 * the tread width, `bead` the radius where the tire meets the rim, `crown`
 * the outer radius, and `bulge` how far the sidewall balloons past the tread.
 * `grooves` cuts circumferential channels into the crown (street tires).
 */
function carcass(
  bead: number,
  crown: number,
  half: number,
  bulge: number,
  grooves: number[] = [],
) {
  const side = crown - bead;
  const pts: [number, number][] = [
    [bead, -half * 0.78],
    [bead + side * 0.25, -half * 0.98 - bulge],
    [bead + side * 0.6, -half - bulge],
    [crown - side * 0.12, -half * 0.97 - bulge * 0.5],
    [crown - side * 0.02, -half * 0.86],
    [crown, -half * 0.7],
  ];
  const tread: [number, number][] = [];
  for (const g of grooves) {
    const w = half * 0.06;
    tread.push(
      [crown, g - w],
      [crown - side * 0.08, g - w * 0.6],
      [crown - side * 0.08, g + w * 0.6],
      [crown, g + w],
    );
  }
  const mirror = (list: [number, number][]) =>
    list.map(([r, x]) => [r, -x] as [number, number]).reverse();
  return lathe([...pts, ...tread, ...mirror(pts)], [0, 0, 0], "x", 40);
}

/**
 * The wheel itself on both faces: a rolled lip, a dished face, `spokes`
 * spokes, a hub with lug nuts and a center cap. `width` is the barrel width.
 */
function rimParts(
  outer: number,
  width: number,
  spokes: number,
  spokeWidth: number,
  dish = 0.35,
  lugs = 5,
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = [];
  const half = width / 2;
  // Barrel with a rolled lip at each edge.
  parts.push(
    lathe(
      [
        [outer * 0.93, -half],
        [outer * 1.02, -half * 0.98],
        [outer * 1.03, -half * 0.9],
        [outer * 0.95, -half * 0.84],
        [outer * 0.93, -half * 0.3],
        [outer * 0.93, half * 0.3],
        [outer * 0.95, half * 0.84],
        [outer * 1.03, half * 0.9],
        [outer * 1.02, half * 0.98],
        [outer * 0.93, half],
      ],
      [0, 0, 0],
      "x",
      32,
    ),
  );
  for (const s of [-1, 1]) {
    const face = s * half * (1 - dish);
    // Dished hub plate the spokes grow out of.
    parts.push(
      lathe(
        s > 0
          ? [
              [0, face + half * 0.05],
              [outer * 0.25, face + half * 0.06],
              [outer * 0.32, face],
              [outer * 0.32, face - half * 0.2],
            ]
          : [
              [outer * 0.32, face + half * 0.2],
              [outer * 0.32, face],
              [outer * 0.25, face - half * 0.06],
              [0, face - half * 0.05],
            ],
        [0, 0, 0],
        "x",
        20,
      ),
    );
    // Spokes from the hub out to the lip, leaning out toward the face.
    for (let i = 0; i < spokes; i++) {
      const a = (i * Math.PI * 2) / spokes + (s > 0 ? 0 : Math.PI / spokes);
      const spoke = new THREE.BoxGeometry(
        half * 0.16,
        outer * 0.66,
        spokeWidth,
      );
      spoke
        .translate(0, outer * 0.6, 0)
        .rotateZ(-s * 0.12)
        .rotateX(a)
        .translate(face + s * half * 0.04, 0, 0);
      parts.push(spoke.toNonIndexed());
      spoke.dispose();
    }
    // Lug nuts on a bolt circle, then the center cap.
    for (let i = 0; i < lugs; i++) {
      const a = (i * Math.PI * 2) / lugs;
      const nut = new THREE.CylinderGeometry(
        outer * 0.045,
        outer * 0.05,
        half * 0.14,
        6,
      );
      nut
        .rotateZ(Math.PI / 2)
        .translate(
          face + s * half * 0.1,
          Math.sin(a) * outer * 0.19,
          Math.cos(a) * outer * 0.19,
        );
      parts.push(nut.toNonIndexed());
      nut.dispose();
    }
    parts.push(
      lathe(
        [
          [outer * 0.11, 0],
          [outer * 0.1, half * 0.1],
          [outer * 0.06, half * 0.16],
          [0, half * 0.17],
        ],
        [0, 0, 0],
        "y",
        12,
      )
        .rotateZ(-s * (Math.PI / 2))
        .translate(face + s * half * 0.06, 0, 0),
    );
  }
  return parts;
}

/** Low-profile performance tire on a big multi-spoke alloy: supercars and racers. */
function streetWheel(radius: number) {
  const half = radius * 0.4;
  const tire = carcass(radius * 0.7, radius, half, radius * 0.03, [
    -half * 0.45,
    0,
    half * 0.45,
  ]);
  const rim = rimParts(radius * 0.7, half * 1.8, 10, radius * 0.07, 0.25);
  return { tire, rim: combine(rim) };
}

/**
 * Tesla aero wheel (Model S, X and Y): the low-profile street tire with a
 * smooth, nearly flat aero cover over the rim on both faces, swept by five
 * curved turbine blades and a small center cap, the way Tesla's aero
 * wheels cut the wind.
 */
function aeroWheel(radius: number) {
  const { tire, rim } = streetWheel(radius);
  const half = radius * 0.4;
  const parts: THREE.BufferGeometry[] = [rim];
  const r = radius * 0.69;
  for (const side of [-1, 1]) {
    const x = side * half * 0.86;
    // The dished cover itself.
    parts.push(new THREE.CylinderGeometry(r, r * 0.98, 0.012, 40).rotateZ(Math.PI / 2).translate(x, 0, 0).toNonIndexed());
    // Five curved blades, raised a few millimeters off the cover.
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      for (let j = 0; j < 4; j++) {
        const t = j / 3;
        const rr = r * (0.3 + 0.6 * t);
        const ang = a + t * 0.55;
        parts.push(
          new THREE.BoxGeometry(0.008, r * 0.2, 0.022)
            .rotateX(-ang)
            .translate(x + side * 0.008, Math.sin(ang) * rr, Math.cos(ang) * rr)
            .toNonIndexed(),
        );
      }
    }
    // Center cap with the T badge area.
    parts.push(new THREE.CylinderGeometry(r * 0.2, r * 0.22, 0.02, 24).rotateZ(Math.PI / 2).translate(x + side * 0.01, 0, 0).toNonIndexed());
  }
  return { tire, rim: combine(parts) };
}

/**
 * Heavy-duty pickup wheel (Ford Super Duty): a 35 in all-terrain tire on an
 * 18 in six-spoke alloy with the big eight-lug hub. Three rows of siped
 * tread blocks across the crown, chunky shoulder blocks over the sidewall.
 */
function hdWheel(radius: number) {
  const half = radius * 0.34;
  const crown = radius * 0.94;
  const tread: THREE.BufferGeometry[] = [carcass(radius * 0.53, crown, half, radius * 0.035, [-half * 0.32, half * 0.32])];
  const count = 30;
  for (let i = 0; i < count; i++) {
    const angle = (i * Math.PI * 2) / count;
    for (const [x, w, stagger] of [
      [-half * 0.62, half * 0.5, 0],
      [0, half * 0.5, 0.5],
      [half * 0.62, half * 0.5, 0],
    ] as const) {
      const block = new THREE.BoxGeometry(w, radius * 0.06, radius * 0.15);
      block
        .rotateY(x === 0 ? 0 : Math.sign(x) * 0.18)
        .translate(x, crown + radius * 0.022, 0)
        .rotateX(angle + (stagger * Math.PI * 2) / count);
      tread.push(block.toNonIndexed());
      block.dispose();
    }
    for (const side of [-1, 1]) {
      const shoulder = new THREE.BoxGeometry(half * 0.16, radius * 0.12, radius * 0.12);
      shoulder.translate(side * half * 0.98, crown - radius * 0.04, 0).rotateX(angle + (side > 0 ? 0 : Math.PI / count));
      tread.push(shoulder.toNonIndexed());
      shoulder.dispose();
    }
  }
  const rim = rimParts(radius * 0.53, half * 1.8, 6, radius * 0.12, 0.28, 8);
  return { tire: combine(tread), rim: combine(rim) };
}

/**
 * The trail tire every truck, quad and side-by-side rolls on: a ballooned
 * carcass with two staggered rows of tread blocks that wrap over the
 * shoulder. Mud tires get fewer, taller, wider-spaced paddle lugs.
 */
function knobbyWheel(radius: number, mud = false) {
  const half = radius * 0.38;
  const crown = radius * 0.9;
  const tread: THREE.BufferGeometry[] = [
    carcass(radius * 0.6, crown, half, radius * 0.04),
  ];
  const count = mud ? 14 : 22;
  const lugHeight = radius * (mud ? 0.15 : 0.1);
  for (const side of [-1, 1]) {
    for (let i = 0; i < count; i++) {
      const angle = ((i + (side > 0 ? 0 : 0.5)) * Math.PI * 2) / count;
      // Crown block, angled like a chevron half.
      const block = new THREE.BoxGeometry(
        half * (mud ? 0.95 : 0.78),
        lugHeight,
        radius * (mud ? 0.2 : 0.17),
      );
      block
        .rotateY(side * (mud ? 0.5 : 0.32))
        .translate(side * half * 0.46, crown + lugHeight * 0.45, 0)
        .rotateX(angle);
      tread.push(block.toNonIndexed());
      block.dispose();
      // Shoulder block stepping down onto the sidewall.
      const shoulder = new THREE.BoxGeometry(
        half * 0.22,
        radius * 0.17,
        radius * (mud ? 0.18 : 0.13),
      );
      shoulder
        .translate(side * half * 1.0, crown - radius * 0.04, 0)
        .rotateX(angle);
      tread.push(shoulder.toNonIndexed());
      shoulder.dispose();
    }
  }
  const rim = rimParts(radius * 0.6, half * 1.75, 6, radius * 0.11);
  return { tire: combine(tread), rim: combine(rim) };
}

/**
 * Farm tire: a tall, wide carcass with deep chevron bars that meet in the
 * middle, on a steel center with a big dish and plenty of lug nuts. This is
 * the shape everyone knows from tractors and combines.
 */
function agWheel(radius: number) {
  const half = radius * 0.42;
  const crown = radius * 0.9;
  const tread: THREE.BufferGeometry[] = [
    carcass(radius * 0.62, crown, half, radius * 0.03),
  ];
  const bars = 20;
  for (const side of [-1, 1])
    for (let i = 0; i < bars; i++) {
      const angle = ((i + (side > 0 ? 0 : 0.5)) * Math.PI * 2) / bars;
      // One leg of the chevron, leaning back from the center line.
      const leg = new THREE.BoxGeometry(half * 1.1, radius * 0.13, radius * 0.1);
      leg
        .translate(side * half * 0.5, 0, 0)
        .rotateY(side * 0.62)
        .translate(0, crown + radius * 0.05, 0)
        .rotateX(angle);
      tread.push(leg.toNonIndexed());
      leg.dispose();
    }
  const { disc, hub } = steelRim(radius * 0.62, half * 1.7);
  return { tire: combine(tread), rim: combine(disc), hub: combine(hub) };
}

/**
 * Monster truck tire: 66 by 43 inches, so nearly as wide as it is tall, a
 * fat round carcass and deep cut paddle lugs in a chevron, on a small dark
 * 25-inch beadlock wheel with its ring of bolts and a center cap.
 */
function monsterWheel(radius: number) {
  const half = radius * 0.5;
  const crown = radius * 0.9;
  const bead = radius * 0.4;
  const tread: THREE.BufferGeometry[] = [carcass(bead, crown, half, radius * 0.06)];
  const lugs = 18;
  for (const side of [-1, 1])
    for (let i = 0; i < lugs; i++) {
      const angle = ((i + (side > 0 ? 0 : 0.5)) * Math.PI * 2) / lugs;
      // A tall paddle leaning back from the center line, wrapping onto the
      // shoulder so the lugs show from the side.
      const leg = new THREE.BoxGeometry(half * 1.05, radius * 0.12, radius * 0.12);
      leg
        .translate(side * half * 0.48, 0, 0)
        .rotateY(side * 0.5)
        .translate(0, crown + radius * 0.04, 0)
        .rotateX(angle);
      tread.push(leg.toNonIndexed());
      leg.dispose();
      const shoulder = new THREE.BoxGeometry(radius * 0.06, radius * 0.16, radius * 0.11)
        .translate(side * half * 1.02, crown - radius * 0.05, 0)
        .rotateX(angle);
      tread.push(shoulder.toNonIndexed());
      shoulder.dispose();
    }
  // Small beadlock wheel: barrel, dished face, the beadlock ring and bolts.
  const w = half * 1.6;
  const disc: THREE.BufferGeometry[] = [
    lathe(
      [
        [bead * 0.96, -w / 2],
        [bead * 1.02, -w / 2],
        [bead * 0.97, -w * 0.42],
        [bead * 0.95, w * 0.42],
        [bead * 1.02, w / 2],
        [bead * 0.96, w / 2],
      ],
      [0, 0, 0],
      "x",
      28,
    ),
  ];
  const hub: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const f = s * w * 0.5;
    disc.push(lathe(s > 0 ? [[bead * 0.95, f], [bead * 0.6, f - s * w * 0.12], [bead * 0.3, f - s * w * 0.1], [0, f - s * w * 0.06]] : [[0, f - s * w * 0.06], [bead * 0.3, f - s * w * 0.1], [bead * 0.6, f - s * w * 0.12], [bead * 0.95, f]], [0, 0, 0], "x", 24));
    // Beadlock ring and its bolts.
    hub.push(lathe([[bead * 1.12, f], [bead * 1.12, f + s * w * 0.05], [bead * 0.94, f + s * w * 0.05], [bead * 0.94, f]], [0, 0, 0], "x", 28));
    for (let i = 0; i < 24; i++) {
      const a = (i * Math.PI * 2) / 24;
      const bolt = new THREE.CylinderGeometry(radius * 0.012, radius * 0.012, w * 0.04, 6)
        .rotateZ(Math.PI / 2)
        .translate(f + s * w * 0.07, Math.sin(a) * bead * 1.03, Math.cos(a) * bead * 1.03);
      hub.push(bolt.toNonIndexed());
      bolt.dispose();
    }
    hub.push(
      lathe([[bead * 0.22, 0], [bead * 0.2, s * w * 0.05], [0, s * w * 0.06]], [0, 0, 0], "x", 16).translate(f - s * w * 0.1, 0, 0),
    );
  }
  return { tire: combine(tread), rim: combine(disc), hub: combine(hub) };
}

/**
 * A painted steel farm wheel: flanged barrel, a deep pressed disc with a
 * raised rib ring and bolt-on ears, and a bare-metal center hub with a big
 * circle of lug nuts. Painted parts and bare metal come back separately.
 */
function steelRim(outer: number, width: number) {
  const half = width / 2;
  const disc: THREE.BufferGeometry[] = [
    lathe(
      [
        [outer * 0.94, -half],
        [outer * 1.05, -half * 0.99],
        [outer * 1.06, -half * 0.9],
        [outer * 0.96, -half * 0.82],
        [outer * 0.94, 0],
        [outer * 0.96, half * 0.82],
        [outer * 1.06, half * 0.9],
        [outer * 1.05, half * 0.99],
        [outer * 0.94, half],
      ],
      [0, 0, 0],
      "x",
      36,
    ),
  ];
  const hub: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const f = s * half * 0.15;
    const pts: [number, number][] = [
      [outer * 0.95, f - s * half * 0.05],
      [outer * 0.8, f + s * half * 0.08],
      [outer * 0.62, f + s * half * 0.1],
      [outer * 0.55, f + s * half * 0.2],
      [outer * 0.46, f + s * half * 0.2],
      [outer * 0.4, f + s * half * 0.12],
      [outer * 0.3, f + s * half * 0.14],
      [outer * 0.3, f + s * half * 0.3],
    ];
    disc.push(lathe(s > 0 ? pts : pts.slice().reverse(), [0, 0, 0], "x", 32));
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const ear = new THREE.BoxGeometry(half * 0.12, outer * 0.16, outer * 0.12)
        .translate(f + s * half * 0.12, outer * 0.86, 0)
        .rotateX(a);
      disc.push(ear.toNonIndexed());
      ear.dispose();
    }
    hub.push(
      lathe(
        [
          [outer * 0.3, 0],
          [outer * 0.29, half * 0.05],
          [outer * 0.17, half * 0.08],
          [outer * 0.15, half * 0.22],
          [outer * 0.08, half * 0.27],
          [0, half * 0.28],
        ],
        [0, 0, 0],
        "y",
        20,
      )
        .rotateZ(-s * (Math.PI / 2))
        .translate(f + s * half * 0.3, 0, 0),
    );
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10;
      const nut = new THREE.CylinderGeometry(outer * 0.025, outer * 0.028, half * 0.1, 6)
        .rotateZ(Math.PI / 2)
        .translate(f + s * half * 0.36, Math.sin(a) * outer * 0.23, Math.cos(a) * outer * 0.23);
      hub.push(nut.toNonIndexed());
      nut.dispose();
    }
  }
  return { disc, hub };
}


/**
 * A wire-spoked wheel: a narrow tire on a thin rim laced to a small hub,
 * crossing spokes from both flanges. Bicycles get a slim tire with a fine
 * tread; the motorcycle gets a fatter dual-sport tire with small knobs.
 */
function spokedWheel(radius: number, widthRatio: number, spokes: number, knobs: boolean) {
  const half = radius * widthRatio;
  const rimR = radius * (knobs ? 0.7 : 0.88);
  const tread: THREE.BufferGeometry[] = [
    carcass(rimR, radius * (knobs ? 0.95 : 1), half, half * 0.25, knobs ? [] : [0]),
  ];
  if (knobs)
    for (let i = 0; i < 30; i++)
      for (const side of [-1, 1]) {
        const lug = new THREE.BoxGeometry(half * 0.7, radius * 0.06, radius * 0.08)
          .translate(side * half * 0.4, radius * 0.97, 0)
          .rotateX(((i + (side > 0 ? 0 : 0.5)) * Math.PI * 2) / 30);
        tread.push(lug.toNonIndexed());
        lug.dispose();
      }
  const rim: THREE.BufferGeometry[] = [
    lathe(
      [
        [rimR * 0.96, -half * 0.75],
        [rimR * 1.01, -half * 0.8],
        [rimR * 0.98, 0],
        [rimR * 1.01, half * 0.8],
        [rimR * 0.96, half * 0.75],
        [rimR * 0.94, 0],
      ],
      [0, 0, 0],
      "x",
      32,
    ),
    lathe(
      [
        [radius * 0.05, -half * 1.4],
        [radius * 0.07, -half * 1.2],
        [radius * 0.05, 0],
        [radius * 0.07, half * 1.2],
        [radius * 0.05, half * 1.4],
      ],
      [0, 0, 0],
      "x",
      12,
    ),
  ];
  for (let i = 0; i < spokes; i++) {
    const a = (i * Math.PI * 2) / spokes;
    const side = i % 2 ? 1 : -1;
    // Tangential lacing: each spoke leaves the hub at an angle.
    const h = a + side * 0.35;
    const g = new THREE.CylinderGeometry(radius * 0.006, radius * 0.006, 1, 4);
    const from = new THREE.Vector3(side * half * 1.2, Math.sin(h) * radius * 0.07, Math.cos(h) * radius * 0.07);
    const to = new THREE.Vector3(side * half * 0.3, Math.sin(a) * rimR * 0.95, Math.cos(a) * rimR * 0.95);
    const d = to.clone().sub(from);
    g.scale(1, d.length(), 1)
      .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()))
      .translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    rim.push(g.toNonIndexed());
    g.dispose();
  }
  return { tire: combine(tread), rim: combine(rim) };
}

/** Big scooped paddles, like a sand or mud drag tire. */
function paddleWheel(radius: number) {
  const half = radius * 0.4;
  const treads: THREE.BufferGeometry[] = [
    carcass(radius * 0.58, radius * 0.86, half, radius * 0.04),
  ];
  // Eight fat scoops across the whole width: that is the whole look.
  for (let i = 0; i < 8; i++) {
    const paddle = rounded(
      [half * 2.1, radius * 0.16, radius * 0.24],
      [0, 0, 0],
      radius * 0.04,
    );
    paddle.translate(0, radius * 0.9, 0).rotateX((i * Math.PI) / 4);
    treads.push(paddle);
  }
  const rim = rimParts(radius * 0.58, half * 1.75, 5, radius * 0.12);
  return { tire: combine(treads), rim: combine(rim) };
}

/** No tires at all: a bare rim rolling on the ground. Ridiculous on purpose. */
function bareWheel(radius: number) {
  const rim: THREE.BufferGeometry[] = [];
  const barrel = new THREE.CylinderGeometry(
    radius * 0.92,
    radius * 0.92,
    radius * 0.44,
    22,
    1,
    true,
  );
  rim.push(barrel.rotateZ(Math.PI / 2));
  for (const side of [-1, 1]) {
    const lip = new THREE.TorusGeometry(radius * 0.92, radius * 0.05, 6, 22);
    lip.rotateY(Math.PI / 2).translate(side * radius * 0.22, 0, 0);
    rim.push(lip);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      rim.push(
        bar(
          [side * radius * 0.2, 0, 0],
          [
            side * radius * 0.2,
            Math.sin(a) * radius * 0.85,
            Math.cos(a) * radius * 0.85,
          ],
          radius * 0.05,
        ),
      );
    }
  }
  rim.push(bar([-radius * 0.24, 0, 0], [radius * 0.24, 0, 0], radius * 0.15));
  // An empty tire geometry keeps the two-mesh shape every caller expects.
  return { tire: new THREE.BufferGeometry(), rim: combine(rim) };
}

/**
 * The cheap wheel for parked rides seen from a few car lengths away: the
 * same tire size and rim color in a few hundred triangles.
 */
function lowWheel(radius: number, tread: WheelTread): WheelParts {
  const thin = tread === "bicycle" || tread === "moto";
  const half = radius * (thin ? 0.12 : tread === "monster" ? 0.5 : 0.38);
  const bead = radius * (thin ? 0.9 : tread === "hd" ? 0.53 : tread === "monster" ? 0.4 : 0.62);
  const tire = lathe(
    [
      [bead, -half * 0.8],
      [radius * 0.97, -half],
      [radius, -half * 0.6],
      [radius, half * 0.6],
      [radius * 0.97, half],
      [bead, half * 0.8],
    ],
    [0, 0, 0],
    "x",
    16,
  );
  const rimGeo = lathe(
    [
      [0, -half * 0.75],
      [bead, -half * 0.8],
      [bead, half * 0.8],
      [0, half * 0.75],
    ],
    [0, 0, 0],
    "x",
    12,
  );
  return { tire, rim: rimGeo };
}

/** Axle is local X. Parent owns steering, spin and suspension. */
export function WheelModel({
  radius,
  tread = "knobby",
  mud = 0,
  rim,
  lod = "full",
}: {
  radius: number;
  tread?: WheelTread;
  /** 0..1, how caked in mud the tires are. Optional, clean by default. */
  mud?: number;
  /** Paint for steel farm wheels (see rimColorFor). Alloy wheels ignore it. */
  rim?: string;
  /** "low" for parked rides a few car lengths away (see lowWheel). */
  lod?: "full" | "low";
}) {
  // The Tesla rolls on the showroom car's own wheels (models/conceptCar.tsx).
  if (tread === "concept")
    return (
      <ConceptWheel
        fallback={<WheelModel radius={radius} tread="street" mud={mud} />}
      />
    );
  const parts = lod === "low" ? lowWheelGeometry(radius, tread) : wheelGeometry(radius, tread);
  return (
    <group name="treaded-wheel">
      <mesh
        geometry={parts.tire}
        material={tireFinish(mud)}
        castShadow
        receiveShadow
      />
      <mesh
        geometry={parts.rim}
        material={
          parts.hub || (lod === "low" && rim)
            ? solidFinish(rim ?? (tread === "monster" ? MONSTER_RIM : STEEL_RIM_DEFAULT))
            : finish("alloy")
        }
        castShadow
      />
      {parts.hub && (
        <mesh geometry={parts.hub} material={finish("metal")} castShadow />
      )}
    </group>
  );
}

const lowCache = new Map<string, WheelParts>();
export function lowWheelGeometry(radius: number, tread: WheelTread): WheelParts {
  radius = Math.round(radius * 1000) / 1000;
  const key = `${radius}:${tread}`;
  let parts = lowCache.get(key);
  if (!parts) {
    parts = lowWheel(radius, tread);
    // Steel farm rims keep their paint (hub slot drives the rim color).
    lowCache.set(key, parts);
  }
  return parts;
}

/**
 * Sports cars ride on slicks everywhere, not just in the viewer. Pass the
 * ride's bolted-on parts and a bought set of tires wins over the stock look.
 */
export function treadFor(
  vehicleId: string,
  parts?: readonly string[],
): WheelTread {
  if (vehicleId === "moto" || vehicleId === "bike" || BIKES.some(([id]) => id === vehicleId)) {
    // Two-wheelers keep spoked wheels unless the kid bolts on other tires.
    // The Sur-Ron is a dirt bike too: knobby moto tires on spoked rims.
    const spoked: WheelTread = vehicleId === "moto" || vehicleId === "supere" ? "moto" : "bicycle";
    const bought = parts ? treadForParts({ parts: [...parts] }, "knobby") : "knobby";
    return bought === "knobby" ? spoked : bought;
  }
  if (FARM_TIRES.has(vehicleId)) {
    // Farm machines keep their bar tires until the kid buys something else.
    const bought = parts ? treadForParts({ parts: [...parts] }, "knobby") : "knobby";
    return bought === "knobby" ? "ag" : bought;
  }
  if (vehicleId === "tesla") {
    // Its own wheels, until the kid bolts on a different set of tires.
    const bought = parts ? treadForParts({ parts: [...parts] }, "street") : "street";
    return bought === "street" ? "concept" : bought;
  }
  if (vehicleId === "kingofsea") {
    // King of the Sea wears the Roadster's own wheels (it IS a Roadster).
    const bought = parts ? treadForParts({ parts: [...parts] }, "street") : "street";
    return bought === "street" ? "concept" : bought;
  }
  if (vehicleId === "cybertruck") {
    // Aero wheel covers over the rims, until the kid bolts on other tires.
    const bought = parts ? treadForParts({ parts: [...parts] }, "street") : "street";
    return bought === "street" ? "aero" : bought;
  }
  if (vehicleId === "teslas" || vehicleId === "teslax" || vehicleId === "teslay") {
    // Model S, X and Y look just like the Roadster, wheels and all.
    const bought = parts ? treadForParts({ parts: [...parts] }, "street") : "street";
    return bought === "street" ? "concept" : bought;
  }
  const stock: TireTread =
    vehicleId === "lambo" || vehicleId === "racecar" || vehicleId === "muscle"
      ? "street"
      : "knobby";
  const fitted = parts ? treadForParts({ parts: [...parts] }, stock) : stock;
  // The F-250 rolls on its own heavy-duty wheels until the kid swaps tires.
  if (vehicleId === "truck" && fitted === "knobby") return "hd";
  // The monster truck rolls on 66-inch paddle tires on small beadlocks.
  if (vehicleId === "monster" && fitted === "knobby") return "monster";
  return fitted;
}

const STEEL_RIM_DEFAULT = "#e0b52c";
/** The monster truck's beadlock wheels are powder-coated near-black. */
const MONSTER_RIM = "#24272b";
/** Farm wheel paint per machine: yellow under green, the classic farm look. */
const FARM_RIMS: Record<string, string> = {
  tractor: "#efc12e",
  midtractor: "#efc12e",
  combine: "#efc12e",
  bigtractor: "#c4c7c9",
  bigcombine: "#d33a2c",
};
/** The wheel paint for a ride's steel farm wheels, if it has them. */
export function rimColorFor(vehicleId: string): string | undefined {
  return FARM_RIMS[vehicleId];
}

const FARM_TIRES = new Set([
  "tractor",
  "midtractor",
  "bigtractor",
  "combine",
  "bigcombine",
]);

// Rubber from clean to caked, with the live mud of the ride you are in
// (components/models/materials.ts tireMudFinish). Shared like every finish.
function tireFinish(mud: number): THREE.Material {
  return tireMudFinish(mud);
}
