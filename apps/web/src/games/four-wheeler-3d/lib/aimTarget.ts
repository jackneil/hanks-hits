"use client";

/**
 * The live crosshair and carry state, shared by the scene (components/
 * CarryRuntime.tsx), the HUD (components/Crosshair.tsx) and the walker
 * (components/Player.tsx). Session only: nothing here is ever saved.
 *
 * The grass puller is an adapter so the grass code can plug in with one call:
 *
 *   registerGrassPuller({ canPull: canPullGrassAt, pull: pullGrassAt });
 */

import { create } from "zustand";
import type * as THREE from "three";

import {
  carriedKg,
  carrySpeedFactor,
  NO_TARGET,
  targetKey,
  weightClass,
  type AimTarget,
  type Carrying,
} from "./carry";

// ---------------------------------------------------------------------------
// GRASS ADAPTER
// ---------------------------------------------------------------------------

export type GrassPuller = {
  canPull: (x: number, z: number) => boolean;
  pull: (x: number, z: number) => void;
};

let grassPuller: GrassPuller | null = null;

/** Plug the grass code in. Returns a function that unplugs it. */
export function registerGrassPuller(puller: GrassPuller): () => void {
  grassPuller = puller;
  return () => {
    if (grassPuller === puller) grassPuller = null;
  };
}

export function canPullGrass(x: number, z: number): boolean {
  try {
    return grassPuller ? grassPuller.canPull(x, z) : false;
  } catch {
    return false;
  }
}

export function pullGrass(x: number, z: number): boolean {
  if (!grassPuller || !canPullGrass(x, z)) return false;
  grassPuller.pull(x, z);
  return true;
}

// ---------------------------------------------------------------------------
// LIVE STATE
// ---------------------------------------------------------------------------

export type AimState = {
  /** Show the "+" at all (on foot, no scope, no menu). */
  active: boolean;
  target: AimTarget;
  targetKey: string;
  carrying: Carrying;
  /** Seconds left in a too-heavy strain, 0 when not straining. */
  straining: boolean;
  /** A HUD tap asks the scene to act; the scene clears it. */
  request: { id: number; action: string } | null;
};

export const useAimStore = create<AimState>(() => ({
  active: false,
  target: NO_TARGET,
  targetKey: "none",
  carrying: null,
  straining: false,
  request: null,
}));

let requestId = 0;

/** The HUD button: ask the scene to do the current context action. */
export function requestCarryAction(action: string) {
  useAimStore.setState({ request: { id: ++requestId, action } });
}

/** Write the target only when it changes, so the HUD barely re-renders. */
export function setAimTarget(target: AimTarget) {
  const key = targetKey(target);
  const state = useAimStore.getState();
  if (state.targetKey === key) {
    // Same thing, new spot (grass moves under the crosshair): keep it fresh
    // without a redraw.
    state.target = target;
    return;
  }
  useAimStore.setState({ target, targetKey: key });
}

// ---------------------------------------------------------------------------
// WHAT THE WALKER READS
// ---------------------------------------------------------------------------

/** Live strain start time (performance.now ms), or -1. Read every physics step. */
export const strainLive = { since: -1 };

/** Walking pace right now, as a share of normal: slower the heavier, 0 while straining. */
export function carrySpeedNow(): number {
  if (strainLive.since >= 0) return 0;
  return carrySpeedFactor(carriedKg(useAimStore.getState().carrying));
}

/**
 * Pose the walker's arms for carrying: both arms out in front holding the
 * load, lower and shakier the heavier it is, and a hard shake while straining
 * at something too heavy. Called after the walk cycle sets the arms, so it
 * wins. Leaves the arms alone when your hands are empty.
 */
export function applyCarryPose(
  arms: Array<THREE.Group | null>,
  avatar: THREE.Group | null,
  nowMs: number,
) {
  const state = useAimStore.getState();
  const straining = strainLive.since >= 0;
  if (!state.carrying && !straining) return;
  const kg = carriedKg(state.carrying);
  const heavy = straining || weightClass(kg) === "heavy";
  const shake = straining
    ? Math.sin(nowMs / 22) * 0.07
    : heavy
      ? Math.sin(nowMs / 60) * 0.025
      : 0;
  // Straining reaches down to grab under the thing; carrying holds it at the chest.
  const reach = straining ? -0.55 : heavy ? -0.85 : -1.0;
  for (let i = 0; i < 2; i++) {
    const arm = arms[i];
    if (!arm) continue;
    arm.rotation.x = reach + (i ? shake : -shake);
  }
  // Lean back against a heavy load, or squat and pull on a strain.
  if (avatar) avatar.rotation.x += straining ? 0.18 : heavy ? -0.08 : 0;
}
