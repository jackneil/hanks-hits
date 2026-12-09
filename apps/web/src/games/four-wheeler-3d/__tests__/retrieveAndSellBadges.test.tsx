import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { AdventureHUD } from "../components/ui/AdventureHUD";

beforeEach(() => {
  useAdventureSession.getState().reset();
  useFourWheeler3dStore.setState({
    progress: structuredClone(defaultProgress),
    mode: "vehicle",
    hasStarted: true,
    isPaused: false,
  });
});
afterEach(cleanup);

const seedFish = (counts: Record<string, number>) =>
  useFourWheeler3dStore.setState((s) => ({
    progress: {
      ...s.progress,
      fishCaught: { ...s.progress.fishCaught, ...counts },
    },
  }));
const carcass = (id: string) =>
  useAdventureSession.setState({
    retrievables: [
      { id, kind: "carcass", position: { x: 0, y: 0, z: 0 }, label: "Deer" },
    ],
  });

describe("top left Fetch it and Sell badges", () => {
  it("shows nothing until you shoot something or catch a fish", () => {
    render(<AdventureHUD mobile={false} />);
    expect(screen.queryByRole("button", { name: /Fetch it/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Sell/ })).toBeNull();
  });

  it("sends the dog after a shot animal, and never says Fetch it for fish", () => {
    seedFish({ little: 2 });
    carcass("deer-1");
    render(<AdventureHUD mobile={false} />);
    fireEvent.click(screen.getByRole("button", { name: "🐕 Fetch it" }));
    expect(useAdventureSession.getState().action?.name).toBe("world:retrieve");
  });

  it("shows what the fish bag is worth and sells it", () => {
    seedFish({ little: 2, middle: 1 });
    render(<AdventureHUD mobile={false} />);
    fireEvent.click(screen.getByRole("button", { name: "💵 Sell $12,000" }));
    expect(useAdventureSession.getState().action?.name).toBe("fishing:sell");
  });

  it("stacks both badges when a kill and a full fish bag are waiting", () => {
    seedFish({ huge: 1 });
    carcass("deer-2");
    render(<AdventureHUD mobile={false} />);
    expect(screen.getByRole("button", { name: "🐕 Fetch it" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "💵 Sell $30,000" }),
    ).toBeTruthy();
  });

  it("sells what the dog fetched at the usual prices", () => {
    useFourWheeler3dStore.setState((s) => ({
      progress: {
        ...s.progress,
        adventure: { ...s.progress.adventure, heldKills: { deer: 1, wolf: 1 } },
      },
    }));
    render(<AdventureHUD mobile={false} />);
    fireEvent.click(screen.getByRole("button", { name: "💵 Sell $34,000" }));
    expect(useAdventureSession.getState().action?.name).toBe("hunt:sell");
  });
});
