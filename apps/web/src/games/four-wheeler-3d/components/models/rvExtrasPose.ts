/**
 * Where an RV's slide boxes, awning fabric, lead rails, lights and arms sit
 * for a camper's switches right now (lib/rvExtras.ts). Plain three.js, so it
 * is tested without a canvas; components/models/RvExtrasModel.tsx calls
 * `pose` every frame the camper is in view.
 */
import * as THREE from "three";
import { AWNING_PITCH, ease, rigProgress, type RigState, type RvExtrasSpec } from "../../lib/rvExtras";

/** How far a closed slide's face stands proud of the wall. */
export const CLOSED_PROUD = 0.035;
/** How far the roller tube sits off the wall. */
export const ROLLER_OUT = 0.085;

type Point = [number, number, number];

/** The moving pieces of one camper's set. */
export type PoseTargets = {
  slides: (THREE.Object3D | null)[];
  awnings: {
    cloth: THREE.Object3D | null;
    rail: THREE.Object3D | null;
    led: THREE.Object3D | null;
    arms: (THREE.Object3D | null)[];
  }[];
};

export function emptyTargets(spec: RvExtrasSpec): PoseTargets {
  return {
    slides: spec.slides.map(() => null),
    awnings: spec.awnings.map(() => ({ cloth: null, rail: null, led: null, arms: [null, null, null, null] })),
  };
}

const UP = new THREE.Vector3(0, 1, 0);
const va = new THREE.Vector3(),
  vb = new THREE.Vector3();
/** Stretch a unit strut (1 m up from its base) from a to b. */
function strut(mesh: THREE.Object3D | null, a: Point, b: Point) {
  if (!mesh) return;
  va.set(...a);
  vb.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const len = vb.length();
  mesh.visible = true;
  mesh.position.copy(va);
  mesh.scale.set(1, Math.max(0.001, len), 1);
  if (len > 1e-6) mesh.quaternion.setFromUnitVectors(UP, vb.multiplyScalar(1 / len));
}

/**
 * Put every moving piece where the switches say. Writes them all, every
 * call: three.js objects can be reset behind our back (React re-applying a
 * mounted element's props, a re-shown Suspense boundary), so nothing is
 * skipped just because the switches haven't changed since last frame.
 */
export function pose(spec: RvExtrasSpec, rig: RigState | undefined, t: PoseTargets, now: number, night: boolean) {
  const p = rigProgress(rig, now);
  const slideAmount = ease(p.slides),
    awningAmount = ease(p.awnings);
  spec.slides.forEach((s, i) => {
    const group = t.slides[i];
    if (!group) return;
    const depth = rig?.depth[s.id] ?? s.depth;
    group.position.x = s.side * (spec.hw + CLOSED_PROUD + depth * slideAmount);
  });
  spec.awnings.forEach((a, i) => {
    const r = t.awnings[i];
    if (!r) return;
    const full = rig?.reach[a.id] ?? a.reach;
    const amount = a.slide ? slideAmount : awningAmount;
    const reach = full * amount;
    const shown = reach > 0.03;
    if (r.cloth) {
      r.cloth.visible = shown;
      r.cloth.scale.set(Math.max(0.001, reach), 1, 1);
    }
    const rx = ROLLER_OUT + reach * Math.cos(AWNING_PITCH),
      ry = -reach * Math.sin(AWNING_PITCH);
    if (r.rail) {
      r.rail.visible = shown;
      r.rail.position.set(rx, ry, 0);
    }
    if (r.led) r.led.visible = night && !a.slide && shown;
    if (a.slide) return;
    const half = a.length / 2;
    for (const [k, e] of [
      [0, -1],
      [1, 1],
    ] as const) {
      const z = e * (half - 0.12);
      if (a.arms === "angled") {
        // From the low wall bracket up to the lead rail (stowed upright against the wall).
        strut(r.arms[k * 2], [0.03, -a.armDrop, z], [Math.max(0.05, rx), ry - 0.02, z]);
        if (r.arms[k * 2 + 1]) r.arms[k * 2 + 1]!.visible = false;
      } else {
        // Two links with an elbow, folded flat along the wall when it's in.
        const link = Math.max(0.3, full * 0.55);
        const start: Point = [0.04, -0.12, z],
          end: Point = [Math.max(0.06, rx), ry - 0.03, z];
        const d = Math.hypot(end[0] - start[0], end[1] - start[1]);
        const fold = Math.sqrt(Math.max(0, link * link - (d / 2) * (d / 2)));
        const elbow: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, z - e * fold];
        strut(r.arms[k * 2], start, elbow);
        strut(r.arms[k * 2 + 1], elbow, end);
      }
    }
  });
}

/**
 * What the model calls every frame it is in view
 * (components/models/RvExtrasModel.tsx). It poses everything every time:
 * it used to skip a frame when the switches hadn't changed, so once
 * something put the pieces back to their mounted state (slides in, canvas
 * hidden) they stayed that way, and only the arms, which have no mounted
 * pose of their own, were left out: "just metal poles".
 */
export function framePoser(spec: RvExtrasSpec, t: PoseTargets) {
  return (rig: RigState | undefined, now: number, night: boolean) => pose(spec, rig, t, now, night);
}
