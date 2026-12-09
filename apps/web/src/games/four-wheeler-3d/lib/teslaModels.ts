/**
 * Tesla Model S, Model X and Model Y. Hank first: "Add the Model X, the
 * Model Y, and the Model S". Then: "Actually, just make every single Tesla
 * look the same, but they all have different speeds and do different
 * things." So all three wear the Roadster's body (components/models/
 * TeslaModel.tsx) in their own factory paint, and each keeps its real
 * numbers (tesla.com and published spec sheets, looked up Dec 2026):
 *
 *   model            0-60    top      range    seats  what it's best at
 *   Model S Plaid    1.99 s  200 mph  368-410  5      the fastest sedan launch
 *   Model X Plaid    2.5 s   163 mph  335      7      the family hauler: tows the most
 *   Model Y          4.6 s   125 mph  327-357  5      cheapest, and goes far on a charge
 *
 * Only the Roadster has thrusters, fans and flying (lib/teslaRoadster.ts).
 */

export type TeslaModelId = "teslas" | "teslax" | "teslay";
export const TESLA_MODEL_IDS: readonly TeslaModelId[] = ["teslas", "teslax", "teslay"];

export const isTeslaModel = (id: string): id is TeslaModelId =>
  (TESLA_MODEL_IDS as readonly string[]).includes(id);

export type TeslaSpecs = {
  name: string;
  price: number;
  zeroToSixty: number;
  topSpeedMph: number;
  rangeMiles: number;
  seats: number;
  /** Real towing rating, in pounds. */
  towLbs: number;
};

export const TESLA_SPECS: Record<TeslaModelId, TeslaSpecs> = {
  teslas: { name: "Tesla Model S", price: 90_000, zeroToSixty: 1.99, topSpeedMph: 200, rangeMiles: 410, seats: 5, towLbs: 0 },
  teslax: { name: "Tesla Model X", price: 100_000, zeroToSixty: 2.5, topSpeedMph: 163, rangeMiles: 335, seats: 7, towLbs: 5000 },
  teslay: { name: "Tesla Model Y", price: 50_000, zeroToSixty: 4.6, topSpeedMph: 125, rangeMiles: 357, seats: 5, towLbs: 3500 },
};

/** The info card in the dealership viewer, in kid words. */
export const TESLA_CARDS: Record<TeslaModelId, { title: string; facts: string[] }> = {
  teslas: {
    title: "Tesla Model S Plaid: the real numbers",
    facts: [
      "\u{1F3C1} 0 to 60 mph in 1.99 seconds: the quickest sedan Tesla makes!",
      "\u{1F4A8} Top speed: 200 mph.",
      "\u{1F50B} About 410 miles on one charge (368 for the Plaid).",
      "\u{1F579}️ Inside: a yoke steering wheel and a big wide touchscreen.",
      "\u{1F3A8} In your game it wears the Roadster's body in Pearl White.",
    ],
  },
  teslax: {
    title: "Tesla Model X Plaid: the real numbers",
    facts: [
      "\u{1F985} The real one has falcon-wing back doors that open UP like wings!",
      "\u{1F3C1} 0 to 60 mph in 2.5 seconds, top speed 163 mph.",
      "\u{1F468}‍\u{1F469}‍\u{1F467}‍\u{1F466} 7 seats, and it tows 5,000 pounds: hook up any trailer!",
      "\u{1F50B} About 335 miles on one charge.",
      "\u{1F3A8} In your game it wears the Roadster's body in Deep Blue.",
    ],
  },
  teslay: {
    title: "Tesla Model Y: the real numbers",
    facts: [
      "\u{1F3C1} 0 to 60 mph in 4.6 seconds (the Performance one does 3.5).",
      "\u{1F50B} Up to about 357 miles on one charge.",
      "\u{1F3C6} One of the best-selling cars in the whole world, and the cheapest Tesla here!",
      "\u{1F69A} It tows 3,500 pounds too.",
      "\u{1F3A8} In your game it wears the Roadster's body in Ultra Red.",
    ],
  },
};
