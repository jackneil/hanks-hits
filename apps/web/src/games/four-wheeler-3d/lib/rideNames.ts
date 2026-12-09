import { OFFERS } from "./catalog";
import { brandFor, brandName } from "./brands";
import { militarySpec } from "./armyCatalog";

/**
 * Friendly names for rides, for every list a kid reads: "Can-Am Maverick X3",
 * "Ford F-250 Super Duty #2". Never the save ids ("starter-utv-0", "vehicle-1").
 */
const special: Record<string, string> = {
  heli: "Helicopter",
  plane: "Plane",
};

/** The shop name for a ride type, or a tidy version of the type. */
export function rideLabel(type: string): string {
  return (
    // The real make and model first: "Ford F-250 Super Duty" (lib/brands.ts).
    brandName(type) ??
    special[type] ??
    // Army rides by their army name: "Army Jeep (Humvee)", not "Army-humvee".
    militarySpec(type)?.label ??
    OFFERS.find(
      (o) => o.key === type && ["vehicle", "trailer", "plow"].includes(o.kind),
    )?.label ??
    type.charAt(0).toUpperCase() + type.slice(1)
  );
}

/** One parked ride's name: a Farm Equipment store model goes by its own. */
export function rideLabelFor(v: { type: string; model?: string }): string {
  return rideLabel(v.model && brandName(v.model) ? v.model : v.type);
}

/** id -> name, with "#2", "#3" when you own more than one of a kind. */
export function rideNames(
  fleet: Record<string, { id: string; type: string; model?: string }>,
): Record<string, string> {
  const rides = Object.values(fleet);
  // A Farm Equipment store model goes by its own name ("Fendt 724 Vario").
  const kind = (v: { type: string; model?: string }) =>
    v.model && brandName(v.model) ? v.model : v.type;
  const count: Record<string, number> = {};
  for (const v of rides) count[kind(v)] = (count[kind(v)] ?? 0) + 1;
  const seen: Record<string, number> = {};
  const names: Record<string, string> = {};
  for (const v of rides) {
    const k = kind(v);
    seen[k] = (seen[k] ?? 0) + 1;
    names[v.id] = count[k] > 1 ? `${rideLabel(k)} #${seen[k]}` : rideLabel(k);
  }
  return names;
}

/** Everyday words kids search for, beyond the brand and kind (lib/brands.ts). */
const NICKNAMES: Record<string, string> = {
  yacht: "yacht mega yacht superyacht boat ship",
  boat: "boat speed boat",
  pontoon: "boat party boat",
  jetski: "jet ski jetski boat",
  canoe: "boat paddle",
  sailboat: "boat sail",
  tugboat: "boat tug",
  minifishingboat: "boat fishing",
  fishingboat: "boat fishing",
  heli: "helicopter chopper",
  chopper: "helicopter",
  plane: "airplane aeroplane",
  biplane: "airplane plane",
  jet: "airplane plane private jet",
  airliner: "airplane plane jet airliner 737 big plane passenger",
};

/** What a store search looks through for a ride: name, make, model, kind, nicknames. */
export function rideSearchText(type: string): string {
  const b = brandFor(type);
  return [type, b?.name, b?.make, b?.model, b?.kind, special[type], NICKNAMES[type]]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

/** Does this text match what the kid typed? Spaces don't matter ("megayacht"). */
export function searchMatches(text: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const t = text.toLowerCase();
  return t.includes(q) || t.replace(/\s+/g, "").includes(q.replace(/\s+/g, ""));
}

/** The kind of ride in kid words ("Mega Yacht"), when its name doesn't say it already. */
export function rideKindSubtitle(type: string, label: string): string | undefined {
  const kind = brandFor(type)?.kind;
  return kind && !label.toLowerCase().includes(kind.toLowerCase()) ? kind : undefined;
}
