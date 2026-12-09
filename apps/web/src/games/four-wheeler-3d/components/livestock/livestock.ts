import * as THREE from "three";
import { Painted, blob, hash, limb, loft, rings, type Painter, type Vec3 } from "./anatomy";

/**
 * Farm livestock at real size, lofted and coat-painted:
 *  - cows: a Holstein is about 1.45 m at the withers and 2.4 m nose to tail,
 *    with a deep barrel, bony hook and pin bones, a dewlap, a long head with
 *    a broad muzzle, polled poll, flat ears, an udder, and a switch tail.
 *    Breeds: Holstein (black and white), Angus (solid black), Hereford (red
 *    with a white face). Each herd member picks one from its id.
 *  - horses: a ~15.2 hand saddle horse whose back fits the saddle and rider,
 *    with an arched neck, long head, mane, forelock and full tail. Coat
 *    colour comes from the save (material colour times a shaded vertex
 *    colour), mane, tail and hooves stay dark.
 * Parts that animate are separate: head+neck (grazing), tail (swish), and
 * one fore and one hind leg shape swung at the hip.
 */
export type Breed = "holstein" | "holstein2" | "holstein3" | "angus" | "hereford";
export type LivestockSet = {
  body: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  tail: THREE.BufferGeometry;
  fore: THREE.BufferGeometry;
  hind: THREE.BufferGeometry;
  /** Pivots in the animal's space. */
  headPivot: Vec3;
  tailPivot: Vec3;
  legs: { x: number; y: number; z: number; hind: boolean }[];
};

const BREEDS: Breed[] = ["holstein", "holstein2", "angus", "holstein3", "hereford"];
export function breedFor(id: string): Breed {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BREEDS[h % BREEDS.length];
}

const tmp = new THREE.Color();

function cowPainter(breed: Breed): Painter {
  const seed = breed === "holstein2" ? 1.7 : breed === "holstein3" ? 3.1 : 0;
  return (part, p, n, out) => {
    const m = 0.94 + hash(p.x, p.y, p.z) * 0.1;
    if (part === "hoof") return void out.set("#1f1c19");
    if (part === "eye") return void out.set("#120e0c");
    if (part === "nose") return void out.set(breed === "angus" ? "#262322" : "#5c4440");
    if (part === "udder") return void out.set("#d9a596").multiplyScalar(m);
    if (breed === "angus") {
      out.set("#1d1b1a").lerp(tmp.set("#2c2826"), Math.max(0, n.y) * 0.5);
      return void out.multiplyScalar(m);
    }
    if (breed === "hereford") {
      out.set("#7d3b1f");
      const white =
        (part === "head" && (p.z > 1.0 || n.z > 0.4)) ||
        (part === "neck" && n.y < -0.4) ||
        (part === "body" && n.y < -0.55 && p.z > 0.2) ||
        (part === "leg" && p.y < -0.6) ||
        (part === "tail" && p.y < -0.65);
      if (white) out.set("#efe9dd");
      if (part === "head" && p.z > 1.3) out.set("#cfa898");
      return void out.multiplyScalar(m);
    }
    // Holstein: big irregular black patches on white; white legs and switch.
    const f =
      Math.sin(p.z * 3.2 + 1.7 + seed) +
      Math.sin(p.y * 4.6 + p.x * 3.1 + seed * 2) +
      0.8 * Math.sin(p.x * 4.4 - p.z * 2.3 + 0.5 + seed) +
      0.5 * Math.sin((p.z + p.y) * 7.1 + seed);
    let black = f > 0.35;
    if (part === "leg") black = p.y > -0.35 && f > 0.6;
    if (part === "tail") black = p.y > -0.35 && f > 0.2;
    if (part === "head") black = !(Math.abs(p.x) < 0.045 + (p.z - 0.95) * 0.08 && p.z > 0.95);
    if (part === "head" && p.z > 1.3) return void out.set("#c9a7a0").multiplyScalar(m);
    out.set(black ? "#1a1918" : "#f1efe9");
    if (!black && n.y < -0.5) out.lerp(tmp.set("#e2ddd2"), 0.5);
    out.multiplyScalar(m);
  };
}

function horsePainter(): Painter {
  return (part, p, n, out) => {
    const m = 0.95 + hash(p.x, p.y, p.z) * 0.08;
    if (part === "hoof") return void out.set("#262220");
    if (part === "eye") return void out.set("#0e0b0a");
    if (part === "hair") return void out.set("#2a2420").multiplyScalar(m);
    if (part === "nose") return void out.set("#3d3532");
    // Shaded multiplier: a touch darker on the lower legs and muzzle.
    out.setScalar(1);
    if (part === "leg" && p.y < -0.55) out.setScalar(0.55);
    if (part === "head" && p.z > 1.2) out.setScalar(0.6);
    if (n.y < -0.5) out.multiplyScalar(0.9);
    out.multiplyScalar(m);
  };
}

function hoof(pt: Painted, y: number, z: number, split: boolean) {
  if (split)
    for (const s of [-1, 1]) pt.add(blob([0.032, 0.045, 0.065], [s * 0.026, y, z], 10, 8), "hoof");
  else pt.add(blob([0.06, 0.05, 0.07], [0, y, z], 12, 8), "hoof");
}

function buildCow(breed: Breed): LivestockSet {
  const paint = cowPainter(breed);
  const dairy = breed.startsWith("holstein");
  const body = new Painted(paint);
  body.add(
    loft(
      rings([
        [0, 1.36, -0.98, 0.04, 0.04],
        [0, 1.2, -0.94, 0.26, 0.24],
        [0, 1.08, -0.72, 0.36, 0.37],
        [0, 1.02, -0.4, 0.4, 0.43],
        [0, 0.98, 0.0, 0.43, 0.48],
        [0, 1.0, 0.35, 0.39, 0.46],
        [0, 1.06, 0.6, 0.3, 0.4],
        [0, 1.12, 0.75, 0.18, 0.28],
        [0, 1.16, 0.82, 0.04, 0.06],
      ]),
      26,
    ),
    "body",
  );
  for (const s of [-1, 1]) {
    body.add(blob([0.08, 0.035, 0.1], [s * 0.26, 1.35, -0.62]), "body");
    body.add(blob([0.045, 0.03, 0.05], [s * 0.12, 1.27, -0.91]), "body");
    body.add(blob([0.12, 0.27, 0.2], [s * 0.2, 0.98, 0.5]), "body");
    body.add(blob([0.14, 0.3, 0.25], [s * 0.19, 1.04, -0.62]), "body");
  }
  if (dairy) {
    body.add(blob([0.21, 0.15, 0.22], [0, 0.64, -0.45]), "udder");
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        body.add(limb([sx * 0.08, 0.53, -0.45 + sz * 0.09], [sx * 0.08, 0.44, -0.45 + sz * 0.09], 0.022, 0.016, 8), "udder");
  }
  const headPivot: Vec3 = [0, 1.2, 0.55];
  const head = new Painted(paint);
  head.add(
    loft(rings([[0, 1.16, 0.52, 0.25, 0.33], [0, 1.2, 0.74, 0.18, 0.26], [0, 1.25, 0.9, 0.14, 0.19]]), 20),
    "neck",
  );
  head.add(blob([0.05, 0.19, 0.2], [0, 0.96, 0.72]), "neck");
  head.add(
    loft(
      rings([
        [0, 1.34, 0.89, 0.03, 0.03],
        [0, 1.34, 0.93, 0.12, 0.13],
        [0, 1.3, 1.02, 0.13, 0.15],
        [0, 1.2, 1.14, 0.11, 0.13],
        [0, 1.08, 1.26, 0.095, 0.1],
        [0, 1.0, 1.33, 0.105, 0.08],
        [0, 0.98, 1.37, 0.09, 0.06],
        [0, 0.98, 1.39, 0.02, 0.02],
      ]),
      20,
    ),
    "head",
  );
  head.add(blob([0.11, 0.045, 0.05], [0, 1.43, 0.93]), "head");
  for (const s of [-1, 1]) {
    head.add(blob([0.12, 0.028, 0.06], [s * 0.2, 1.31, 0.95]), "head");
    head.add(blob([0.026, 0.03, 0.028], [s * 0.115, 1.27, 1.04]), "eye");
    head.add(blob([0.022, 0.018, 0.012], [s * 0.042, 1.0, 1.385]), "nose");
  }
  const tailPivot: Vec3 = [0, 1.36, -0.96];
  const tail = new Painted(paint);
  tail.add(limb([0, 0, 0], [0, -0.78, -0.08], 0.035, 0.018), "tail");
  tail.add(blob([0.055, 0.15, 0.055], [0, -0.88, -0.09]), "tail");
  const L = 1.02,
    H = 1.06;
  const fore = new Painted(paint);
  fore.add(
    loft(
      rings([
        [0, 0.12, 0, 0.09, 0.14],
        [0, -0.15 * L, 0.02, 0.085, 0.12],
        [0, -0.45 * L, 0.03, 0.06, 0.07],
        [0, -0.55 * L, 0.04, 0.052, 0.058],
        [0, -0.84 * L, 0.03, 0.04, 0.044],
        [0, -0.93 * L, 0.045, 0.05, 0.05],
        [0, -L + 0.05, 0.05, 0.045, 0.03],
      ]),
      14,
      3,
    ),
    "leg",
  );
  hoof(fore, -L + 0.04, 0.06, true);
  const hind = new Painted(paint);
  hind.add(
    loft(
      rings([
        [0, 0.15, -0.02, 0.11, 0.2],
        [0, -0.2 * H, 0.02, 0.1, 0.16],
        [0, -0.45 * H, -0.08, 0.06, 0.08],
        [0, -0.57 * H, -0.14, 0.05, 0.06],
        [0, -0.65 * H, -0.12, 0.045, 0.05],
        [0, -0.9 * H, -0.01, 0.04, 0.044],
        [0, -H + 0.05, 0.02, 0.045, 0.03],
      ]),
      14,
      3,
    ),
    "leg",
  );
  hoof(hind, -H + 0.04, 0.03, true);
  return {
    body: body.build(),
    head: head.build().translate(-headPivot[0], -headPivot[1], -headPivot[2]),
    tail: tail.build(),
    fore: fore.build(),
    hind: hind.build(),
    headPivot,
    tailPivot,
    legs: [
      { x: -0.24, y: H, z: -0.62, hind: true },
      { x: -0.24, y: L, z: 0.5, hind: false },
      { x: 0.24, y: H, z: -0.62, hind: true },
      { x: 0.24, y: L, z: 0.5, hind: false },
    ],
  };
}

function buildHorse(): LivestockSet {
  const paint = horsePainter();
  const body = new Painted(paint);
  body.add(
    loft(
      rings([
        [0, 1.18, -0.86, 0.04, 0.04],
        [0, 1.16, -0.8, 0.22, 0.25],
        [0, 1.14, -0.6, 0.3, 0.31],
        [0, 1.1, -0.3, 0.31, 0.33],
        [0, 1.09, 0.05, 0.3, 0.34],
        [0, 1.13, 0.4, 0.28, 0.33],
        [0, 1.2, 0.64, 0.22, 0.28],
        [0, 1.25, 0.74, 0.05, 0.06],
      ]),
      26,
    ),
    "body",
  );
  for (const s of [-1, 1]) {
    body.add(blob([0.1, 0.26, 0.18], [s * 0.17, 1.02, 0.48]), "body");
    body.add(blob([0.13, 0.3, 0.24], [s * 0.17, 1.08, -0.56]), "body");
  }
  const headPivot: Vec3 = [0, 1.3, 0.6];
  const head = new Painted(paint);
  head.add(
    loft(rings([[0, 1.2, 0.52, 0.2, 0.28], [0, 1.45, 0.72, 0.14, 0.22], [0, 1.7, 0.85, 0.11, 0.16], [0, 1.88, 0.93, 0.1, 0.13]]), 20),
    "neck",
  );
  head.add(
    loft(
      rings([
        [0, 1.99, 0.87, 0.02, 0.02],
        [0, 1.98, 0.92, 0.1, 0.12],
        [0, 1.9, 1.0, 0.1, 0.13],
        [0, 1.75, 1.12, 0.085, 0.1],
        [0, 1.6, 1.22, 0.07, 0.08],
        [0, 1.53, 1.28, 0.078, 0.07],
        [0, 1.51, 1.31, 0.02, 0.02],
      ]),
      20,
    ),
    "head",
  );
  head.add(
    loft(rings([[0, 1.48, 0.58, 0.025, 0.05], [0, 1.67, 0.72, 0.035, 0.08], [0, 1.9, 0.84, 0.03, 0.07], [0, 2.04, 0.92, 0.025, 0.05]]), 10),
    "hair",
  );
  head.add(blob([0.05, 0.09, 0.03], [0, 1.98, 1.0]), "hair");
  for (const s of [-1, 1]) {
    head.add(blob([0.03, 0.09, 0.04], [s * 0.06, 2.08, 0.9]), "head");
    head.add(blob([0.024, 0.028, 0.026], [s * 0.098, 1.92, 1.02]), "eye");
    head.add(blob([0.018, 0.022, 0.012], [s * 0.035, 1.53, 1.305]), "nose");
  }
  const tailPivot: Vec3 = [0, 1.32, -0.84];
  const tail = new Painted(paint);
  tail.add(limb([0, 0, 0], [0, -0.25, -0.18], 0.05, 0.08), "hair");
  tail.add(limb([0, -0.25, -0.18], [0, -0.95, -0.25], 0.085, 0.04), "hair");
  const L = 1.0,
    H = 1.05;
  const fore = new Painted(paint);
  fore.add(
    loft(
      rings([
        [0, 0.12, 0, 0.07, 0.12],
        [0, -0.15 * L, 0.02, 0.07, 0.1],
        [0, -0.45 * L, 0.03, 0.05, 0.06],
        [0, -0.55 * L, 0.04, 0.045, 0.05],
        [0, -0.84 * L, 0.03, 0.034, 0.04],
        [0, -0.92 * L, 0.05, 0.045, 0.045],
        [0, -L + 0.06, 0.06, 0.04, 0.03],
      ]),
      14,
      3,
    ),
    "leg",
  );
  hoof(fore, -L + 0.04, 0.07, false);
  const hind = new Painted(paint);
  hind.add(
    loft(
      rings([
        [0, 0.15, -0.02, 0.09, 0.18],
        [0, -0.2 * H, 0.02, 0.085, 0.14],
        [0, -0.45 * H, -0.08, 0.05, 0.07],
        [0, -0.57 * H, -0.13, 0.045, 0.05],
        [0, -0.65 * H, -0.11, 0.04, 0.045],
        [0, -0.9 * H, -0.0, 0.034, 0.04],
        [0, -H + 0.06, 0.03, 0.04, 0.03],
      ]),
      14,
      3,
    ),
    "leg",
  );
  hoof(hind, -H + 0.04, 0.04, false);
  return {
    body: body.build(),
    head: head.build().translate(-headPivot[0], -headPivot[1], -headPivot[2]),
    tail: tail.build(),
    fore: fore.build(),
    hind: hind.build(),
    headPivot,
    tailPivot,
    legs: [
      { x: -0.17, y: H, z: -0.58, hind: true },
      { x: -0.17, y: L, z: 0.48, hind: false },
      { x: 0.17, y: H, z: -0.58, hind: true },
      { x: 0.17, y: L, z: 0.48, hind: false },
    ],
  };
}

const cache = new Map<string, LivestockSet>();
export function livestockGeometry(kind: "horse" | Breed): LivestockSet {
  let set = cache.get(kind);
  if (!set) {
    set = kind === "horse" ? buildHorse() : buildCow(kind);
    cache.set(kind, set);
  }
  return set;
}

const materials = new Map<string, THREE.MeshStandardMaterial>();
/** Vertex-coloured coat; horses multiply by their saved coat colour. */
export function coatMaterial(color = "#ffffff") {
  let m = materials.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, vertexColors: true, roughness: 0.86 });
    materials.set(color, m);
  }
  return m;
}
