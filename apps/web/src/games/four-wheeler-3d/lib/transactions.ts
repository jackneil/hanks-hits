import { useFourWheeler3dStore } from "./store";
import type { TransactionResult } from "./economy";
import { purchaseBannerText, showPurchaseBanner } from "./purchaseBanner";

/**
 * Evaluate against the latest balance, then apply one complete save update.
 * A purchase also puts up the big "🎉 You bought it!" banner at the top of
 * the screen (lib/purchaseBanner.ts), so it shows even over a store window.
 */
export function transact(
  action: (
    progress: ReturnType<typeof useFourWheeler3dStore.getState>["progress"],
  ) => TransactionResult,
): boolean {
  const store = useFourWheeler3dStore.getState();
  const before = store.progress;
  const result = action(before);
  if (result.ok) {
    store.updateProgress((p) => ({ ...p, ...result.patch }));
    const banner = purchaseBannerText(before, { ...before, ...result.patch }, result.message);
    if (banner) showPurchaseBanner(banner);
  }
  store.setHint(result.message);
  return result.ok;
}
