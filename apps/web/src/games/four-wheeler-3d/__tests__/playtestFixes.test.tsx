import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useHelpState } from "../lib/helpState";
import { AdventureHUD } from "../components/ui/AdventureHUD";
import { HintToast } from "../components/hud/HintToast";
import { flyNow } from "../components/AdventureRuntime";
import { buyOffer } from "../lib/economy";
import { AIRCRAFT_PADS, takeoffHeading } from "../lib/airport";
import { nearestInteraction, UNHITCH_PRIORITY } from "../lib/interactions";
import { rideNames } from "../lib/rideNames";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import { RUNWAY } from "../lib/landmarks";

beforeEach(() => {
  useAdventureSession.getState().reset();
  useHelpState.setState({
    question: null,
    asked: 0,
    aircraftReady: false,
    aircraftOffer: null,
  });
  useFourWheeler3dStore.setState({
    progress: structuredClone(defaultProgress),
    mode: "foot",
    hasStarted: true,
    isPaused: false,
  });
});
afterEach(cleanup);

describe("Fly now points the plane down the runway", () => {
  it("seats you facing +x along the east-west runway", () => {
    const store = useFourWheeler3dStore.getState();
    const result = buyOffer(
      { ...store.progress, money: 1_000_000 },
      "anyStore:aircraft",
      { x: 0, y: 0, z: 0 },
    );
    if (!result.ok) throw new Error(result.message);
    // An old save: the starter plane still parked across the runway.
    result.patch.adventure.fleet["starter-plane"].heading = 0;
    useFourWheeler3dStore.setState({
      progress: { ...store.progress, ...result.patch },
    });
    expect(flyNow()).toBe(true);
    const after = useFourWheeler3dStore.getState();
    expect(after.mode).toBe("aircraft");
    expect(after.progress.adventure.activeVehicleId).toBe("starter-plane");
    const heading = after.progress.adventure.rider!.heading;
    // A ride moves along (sin h, cos h): +x, straight down the runway.
    expect(Math.sin(heading)).toBeCloseTo(1);
    expect(Math.cos(heading)).toBeCloseTo(0);
    expect(useAdventureSession.getState().relocation?.heading).toBeCloseTo(
      Math.PI / 2,
    );
  });
  it("only snaps an aircraft that is on its pad", () => {
    const plane = { type: "plane", heading: 0, position: { x: RUNWAY.x + 20, z: RUNWAY.z } };
    expect(takeoffHeading(plane)).toBeCloseTo(AIRCRAFT_PADS.plane.heading);
    expect(
      takeoffHeading({ ...plane, position: { x: 100, z: 100 }, heading: 1 }),
    ).toBe(1);
  });
});

describe("hotkeys after tapping a HUD button", () => {
  const press = (target: Element, key: string, code: string) => {
    const event = new KeyboardEvent("keydown", { key, code, bubbles: true });
    Object.defineProperty(event, "target", { value: target });
    return event;
  };
  it("lets T reach the game from a focused button, but not from a text box", () => {
    const button = document.createElement("button");
    const input = document.createElement("input");
    expect(keyBelongsToTarget(press(button, "t", "KeyT"))).toBe(false);
    expect(keyBelongsToTarget(press(button, "Enter", "Enter"))).toBe(true);
    expect(keyBelongsToTarget(press(input, "t", "KeyT"))).toBe(true);
  });
  it("hands focus back to the game after a tap on a HUD button", async () => {
    render(<AdventureHUD mobile />);
    const ride = screen.getByRole("button", { name: "Ride" });
    ride.focus();
    fireEvent.click(ride, { detail: 1 });
    await act(() => new Promise((r) => setTimeout(r, 5)));
    expect(document.activeElement).not.toBe(ride);
    // A keyboard press on a button (detail 0) keeps focus for Tab users.
    const map = screen.getByRole("button", { name: /Map/ });
    map.focus();
    fireEvent.click(map, { detail: 0 });
    await act(() => new Promise((r) => setTimeout(r, 5)));
    expect(document.activeElement).toBe(map);
  });
});

describe("the use button at the farm dealer", () => {
  it("picks Hitch over a nearby place, but never lets Unhitch hide a store", () => {
    const launch = { id: "launchPad", label: "Space Launch", icon: "", kind: "launch", distance: 2, ready: true };
    const hitch = { id: "t", label: "Hitch to trailer", icon: "", kind: "trailer", distance: 4, ready: true };
    expect(nearestInteraction([launch, hitch])?.label).toBe("Hitch to trailer");
    const unhitch = { ...hitch, label: "Unhitch trailer", distance: UNHITCH_PRIORITY };
    expect(nearestInteraction([launch, unhitch])?.label).toBe("Space Launch");
  });
});

describe("friendly ride names", () => {
  it("never shows save ids, and numbers duplicates", () => {
    const names = rideNames({
      "starter-utv-0": { id: "starter-utv-0", type: "utv" },
      "starter-truck-1": { id: "starter-truck-1", type: "truck" },
      "vehicle-1": { id: "vehicle-1", type: "truck" },
    });
    expect(names["starter-utv-0"]).toBe("Can-Am Maverick X3");
    expect(names["starter-truck-1"]).toMatch(/#1$/);
    expect(names["vehicle-1"]).toMatch(/#2$/);
    expect(Object.values(names).join(" ")).not.toMatch(/starter|vehicle-/i);
  });
});

describe("hint toast placement", () => {
  it("moves up under the site's bars while a window is open", () => {
    useFourWheeler3dStore.setState({ hint: "Clean landing!" });
    const { rerender } = render(<HintToast raised />);
    expect(screen.getByRole("status").style.bottom).not.toBe("");
    act(() => useAdventureSession.getState().openPanel("help"));
    rerender(<HintToast raised />);
    // Below the header and the Share gameplay bar, never under them.
    expect(screen.getByRole("status").style.top).toBe("calc(var(--shell-header-h, 48px) + var(--shell-bar-h, 0px) + 8px)");
  });
});
