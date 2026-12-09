/**
 * The army's aircraft and boat with real shapes, replacing the old capsule
 * fuselages and box hull (armyGeometry.ts keeps the ground vehicles):
 *
 * - Fighter jet: an F-16 Fighting Falcon. Blended body with the chin
 *   intake, bubble canopy far forward with the ejection seat and HUD
 *   inside, cropped delta wings with strakes, wingtip missiles, the single
 *   swept fin, slab tailplanes with a little droop, ventral fins and the
 *   petal nozzle. 15 m long, 10 m span.
 * - Attack jet: an A-10 Thunderbolt II. Straight wing with gear pods, the
 *   two engines high on the rear fuselage, twin fins on the ends of the
 *   tailplane, the high bubble canopy and the seven-barrel cannon sticking
 *   out under the nose. 16 m long, 17.5 m span.
 * - Attack helicopter: an AH-64 Apache. Narrow angular body with the
 *   stepped tandem cockpits (gunner in front, pilot above and behind, seats
 *   and panels inside the flat glass), the sensor turret on the nose, side
 *   sponsons, engine nacelles beside the mast with the radar dome on top,
 *   stub wings with Hellfire racks and rocket pods, the chin gun, tail boom,
 *   fin, stabilator and tailwheel.
 * - Patrol boat: a riverine assault boat. Aluminum V hull, gun tub on the
 *   bow, armored pilot house with slit windows, radar mast, aft gun, armor
 *   along the gunwales and the water-jet nozzles in the transom.
 *
 * The moving parts and pivots (rotors, turret, gun, muzzle, half sizes)
 * are the same as the models these replace, so driving, shooting and
 * colliders do not change. Local frame: +Z forward, +Y up, ground y = 0.
 */
import * as THREE from "three";
import { Bucket, type ArmyModelParts, type Parts } from "./armyGeometry";
import { ellipsoid, type Point } from "../models/modelGeometry";
import { lathe, roundLoft } from "../models/shapes";
import { MeterKit } from "../models/carBodies";
import { hull, vHull } from "../models/transportBodies";
import type { Buckets } from "../models/vehicleParts";

/** Every part merges with every other: non-indexed, with normals and uvs. */
function clean(g: THREE.BufferGeometry) {
  const out = g.index ? g.toNonIndexed() : g;
  if (out !== g) g.dispose();
  for (const name of Object.keys(out.attributes)) if (name !== "position" && name !== "normal" && name !== "uv") out.deleteAttribute(name);
  if (!out.getAttribute("normal")) out.computeVertexNormals();
  if (!out.getAttribute("uv")) out.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(out.getAttribute("position").count * 2), 2));
  return out;
}

function put(k: Bucket, key: string, ...g: THREE.BufferGeometry[]) {
  k.add(key, ...g.map(clean));
}

/** Mirror a part to the other side (-x), keeping its faces outward. */
function mirrorX(g: THREE.BufferGeometry) {
  const out = clean(g).scale(-1, 1, 1);
  const p = out.getAttribute("position").array as Float32Array;
  for (let i = 0; i < p.length; i += 9)
    for (let j = 0; j < 3; j++) {
      const t = p[i + 3 + j];
      p[i + 3 + j] = p[i + 6 + j];
      p[i + 6 + j] = t;
    }
  out.getAttribute("position").needsUpdate = true;
  out.computeVertexNormals();
  return out;
}

/**
 * A flat flying surface (wing, fin, tailplane) from its outline, `thick`
 * deep. "xz": the outline is (x, z), lying flat; "zy": (z, y), standing up.
 */
function plate(outline: [number, number][], thick: number, plane: "xz" | "zy") {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b))), {
    depth: thick,
    bevelEnabled: true,
    bevelSize: thick * 0.35,
    bevelThickness: thick * 0.35,
    bevelSegments: 1,
  }).translate(0, 0, -thick / 2);
  if (plane === "xz") g.rotateX(Math.PI / 2);
  else g.rotateY(-Math.PI / 2);
  return clean(g);
}

/** A part on both sides: the +x one as built, the -x one mirrored. */
function pair(k: Bucket, key: string, g: THREE.BufferGeometry) {
  const left = clean(g);
  put(k, key, left, mirrorX(left.clone()));
}

/** A missile lying along Z: body, nose cone and four tail fins. */
function missile(k: Bucket, at: Point, length: number, r: number, nose = "red") {
  const [x, y, z] = at;
  k.tube("trim", [x, y, z - length / 2], [x, y, z + length / 2 - r * 3], r);
  put(k, nose, new THREE.ConeGeometry(r, r * 3, 10).rotateX(Math.PI / 2).translate(x, y, z + length / 2 - r * 1.5));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    k.box("dark", [0.015, r * 2.2, r * 3], [x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4, z - length / 2 + r * 1.6], 0.005, [0, 0, a + Math.PI / 2]);
  }
}

function gearLeg(k: Bucket, x: number, z: number, top: number, r: number, twin = false) {
  k.tube("frame", [x, top, z], [x, r, z], 0.07);
  for (const dx of twin ? [-0.14, 0.14] : [0]) k.wheel("rubber", r, 0.22, [x + dx, r, z], 16);
}

// ---------------------------------------------------------------------------
// F-16 Fighting Falcon
// ---------------------------------------------------------------------------

export function fighterJet(): ArmyModelParts {
  const body = new Bucket();
  const y = 1.9;
  // Fuselage, a little wider than tall, from the nozzle to the pointed nose.
  put(
    body,
    "paint",
    lathe(
      [
        [0.5, -7.0],
        [0.6, -6.4],
        [0.74, -5.2],
        [0.78, -2.5],
        [0.78, 0.8],
        [0.72, 2.8],
        [0.6, 4.4],
        [0.42, 5.7],
        [0.22, 6.8],
        [0.03, 7.6],
      ],
      [0, 0, 0],
      "z",
      22,
    )
      .scale(1.12, 0.92, 1)
      .translate(0, y, 0),
  );
  // Spine behind the canopy, and the chin intake under the cockpit.
  put(body, "paint", roundLoft([[-5.0, 0.32, y + 0.35, y + 0.82, 0.25], [1.8, 0.4, y + 0.35, y + 0.86, 0.3], [3.0, 0.3, y + 0.3, y + 0.6, 0.2]]));
  put(body, "paint", roundLoft([[-1.5, 0.55, y - 0.95, y - 0.4, 0.3], [2.6, 0.55, y - 1.0, y - 0.4, 0.3], [3.9, 0.55, y - 1.0, y - 0.45, 0.25]]));
  body.box("dark", [0.95, 0.48, 0.06], [0, y - 0.72, 3.92], 0.12);
  // Bubble canopy with the seat, headrest, HUD and the instrument coaming.
  put(body, "glass", ellipsoid([0.45, 0.5, 1.7], [0, y + 0.62, 3.6]));
  body.box("dark", [0.5, 0.75, 0.25], [0, y + 0.45, 2.75], 0.08, [-0.25, 0, 0]);
  body.box("dark", [0.28, 0.25, 0.18], [0, y + 0.95, 2.62], 0.06);
  body.box("dark", [0.6, 0.2, 0.5], [0, y + 0.42, 4.25], 0.06);
  body.box("glass", [0.2, 0.18, 0.02], [0, y + 0.62, 4.45], 0.01, [-0.4, 0, 0]);
  body.box("lamp", [0.12, 0.08, 0.01], [0, y + 0.5, 4.04], 0.005, [-0.3, 0, 0]);
  // Cropped delta wings with the strakes ahead of them, wingtip missiles.
  pair(body, "paint", plate([[0.55, 1.4], [4.75, -2.1], [4.75, -3.1], [0.55, -3.7]], 0.16, "xz").translate(0, y - 0.15, 0));
  pair(body, "paint", plate([[0.5, 4.4], [0.95, 1.4], [0.5, 1.0]], 0.08, "xz").translate(0, y - 0.05, 0));
  for (const s of [-1, 1]) {
    missile(body, [s * 4.95, y - 0.15, -2.2], 2.9, 0.065);
    missile(body, [s * 3.0, y - 0.45, -1.5], 3.6, 0.09);
    body.box("dark", [0.06, 0.25, 1.2], [s * 3.0, y - 0.3, -1.6], 0.02);
  }
  // Single swept fin, the slab tailplanes, the ventral fins.
  put(body, "paint", plate([[-3.9, 0], [-6.7, 0], [-7.2, 2.4], [-6.0, 2.4]], 0.12, "zy").translate(0, y + 0.55, 0));
  pair(body, "paint", plate([[0.6, -4.9], [3.1, -6.3], [3.1, -7.0], [0.6, -7.1]], 0.1, "xz").rotateZ(-0.1).translate(0, y - 0.05, 0));
  for (const s of [-1, 1]) body.box("paint", [0.06, 0.55, 1.4], [s * 0.55, y - 0.85, -5.4], 0.02, [0.3, 0, s * 0.25]);
  // Petal nozzle and the afterburner glow inside it.
  put(body, "metal", lathe([[0.48, -7.55], [0.5, -7.0]], [0, y, 0], "z", 18));
  put(body, "dark", lathe([[0.0, -7.2], [0.44, -7.25]], [0, y, 0], "z", 14));
  // Gear: nose leg behind the intake, mains under the fuselage.
  gearLeg(body, 0, 3.0, y - 0.9, 0.3);
  for (const s of [-1, 1]) gearLeg(body, s * 1.15, -1.3, y - 0.7, 0.38);
  return {
    body: body.build(),
    turret: null,
    turretAt: [0, 0, 0],
    gun: null,
    gunAt: [0, y - 0.3, 6.5],
    muzzle: 0.5,
    gunRest: 0,
    wheels: null,
    rotors: [],
    half: [5, 2, 7],
  };
}

// ---------------------------------------------------------------------------
// A-10 Thunderbolt II
// ---------------------------------------------------------------------------

export function attackJet(): ArmyModelParts {
  const body = new Bucket();
  const y = 1.9;
  put(
    body,
    "paint",
    lathe(
      [
        [0.25, -8.0],
        [0.55, -7.0],
        [0.78, -4.8],
        [0.85, -1.0],
        [0.85, 2.2],
        [0.78, 4.4],
        [0.6, 6.2],
        [0.38, 7.3],
        [0.18, 7.75],
      ],
      [0, 0, 0],
      "z",
      20,
    )
      .scale(1, 1.15, 1)
      .translate(0, y, 0),
  );
  // High bubble canopy over the cockpit, the seat inside.
  put(body, "glass", ellipsoid([0.55, 0.55, 1.35], [0, y + 0.95, 4.4]));
  body.box("dark", [0.5, 0.8, 0.25], [0, y + 0.85, 3.7], 0.08, [-0.2, 0, 0]);
  body.box("dark", [0.7, 0.18, 0.45], [0, y + 0.78, 5.15], 0.06);
  // The seven-barrel cannon out under the nose, a little left of center.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    body.tube("dark", [0.12 + Math.cos(a) * 0.09, y - 0.5 + Math.sin(a) * 0.09, 7.2], [0.12 + Math.cos(a) * 0.09, y - 0.5 + Math.sin(a) * 0.09, 8.35], 0.025);
  }
  put(body, "dark", lathe([[0.17, 7.15], [0.17, 7.4]], [0.12, y - 0.5, 0], "z", 12));
  // Straight wing, low, with the outer panels tipped up; gear pods.
  pair(body, "paint", plate([[0.7, 1.1], [3.6, 1.0], [3.6, -1.9], [0.7, -2.1]], 0.36, "xz").translate(0, y - 0.55, 0));
  pair(body, "paint", plate([[0, 1.0], [5.2, 0.4], [5.2, -1.25], [0, -1.9]], 0.24, "xz").rotateZ(0.12).translate(3.6, y - 0.55, 0));
  for (const s of [-1, 1]) {
    put(body, "paint", ellipsoid([0.35, 0.42, 1.5], [s * 2.6, y - 0.92, 0.55]));
    body.wheel("rubber", 0.45, 0.28, [s * 2.6, 0.45, 0.9], 16);
    body.tube("frame", [s * 2.6, y - 1.0, 0.9], [s * 2.6, 0.45, 0.9], 0.07);
    // Rockets and bombs under the wing.
    for (const x of [3.6, 5.8]) {
      body.box("dark", [0.08, 0.3, 1.0], [s * x, y - 0.85, -0.3], 0.02);
      body.tube("dark", [s * x, y - 1.15, -1.2], [s * x, y - 1.15, 1.0], 0.2);
      put(body, "red", new THREE.CylinderGeometry(0.18, 0.18, 0.03, 12).rotateX(Math.PI / 2).translate(s * x, y - 1.15, 1.02));
    }
    // Engine pods high on the rear fuselage, on short pylons.
    put(body, "paint", lathe([[0.45, -6.4], [0.58, -5.8], [0.66, -4.5], [0.64, -3.5], [0.6, -3.2]], [s * 1.55, y + 1.0, 0], "z", 18));
    put(body, "dark", lathe([[0.0, -3.4], [0.55, -3.28]], [s * 1.55, y + 1.0, 0], "z", 14));
    put(body, "metal", lathe([[0.15, -3.35], [0.0, -3.1]], [s * 1.55, y + 1.0, 0], "z", 10));
    put(body, "dark", lathe([[0.0, -6.5], [0.42, -6.42]], [s * 1.55, y + 1.0, 0], "z", 14));
    body.box("paint", [0.95, 0.25, 1.6], [s * 0.9, y + 0.72, -4.9], 0.06, [0, 0, -s * 0.4]);
  }
  // Tailplane with the twin fins on its ends (fins reach above and below).
  put(body, "paint", plate([[-2.9, -6.6], [2.9, -6.6], [2.9, -7.9], [-2.9, -7.9]], 0.16, "xz").translate(0, y + 0.35, 0));
  for (const s of [-1, 1]) put(body, "paint", plate([[-6.2, -0.6], [-8.2, -0.6], [-8.2, 1.85], [-6.7, 1.85]], 0.12, "zy").translate(s * 2.9, y + 0.35, 0));
  gearLeg(body, -0.35, 5.5, y - 0.9, 0.33);
  return {
    body: body.build(),
    turret: null,
    turretAt: [0, 0, 0],
    gun: null,
    gunAt: [0.12, y - 0.5, 7.6],
    muzzle: 0.8,
    gunRest: 0,
    wheels: null,
    rotors: [],
    half: [8.5, 2, 7],
  };
}

// ---------------------------------------------------------------------------
// AH-64 Apache
// ---------------------------------------------------------------------------

function rotor(blades: number, radius: number, chord: number): Parts {
  const k = new Bucket();
  k.add("dark", new THREE.CylinderGeometry(0.22, 0.22, 0.35, 12));
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    k.add("dark", new THREE.BoxGeometry(radius, 0.05, chord).translate(radius / 2, 0.1, 0).rotateY(a));
  }
  return k.build();
}

export function attackHeli(): ArmyModelParts {
  const body = new Bucket();
  // Narrow angular body: rear fuselage, the mast bay, both cockpit sills, nose.
  put(
    body,
    "paint",
    roundLoft([
      [-2.6, 0.42, 1.45, 2.45, 0.15, 0.36],
      [-0.9, 0.55, 1.1, 2.8, 0.2, 0.46],
      [0.6, 0.55, 1.05, 2.3, 0.2, 0.45],
      [2.1, 0.5, 1.0, 2.25, 0.18, 0.42],
      [2.3, 0.48, 1.0, 1.95, 0.16, 0.4],
      [3.9, 0.42, 1.05, 1.85, 0.14, 0.34],
      [4.6, 0.28, 1.2, 1.6, 0.1],
    ]),
  );
  // Stepped flat-glass canopies: the pilot high behind, the gunner in front.
  put(body, "glass", roundLoft([[0.55, 0.47, 2.28, 3.0, 0.08, 0.32], [2.15, 0.45, 2.23, 2.92, 0.08, 0.3]], 1));
  put(body, "glass", roundLoft([[2.25, 0.44, 1.93, 2.62, 0.08, 0.28], [3.75, 0.4, 1.83, 2.4, 0.08, 0.24], [4.05, 0.33, 1.83, 2.1, 0.06, 0.2]], 1));
  for (const [z, top] of [
    [0.6, 3.0],
    [2.15, 2.92],
    [2.25, 2.62],
    [3.75, 2.4],
  ] as const)
    for (const s of [-1, 1]) body.tube("dark", [s * 0.44, top - 0.7, z], [s * 0.3, top, z], 0.03);
  // Crew inside: seats with headrests, and the panels in front of them.
  for (const [z, floor] of [
    [1.0, 1.55],
    [2.65, 1.25],
  ] as const) {
    body.box("dark", [0.5, 0.95, 0.2], [0, floor + 0.85, z], 0.06, [-0.15, 0, 0]);
    body.box("dark", [0.28, 0.25, 0.16], [0, floor + 1.4, z - 0.05], 0.06);
    body.box("dark", [0.7, 0.35, 0.35], [0, floor + 0.85, z + 1.15], 0.05);
    body.box("lamp", [0.18, 0.14, 0.01], [-0.15, floor + 0.88, z + 0.97], 0.005, [-0.3, 0, 0]);
    body.box("lamp", [0.18, 0.14, 0.01], [0.15, floor + 0.88, z + 0.97], 0.005, [-0.3, 0, 0]);
  }
  // Sensor turret on the nose, the chin gun under the gunner.
  put(body, "dark", ellipsoid([0.42, 0.42, 0.38], [0, 1.35, 4.8]));
  body.box("glass", [0.3, 0.22, 0.05], [0, 1.42, 5.15], 0.04);
  put(body, "dark", ellipsoid([0.28, 0.25, 0.28], [0, 0.98, 2.55]));
  body.tube("dark", [0, 0.98, 2.6], [0, 0.95, 3.8], 0.05);
  // Sponsons down both sides of the cockpits.
  for (const s of [-1, 1]) body.box("paint", [0.42, 0.62, 3.4], [s * 0.66, 1.42, 1.3], 0.15);
  // Engine nacelles beside the mast, exhausts turned out.
  for (const s of [-1, 1]) {
    put(body, "paint", lathe([[0.3, -2.1], [0.42, -1.6], [0.42, -0.3], [0.32, 0.25]], [s * 0.82, 2.65, 0], "z", 14));
    put(body, "dark", lathe([[0.0, 0.22], [0.3, 0.26]], [s * 0.82, 2.65, 0], "z", 12));
    body.box("dark", [0.45, 0.4, 0.6], [s * 0.95, 2.7, -2.3], 0.08, [0, s * 0.5, 0]);
  }
  // Mast, and the radar dome on top of the rotor head.
  body.tube("frame", [0, 2.75, 0.2], [0, 3.35, 0.2], 0.16);
  body.tube("frame", [0, 3.55, 0.2], [0, 3.75, 0.2], 0.08);
  put(body, "paint", ellipsoid([0.45, 0.28, 0.45], [0, 3.95, 0.2]));
  // Stub wings with a Hellfire rack (four missiles) and a rocket pod each.
  for (const s of [-1, 1]) {
    body.box("paint", [1.95, 0.12, 0.9], [s * 1.45, 1.78, 0.4], 0.04, [0, 0, s * -0.05]);
    body.box("dark", [0.1, 0.3, 0.6], [s * 1.0, 1.55, 0.4], 0.02);
    body.tube("dark", [s * 1.0, 1.28, -0.3], [s * 1.0, 1.28, 1.2], 0.22);
    put(body, "red", new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12).rotateX(Math.PI / 2).translate(s * 1.0, 1.28, 1.22));
    body.box("dark", [0.1, 0.3, 0.6], [s * 2.05, 1.55, 0.4], 0.02);
    body.box("dark", [0.5, 0.06, 1.3], [s * 2.05, 1.38, 0.4], 0.02);
    for (const [dx, dy] of [
      [-0.13, 0],
      [0.13, 0],
      [-0.13, -0.26],
      [0.13, -0.26],
    ])
      missile(body, [s * 2.05 + dx, 1.25 + dy, 0.45], 1.6, 0.085);
  }
  // Tail boom, canted fin, low stabilator, tailwheel.
  body.tube("paint", [0, 2.1, -2.4], [0, 2.4, -7.6], 0.42, 0.2);
  put(body, "paint", plate([[-6.9, 0], [-7.9, 0], [-8.1, 1.45], [-7.4, 1.45]], 0.12, "zy").translate(0, 2.35, 0));
  body.box("paint", [3.2, 0.08, 0.75], [0, 2.15, -7.45], 0.03);
  body.tube("frame", [0, 1.95, -6.4], [0, 0.6, -6.4], 0.04);
  body.wheel("rubber", 0.18, 0.12, [0, 0.18, -6.4]);
  // Main gear, far forward under the sponsons.
  for (const s of [-1, 1]) {
    body.tube("frame", [s * 0.75, 1.15, 1.5], [s * 0.98, 0.32, 1.7], 0.06);
    body.wheel("rubber", 0.32, 0.2, [s * 1.0, 0.32, 1.7]);
  }
  return {
    body: body.build(),
    turret: null,
    turretAt: [0, 0, 0],
    gun: null,
    gunAt: [0, 0.95, 2.6],
    muzzle: 1.2,
    gunRest: 0,
    wheels: null,
    rotors: [
      { parts: rotor(4, 7.2, 0.5), at: [0, 3.45, 0.2], axis: "y", radius: 7.2 },
      { parts: rotor(4, 1.3, 0.22), at: [0.25, 3.0, -7.5], axis: "x", radius: 1.3 },
    ],
    half: [1.4, 1.8, 7],
  };
}

// ---------------------------------------------------------------------------
// Riverine assault boat
// ---------------------------------------------------------------------------

export function patrolBoat(): ArmyModelParts {
  const body = new Bucket();
  const l = 10,
    w = 3.2,
    deck = 0.92;
  const hb: Buckets = {};
  hull(new MeterKit(hb), vHull(l, w, deck, 0.55, 0.35), "paint", "frame");
  for (const [key, list] of Object.entries(hb)) put(body, key, ...list);
  // Armor plates along both gunwales, the bow gun tub around the turret.
  for (const s of [-1, 1]) body.box("paint", [0.08, 0.55, l * 0.62], [s * (w / 2 - 0.12), deck + 0.27, -0.9], 0.03);
  put(body, "paint", lathe([[0.75, deck], [0.78, deck + 0.5], [0.72, deck + 0.55]], [0, 0, 3.0], "y", 16));
  // Pilot house: armored box with sloped faces and slit windows.
  put(body, "paint", roundLoft([[-1.6, 1.0, deck, deck + 1.6, 0.12, 0.82], [0.6, 1.0, deck, deck + 1.6, 0.12, 0.82], [1.2, 0.95, deck, deck + 1.1, 0.1, 0.7]]));
  for (const s of [-1, 1]) for (const z of [-1.0, -0.2]) body.box("glass", [0.03, 0.22, 0.55], [s * 0.93, deck + 1.25, z], 0.02, [0, 0, s * 0.14]);
  body.box("glass", [1.4, 0.22, 0.03], [0, deck + 1.38, 0.88], 0.02, [-0.75, 0, 0]);
  // Radar mast with the radar, a spotlight, the antennas.
  body.tube("frame", [0, deck + 1.6, -1.2], [0, deck + 2.6, -1.3], 0.05);
  body.box("dark", [1.1, 0.12, 0.25], [0, deck + 2.65, -1.3], 0.05);
  put(body, "lamp", ellipsoid([0.12, 0.12, 0.12], [0.35, deck + 1.75, 0.6]));
  for (const s of [-1, 1]) body.tube("dark", [s * 0.7, deck + 1.6, -1.5], [s * 0.78, deck + 3.6, -1.7], 0.015);
  // Aft gun on its pedestal, ammo cans, the life raft canister.
  body.tube("frame", [0, deck, -3.4], [0, deck + 0.9, -3.4], 0.07);
  body.box("dark", [0.18, 0.2, 0.75], [0, deck + 1.0, -3.3], 0.02);
  body.tube("dark", [0, deck + 1.02, -3.0], [0, deck + 1.02, -2.2], 0.03);
  body.box("paint", [0.8, 0.45, 0.06], [0, deck + 1.15, -2.95], 0.02);
  for (const x of [-0.9, 0.9]) body.box("dark", [0.3, 0.25, 0.45], [x, deck + 0.13, -2.4], 0.03);
  body.tube("trim", [-0.6, deck + 0.25, -4.3], [0.6, deck + 0.25, -4.3], 0.22);
  // Water-jet nozzles in the transom.
  for (const x of [-0.6, 0.6]) put(body, "dark", lathe([[0.2, -l / 2 - 0.35], [0.24, -l / 2 + 0.05]], [x, -0.15, 0], "z", 12));
  // Bow gun on its turret.
  const turret = new Bucket();
  turret.add("dark", new THREE.CylinderGeometry(0.4, 0.45, 0.5, 14).translate(0, 0.25, 0));
  turret.box("paint", [0.9, 0.5, 0.06], [0, 0.65, 0.35], 0.02);
  const gun = new Bucket();
  gun.box("dark", [0.18, 0.2, 0.7], [0, 0, 0.1], 0.02);
  gun.tube("dark", [0, 0.02, 0.4], [0, 0.02, 1.4], 0.035);
  return {
    body: body.build(),
    turret: turret.build(),
    turretAt: [0, 0.95, 3.0],
    gun: gun.build(),
    gunAt: [0, 0.7, 0.1],
    muzzle: 1.4,
    gunRest: 0,
    wheels: null,
    rotors: [],
    half: [1.6, 1.4, 5],
  };
}
