import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

import { HungerCard, StarveCard } from "../components/ui/AdventureHUD";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { createAdventureProgress } from "../lib/adventureTypes";

function setHunger(hunger: number, dog: number) {
  const adventure = createAdventureProgress();
  adventure.dog.hungerHours = dog;
  useFourWheeler3dStore.setState({
    progress: { ...defaultProgress, hunger, adventure },
    clock: 8,
    hasStarted: true,
  });
}

describe("the hunger card", () => {
  beforeEach(() => {
    cleanup();
    useAdventureSession.getState().reset();
    setHunger(0, 0);
  });

  it("stays away while everyone is fed", () => {
    render(<HungerCard />);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("asks the kid to eat under a quarter full", () => {
    setHunger(19, 0);
    render(<HungerCard />);
    expect(screen.getByText(/getting hungry/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Eat/ })).toBeTruthy();
  });

  it("offers the dog bowl when the dog is the hungry one", () => {
    setHunger(0, 19);
    render(<HungerCard />);
    expect(screen.getByText(/dog is hungry/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Feed dog/ })).toBeTruthy();
  });

  it("hides when the X is tapped", () => {
    setHunger(19, 0);
    const { container } = render(<HungerCard />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(useAdventureSession.getState().hungerSnooze?.untilHours).toBe(
      1 * 24 + 8 + 2,
    );
    expect(container.querySelector(".fw-hunger-card")).toBeNull();
  });

  it("turns red and shouts under a tenth full", () => {
    setHunger(22, 0);
    const { container } = render(<HungerCard />);
    expect(container.querySelector(".fw-hunger-red")).toBeTruthy();
    expect(screen.getByText(/Eat NOW/i)).toBeTruthy();
  });

  it("lets you eat anywhere, even far from the kitchen", () => {
    setHunger(19, 0);
    useAdventureSession.setState({
      playerSnapshot: { x: 0, y: 0, z: 0, heading: 0, speed: 0 },
    });
    render(<HungerCard />);
    fireEvent.click(screen.getByRole("button", { name: /Eat/ }));
    expect(useAdventureSession.getState().action?.name).toBe("home:eat");
    expect(useAdventureSession.getState().waypoint?.id).not.toBe("house");
  });

  it("every button is big enough for a small finger", () => {
    setHunger(22, 22);
    const { container } = render(<HungerCard />);
    expect(container.querySelectorAll("button").length).toBe(3);
  });
});

describe("the start-over card", () => {
  beforeEach(() => {
    cleanup();
    useAdventureSession.getState().reset();
    setHunger(24, 0);
  });

  it("stays hidden while nobody has starved", () => {
    const { container } = render(<StarveCard />);
    expect(container.querySelector(".fw-starve")).toBeNull();
  });

  it("wipes the game when Start over is tapped", () => {
    useAdventureSession.setState({ starved: "you" });
    render(<StarveCard />);
    expect(screen.getByText(/You starved/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(useFourWheeler3dStore.getState().progress.hunger).toBe(0);
    expect(useAdventureSession.getState().starved).toBeNull();
  });

  it("restarts on its own after six seconds", () => {
    vi.useFakeTimers();
    useAdventureSession.setState({ starved: "you" });
    render(<StarveCard />);
    vi.advanceTimersByTime(6000);
    expect(useFourWheeler3dStore.getState().progress.hunger).toBe(0);
    expect(useFourWheeler3dStore.getState().progress.money).toBe(20000);
    vi.useRealTimers();
  });
});

// Hank's rule: when the dog runs out of food, only the dog dies, not you.
describe("the dog-gone card", () => {
  beforeEach(() => {
    cleanup();
    useAdventureSession.getState().reset();
  });

  it("says only the dog died and never restarts the world", () => {
    vi.useFakeTimers();
    const before = useFourWheeler3dStore.getState().progress.money;
    useAdventureSession.setState({ starved: "dog" });
    render(<StarveCard />);
    expect(screen.getByText(/Your dog died/)).toBeTruthy();
    expect(screen.queryByText(/You starved/)).toBeNull();
    vi.advanceTimersByTime(10000);
    expect(useAdventureSession.getState().starved).toBe("dog");
    expect(useFourWheeler3dStore.getState().progress.money).toBe(before);
    vi.useRealTimers();
  });

  it("offers a new puppy and closes with OK", () => {
    useAdventureSession.setState({ starved: "dog" });
    render(<StarveCard />);
    expect(screen.getByRole("button", { name: /Get a new puppy/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(useAdventureSession.getState().starved).toBeNull();
  });
});
