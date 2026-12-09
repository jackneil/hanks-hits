// Hank: "Car should not turn on if you sit in the back seat, only if you sit
// in the front seat." Only the driver's seat turns a ride on: the engine
// sound, the fuel burn and the driving all follow `engineOn`.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { engineOn, inviteRider, resetCarSeats, sitPlayer, standPlayer, useCarSeats, useEngineOn } from "../lib/carSeats";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";

const seats = () => useCarSeats.getState();

function parkTruck(id = "t", type = "truck") {
  const adventure = createAdventureProgress();
  const base = Object.values(adventure.fleet)[0] as FleetVehicle;
  useFourWheeler3dStore.setState({
    mode: "vehicle",
    progress: {
      ...defaultProgress,
      adventure: { ...adventure, activeVehicleId: id, fleet: { ...adventure.fleet, [id]: { ...base, id, type } } },
    },
  });
}

describe("only the driver's seat turns the car on", () => {
  beforeEach(() => resetCarSeats());
  afterEach(() => resetCarSeats());

  it("a back seat leaves the engine off", () => {
    sitPlayer("t", "rl");
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(false);
    sitPlayer("t", "rr");
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(false);
  });

  it("the front passenger seat leaves it off too", () => {
    sitPlayer("t", "fr");
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(false);
  });

  it("the driver's seat turns it on", () => {
    sitPlayer("t", "fl");
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(true);
  });

  it("riders climbing in never change what the driver set", () => {
    sitPlayer("t", "fl");
    expect(inviteRider("t", "truck", "friend").ok).toBe(true);
    expect(inviteRider("t", "truck", "dog").ok).toBe(true);
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(true);
  });

  it("rides without seats (quad, boat, plane) and the quick Get in still run", () => {
    standPlayer();
    expect(engineOn("vehicle", "atv", "q", seats())).toBe(true);
    expect(engineOn("boat", "yacht", "b", seats())).toBe(true);
    expect(engineOn("aircraft", "jet", "j", seats())).toBe(true);
    expect(engineOn("vehicle", "truck", "t", seats())).toBe(true);
  });

  it("on foot nothing is running", () => {
    expect(engineOn("foot", "truck", "t", seats())).toBe(false);
  });

  it("follows you from the back seat to the driver's seat (the hook the engine sound reads)", () => {
    parkTruck();
    sitPlayer("t", "rl");
    const { result } = renderHook(() => useEngineOn());
    expect(result.current).toBe(false);
    act(() => {
      sitPlayer("t", "fl");
    });
    expect(result.current).toBe(true);
    act(() => {
      sitPlayer("t", "fr");
    });
    expect(result.current).toBe(false);
  });
});
