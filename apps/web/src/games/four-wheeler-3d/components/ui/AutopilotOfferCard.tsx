"use client";
/**
 * Hank: "In autopilot you should also be able to go to GPS and pick
 * something and then it'll ask you, 'Would you like autopilot to take you
 * there?' If you click yes then you will go there full speed with autopilot
 * taking you there." Only in a Tesla; in anything else the GPS line works
 * the way it always has.
 */
import { create } from "zustand";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";
import { hasAutopilot } from "../../lib/autopilot";
import { useFourWheeler3dStore } from "../../lib/store";
import { engageAutopilot } from "../AutopilotRuntime";

export const AUTOPILOT_OFFER = "Would you like Autopilot to take you there?";

type Place = { label: string; x: number; z: number };
export const useAutopilotOffer = create<{ place: Place | null }>(() => ({ place: null }));

function activeType(): string | undefined {
  const a = useFourWheeler3dStore.getState().progress.adventure;
  return a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : undefined;
}

/** After the GPS is set: ask, but only when you're sitting in a Tesla. */
export function offerAutopilotTo(place: Place): boolean {
  const mode = useFourWheeler3dStore.getState().mode;
  if (!hasAutopilot(activeType()) || (mode !== "vehicle" && mode !== "aircraft")) return false;
  useAutopilotOffer.setState({ place });
  return true;
}

const close = () => useAutopilotOffer.setState({ place: null });

export function AutopilotOfferCard() {
  const place = useAutopilotOffer((s) => s.place);
  if (!place) return null;
  const yes = () => {
    close();
    engageAutopilot({ goal: { x: place.x, z: place.z }, label: place.label });
  };
  return (
    <div className="fw-buy-confirm fw-aircraft-offer" role="dialog" aria-modal="true" aria-label={AUTOPILOT_OFFER}>
      <div>
        <ReadAloudButton variant="icon" text={`${AUTOPILOT_OFFER} Going to ${place.label}.`} />
        <h3>{"\u{1F916}"} {AUTOPILOT_OFFER}</h3>
        <p>Going to {place.label}. It drives the fastest safe way and doesn&apos;t hit anything.</p>
        <button type="button" className="fw-offer-main" onClick={yes}>
          {"\u{1F916}"} Yes, take me there!
        </button>
        <button type="button" className="fw-offer-no" onClick={close}>
          No thanks, I&apos;ll drive
        </button>
      </div>
    </div>
  );
}
export default AutopilotOfferCard;
