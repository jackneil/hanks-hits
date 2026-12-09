"use client";
/**
 * The Tesla app on the phone. Hank: "if you own more than one Tesla, it'll
 * show you a screen where you see all of your different Teslas... You pick
 * which one you want to see, and it'll show you the battery, how many miles
 * you've been driving on it, and how many barrel rolls you've done. It'll
 * show you what it looks like and where it is, and you can tell it to drive
 * to you."
 */
import { useState } from "react";
import { useFourWheeler3dStore } from "../../../lib/store";
import { useAdventureSession } from "../../../lib/adventureSession";
import { hasAutopilot } from "../../../lib/autopilot";
import { tuningFor } from "../../../lib/vehicles";
import { brandFor } from "../../../lib/brands";
import { fuelLevel } from "../../../lib/fuel";
import { hasLongBattery } from "../../../lib/teslaRoadster";
import { TESLA_SPECS, isTeslaModel } from "../../../lib/teslaModels";
import { CYBERTRUCK_SPECS } from "../../../lib/cybertruck";
import type { FleetVehicle } from "../../../lib/adventureTypes";
import { startSummon, summonBlocker, useSummon } from "../../../lib/summon";
import { KING, seaVersionLabel } from "../../../lib/seaCar";

/** Every Tesla the kid owns. */
export function ownedTeslas(fleet: Record<string, FleetVehicle>): FleetVehicle[] {
  return Object.values(fleet).filter((v) => hasAutopilot(v.type));
}

/** Full-battery range in miles, for "miles left". */
export function fullRange(v: Pick<FleetVehicle, "type">): number {
  if (isTeslaModel(v.type)) return TESLA_SPECS[v.type].rangeMiles;
  if (v.type === "cybertruck") return CYBERTRUCK_SPECS.rangeMiles;
  if (v.type === KING) return 550;
  return 620; // the Roadster
}

/** Its name, with the version for a sea Roadster or King of the Sea. */
const nameOf = (v: FleetVehicle) => seaVersionLabel(v) ?? brandFor(v.type)?.name ?? tuningFor(v.type).label;

/** A side-on picture of this exact car: its shape, its paint, and the MAX badge. */
export function TeslaPicture({ v, size = 220 }: { v: FleetVehicle; size?: number }) {
  const truck = v.type === "cybertruck";
  const paint = truck ? "#c3c8cc" : v.paint;
  const max = hasLongBattery(v.parts);
  return (
    <svg viewBox="0 0 220 90" width={size} height={(size * 90) / 220} role="img" aria-label={`Your ${nameOf(v)}`}>
      <ellipse cx="110" cy="80" rx="96" ry="6" fill="rgba(0,0,0,0.25)" />
      {truck ? (
        <>
          <polygon points="12,58 92,20 208,52 208,70 12,70" fill={paint} stroke="#6e757b" strokeWidth="1.5" />
          <polygon points="70,36 92,24 120,32 96,40" fill="#20262c" />
          <rect x="14" y="56" width="10" height="3" fill="#fff" />
          <rect x="200" y="54" width="8" height="3" fill="#e0262c" />
        </>
      ) : (
        <>
          <path d="M14 62 C 20 46, 50 42, 72 40 C 92 24, 132 22, 150 36 C 180 38, 204 44, 208 58 L 208 66 L 14 66 Z" fill={paint} stroke="rgba(0,0,0,0.35)" strokeWidth="1.5" />
          <path d="M82 40 C 96 28, 128 27, 142 38 Z" fill="#1d2329" />
          <rect x="16" y="54" width="10" height="3" rx="1" fill="#fff8d6" />
          <rect x="200" y="52" width="8" height="3" rx="1" fill="#e0262c" />
          {max && <rect x="40" y="63" width="140" height="2.5" rx="1" fill="#7cc8ff" />}
          {v.type === KING && (
            <g aria-hidden="true">
              {/* King of the Sea's painted wave, curling toward the nose. */}
              <path d="M150 64 C 140 60, 128 50, 120 44 C 112 38, 100 38, 94 44 C 90 49, 94 54, 99 52 C 96 48, 102 45, 106 48 C 112 54, 104 62, 92 64 Z" fill="#1aa3c8" stroke="#f6fbff" strokeWidth="1.2" />
              <path d="M96 42 C 101 39, 109 39, 114 43" stroke="#f6fbff" strokeWidth="2" fill="none" strokeLinecap="round" />
            </g>
          )}
        </>
      )}
      {[52, 168].map((x) => (
        <g key={x}>
          <circle cx={x} cy="68" r="12" fill="#14181c" />
          <circle cx={x} cy="68" r="6" fill={truck ? "#9aa1a7" : "#c9ced3"} />
        </g>
      ))}
      {max && (
        <g>
          <rect x="176" y="40" width="30" height="12" rx="3" fill="#0b2a4a" />
          <text x="191" y="49.5" textAnchor="middle" fontSize="9" fontWeight="900" fill="#7cc8ff">MAX</text>
        </g>
      )}
    </svg>
  );
}

/** A little map: where the car is, where you are, and how far apart. */
function MiniMap({ car, me }: { car: { x: number; z: number }; me: { x: number; z: number } }) {
  const span = Math.max(60, Math.abs(car.x - me.x), Math.abs(car.z - me.z)) * 1.3;
  const cx = (car.x + me.x) / 2,
    cz = (car.z + me.z) / 2;
  // North is up: +z is north on the county map.
  const at = (p: { x: number; z: number }) => ({ x: 80 + ((p.x - cx) / span) * 150, y: 60 - ((p.z - cz) / span) * 110 });
  const c = at(car),
    m = at(me);
  return (
    <svg viewBox="0 0 160 120" width="100%" style={{ maxWidth: 260, background: "#26402b", borderRadius: 12 }} role="img" aria-label="Map of where your Tesla is">
      <line x1={m.x} y1={m.y} x2={c.x} y2={c.y} stroke="#ffd21f" strokeWidth="2" strokeDasharray="4 3" />
      <circle cx={m.x} cy={m.y} r="6" fill="#3e8eff" stroke="#fff" strokeWidth="2" />
      <text x={m.x} y={m.y - 9} textAnchor="middle" fontSize="9" fill="#fff" fontWeight="800">You</text>
      <rect x={c.x - 6} y={c.y - 4} width="12" height="8" rx="2" fill="#e0262c" stroke="#fff" strokeWidth="1.5" />
      <text x={c.x} y={c.y + 15} textAnchor="middle" fontSize="9" fill="#fff" fontWeight="800">Tesla</text>
    </svg>
  );
}

const milesText = (m: number) => (m < 0.1 ? `${Math.round(m * 5280)} ft` : `${m.toFixed(1)} mi`);

export function TeslaApp() {
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  const active = useFourWheeler3dStore((s) => s.progress.adventure.activeVehicleId);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const me = useAdventureSession((s) => s.playerSnapshot);
  const coming = useSummon((s) => s.rideId);
  const flying = useSummon((s) => s.flying);
  const teslas = ownedTeslas(fleet);
  const [picked, setPicked] = useState<string | null>(null);
  if (!teslas.length) return <p>Buy a Tesla at the car dealership and it shows up here! 🚗</p>;
  const one = teslas.length === 1 ? teslas[0] : teslas.find((v) => v.id === picked);
  if (!one)
    return (
      <>
        <p>Your Teslas. Tap one to see it.</p>
        <div className="fw-destination-list">
          {teslas.map((v) => (
            <button key={v.id} type="button" onClick={() => setPicked(v.id)} style={{ minHeight: 64, display: "flex", alignItems: "center", gap: 10 }}>
              <TeslaPicture v={v} size={86} />
              <span style={{ textAlign: "left" }}>
                <strong>{nameOf(v)}</strong>
                <br />
                <span aria-hidden="true" style={{ display: "inline-block", width: 12, height: 12, borderRadius: 6, background: v.type === "cybertruck" ? "#c3c8cc" : v.paint, marginRight: 6, verticalAlign: "middle" }} />
                🔋 {Math.round(fuelLevel(v))}%
              </span>
            </button>
          ))}
        </div>
      </>
    );
  const v = one;
  const inRide = ["vehicle", "aircraft", "boat"].includes(mode) ? active : null;
  const blocker = coming && coming !== v.id ? "Another Tesla is already on its way to you." : summonBlocker(v, { x: me.x, z: me.z, inRideId: inRide });
  const battery = Math.round(fuelLevel(v));
  const away = Math.hypot(v.position.x - me.x, v.position.z - me.z) / 1609.344;
  const summon = () => {
    const others = Object.values(fleet)
      .filter((o) => o.id !== v.id && o.id !== inRide)
      .map((o) => ({ x: o.position.x, z: o.position.z }));
    startSummon(v, { x: me.x, z: me.z }, others);
    useFourWheeler3dStore.getState().setHint("\u{1F697} Your Tesla is on its way to you!");
  };
  return (
    <div style={{ display: "grid", gap: 10, justifyItems: "center", textAlign: "center" }}>
      {teslas.length > 1 && (
        <button type="button" onClick={() => setPicked(null)} style={{ justifySelf: "start", minHeight: 44 }}>
          ‹ All my Teslas
        </button>
      )}
      <strong style={{ fontSize: 18 }}>{nameOf(v)}</strong>
      <TeslaPicture v={v} />
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, width: "100%" }}>
        <div><div style={{ fontSize: 22, fontWeight: 900 }}>🔋 {battery}%</div><small>{Math.round((fullRange(v) * battery) / 100)} miles left</small></div>
        <div><div style={{ fontSize: 22, fontWeight: 900 }}>🛣️ {(v.miles ?? 0).toFixed(1)}</div><small>miles driven</small></div>
        {v.type === "tesla" && (
          <div><div style={{ fontSize: 22, fontWeight: 900 }}>🌀 {v.barrelRolls ?? 0}</div><small>barrel rolls</small></div>
        )}
        <div><div style={{ fontSize: 22, fontWeight: 900 }}>📍 {milesText(away)}</div><small>away from you</small></div>
      </div>
      <MiniMap car={v.position} me={me} />
      {coming === v.id ? (
        <p style={{ fontWeight: 800 }}>{flying ? "✈️ Flying to you!" : "🚗 On its way to you!"}</p>
      ) : (
        <button
          type="button"
          className="fw-tesla-summon"
          disabled={!!blocker}
          aria-disabled={!!blocker}
          onClick={summon}
          style={{
            minHeight: 56,
            width: "100%",
            fontSize: 18,
            fontWeight: 900,
            borderRadius: 14,
            border: "none",
            textDecoration: "none",
            // Can't go right now: plain gray, with the reason just below.
            background: blocker ? "#4a4f55" : "#1d6fff",
            color: blocker ? "#c4c8cc" : "#ffffff",
            cursor: blocker ? "not-allowed" : "pointer",
          }}
        >
          🚗 Drive to you
        </button>
      )}
      {blocker && coming !== v.id && <small style={{ fontWeight: 700 }}>{blocker}</small>}
    </div>
  );
}
export default TeslaApp;
