import { create } from "zustand";
import { surfaceFactorAt, type ActivitiesProgress } from "./activities";
import type { AdventureProgress, AdventurePosition } from "./adventureTypes";
import { washHoldFactor } from "./carWash";
export type ActivityImpulse = { x: number; y: number; z: number };
/** A short visual burst on one yard prop: a flare, a puff of smoke, a wobble. */
export type YardEffect = { kind: string; until: number };
export const useActivitiesSession = create<{
  generation: number;
  nozzle: boolean;
  spraying: boolean;
  swingRemaining: number;
  swingId: string | null;
  /** Seesaw ride: seconds left and which seesaw you are on. */
  seesawRemaining: number;
  seesawId: string | null;
  /** Sitting down at the picnic table or under the umbrella. */
  sitRemaining: number;
  sitId: string | null;
  /** Prop you are currently standing on top of (treehouse deck). */
  perchId: string | null;
  /** Sandboxes that have a sandcastle in them for the rest of this session. */
  sandcastles: string[];
  /** Prop id -> game day it was last harvested, for once-a-day pickings. */
  claims: Record<string, number>;
  yardEffects: Record<string, YardEffect>;
  sprayBurst: number;
  liveActivities: ActivitiesProgress | null;
  debris: { id: string; x: number; y: number; z: number; kind: string }[];
  impulse: ActivityImpulse | null;
}>()(() => ({
  generation: 0,
  nozzle: false,
  spraying: false,
  swingRemaining: 0,
  swingId: null,
  seesawRemaining: 0,
  seesawId: null,
  sitRemaining: 0,
  sitId: null,
  perchId: null,
  sandcastles: [],
  claims: {},
  yardEffects: {},
  sprayBurst: 0,
  liveActivities: null,
  debris: [],
  impulse: null,
}));
export function takeActivityImpulse() {
  const v = useActivitiesSession.getState().impulse;
  if (v) useActivitiesSession.setState({ impulse: null });
  return v;
}
export function activityMovementLocked() {
  const s = useActivitiesSession.getState();
  return s.swingRemaining > 0 || s.seesawRemaining > 0 || s.sitRemaining > 0;
}
/** Light up a prop for a few seconds. YardProp reads this every frame. */
export function setYardEffect(id: string, kind: string, seconds: number) {
  useActivitiesSession.setState((s) => ({
    yardEffects: {
      ...s.yardEffects,
      [id]: { kind, until: Date.now() + seconds * 1000 },
    },
  }));
}
export function yardEffectActive(id: string, kind: string) {
  const effect = useActivitiesSession.getState().yardEffects[id];
  return Boolean(effect && effect.kind === kind && effect.until > Date.now());
}
/** Mutable transient transforms, rendered each frame; persisted fleet snapshots update every five seconds. */
export const trailerTransforms = new Map<
  string,
  { position: AdventurePosition; heading: number }
>();
/**
 * Set when a ride is righted (Vehicle.tsx): next step the towed trailer drops
 * straight into place behind the hitch, lined up, instead of swinging round
 * from wherever it was.
 */
export const trailerSnap = { pending: false };
export function resetActivitiesSession() {
  useActivitiesSession.setState((s) => ({
    generation: s.generation + 1,
    nozzle: false,
    spraying: false,
    swingRemaining: 0,
    swingId: null,
    seesawRemaining: 0,
    seesawId: null,
    sitRemaining: 0,
    sitId: null,
    perchId: null,
    sandcastles: [],
    claims: {},
    yardEffects: {},
    sprayBurst: 0,
    liveActivities: null,
    debris: [],
    impulse: null,
  }));
  trailerTransforms.clear();
}

export function activitySurfaceFactorAt(
  x: number,
  z: number,
  progress: AdventureProgress,
  snow = 0,
) {
  const live = useActivitiesSession.getState().liveActivities;
  // The car wash holds the ride to a crawl while the gantry works.
  return (
    surfaceFactorAt(
      x,
      z,
      live ? { ...progress, activities: live } : progress,
      snow,
    ) * washHoldFactor(x, z)
  );
}
