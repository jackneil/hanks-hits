"use client";

/**
 * The army controls and the World War III scoreboard, drawn over the game:
 *   - a big FIRE button and a "+" crosshair when you drive an army ride, or
 *     when you are on foot at the base or in a war (your rifle)
 *   - Climb / Level / Descend for army aircraft
 *   - in a war: robots left (of 100), your team still unhurt (of 50), the
 *     wave, your three blue hit pips, Roster and End War
 *   - the knocked out fade, and the win and lose cards
 */

import { useEffect, useState } from "react";
import "./army.css";
import { useFourWheeler3dStore } from "../../lib/store";
import { useFlightLatch } from "../../lib/flightHold";
import { useAdventureSession } from "../../lib/adventureSession";
import { armyRuntime, endWar, startWar, useArmyHud, warTagName } from "../../lib/armySession";
import { militarySpec } from "../../lib/armyCatalog";
import { SPECIAL_HEX } from "../../lib/armySquad";
import { WAVES } from "../../lib/armyWar";
import { buyArmyBase, warPrizeLine } from "../../lib/armyEconomy";
import { ARMY_BASE_PRICE } from "../../lib/armyBase";
import { transact } from "../../lib/transactions";
import { AskQuestionButton } from "../ui/HelpGuide";
import { armyScopeType } from "../../lib/armyAim";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

export function ArmyHud() {
  const hud = useArmyHud();
  const latched = useFlightLatch((s) => s.command);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const activeType = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure;
    return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
  });
  const panel = useAdventureSession((s) => s.panel);
  const scope = useAdventureSession((s) => s.scope);
  const [roster, setRoster] = useState(false);
  const cash = useFourWheeler3dStore((s) => s.progress.money);
  const [ko, setKo] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setKo(armyRuntime.koFade), 150);
    return () => window.clearInterval(id);
  }, []);
  const spec = activeType ? militarySpec(activeType) : undefined;
  const riding = mode === "vehicle" && !!spec;
  const rifle = mode === "foot" && hud.uniform;
  const canFire = (riding || rifle) && !panel;
  // The FIRE button can vanish mid-press (its pointerup never comes): let go.
  useEffect(() => {
    if (!canFire) armyRuntime.fireHeld = false;
    return () => {
      armyRuntime.fireHeld = false;
    };
  }, [canFire]);
  const flies = riding && (spec?.cls === "heli" || spec?.cls === "jet");
  const action = (name: string) => useAdventureSession.getState().requestAction(name);
  const short = Math.max(0, ARMY_BASE_PRICE - cash);
  return (
    <>
      {hud.atGate && !hud.gateDismissed && !panel && (
        <div className="fw-army-card fw-army-gate" role="dialog" aria-label="Buy the army base">
          <h2>🪖 Pay {money(ARMY_BASE_PRICE)} for the whole entire army</h2>
          <p>
            The gate opens, and you get one of everything in the army: tanks, jets, helicopters, missile
            trucks, boats and more, parked in the rooms of your Army Garage. Every ride on the base is yours to
            hop in.
          </p>
          {short > 0 && <p className="fw-army-short">You need {money(short)} more.</p>}
          <div className="row">
            <button
              className="fw-primary"
              disabled={short > 0}
              onClick={() => {
                if (transact((p) => buyArmyBase(p))) useArmyHud.getState().set({ atGate: false });
              }}
            >
              {short > 0 ? `Need ${money(short)} more` : `✅ Pay ${money(ARMY_BASE_PRICE)}`}
            </button>
            <button onClick={() => useArmyHud.getState().set({ gateDismissed: true })}>No thanks</button>
          </div>
          {short > 0 && <AskQuestionButton question="How do I make money?" label="❓ How do I get money?" />}
        </div>
      )}
      {canFire && <div className="fw-army-cross" aria-hidden="true" />}
      {canFire && (
        <button
          className="fw-army-fire"
          aria-label="Fire"
          onPointerDown={(e) => {
            e.preventDefault();
            armyRuntime.fireTap = true;
            armyRuntime.fireHeld = true;
          }}
          onPointerUp={() => (armyRuntime.fireHeld = false)}
          onPointerLeave={() => (armyRuntime.fireHeld = false)}
          onPointerCancel={() => (armyRuntime.fireHeld = false)}
        >
          FIRE
          {riding && (
            <span className="fw-army-reload">
              <i style={{ width: `${Math.round(hud.reload * 100)}%` }} />
            </span>
          )}
        </button>
      )}
      {/* Raise the rifle's scope on the gun (lib/armyAim.ts), for phones too. */}
      {canFire && riding && armyScopeType(mode, activeType) && !scope && (
        <button className="fw-army-aim" aria-label="Aim with the scope (G)" onClick={() => action("hunt:scope")}>
          🎯 Aim
        </button>
      )}
      {flies && !panel && (
        <div className="fw-army-fly">
          {/* One tap latches until the next (lib/flightHold.ts); the latched one is lit. */}
          {(["climb", "level", "descend"] as const).map((c) => (
            <button
              key={c}
              className={latched === c ? "fw-latch-on" : undefined}
              aria-pressed={latched === c}
              onClick={() => action(`army:${c}`)}
            >
              {c === "climb" ? "⬆ Climb" : c === "level" ? "➡ Level" : "⬇ Descend"}
            </button>
          ))}
        </div>
      )}
      {hud.war && (
        <div className="fw-army-hud" role="status">
          <span className="fw-army-stat">🤖 {hud.robotsLeft}<span className="fw-army-word">/{hud.robotsTotal} robots</span></span>
          <span className="fw-army-stat">🪖 {hud.unhurt}<span className="fw-army-word">/50 unhurt</span></span>
          <span className="fw-army-stat">🌊 <span className="fw-army-word">Wave </span>{hud.wave}/{WAVES.length}</span>
          <span className="fw-army-stat" aria-label={`${hud.hitsLeft} of ${hud.maxHits} hits left`}>
            <span className="fw-army-pips">
              {Array.from({ length: hud.maxHits }, (_, i) => (
                <i key={i} className={i < hud.hitsLeft ? "" : "off"} />
              ))}
            </span>
          </span>
          <button onClick={() => setRoster(true)} aria-label="Roster">📋<span className="fw-army-word"> Roster</span></button>
          <button onClick={() => endWar()} aria-label="End War">🏳️<span className="fw-army-word"> End War</span></button>
        </div>
      )}
      {hud.war && hud.ticker && hud.phase === "fighting" && <div className="fw-army-ticker">{hud.ticker}</div>}
      {ko > 0.05 && (
        <div className="fw-army-ko" style={{ opacity: Math.min(1, ko) }}>
          💫 Knocked out! Heading back to base...
        </div>
      )}
      {hud.war && hud.phase === "won" && (
        <div className="fw-army-card" role="dialog" aria-label="You won">
          <h2>🏆 You beat the Robot Army!</h2>
          <p>All 100 robots are scrap metal. Your squad earned {warPrizeLine(hud.prizeAmount)}</p>
          <div className="row">
            <button className="fw-primary" onClick={() => endWar()}>
              🏳️ End War
            </button>
          </div>
        </div>
      )}
      {hud.war && hud.phase === "lost" && (
        <div className="fw-army-card" role="dialog" aria-label="The robots won">
          <h2>🤖 The Robot Army won this time</h2>
          <p>Every one of your 50 soldiers got knocked out once. Everyone is okay. Want to try again?</p>
          <div className="row">
            <button
              className="fw-primary"
              onClick={() => {
                endWar();
                // Try Again keeps your name tag, like starting from the hut.
                startWar(warTagName(useFourWheeler3dStore.getState().progress.adventure.outfit.text));
              }}
            >
              🔁 Try Again
            </button>
            <button onClick={() => endWar()}>🏳️ End War</button>
          </div>
        </div>
      )}
      {roster && hud.war && (
        <div className="fw-army-card" role="dialog" aria-label="Your squad">
          <h2>📋 Your squad</h2>
          <p style={{ fontSize: 13 }}>✅ unhurt · 💤 knocked out right now · ↩ back in the fight</p>
          <div className="fw-army-roster">
            {[...hud.roster]
              .sort((a, b) => Number(!!b.special) - Number(!!a.special))
              .map((m) => (
                <span key={m.id}>
                  {m.status === "ok" ? "✅" : m.status === "ko" ? "💤" : "↩"}{" "}
                  {m.special ? (
                    <b style={{ color: SPECIAL_HEX[m.special as keyof typeof SPECIAL_HEX] }}>{m.name}</b>
                  ) : (
                    m.name
                  )}
                  {m.maxHits > 1 && m.status !== "ko" ? ` ${"●".repeat(m.hitsLeft)}` : ""}
                </span>
              ))}
          </div>
          <div className="row">
            <button className="fw-primary" onClick={() => setRoster(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
