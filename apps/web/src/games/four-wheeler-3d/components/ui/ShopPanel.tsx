"use client";
import { routeTeslaPurchase } from "./RoadsterBatteryCard";
import { rideKindSubtitle, rideNames, rideSearchText, searchMatches } from "../../lib/rideNames";
import { VehiclePreview } from "./VehiclePreview";
import { offerEmoji } from "../../lib/offerEmoji";
import { type ViewerPreset, VehicleViewer } from "./VehicleViewer";
import { displaySpeedMph } from "../../lib/displaySpeed";
import { useState } from "react";
import {
  AMAZON_STORES,
  PAINT_COLORS,
  STORE_CATALOGS,
  STORE_LABELS,
  type StoreId,
  type StoreOffer,
} from "../../lib/catalog";
import { baitStock, baitStockLabel, ROD_KEYS } from "../../lib/fishing";
import {
  buyOffer,
  buyVehiclePart,
  customizeVehicle,
  orderDelivery,
  repairVehicle,
  repaintVehicle,
  sellVehicle,
} from "../../lib/economy";
import { conditionPercent, repairCost, repaintCost } from "../../lib/condition";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { defaultPaintFor } from "../../lib/paint";
import {
  fittedInSlot,
  hasPart,
  partPrice,
  customShopParts,
  mudShopParts,
  type MudShelf,
  type Part,
  type PartSection,
} from "../../lib/parts";
import { canClimbHill, mudRating } from "../../lib/mudRig";
import { MudPreview } from "./MudPreview";
import { transact } from "../../lib/transactions";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { DESTINATIONS, distanceTo } from "../../lib/destinations";
import { announceAircraft, noMoneyHint } from "../AdventureRuntime";
import { BuyButton } from "./BuyButton";
import { cantBuyReason, moneyBlock, needMoreLabel } from "../../lib/buyFeedback";
import { AskQuestionButton } from "./HelpGuide";
import { displayPickupSpot } from "../../lib/storeDisplays";
import { buyAtRvTown } from "../../lib/rvTown";
import { RentButton, RvRentalsStrip } from "./RvTownRent";
import { farmOfferFacts, farmTabOffers, farmTabs, type FarmTab } from "../../lib/farmShop";
import { farmMachine } from "../../lib/farmModels";

export const dollars = (n: number) =>
  `$${Math.round(n).toLocaleString("en-US")}`;
export function ShopPanel({
  storeId,
  delivery = false,
}: {
  storeId?: string | null;
  delivery?: boolean;
}) {
  const [details, setDetails] = useState<string | null>(null);
  // The 3D viewer opens over the whole shop, so it keeps its own key.
  const [viewing, setViewing] = useState<string | null>(null);
  const [viewPreset, setViewPreset] = useState<ViewerPreset | undefined>();
  // "anyStore:tackle" opens the same store already showing the bait shelf.
  const [store, wanted] = (storeId ?? "").split(":");
  const [category, setCategory] = useState<StoreId>("anyStore"),
    [query, setQuery] = useState(""),
    [shelf, setShelf] = useState<"all" | "tackle">(
      wanted === "tackle" ? "tackle" : "all",
    ),
    // The Farm Equipment store's FS25 tabs (lib/farmShop.ts).
    [farmTab, setFarmTab] = useState<FarmTab>("tractors");
  const progress = useFourWheeler3dStore((s) => s.progress);
  const id = (
    store && Object.hasOwn(STORE_CATALOGS, store) ? store : category
  ) as StoreId;
  const isTackle = (o: StoreOffer) =>
    o.kind === "bait" || (o.kind === "gear" && ROD_KEYS.includes(o.key));
  const hasTackle = STORE_CATALOGS[id].some(isTackle);
  const isFarm = id === "farmDealer";
  // Rides also match their make, kind and everyday names ("mega yacht", "boat").
  const offerText = (o: StoreOffer) =>
    o.kind === "vehicle" ? `${o.label} ${rideSearchText(o.rideType ?? o.key)}` : o.label;
  const offers = (
    // The farm store is a big FS25 catalog: tabs, and a search through every tab.
    isFarm
      ? farmTabOffers(STORE_CATALOGS[id], farmTab, query, offerText)
      : STORE_CATALOGS[id].filter((o) => searchMatches(offerText(o), query))
  )
    .filter((o) => (shelf === "tackle" && hasTackle ? isTackle(o) : true))
    .slice()
    // Bait and tackle reads cheapest first so the kid can see what they afford.
    .sort((a, b) => (shelf === "tackle" ? a.price - b.price : 0));
  // Bait cards say what is already in the bag so nobody buys twice by mistake.
  const baitOwned = (key: string) => {
    const stock = baitStock(key, {
      inventory: progress.adventure.inventory,
      activeBait: progress.adventure.hunting.activeBait,
      rainbowBaitUses: progress.adventure.hunting.rainbowBaitUses,
    });
    const mine = progress.adventure.hunting.activeBait === key;
    if (stock <= 0) return "Not in your bait box yet";
    return `${mine ? "On your hook ✅ · " : "In your bait box · "}${baitStockLabel(stock)}`;
  };
  const purchase = (offerId: string) => {
    const session = useAdventureSession.getState(),
      destination = DESTINATIONS.find((d) => d.id === id);
    if (
      !delivery &&
      (!destination ||
        distanceTo(session.playerSnapshot, destination) > destination.radius)
    ) {
      useFourWheeler3dStore
        .getState()
        .setHint("Visit this store to buy here, or order from your phone.");
      return;
    }
    const offer = STORE_CATALOGS[id].find((o) => o.id === offerId);
    // RV Town parks what you buy in a free campsite (lib/rvTown.ts).
    if (!delivery && id === "rvTown") {
      if (!transact((p) => buyAtRvTown(p, offerId)) && offer) noMoneyHint(offer.price);
      return;
    }
    // A ride or a farm tool parks on free ground out front of the store (the
    // same spot a shelf purchase uses), not on top of the kid or by the pad.
    const parkAt =
      offer && ["vehicle", "trailer", "plow"].includes(offer.kind)
        ? displayPickupSpot(offer.storeId)
        : null;
    // The Roadster and King of the Sea always ask first (version, battery),
    // at the counter AND on the phone: the card buys or orders the answer.
    if (
      routeTeslaPurchase(
        offerId,
        delivery ? "delivery" : "store",
        parkAt ?? session.playerSnapshot,
        delivery ? () => session.openPanel(null) : undefined,
      )
    )
      return;
    const ok = transact((p) =>
      delivery
        ? orderDelivery(p, offerId)
        : buyOffer(p, offerId, parkAt ?? session.playerSnapshot),
    );
    if (!ok) {
      if (offer) noMoneyHint(offer.price);
      return;
    }
    // The package lands at the airport, not out front: say where, and how to fly.
    if (!delivery && offer?.kind === "aircraft-package") announceAircraft();
    else if (delivery) session.openPanel(null);
  };
  // At the counter? (RV Town's Rent button asks the same as Buy does.)
  const atStore = () => {
    const destination = DESTINATIONS.find((d) => d.id === id);
    const here =
      !!destination &&
      distanceTo(useAdventureSession.getState().playerSnapshot, destination) <= destination.radius;
    if (!here)
      useFourWheeler3dStore.getState().setHint("Visit this store to buy here, or order from your phone.");
    return here;
  };
  return (
    <div className="fw-shop">
      {!delivery && id === "rvTown" && <RvRentalsStrip />}
      {delivery && (
        <>
          <p className="fw-muted">
            Order from anywhere. Your delivery plane brings one order at a time.
          </p>
          <label>
            Department
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as StoreId)}
            >
              {AMAZON_STORES.map((id) => (
                <option key={id} value={id}>
                  {STORE_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <label className="fw-search">
        <span>Find a ride or item</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search this store"
        />
      </label>
      {isFarm && (
        <div className="fw-farm-tabs" role="group" aria-label="Farm store sections">
          {farmTabs(STORE_CATALOGS[id]).map((t) => (
            <button
              key={t.id}
              aria-pressed={!query.trim() && farmTab === t.id}
              onClick={() => {
                setFarmTab(t.id);
                setQuery("");
              }}
            >
              <span aria-hidden="true">{t.emoji}</span> {t.label}
              <small> {t.count}</small>
            </button>
          ))}
        </div>
      )}
      {hasTackle && (
        <div className="fw-build-list">
          <button
            aria-pressed={shelf === "all"}
            onClick={() => setShelf("all")}
          >
            🛒 Everything
          </button>
          <button
            aria-pressed={shelf === "tackle"}
            onClick={() => setShelf("tackle")}
          >
            🎣 Bait &amp; Tackle
          </button>
        </div>
      )}
      {progress.adventure.delivery && delivery && (
        <p role="status">
          Delivery arriving in{" "}
          {Math.ceil(progress.adventure.delivery.remainingSeconds)} seconds
        </p>
      )}
      {details && STORE_CATALOGS[id].find((o) => o.id === details) && (
        <VehiclePreview
          offer={rideOffer(STORE_CATALOGS[id].find((o) => o.id === details)!)}
          onClose={() => setDetails(null)}
        />
      )}
      <div className="fw-products">
        {offers.map((o) => (
          <article className="fw-product" key={o.id}>
            <div
              className={`fw-product-art fw-product-${o.kind}`}
              aria-hidden="true"
            >
              <span>
                {o.emoji ?? offerEmoji(o.kind, o.key)}
              </span>
              <small>{o.kind.replaceAll("-", " ")}</small>
            </div>
            <h3>
              {o.kind === "vehicle" && (
                // A dot of the color it arrives in, so no two cards look alike.
                <span
                  aria-hidden="true"
                  style={{
                    display: "inline-block",
                    width: 12,
                    height: 12,
                    marginRight: 6,
                    borderRadius: 4,
                    border: "1px solid #00000055",
                    verticalAlign: "middle",
                    background: o.color ?? defaultPaintFor(o.rideType ?? o.key),
                  }}
                />
              )}
              {o.label}
            </h3>
            {isFarm && farmOfferFacts(o) && (
              <p className="fw-muted fw-ride-kind">{farmOfferFacts(o)}</p>
            )}
            {!isFarm && o.kind === "vehicle" && rideKindSubtitle(o.rideType ?? o.key, o.label) && (
              <p className="fw-muted fw-ride-kind">{rideKindSubtitle(o.rideType ?? o.key, o.label)}</p>
            )}
            {o.blurb && <p className="fw-muted">{o.blurb}</p>}
            {o.kind === "bait" && <p>{baitOwned(o.key)}</p>}
            <p>
              {dollars(o.price)}
              {o.kind === "vehicle" && (
                <small> · {displaySpeedMph(o.rideType ?? o.key) + (farmMachine(o.model)?.speedBoost ?? 0)} mph</small>
              )}
            </p>
            {o.kind === "vehicle" && (
              <>
                <button
                  onClick={() => {
                    setViewing(o.rideType ?? o.key);
                    // A built ride shows with its parts on (Mudfest Mud Trucks).
                    setViewPreset(
                      o.parts
                        ? { parts: [...o.parts], paint: o.color, price: o.price }
                        : // A farm model shows in its own paint and price.
                          o.model
                          ? { paint: o.color, price: o.price, model: o.model }
                          : undefined,
                    );
                  }}
                >
                  👀 View
                </button>
                <button
                  onClick={() => setDetails(details === o.id ? null : o.id)}
                >
                  View details & model
                </button>
              </>
            )}
            {(() => {
              // Can't buy it right now? Say why on the button and on a tap.
              const why = cantBuyReason(progress, o.id, delivery);
              return (
                <BuyButton className="fw-primary" blocked={why?.message} onBuy={() => purchase(o.id)}>
                  {why ? why.label : delivery ? "Order delivery" : "Buy"}
                </BuyButton>
              );
            })()}
            {!delivery && o.storeId === "rvTown" && <RentButton offer={o} canShop={atStore} />}
            {progress.money < o.price && (
              <AskQuestionButton
                question="How do I make money?"
                label="❓ How do I get money?"
              />
            )}
          </article>
        ))}
      </div>
      {!offers.length && <p>No items match “{query}”. Try another name.</p>}
      {viewing && (
        <VehicleViewer
          startKey={viewing}
          preset={viewPreset}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}

/** A built ride's offer, keyed by its real ride type (for the 3D preview). */
const rideOffer = (o: StoreOffer): StoreOffer =>
  o.rideType ? { ...o, key: o.rideType } : o;

/** The shelves in the Customization shop, in build-it-up order. */
const SECTIONS: { key: PartSection; title: string; blurb: string }[] = [
  {
    key: "tires",
    title: "🛞 Tires",
    blurb: "One set at a time. Buying new tires takes the old ones off.",
  },
  {
    key: "suspension",
    title: "🔩 Suspension",
    blurb: "How tall your ride sits and how it soaks up bumps.",
  },
  {
    key: "engine",
    title: "⚙️ Engine",
    blurb: "What is under the hood. One motor at a time.",
  },
  {
    key: "winch",
    title: "🪝 Winch",
    blurb: "One winch per ride. Heavy-Duty pulls twice as hard; the 💪 Super Winch pulls anything.",
  },
  { key: "lights", title: "💡 Lights", blurb: "Light up the night." },
  {
    key: "looks",
    title: "✨ Looks",
    blurb: "Rims, tint, stripes, flames, glow and wings.",
  },
  {
    key: "gear",
    title: "🧰 Off-Road Gear",
    blurb: "Snorkel, winch, rack, bumper, stacks and horns.",
  },
];

/** One buyable part, with a big kid-sized button. */
function PartCard({
  part,
  on,
  money,
  onBuy,
}: {
  part: Part;
  on: boolean;
  money: number;
  onBuy: () => void;
}) {
  const price = partPrice(part);
  return (
    <article className="fw-product">
      <div className="fw-product-art" aria-hidden="true">
        <span>{part.emoji}</span>
        <small>part</small>
      </div>
      <h3>{part.label}</h3>
      <p>{part.blurb}</p>
      <BuyButton
        className="fw-primary"
        blocked={on ? "That part is already on your ride! ✅" : moneyBlock(money, price)}
        onBuy={onBuy}
      >
        {on
          ? "On your ride ✅"
          : money < price
            ? needMoreLabel(price - money)
            : price === 0
              ? "Put it back · free"
              : `Bolt it on · ${dollars(price)}`}
      </BuyButton>
    </article>
  );
}

/** Fix the dents and freshen the paint, FS style. Every action is one tap. */
function Workshop({
  vehicle,
  money,
}: {
  vehicle: FleetVehicle;
  money: number;
}) {
  const repair = repairCost(vehicle),
    repaint = repaintCost(vehicle);
  const label = (verb: string, cost: number, done: string) =>
    cost === 0
      ? done
      : money < cost
        ? `Need ${dollars(cost - money)} more`
        : `${verb} · ${dollars(cost)}`;
  return (
    <section aria-label="Workshop">
      <h4>🔧 Workshop</h4>
      <p className="fw-muted">
        Hard work makes a ride beat up and dusty. Fix it up here!
      </p>
      <p>
        💪 Condition: {conditionPercent(vehicle.damage)}% · 🎨 Paint:{" "}
        {conditionPercent(vehicle.wear)}% · ⏱️ Hours:{" "}
        {Math.floor(vehicle.hours).toLocaleString("en-US")}
      </p>
      <BuyButton
        className="fw-primary"
        style={{ minHeight: 56 }}
        blocked={repair === 0 ? "This ride runs like new already! ✅" : moneyBlock(money, repair)}
        onBuy={() => transact((p) => repairVehicle(p, vehicle.id))}
      >
        {label("🔧 Repair", repair, "Runs like new ✅")}
      </BuyButton>{" "}
      <BuyButton
        className="fw-primary"
        style={{ minHeight: 56 }}
        blocked={repaint === 0 ? "The paint is shiny already! ✅" : moneyBlock(money, repaint)}
        onBuy={() => transact((p) => repaintVehicle(p, vehicle.id))}
      >
        {label("🎨 Repaint", repaint, "Paint is shiny ✅")}
      </BuyButton>
      {repair === 0 && repaint === 0 && (
        <p className="fw-muted">
          This ride is like new! Come back after some hard work.
        </p>
      )}
    </section>
  );
}

/** The Mudfest Mud Shop's shelves, in build-it-up order. */
const MUD_SECTIONS: { key: MudShelf; title: string; blurb: string }[] = [
  { key: "size", title: "🛞 Big Tires", blurb: "From 33s all the way up to 66-inch monster truck tires. Bigger floats on the mud." },
  { key: "tread", title: "🟤 Tread", blurb: "Mud-terrain lugs or paddle scoops that throw the goo behind you." },
  { key: "lift", title: "🔩 Suspension Lift", blurb: "2 to 12 inches of lift, or monster truck long-travel shocks." },
  { key: "drive", title: "⚙️ Mud Drivetrain", blurb: "Locking diffs, portal axles and crawler gears for pulling power." },
  { key: "armor", title: "🛡️ Armor", blurb: "Skid plates, rock sliders, mud flaps and a bumper guard." },
  { key: "extras", title: "🧰 Mud Gear", blurb: "Snorkel, winches and a light bar for night mudding." },
];

export function GaragePanel({
  custom = false,
  mud = false,
}: {
  custom?: boolean;
  /** The Mudfest Mud Shop: mud parts only, with a live 3D preview. */
  mud?: boolean;
}) {
  const p = useFourWheeler3dStore((s) => s.progress),
    session = useAdventureSession();
  const names = rideNames(p.adventure.fleet);
  const [viewing, setViewing] = useState<string | null>(null);
  const [selected, setSelected] = useState(
    p.adventure.activeVehicleId ?? Object.keys(p.adventure.fleet)[0],
  );
  const vehicle = p.adventure.fleet[selected];
  // Parts are bolted onto the ride you picked, which starts as your current one.
  const fits = vehicle
    ? mud
      ? mudShopParts(vehicle.type)
      : customShopParts(vehicle.type)
    : [];
  const near = () => {
    const d = DESTINATIONS.find(
      (d) =>
        d.id === (mud ? "mudShop" : custom ? "customGarage" : "garage"),
    )!;
    return (
      distanceTo(useAdventureSession.getState().playerSnapshot, d) <= d.radius
    );
  };
  return (
    <div>
      <p className="fw-muted">
        {mud
          ? "Welcome to the Mudfest Mud Shop! Pick a ride and build it into a mud machine. Watch it change right here."
          : custom
          ? "Pick any ride to customize it, the one you are in or any other. Parts and paint go on right away."
          : "Every ride stays where you park it. Select a ride to locate it on GPS."}
      </p>
      <div className="fw-fleet-list">
        {Object.values(p.adventure.fleet).map((v) => (
          // Friendly names ("Side-by-Side #2"), never the save ids.
          <button
            className={v.id === selected ? "is-selected" : ""}
            key={v.id}
            onClick={() => setSelected(v.id)}
          >
            <span style={{ background: v.paint }} className="fw-paint-chip" />
            <span>
              {names[v.id]}
              <small>
                {v.id === p.adventure.activeVehicleId
                  ? "Current ride"
                  : `${Math.round(distanceTo(session.playerSnapshot, v.position))} m away`}
              </small>
            </span>
          </button>
        ))}
      </div>
      {vehicle && (
        <section className="fw-detail">
          <h3>{names[vehicle.id]}</h3>
          <button onClick={() => setViewing(vehicle.type)}>👀 View</button>
          <button
            onClick={() =>
              session.setWaypoint({
                id: vehicle.id,
                label: `Your ${vehicle.type}`,
                x: vehicle.position.x,
                z: vehicle.position.z,
              })
            }
          >
            Locate on GPS
          </button>
          {custom && (
            <>
              <h3>{mud ? "Mudfest Mud Shop" : "Customization Shop"}</h3>
              <p className="fw-muted">
                {mud
                  ? `Mud rating: ${Math.round(mudRating(vehicle) * 100)} out of 100. ${
                      canClimbHill(mudRating(vehicle))
                        ? "This ride can climb the Mudfest hill!"
                        : vehicle.type === "monster"
                          ? ""
                          : "Bigger tires and more lift get you closer to a monster truck."
                    }`
                  : "Make this ride yours. Everything here is yours to keep!"}
              </p>
              {mud && <MudPreview vehicle={vehicle} />}
              <Workshop vehicle={vehicle} money={p.money} />
              <h4>🎨 Paint</h4>
              <div className="fw-swatches">
                {PAINT_COLORS.map((color) => (
                  <button
                    key={color}
                    style={{ background: color }}
                    aria-label={`Paint ${color}`}
                    aria-pressed={vehicle.paint === color}
                    onClick={() => {
                      transact((p) =>
                        customizeVehicle(p, vehicle.id, { paint: color }),
                      );
                    }}
                  />
                ))}
              </div>
              {fits.length === 0 ? (
                <p className="fw-muted">
                  Drive a ride into Customization first.
                </p>
              ) : (
                (mud ? MUD_SECTIONS : SECTIONS).map(({ key, title, blurb }) => {
                  const shelf = fits.filter((part) =>
                    mud
                      ? (part as { mudShelf?: string }).mudShelf === key
                      : (part.section ?? "looks") === key,
                  );
                  if (!shelf.length) return null;
                  return (
                    <section key={key}>
                      <h4>{title}</h4>
                      <p className="fw-muted">{blurb}</p>
                      <div className="fw-products">
                        {shelf.map((part) => (
                          <PartCard
                            key={part.id}
                            part={part}
                            // A slot part shows as fitted only while it is the
                            // one actually on the ride.
                            on={
                              part.slot
                                ? fittedInSlot(vehicle, part.slot) === part.id
                                : hasPart(vehicle, part.id)
                            }
                            money={p.money}
                            onBuy={() => {
                              transact((prev) =>
                                buyVehiclePart(prev, vehicle.id, part.id),
                              );
                            }}
                          />
                        ))}
                      </div>
                    </section>
                  );
                })
              )}
              <h4>⚡ Speed Tune</h4>
              <p>Speed adjustment: {vehicle.speedUpgrade.toFixed(0)} mph</p>
              <button
                onClick={() => {
                  transact((p) =>
                    customizeVehicle(p, vehicle.id, { speedDelta: 10 }),
                  );
                }}
              >
                +10 mph · $10
              </button>
              <button
                onClick={() => {
                  transact((p) =>
                    customizeVehicle(p, vehicle.id, { speedDelta: -10 }),
                  );
                }}
              >
                −10 mph · refund
              </button>
            </>
          )}
          <button
            className="fw-danger"
            onClick={() => {
              if (!near()) {
                useFourWheeler3dStore
                  .getState()
                  .setHint("Drive to the garage to sell a ride.");
                return;
              }
              if (transact((p) => sellVehicle(p, vehicle.id))) {
                if (vehicle.id === p.adventure.activeVehicleId) {
                  useFourWheeler3dStore.getState().setMode("foot");
                  session.relocate(
                    session.playerSnapshot,
                    session.playerSnapshot.heading,
                  );
                }
                setSelected("");
              }
            }}
          >
            Sell this ride
          </button>
        </section>
      )}
      {custom && !vehicle && (
        <p className="fw-muted">Drive a ride into Customization first.</p>
      )}
      {viewing && (
        <VehicleViewer startKey={viewing} onClose={() => setViewing(null)} />
      )}
    </div>
  );
}
