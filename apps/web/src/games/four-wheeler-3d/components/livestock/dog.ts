import * as THREE from "three";
import { Painted, blob, hash, limb, loft, rings, type Painter } from "./anatomy";

/**
 * A chocolate Labrador at real size (about 0.57 m at the shoulder): deep
 * chest, tucked waist, broad head with a stop, a square muzzle, soft drop
 * ears, a thick otter tail and padded feet. Built in the same local spaces
 * the old Dog.tsx meshes used, so every animation hook still lines up:
 *  - torso group at y 0.59 (body, neck, collar ride on it),
 *  - head group at (0, 0.22, 0.4) inside the torso group,
 *  - tail group at (0, 0.065, -0.4) rotated -0.65 about x,
 *  - upper legs hang from y 0.6, lower legs from 0.27 below that.
 */
const paint: Painter = (part, p, n, out) => {
  if (part === "nose") return void out.set("#3a2a24");
  if (part === "eye") return void out.set("#2a1a10");
  if (part === "pad") return void out.set("#2e2420");
  out.set("#5b3a26");
  // Sun-faded topline, a touch richer underneath, soft coat mottle.
  if (n.y > 0.4) out.lerp(new THREE.Color("#6e4a31"), (n.y - 0.4) * 0.9);
  if (part === "muzzle" && p.y < -0.06) out.lerp(new THREE.Color("#4a2f20"), 0.4);
  out.multiplyScalar(0.93 + hash(p.x * 3, p.y * 3, p.z * 3) * 0.12);
};

let cached: Record<string, THREE.BufferGeometry> | null = null;
export function dogGeometry() {
  if (cached) return cached;
  const torso = new Painted(paint);
  torso.add(
    loft(
      rings([
        [0, 0.02, -0.38, 0.03, 0.03],
        [0, 0.02, -0.34, 0.13, 0.14],
        [0, 0.02, -0.22, 0.16, 0.17],
        [0, 0.02, -0.02, 0.15, 0.16],
        [0, -0.02, 0.18, 0.17, 0.21],
        [0, 0.0, 0.32, 0.16, 0.21],
        [0, 0.05, 0.42, 0.12, 0.15],
        [0, 0.06, 0.46, 0.03, 0.04],
      ]),
      22,
    ),
    "body",
  );
  // Neck rising to the head, and shoulder/haunch masses over the legs.
  torso.add(loft(rings([[0, 0.04, 0.34, 0.12, 0.14], [0, 0.13, 0.42, 0.1, 0.11], [0, 0.2, 0.46, 0.085, 0.09]]), 16), "body");
  for (const s of [-1, 1]) {
    torso.add(blob([0.06, 0.14, 0.1], [s * 0.13, -0.02, 0.28]), "body");
    torso.add(blob([0.07, 0.15, 0.12], [s * 0.13, 0.0, -0.27]), "body");
  }
  const head = new Painted(paint);
  head.add(
    loft(
      rings([
        [0, 0.03, -0.1, 0.03, 0.03],
        [0, 0.03, -0.07, 0.1, 0.1],
        [0, 0.04, 0.02, 0.115, 0.11],
        [0, 0.02, 0.1, 0.09, 0.085],
      ]),
      18,
    ),
    "skull",
  );
  head.add(
    loft(
      rings([
        [0, -0.02, 0.08, 0.075, 0.07],
        [0, -0.03, 0.2, 0.065, 0.06],
        [0, -0.035, 0.28, 0.06, 0.052],
        [0, -0.035, 0.31, 0.02, 0.02],
      ]),
      16,
    ),
    "muzzle",
  );
  head.add(blob([0.035, 0.025, 0.02], [0, -0.012, 0.305]), "nose");
  for (const s of [-1, 1]) {
    head.add(blob([0.018, 0.017, 0.012], [s * 0.058, 0.055, 0.1]), "eye");
    // Soft drop ears hanging beside the cheeks.
    head.add(
      blob([0.022, 0.085, 0.065], [0, -0.06, 0])
        .rotateZ(s * 0.22)
        .translate(s * 0.105, 0.04, -0.02),
      "ear",
    );
  }
  head.add(blob([0.06, 0.02, 0.07], [0, -0.075, 0.17]), "muzzle");
  const tail = new Painted(paint);
  // Thick at the root, tapering: the Lab "otter" tail, carried level.
  tail.add(limb([0, 0, 0], [0, 0.1, -0.2], 0.045, 0.034), "body");
  tail.add(limb([0, 0.1, -0.2], [0, 0.18, -0.36], 0.034, 0.014), "body");
  const foreUpper = new Painted(paint).add(
    loft(rings([[0, 0.06, 0, 0.055, 0.075], [0, -0.12, 0.01, 0.05, 0.06], [0, -0.28, 0.015, 0.038, 0.042]]), 12, 3),
    "body",
  );
  const hindUpper = new Painted(paint).add(
    loft(rings([[0, 0.06, 0, 0.07, 0.11], [0, -0.12, -0.02, 0.06, 0.08], [0, -0.28, -0.04, 0.036, 0.042]]), 12, 3),
    "body",
  );
  const lower = new Painted(paint);
  lower.add(loft(rings([[0, 0.01, 0, 0.036, 0.04], [0, -0.14, 0.01, 0.03, 0.033], [0, -0.24, 0.025, 0.03, 0.034]]), 12, 3), "body");
  lower.add(blob([0.042, 0.03, 0.058], [0, -0.265, 0.045]), "body");
  lower.add(blob([0.034, 0.008, 0.045], [0, -0.293, 0.045]), "pad");
  cached = {
    torso: torso.build(),
    head: head.build(),
    tail: tail.build(),
    foreUpper: foreUpper.build(),
    hindUpper: hindUpper.build(),
    lower: lower.build(),
  };
  return cached;
}

let coat: THREE.MeshPhysicalMaterial | null = null;
/** Short dense coat with a soft sheen, the way a Lab shines in the sun. */
export function dogCoat() {
  coat ??= new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.78,
    sheen: 0.7,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color("#a07250"),
  });
  return coat;
}
