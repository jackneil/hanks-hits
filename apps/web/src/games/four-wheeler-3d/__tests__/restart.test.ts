import { describe, expect, it } from "vitest";
import { useFourWheeler3dStore } from "../lib/store";
import { START_MONEY } from "../lib/constants";
import { createAdventureProgress } from "../lib/adventureTypes";
import { savedRider } from "../lib/migration";
import { RESTART_WARNING } from "../GameShell";

// Hank's rule: Restart puts the money back to the starting amount and the
// player back at the starting spot, after a clear warning.
describe("Restart", () => {
  it("takes away the secret-code money and puts you back at the start", () => {
    const store = useFourWheeler3dStore.getState();
    store.unlockUnlimitedMoney();
    // Wander far away on foot.
    useFourWheeler3dStore.setState((s) => ({
      progress: {
        ...s.progress,
        adventure: {
          ...s.progress.adventure,
          rider: {
            mode: "foot",
            position: { x: 400, y: 3, z: -300 },
            heading: 1,
          },
        },
      },
    }));
    expect(
      savedRider(useFourWheeler3dStore.getState().progress.adventure).position,
    ).toEqual({ x: 400, y: 3, z: -300 });

    useFourWheeler3dStore.getState().startOver();
    const p = useFourWheeler3dStore.getState().progress;

    expect(p.money).toBe(START_MONEY);
    expect(p.unlimitedMoney).toBe(false);
    expect(savedRider(p.adventure)).toEqual(
      savedRider(createAdventureProgress()),
    );
  });

  it("warns with the real starting money and names the Continue button", () => {
    expect(RESTART_WARNING).toContain(
      `$${START_MONEY.toLocaleString("en-US")}`,
    );
    expect(RESTART_WARNING).toContain("starting spot");
    expect(RESTART_WARNING).toContain("Continue");
    expect(RESTART_WARNING).not.toContain("—");
  });

  it("starts the quad facing town, not the playground slide", () => {
    const atv = createAdventureProgress().fleet["starter-atv"];
    // Heading PI/2 points along +x (east, toward the shops).
    expect(atv.heading).toBeCloseTo(Math.PI / 2);
  });
});
