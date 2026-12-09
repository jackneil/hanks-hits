/**
 * The wild animals' bodies, built once per species and shared by every
 * instance (Hunting.tsx draws one body mesh and one leg mesh per species).
 *
 * Realism comes from three cheap things rather than heavy models:
 *   - real proportions: slim deer with long necks, narrow tapered muzzles,
 *     big cupped ears, short white flag tails and curved, tined antlers on
 *     the buck; thin legs with a knee and a hoof; a bushy wolf tail; tufted
 *     cat tails and a shaggy lion mane;
 *   - natural fur colour painted per vertex: a darker back, a pale belly, the
 *     whitetail's white throat patch and rump, dark muzzles, cat and zebra
 *     stripes as colour (not rings stuck on top), and a faint mottle so no
 *     coat is one flat colour;
 *   - more rounded surfaces (smoother ellipsoids).
 *
 * IMPORTANT: shots are hit-tested against animalHitShape() in lib/hunting.ts.
 * Every part placed here has a matching ellipsoid there (same anchors: body
 * at y 1.05, head at z 0.95, legs hung from (+-0.25, 0.9, +-0.5)). Move a part
 * here and move its hit shape there too.
 */

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

import type { AnimalType } from "../lib/hunting";
import { bar, ellipsoid, rounded } from "./models/modelGeometry";

type Vec3 = [number, number, number];

/** A smoother ellipsoid than the shared helper, for big curved bodies. */
function smooth(size: Vec3, at: Vec3): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, 22, 16).scale(...size).translate(...at);
}

type Ring = { c: Vec3; rx: number; ry: number };

/**
 * A smooth tube through a list of rings (centre, half width, half height),
 * closed at both ends. Torsos, necks and heads are lofted like this so a body
 * is one continuous surface instead of a string of overlapping balls.
 */
function loft(input: Ring[], around = 22, steps = 5): THREE.BufferGeometry {
  // Smooth the given rings with a Catmull-Rom curve, so the outline flows
  // and there are enough vertices along the body for painted stripes.
  const curve = new THREE.CatmullRomCurve3(
    input.map((r) => new THREE.Vector3(...r.c)),
    false,
    "centripetal",
  );
  const rings: Ring[] = [];
  const count = (input.length - 1) * steps;
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const f = u * (input.length - 1);
    const k = Math.min(input.length - 2, Math.floor(f));
    const t = f - k;
    const e = t * t * (3 - 2 * t);
    const p = curve.getPoint(u);
    rings.push({
      c: [p.x, p.y, p.z],
      rx: input[k].rx + (input[k + 1].rx - input[k].rx) * e,
      ry: input[k].ry + (input[k + 1].ry - input[k].ry) * e,
    });
  }
  const positions: number[] = [];
  const indices: number[] = [];
  const t = new THREE.Vector3(),
    side = new THREE.Vector3(),
    upv = new THREE.Vector3(),
    worldUp = new THREE.Vector3(0, 1, 0);
  rings.forEach((ring, i) => {
    const prev = rings[Math.max(0, i - 1)].c,
      next = rings[Math.min(rings.length - 1, i + 1)].c;
    t.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize();
    // Every tube here runs in the animal's y-z plane, so "sideways" is
    // always +x. Projecting x off the tangent keeps rings from twisting
    // where a leg points straight down.
    side.set(1, 0, 0).addScaledVector(t, -t.x);
    if (side.lengthSq() < 1e-6) side.crossVectors(worldUp, t);
    side.normalize();
    upv.crossVectors(t, side).normalize();
    for (let k = 0; k < around; k++) {
      const a = (k / around) * Math.PI * 2;
      const cx = Math.cos(a) * ring.rx,
        cy = Math.sin(a) * ring.ry;
      positions.push(
        ring.c[0] + side.x * cx + upv.x * cy,
        ring.c[1] + side.y * cx + upv.y * cy,
        ring.c[2] + side.z * cx + upv.z * cy,
      );
    }
  });
  for (let i = 0; i < rings.length - 1; i++)
    for (let k = 0; k < around; k++) {
      const a = i * around + k,
        b = i * around + ((k + 1) % around),
        c = a + around,
        d = b + around;
      indices.push(a, b, c, b, d, c);
    }
  // Close both ends with a centre point.
  for (const [ringIndex, flip] of [
    [0, true],
    [rings.length - 1, false],
  ] as const) {
    const center = positions.length / 3;
    const ring = rings[ringIndex].c;
    positions.push(ring[0], ring[1], ring[2]);
    for (let k = 0; k < around; k++) {
      const a = ringIndex * around + k,
        b = ringIndex * around + ((k + 1) % around);
      if (flip) indices.push(center, b, a);
      else indices.push(center, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/**
 * One leg as two lofts with identical vertices (foreleg and hind leg), plus
 * a 0..1 weight for how much of each vertex is below the knee or hock.
 */
function legLoft(front: Ring[], hind: Ring[], kneeIndex: number): THREE.BufferGeometry {
  const steps = 4;
  const around = 12;
  const a = loft(front, around, steps);
  const b = loft(hind, around, steps);
  const ringCount = (front.length - 1) * steps + 1;
  const kneeRing = kneeIndex * steps;
  const count = a.getAttribute("position").count;
  const lower = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // Rings first (around vertices each), then the two cap centres.
    const ring = i < ringCount * around ? Math.floor(i / around) : i === ringCount * around ? 0 : ringCount - 1;
    // Bend over just the joint itself (about one ring either side), so the
    // upper leg stays rigid and the lower leg turns about the pivot.
    const t = Math.min(1, Math.max(0, (ring - (kneeRing - 1)) / 2));
    lower[i] = t * t * (3 - 2 * t);
  }
  a.setAttribute("aHindPos", b.getAttribute("position").clone());
  a.setAttribute("aHindNormal", b.getAttribute("normal").clone());
  a.setAttribute("aLower", new THREE.BufferAttribute(lower, 1));
  b.dispose();
  return a;
}

/** Where each leg kind bends, in the leg's own space: [y, z]. */
export function animalKnees(type: AnimalType): { front: [number, number]; hind: [number, number] } {
  const L = type === "rabbit" ? 0.28 : 0.9;
  return { front: [-0.42 * L, 0.035], hind: [-0.47 * L, -0.11] };
}

const legMaterials = new Map<AnimalType, THREE.MeshStandardMaterial>();

/**
 * The leg material: every instance carries aLeg = (bend angle, hind 0/1).
 * The shader picks the foreleg or hind-leg shape and folds the lower leg
 * about the knee or hock, so one instanced mesh draws every leg.
 */
export function animalLegMaterial(type: AnimalType): THREE.MeshStandardMaterial {
  const cached = legMaterials.get(type);
  if (cached) return cached;
  const knees = animalKnees(type);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uKneeF = { value: new THREE.Vector2(...knees.front) };
    shader.uniforms.uKneeH = { value: new THREE.Vector2(...knees.hind) };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
attribute vec3 aHindPos;
attribute vec3 aHindNormal;
attribute float aLower;
attribute vec2 aLeg;
uniform vec2 uKneeF;
uniform vec2 uKneeH;
vec3 bendX(vec3 v, vec2 pivot, float angle) {
  float c = cos(angle), s = sin(angle);
  vec2 d = v.yz - pivot;
  return vec3(v.x, pivot + vec2(d.x * c - d.y * s, d.x * s + d.y * c));
}`,
      )
      .replace(
        "#include <beginnormal_vertex>",
        `float legBend = aLeg.x * aLower;
vec3 objectNormal = bendX(normalize(mix(normal, aHindNormal, aLeg.y)), vec2(0.0), legBend);`,
      )
      .replace(
        "#include <begin_vertex>",
        `vec3 transformed = bendX(mix(position, aHindPos, aLeg.y), mix(uKneeF, uKneeH, aLeg.y), legBend);`,
      );
  };
  material.customProgramCacheKey = () => `hanks-animal-legs-${type}-v1`;
  legMaterials.set(type, material);
  return material;
}

/** Torso rings along z: [z, centre height, half width, half height]. */
type Profile = Array<[number, number, number, number]>;
const along = (profile: Profile): Ring[] =>
  profile.map(([z, y, rx, ry]) => ({ c: [0, y, z], rx, ry }));
const path = (points: Array<[number, number, number, number, number]>): Ring[] =>
  points.map(([x, y, z, rx, ry]) => ({ c: [x, y, z], rx, ry }));

/** Body, neck and head shapes per species, all on the shared anchors. */
const SHAPES: Record<
  Exclude<AnimalType, "bat">,
  { torso: Profile; neck: Ring[]; head: Ring[] }
> = {
  deer: {
    // A whitetail in profile: rounded rump, a big haunch, the belly
    // tucking up toward the flank, then a deep chest and a high withers.
    torso: [
      [-0.86, 1.13, 0.03, 0.03],
      [-0.8, 1.13, 0.2, 0.24],
      [-0.66, 1.1, 0.31, 0.36],
      [-0.45, 1.08, 0.33, 0.38],
      [-0.2, 1.13, 0.28, 0.3],
      [0.05, 1.11, 0.28, 0.33],
      [0.32, 1.06, 0.3, 0.43],
      [0.52, 1.1, 0.29, 0.42],
      [0.7, 1.17, 0.21, 0.32],
      [0.8, 1.22, 0.03, 0.06],
    ],
    neck: path([
      [0, 1.22, 0.5, 0.21, 0.29],
      [0, 1.4, 0.68, 0.15, 0.19],
      [0, 1.6, 0.8, 0.11, 0.13],
      [0, 1.72, 0.84, 0.1, 0.12],
    ]),
    head: path([
      [0, 1.8, 0.71, 0.02, 0.02],
      [0, 1.8, 0.76, 0.11, 0.12],
      [0, 1.78, 0.9, 0.14, 0.16],
      [0, 1.75, 1.02, 0.12, 0.13],
      [0, 1.71, 1.14, 0.085, 0.095],
      [0, 1.68, 1.27, 0.065, 0.07],
      [0, 1.68, 1.36, 0.05, 0.05],
      [0, 1.68, 1.4, 0.01, 0.01],
    ]),
  },
  buck: { torso: [], neck: [], head: [] },
  wolf: {
    torso: [
      [-0.95, 1.0, 0.03, 0.03],
      [-0.88, 1.0, 0.17, 0.21],
      [-0.7, 1.0, 0.27, 0.31],
      [-0.4, 1.0, 0.29, 0.33],
      [0.0, 1.02, 0.29, 0.34],
      [0.35, 1.02, 0.31, 0.39],
      [0.6, 1.04, 0.29, 0.37],
      [0.78, 1.08, 0.2, 0.27],
      [0.87, 1.1, 0.03, 0.04],
    ],
    neck: path([
      [0, 1.1, 0.58, 0.22, 0.26],
      [0, 1.15, 0.72, 0.18, 0.21],
      [0, 1.17, 0.82, 0.15, 0.17],
    ]),
    head: path([
      [0, 1.2, 0.74, 0.03, 0.03],
      [0, 1.2, 0.8, 0.17, 0.17],
      [0, 1.18, 0.95, 0.19, 0.2],
      [0, 1.12, 1.08, 0.13, 0.12],
      [0, 1.08, 1.22, 0.08, 0.075],
      [0, 1.07, 1.32, 0.05, 0.05],
      [0, 1.07, 1.36, 0.01, 0.01],
    ]),
  },
  lion: { torso: [], neck: [], head: [] },
  tiger: { torso: [], neck: [], head: [] },
  zebra: {
    torso: [
      [-0.98, 1.1, 0.03, 0.03],
      [-0.92, 1.1, 0.2, 0.25],
      [-0.78, 1.09, 0.31, 0.38],
      [-0.5, 1.07, 0.35, 0.42],
      [-0.1, 1.06, 0.34, 0.41],
      [0.3, 1.06, 0.34, 0.43],
      [0.6, 1.09, 0.3, 0.4],
      [0.78, 1.15, 0.2, 0.3],
      [0.87, 1.2, 0.03, 0.05],
    ],
    neck: path([
      [0, 1.22, 0.56, 0.17, 0.27],
      [0, 1.42, 0.7, 0.14, 0.22],
      [0, 1.56, 0.78, 0.12, 0.17],
    ]),
    head: path([
      [0, 1.64, 0.71, 0.03, 0.03],
      [0, 1.62, 0.77, 0.13, 0.16],
      [0, 1.56, 0.92, 0.13, 0.16],
      [0, 1.47, 1.08, 0.1, 0.12],
      [0, 1.41, 1.2, 0.085, 0.09],
      [0, 1.39, 1.27, 0.02, 0.02],
    ]),
  },
  rabbit: {
    torso: [
      [-0.5, 0.36, 0.03, 0.03],
      [-0.42, 0.36, 0.2, 0.22],
      [-0.2, 0.38, 0.24, 0.27],
      [0.1, 0.4, 0.2, 0.24],
      [0.3, 0.45, 0.15, 0.18],
      [0.4, 0.48, 0.03, 0.03],
    ],
    neck: [],
    head: [],
  },
};
// Bucks share the doe's build; the cats share one heavier build.
SHAPES.buck = SHAPES.deer;
const CAT: (typeof SHAPES)["lion"] = {
  torso: SHAPES.wolf.torso.map(([z, y, rx, ry]) => [z, y, rx * 1.08, ry * 1.05]),
  neck: path([
    [0, 1.1, 0.58, 0.24, 0.27],
    [0, 1.15, 0.72, 0.2, 0.22],
  ]),
  head: path([
    [0, 1.2, 0.75, 0.03, 0.03],
    [0, 1.2, 0.8, 0.2, 0.2],
    [0, 1.17, 0.95, 0.22, 0.21],
    [0, 1.12, 1.07, 0.17, 0.15],
    [0, 1.09, 1.16, 0.11, 0.09],
    [0, 1.09, 1.21, 0.03, 0.03],
  ]),
};
SHAPES.lion = CAT;
SHAPES.tiger = CAT;

/** Coat colours per species, as sRGB hex: back, side, belly. */
const COATS: Record<
  Exclude<AnimalType, "bat">,
  { back: string; side: string; belly: string; muzzle: string }
> = {
  buck: { back: "#5e4630", side: "#8a6644", belly: "#e6dccb", muzzle: "#3a2d22" },
  deer: { back: "#6b5035", side: "#9a7450", belly: "#ebe2d2", muzzle: "#3d3024" },
  rabbit: { back: "#6e6253", side: "#93866f", belly: "#e3ddd2", muzzle: "#6a5d50" },
  lion: { back: "#9c7442", side: "#c19a62", belly: "#e2cfa8", muzzle: "#d9c49e" },
  tiger: { back: "#b3652a", side: "#d0843c", belly: "#efe6d6", muzzle: "#eee4d2" },
  zebra: { back: "#f0ede4", side: "#ebe7dc", belly: "#f2efe7", muzzle: "#26241f" },
  wolf: { back: "#4d4b47", side: "#8a8680", belly: "#d4d0c8", muzzle: "#c9c4bb" },
};

/** Part tags, so the coat painter knows what it is colouring. */
const PART = {
  body: 0,
  neck: 1,
  head: 2,
  muzzle: 3,
  nose: 4,
  eye: 5,
  ear: 6,
  antler: 7,
  tail: 8,
  mane: 9,
  hoof: 10,
  leg: 11,
  wing: 12,
} as const;
type Part = (typeof PART)[keyof typeof PART];

/** A tiny repeatable hash of a position, for fur mottle. */
function mottle(x: number, y: number, z: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
}

const tmp = new THREE.Color();

/**
 * The fur colour at one point of one part. Positions are in the animal's own
 * space (legs: their own hanging space, hip at y 0).
 */
function coatColor(
  type: AnimalType,
  part: Part,
  p: THREE.Vector3,
  n: THREE.Vector3,
  out: THREE.Color,
): THREE.Color {
  if (type === "bat") {
    out.set(part === PART.wing ? "#4b3d45" : "#3d383f");
    return out.multiplyScalar(0.9 + mottle(p.x, p.y, p.z) * 0.2);
  }
  const coat = COATS[type];
  const deer = type === "buck" || type === "deer";
  switch (part) {
    case PART.nose:
      return out.set("#15120f");
    case PART.eye:
      return out.set("#0c0b0a");
    case PART.antler:
      // Bone-coloured, darker at the base, polished pale tips.
      return out.set("#5b4a35").lerp(tmp.set("#d8ccae"), Math.min(1, Math.max(0, (p.y - 1.9) / 0.6)));
    case PART.hoof:
      return out.set(deer || type === "zebra" ? "#1e1b17" : coat.back).multiplyScalar(type === "wolf" || type === "lion" || type === "tiger" ? 0.7 : 1);
    case PART.mane:
      return out.set("#5a3a1f").lerp(tmp.set("#8d6236"), mottle(p.x, p.y, p.z) * 0.6);
    case PART.muzzle:
      out.set(coat.muzzle);
      if (deer) out.lerp(tmp.set("#2a221b"), Math.min(1, Math.max(0, (p.z - 1.25) / 0.1)));
      return out;
    default:
      break;
  }
  // Back to belly: the normal says which way the fur faces.
  const up = n.y;
  out.set(coat.side);
  if (up > 0) out.lerp(tmp.set(coat.back), Math.min(1, up * 1.3));
  else out.lerp(tmp.set(coat.belly), Math.min(1, Math.max(0, -up - 0.15) * 1.6));

  if (part === PART.leg) {
    // Legs go a shade darker toward the hoof; deer have pale inner legs.
    out.lerp(tmp.set(coat.back), 0.2 + Math.min(1, Math.max(0, -p.y / 0.9)) * 0.35);
  }
  if (deer) {
    // Whitetail marks: white throat patch, white rump and tail underside,
    // pale ring round the eye, and inner ears.
    if (part === PART.neck && n.z > 0.3 && p.y > 1.45)
      out.lerp(tmp.set("#f2ede4"), 0.85);
    if (part === PART.body && p.z < -0.72 && n.z < -0.4 && p.y < 1.25)
      out.lerp(tmp.set("#f4f0e8"), 0.9);
    if (part === PART.tail && n.y < 0.2) out.set("#f6f2ea");
    if (part === PART.ear && n.z > 0.35) out.lerp(tmp.set("#e9dccb"), 0.6);
    if (part === PART.head && p.z > 1.3) out.set("#1e1712");
    else if (part === PART.head && p.z > 1.2 && p.y < 1.7)
      out.lerp(tmp.set("#efe7da"), 0.7);
  }
  if (type === "tiger" || type === "zebra") {
    // Stripes painted into the coat, wavering like the real thing.
    const run = part === PART.neck || part === PART.head ? p.y * 1.3 : p.z;
    const wave = Math.sin(run * (type === "zebra" ? 19 : 23) + Math.sin(p.y * 4 + p.x * 2) * 0.6);
    const stripe = type === "zebra" ? wave > 0.1 : wave > 0.6 && up > -0.5;
    if (stripe)
      out.set(type === "zebra" ? "#1d1b18" : "#2a1d14");
  }
  if (type === "lion" && part === PART.tail && p.z < -1.25) out.set("#3d2a18");
  if (type === "wolf" && part === PART.tail && p.z < -1.2) out.lerp(tmp.set("#2c2a27"), 0.7);
  if (type === "rabbit" && part === PART.tail) out.set("#f1ede6");
  if ((type === "lion" || type === "tiger") && part === PART.head && p.z > 1.04)
    out.lerp(tmp.set(coat.muzzle), 0.75);
  if (type === "zebra" && part === PART.head && p.z > 1.12) out.set(coat.muzzle);
  if (type === "wolf" && part === PART.head && n.z > 0.2 && p.y < 1.15)
    out.lerp(tmp.set(coat.belly), 0.6);
  // A faint mottle: no coat is one flat colour.
  const m = 0.92 + mottle(p.x, p.y, p.z) * 0.16;
  out.multiplyScalar(m);
  return out;
}

/** Anatomical forms are baked by species, then reused by every visible instance. */
export function animalGeometry(type: AnimalType): {
  body: THREE.BufferGeometry;
  leg: THREE.BufferGeometry;
  carcass: THREE.BufferGeometry;
} {
  const parts: THREE.BufferGeometry[] = [],
    feet: THREE.BufferGeometry[] = [];
  const position = new THREE.Vector3(),
    normal = new THREE.Vector3(),
    color = new THREE.Color();
  /** Add one part, painted with the species' coat for that part. */
  const add = (
    geometry: THREE.BufferGeometry,
    part: Part,
    target = parts,
    fixed?: string,
  ) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.deleteAttribute("uv");
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    const pos = g.getAttribute("position"),
      nor = g.getAttribute("normal"),
      colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      position.fromBufferAttribute(pos, i);
      normal.fromBufferAttribute(nor, i);
      if (fixed) color.set(fixed);
      else coatColor(type, part, position, normal, color);
      color.toArray(colors, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    target.push(g);
  };
  const small = type === "rabbit",
    deer = type === "buck" || type === "deer",
    cat = type === "lion" || type === "tiger";

  if (type === "bat") {
    add(ellipsoid([0.16, 0.25, 0.17], [0, 0, 0]), PART.body);
    for (const side of [-1, 1]) {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(side * 0.35, 0.4);
      shape.lineTo(side * 1.1, 0.2);
      shape.quadraticCurveTo(side * 0.65, 0.02, side * 0.7, -0.25);
      shape.quadraticCurveTo(side * 0.4, -0.05, side * 0.33, -0.4);
      shape.lineTo(0, -0.2);
      add(new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2), PART.wing);
      add(bar([0, 0, 0], [side * 1.1, 0, 0.2], 0.02), PART.wing, parts, "#2b272c");
      add(ellipsoid([0.06, 0.12, 0.04], [side * 0.09, 0.21, 0.1]), PART.ear);
    }
  } else {
    // ---- Torso, neck and head: smooth lofted surfaces. ----
    const shape = SHAPES[type];
    add(loft(along(shape.torso)), PART.body);
    if (!small) {
      // Shoulder and haunch muscle on each side, part of the body surface,
      // so each leg grows out of a rounded mass instead of a seam.
      const m = deer ? 0.85 : type === "zebra" ? 1.05 : 1.2;
      for (const side of [-1, 1]) {
        add(smooth([0.1 * m, 0.24, 0.16], [side * 0.2, 0.93, 0.47]), PART.body);
        add(smooth([0.12 * m, 0.27, 0.21], [side * 0.2, 0.96, -0.5]), PART.body);
      }
    }
    const neckY = deer || type === "zebra" ? 1.45 : small ? 0.56 : 1.06;
    const headY = neckY + (deer ? 0.3 : 0.1),
      headZ = small ? 0.42 : 0.95;
    if (small) {
      add(bar([0, 0.4, 0.3], [0, neckY, 0.4], 0.12, 0.1), PART.neck);
      add(smooth([0.15, 0.17, 0.19], [0, headY, headZ]), PART.head);
      add(
        smooth([0.08, 0.09, 0.12], [0, headY - 0.06, headZ + 0.15]),
        PART.muzzle,
      );
      add(smooth([0.035, 0.03, 0.03], [0, headY - 0.05, headZ + 0.26]), PART.nose);
    } else {
      add(loft(shape.neck), PART.neck);
      add(loft(shape.head, 20), PART.head);
      // Wet black nose on the tip of the muzzle.
      const tip = shape.head[shape.head.length - 2].c;
      add(
        smooth([deer ? 0.045 : 0.055, 0.038, 0.03], [0, tip[1] + 0.01, tip[2] + 0.01]),
        PART.nose,
      );
    }
    if (type === "lion") {
      // A shaggy mane: several overlapping tufts round the head and neck.
      add(smooth([0.4, 0.46, 0.3], [0, headY, 0.72]), PART.mane);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        add(
          smooth([0.15, 0.19, 0.2], [Math.cos(a) * 0.32, headY + Math.sin(a) * 0.34, 0.72 - Math.abs(Math.sin(a)) * 0.05]),
          PART.mane,
        );
      }
    }
    for (const side of [-1, 1]) {
      // Ears: big and cupped on deer, tall on the rabbit, small on cats.
      const ear = small
        ? ([0.06, 0.3, 0.035] as Vec3)
        : deer
          ? ([0.065, 0.14, 0.03] as Vec3)
          : cat
            ? ([0.06, 0.07, 0.035] as Vec3)
            : ([0.06, 0.11, 0.04] as Vec3);
      const earGeo = new THREE.SphereGeometry(1, 12, 10).scale(...ear);
      // Splay the ears outward like a real deer's.
      earGeo.rotateZ(side * (deer ? -0.75 : small ? -0.15 : -0.3));
      add(
        earGeo.translate(side * (deer ? 0.15 : 0.15), headY + (small ? 0.32 : deer ? 0.2 : 0.2), headZ - 0.07),
        PART.ear,
      );
      // Eyes, set to the sides of the head.
      add(
        smooth([0.028, 0.032, 0.032], [side * (deer ? 0.115 : type === "zebra" ? 0.12 : 0.15), headY + (type === "zebra" ? -0.03 : 0.03), headZ + (deer ? 0.08 : 0.07)]),
        PART.eye,
      );
      if (type === "buck") {
        // Whitetail antlers: a main beam that sweeps out, back and then
        // forward, with tines standing straight up off it.
        const beam: Vec3[] = [];
        for (let i = 0; i <= 6; i++) {
          const t = i / 6;
          beam.push([
            side * (0.09 + Math.sin(t * Math.PI * 0.75) * 0.3),
            headY + 0.19 + t * 0.34 - t * t * 0.12,
            headZ - 0.1 - Math.sin(t * Math.PI) * 0.1 + t * t * 0.2,
          ]);
        }
        for (let i = 0; i < beam.length - 1; i++)
          add(bar(beam[i], beam[i + 1], 0.03 - i * 0.003, 0.03 - (i + 1) * 0.003), PART.antler);
        for (const k of [1, 3, 5]) {
          const base = beam[k];
          const tall = k === 5 ? 0.14 : 0.24 - k * 0.02;
          add(
            bar(base, [base[0] * 0.96, base[1] + tall, base[2] + 0.03], 0.016, 0.005),
            PART.antler,
          );
        }
      }
    }

    // ---- Tail. ----
    if (deer)
      add(
        bar([0, 1.17, -0.84], [0, 1.08, -0.98], 0.07, 0.045),
        PART.tail,
      );
    else if (small) add(smooth([0.08, 0.08, 0.07], [0, 0.48, -0.74]), PART.tail);
    else if (type === "wolf") {
      add(bar([0, 1.08, -0.82], [0, 0.85, -1.15], 0.07, 0.1), PART.tail);
      add(bar([0, 0.85, -1.15], [0, 0.62, -1.3], 0.1, 0.035), PART.tail);
    } else {
      // Cats and the zebra: a long thin tail with a tuft.
      add(bar([0, 1.05, -0.8], [0, cat ? 0.65 : 0.8, -1.2], 0.04, 0.03), PART.tail);
      add(smooth([0.06, 0.09, 0.07], [0, cat ? 0.6 : 0.74, -1.27]), PART.tail);
    }

    // ---- One leg, hung from the hip at y = 0. ----
    // Built twice with the same vertices: a foreleg (forearm muscle, knee,
    // slim cannon, hoof) and a hind leg (heavy thigh, a hock angling back,
    // cannon, hoof). Every instance picks one and bends at the knee or hock
    // in the vertex shader (see animalLegMaterial), so the walk and the
    // bound are real two-segment strides.
    const length = small ? 0.28 : 0.9;
    const k = small ? 1.1 : deer ? 0.85 : type === "zebra" ? 1.05 : 1.25;
    const L = length;
    const front = path([
      [0, 0.16, 0, 0.06 * k, 0.11 * k],
      [0, -0.08 * L, 0.02, 0.08 * k, 0.11 * k],
      [0, -0.24 * L, 0.03, 0.068 * k, 0.085 * k],
      [0, -0.42 * L, 0.035, 0.05 * k, 0.055 * k],
      [0, -0.5 * L, 0.03, 0.04 * k, 0.045 * k],
      [0, -0.86 * L, 0.012, 0.031 * k, 0.034 * k],
      [0, -0.94 * L, 0.025, 0.034 * k, 0.038 * k],
      [0, -L + 0.004, 0.045, 0.03 * k, 0.022 * k],
    ]);
    const hind = path([
      [0, 0.16, -0.02, 0.07 * k, 0.15 * k],
      [0, -0.08 * L, 0.04, 0.09 * k, 0.15 * k],
      [0, -0.24 * L, 0.07, 0.075 * k, 0.11 * k],
      [0, -0.47 * L, -0.11, 0.05 * k, 0.06 * k],
      [0, -0.55 * L, -0.1, 0.04 * k, 0.046 * k],
      [0, -0.86 * L, -0.015, 0.03 * k, 0.033 * k],
      [0, -0.94 * L, 0.0, 0.036 * k, 0.04 * k],
      [0, -L + 0.004, 0.025, 0.032 * k, 0.02 * k],
    ]);
    const legGeo = legLoft(front, hind, 3);
    add(legGeo, PART.leg, feet);
    // Hooves (or paws) are the last stretch of the leg: paint them.
    const g = feet[feet.length - 1];
    const pos = g.getAttribute("position"),
      col = g.getAttribute("color");
    const hoof = new THREE.Color(deer || type === "zebra" ? "#1e1b17" : COATS[type].back).multiplyScalar(deer || type === "zebra" ? 1 : 0.75);
    for (let i = 0; i < pos.count; i++)
      if (pos.getY(i) < -L + (small ? 0.03 : 0.075)) hoof.toArray(col.array as Float32Array, i * 3);
  }
  if (!feet.length) add(ellipsoid([0.01, 0.01, 0.01], [0, 0, 0]), PART.leg, feet);
  const body = mergeGeometries(parts)!,
    leg = mergeGeometries(feet)!;
  [...parts, ...feet].forEach((g) => g.dispose());
  // One shared merged mesh per species keeps fifty tagged animals to fifty draws.
  const tagged = [body.clone()];
  const plainLeg = leg.clone();
  for (const name of ["aHindPos", "aHindNormal", "aLower"])
    plainLeg.deleteAttribute(name);
  if (type !== "bat")
    for (let foot = 0; foot < 4; foot++)
      tagged.push(
        plainLeg
          .clone()
          .translate(
            (foot % 2 ? 1 : -1) * (small ? 0.16 : 0.25),
            small ? 0.28 : 0.9,
            (foot < 2 ? 1 : -1) * (small ? 0.2 : 0.5),
          ),
      );
  const headY =
    type === "bat"
      ? 0.12
      : (deer || type === "zebra" ? 1.45 : small ? 0.56 : 1.06) +
        (deer ? 0.3 : 0.1) +
        0.035;
  const headZ = type === "bat" ? 0.19 : (small ? 0.42 : 0.95) + 0.235;
  for (const side of [-1, 1])
    for (const tilt of [-1, 1]) {
      const x = side * (type === "bat" ? 0.065 : deer ? 0.13 : 0.17);
      add(
        bar(
          [x - 0.026, headY - tilt * 0.026, headZ],
          [x + 0.026, headY + tilt * 0.026, headZ],
          0.009,
        ),
        PART.eye,
        tagged,
        "#f4ecd0",
      );
    }
  plainLeg.dispose();
  const carcass = mergeGeometries(tagged)!;
  tagged.forEach((g) => g.dispose());
  if (type !== "bat") carcass.rotateZ(Math.PI / 2);
  carcass.computeBoundingBox();
  carcass.translate(0, -carcass.boundingBox!.min.y + 0.03, 0);
  return { body, leg, carcass };
}
