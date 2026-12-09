import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, act } from "@testing-library/react";

import {
  RoadsterBatteryCard,
  askRoadsterBattery,
  useBatteryChoice,
} from "../components/ui/RoadsterBatteryCard";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { createAdventureProgress } from "../lib/adventureTypes";

// QA: closing the store with × left the Roadster card open on top of the game.
describe("the Roadster card closes with its store", () => {
  afterEach(() => {
    cleanup();
    useBatteryChoice.setState({ at: null, onDone: null });
    useAdventureSession.setState({ panel: null });
  });

  it("goes away when the store panel closes", () => {
    useFourWheeler3dStore.setState({
      progress: { ...defaultProgress, money: 1_000_000, adventure: createAdventureProgress() },
    });
    act(() => useAdventureSession.setState({ panel: "shop" as never }));
    render(<RoadsterBatteryCard />);
    act(() => askRoadsterBattery({ x: 0, y: 0, z: 0, heading: 0 } as never));
    expect(useBatteryChoice.getState().at).not.toBeNull();
    act(() => useAdventureSession.setState({ panel: null }));
    expect(useBatteryChoice.getState().at).toBeNull();
  });

  it("stays open while the store stays open", () => {
    useFourWheeler3dStore.setState({
      progress: { ...defaultProgress, money: 1_000_000, adventure: createAdventureProgress() },
    });
    act(() => useAdventureSession.setState({ panel: "shop" as never }));
    render(<RoadsterBatteryCard />);
    act(() => askRoadsterBattery({ x: 0, y: 0, z: 0, heading: 0 } as never));
    expect(useBatteryChoice.getState().at).not.toBeNull();
  });
});
