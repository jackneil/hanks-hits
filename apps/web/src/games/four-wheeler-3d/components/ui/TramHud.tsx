"use client";

/**
 * The dock tram's buttons (lib/dockTram.ts): the stop picker that lists your
 * boats by name and slip, the "Hop off" button when it stops, and "Next stop"
 * while it glides along. Big buttons for small fingers.
 */
import { useFourWheeler3dStore } from "../../lib/store";
import { tramAction, tramLink, tramStops, useTramHud } from "../../lib/dockTram";
import "./tram.css";

export function TramHud() {
  const hud = useTramHud();
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  if (!hud.picking && !hud.riding) return null;
  const stops = hud.picking ? tramStops({ fleet }, tramLink.tram.x) : [];
  const boats = stops.filter((s) => s.boatId);
  return (
    <div className="fw-tram" role="region" aria-label="Dock tram">
      {hud.picking ? (
        <div className="fw-tram-pick">
          <h2>🚋 Marina Express</h2>
          <p>{boats.length ? "Which boat do you want to ride to?" : "You don't have a boat yet. Buy one at Boat & Trailer!"}</p>
          <div className="fw-tram-list">
            {stops.map((s) => (
              <button
                key={s.id}
                className={s.boatId ? "fw-primary" : undefined}
                disabled={hud.moving}
                onClick={() => tramAction("go", s.id)}
              >
                {s.boatId ? "🛥️ " : s.id === "end" ? "🏁 " : "🏖️ "}
                {s.label}
              </button>
            ))}
          </div>
          <button onClick={() => tramAction("close")}>Close</button>
        </div>
      ) : hud.moving ? (
        <div className="fw-tram-bar">
          <span>
            {hud.waiting
              ? "🚋 Waiting: someone is on the track!"
              : `🚋 Next stop: ${hud.heading ?? "the dock"}`}
          </span>
        </div>
      ) : (
        <div className="fw-tram-bar">
          <button className="fw-primary" onClick={() => tramAction("hop")}>
            Hop off
          </button>
          <button onClick={() => tramAction("open")}>🚋 Pick a stop</button>
        </div>
      )}
    </div>
  );
}
