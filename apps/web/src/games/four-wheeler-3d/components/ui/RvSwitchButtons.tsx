"use client";

/**
 * The RV's switch panel (lib/rvExtras.ts): "↔️ Open slides" and "⛱️ Awnings
 * out". Hank: "you have to go inside of the RV or camper to open it", so the
 * buttons are only here while you're inside that camper (the panel by its
 * door, drawn in models/rvInterior.ts). In a motorhome's driver's seat, which
 * is inside too, they show once something is out so you can close up and go.
 */
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import {
  neighborsOf,
  nowSeconds,
  rigOut,
  rvExtrasSpec,
  rvTownFootprints,
  toggleAwnings,
  toggleSlides,
  useRvExtras,
} from "../../lib/rvExtras";
import { isMotorhome } from "../../lib/rvTownData";
import { sounds } from "../../lib/sounds";
import { SLIDE_SECONDS, AWNING_SECONDS } from "../../lib/rvExtras";
import { HudButton } from "./HudButton";

/** Which camper's switches are in reach: the one you're inside, or the motorhome you're driving. */
function useSwitchesFor(): { id: string; seat: boolean } | null {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const interior = useAdventureSession((s) => s.interior);
  const active = useFourWheeler3dStore((s) => s.progress.adventure.activeVehicleId);
  const activeType = useFourWheeler3dStore((s) => (active ? s.progress.adventure.fleet[active]?.type : undefined));
  if (mode === "interior" && interior && (interior.kind === "rv" || interior.kind === "camper")) return { id: interior.id, seat: false };
  if (mode === "vehicle" && active && activeType && isMotorhome(activeType)) return { id: active, seat: true };
  return null;
}

/**
 * The switches as buttons in the action row, right beside "Go outside"
 * (Hank: "The button should be right beside where it says Go Outside").
 */
export function RvSwitchButtons() {
  const at = useSwitchesFor();
  const panel = useAdventureSession((s) => s.panel);
  const vehicle = useFourWheeler3dStore((s) => (at ? s.progress.adventure.fleet[at.id] : undefined));
  // Re-render when a switch flips.
  const rig = useRvExtras((s) => (at ? s.rigs[at.id] : undefined));
  if (!at || !vehicle || panel) return null;
  const spec = rvExtrasSpec(vehicle.type);
  if (!spec) return null;
  const out = rigOut(rig);
  const slidesOut = rig ? rig.slides.to > 0 : false,
    awningsOut = rig ? rig.awnings.to > 0 : false;
  // From the driver's seat you can only close up (to open them, go inside).
  if (at.seat && !out.slides && !out.awnings) return null;
  const flip = (what: "slides" | "awnings") => {
    const store = useFourWheeler3dStore.getState();
    const fleet = store.progress.adventure.fleet;
    const v = fleet[at.id];
    if (!v) return;
    const neighbors = neighborsOf(v.id, fleet, rvTownFootprints());
    const result = (what === "slides" ? toggleSlides : toggleAwnings)(v, neighbors, nowSeconds());
    store.setHint(result.message);
    if (result.ok) sounds.playMotorHum(what === "slides" ? SLIDE_SECONDS : AWNING_SECONDS);
  };
  return (
    <>
      {spec.slides.length > 0 && (!at.seat || out.slides) && (
        <HudButton className="fw-rv-switch" onPress={() => flip("slides")} aria-pressed={slidesOut}>
          ↔️ {slidesOut ? "Close Slides" : "Open Slides"}
        </HudButton>
      )}
      {(!at.seat || out.awnings) && (
        <HudButton className="fw-rv-switch" onPress={() => flip("awnings")} aria-pressed={awningsOut}>
          ⛱️ {awningsOut ? "Close Awning" : "Open Awning"}
        </HudButton>
      )}
    </>
  );
}
