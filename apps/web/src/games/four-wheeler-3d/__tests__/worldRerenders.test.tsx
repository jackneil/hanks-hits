import { act, cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

// Every scene part World draws is a stub that counts its renders.
vi.mock("../components/SummonRuntime", () => ({ SummonRuntime: vi.fn(() => null) }));
vi.mock("../components/Underwater", () => ({ Underwater: vi.fn(() => null) }));
vi.mock("../components/AutopilotRuntime", () => ({ AutopilotRuntime: vi.fn(() => null) }));
vi.mock("../components/ChunkStreamer", () => ({ ChunkStreamer: vi.fn(() => null) }));
vi.mock("../components/Vehicle", () => ({ Vehicle: vi.fn(() => null) }));
vi.mock("../components/Effects", () => ({ Effects: vi.fn(() => null) }));
vi.mock("../components/ChaseCamera", () => ({ ChaseCamera: vi.fn(() => null) }));
vi.mock("../components/Water", () => ({ Water: vi.fn(() => null) }));
vi.mock("../components/Roads", () => ({ Roads: vi.fn(() => null) }));
vi.mock("../components/Buildings", () => ({ Buildings: vi.fn(() => null) }));
vi.mock("../components/Buckys", () => ({ ArmyBuckys: vi.fn(() => null), Buckys: vi.fn(() => null), BuckysPumps: vi.fn(() => null), MiniBuckys: vi.fn(() => null) }));
vi.mock("../components/RoadsterFlight", () => ({ LandingCloud: vi.fn(() => null), RoadsterKeys: vi.fn(() => null) }));
vi.mock("../components/StuntRamp", () => ({ StuntRamp: vi.fn(() => null) }));
vi.mock("../components/SpeedStrip", () => ({ SpeedStrip: vi.fn(() => null) }));
vi.mock("../components/StuntPark", () => ({ StuntPark: vi.fn(() => null) }));
vi.mock("../components/StoreDisplays", () => ({ StoreDisplays: vi.fn(() => null) }));
vi.mock("../components/StoreShelves", () => ({ StoreShelves: vi.fn(() => null) }));
vi.mock("../components/OutdoorEnvironment", () => ({ OutdoorEnvironment: vi.fn(() => null) }));
vi.mock("../components/Sky", () => ({ GameSky: vi.fn(() => null) }));
vi.mock("../components/Weather", () => ({ WeatherEffects: vi.fn(() => null) }));
vi.mock("../components/Player", () => ({ Player: vi.fn(() => null) }));
vi.mock("../components/Dog", () => ({ Dog: vi.fn(() => null) }));
vi.mock("../components/AdventureRuntime", () => ({ AdventureRuntime: vi.fn(() => null) }));
vi.mock("../components/Fleet", () => ({ Fleet: vi.fn(() => null) }));
vi.mock("../components/Hunting", () => ({ Hunting: vi.fn(() => null) }));
vi.mock("../components/PracticeTargets", () => ({ PracticeTargets: vi.fn(() => null) }));
vi.mock("../components/Transport", () => ({ Transport: vi.fn(() => null), TransportActions: vi.fn(() => null) }));
vi.mock("../components/HomeLife", () => ({ HomeLife: vi.fn(() => null) }));
vi.mock("../components/InteractionMarker", () => ({ InteractionMarker: vi.fn(() => null) }));
vi.mock("../components/DeliveryVisuals", () => ({ DeliveryVisuals: vi.fn(() => null) }));
vi.mock("../components/Properties", () => ({ Properties: vi.fn(() => null) }));
vi.mock("../components/Farm", () => ({ Farm: vi.fn(() => null) }));
vi.mock("../components/Fields", () => ({ Fields: vi.fn(() => null) }));
vi.mock("../components/Race", () => ({ Race: vi.fn(() => null) }));
vi.mock("../components/Fishing", () => ({ Fishing: vi.fn(() => null) }));
vi.mock("../components/Train", () => ({ Train: vi.fn(() => null) }));
vi.mock("../components/Space", () => ({ Space: vi.fn(() => null) }));
vi.mock("../components/Activities", () => ({ Activities: vi.fn(() => null) }));
vi.mock("../components/Lumber", () => ({ Lumber: vi.fn(() => null) }));
vi.mock("../components/Rescue", () => ({ Rescue: vi.fn(() => null) }));
vi.mock("../components/CarryRuntime", () => ({ CarryRuntime: vi.fn(() => null) }));
vi.mock("../components/army/ArmyRide", () => ({ ArmyRide: vi.fn(() => null), armyCameraId: () => "foot" }));
vi.mock("../components/Marina", () => ({ Marina: vi.fn(() => null) }));
vi.mock("../components/Roadside", () => ({ Roadside: vi.fn(() => null) }));
vi.mock("../components/ToyHaulerRuntime", () => ({ ToyHaulerRuntime: vi.fn(() => null) }));
vi.mock("../components/BackDoorRuntime", () => ({ BackDoorRuntime: vi.fn(() => null) }));
vi.mock("../components/CarDoorRuntime", () => ({ CarDoorRuntime: vi.fn(() => null) }));
vi.mock("../components/HarvestRuntime", () => ({ HarvestRuntime: vi.fn(() => null) }));
vi.mock("../components/HarvestFx", () => ({ HarvestFx: vi.fn(() => null) }));
vi.mock("../components/DockTram", () => ({ DockTram: vi.fn(() => null) }));
vi.mock("../components/YachtRuntime", () => ({ YachtRuntime: vi.fn(() => null) }));
vi.mock("../components/army/ArmyWorld", () => ({ ArmyWorld: vi.fn(() => null) }));
vi.mock("../components/multiplayer/MultiplayerLayer", () => ({ MultiplayerLayer: vi.fn(() => null) }));
vi.mock("@react-three/rapier", () => ({ Physics: ({ children }: { children: ReactNode }) => children }));
vi.mock("../hooks/useTimeOfDay", () => ({ useTimeOfDay: () => {} }));

import { World } from "../components/World";
import { Roads } from "../components/Roads";
import { ChunkStreamer } from "../components/ChunkStreamer";
import { Fleet } from "../components/Fleet";
import { Buildings } from "../components/Buildings";
import { GameSky } from "../components/Sky";
import { Vehicle } from "../components/Vehicle";
import { ChaseCamera } from "../components/ChaseCamera";
import { useFourWheeler3dStore } from "../lib/store";
import type { GameControls } from "../hooks/useControls";

const initial = useFourWheeler3dStore.getState();
afterEach(() => {
  cleanup();
  useFourWheeler3dStore.setState(initial, true);
  vi.clearAllMocks();
});

const controls = { getControlValues: () => ({}), takeOneShot: () => false } as unknown as GameControls;
const renders = (component: unknown) => (component as ReturnType<typeof vi.fn>).mock.calls.length;

describe("World re-renders", () => {
  it("leave the scene alone when the clock ticks or the ride's fuel is saved", () => {
    const a = initial.progress.adventure;
    const id = a.activeVehicleId ?? Object.keys(a.fleet)[0];
    useFourWheeler3dStore.setState({
      mode: "vehicle",
      hasStarted: true,
      progress: { ...initial.progress, adventure: { ...a, activeVehicleId: id } },
    });
    render(<World controls={controls} onSpeed={() => {}} />);
    const before = { roads: renders(Roads), chunks: renders(ChunkStreamer), fleet: renders(Fleet), camera: renders(ChaseCamera) };
    expect(before.roads).toBeGreaterThan(0);
    expect(renders(Vehicle)).toBeGreaterThan(0);

    // A game minute passes at noon: only the sky draws again. The buildings
    // only change with the night factor, at dusk and dawn.
    act(() => useFourWheeler3dStore.setState({ clock: 12 }));
    const sky = renders(GameSky), buildings = renders(Buildings);
    act(() => useFourWheeler3dStore.setState({ clock: 12.5 }));
    expect(renders(GameSky)).toBe(sky + 1);
    expect(renders(Buildings)).toBe(buildings);
    act(() => useFourWheeler3dStore.setState({ clock: 20.5 }));
    expect(renders(Buildings)).toBe(buildings + 1);
    expect((Buildings as unknown as ReturnType<typeof vi.fn>).mock.lastCall?.[0]).toEqual({ timeOfDay: 20.5 });

    // The fuel gauge saves the active ride: only the ride itself re-renders.
    const vehicle = renders(Vehicle);
    act(() =>
      useFourWheeler3dStore.getState().updateProgress((p) => ({
        ...p,
        adventure: {
          ...p.adventure,
          fleet: { ...p.adventure.fleet, [id]: { ...p.adventure.fleet[id], fuel: 42 } },
        },
      })),
    );
    expect(renders(Vehicle)).toBe(vehicle + 1);

    expect(renders(Roads)).toBe(before.roads);
    expect(renders(ChunkStreamer)).toBe(before.chunks);
    expect(renders(Fleet)).toBe(before.fleet);
    expect(renders(ChaseCamera)).toBe(before.camera);
  });
});
