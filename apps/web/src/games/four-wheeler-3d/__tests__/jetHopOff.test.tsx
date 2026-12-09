/**
 * Hank: "I can't get out of the jet when I'm in it." and "There should be a
 * button in the jet where the button usually is that says 'Hop off.'"
 *
 * Root cause: the Hop off button and the E key's "get off" both only knew
 * the "vehicle" and "boat" modes, so a plane, jet or helicopter (mode
 * "aircraft") had no way out on the ground at all; the Parachute needs 4 m of
 * air. Now every ride shows Hop off in the same spot: on the ground it climbs
 * out, up high it opens the parachute, and just above the ground it says
 * "Land first".
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { AdventureHUD } from "../components/ui/AdventureHUD";
import { exitVehicle, interact } from "../components/AdventureRuntime";
import { hopOffPlan, LAND_FIRST_HINT } from "../lib/hopOff";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useActivitiesSession } from "../lib/activitiesSession";
import { heightAt } from "../lib/terrain";
import { transportTuning } from "../lib/transport";
import { RUNWAY } from "../lib/landmarks";
import "../lib/armyDrive";

// Open country, away from every store and activity prompt.
const SPOT = { x: 220, z: 260 };

function climbInto(type: string, mode: "aircraft" | "vehicle", above = 0, speed = 0) {
  const a = createAdventureProgress();
  a.aircraftOwned = true;
  const base = a.fleet[a.activeVehicleId!];
  const ground = Math.max(0, heightAt(SPOT.x, SPOT.z));
  const deck = transportTuning(type).deckHeight;
  const jet: FleetVehicle = {
    ...base,
    id: "my-jet",
    type,
    position: { x: SPOT.x, y: ground + deck + above, z: SPOT.z },
    parked: false,
  };
  a.fleet[jet.id] = jet;
  a.activeVehicleId = jet.id;
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), adventure: a },
    hasStarted: true,
    isPaused: false,
    mode,
  });
  useAdventureSession.setState({
    playerSnapshot: { ...jet.position, heading: 0.3, speed },
    interaction: null,
  });
}

function contextRow(container: HTMLElement) {
  const row = container.querySelector<HTMLElement>(".fw-context");
  if (!row) throw new Error("no context row");
  return row;
}

beforeEach(() => {
  useAdventureSession.getState().reset();
  useActivitiesSession.setState({ nozzle: false });
});
afterEach(() => cleanup());

describe("hopping out of the jet", () => {
  it.each([true, false])("shows Hop off in the jet's context row (phone: %s)", (mobile) => {
    climbInto("jet", "aircraft");
    const { container } = render(<AdventureHUD mobile={mobile} />);
    expect(within(contextRow(container)).getByRole("button", { name: "Hop off" })).toBeTruthy();
  });

  it("the Hop off button gets you out of a parked jet", () => {
    climbInto("jet", "aircraft");
    const { container } = render(<AdventureHUD mobile />);
    const row = within(contextRow(container));
    // The button asks for the same "world:exit" every ride uses.
    fireEvent.click(row.getByRole("button", { name: "Hop off" }));
    expect(useAdventureSession.getState().action?.name).toBe("world:exit");
    exitVehicle();
    expect(useFourWheeler3dStore.getState().mode).toBe("foot");
    expect(useFourWheeler3dStore.getState().progress.adventure.fleet["my-jet"].parked).toBe(true);
  });

  it.each(["plane", "biplane", "heli", "chopper", "jet"])("E gets you out of a parked %s", (type) => {
    climbInto(type, "aircraft");
    interact();
    expect(useFourWheeler3dStore.getState().mode).toBe("foot");
  });

  it.each(["army-fighterjet", "army-attackjet", "army-attackheli", "army-drone"])(
    "E gets you out of a parked %s (army fliers drive in vehicle mode)",
    (type) => {
      climbInto(type, "vehicle");
      interact();
      expect(useFourWheeler3dStore.getState().mode).toBe("foot");
    },
  );

  it("opens the parachute when you hop off high in the sky", () => {
    climbInto("jet", "aircraft", 60, 40);
    exitVehicle();
    expect(useFourWheeler3dStore.getState().mode).toBe("parachute");
    // The jet is parked, not lost.
    expect(useFourWheeler3dStore.getState().progress.adventure.fleet["my-jet"].parked).toBe(true);
  });

  it("opens the parachute out of a high army jet too", () => {
    climbInto("army-fighterjet", "vehicle", 60, 90);
    exitVehicle();
    expect(useFourWheeler3dStore.getState().mode).toBe("parachute");
  });

  it("says to land first just above the ground (too low for a parachute)", () => {
    climbInto("heli", "aircraft", 2.5, 0);
    exitVehicle();
    expect(useFourWheeler3dStore.getState().mode).toBe("aircraft");
    expect(useFourWheeler3dStore.getState().hint).toBe(LAND_FIRST_HINT);
  });
});

describe("the Fuel button at the airport", () => {
  it("shows beside a low jet and starts the same fill-up as a pump", () => {
    climbInto("jet", "aircraft");
    const store = useFourWheeler3dStore.getState();
    store.updateProgress((p) => ({
      ...p,
      adventure: {
        ...p.adventure,
        fleet: {
          ...p.adventure.fleet,
          "my-jet": { ...p.adventure.fleet["my-jet"], position: { x: RUNWAY.x, y: 2, z: RUNWAY.z }, fuel: 12, parked: true },
        },
      },
    }));
    useFourWheeler3dStore.setState({ mode: "foot" });
    useAdventureSession.setState({ playerSnapshot: { x: RUNWAY.x + 11, y: 2, z: RUNWAY.z, heading: 0, speed: 0 } });
    const { container } = render(<AdventureHUD mobile />);
    fireEvent.click(within(contextRow(container)).getByRole("button", { name: "⛽ Fuel ($200)" }));
    expect(useAdventureSession.getState().action).toMatchObject({ name: "buckys:fill", payload: "depot:my-jet" });
  });
});

describe("hopOffPlan", () => {
  it("lets you out of a stopped ride on the ground", () => {
    expect(hopOffPlan({ type: "jet", mode: "aircraft", speed: 0, altitude: 0 }).kind).toBe("ok");
    expect(hopOffPlan({ type: "truck", mode: "vehicle", speed: 1, altitude: 0 }).kind).toBe("ok");
  });
  it("asks a rolling ride to slow down", () => {
    const plan = hopOffPlan({ type: "jet", mode: "aircraft", speed: 20, altitude: 0 });
    expect(plan.kind).toBe("blocked");
    expect(hopOffPlan({ type: "truck", mode: "vehicle", speed: 20, altitude: 0 }).kind).toBe("blocked");
  });
  it("parachutes high up and asks to land when low", () => {
    expect(hopOffPlan({ type: "plane", mode: "aircraft", speed: 30, altitude: 40 }).kind).toBe("parachute");
    expect(hopOffPlan({ type: "army-attackheli", mode: "vehicle", speed: 0, altitude: 40 }).kind).toBe("parachute");
    expect(hopOffPlan({ type: "heli", mode: "aircraft", speed: 0, altitude: 2.5 })).toEqual({
      kind: "blocked",
      hint: LAND_FIRST_HINT,
    });
  });
  it("never parachutes out of a car that is driving over a bump", () => {
    expect(hopOffPlan({ type: "truck", mode: "vehicle", speed: 0, altitude: 8 }).kind).toBe("ok");
  });
});
