"use client";
/**
 * A harvester's buttons (lib/harvester.ts): "🌾 Start Harvesting" /
 * "🛑 Stop Harvesting", "⬇️ Unload grain", and the grain tank meter.
 * V and Y do the same on a keyboard.
 */
import { useEffect, useState } from "react";
import { useAdventureSession } from "../../lib/adventureSession";
import {
  drivenHarvester,
  HARVEST_KEY,
  harvestButtonLabel,
  TANK_FULL,
  tankLabel,
  tankPercent,
  tankSize,
  UNLOAD_KEY,
  unloadButtonLabel,
  useHarvestSession,
} from "../../lib/harvester";
import { useFourWheeler3dStore } from "../../lib/store";
import { liveGrainLoad } from "../Fields";
import { setHarvesting, setUnloading } from "../HarvestRuntime";
import "./mowerButton.css";
import { HudButton } from "./HudButton";

export function HarvestBar() {
  const v = useFourWheeler3dStore((s) => drivenHarvester(s.progress.adventure, s.mode));
  const panel = useAdventureSession((s) => s.panel);
  const on = useHarvestSession((s) => !!v && s.on === v.id);
  const pouring = useHarvestSession((s) => !!v && s.pouring === v.id);
  const into = useHarvestSession((s) => s.into);
  // The tank fills between saves, so read it a few times a second.
  const [load, setLoad] = useState(0);
  useEffect(() => {
    if (!v) return;
    const read = () => setLoad(Math.round(liveGrainLoad(v.id)));
    read();
    const timer = window.setInterval(read, 250);
    return () => window.clearInterval(timer);
  }, [v]);
  useEffect(() => {
    if (!v) return;
    const key = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.code === HARVEST_KEY) setHarvesting(!on);
      if (e.code === UNLOAD_KEY) setUnloading(!pouring);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [v, on, pouring]);
  if (!v || panel) return null;
  const tank = tankSize(v.type),
    pct = tankPercent(load, tank),
    full = pct >= 100;
  return (
    <div className="fw-harvest-bar" role="toolbar" aria-label="Harvester">
      <div className={`fw-harvest-tank${full ? " is-full" : ""}`} role="meter" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={tankLabel(load, tank)}>
        <span className="fw-harvest-fill" style={{ width: `${pct}%` }} />
        <span className="fw-harvest-text">🌾 {full ? TANK_FULL : tankLabel(load, tank)}</span>
      </div>
      <div className="fw-harvest-buttons">
        <HudButton className={`fw-mower-button fw-harvest-button${on ? " is-on" : ""}`} aria-pressed={on} onPress={() => setHarvesting(!on)}>
          {harvestButtonLabel(on)}
          <kbd aria-hidden="true">V</kbd>
        </HudButton>
        {(load > 0 || pouring) && (
          <HudButton className={`fw-mower-button fw-harvest-button${pouring ? " is-on" : ""}`} aria-pressed={pouring} onPress={() => setUnloading(!pouring)}>
            {unloadButtonLabel(pouring)}
            {pouring && <span className="fw-harvest-flow">{into ? "→ 🚜" : "…"}</span>}
            <kbd aria-hidden="true">Y</kbd>
          </HudButton>
        )}
      </div>
    </div>
  );
}
export default HarvestBar;
