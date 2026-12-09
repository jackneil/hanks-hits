import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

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

import { VehicleViewer } from "../components/ui/VehicleViewer";

describe("buying a showpiece ride", () => {
  it("asks before it buys: the Buy button only raises the question", () => {
    const onBuy = vi.fn();
    render(
      <VehicleViewer
        startKey="truck"
        preset={{ price: 30000, parts: ["tires-mud"] }}
        onBuy={onBuy}
        onClose={() => {}}
      />,
    );
    const buy = screen.getByRole("button", { name: /Buy for \$30,000/ });
    fireEvent.click(buy);
    // Nothing is spent here: the shared "are you sure?" card does that.
    expect(onBuy).toHaveBeenCalledTimes(1);
  });

  it("shows no buy button for a ride the kid is only browsing", () => {
    render(<VehicleViewer startKey="truck" onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: /Buy for/ })).toBeNull();
  });
});
