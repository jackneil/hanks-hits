/**
 * The walk-in jet flow end to end: Go inside at the stairs, the cabin's
 * stations on E, Fly from the cockpit, Go outside back at the stairs, and
 * Hop off at the airstair.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { enterInterior, flyFromCockpit, interiorInteraction, leaveInterior } from "../components/HomeLife";
import { exitVehicle, interact } from "../components/AdventureRuntime";
import { G700_CABIN, AIRLINER_CABIN, doorFoot } from "../lib/jetCabins";
import { createAdventureProgress, type FleetVehicle } from "../lib/adventureTypes";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { heightAt } from "../lib/terrain";
import { transportTuning } from "../lib/transport";

const AT = { x: 260, z: 240 };

function setup(type: "jet" | "airliner") {
  const a = createAdventureProgress();
  a.aircraftOwned = true;
  const base = a.fleet[a.activeVehicleId!];
  const jet: FleetVehicle = {
    ...base,
    id: "big-jet",
    type,
    heading: 0.3,
    parked: true,
    position: { x: AT.x, y: Math.max(0, heightAt(AT.x, AT.z)) + transportTuning(type).deckHeight, z: AT.z },
  };
  a.fleet[jet.id] = jet;
  a.activeVehicleId = null;
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), adventure: a },
    hasStarted: true,
    isPaused: false,
    mode: "foot",
  });
  const foot = doorFoot(jet)!;
  useAdventureSession.getState().reset();
  useAdventureSession.setState({ playerSnapshot: { x: foot.x, y: 1, z: foot.z, heading: 0, speed: 0 } });
  return jet;
}

beforeEach(() => useAdventureSession.getState().reset());

describe("inside the jets", () => {
  it("Go inside at the stairs puts you in the cabin by the door", () => {
    setup("jet");
    useAdventureSession.setState({
      interaction: { id: "jetdoor:big-jet", label: "🚶 Go inside", kind: "jet-door", icon: "⌂", distance: 0.5, ready: true },
    });
    interact();
    expect(useAdventureSession.getState().action).toMatchObject({ name: "home:jet", payload: "big-jet" });
    enterInterior("big-jet", "g700");
    const s = useAdventureSession.getState();
    expect(useFourWheeler3dStore.getState().mode).toBe("interior");
    expect(s.interior?.kind).toBe("g700");
    expect(s.relocation?.position.z).toBeCloseTo(G700_CABIN.spawn.z);
  });

  it("E at the bed is Go to sleep, at the cockpit Fly, anywhere else Go outside", () => {
    const bed = G700_CABIN.stations.find((x) => x.id === "home:rest")!;
    expect(interiorInteraction("g700", { x: bed.x, z: bed.z }).label).toBe("🛏️ Go to sleep");
    expect(interiorInteraction("g700", { x: 0, z: 9.1 }).id).toBe("jet:fly");
    expect(interiorInteraction("g700", { x: 0, z: 2 }).id).toBe("home:exit");
    const nap = AIRLINER_CABIN.stations.find((x) => x.id === "home:rest")!;
    expect(interiorInteraction("airliner", { x: nap.x, z: nap.z }).label).toBe("😴 Take a nap");
  });

  it.each(["jet", "airliner"] as const)("✈️ Fly from the %s cockpit puts you in the pilot seat", (type) => {
    setup(type);
    enterInterior("big-jet", type === "jet" ? "g700" : "airliner");
    flyFromCockpit();
    const store = useFourWheeler3dStore.getState();
    expect(store.mode).toBe("aircraft");
    expect(store.progress.adventure.activeVehicleId).toBe("big-jet");
    expect(useAdventureSession.getState().interior).toBeNull();
  });

  it("Go outside puts you back at the bottom of the stairs", () => {
    const jet = setup("airliner");
    enterInterior("big-jet", "airliner");
    leaveInterior();
    const foot = doorFoot(jet)!;
    const p = useAdventureSession.getState().relocation!.position;
    expect(Math.hypot(p.x - foot.x, p.z - foot.z)).toBeLessThan(0.01);
    expect(useFourWheeler3dStore.getState().mode).toBe("foot");
  });

  it("Hop off a parked big jet lands you at its airstair, not under the wing", () => {
    const jet = setup("jet");
    enterInterior("big-jet", "g700");
    flyFromCockpit();
    // Sitting still on the ground, where the jet is parked.
    useAdventureSession.setState({
      playerSnapshot: { x: jet.position.x, y: jet.position.y, z: jet.position.z, heading: jet.heading, speed: 0 },
    });
    exitVehicle();
    expect(useFourWheeler3dStore.getState().mode).toBe("foot");
    const foot = doorFoot(jet)!;
    const p = useAdventureSession.getState().relocation!.position;
    expect(Math.hypot(p.x - foot.x, p.z - foot.z)).toBeLessThan(0.05);
  });
});
