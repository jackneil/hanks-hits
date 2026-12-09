/**
 * Hank: the Roadster purchase is TWO separate steps.
 *   1. "⚡ Which Tesla Roadster?": exactly three versions (Normal, Boat,
 *      Boat/Submarine) plus No thanks. Nothing is charged.
 *   2. "🔋 Do you want the long-lasting battery or the regular battery?" with
 *      the picked version's prices, ⬅️ Back and No thanks.
 * King of the Sea goes straight to step 2. Every buy path opens this card.
 */
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { RoadsterBatteryCard, routeTeslaPurchase, useBatteryChoice } from "../components/ui/RoadsterBatteryCard";
import { useFourWheeler3dStore, defaultProgress } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { createAdventureProgress } from "../lib/adventureTypes";
import { KING_OFFER } from "../lib/seaCar";
import { ROADSTER_OFFER } from "../lib/roadsterBattery";

const AT = { x: -420, y: 0, z: 20 };
const MONEY = 5_000_000;

function open(offer: string, channel: "store" | "delivery" = "store") {
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), money: MONEY, adventure: createAdventureProgress() },
  });
  act(() => useAdventureSession.setState({ panel: "shop" as never }));
  render(<RoadsterBatteryCard />);
  act(() => void routeTeslaPurchase(offer, channel, AT));
}
const money = () => useFourWheeler3dStore.getState().progress.money;
const buttons = () => screen.getAllByRole("button").map((b) => b.textContent ?? "");

afterEach(() => {
  cleanup();
  useBatteryChoice.setState({ at: null, onDone: null, channel: "store", version: null });
  useAdventureSession.setState({ panel: null });
});

describe("the Roadster asks in two steps", () => {
  it("step 1 shows exactly the three versions and charges nothing", () => {
    open(ROADSTER_OFFER);
    expect(screen.getByRole("heading", { name: /Which Tesla Roadster\?/ })).toBeTruthy();
    const versions = document.querySelectorAll("[data-version]");
    expect([...versions].map((b) => b.textContent)).toEqual([
      "⚡ Normal · $150,000",
      "\u{1F6A4} Boat · $340,000",
      "\u{1FAE7} Boat/Submarine · $450,000",
    ]);
    expect(buttons()).toContain("No thanks");
    // No battery buttons yet.
    expect(document.querySelectorAll("[data-battery]").length).toBe(0);
    fireEvent.click(versions[2]);
    expect(money()).toBe(MONEY);
  });

  it("step 2 asks the battery with the picked version's prices, and Back works", () => {
    open(ROADSTER_OFFER);
    fireEvent.click(document.querySelector('[data-version="boat"]')!);
    expect(screen.getByRole("heading", { name: /Do you want the long-lasting battery or the regular battery\?/ })).toBeTruthy();
    expect([...document.querySelectorAll("[data-battery]")].map((b) => b.textContent)).toEqual([
      "\u{1F50B} Regular battery · $340,000",
      "\u{1F50B}\u{1F50B} Long-lasting battery · $390,000",
    ]);
    expect(document.querySelectorAll("[data-version]").length).toBe(0);
    expect(money()).toBe(MONEY);
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(document.querySelectorAll("[data-version]").length).toBe(3);
    fireEvent.click(document.querySelector('[data-version="sub"]')!);
    expect(document.querySelector('[data-battery="long"]')!.textContent).toBe("\u{1F50B}\u{1F50B} Long-lasting battery · $500,000");
  });

  it("only step 2 charges, the picked version and battery", () => {
    open(ROADSTER_OFFER);
    fireEvent.click(document.querySelector('[data-version="sub"]')!);
    fireEvent.click(document.querySelector('[data-battery="long"]')!);
    expect(money()).toBe(MONEY - 500_000);
    expect(useBatteryChoice.getState().at).toBeNull();
  });

  it("a phone order shows the delivery note on both steps", () => {
    open(ROADSTER_OFFER, "delivery");
    expect(screen.getByText("\u{1F69A} It will be delivered to you!")).toBeTruthy();
    fireEvent.click(document.querySelector('[data-version="normal"]')!);
    expect(screen.getByText("\u{1F69A} It will be delivered to you!")).toBeTruthy();
    fireEvent.click(document.querySelector('[data-battery="regular"]')!);
    expect(money()).toBe(MONEY - 150_000);
    expect(useFourWheeler3dStore.getState().progress.adventure.delivery?.offerId).toBe(ROADSTER_OFFER);
  });
});

describe("King of the Sea goes straight to the battery", () => {
  it("shows $430,000 / $480,000 and no versions or Back", () => {
    open(KING_OFFER);
    expect(document.querySelectorAll("[data-version]").length).toBe(0);
    expect([...document.querySelectorAll("[data-battery]")].map((b) => b.textContent)).toEqual([
      "\u{1F50B} Regular battery · $430,000",
      "\u{1F50B}\u{1F50B} Long-lasting battery · $480,000",
    ]);
    expect(screen.queryByRole("button", { name: /Back/ })).toBeNull();
  });
});
