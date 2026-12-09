/**
 * A posable person for riders and drivers, built from a few target points.
 *
 * Give it where the pelvis sits, how far the back leans, where the hands
 * grip and where the feet rest; simple two-bone IK bends the knees and
 * elbows so the hands and feet land exactly on the bars, pedals, wheel or
 * floor. Everything is in meters with +Y up and +Z forward, the same space
 * as the vehicle bodies, and the result is a handful of merged geometries
 * (shirt, pants, shoes, skin) so a figure costs four draw calls.
 */
import * as THREE from "three";
import { bar, combine, ellipsoid, rounded, type Point } from "./modelGeometry";

/** Adult proportions, shared by every figure. */
export const BODY = {
  thigh: 0.46,
  shin: 0.46,
  upperArm: 0.3,
  foreArm: 0.29,
  /** Pelvis center to the shoulder line, along the spine. */
  spine: 0.5,
  shoulderX: 0.19,
  hipX: 0.095,
  /** Ankle above the sole, and sole length ahead of / behind the ankle. */
  ankle: 0.085,
};

const vec = (p: Point) => new THREE.Vector3(...p);
const pt = (v: THREE.Vector3): Point => [v.x, v.y, v.z];
const lerp = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/**
 * Where the middle joint (knee or elbow) goes so a limb of lengths l1 and l2
 * reaches from root to target, bending toward `pole`. An out-of-reach target
 * gets a nearly straight limb.
 */
export function bend(
  root: Point,
  target: Point,
  l1: number,
  l2: number,
  pole: Point,
): Point {
  const a = vec(root),
    span = vec(target).sub(a);
  const d = Math.max(1e-4, Math.min(span.length(), (l1 + l2) * 0.999));
  const dir = span.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const p = vec(pole);
  p.sub(dir.clone().multiplyScalar(p.dot(dir)));
  if (p.lengthSq() < 1e-8) p.set(0, 1, 0);
  p.normalize();
  return pt(a.add(dir.multiplyScalar(along)).add(p.multiplyScalar(h)));
}

/** Rotate a point about the X axis (a forward or backward lean). */
function leanPoint([x, y, z]: Point, lean: number): Point {
  const c = Math.cos(lean),
    s = Math.sin(lean);
  return [x, y * c - z * s, y * s + z * c];
}
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

/** A smooth torso of elliptical rings up the spine, leaned about X. */
function torso(pelvis: Point, lean: number) {
  // [height along the spine, half width, half depth]
  const rings = [
    [-0.05, 0.15, 0.11],
    [0.06, 0.165, 0.115],
    [0.2, 0.15, 0.1],
    [0.34, 0.185, 0.112],
    [0.44, 0.19, 0.105],
    [0.5, 0.13, 0.085],
    [0.54, 0.06, 0.06],
  ];
  const n = 20,
    p: number[] = [],
    uv: number[] = [],
    ix: number[] = [];
  for (const [h, w, d] of rings)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      p.push(...add(pelvis, leanPoint([Math.cos(a) * w, h, Math.sin(a) * d], lean)));
      uv.push(i / n, h);
    }
  for (let j = 0; j < rings.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const a = j * n + i,
        b = j * n + ((i + 1) % n);
      ix.push(a, a + n, b, b, a + n, b + n);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

export type UpperPose = {
  pelvis: Point;
  /** Radians the back leans forward (negative reclines, as in a car seat). */
  lean: number;
  /** Hand centers, left (-X) then right (+X). */
  hands: [Point, Point];
  /** Which way the elbows point, for the -X arm; mirrored for +X. */
  elbowPole: Point;
  /** T-shirt sleeves stop above the elbow; long sleeves reach the wrist. */
  sleeves: "short" | "long";
};

export type LegPose = {
  pelvis: Point;
  /** Ankle points, left (-X) then right (+X). */
  ankles: [Point, Point];
  /** Which way the knees point, for the -X leg; mirrored for +X. */
  kneePole: Point;
  /** Toe pitch in radians (positive points the toes down). */
  toe?: number;
};

const mirror = ([x, y, z]: Point, s: number): Point => [x * -s, y, z];

/** Torso, arms, hands and neck. Returns the head center for the head group. */
export function upperBody(pose: UpperPose) {
  const { pelvis, lean } = pose;
  const shirt: THREE.BufferGeometry[] = [torso(pelvis, lean)],
    skin: THREE.BufferGeometry[] = [];
  pose.hands.forEach((hand, i) => {
    const s = i === 0 ? -1 : 1;
    const shoulder = add(pelvis, leanPoint([s * BODY.shoulderX, BODY.spine - 0.06, -0.01], lean));
    const elbow = bend(shoulder, hand, BODY.upperArm, BODY.foreArm, mirror(pose.elbowPole, s));
    shirt.push(ellipsoid([0.072, 0.07, 0.075], shoulder));
    if (pose.sleeves === "short") {
      const cuff = lerp(shoulder, elbow, 0.5);
      shirt.push(bar(shoulder, cuff, 0.068, 0.062));
      skin.push(bar(cuff, elbow, 0.05, 0.045));
      skin.push(ellipsoid([0.045, 0.045, 0.045], elbow));
      skin.push(bar(elbow, hand, 0.043, 0.034));
    } else {
      const wrist = lerp(elbow, hand, 0.82);
      shirt.push(bar(shoulder, elbow, 0.066, 0.056), ellipsoid([0.056, 0.056, 0.056], elbow));
      shirt.push(bar(elbow, wrist, 0.054, 0.042));
      skin.push(bar(wrist, hand, 0.034, 0.032));
    }
    // A fist around the grip.
    skin.push(ellipsoid([0.042, 0.038, 0.052], hand));
  });
  const neckBase = add(pelvis, leanPoint([0, BODY.spine + 0.02, 0], lean));
  // The head stays upright and looks ahead whatever the back is doing.
  const head: Point = add(neckBase, [0, 0.19, 0.03 + Math.sin(lean) * 0.02]);
  skin.push(bar(neckBase, add(head, [0, -0.1, -0.02]), 0.052, 0.047));
  return { shirt: combine(shirt), skin: combine(skin), head };
}

/** Pelvis, thighs, shins and shoes. */
export function legs(pose: LegPose) {
  const { pelvis } = pose;
  const pants: THREE.BufferGeometry[] = [ellipsoid([0.175, 0.1, 0.14], add(pelvis, [0, -0.01, -0.01]))],
    shoes: THREE.BufferGeometry[] = [];
  pose.ankles.forEach((ankle, i) => {
    const s = i === 0 ? -1 : 1;
    const hip = add(pelvis, [s * BODY.hipX, -0.01, 0]);
    const knee = bend(hip, ankle, BODY.thigh, BODY.shin, mirror(pose.kneePole, s));
    pants.push(
      bar(hip, knee, 0.088, 0.066),
      ellipsoid([0.066, 0.066, 0.068], knee),
      bar(knee, ankle, 0.062, 0.046),
    );
    const toe = pose.toe ?? 0;
    shoes.push(
      rounded([0.1, 0.085, 0.27], add(ankle, leanPoint([0, -0.045, 0.065], toe)), 0.03, [toe, 0, 0]),
    );
  });
  return { pants: combine(pants), shoes: combine(shoes) };
}

/** The ankle for a foot whose ball rests on top of `rest` (a pedal or the floor). */
export function ankleOver(rest: Point, toe = 0): Point {
  return add(rest, leanPoint([0, BODY.ankle, -0.09], toe));
}
