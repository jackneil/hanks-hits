/**
 * The Farm Equipment store's tabs and card facts (components/ui/ShopPanel.tsx).
 *
 * With a hundred-plus FS25 machines the store needs tabs (Tractors,
 * Harvesters, Crop Trailers...) and search. Search always looks through the
 * WHOLE store, so a kid typing "fendt" never has to guess the tab first.
 * Pure, so the tests pin it.
 */
import type { StoreOffer } from "./catalog";
import { farmCategory, farmMachine, FARM_CATEGORIES, FARM_GROUPS, type FarmGroupId } from "./farmModels";
import { implementSpec } from "./implements";
import { searchMatches } from "./rideNames";

export type FarmTab = FarmGroupId | "all";

/** Tabs that have something in them, with how many things each sells. */
export function farmTabs(offers: readonly StoreOffer[]) {
  return FARM_GROUPS.map((g) => ({
    ...g,
    count: offers.filter((o) => farmCategory(o.category)?.group === g.id).length,
  })).filter((g) => g.count > 0);
}

const CATEGORY_ORDER = new Map(FARM_CATEGORIES.map((c, i) => [c.id, i]));

/**
 * What one tab shows. A search looks through every tab. Inside a tab the
 * cards run by category (small tractors before large), then by price.
 */
export function farmTabOffers(
  offers: readonly StoreOffer[],
  tab: FarmTab,
  query: string,
  searchText: (o: StoreOffer) => string = (o) => o.label,
): StoreOffer[] {
  const searching = query.trim().length > 0;
  const shown = offers.filter((o) =>
    searching
      ? searchMatches(
          `${searchText(o)} ${farmCategory(o.category)?.label ?? ""} ${farmCategory(o.category)?.words ?? ""}`,
          query,
        )
      : tab === "all" || farmCategory(o.category)?.group === tab,
  );
  if (tab === "all" && !searching) return shown;
  return shown
    .map((o, i) => ({ o, i }))
    .sort(
      (a, b) =>
        (CATEGORY_ORDER.get(a.o.category!) ?? 99) - (CATEGORY_ORDER.get(b.o.category!) ?? 99) ||
        a.o.price - b.o.price ||
        a.i - b.i,
    )
    .map(({ o }) => o);
}

/** One short line of facts for a farm card: size, what it holds, how strong. */
export function farmOfferFacts(o: StoreOffer): string | undefined {
  const cat = farmCategory(o.category)?.label;
  const m = farmMachine(o.model);
  if (m) {
    const tank = m.tank ? ` · ${m.tank.toLocaleString("en-US")} L tank` : "";
    return `${cat} · ${m.hp} hp${tank}`;
  }
  const spec = o.kind === "trailer" ? implementSpec(o.key) : undefined;
  if (spec) {
    if (spec.work === "haul" && spec.capacity)
      return `${cat} · holds ${spec.capacity.toLocaleString("en-US")} L of any crop`;
    if (spec.work === "spread") return cat;
    const hopper = spec.hopper ? ` · hopper ${Math.round(spec.hopper / 1000)} big bag${spec.hopper > 1000 ? "s" : ""}` : "";
    return `${cat} · works ${spec.workWidth} m wide${hopper}`;
  }
  return cat;
}
