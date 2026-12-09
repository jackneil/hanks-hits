/**
 * Real-looking bolt-on hardware shared by the vehicle builders: rubber mud
 * flaps on brackets, and a snorkel that runs up the windshield pillar to a
 * ram-air head, held on with clamps. Everything is built in meters into a
 * MeterKit, like the bodies.
 */
import * as THREE from "three";
import { bar, type Point } from "./modelGeometry";
import type { MeterKit } from "./carBodies";

/**
 * One rubber mud flap hanging behind a wheel. `x` is its center, `top` the
 * bracket height, `z` where it hangs, `width`/`height` its size. The rubber
 * sags back a little toward the bottom and has a steel weight strip.
 */
export function mudFlap(
  k: MeterKit,
  x: number,
  top: number,
  z: number,
  width: number,
  height: number,
  plate = true,
) {
  const t = 0.012;
  // Bracket: a steel bar across the top and a stay back to the frame.
  k.box("frame", [width + 0.04, 0.035, 0.04], [x, top, z], 0.008);
  k.tube("frame", [x - Math.sign(x || 1) * width * 0.4, top, z], [x - Math.sign(x || 1) * width * 0.4, top + 0.12, z + 0.15], 0.012);
  // Rubber in two panels: straight at the top, sagging back at the bottom.
  const upper = height * 0.6,
    lower = height - upper;
  k.box("rubber", [width, upper, t], [x, top - upper / 2, z], 0.004);
  const sag = 0.18;
  k.box(
    "rubber",
    [width, lower, t],
    [x, top - upper - (lower / 2) * Math.cos(sag), z - (lower / 2) * Math.sin(sag)],
    0.004,
    [-sag, 0, 0],
  );
  // Weight strip along the bottom edge, and a plain plate (no logos).
  k.box(
    "metal",
    [width * 0.96, 0.03, 0.02],
    [x, top - height + 0.02, z - lower * Math.sin(sag) - 0.004],
    0.006,
    [-sag, 0, 0],
  );
  if (plate)
    k.box("metal", [width * 0.5, upper * 0.3, 0.004], [x, top - upper * 0.45, z - t / 2 - 0.002], 0.004);
}

/**
 * A snorkel following `path` (from the fender intake up to the roof), with a
 * forward-facing ram-air head on the last point, clamps on every run, and
 * stand-off brackets back toward the body (`inward` is the X direction of the
 * body from the pipe).
 */
export function snorkel(k: MeterKit, path: Point[], radius: number, inward: number) {
  for (let i = 0; i < path.length - 1; i++) {
    k.add("dark", bar(path[i], path[i + 1], radius));
    // Rounded joint at each bend so the pipe reads as one molded piece.
    k.add("dark", new THREE.SphereGeometry(radius, 12, 8).translate(...path[i + 1]).toNonIndexed());
    // Two clamps per run, plus a stand-off bracket from the middle one.
    const a = new THREE.Vector3(...path[i]),
      b = new THREE.Vector3(...path[i + 1]);
    const dir = b.clone().sub(a).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    for (const f of [0.3, 0.7]) {
      const at = a.clone().lerp(b, f);
      k.add(
        "metal",
        new THREE.TorusGeometry(radius * 1.08, radius * 0.16, 5, 14)
          .applyQuaternion(q)
          .translate(at.x, at.y, at.z)
          .toNonIndexed(),
      );
    }
    const mid = a.clone().lerp(b, 0.5);
    k.tube("metal", [mid.x, mid.y, mid.z], [mid.x + inward * radius * 2.4, mid.y, mid.z], radius * 0.25);
  }
  // Ram-air head: a squat scoop facing forward, with a dark mouth.
  const [x, y, z] = path[path.length - 1];
  k.box("dark", [radius * 2.8, radius * 3.2, radius * 4.2], [x, y + radius * 0.6, z + radius * 1.2], radius * 1.1, undefined, 2);
  k.box("frame", [radius * 2.2, radius * 2.2, radius * 0.3], [x, y + radius * 0.6, z + radius * 3.3], radius * 0.12);
  // The intake end down at the fender.
  const [sx, sy, sz] = path[0];
  k.box("dark", [radius * 2.6, radius * 1.2, radius * 2.6], [sx, sy, sz], radius * 0.5);
}
