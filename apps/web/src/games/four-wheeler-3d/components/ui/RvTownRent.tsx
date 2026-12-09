"use client";
/**
 * RV Town's Rent button with its day picker, and the "Your rentals" strip
 * with Extend buttons (lib/rvTown.ts does the money and the parking).
 */
import { useState } from "react";
import type { StoreOffer } from "../../lib/catalog";
import { extendRental, rentAtRvTown, rentalPrice } from "../../lib/rvTown";
import { RENT_DAYS, RV_TOWN_ITEMS, rentalCountdown, rentPerDay, rentTotal } from "../../lib/rvTownData";
import { transact } from "../../lib/transactions";
import { BuyButton } from "./BuyButton";
import { moneyBlock } from "../../lib/buyFeedback";
import { useFourWheeler3dStore } from "../../lib/store";

const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** "📅 Rent" opens a picker: how many days, the price a day and the total. */
export function RentButton({ offer, canShop }: { offer: StoreOffer; canShop: () => boolean }) {
  const [open, setOpen] = useState(false);
  const [days, setDays] = useState<number>(1);
  const cash = useFourWheeler3dStore((s) => s.progress.money);
  const perDay = rentPerDay(offer.price);
  const total = rentTotal(offer.price, days);
  if (!open)
    return (
      <button className="fw-rent-open" onClick={() => setOpen(true)}>
        📅 Rent ({money(perDay)} a day)
      </button>
    );
  return (
    <div className="fw-rent" role="group" aria-label={`Rent the ${offer.label}`}>
      <p>
        <strong>How many days?</strong>
      </p>
      <div className="fw-build-list">
        {RENT_DAYS.map((d) => (
          <button key={d} aria-pressed={days === d} onClick={() => setDays(d)} style={{ minWidth: 48, minHeight: 44 }}>
            {d} {d === 1 ? "day" : "days"}
          </button>
        ))}
      </div>
      <p>
        {money(perDay)} a day × {days} = <strong>{money(total)}</strong>
      </p>
      <BuyButton
        className="fw-primary"
        blocked={moneyBlock(cash, total)}
        onBuy={() => {
          if (!canShop()) return;
          const store = useFourWheeler3dStore.getState();
          if (transact((p) => rentAtRvTown(p, offer.id, days, store.progress.day))) setOpen(false);
        }}
      >
        {cash < total ? `Need ${money(total - cash)} more` : `🔑 Rent for ${days} ${days === 1 ? "day" : "days"}`}
      </BuyButton>
      <button onClick={() => setOpen(false)}>Never mind</button>
    </div>
  );
}

/** Your rentals, how long each one has left, and a button to keep it longer. */
export function RvRentalsStrip() {
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  const day = useFourWheeler3dStore((s) => s.progress.day);
  const cash = useFourWheeler3dStore((s) => s.progress.money);
  const rentals = Object.values(fleet).filter((v) => v.rentalUntilDay !== undefined);
  if (!rentals.length) return null;
  return (
    <section className="fw-rentals" aria-label="Your rentals">
      <h3>🔑 Your rentals</h3>
      {rentals.map((v) => {
        const label = RV_TOWN_ITEMS.find((i) => i.key === v.type)?.label ?? v.type;
        const left = (v.rentalUntilDay ?? day) - day;
        const price = rentalPrice(v.type);
        return (
          <p key={v.id}>
            {label}: back on the morning of day {v.rentalUntilDay}
            {rentalCountdown(left)}{" "}
            <BuyButton
              className="fw-primary"
              blocked={moneyBlock(cash, price)}
              style={{ minHeight: 44 }}
              onBuy={() => transact((p) => extendRental(p, v.id, 1))}
            >
              ➕ Extend 1 day ({money(price)})
            </BuyButton>
          </p>
        );
      })}
    </section>
  );
}
