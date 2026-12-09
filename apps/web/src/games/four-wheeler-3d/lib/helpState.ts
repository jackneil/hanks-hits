import { create } from "zustand";
import { useAdventureSession } from "./adventureSession";

/**
 * Small UI state for the Help window and the aircraft cards.
 * Kept out of the save: none of it needs to survive a reload.
 */
/** What just became flyable: the whole package, or one starter aircraft. */
export type ReadyKind = "package" | "plane" | "heli";
type HelpState = {
  /** A question to ask the moment Help opens (from an Ask Question button). */
  question: string | null;
  /** Bumps on every openHelp, so asking the same question twice still asks. */
  asked: number;
  /** The "ready to fly" card: the whole package, or one aircraft. */
  aircraftReady: false | ReadyKind;
  /** The buy card at a locked starter aircraft: that aircraft's fleet id. */
  aircraftOffer: string | null;
};
export const useHelpState = create<HelpState>(() => ({
  question: null,
  asked: 0,
  aircraftReady: false,
  aircraftOffer: null,
}));

/** Open Help, optionally with a question already asked. */
export function openHelp(question?: string) {
  useHelpState.setState((s) => ({
    question: question ?? null,
    asked: s.asked + 1,
    aircraftReady: false,
    aircraftOffer: null,
  }));
  const session = useAdventureSession.getState();
  session.setConfirmBuy(null);
  session.setViewingItem(null);
  session.openPanel("help");
}

export function showAircraftReady(kind: ReadyKind = "package") {
  useHelpState.setState({ aircraftReady: kind, aircraftOffer: null });
}
export function hideAircraftReady() {
  useHelpState.setState({ aircraftReady: false });
}
export function showAircraftOffer(vehicleId: string) {
  useHelpState.setState({ aircraftOffer: vehicleId, aircraftReady: false });
}
export function hideAircraftOffer() {
  useHelpState.setState({ aircraftOffer: null });
}
