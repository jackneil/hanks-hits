/**
 * The door and back buttons read other players' rides from outside React
 * (lib/remoteCars.ts). The HUD no longer redraws ten times a second
 * (perf audit 2026-12), so the buttons keep themselves live while
 * multiplayer rides are around: a friend parking next to you, standing
 * still, still gets you the door prompt.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";

import { CarDoorButtons } from "../components/ui/CarDoorButtons";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { setRemoteCars } from "../lib/remoteCars";
import type { FleetVehicle } from "../lib/adventureTypes";

const here = { x: 900, y: 4, z: 900, heading: 0, speed: 0 };

beforeEach(() => {
  useAdventureSession.getState().reset();
  useAdventureSession.setState({ playerSnapshot: here });
  useFourWheeler3dStore.setState({
    progress: structuredClone(defaultProgress),
    mode: "foot",
    hasStarted: true,
    isPaused: false,
  });
});
afterEach(() => {
  cleanup();
  setRemoteCars({}, () => false);
});

describe("multiplayer ride prompts", () => {
  it("appear when a friend's ride arrives beside you while you stand still", () => {
    const { container } = render(<CarDoorButtons />);
    expect(container.querySelectorAll("button").length).toBe(0);
    const base = Object.values(defaultProgress.adventure.fleet)[0] as FleetVehicle;
    const car = { ...base, id: "remote:friend:1", type: "muscle", parked: true, position: { x: here.x + 1.2, y: here.y, z: here.z }, heading: 0 } as FleetVehicle;
    act(() => {
      setRemoteCars({ [car.id]: car }, () => false);
      // The next snapshot, same spot.
      useAdventureSession.setState({ playerSnapshot: { ...here } });
    });
    expect(container.querySelectorAll("button").length).toBeGreaterThan(0);
  });
});
