/**
 * The HUD is the biggest piece of UI in the game. It must not redraw while
 * the ride drives along unless something it shows changed (perf audit
 * 2026-12: it redrew fifteen times a second for the waypoint distance line).
 */
import { Profiler } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

// The minimap moves its player marker as you ride: that redraw is the point.
vi.mock("../components/ui/WorldMap", () => ({ WorldMap: () => null }));

import { AdventureHUD } from "../components/ui/AdventureHUD";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";

beforeEach(() => {
  vi.useFakeTimers();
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
  vi.useRealTimers();
});

/** Ten snapshots a second for a second, a few centimetres apart. */
function drive(fromX: number, step: number) {
  for (let i = 1; i <= 10; i++) {
    act(() => {
      useAdventureSession.setState({
        playerSnapshot: { x: fromX + i * step, y: 1, z: 12, heading: 0, speed: 5 },
      });
      vi.advanceTimersByTime(100);
    });
  }
}

describe("HUD re-renders while riding", () => {
  it("stays put when nothing on it changes", () => {
    const commits = vi.fn();
    render(
      <Profiler id="hud" onRender={commits}>
        <AdventureHUD mobile={false} />
      </Profiler>,
    );
    // Already riding along (height and speed settled), then ten more snapshots.
    drive(-400.1, 0.004);
    commits.mockClear();
    drive(-400, 0.004);
    expect(commits).not.toHaveBeenCalled();
  });

  it("redraws the waypoint distance as it changes", () => {
    useAdventureSession.getState().setWaypoint({ id: "w", label: "the dock", x: -300, z: 12 });
    useAdventureSession.setState({ playerSnapshot: { x: -400, y: 1, z: 12, heading: 0, speed: 0 } });
    render(<AdventureHUD mobile={false} />);
    expect(screen.getByText(/100 m · Follow the gold/)).toBeTruthy();
    drive(-400, 1);
    expect(screen.getByText(/90 m · Follow the gold/)).toBeTruthy();
  });
});
