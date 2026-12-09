import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render } from "@testing-library/react";
import * as THREE from "three";
import { roadSigns } from "../lib/roadSigns";

/**
 * The road signs build their own merged geometry as you drive and swap it
 * onto one mesh. That geometry must be freed when the view unmounts (the
 * World remounts on restart, the canvas on a lost 3D context); it used to be
 * freed through the mesh ref, which React has already cleared by then, so
 * every mount left a 10k-vertex buffer behind.
 */
const frames = vi.hoisted(() => ({ list: [] as (() => void)[] }));
const player = vi.hoisted(() => ({ pos: { x: 0, y: 0, z: 0 } }));
vi.mock("@react-three/fiber", () => ({
  useFrame: (fn: () => void) => {
    frames.list.push(fn);
  },
}));
vi.mock("../lib/gameContext", () => ({
  useGameContext: () => ({ playerPos: { current: player.pos } }),
}));
import { RoadSignsView } from "../components/RoadSignsView";

// jsdom has no 2D canvas: a do-nothing context lets the label atlas build.
const ctx2d = new Proxy({} as Record<string, unknown>, {
  get: (_t, key) => (key === "measureText" ? () => ({ width: 10 }) : () => undefined),
  set: () => true,
});

afterEach(() => {
  vi.restoreAllMocks();
  frames.list.length = 0;
});

describe("road signs free their geometry", () => {
  it("disposes the signs geometry it built when it unmounts", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => ctx2d) as never);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const sign = roadSigns()[0];
    Object.assign(player.pos, { x: sign.x, z: sign.z });
    const view = render(<RoadSignsView />);
    // Outside a real canvas the <mesh> is a plain element: give it the
    // starting geometry R3F would have.
    const mesh = view.container.querySelector("mesh") as unknown as { geometry: THREE.BufferGeometry };
    mesh.geometry = new THREE.BufferGeometry();
    act(() => frames.list.forEach((f) => f()));
    const built = mesh.geometry;
    expect(built.getAttribute("position")?.count ?? 0).toBeGreaterThan(0);
    const freed = vi.spyOn(built, "dispose");
    view.unmount();
    expect(freed).toHaveBeenCalledTimes(1);
  });
});
