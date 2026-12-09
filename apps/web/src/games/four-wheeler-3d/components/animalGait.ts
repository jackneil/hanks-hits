/**
 * How the wild animals move their legs, by speed:
 *
 *   walk   (slow)    a four-beat walk: left hind, left fore, right hind,
 *                    right fore, each lifted foot folding at the knee or hock,
 *                    with a small nod of the body on every step
 *   trot   (middle)  diagonal pairs swinging together
 *   bound  (fleeing) both forelegs reach together, then both hind legs drive,
 *                    with a gathered and an extended phase, the body rocking
 *                    and lifting off the ground between pushes
 *
 * Hunting.tsx asks for one animal's pose per frame and turns it into the
 * body matrix (bob and pitch) and four leg matrices (swing) plus each leg's
 * knee or hock bend, which animalLegMaterial applies in the vertex shader.
 * Visual only: nothing here changes where an animal is or where shots hit.
 */

import * as THREE from "three";

export type Stride = {
  /** Lift of the whole body, meters. */
  bob: number;
  /** Nose-up (+) or nose-down rock of the body, radians. */
  pitch: number;
  /** Leg swing about the hip, radians, per foot (0 LF, 1 RF, 2 LH, 3 RH). */
  swing: [number, number, number, number];
  /** Knee or hock bend, radians, per foot. */
  bend: [number, number, number, number];
};

const WALK_TOP = 5.5;
const TROT_TOP = 8.5;

/** Phase offsets per foot for each gait (fractions of a stride). */
const WALK = [0.25, 0.75, 0, 0.5];
const TROT = [0, 0.5, 0.5, 0];
const BOUND = [0, 0.08, 0.5, 0.58];

const phases = new Map<string, number>();
const pose: Stride = { bob: 0, pitch: 0, swing: [0, 0, 0, 0], bend: [0, 0, 0, 0] };

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** This frame's pose for one animal. The returned object is reused. */
export function gaitFor(
  id: string,
  speed: number,
  dt: number,
  reducedMotion: boolean,
): Stride {
  const s = Math.max(0, speed);
  const cycles = Math.min(2.8, 0.5 + s * 0.2);
  const phase = ((phases.get(id) ?? Number(id.slice(7)) * 0.37) + dt * cycles) % 1;
  phases.set(id, phase);

  const moving = Math.min(1, s / 1.5);
  const toTrot = Math.min(1, Math.max(0, (s - WALK_TOP + 1) / 2));
  const toBound = Math.min(1, Math.max(0, (s - TROT_TOP + 1) / 2));
  const calm = reducedMotion ? 0.3 : 1;
  const amp = mix(mix(0.32, 0.42, toTrot), 0.62, toBound) * moving * calm;
  const fold = mix(0.75, 1.15, toBound) * moving * calm;
  for (let foot = 0; foot < 4; foot++) {
    const offset = mix(mix(WALK[foot], TROT[foot], toTrot), BOUND[foot], toBound);
    const p = (phase + offset) * Math.PI * 2;
    pose.swing[foot] = Math.sin(p) * amp;
    // A foot is in the air while it swings forward: fold the lower leg then.
    const lifted = Math.max(0, Math.cos(p));
    pose.bend[foot] = (foot < 2 ? -1 : 1) * lifted * lifted * fold;
  }
  const tau = phase * Math.PI * 2;
  const walkBob = Math.abs(Math.sin(tau * 2)) * 0.02;
  const boundBob = Math.max(0, Math.sin(tau - 0.6)) * 0.12;
  pose.bob = reducedMotion ? 0 : mix(walkBob, boundBob, toBound) * moving;
  pose.pitch =
    mix(Math.sin(tau * 2) * 0.015, Math.sin(tau + 1) * 0.11, toBound) * moving * calm;
  return pose;
}

/** The per-instance (bend, hind) attribute on a species' leg mesh. */
export function legBendAttribute(
  mesh: THREE.InstancedMesh,
): THREE.InstancedBufferAttribute {
  const geometry = mesh.geometry;
  const existing = geometry.getAttribute("aLeg") as
    | THREE.InstancedBufferAttribute
    | undefined;
  const needed = mesh.instanceMatrix.count;
  if (existing && existing.count >= needed) return existing;
  const attribute = new THREE.InstancedBufferAttribute(
    new Float32Array(Math.max(1, needed) * 2),
    2,
  );
  attribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("aLeg", attribute);
  return attribute;
}
