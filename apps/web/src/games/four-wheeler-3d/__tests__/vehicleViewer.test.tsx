import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

// The viewer runs its own little 3D canvas, which jsdom cannot draw.
vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="viewer-canvas">{children}</div>
  ),
  useFrame: vi.fn(),
  useThree: () => ({}),
}));
vi.mock("@react-three/drei", () => ({
  OrbitControls: () => null,
  ContactShadows: () => null,
}));

import {
  VehicleViewer,
  VIEWER_KEYS,
  viewerLabel,
  viewerPrice,
} from "../components/ui/VehicleViewer";
import { VEHICLE_IDS } from "../lib/vehicles";
import { AIR_VEHICLES, WATER_VEHICLES } from "../lib/catalog";

describe("vehicle viewer roster", () => {
  it("can flip to every ride the game can drive", () => {
    for (const id of VEHICLE_IDS) {
      if (id === "foot") continue;
      expect(VIEWER_KEYS).toContain(id);
    }
    for (const key of [...WATER_VEHICLES, ...AIR_VEHICLES])
      expect(VIEWER_KEYS).toContain(key);
    expect(new Set(VIEWER_KEYS).size).toBe(VIEWER_KEYS.length);
  });

  it("gives every ride a name and a price", () => {
    for (const key of VIEWER_KEYS) {
      expect(viewerLabel(key).length).toBeGreaterThan(0);
      expect(viewerPrice(key)).toBeGreaterThanOrEqual(0);
    }
  });

  it("shows the ride it was opened on, with next and previous", () => {
    render(<VehicleViewer startKey="truck" onClose={() => {}} />);
    expect(screen.getByText(viewerLabel("truck"))).toBeTruthy();
    expect(screen.getByRole("button", { name: /Next/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Before/ })).toBeTruthy();
    expect(
      screen.getByText(`Ride 3 of ${VIEWER_KEYS.length}.`, { exact: false }),
    ).toBeTruthy();
  });
});
