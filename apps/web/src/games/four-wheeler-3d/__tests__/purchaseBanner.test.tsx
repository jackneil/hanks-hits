/**
 * Hank: he bought the jet and never saw that it worked. Every purchase now
 * puts up a big "🎉 You bought it!" banner at the top of the screen, over any
 * open store window, saying what it was and where it is waiting. Not enough
 * money still says "You need $X more! 💵" and puts up no banner.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { transact } from "../lib/transactions";
import { buyArmyItem } from "../lib/armyEconomy";
import {
  buyDisplayVehicle,
  buyOffer,
  orderDelivery,
  sellVehicle,
  type EconomyProgress,
} from "../lib/economy";
import { buyAtRvTown } from "../lib/rvTown";
import { propertyCommerce } from "../lib/property";
import { STORE_CATALOGS } from "../lib/catalog";
import { createAdventureProgress } from "../lib/adventureTypes";
import { defaultProgress, useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { LANDMARKS, LAND_PLOTS } from "../lib/landmarks";
import { STORE_DISPLAYS, displayPickupSpot, displayPrice } from "../lib/storeDisplays";
import { BANNER_MS, purchaseBannerText, usePurchaseBanner } from "../lib/purchaseBanner";
import { PurchaseBanner } from "../components/hud/PurchaseBanner";
import { HintToast } from "../components/hud/HintToast";
import { ShopPanel } from "../components/ui/ShopPanel";

const STORE_AT = { x: LANDMARKS.flyStore.x, y: 2, z: LANDMARKS.flyStore.z };

function start(money: number) {
  useFourWheeler3dStore.setState({
    progress: { ...structuredClone(defaultProgress), money, adventure: createAdventureProgress() },
    hasStarted: true,
    isPaused: false,
    mode: "foot",
    hint: null,
  });
  useAdventureSession.getState().reset();
  useAdventureSession.setState({ playerSnapshot: { ...STORE_AT, heading: 0, speed: 0 } });
  usePurchaseBanner.setState({ text: null, id: 0 });
}
const banner = () => usePurchaseBanner.getState().text;
const progress = (): EconomyProgress => useFourWheeler3dStore.getState().progress;

beforeEach(() => start(50_000_000));
afterEach(() => cleanup());

describe("every purchase puts up the banner", () => {
  it("the G700 at the Flying Stuff counter: name, and where it is parked", () => {
    expect(transact((p) => buyOffer(p, "flyStore:jet", STORE_AT))).toBe(true);
    expect(banner()).toBe("🎉 You bought the Gulfstream G700 Jet! It's parked at the airport, south of the runway.");
  });

  it("the 737 too", () => {
    transact((p) => buyOffer(p, "flyStore:airliner", STORE_AT));
    expect(banner()).toMatch(/^🎉 You bought the Boeing 737-800 Airliner! It's parked at the airport/);
  });

  it("a small plane or a truck waits out front of the store", () => {
    transact((p) => buyOffer(p, "flyStore:plane", STORE_AT));
    expect(banner()).toMatch(/^🎉 You bought the Cessna 172 Skyhawk! It's parked out front of the store\.$/);
  });

  it("the Aircraft Package says where the planes and helicopters are", () => {
    transact((p) => buyOffer(p, "anyStore:aircraft", STORE_AT));
    expect(banner()).toMatch(/Aircraft Package!.*airport runway.*helipad/);
  });

  it("a phone (delivery) order says the plane is bringing it", () => {
    transact((p) => orderDelivery(p, "flyStore:jet"));
    expect(banner()).toBe("🎉 You bought the Gulfstream G700 Jet! Your delivery plane is bringing it to you.");
  });

  it("gear, the train and the rocket", () => {
    transact((p) => buyOffer(p, "huntStore:camo", STORE_AT));
    expect(banner()).toMatch(/^🎉 You bought the /);
    transact((p) => buyOffer(p, "anyStore:train", STORE_AT));
    expect(banner()).toMatch(/^🎉 /);
    transact((p) => buyOffer(p, "flyStore:rocket", STORE_AT));
    expect(banner()).toMatch(/^🎉 /);
  });

  it("the Army Base, RV Town and the land office", () => {
    transact((p) => buyArmyItem(p, "mil:army-tank"));
    expect(banner()).toMatch(/^🎉 You bought the /);
    transact((p) => buyAtRvTown(p, STORE_CATALOGS.rvTown[0].id));
    expect(banner()).toMatch(/^🎉 You bought the /);
    const plot = LAND_PLOTS[0];
    transact((p) => propertyCommerce(p, plot.id, "buy", { ...plot, y: 0 }, "foot"));
    expect(banner()).toBe("🎉 You bought this land! It's all yours.");
  });

  it("a showroom ride off the shelf", () => {
    const spot = STORE_DISPLAYS.find((s) => s.item.kind === "vehicle")!;
    if (spot.item.kind !== "vehicle") throw new Error("expected a vehicle");
    const before = progress();
    const r = buyDisplayVehicle(
      before,
      { type: spot.item.type, paint: spot.item.paint, parts: spot.item.parts, price: displayPrice(spot.item) },
      displayPickupSpot(spot.storeId)!,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(purchaseBannerText(before, { ...before, ...r.patch }, r.message)).toMatch(/^🎉 You bought the .+! It's parked out front of the store\.$/);
  });

  it("selling is not a purchase: no banner", () => {
    transact((p) => buyOffer(p, "flyStore:plane", STORE_AT));
    usePurchaseBanner.setState({ text: null });
    const plane = Object.values(progress().adventure.fleet).find((v) => v.type === "plane" && !v.id.startsWith("starter"))!;
    transact((p) => sellVehicle(p, plane.id));
    expect(banner()).toBeNull();
  });
});

describe("not enough money", () => {
  it("says how much more, and puts up no banner", () => {
    start(20_000);
    expect(transact((p) => buyOffer(p, "flyStore:jet", STORE_AT))).toBe(false);
    expect(banner()).toBeNull();
    render(<ShopPanel storeId="flyStore" />);
    const card = screen.getAllByRole("heading", { level: 3 }).find((h) => /G700/.test(h.textContent ?? ""))!.closest("article")!;
    fireEvent.click(card.querySelector("button.fw-primary")!);
    expect(useFourWheeler3dStore.getState().hint).toBe("You need $180,000 more! 💵");
    expect(banner()).toBeNull();
  });
});

describe("the banner on screen", () => {
  it("shows at the top, under the site's bars and over a store window, then goes away", () => {
    useAdventureSession.setState({ panel: "shop" as never });
    render(
      <>
        <HintToast />
        <PurchaseBanner />
      </>,
    );
    render(<ShopPanel storeId="flyStore" />);
    const card = screen.getAllByRole("heading", { level: 3 }).find((h) => /G700/.test(h.textContent ?? ""))!.closest("article")!;
    fireEvent.click(card.querySelector("button.fw-primary")!);
    const el = screen.getByTestId("purchase-banner");
    expect(el.textContent).toMatch(/You bought the Gulfstream G700 Jet/);
    expect(el.style.top).toMatch(/--shell-bar-h/);
    // Above the store window (.fw-ui is z-index 46), at the game tier's top level.
    expect(Number(el.style.zIndex)).toBeGreaterThan(46);
    // The small toast doesn't echo it underneath.
    expect(screen.getAllByRole("status").filter((s) => /Bought/.test(s.textContent ?? ""))).toHaveLength(0);
    act(() => {
      usePurchaseBanner.setState({ text: null });
    });
    expect(el.textContent).toBe("");
    expect(BANNER_MS).toBeGreaterThanOrEqual(3000);
    expect(BANNER_MS).toBeLessThanOrEqual(4000);
  });
});
