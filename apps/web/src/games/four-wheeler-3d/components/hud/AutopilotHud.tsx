"use client";
/**
 * The Autopilot chip next to the battery gauge in any Tesla:
 *   on:  "🤖 Autopilot: 0.8 mi to Bucky's" and a big Cancel Autopilot button
 *   off: a "🤖 Autopilot to Bucky's" button (it also turns itself on at 15%)
 */
import { AUTOPILOT_BUTTON, AUTOPILOT_CANCEL, hasAutopilot, milesLabel } from "../../lib/autopilot";
import { stopAutopilot, useAutopilot, cancelAutopilot } from "../../lib/autopilotLive";
import { useFourWheeler3dStore } from "../../lib/store";
import { engageAutopilot } from "../AutopilotRuntime";

const chip = {
  pointerEvents: "auto" as const,
  minHeight: "44px",
  minWidth: "44px",
  padding: "0 14px",
  borderRadius: "999px",
  border: "2px solid #111",
  font: "900 15px system-ui, sans-serif",
  cursor: "pointer",
  whiteSpace: "nowrap" as const,
};

export function AutopilotHud({ phone = false }: { phone?: boolean }) {
  const { on, meters, landing, label } = useAutopilot();
  const mode = useFourWheeler3dStore((s) => s.mode);
  const type = useFourWheeler3dStore((s) => {
    const a = s.progress.adventure;
    return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
  });
  if (!hasAutopilot(type) || (mode !== "vehicle" && mode !== "aircraft")) return null;
  if (on || landing)
    return (
      <>
        <span
          role="status"
          style={{ ...chip, pointerEvents: "none", display: "flex", alignItems: "center", background: "#1d6fff", color: "#fff", border: "2px solid #fff" }}
        >
          {landing ? "\u{1F916} Landing first..." : `\u{1F916} Autopilot: ${milesLabel(meters)} to ${label}`}
        </span>
        <button type="button" onClick={cancelAutopilot} style={{ ...chip, background: "#fff", color: "#111" }}>
          {phone ? "✋ Cancel" : `✋ ${AUTOPILOT_CANCEL}`}
        </button>
      </>
    );
  return (
    <button type="button" onClick={() => engageAutopilot()} aria-label={AUTOPILOT_BUTTON} style={{ ...chip, background: "#bfe0ff", color: "#111" }}>
      {phone ? "\u{1F916}" : AUTOPILOT_BUTTON}
    </button>
  );
}
export default AutopilotHud;
