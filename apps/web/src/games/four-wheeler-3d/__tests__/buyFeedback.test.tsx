/**
 * Hank: "When I try to buy the jet, it will not let me buy it. I just keep
 * clicking the buy button, and it doesn't work."
 *
 * Root cause, two silent paths:
 *  1. Short of money, the Buy button was `disabled`: it kept the bright gold
 *     Buy look, and a disabled button swallows the tap, so nothing happened
 *     and nothing was said. (A new guest has $20,000; the G700 is $200,000.)
 *  2. With a store window open, the game's message toast moved up to 60 px
 *     from the top of the screen, under the site's own Share gameplay /
 *     Leaderboard bar (fixed, z-index 1000, 48 to 92 px). So every answer a
 *     store gave ("You need...", "no room", "already own it", "visit the
 *     store", even "Bought!") was hidden behind it.
 *
 * Now a button that can't buy looks greyed out, still takes the tap, and
 * says why; and the toast sits below the site's bars.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ShopPanel } from "../components/ui/ShopPanel";
import { HintToast } from "../components/hud/HintToast";
import { createAdventureProgress } from "../lib/adventureTypes";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { LANDMARKS } from "../lib/landmarks";
import { MAX_FLEET_VEHICLES } from "../lib/adventureSchema";
import { cantBuyReason } from "../lib/buyFeedback";

function start(money: number) {
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), money, adventure: createAdventureProgress() },
    hasStarted: true,
    isPaused: false,
    mode: "foot",
    hint: null,
  });
  useAdventureSession.getState().reset();
  useAdventureSession.setState({
    playerSnapshot: { x: LANDMARKS.flyStore.x, y: 2, z: LANDMARKS.flyStore.z, heading: 0, speed: 0 },
  });
}

/** The Buy button on one product card. */
function buyButton(name: RegExp) {
  const card = screen.getAllByRole("heading", { level: 3 }).find((h) => name.test(h.textContent ?? ""))!.closest("article")!;
  return card.querySelector("button.fw-primary") as HTMLButtonElement;
}

beforeEach(() => start(20_000));
afterEach(() => cleanup());

describe("a Buy button that can't buy says why", () => {
  it.each([false, true])("short of money (phone order: %s): greyed out, takes the tap, says how much more", (delivery) => {
    render(<ShopPanel storeId="flyStore" delivery={delivery} />);
    const jet = buyButton(/G700/);
    expect(jet.textContent).toMatch(/Need \$180,000 more/);
    // Not `disabled` (that eats the tap), but marked and styled as can't-buy.
    expect(jet.disabled).toBe(false);
    expect(jet.getAttribute("aria-disabled")).toBe("true");
    expect(jet.className).toMatch(/fw-cant-buy/);
    fireEvent.click(jet);
    expect(useFourWheeler3dStore.getState().hint).toBe("You need $180,000 more! 💵");
    // Nothing was bought, no money moved.
    expect(useFourWheeler3dStore.getState().progress.money).toBe(20_000);
    expect(Object.values(useFourWheeler3dStore.getState().progress.adventure.fleet).some((v) => v.type === "jet")).toBe(false);
  });

  it("with the money, buys the G700 at the counter and says so", () => {
    start(5_000_000);
    render(<ShopPanel storeId="flyStore" />);
    const jet = buyButton(/G700/);
    expect(jet.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(jet);
    const p = useFourWheeler3dStore.getState().progress;
    expect(Object.values(p.adventure.fleet).some((v) => v.type === "jet")).toBe(true);
    expect(p.money).toBe(4_800_000);
    expect(useFourWheeler3dStore.getState().hint).toMatch(/Bought Gulfstream G700 Jet/);
  });

  it("with a delivery already flying, says to wait instead of doing nothing", () => {
    start(5_000_000);
    useFourWheeler3dStore.setState((s) => ({
      progress: {
        ...s.progress,
        adventure: { ...s.progress.adventure, delivery: { offerId: "flyStore:plane", remainingSeconds: 30 } as never },
      },
    }));
    render(<ShopPanel storeId="flyStore" delivery />);
    const jet = buyButton(/G700/);
    expect(jet.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(jet);
    expect(useFourWheeler3dStore.getState().hint).toMatch(/delivery plane/i);
  });

  it("a full garage says so before you even tap", () => {
    start(5_000_000);
    const a = useFourWheeler3dStore.getState().progress.adventure;
    const base = a.fleet[a.activeVehicleId!];
    const fleet = { ...a.fleet };
    for (let i = 0; Object.keys(fleet).length < MAX_FLEET_VEHICLES; i++) fleet[`extra-${i}`] = { ...base, id: `extra-${i}` };
    const progress = { ...useFourWheeler3dStore.getState().progress, adventure: { ...a, fleet } };
    expect(cantBuyReason(progress, "flyStore:jet", false)?.message).toMatch(/Sell a ride first/);
    expect(cantBuyReason(progress, "flyStore:jet", false)?.label).toMatch(/Garage full/);
  });

  it("already owning a one-of-a-kind thing says so", () => {
    start(5_000_000);
    const p = useFourWheeler3dStore.getState().progress;
    const owned = { ...p, adventure: { ...p.adventure, rocketOwned: true } };
    expect(cantBuyReason(owned, "flyStore:rocket", false)?.message).toMatch(/already own/i);
    expect(cantBuyReason(owned, "flyStore:rocket", false)?.label).toMatch(/Owned/);
    expect(cantBuyReason(p, "flyStore:jet", false)).toBeNull();
  });
});

describe("the store's answer is never hidden", () => {
  it("sits below the site's header and Share gameplay bar while a store is open", () => {
    useAdventureSession.setState({ panel: "shop" as never });
    render(<HintToast />);
    const top = (screen.getByRole("status") as HTMLElement).style.top;
    expect(top).toMatch(/--shell-header-h/);
    expect(top).toMatch(/--shell-bar-h/);
  });
});
