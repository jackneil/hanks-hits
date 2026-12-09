"use client";
/**
 * Hank: "The cars all have a little thing at the top of the screen when you
 * get in them that says how much gas you have left."
 *
 * A gas pump and a percent for gas rides, a battery for electric ones,
 * nothing for pedal bikes. Orange at 10% and below, red when empty, and then
 * a big "Go to Bucky's" button that points the GPS at the pumps.
 */
import { useEffect, useState } from "react";
import { useFuelGauge } from "../../lib/fuelSession";
import { LOW_FUEL } from "../../lib/fuel";
import { useAdventureSession } from "../../lib/adventureSession";
import { nearestStation, storeWorld } from "../../lib/buckys";
import { AutopilotHud } from "./AutopilotHud";

/** How far down from the top edge: just under the row of tool buttons. */
export const FUEL_GAUGE_TOP = 74;

/** Point the GPS at the nearest station of any kind (Bucky's, a Mini, Hunty's, Muddy's). */
export function goToBuckys() {
  const s = useAdventureSession.getState();
  const me = s.playerSnapshot;
  const near = nearestStation(me.x, me.z);
  // The waypoint id stays "buckys" so the gauge knows the GPS is set.
  s.setWaypoint({ id: "buckys", label: near.label, ...storeWorld(near) });
}

/** A tall phone: the top strip is full, so the gauge drops below the tools. */
const PHONE_QUERY = "(max-width: 520px) and (orientation: portrait)";
/** On a tall phone: the free gap left of the Hop off / NOS row (adventure.css). */
export const PHONE_GAUGE_TOP = 272;

function usePhonePortrait() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const sync = () => setPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return phone;
}

export function FuelGauge() {
  const { kind, level } = useFuelGauge();
  const waypoint = useAdventureSession((s) => s.waypoint);
  const phone = usePhonePortrait();
  if (kind === "none") return null;
  const low = level <= LOW_FUEL;
  const color = level <= 0 ? "#f04438" : low ? "#ff9f1a" : "#37c46a";
  const label = kind === "electric" ? "Battery" : "Gas";
  return (
    <div
      className="fw-fuel-gauge"
      style={{
        position: "absolute",
        ...(phone
          ? // Left of the Hop off row, under the tool buttons, above the gears.
            { left: 12, top: `calc(env(safe-area-inset-top, 0px) + ${PHONE_GAUGE_TOP}px)` }
          : {
              left: "50%",
              top: `calc(env(safe-area-inset-top, 0px) + ${FUEL_GAUGE_TOP}px)`,
              transform: "translateX(-50%)",
            }),
        display: "flex",
        alignItems: "center",
        gap: "8px",
        zIndex: 41,
      }}
    >
      <div
        role="meter"
        aria-label={`${label} ${level} percent`}
        aria-valuenow={level}
        aria-valuemin={0}
        aria-valuemax={100}
        style={{
          display: "flex",
          alignItems: "center",
          gap: phone ? "5px" : "8px",
          padding: phone ? "5px 8px" : "6px 12px",
          borderRadius: "999px",
          background: "rgba(12,16,22,0.8)",
          border: `2px solid ${low ? color : "rgba(255,255,255,0.18)"}`,
          color: "#fff",
          font: "800 16px system-ui, sans-serif",
          whiteSpace: "nowrap",
        }}
      >
        <span aria-hidden="true" style={{ fontSize: "20px" }}>
          {kind === "electric" ? "\u{1F50B}" : "⛽"}
        </span>
        <span
          aria-hidden="true"
          style={{
            // A tall phone has no room for the bar: the icon and percent stay.
            display: phone ? "none" : "block",
            width: "84px",
            height: "12px",
            borderRadius: "6px",
            background: "rgba(255,255,255,0.2)",
            overflow: "hidden",
          }}
        >
          <span
            style={{
              display: "block",
              width: `${Math.max(3, level)}%`,
              height: "100%",
              background: color,
            }}
          />
        </span>
        <span style={{ color, minWidth: phone ? "34px" : "40px", textAlign: "right" }}>
          {level}%
        </span>
      </div>
      {/* Teslas: Autopilot to the charger (lib/autopilot.ts). */}
      <AutopilotHud phone={phone} />
      {low && waypoint?.id !== "buckys" && (
        <button
          type="button"
          onClick={goToBuckys}
          aria-label="Go to Bucky's"
          style={{
            pointerEvents: "auto",
            minHeight: "44px",
            minWidth: "44px",
            padding: phone ? "0 10px" : "0 14px",
            borderRadius: "999px",
            border: "2px solid #111",
            background: "#ffd21f",
            color: "#111",
            font: "900 15px system-ui, sans-serif",
            cursor: "pointer",
          }}
        >
          {phone ? "🧭 Bucky's" : "🧭 Go to Bucky's"}
        </button>
      )}
    </div>
  );
}
export default FuelGauge;
