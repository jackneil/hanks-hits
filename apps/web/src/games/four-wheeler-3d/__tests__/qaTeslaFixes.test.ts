/** QA's Tesla fixes: the charger hint for electric rides and the vault toggle. */
import { describe, expect, it } from "vitest";
import { fuelBlocker, parkedAtStopHint } from "../lib/fuel";
import { toggleVault, useVault, vaultLabel } from "../lib/cybertruck";

describe("electric rides are pointed to the chargers", () => {
  it("never tells a Tesla to fuel up at a pump", () => {
    for (const type of ["cybertruck", "teslas", "teslax", "teslay", "tesla", "kingofsea"]) {
      for (const stop of ["pump", "charger"] as const) {
        const hint = parkedAtStopHint(stop, type);
        expect(hint).toMatch(/Charge|charger/);
        expect(hint).not.toMatch(/Fuel at the pump/);
      }
      expect(fuelBlocker("vehicle", type, "charger", 40, 1000)).toMatch(/Charge at the charger/);
    }
  });
  it("still sends gas rides to the pump", () => {
    expect(parkedAtStopHint("pump", "truck")).toMatch(/Fuel at the pump/);
  });
});

describe("Cybertruck vault toggle", () => {
  it("opens and closes with one button", () => {
    useVault.setState({ open: false });
    expect(vaultLabel(useVault.getState().open)).toMatch(/Open vault/);
    toggleVault();
    expect(useVault.getState().open).toBe(true);
    expect(vaultLabel(true)).toMatch(/Close vault/);
    toggleVault();
    expect(useVault.getState().open).toBe(false);
  });
});
