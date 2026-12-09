import { beforeEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { RV_EXTRAS_TYPES, SLIDE_SECONDS, AWNING_SECONDS, rigOf, rvExtrasSpec, toggleAwnings, toggleSlides, useRvExtras } from "../lib/rvExtras";
import { CLOSED_PROUD, emptyTargets, framePoser, type PoseTargets } from "../components/models/rvExtrasPose";
import type { FleetVehicle } from "../lib/adventureTypes";

beforeEach(() => useRvExtras.setState({ rigs: {} }));

/** Stand-ins for the model's three.js pieces, in their mounted (closed) state. */
function mounted(type: string): PoseTargets {
  const spec = rvExtrasSpec(type)!;
  const t = emptyTargets(spec);
  t.slides = spec.slides.map((s) => new THREE.Group().translateX(s.side * (spec.hw + CLOSED_PROUD)));
  t.awnings = spec.awnings.map(() => ({
    cloth: Object.assign(new THREE.Group(), { visible: false }),
    rail: Object.assign(new THREE.Group(), { visible: false }),
    led: Object.assign(new THREE.Group(), { visible: false }),
    arms: [0, 1, 2, 3].map(() => new THREE.Mesh()),
  }));
  return t;
}
/** What React puts back when it re-applies the elements' props: closed slides, hidden canvas. */
function resetToProps(type: string, t: PoseTargets) {
  const spec = rvExtrasSpec(type)!;
  spec.slides.forEach((s, i) => (t.slides[i]!.position.x = s.side * (spec.hw + CLOSED_PROUD)));
  for (const a of t.awnings) {
    a.cloth!.visible = false;
    a.rail!.visible = false;
  }
}
function looksOpen(type: string, t: PoseTargets) {
  const spec = rvExtrasSpec(type)!;
  const rig = rigOf("rv1")!;
  spec.slides.forEach((s, i) =>
    expect(Math.abs(t.slides[i]!.position.x), `${type} slide ${s.id}`).toBeCloseTo(spec.hw + CLOSED_PROUD + rig.depth[s.id], 3),
  );
  spec.awnings.forEach((a, i) => {
    expect(t.awnings[i].cloth!.visible, `${type} ${a.id} canvas`).toBe(true);
    expect(t.awnings[i].cloth!.scale.x).toBeCloseTo(rig.reach[a.id], 3);
    expect(t.awnings[i].rail!.visible).toBe(true);
  });
}

describe("outside, the slides and awnings stay out until you close them", () => {
  it.each(RV_EXTRAS_TYPES)("%s: still out after its pieces are reset behind its back", (type) => {
    const v = { id: "rv1", type, position: { x: 0, y: 0, z: 0 }, heading: 0, hitch: null } as unknown as FleetVehicle;
    if (rvExtrasSpec(type)!.slides.length) toggleSlides(v, [], 0);
    toggleAwnings(v, [], 0);
    const t = mounted(type);
    const frame = framePoser(rvExtrasSpec(type)!, t);
    const done = Math.max(SLIDE_SECONDS, AWNING_SECONDS) + 1;
    frame(rigOf("rv1"), done, false);
    looksOpen(type, t);
    // Hank: "it'll show it for a second, but then it'll just have metal poles out".
    resetToProps(type, t);
    for (let k = 1; k <= 3; k++) frame(rigOf("rv1"), done + k, false);
    looksOpen(type, t);
  });
});
