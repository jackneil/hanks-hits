"use client";

/**
 * The army panels: Army Sportsmanship (the store), the Army Garage kiosk
 * (search everything you own and call it out), the Briefing Hut radio
 * ("Talk to your soldiers": Start World War III / End War), and the gate.
 */

import { useMemo, useState } from "react";
import "./army.css";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { routeTeslaPurchase } from "../ui/RoadsterBatteryCard";
import { transact } from "../../lib/transactions";
import {
  ARMY_CATEGORY_LABELS,
  armyCatalog,
  searchArmy,
  type ArmyCategory,
} from "../../lib/armyCatalog";
import {
  armyGarageList,
  buyArmyItem,
  callOutArmyRide,
  storeArmyRide,
  WAR_PRIZE,
} from "../../lib/armyEconomy";
import { ARMY_GARAGE_SPOT } from "../../lib/armyBase";
import { endWar, startWar, useArmyHud, warTagName } from "../../lib/armySession";
import { TOTAL_ROBOTS } from "../../lib/armyWar";
import { boardVehicle } from "../AdventureRuntime";
import { BuyButton } from "../ui/BuyButton";
import { moneyBlock } from "../../lib/buyFeedback";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function armyPanelTitle(id: string | null) {
  switch (id) {
    case "armyStore":
      return "Army Sportsmanship";
    case "armyGarage":
      return "Army Garage";
    case "armyHut":
      return "📻 Talk to your soldiers";
    default:
      return "Army Base";
  }
}

export function ArmyPanel({ id }: { id: string | null }) {
  if (id === "armyStore") return <ArmyStore />;
  if (id === "armyGarage") return <ArmyGarage />;
  if (id === "armyHut") return <BriefingHut />;
  return <BaseWelcome />;
}

function Categories({
  value,
  onChange,
  only,
}: {
  value: ArmyCategory | "all";
  onChange: (c: ArmyCategory | "all") => void;
  only?: Set<ArmyCategory>;
}) {
  const cats = (Object.keys(ARMY_CATEGORY_LABELS) as ArmyCategory[]).filter((c) => !only || only.has(c));
  return (
    <div className="fw-army-chips" role="group" aria-label="Shelves">
      <button aria-pressed={value === "all"} onClick={() => onChange("all")}>
        ⭐ Everything
      </button>
      {cats.map((c) => (
        <button key={c} aria-pressed={value === c} onClick={() => onChange(c)}>
          {ARMY_CATEGORY_LABELS[c]}
        </button>
      ))}
    </div>
  );
}

function ArmyStore() {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<ArmyCategory | "all">("all");
  const cash = useFourWheeler3dStore((s) => s.progress.money);
  const items = useMemo(() => searchArmy(armyCatalog(), query, cat), [query, cat]);
  return (
    <div className="fw-shop fw-army">
      <p className="fw-muted">
        Every army thing, and every ride in the game in woodland camo. Tanks,
        turrets and missiles are sold only here. What you buy waits in your
        Army Garage, right by the gate.
      </p>
      <label className="fw-search">
        <span>Find anything</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Try tank, jet, camo truck..."
        />
      </label>
      <Categories value={cat} onChange={setCat} />
      <div className="fw-products">
        {items.map((item) => (
          <article className="fw-product" key={item.id}>
            <div className={`fw-product-art fw-army-art${item.camo ? " is-camo" : ""}`} aria-hidden="true">
              <span>{item.emoji}</span>
              <small>{item.camo ? "camo" : "military"}</small>
            </div>
            <h3>{item.label}</h3>
            <p className="fw-muted">{item.blurb}</p>
            <p>{money(item.price)}</p>
            <BuyButton
              className="fw-primary"
              blocked={moneyBlock(cash, item.price)}
              onBuy={() => {
                // A camo Tesla Roadster or King of the Sea asks its questions first.
                if (routeTeslaPurchase(item.id, "camo", useAdventureSession.getState().playerSnapshot)) return;
                transact((p) => buyArmyItem(p, item.id));
              }}
            >
              {cash < item.price ? `Need ${money(item.price - cash)} more` : "Buy"}
            </BuyButton>
          </article>
        ))}
      </div>
      {!items.length && <p>Nothing matches “{query}”. Try another word.</p>}
    </div>
  );
}

function ArmyGarage() {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<ArmyCategory | "all">("all");
  const all = useMemo(() => armyGarageList(adventure), [adventure]);
  const owned = useMemo(() => new Set(all.map((x) => x.category)), [all]);
  const list = searchArmy(all, query, cat);
  const callOut = (id: string) => {
    const store = useFourWheeler3dStore.getState();
    const result = callOutArmyRide(store.progress.adventure, id);
    store.setHint(result.message);
    if (!result.ok) return;
    store.updateProgress((p) => ({ ...p, adventure: result.adventure }));
    // Ready to drive: hop straight in when it parks right in front of you.
    if (result.board) {
      useAdventureSession.getState().openPanel(null);
      const s = useAdventureSession.getState();
      s.relocate({ x: ARMY_GARAGE_SPOT.x - 3, y: s.playerSnapshot.y, z: ARMY_GARAGE_SPOT.z - 3 }, ARMY_GARAGE_SPOT.heading);
      window.setTimeout(() => boardVehicle(id), 120);
    }
  };
  const putAway = (id: string) => {
    const store = useFourWheeler3dStore.getState();
    const result = storeArmyRide(store.progress.adventure, id);
    store.setHint(result.message);
    if (result.ok) store.updateProgress((p) => ({ ...p, adventure: result.adventure }));
  };
  return (
    <div className="fw-shop fw-army">
      <p className="fw-muted">
        Everything army you own is inside. Search for it, tap it, and it rolls
        out ready to drive. The ride that was waiting out front goes back in.
      </p>
      <label className="fw-search">
        <span>Search your garage</span>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search tanks, jets, camo F250..."
        />
      </label>
      {all.length > 0 && <Categories value={cat} onChange={setCat} only={owned} />}
      {!all.length && (
        <p>
          Your Army Garage is empty. Walk over to <strong>Army Sportsmanship</strong>{" "}
          across the road and buy your first tank!
        </p>
      )}
      <ul className="fw-army-list">
        {list.map((r) => (
          <li key={r.id}>
            <span className="fw-army-name">
              {r.label}
              <small>{ARMY_CATEGORY_LABELS[r.category]}{r.where === "out" ? " · out on the base" : ""}</small>
            </span>
            <button className="fw-primary" onClick={() => callOut(r.id)}>
              {r.where === "vault" ? "Call it out" : "Bring it here"}
            </button>
            {r.where === "out" && <button onClick={() => putAway(r.id)}>Put away</button>}
          </li>
        ))}
      </ul>
      {all.length > 0 && !list.length && <p>Nothing matches “{query}”.</p>}
    </div>
  );
}

function BriefingHut() {
  const war = useArmyHud((s) => s.war);
  const phase = useArmyHud((s) => s.phase);
  const close = () => useAdventureSession.getState().openPanel(null);
  return (
    <div className="fw-army fw-army-hut">
      <p className="fw-army-radio">📻 &ldquo;Soldiers, listen up!&rdquo;</p>
      {!war ? (
        <>
          <p>
            The <strong>Robot Army</strong> is waiting across the valley. If we
            start World War III, they attack with <strong>{TOTAL_ROBOTS} robots</strong>:
            robot soldiers, robot jeeps, robot tanks and robot helicopters.
          </p>
          <ul>
            <li>🪖 You lead <strong>49 soldiers</strong>. Five of you glow: you are BLUE.</li>
            <li>🔵 You can take 3 hits. Red, green, orange and yellow take 2. Everyone else takes 1.</li>
            <li>💤 A knocked out soldier gets back up at the base.</li>
            <li>🤖 Robots never come back. Destroy all {TOTAL_ROBOTS} to win {money(WAR_PRIZE)}!</li>
            <li>⚠️ If every one of your 50 gets knocked out at least once, the robots win.</li>
            <li>
              {isCoarsePointer()
                ? "🚜 Hop in a tank from the Army Garage. Tap FIRE to fire."
                : "🚜 Hop in a tank from the Army Garage. Click or press Space to fire."}
            </li>
          </ul>
          <button
            className="fw-primary fw-army-big"
            onClick={() => {
              const name = useFourWheeler3dStore.getState().progress.adventure.outfit.text;
              startWar(warTagName(name));
              close();
            }}
          >
            ⚔️ Start World War III
          </button>
        </>
      ) : (
        <>
          <p>
            {phase === "won"
              ? "We won! The Robot Army is beaten. End the war to clean everything up."
              : phase === "lost"
                ? "The Robot Army won this time. End the war and try again!"
                : "The war is on! Get back out there, or end it right now."}
          </p>
          <button
            className="fw-primary fw-army-big"
            onClick={() => {
              endWar();
              close();
            }}
          >
            🏳️ End War
          </button>
        </>
      )}
    </div>
  );
}

function BaseWelcome() {
  return (
    <div className="fw-army">
      <p>Welcome to the Army Base, soldier!</p>
      <ul>
        <li>🏠 The Army House is on your left: go in and sleep.</li>
        <li>🔧 The Army Garage kiosk is under the camo net: call out your rides.</li>
        <li>🛒 Army Sportsmanship is across the road: tanks, jets and camo everything.</li>
        <li>📻 The Briefing Hut is in the middle of the parade ground.</li>
        <li>🎯 The shooting range is at the far end. Blow up the target houses!</li>
      </ul>
    </div>
  );
}
