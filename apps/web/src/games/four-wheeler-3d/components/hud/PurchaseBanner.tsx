"use client";

/**
 * The big "🎉 You bought it!" banner (lib/purchaseBanner.ts).
 *
 * It sits at the top of the screen, just under the site's header and its
 * Share gameplay / Leaderboard bar (--shell-header-h, --shell-bar-h), above
 * every store window, so a kid sees the purchase worked even with the shop
 * still open. Big, bold, and up for about four seconds.
 */
import { useEffect } from "react";
import { BANNER_MS, clearPurchaseBanner, usePurchaseBanner } from "../../lib/purchaseBanner";

export function PurchaseBanner() {
  const text = usePurchaseBanner((s) => s.text);
  const id = usePurchaseBanner((s) => s.id);
  // Each new purchase starts the clock again.
  useEffect(() => {
    if (!text) return;
    const timer = window.setTimeout(clearPurchaseBanner, BANNER_MS);
    return () => window.clearTimeout(timer);
  }, [text, id]);
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="purchase-banner"
      className="pointer-events-none fixed inset-x-0 flex justify-center px-3"
      style={{ top: "calc(var(--shell-header-h, 48px) + var(--shell-bar-h, 0px) + 8px)", zIndex: 60 }}
    >
      {text && (
        <p
          key={id}
          className="fw-purchase-banner max-w-xl rounded-2xl border-2 border-amber-200 bg-emerald-600 px-5 py-3 text-center text-lg font-extrabold leading-snug text-white shadow-2xl sm:text-xl"
        >
          {text}
        </p>
      )}
    </div>
  );
}

export default PurchaseBanner;
