"use client";
import { rideNames } from "../../lib/rideNames";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import {
  sellChainsaw,
  sellLogs,
  sellMilk,
  sellVehicle,
} from "../../lib/economy";
import { sellBoxItems, type SellItem } from "../../lib/lumber";
import { LANDMARKS } from "../../lib/landmarks";
import { distanceTo } from "../../lib/destinations";
import { transact } from "../../lib/transactions";
import { dollars } from "./ShopPanel";

export function SellPanel() {
  const p = useFourWheeler3dStore((s) => s.progress),
    s = useAdventureSession();
  const names = rideNames(p.adventure.fleet);
  const current = p.adventure.fleet[p.adventure.activeVehicleId ?? ""];
  const nearby = Object.values(p.adventure.fleet)
    .filter((v) => distanceTo(v.position, LANDMARKS.sellBox) < 15)
    .map((v) => v.id);
  const items = sellBoxItems(p.adventure, nearby);
  const here = () =>
    distanceTo(
      useAdventureSession.getState().playerSnapshot,
      LANDMARKS.sellBox,
    ) < 12;
  const sell = (item: SellItem) => {
    if (!here()) return;
    if (item.kind === "logs") transact((prev) => sellLogs(prev, item.from!));
    else if (item.kind === "chainsaw") transact(sellChainsaw);
    else if (
      transact((prev) => sellVehicle(prev, item.vehicleId!)) &&
      item.vehicleId === current?.id
    ) {
      // You just sold the ride you were sitting on, so hop off beside the box.
      const store = useFourWheeler3dStore.getState();
      store.setMode("foot");
      s.relocate(
        { ...s.playerSnapshot, x: s.playerSnapshot.x + 2 },
        s.playerSnapshot.heading,
      );
    }
  };
  return (
    <>
      <p className="fw-muted">
        Walk up and sell what you are holding, what you are driving, and what is
        on your trailer. Each sale is paid once.
      </p>
      <div className="fw-build-list">
        <button
          onClick={() => {
            if (here()) s.requestAction("hunt:sell");
          }}
        >
          Sell hunting haul
        </button>
        <button
          disabled={!p.adventure.bucket?.fill}
          onClick={() => {
            if (here()) transact(sellMilk);
          }}
        >
          Sell milk · {dollars(200 * (p.adventure.bucket?.fill ?? 0))}
        </button>
      </div>
      <h3>Your stuff</h3>
      {items.length === 0 && (
        <p className="fw-muted">
          Nothing to sell right now. Drive something over, or bring some logs!
        </p>
      )}
      <div className="fw-build-list">
        {items.map((item) => (
          <button key={item.id} onClick={() => sell(item)}>
            {item.label} · {dollars(item.price)}
            {item.vehicleId && <small>{names[item.vehicleId]}</small>}
          </button>
        ))}
      </div>
    </>
  );
}
