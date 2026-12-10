/**
 * The interaction ring must not re-render on every player snapshot (ten a
 * second): it subscribed to the whole session store, so the 3D scene
 * committed ten times a second while riding (perf audit 2026-12).
 */
import { Profiler, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

vi.mock("@react-three/fiber", () => ({ useFrame: () => {} }));
vi.mock("@react-three/drei", () => ({ Html: ({ children }: { children: ReactNode }) => <div>{children}</div> }));

import { InteractionMarker } from "../components/InteractionMarker";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // <group>/<mesh> in a DOM render
  useAdventureSession.getState().reset();
  useFourWheeler3dStore.setState({
    progress: structuredClone(defaultProgress),
    mode: "vehicle",
    hasStarted: true,
    isPaused: false,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("interaction ring re-renders", () => {
  it("stays put while riding where nothing changes on it", () => {
    const commits = vi.fn();
    render(
      <Profiler id="ring" onRender={commits}>
        <InteractionMarker />
      </Profiler>,
    );
    commits.mockClear();
    for (let i = 1; i <= 10; i++)
      act(() => {
        // Out in the open, far from anything to use.
        useAdventureSession.setState({
          playerSnapshot: { x: 900 + i * 0.5, y: 4, z: 900, heading: 0, speed: 5 },
        });
      });
    expect(commits.mock.calls.length).toBeLessThanOrEqual(1);
  });
});
