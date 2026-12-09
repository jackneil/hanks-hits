/**
 * Boats and aircraft with real shapes, built in meters into material buckets.
 *
 * Boats sit with the waterline at y = 0 and the deck at `deckHeight`, bow
 * toward +Z, exactly where the old box boats sat (Transport.tsx puts the
 * camera and collider there). Aircraft sit centered on the old fuselage with
 * the landing gear touching y = -deckHeight. Rotors and propellers come back
 * in separate buckets so TransportModel can spin them.
 *
 * Reference shapes (generic, no brands): a bowrider speedboat with a deep V,
 * a pontoon boat on two aluminum tubes, a sit-down personal watercraft, an
 * open canoe, a sloop with mast, boom, main and jib, a harbor tug with heavy
 * rubber fendering, inshore and offshore fishing boats with wheelhouses, a
 * superyacht; a high-wing four-seat plane, a biplane with struts and flying
 * wires, a light helicopter and a big utility chopper. The business jet is
 * its own builder (jetBody.ts).
 */
import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { transportTuning } from "../../lib/transport";
import { bar, ellipsoid, type Point } from "./modelGeometry";
import { lathe, roundLamp, roundLoft } from "./shapes";
import { MeterKit } from "./carBodies";
import type { Buckets } from "./vehicleParts";
import { buildG700, g700Scale } from "./jetBody";
import { buildAirliner } from "./airlinerBody";

/** One hull station: z, half beam at the sheer, chine half width and height, keel and sheer heights. */
type Station = [number, number, number, number, number, number];

/**
 * A V-bottomed hull from stations running stern to bow: sheer, chine and keel
 * lines lofted between them, a flat transom, and a deck panel over the top.
 */
export function hull(k: MeterKit, stations: Station[], hullKey = "paint", deckKey = "deck") {
  const ring = ([z, beam, cx, cy, keel, sheer]: Station) => [
    [-beam, sheer, z],
    [-cx, cy, z],
    [0, keel, z],
    [cx, cy, z],
    [beam, sheer, z],
  ];
  const rings = stations.map(ring);
  const pos: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) =>
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < 4; j++) {
      const a = rings[i][j],
        b = rings[i][j + 1],
        c = rings[i + 1][j + 1],
        d = rings[i + 1][j];
      quad(a, b, c, d);
    }
  // Smooth the planking (shared vertices), then add a flat transom across
  // the stern, both ways round so it shows from behind.
  const raw = new THREE.BufferGeometry();
  raw.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  const smooth = mergeVertices(raw, 1e-4);
  smooth.computeVertexNormals();
  const sides = smooth.toNonIndexed();
  raw.dispose();
  smooth.dispose();
  const t = rings[0];
  const tr = [...t[0], ...t[1], ...t[2], ...t[0], ...t[2], ...t[4], ...t[2], ...t[3], ...t[4]];
  const back: number[] = [];
  for (let i = 0; i < tr.length; i += 9) back.push(...tr.slice(i, i + 3), ...tr.slice(i + 6, i + 9), ...tr.slice(i + 3, i + 6));
  const transom = new THREE.BufferGeometry();
  transom.setAttribute("position", new THREE.Float32BufferAttribute([...tr, ...back], 3));
  transom.computeVertexNormals();
  for (const g of [sides, transom])
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
  k.add(hullKey, sides, transom);
  // Deck over the top, a hair below the sheer so the hull lip shows.
  const deck: number[] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    const a = rings[i][0],
      b = rings[i][4],
      c = rings[i + 1][4],
      d = rings[i + 1][0];
    const y = (p: number[]) => [p[0] * 0.97, p[1] - 0.02, p[2]];
    deck.push(...y(a), ...y(c), ...y(b), ...y(a), ...y(d), ...y(c));
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.Float32BufferAttribute(deck, 3));
  dg.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((deck.length / 3) * 2), 2));
  dg.computeVertexNormals();
  k.add(deckKey, dg);
}

/** Stations for a planing V hull of this length, beam and freeboard. */
export function vHull(l: number, w: number, deck: number, draft = 0.35, flare = 0.35): Station[] {
  const half = w / 2;
  const s: Station[] = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n; // 0 stern, 1 bow
    const z = -l / 2 + t * l;
    // Full beam aft, sweeping to a fine bow.
    const plan = t < 0.55 ? 1 : Math.cos(((t - 0.55) / 0.45) * (Math.PI / 2));
    const beam = Math.max(0.03, half * (0.92 + 0.08 * Math.sin(t * Math.PI)) * Math.pow(plan, 0.8));
    const sheer = deck + flare * Math.pow(t, 3);
    const keel = -draft * (1 - Math.pow(t, 4) * 0.7) + Math.pow(t, 6) * draft * 0.6;
    const chineY = keel + draft * 0.75 + t * t * deck * 0.6;
    s.push([z, beam, beam * 0.82, Math.min(chineY, sheer - 0.05), keel, sheer]);
  }
  return s;
}

/** Wraparound windshield: a few glass panes leaning back, framed in chrome. */
function windshield(k: MeterKit, z: number, y: number, half: number, h = 0.4) {
  const panes = 5;
  for (let i = 0; i < panes; i++) {
    const a0 = -Math.PI / 2 + (i / panes) * Math.PI,
      a1 = -Math.PI / 2 + ((i + 1) / panes) * Math.PI;
    const p0: Point = [Math.sin(a0) * half, y, z + Math.cos(a0) * half * 0.35];
    const p1: Point = [Math.sin(a1) * half, y, z + Math.cos(a1) * half * 0.35];
    const mid: Point = [(p0[0] + p1[0]) / 2, y + h / 2, (p0[2] + p1[2]) / 2 - 0.08];
    const len = Math.hypot(p1[0] - p0[0], p1[2] - p0[2]);
    const g = new THREE.BoxGeometry(len, h, 0.02)
      .rotateX(-0.35)
      .rotateY(Math.atan2(p1[0] - p0[0], p1[2] - p0[2]) - Math.PI / 2)
      .translate(...mid);
    k.add("glass", g.toNonIndexed());
    g.dispose();
  }
  k.add("chrome", bar([-half, y + h, z - 0.12], [half, y + h, z - 0.12], 0.015));
}

/** Rails round the deck on stanchions. */
function rails(k: MeterKit, l: number, half: number, y: number, h = 0.7, posts = 6) {
  k.sides((s) => {
    k.tube("chrome", [s * half, y + h, -l * 0.42], [s * half, y + h, l * 0.3], 0.02);
    for (let i = 0; i < posts; i++) {
      const z = -l * 0.42 + (i * l * 0.72) / (posts - 1);
      k.tube("chrome", [s * half, y, z], [s * half, y + h, z], 0.015);
    }
  });
}

/** Outboard motor hung on the transom. */
function outboard(k: MeterKit, z: number, deck: number, size = 1) {
  k.box("dark", [0.42 * size, 0.55 * size, 0.55 * size], [0, deck + 0.2 * size, z - 0.25 * size], 0.12 * size, undefined, 2);
  k.box("dark", [0.14 * size, 0.9 * size, 0.2 * size], [0, deck - 0.45 * size, z - 0.3 * size], 0.05 * size);
  k.box("metal", [0.12 * size, 0.12 * size, 0.28 * size], [0, -0.3 * size, z - 0.32 * size], 0.04 * size);
  k.add("metal", lathe([[0.02, -0.01], [0.12 * size, 0], [0.02, 0.01]], [0, -0.3 * size, z - 0.5 * size], "z", 8));
}

/** Port (red) and starboard (green) running lights. */
function navLights(k: MeterKit, x: number, y: number, z: number) {
  k.add("navRed", ellipsoid([0.06, 0.05, 0.06], [-x, y, z]));
  k.add("navGreen", ellipsoid([0.06, 0.05, 0.06], [x, y, z]));
}

/** Cabin / wheelhouse box with a window band. */
function house(
  k: MeterKit,
  zBack: number,
  zFront: number,
  half: number,
  floor: number,
  height: number,
  key = "trim",
) {
  k.add(key, roundLoft([[zBack, half, floor, floor + height, 0.08, half * 0.92], [zFront, half * 0.95, floor, floor + height, 0.08, half * 0.85]]));
  k.add("glass", roundLoft([[zBack + 0.1, half + 0.01, floor + height * 0.55, floor + height * 0.85, 0.04, half * 0.93], [zFront + 0.02, half * 0.96 + 0.01, floor + height * 0.55, floor + height * 0.85, 0.04, half * 0.87]]));
  k.add(key, roundLoft([[zBack - 0.08, half + 0.06, floor + height - 0.02, floor + height + 0.1, 0.04], [zFront + 0.1, half + 0.06, floor + height - 0.02, floor + height + 0.1, 0.04]]));
}

export type TransportParts = {
  body: Record<string, THREE.BufferGeometry>;
  rotor?: Record<string, THREE.BufferGeometry>;
  tail?: Record<string, THREE.BufferGeometry>;
};

function merge(b: Buckets): Record<string, THREE.BufferGeometry> {
  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [key, list] of Object.entries(b)) {
    if (!list.length) continue;
    const parts = list.map((g) => (g.index ? g.toNonIndexed() : g));
    for (const p of parts) {
      if (!p.getAttribute("uv"))
        p.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(p.getAttribute("position").count * 2), 2));
      if (!p.getAttribute("normal")) p.computeVertexNormals();
    }
    out[key] = mergeAll(parts);
  }
  return out;
}

function mergeAll(parts: THREE.BufferGeometry[]) {
  const total = parts.reduce((n, p) => n + p.getAttribute("position").count, 0);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [
    ["position", 3],
    ["normal", 3],
    ["uv", 2],
  ] as const) {
    const arr = new Float32Array(total * size);
    let at = 0;
    for (const p of parts) {
      const a = p.getAttribute(name).array as Float32Array;
      arr.set(a.subarray(0, p.getAttribute("position").count * size), at);
      at += p.getAttribute("position").count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  parts.forEach((p) => p.dispose());
  return out;
}

function boat(type: string): TransportParts {
  const { length: l, width: w, deckHeight: deck } = transportTuning(type);
  const b: Buckets = {};
  const k = new MeterKit(b);
  const half = w / 2;
  if (type === "pontoon") {
    // Two aluminum tubes with pointed nose cones, a flat deck, fence panels.
    k.sides((s) => {
      k.add("metal", lathe([[0, -l / 2 + 0.1], [0.3, -l / 2 + 0.2], [0.33, -l / 2 + 0.5], [0.33, l / 2 - 1.1], [0.25, l / 2 - 0.45], [0, l / 2 - 0.05]], [s * half * 0.62, -0.05, 0], "z", 16));
    });
    k.box("frame", [w * 0.85, 0.12, l - 0.6], [0, deck - 0.12, -0.1], 0.03);
    k.box("deck", [w, 0.06, l - 0.4], [0, deck, -0.1], 0.03);
    k.sides((s) => k.box("paint", [0.05, 0.75, l - 1.6], [s * (half - 0.04), deck + 0.4, -0.35], 0.03));
    k.box("paint", [w - 0.1, 0.75, 0.05], [0, deck + 0.4, -l / 2 + 0.45], 0.03);
    rails(k, l, half - 0.04, deck + 0.77, 0.02, 2);
    // Lounge seats along both sides and the helm console.
    k.sides((s) => {
      k.box("seat", [0.55, 0.4, l * 0.45], [s * (half - 0.4), deck + 0.25, -l * 0.15], 0.1, undefined, 2);
      k.box("seat", [0.18, 0.5, l * 0.45], [s * (half - 0.15), deck + 0.6, -l * 0.15], 0.08, undefined, 2);
    });
    k.box("trim", [0.6, 0.9, 0.5], [half * 0.45, deck + 0.45, l * 0.12], 0.1);
    outboard(k, -l / 2 + 0.25, deck, 1.1);
    navLights(k, half - 0.05, deck + 0.85, l / 2 - 0.9);
    return { body: merge(b) };
  }
  if (type === "canoe") {
    // Open canoe: rounded bottom, upswept pointed ends, wooden gunwales and seats.
    const st: Station[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const z = -l / 2 + t * l;
      const plan = Math.sin(t * Math.PI);
      const beam = Math.max(0.02, half * Math.pow(plan, 0.7));
      const sheer = deck + 0.12 * Math.pow(Math.abs(t - 0.5) * 2, 3);
      st.push([z, beam, beam * 0.75, -0.12, -0.2 * Math.pow(plan, 0.4), sheer]);
    }
    hull(k, st, "paint", "dark");
    k.sides((s) => k.tube("wood", [s * half * 0.3, deck + 0.08, -l / 2 + 0.25], [s * half * 0.97, deck, 0], 0.025));
    k.sides((s) => k.tube("wood", [s * half * 0.97, deck, 0], [s * half * 0.3, deck + 0.08, l / 2 - 0.25], 0.025));
    for (const z of [-l * 0.32, 0, l * 0.3]) k.box("wood", [w * (z === 0 ? 0.95 : 0.7), 0.04, 0.12], [0, deck - 0.05, z], 0.01);
    return { body: merge(b) };
  }
  if (type === "jetski") {
    // Personal watercraft: short V hull, raised hood, saddle and handlebars.
    hull(k, vHull(l, w, deck, 0.22, 0.12), "paint", "dark");
    k.add("paint", roundLoft([[0.2, half * 0.8, deck - 0.02, deck + 0.28, 0.12, half * 0.5], [l / 2 - 0.25, half * 0.5, deck - 0.02, deck + 0.12, 0.1, half * 0.3]]));
    k.add("seat", roundLoft([[-l / 2 + 0.35, 0.2, deck, deck + 0.22, 0.09], [0.25, 0.22, deck, deck + 0.28, 0.1]]));
    k.tube("dark", [0, deck + 0.3, 0.35], [0, deck + 0.5, 0.28], 0.03);
    k.tube("dark", [-0.32, deck + 0.52, 0.25], [0.32, deck + 0.52, 0.25], 0.02);
    k.sides((s) => k.tube("rubber", [s * 0.26, deck + 0.52, 0.25], [s * 0.36, deck + 0.52, 0.24], 0.028));
    k.add("glass", roundLoft([[0.42, 0.2, deck + 0.25, deck + 0.4, 0.05, 0.14], [0.55, 0.18, deck + 0.22, deck + 0.28, 0.04, 0.12]]));
    k.add("metal", lathe([[0.08, 0], [0.07, -0.18]], [0, 0.0, -l / 2 + 0.05], "z", 12));
    return { body: merge(b) };
  }
  // Everything else starts as a V hull; working boats are deeper and fuller.
  // Only the tug is a heavy working hull; the offshore center console has a
  // deep V, the bass boat a low flat one.
  const heavy = type === "tugboat";
  const yacht = type === "yacht";
  const draft = heavy ? 0.6 + l * 0.02 : yacht ? 1.0 : type === "fishingboat" ? 0.85 : type === "minifishingboat" ? 0.3 : 0.38;
  hull(k, vHull(l, w, deck, draft, heavy ? 0.5 : yacht ? 0.9 : type === "fishingboat" ? 0.6 : 0.4));
  // Rub rail along the sheer.
  k.sides((s) => k.tube(heavy ? "rubber" : "chrome", [s * half * 0.99, deck + 0.02, -l / 2 + 0.1], [s * half * 0.9, deck + 0.05, l * 0.3], heavy ? 0.08 : 0.025));
  navLights(k, half * 0.75, deck + 0.4, l * 0.25);
  if (type === "boat") {
    // MasterCraft XT23 wake boat: an inboard (no motor on the transom), a
    // swim platform off the stern, the wakeboard tower arching over the
    // cockpit with board racks and speakers, the wraparound windshield, a
    // helm with its dash screens and wheel, bow lounges and wraparound
    // stern seating.
    windshield(k, l * 0.12, deck + 0.05, half * 0.86, 0.45);
    // Helm (starboard, -x) and observer (port) consoles with the walkthrough.
    for (const s of [-1, 1]) k.box("trim", [half * 0.7, 0.62, 0.7], [s * half * 0.5, deck + 0.31, l * 0.06], 0.1);
    k.box("gloss", [half * 0.55, 0.04, 0.4], [-half * 0.5, deck + 0.63, l * 0.06], 0.02, [-0.35, 0, 0]);
    k.box("lamp", [half * 0.45, 0.02, 0.28], [-half * 0.5, deck + 0.645, l * 0.055], 0.01, [-0.35, 0, 0]);
    k.tube("dark", [-half * 0.5, deck + 0.55, l * 0.02], [-half * 0.5, deck + 0.68, -0.05], 0.025);
    k.add("dark", new THREE.TorusGeometry(0.18, 0.02, 6, 20).rotateX(-0.5).translate(-half * 0.5, deck + 0.72, -0.08).toNonIndexed());
    // Driver bucket and observer seat, the wraparound stern lounge, all in
    // white marine vinyl.
    for (const s of [-1, 1]) {
      k.box("trim", [0.5, 0.18, 0.5], [s * half * 0.5, deck + 0.15, -l * 0.06], 0.07, undefined, 2);
      k.box("trim", [0.5, 0.55, 0.14], [s * half * 0.5, deck + 0.4, -l * 0.11], 0.06, undefined, 2);
      k.box("trim", [0.45, 0.3, l * 0.3], [s * (half - 0.32), deck + 0.15, -l * 0.27], 0.1, undefined, 2);
    }
    k.box("trim", [w * 0.82, 0.3, 0.5], [0, deck + 0.15, -l * 0.42], 0.1, undefined, 2);
    // Bow lounges along both sides.
    for (const s of [-1, 1]) k.box("trim", [0.42, 0.28, l * 0.22], [s * half * 0.5, deck + 0.12, l * 0.3], 0.1, undefined, 2);
    // Swim platform off the transom.
    k.box("deck", [w * 0.9, 0.08, 0.75], [0, deck - 0.32, -l / 2 - 0.35], 0.03);
    // Wakeboard tower: two legs a side up to a flat top, speakers and racks.
    const ty = deck + 1.95,
      tz = -l * 0.08;
    k.sides((s) => {
      k.tube("dark", [s * half * 0.88, deck + 0.05, tz + 0.55], [s * half * 0.62, ty, tz + 0.1], 0.04);
      k.tube("dark", [s * half * 0.88, deck + 0.05, tz - 0.6], [s * half * 0.62, ty, tz - 0.1], 0.04);
      k.add("dark", lathe([[0.12, 0], [0.13, 0.22], [0.1, 0.25]], [s * half * 0.55, ty - 0.2, tz - 0.05], "z", 12).rotateY(Math.PI).translate(2 * s * half * 0.55, 0, 2 * (tz - 0.05)));
      // Board rack with a board in it.
      k.tube("metal", [s * half * 0.62, ty - 0.05, tz], [s * (half * 0.62 + 0.25), ty - 0.15, tz], 0.02);
      k.box("dark", [0.03, 0.42, 1.3], [s * (half * 0.62 + 0.28), ty - 0.35, tz], 0.03);
    });
    k.box("gloss", [half * 1.3, 0.1, 0.6], [0, ty + 0.03, tz], 0.04);
    k.box("lamp", [0.2, 0.06, 0.04], [0, ty + 0.03, tz + 0.31], 0.015);
    // Two-tone hull graphic along the sheer.
    k.sides((s) => k.box("dark", [0.012, 0.22, l * 0.7], [s * half * 0.975, deck - 0.2, -l * 0.04], 0.004));
    return { body: merge(b) };
  }
  if (type === "sailboat") {
    // Sloop: cabin top, cockpit, mast, boom, mainsail, jib and rigging.
    house(k, -l * 0.12, l * 0.2, half * 0.55, deck, 0.45, "trim");
    const mast = deck + 9;
    k.add("metal", lathe([[0.07, 0], [0.06, mast - deck], [0, mast - deck + 0.05]], [0, deck, l * 0.08], "y", 10));
    k.tube("metal", [0, deck + 1.0, l * 0.08], [0, deck + 1.05, -l * 0.38], 0.05);
    // Mainsail: a slightly cambered triangle from mast to boom end.
    const sail = (pts: Point[], camber: number) => {
      const g = new THREE.BufferGeometry();
      const [a, c, d] = pts;
      const m: Point = [(a[0] + c[0] + d[0]) / 3 + camber, (a[1] + c[1] + d[1]) / 3, (a[2] + c[2] + d[2]) / 3];
      const p = [...a, ...c, ...m, ...c, ...d, ...m, ...d, ...a, ...m];
      g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(18), 2));
      g.computeVertexNormals();
      k.add("sail", g);
    };
    sail([[0, mast - 0.3, l * 0.08 - 0.05], [0, deck + 1.1, l * 0.08 - 0.05], [0, deck + 1.1, -l * 0.37]], 0.25);
    sail([[0, mast - 1.2, l * 0.1], [0, deck + 0.9, l * 0.1], [0, deck + 0.7, l * 0.47]], 0.2);
    // Forestay, backstay and shrouds.
    k.tube("dark", [0, mast - 0.2, l * 0.08], [0, deck + 0.4, l / 2 - 0.1], 0.008);
    k.tube("dark", [0, mast - 0.2, l * 0.08], [0, deck + 0.4, -l / 2 + 0.1], 0.008);
    k.sides((s) => k.tube("dark", [0, mast - 1.5, l * 0.08], [s * half * 0.9, deck + 0.1, l * 0.05], 0.006));
    k.add("metal", lathe([[0.04, 0], [0.04, -0.9]], [0, -0.3, -l * 0.42], "y", 8));
    return { body: merge(b) };
  }
  if (type === "tugboat") {
    // Harbor tug: tall wheelhouse with all-round windows, a stack, towing
    // bitts, and thick rubber fenders round the bow.
    house(k, -l * 0.12, l * 0.12, half * 0.65, deck, 1.4, "trim");
    house(k, -l * 0.05, l * 0.08, half * 0.5, deck + 1.5, 1.1, "trim");
    k.box("dark", [0.7, 1.6, 0.9], [0, deck + 2.6, -l * 0.2], 0.15, undefined, 2);
    k.box("red", [0.72, 0.25, 0.92], [0, deck + 3.2, -l * 0.2], 0.12);
    for (let i = 0; i < 8; i++) {
      const a = (i / 7) * Math.PI - Math.PI / 2;
      k.add("rubber", ellipsoid([0.32, 0.35, 0.32], [Math.sin(a) * half * 0.55, deck - 0.1, l / 2 - 0.9 + Math.cos(a) * 0.7]));
    }
    k.sides((s) => {
      for (let i = 0; i < 6; i++) k.add("rubber", lathe([[0.22, -0.3], [0.25, 0], [0.22, 0.3]], [s * half * 0.98, deck - 0.3, -l * 0.35 + i * l * 0.12], "z", 10));
    });
    for (const z of [-l * 0.38, -l * 0.3]) k.add("dark", lathe([[0.15, 0], [0.15, 0.4], [0.22, 0.45], [0, 0.46]], [0, deck, z], "y", 10));
    k.tube("metal", [0, deck + 2.6, l * 0.02], [0, deck + 4.4, l * 0.02], 0.06);
    rails(k, l, half * 0.95, deck, 0.8, 7);
    return { body: merge(b) };
  }
  if (type === "minifishingboat") {
    // Tracker Pro Team 175 bass boat: low aluminum V, side console with a
    // little windshield, casting decks fore and aft with pedestal seats,
    // the trolling motor on the bow, a big outboard on the transom.
    k.box("deck", [w * 0.9, 0.05, l * 0.3], [0, deck + 0.05, l * 0.28], 0.02);
    k.box("deck", [w * 0.9, 0.05, l * 0.2], [0, deck + 0.05, -l * 0.36], 0.02);
    k.box("trim", [0.55, 0.75, 0.6], [-half * 0.55, deck + 0.38, l * 0.0], 0.06);
    k.box("glass", [0.55, 0.3, 0.02], [-half * 0.55, deck + 0.9, l * 0.0 + 0.3], 0.02, [-0.35, 0, 0]);
    k.box("lamp", [0.3, 0.02, 0.2], [-half * 0.55, deck + 0.76, l * 0.0 + 0.1], 0.01, [-0.4, 0, 0]);
    k.add("dark", new THREE.TorusGeometry(0.15, 0.018, 6, 18).rotateX(-0.6).translate(-half * 0.55, deck + 0.72, -0.25).toNonIndexed());
    for (const [x, z] of [
      [-half * 0.55, -l * 0.12],
      [half * 0.4, -l * 0.12],
      [0, l * 0.3],
      [0, -l * 0.36],
    ]) {
      k.tube("metal", [x, deck + 0.05, z], [x, deck + 0.5, z], 0.035);
      k.box("seat", [0.45, 0.12, 0.42], [x, deck + 0.55, z], 0.05);
      k.box("seat", [0.42, 0.3, 0.1], [x, deck + 0.75, z - 0.2], 0.04);
    }
    // Livewell lids and the bow trolling motor.
    k.box("gloss", [0.5, 0.02, 0.4], [0, deck + 0.085, -l * 0.3], 0.02);
    k.tube("dark", [half * 0.3, deck + 0.1, l / 2 - 0.3], [half * 0.3, -0.5, l / 2 - 0.15], 0.025);
    k.box("dark", [0.12, 0.12, 0.35], [half * 0.3, -0.5, l / 2 - 0.15], 0.05);
    k.box("dark", [0.2, 0.2, 0.25], [half * 0.3, deck + 0.2, l / 2 - 0.3], 0.04);
    outboard(k, -l / 2, deck, 1.15);
    return { body: merge(b) };
  }
  if (type === "fishingboat") {
    // Grady-White Canyon 336 center console: the console with its glass and
    // electronics, a hardtop T-top on four legs with rod holders and lights,
    // the leaning post, bow seating, a big fish box, triple outboards.
    const cz = l * 0.02;
    k.box("trim", [1.4, 1.2, 1.5], [0, deck + 0.6, cz], 0.12);
    k.box("glass", [1.4, 0.45, 0.04], [0, deck + 1.42, cz + 0.68], 0.04, [-0.4, 0, 0]);
    k.box("gloss", [1.1, 0.04, 0.5], [0, deck + 1.22, cz + 0.55], 0.02, [-0.5, 0, 0]);
    for (const x of [-0.27, 0.27]) k.box("lamp", [0.48, 0.02, 0.34], [x, deck + 1.235, cz + 0.55], 0.01, [-0.5, 0, 0]);
    k.add("dark", new THREE.TorusGeometry(0.2, 0.02, 6, 20).rotateX(-0.7).translate(0, deck + 1.1, cz - 0.82).toNonIndexed());
    // T-top on four legs, rod holders along its back edge.
    const top = deck + 2.6;
    for (const [x, z] of [
      [-0.75, cz + 0.9],
      [0.75, cz + 0.9],
      [-0.75, cz - 1.3],
      [0.75, cz - 1.3],
    ])
      k.tube("metal", [x, deck + 0.02, z], [x * 0.9, top, z * 0.95], 0.045);
    k.box("trim", [2.2, 0.12, 2.8], [0, top + 0.06, cz - 0.2], 0.08);
    for (let i = 0; i < 6; i++) k.tube("metal", [-0.75 + i * 0.3, top, cz - 1.55], [-0.75 + i * 0.3, top + 0.45, cz - 1.75], 0.025);
    k.sides((s) => k.box("lamp", [0.18, 0.06, 0.06], [s * 0.6, top + 0.06, cz + 1.2], 0.015));
    // Leaning post with its seat back, the bow seats, the fish box.
    k.box("trim", [1.3, 0.9, 0.6], [0, deck + 0.45, cz - 1.15], 0.08);
    k.box("seat", [1.3, 0.45, 0.12], [0, deck + 1.1, cz - 1.42], 0.05);
    for (const s of [-1, 1]) k.box("seat", [0.5, 0.35, l * 0.18], [s * half * 0.55, deck + 0.18, l * 0.3], 0.1, undefined, 2);
    k.box("trim", [1.2, 0.5, 0.8], [0, deck + 0.25, l * 0.3], 0.08);
    k.box("gloss", [1.1, 0.03, 0.7], [0, deck + 0.52, l * 0.3], 0.02);
    // Triple outboards hung on the transom bracket.
    for (const x of [-0.75, 0, 0.75]) {
      k.box("trim", [0.55, 0.85, 0.75], [x, deck + 0.3, -l / 2 - 0.4], 0.14, undefined, 2);
      k.box("dark", [0.18, 1.0, 0.25], [x, deck - 0.6, -l / 2 - 0.45], 0.06);
      k.add("metal", lathe([[0.02, -0.01], [0.16, 0], [0.02, 0.01]], [x, -0.5, -l / 2 - 0.7], "z", 8));
    }
    rails(k, l, half * 0.95, deck, 0.75, 8);
    return { body: merge(b) };
  }
  // Superyacht: sleek hull, three decks of white with dark glass bands, a
  // radar arch and a sun deck. The tender, jet ski and helicopter on deck are
  // drawn by TransportModel from their own models.
  for (let i = 0; i < 3; i++) {
    const floor = deck + i * 1.5;
    const back = -l * (0.18 - i * 0.04),
      front = l * (0.3 - i * 0.07);
    const hh = half * (0.8 - i * 0.1);
    k.add("trim", roundLoft([[back, hh, floor, floor + 1.5, 0.2, hh * 0.95], [front - 1.5, hh, floor, floor + 1.5, 0.2, hh * 0.95], [front, hh * 0.7, floor, floor + 0.8, 0.2, hh * 0.5]]));
    k.add("glass", roundLoft([[back + 0.3, hh + 0.02, floor + 0.55, floor + 1.25, 0.08, hh * 0.97], [front - 1.4, hh + 0.02, floor + 0.55, floor + 1.25, 0.08, hh * 0.97]]));
  }
  k.sides((s) => k.tube("trim", [s * half * 0.55, deck + 4.5, -l * 0.02], [s * half * 0.2, deck + 6.4, -l * 0.08], 0.15));
  k.tube("trim", [-half * 0.2, deck + 6.4, -l * 0.08], [half * 0.2, deck + 6.4, -l * 0.08], 0.15);
  k.add("metal", lathe([[0.5, 0], [0.5, 0.15], [0, 0.18]], [0, deck + 6.55, -l * 0.08], "y", 16));
  rails(k, l, half * 0.96, deck, 0.9, 10);
  return { body: merge(b) };
}

type CockpitSpec = {
  /** 2 side by side, or 4 with a rear bench. */
  seats: 2 | 4;
  /** Seat centers off the middle, and how far forward the front seats sit. */
  seatX: number;
  seatZ: number;
  floor: number;
  /** Where the instrument panel's face is, and the height of its middle. */
  panelZ: number;
  panelY: number;
  /** Inside half width of the cabin, for the floor and side panels. */
  half: number;
  /** Half width of the instrument panel, when the nose narrows ahead of the seats. */
  panelHalf?: number;
  /** Side trim panels; off inside a round glass bubble, which they would poke through. */
  walls?: boolean;
  /** A plane's control yoke, a helicopter's cyclic and collective, or an airliner-style sidestick. */
  stick: "yoke" | "cyclic" | "sidestick";
  /** Glass-cockpit screens instead of the round "six pack" of dials. */
  screens: boolean;
  /** Width of each glass-cockpit screen (a jet's are big). */
  screenSize?: number;
};

/** One round dial facing aft (-z): a dark face, a white bezel, a bright needle. */
function dial(k: MeterKit, x: number, y: number, z: number, r: number) {
  k.add("gloss", lathe([[0, 0], [r, 0], [r, -0.012]], [x, y, z], "z", 14));
  k.add("trim", new THREE.TorusGeometry(r, r * 0.14, 4, 14).translate(x, y, z - 0.012).toNonIndexed());
  k.box("amber", [r * 0.14, r * 0.8, 0.004], [x, y + r * 0.3, z - 0.016], 0.001, [0, 0, 0.7]);
}

/**
 * A flight deck: floor and side trim, the seats with headrests, the panel
 * under its glareshield with dials or screens and the radio stack, rudder
 * pedals, and the controls (twin yokes, or cyclic sticks with collectives).
 */
function cockpit(k: MeterKit, c: CockpitSpec) {
  const { seatX, seatZ, floor, panelZ, panelY, half } = c;
  k.box("cabin", [half * 2, 0.04, panelZ - seatZ + 1.4], [0, floor, (panelZ + seatZ - 1.4) / 2], 0.01);
  if (c.walls !== false) k.sides((s) => k.box("cabin", [0.03, 0.5, panelZ - seatZ + 1.2], [s * (half - 0.02), floor + 0.3, (panelZ + seatZ - 1.2) / 2], 0.01));
  const seat = (x: number, z: number, w: number) => {
    k.box("seat", [w, 0.12, 0.46], [x, floor + 0.32, z], 0.05, undefined, 2);
    k.box("seat", [w, 0.62, 0.1], [x, floor + 0.68, z - 0.27], 0.05, [-0.18, 0, 0], 2);
    k.box("seat", [Math.min(w, 0.26), 0.18, 0.08], [x, floor + 1.08, z - 0.35], 0.04, [-0.18, 0, 0]);
    k.box("dark", [w * 0.9, 0.3, 0.3], [x, floor + 0.15, z], 0.02);
  };
  k.sides((s) => seat(s * seatX, seatZ, 0.42));
  if (c.seats === 4) seat(0, seatZ - 0.85, seatX * 2 + 0.4);
  // Panel and glareshield.
  const ph = c.panelHalf ?? half;
  k.box("dark", [ph * 2 - 0.06, 0.42, 0.08], [0, panelY, panelZ], 0.03, [-0.1, 0, 0]);
  k.box("gap", [ph * 2 - 0.1, 0.05, 0.24], [0, panelY + 0.24, panelZ - 0.06], 0.02);
  const face = panelZ - 0.045;
  k.sides((s) => {
    if (c.screens) {
      const sw = c.screenSize ?? 0.18;
      for (const dx of [-(sw / 2 + 0.02), sw / 2 + 0.02]) {
        k.box("gloss", [sw, sw * 1.1, 0.01], [s * seatX + dx, panelY + 0.02, face], 0.01);
        // A sky-over-ground attitude picture and a bright heading bar.
        k.box("sky", [sw * 0.85, sw * 0.45, 0.004], [s * seatX + dx, panelY + 0.02 + sw * 0.24, face - 0.007], 0.001);
        k.box("lamp", [sw * 0.75, 0.012, 0.004], [s * seatX + dx, panelY + 0.02 - sw * 0.3, face - 0.007], 0.001);
      }
    } else {
      // The six pack: airspeed, attitude, altimeter over turn, heading, climb.
      for (let i = 0; i < 6; i++) dial(k, s * seatX + (i % 3 - 1) * 0.1, panelY + (i < 3 ? 0.08 : -0.03), face, 0.042);
    }
  });
  // Radio and engine stack in the middle.
  for (let i = 0; i < 4; i++) {
    k.box("gap", [0.18, 0.05, 0.02], [0, panelY + 0.12 - i * 0.065, face], 0.005);
    k.box("amber", [0.07, 0.015, 0.004], [-0.04, panelY + 0.12 - i * 0.065, face - 0.012], 0.001);
  }
  k.sides((s) => {
    // Rudder pedals.
    for (const dx of [-0.08, 0.08]) k.box("metal", [0.07, 0.14, 0.03], [s * seatX + dx, floor + 0.12, panelZ - 0.15], 0.01, [0.5, 0, 0]);
    if (c.stick === "yoke") {
      // A yoke on a shaft out of the panel: the ram's-horn wheel.
      const y = panelY - 0.06,
        z = panelZ - 0.32;
      k.tube("metal", [s * seatX, y, panelZ - 0.02], [s * seatX, y, z], 0.018);
      k.box("dark", [0.26, 0.05, 0.04], [s * seatX, y, z], 0.02);
      for (const dx of [-0.13, 0.13]) k.box("dark", [0.04, 0.14, 0.045], [s * seatX + dx, y + 0.06, z], 0.018);
    } else if (c.stick === "sidestick") {
      // Side console outboard of each seat with the sidestick and its grip,
      // the thrust levers on the pedestal between the seats.
      k.box("dark", [0.2, 0.5, 0.7], [s * (seatX + 0.38), floor + 0.25, seatZ + 0.15], 0.04);
      k.tube("dark", [s * (seatX + 0.38), floor + 0.5, seatZ + 0.2], [s * (seatX + 0.38), floor + 0.68, seatZ + 0.17], 0.018);
      k.box("rubber", [0.05, 0.12, 0.06], [s * (seatX + 0.38), floor + 0.72, seatZ + 0.17], 0.02);
      k.box("dark", [0.3, 0.45, 0.8], [0, floor + 0.22, seatZ + 0.45], 0.04);
      k.tube("metal", [s * 0.05, floor + 0.45, seatZ + 0.45], [s * 0.05, floor + 0.62, seatZ + 0.38], 0.012);
      k.box("trim", [0.05, 0.03, 0.04], [s * 0.05, floor + 0.63, seatZ + 0.38], 0.01);
    } else {
      // Cyclic stick between the knees, collective lever beside the seat.
      k.tube("dark", [s * seatX, floor + 0.05, seatZ + 0.45], [s * seatX, floor + 0.62, seatZ + 0.33], 0.018);
      k.box("rubber", [0.05, 0.1, 0.05], [s * seatX, floor + 0.66, seatZ + 0.32], 0.02);
      k.tube("dark", [s * seatX + 0.27, floor + 0.3, seatZ - 0.15], [s * seatX + 0.27, floor + 0.42, seatZ + 0.3], 0.02);
    }
  });
  // Throttle and mixture knobs (plane) or the overhead switch panel (heli).
  if (c.stick === "yoke") {
    k.tube("chrome", [-0.03, panelY - 0.12, face], [-0.03, panelY - 0.12, face - 0.12], 0.006);
    k.add("dark", ellipsoid([0.02, 0.02, 0.02], [-0.03, panelY - 0.12, face - 0.12]));
    k.tube("chrome", [0.03, panelY - 0.12, face], [0.03, panelY - 0.12, face - 0.09], 0.006);
    k.add("red", ellipsoid([0.02, 0.02, 0.02], [0.03, panelY - 0.12, face - 0.09]));
  }
}

/** A biplane's open cockpit, cut into the top of the fuselage at height y. */
function openCockpit(k: MeterKit, z: number, y: number) {
  k.add("gap", ellipsoid([0.34, 0.03, 0.5], [0, y, z]));
  k.add("rubber", new THREE.TorusGeometry(1, 0.045, 5, 18).rotateX(Math.PI / 2).scale(0.36, 1, 0.52).translate(0, y + 0.01, z).toNonIndexed());
  k.box("glass", [0.4, 0.22, 0.02], [0, y + 0.13, z + 0.55], 0.03, [-0.35, 0, 0]);
  k.box("dark", [0.5, 0.16, 0.05], [0, y - 0.06, z + 0.4], 0.02, [-0.3, 0, 0]);
  for (let i = 0; i < 3; i++) dial(k, (i - 1) * 0.12, y - 0.04, z + 0.37, 0.035);
  k.tube("dark", [0, y - 0.4, z + 0.05], [0, y + 0.05, z + 0.12], 0.016);
  k.box("rubber", [0.04, 0.08, 0.04], [0, y + 0.08, z + 0.12], 0.015);
  k.box("seat", [0.4, 0.2, 0.08], [0, y + 0.02, z - 0.42], 0.04);
}

function aircraft(type: string): TransportParts {
  if (type === "jet") return businessJet();
  if (type === "airliner") return airliner();
  const tune = transportTuning(type);
  const l = tune.length,
    span = tune.width,
    gear = -tune.deckHeight;
  const b: Buckets = {},
    rotor: Buckets = {},
    tail: Buckets = {};
  const k = new MeterKit(b),
    rk = new MeterKit(rotor),
    tk = new MeterKit(tail);
  if (tune.helicopter) {
    const big = type === "chopper";
    const cabinR = big ? 1.0 : 0.75;
    // Cabin: a glass bubble (small) or a boxy hull with windows (big).
    if (big) {
      // Cabin, then the cockpit: a low nose tub under a glazed canopy with
      // a solid roof, so the two pilots show through the glass.
      k.add("paint", roundLoft([[-l * 0.15, cabinR, -0.6, 0.9, 0.35, cabinR * 0.85], [l * 0.18, cabinR, -0.6, 0.9, 0.35, cabinR * 0.85]]));
      k.add("paint", roundLoft([[l * 0.18, cabinR, -0.6, 0.02, 0.3], [l * 0.33, cabinR * 0.62, -0.45, -0.12, 0.25]]));
      k.add("glass", roundLoft([[l * 0.18, cabinR * 0.97, 0.0, 0.88, 0.25, cabinR * 0.8], [l * 0.26, cabinR * 0.82, -0.05, 0.66, 0.22, cabinR * 0.62], [l * 0.335, cabinR * 0.6, -0.14, 0.2, 0.15, cabinR * 0.45]]));
      k.box("paint", [cabinR * 1.6, 0.08, 0.7], [0, 0.86, l * 0.215], 0.04, [-0.12, 0, 0]);
      for (const x of [-0.02, 1]) k.sides((s) => k.box("dark", [0.06, 0.8, 0.06], [s * cabinR * 0.84 * x, 0.36, l * 0.255], 0.02, [-0.5, 0, 0]));
      cockpit(k, { seats: 2, seatX: 0.45, seatZ: l * 0.22, floor: -0.5, panelZ: l * 0.3, panelY: 0.12, half: cabinR * 0.8, stick: "cyclic", screens: true });
      k.sides((s) => {
        for (let i = 0; i < 3; i++) k.box("glass", [0.02, 0.45, 0.5], [s * cabinR * 0.99, 0.35, -l * 0.1 + i * 0.7], 0.08);
      });
      k.add("dark", roundLoft([[-l * 0.12, 0.55, 0.85, 1.3, 0.2], [l * 0.12, 0.6, 0.85, 1.35, 0.2]]));
    } else {
      // Bell 407 nose: a big glass bubble over a painted belly, the
      // pilot and co-pilot side by side behind a hooded console; cabin
      // windows in the doors behind.
      k.add("glass", ellipsoid([cabinR, 0.85, 1.15], [0, 0.1, l * 0.12]));
      // Painted belly: the lower half of the bubble only, open on top.
      k.add("paint", new THREE.SphereGeometry(1, 18, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(cabinR * 1.01, 0.42, 1.12).translate(0, -0.3, l * 0.12).toNonIndexed());
      k.add("paint", roundLoft([[-l * 0.12, cabinR * 0.85, -0.55, 0.55, 0.3], [l * 0.06, cabinR * 0.95, -0.6, 0.35, 0.35]]));
      k.sides((s) => {
        for (const z of [-l * 0.07, l * 0.0]) k.box("glass", [0.02, 0.38, 0.48], [s * cabinR * 0.89, 0.15, z], 0.08);
        k.box("dark", [0.04, 0.95, 0.04], [s * cabinR * 0.92, 0.1, l * 0.05], 0.01);
      });
      cockpit(k, { seats: 2, seatX: 0.3, seatZ: l * 0.09, floor: -0.34, panelZ: l * 0.2, panelY: 0.0, half: 0.5, panelHalf: cabinR * 0.72, walls: false, stick: "cyclic", screens: false });
    }
    // Tail boom, fin and horizontal stabilizer.
    k.add("paint", lathe([[big ? 0.45 : 0.3, 0], [big ? 0.22 : 0.15, l * 0.55]], [0, 0.25, -l * 0.08], "z", 14).rotateY(Math.PI).translate(0, 0, -l * 0.16));
    k.box("paint", [0.08, 1.2, 0.7], [0, 0.75, -l * 0.62], 0.04, [0.35, 0, 0]);
    k.box("paint", [1.4, 0.06, 0.4], [0, 0.3, -l * 0.55], 0.03);
    // Skids on cross tubes down to the ground.
    k.sides((s) => {
      k.tube("metal", [s * cabinR * 0.9, gear + 0.06, -l * 0.15], [s * cabinR * 0.9, gear + 0.06, l * 0.22], 0.05);
      k.tube("metal", [s * cabinR * 0.9, gear + 0.06, l * 0.22], [s * cabinR * 0.9, gear + 0.2, l * 0.28], 0.05);
      for (const z of [-l * 0.08, l * 0.14]) k.tube("metal", [s * cabinR * 0.9, gear + 0.06, z], [s * cabinR * 0.5, -0.5, z], 0.04);
    });
    // Mast and the spinning parts: hub with blades, tail rotor.
    k.tube("metal", [0, big ? 1.3 : 0.6, 0], [0, (big ? 1.3 : 0.6) + 0.35, 0], 0.08);
    const hubY = 0; // TransportModel places the rotor group at the mast top.
    rk.add("metal", lathe([[0.22, -0.08], [0.25, 0], [0.18, 0.1], [0, 0.12]], [0, hubY, 0], "y", 12));
    const blades = big ? 4 : 3;
    for (let i = 0; i < blades; i++) {
      const a = (i * Math.PI * 2) / blades;
      const g = new THREE.BoxGeometry(span / 2 - 0.2, 0.04, big ? 0.4 : 0.28)
        .translate(span / 4 + 0.1, hubY, 0)
        .rotateY(a);
      rk.add("dark", g);
    }
    tk.add("metal", lathe([[0.08, -0.04], [0.08, 0.04]], [0, 0, 0], "x", 8));
    for (const a of [0, Math.PI / 2])
      tk.add("dark", new THREE.BoxGeometry(0.03, big ? 1.6 : 1.2, 0.14).rotateX(a));
    return { body: merge(b), rotor: merge(rotor), tail: merge(tail) };
  }
  // Fixed wing.
  const biplane = type === "biplane";
  const fr = biplane ? 0.55 : 0.65;
  // Fuselage: rounded nose, cabin section, tapering tail cone.
  k.add(
    "paint",
    roundLoft(
      biplane
          ? [
              [-l * 0.48, 0.1, 0.0, 0.25, 0.05],
              [-l * 0.1, fr * 0.8, -0.55, 0.55, 0.3, fr * 0.6],
              [l * 0.15, fr, -0.65, 0.75, 0.4, fr * 0.8],
              [l * 0.36, fr * 0.85, -0.55, 0.45, 0.35, fr * 0.7],
              [l * 0.43, 0.42, -0.35, 0.25, 0.2],
            ]
          : // The four-seat plane's tail cone stops at the cabin; the cabin
            // and the cowl are built below so the cabin shows through glass.
            [
              [-l * 0.48, 0.1, 0.0, 0.25, 0.05],
              [-l * 0.1, fr * 0.8, -0.55, 0.55, 0.3, fr * 0.6],
              [-l * 0.02, fr * 0.85, -0.6, 0.68, 0.35, fr * 0.7],
            ],
      4,
    ),
  );
  // Cabin windows (or an open cockpit for the biplane).
  if (biplane) {
    // Two open cockpits in tandem, each with a leather coaming, a little
    // windscreen, a panel of round gauges and a control stick.
    for (const z of [l * 0.1, -l * 0.08]) openCockpit(k, z, z > 0 ? 0.72 : 0.62);
  } else {
    // Cessna 172: the cabin tub up to the window sills, a raked
    // windshield, the cowl ahead of it, a door seam and its handle.
    // The tub is a belly under the floor and two side skins, not a solid,
    // so from the pilot's seat the floor and panel show, not a lid.
    k.add("paint", roundLoft([[-l * 0.02, fr * 0.85, -0.6, -0.42, 0.08], [l * 0.22, fr * 0.97, -0.65, -0.42, 0.08]]));
    k.sides((s) => {
      const side = new THREE.Shape([new THREE.Vector2(-l * 0.02, -0.6), new THREE.Vector2(l * 0.22, -0.65), new THREE.Vector2(l * 0.22, 0.2), new THREE.Vector2(-l * 0.02, 0.2)]);
      const g = new THREE.ExtrudeGeometry(side, { depth: 0.04, bevelEnabled: false }).rotateY(-Math.PI / 2);
      g.translate(s * fr * 0.88 + 0.02, 0, 0);
      k.add("paint", g.toNonIndexed());
      g.dispose();
    });
    const canopy = roundLoft([[-l * 0.02, fr * 0.84, 0.18, 0.68, 0.2, fr * 0.66], [l * 0.12, fr * 0.96, 0.18, 0.74, 0.25, fr * 0.76], [l * 0.235, fr * 0.95, 0.18, 0.32, 0.25, fr * 0.78]]);
    k.add("glass", canopy);
    // The same glass seen from the seats: mirrored, which turns its faces
    // inward, so the pilot looks out through tinted windows, not open air.
    const inner = canopy.clone().scale(-0.985, 0.99, 0.99);
    inner.computeVertexNormals();
    k.add("glass", inner);
    // Headliner under the wing, the windshield's center post, the window
    // frames along the roof and the sills, and the compass on the glareshield.
    k.box("headliner", [fr * 1.55, 0.03, l * 0.235], [0, 0.71, l * 0.1], 0.01);
    k.tube("dark", [0, 0.33, l * 0.232], [0, 0.73, l * 0.122], 0.018);
    k.sides((s) => {
      k.tube("dark", [s * fr * 0.83, 0.67, -l * 0.02], [s * fr * 0.95, 0.73, l * 0.125], 0.02);
      k.tube("dark", [s * fr * 0.88, 0.2, -l * 0.02], [s * fr * 0.96, 0.2, l * 0.235], 0.02);
      k.tube("dark", [s * fr * 0.86, 0.2, l * 0.045], [s * fr * 0.9, 0.7, l * 0.045], 0.018);
    });
    k.box("dark", [0.03, 0.06, 0.03], [0, 0.42, l * 0.2 - 0.12], 0.01);
    k.add("dark", ellipsoid([0.05, 0.045, 0.05], [0, 0.47, l * 0.2 - 0.12]));
    k.box("trim", [0.05, 0.02, 0.004], [0, 0.47, l * 0.2 - 0.172], 0.001);
    k.add("paint", roundLoft([[l * 0.22, fr * 0.97, -0.65, 0.34, 0.35, fr * 0.78], [l * 0.36, fr * 0.85, -0.55, 0.22, 0.32, fr * 0.66], [l * 0.43, 0.42, -0.35, 0.12, 0.2]]));
    k.sides((s) => {
      k.box("dark", [0.04, 0.55, 0.05], [s * fr * 0.9, 0.45, l * 0.135], 0.01, [-0.15, 0, 0]);
      k.box("dark", [0.04, 0.55, 0.05], [s * fr * 0.88, 0.43, -l * 0.0], 0.01);
      k.box("chrome", [0.03, 0.03, 0.12], [s * fr * 0.98, 0.05, l * 0.1], 0.01);
    });
    cockpit(k, { seats: 4, seatX: 0.27, seatZ: l * 0.09, floor: -0.5, panelZ: l * 0.2, panelY: 0.12, half: fr * 0.8, stick: "yoke", screens: false });
  }
  // Cowling with a radial engine (biplane) or a smooth nose and spinner.
  if (biplane)
    for (let i = 0; i < 7; i++) {
      const a = (i * Math.PI * 2) / 7;
      k.add("metal", bar([0, 0, l * 0.42], [Math.sin(a) * 0.42, Math.cos(a) * 0.42, l * 0.42], 0.08));
    }
  rk.add("chrome", lathe([[0.18, 0], [0.12, 0.2], [0, 0.32]], [0, 0, 0], "z", 14));
  for (const a of biplane ? [0, Math.PI] : [Math.PI / 2, -Math.PI / 2]) {
    const g = new THREE.BoxGeometry(0.16, l * 0.13, 0.04).translate(0, l * 0.065 + 0.12, 0).rotateZ(a);
    rk.add("dark", g);
  }
  // Wings: tapered planks with rounded tips.
  const wing = (y: number, z: number, chord: number) =>
    k.add("paint", roundLoft([[z - chord, span / 2, y - 0.07, y + 0.07, 0.06, span / 2 - 0.15], [z, span / 2, y - 0.08, y + 0.1, 0.07, span / 2 - 0.15]], 3));
  if (biplane) {
    wing(-0.45, l * 0.22, 1.2);
    wing(1.0, l * 0.28, 1.2);
    k.sides((s) => {
      for (const dz of [-0.9, -0.15]) k.tube("metal", [s * span * 0.36, -0.4, l * 0.22 + dz], [s * span * 0.36, 0.95, l * 0.28 + dz], 0.035);
      // Flying wires crossing between the struts.
      k.tube("dark", [s * span * 0.36, -0.4, l * 0.22 - 0.5], [s * 0.4, 0.95, l * 0.28 - 0.5], 0.008);
      k.tube("dark", [s * 0.4, -0.4, l * 0.22 - 0.5], [s * span * 0.36, 0.95, l * 0.28 - 0.5], 0.008);
      k.tube("metal", [s * 0.35, 0.55, l * 0.22], [s * 0.3, 0.95, l * 0.26], 0.03);
    });
  } else {
    wing(0.78, l * 0.2, 1.5);
    k.sides((s) => k.tube("metal", [s * fr * 0.9, -0.35, l * 0.1], [s * span * 0.28, 0.72, l * 0.1], 0.035));
  }
  // Tailplane and fin with a rudder line.
  k.box("paint", [span * 0.32, 0.06, 0.9], [0, 0.12, -l * 0.42], 0.03);
  k.add("paint", roundLoft([[-l * 0.5, 0.04, 0.1, 1.4, 0.03], [-l * 0.36, 0.05, 0.1, 0.35, 0.03]], 2));
  // Landing gear: a taildragger for the biplane, tricycle with wheel pants for the plane.
  const leg = (x: number, z: number, r: number, pant: boolean) => {
    k.tube("metal", [Math.sign(x) * 0.3, -0.4, z], [x, gear + r, z], 0.04);
    k.add("rubber", lathe([[r * 0.5, -0.07], [r, -0.06], [r, 0.06], [r * 0.5, 0.07]], [x, gear + r, z], "x", 14));
    if (pant) k.add("paint", ellipsoid([0.13, r * 1.2, r * 2.2], [x, gear + r + 0.03, z]));
  };
  k.sides((s) => leg(s * (biplane ? 0.8 : 1.1), l * (biplane ? 0.28 : 0.05), biplane ? 0.3 : 0.22, !biplane));
  if (biplane) leg(0.01, -l * 0.45, 0.12, false);
  else leg(0.01, l * 0.36, 0.18, true);
  // Landing lights and nav lights on the wing tips.
  k.add("navRed", ellipsoid([0.07, 0.05, 0.07], [-span / 2 + 0.05, biplane ? 1.0 : 0.78, l * 0.15]));
  k.add("navGreen", ellipsoid([0.07, 0.05, 0.07], [span / 2 - 0.05, biplane ? 1.0 : 0.78, l * 0.15]));
  const lamp = roundLamp(0.06, [0, -0.3, l * 0.44]);
  k.add("chrome", lamp.bezel);
  k.add("lamp", lamp.lens);
  return { body: merge(b), rotor: merge(rotor) };
}

/**
 * The Gulfstream G700 (jetBody.ts), built in real meters then shrunk to the
 * game's jet length. Its flight deck is the shared cockpit() with big
 * screens and sidesticks.
 */
function businessJet(): TransportParts {
  const real: Buckets = {};
  buildG700(new MeterKit(real), (k) =>
    cockpit(k, { seats: 2, seatX: 0.5, seatZ: 11.55, floor: -0.95, panelZ: 12.75, panelY: -0.05, half: 0.7, panelHalf: 1.0, walls: false, stick: "sidestick", screens: true, screenSize: 0.34 }),
  );
  const s = g700Scale(transportTuning("jet").length);
  const b: Buckets = {};
  for (const [key, list] of Object.entries(real)) b[key] = list.map((g) => g.scale(s, s, s));
  return { body: merge(b) };
}

/** The Boeing 737-800 style airliner (airlinerBody.ts), built at its real size. */
function airliner(): TransportParts {
  const b: Buckets = {};
  buildAirliner(new MeterKit(b));
  return { body: merge(b) };
}

const CACHE = new Map<string, TransportParts>();
/** Cached parts for one boat or aircraft type. */
export function transportParts(type: string, water: boolean): TransportParts {
  let p = CACHE.get(type);
  if (!p) {
    p = water ? boat(type) : aircraft(type);
    CACHE.set(type, p);
  }
  return p;
}
