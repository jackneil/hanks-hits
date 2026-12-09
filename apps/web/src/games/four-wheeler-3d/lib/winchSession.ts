/**
 * The live winch: whose cable is out, what it is hooked to, and how hard it
 * is pulling. Session only: nothing here is saved. The rules live in
 * lib/winch.ts; components/Winch.tsx runs it and components/ui/WinchButtons.tsx
 * shows the buttons.
 */
import { create } from "zustand";
import { leash, type Anchor, type PullOutcome } from "./winch";

export type WinchPhase = "none" | "holding" | "attached";

export type WinchState = {
  phase: WinchPhase;
  /** The ride whose winch is out. */
  rideId: string | null;
  anchor: Anchor | null;
  /** On foot at the front of this ride: "W Open Winch" is offered. */
  canOpen: string | null;
  /** Holding the hook near something it can go on. */
  target: Anchor | null;
  /** True while you are in a ride that can winch this cable in. */
  inControl: boolean;
  /** The Winch in button (or K) is held. */
  reeling: boolean;
  /** 0..1+ on the strain meter. */
  strain: number;
  outcome: PullOutcome | null;
  /**
   * When a hooked cable last came off (ms), so the buttons can hold their
   * place for a moment: a finger still pressing "Winch in" must never land
   * on "Hop off" as the winch buttons go away.
   */
  releasedAt: number;
};

const initial: WinchState = {
  phase: "none",
  rideId: null,
  anchor: null,
  canOpen: null,
  target: null,
  inControl: false,
  reeling: false,
  strain: 0,
  outcome: null,
  releasedAt: 0,
};

export const useWinch = create<WinchState>(() => ({ ...initial }));

/** Read every physics step by the walker: where the cable comes off the drum. */
export const winchLive = {
  /** The drum, while the hook is in your hand. */
  drum: null as { x: number; z: number } | null,
  /** Set when the cable tugged you back; the scene shows a hint and clears it. */
  tugged: false,
  /** How far this winch's cable reaches (lib/winchTier.ts: longer when upgraded). */
  cable: 30,
};

/**
 * While you winch in from inside a ride, that ride holds still like it has
 * the brakes on (components/Vehicle.tsx reads this), so it does not roll
 * toward whatever it is pulling. Hooked to a tree or rock, it instead rolls
 * slowly toward it at (vx, vz).
 */
export const winchBrake = {
  rideId: null as string | null,
  /** Ground speed to hold instead of standing still: towing to a tree. */
  vx: 0,
  vz: 0,
};

/** A press of W shorter than this is a tap (open the winch); longer is walking. */
export const WINCH_TAP_MS = 250;
export const isWinchTap = (heldMs: number) => heldMs >= 0 && heldMs < WINCH_TAP_MS;

export function openWinch(rideId: string) {
  useWinch.setState({
    phase: "holding",
    rideId,
    anchor: null,
    target: null,
    canOpen: null,
    reeling: false,
    strain: 0,
    outcome: null,
  });
}

export function attachHook(anchor: Anchor) {
  const s = useWinch.getState();
  if (s.phase !== "holding" || !s.rideId) return false;
  useWinch.setState({ phase: "attached", anchor, target: null });
  winchLive.drum = null;
  return true;
}

/** Put the hook away: drop it, or unhook the cable. Back on the drum. */
export function stowWinch() {
  winchLive.drum = null;
  winchBrake.rideId = null;
  const wasHooked = useWinch.getState().phase === "attached";
  useWinch.setState({ ...initial, releasedAt: wasHooked ? Date.now() : 0 });
}

export function setReeling(reeling: boolean) {
  if (useWinch.getState().reeling !== reeling) useWinch.setState({ reeling });
}

/**
 * Keep the walker within the cable's reach of the drum. Called by
 * components/Player.tsx with the spot it is about to move to.
 */
export function applyWinchLeash(next: { x: number; z: number }) {
  const drum = winchLive.drum;
  if (!drum) return;
  const held = leash(drum, next, winchLive.cable);
  if (!held.tugged) return;
  next.x = held.x;
  next.z = held.z;
  winchLive.tugged = true;
}

/** Holding the hook: the right arm reaches out in front with it. */
export function applyWinchPose(arms: Array<{ rotation: { x: number } } | null>) {
  if (useWinch.getState().phase !== "holding") return;
  if (arms[1]) arms[1].rotation.x = -0.95;
}
