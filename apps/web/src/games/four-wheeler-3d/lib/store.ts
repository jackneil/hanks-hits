import { bindPersistedStore } from "@/lib/owner-bound-progress";
import { isVisitorRide } from "./borrowedRides";
import { createOwnerPersistStorage } from "@/lib/owner-bound-progress/persistStorage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { stampIfChanged } from "@/shared/lib/progressStamp";
import { defineUntouchedProgress, markSaved, settleOnLoad } from "@/shared/lib/untouchedProgress";

import {
  createAdventureProgress,
  type AdventureProgress,
} from "./adventureTypes";
import { useAdventureSession, type TravelMode } from "./adventureSession";
import { migrateProgress, savedRider } from "./migration";
import { resetActivitiesSession } from "./activitiesSession";
import { FISH_TYPES, START_MONEY } from "./constants";
import {
  advanceClock,
  rollWeather,
  sleepWake,
  updateSnowLevel,
  type Weather,
} from "./dayNight";

// ============================================================================
// TYPES
// ============================================================================

/**
 * Everything that syncs to the cloud. The index signature keeps the type
 * compatible with AppProgressData, the same way monster-truck does it.
 */

/**
 * Your progress without a friend's ride you are driving right now
 * (multiplayer, lib/borrowedRides.ts): it is theirs, so it never goes in your
 * save, here or in the cloud. Saved while driving it, you wake up on foot.
 */
export function withoutVisitorRides(progress: FourWheeler3dProgress): FourWheeler3dProgress {
  const a = progress.adventure;
  const ids = Object.keys(a.fleet).filter(isVisitorRide);
  if (!ids.length) return progress;
  const fleet = { ...a.fleet };
  for (const id of ids) delete fleet[id];
  const onIt = a.activeVehicleId !== null && ids.includes(a.activeVehicleId);
  return {
    ...progress,
    adventure: {
      ...a,
      fleet,
      ...(onIt ? { activeVehicleId: null, rider: a.rider ? { ...a.rider, mode: "foot" as const } : a.rider } : {}),
    },
  };
}

export type FourWheeler3dProgress = {
  [key: string]: unknown;
  adventure: AdventureProgress;
  money: number;
  totalEarned: number;
  ownedVehicles: string[]; // vehicle ids
  currentVehicle: string;
  paint: string; // hex color
  trophies: number; // skulls on the wall
  fishCaught: Record<string, number>; // little, middle, big, huge, rainbow
  biggestFish: string;
  bestRaceTimeMs: number; // 0 = none
  racesWon: number;
  airPoints: number;
  land: Record<string, { size: number; slots: string[] }>; // plot id -> built
  hunger: number; // 0..100
  day: number;
  timeOfDay: number; // 0..24
  weather: string;
  settings: { soundEnabled: boolean; tiltEnabled: boolean; helmetCam: boolean };
  /** The secret money code was entered: cash refills whenever it runs low. */
  unlimitedMoney: boolean;
  /**
   * Set on every save from #106 on. It marked a one-time welcome-back
   * top-up that Hank turned off ("if you've started a bunch of times, you
   * should not get a welcome-back gift, because then everybody would just
   * try to come on and off... and make money"). Only a new game (or
   * Restart) starts with $20,000; a loaded save keeps its own money. Kept so
   * the save's shape, its schema and its merge rule stay the same.
   */
  starterTopUp?: boolean;
  lastModified: number;
};

/** Where the secret code puts your wallet, and where it refills to. */
export const UNLIMITED_MONEY = 999_999_999;
/** Under this much cash, an unlocked wallet fills right back up. */
export const UNLIMITED_REFILL_BELOW = 10_000;

/** Applies the unlimited-money rule after any change to the wallet. */
export function withUnlimitedMoney(
  progress: FourWheeler3dProgress,
): FourWheeler3dProgress {
  if (progress.unlimitedMoney && progress.money < UNLIMITED_REFILL_BELOW)
    return { ...progress, money: UNLIMITED_MONEY };
  return progress;
}

/** What the player is controlling right now. */
export type RideMode = TravelMode;

export interface FourWheeler3dState {
  progress: FourWheeler3dProgress;

  // Session-only state. `partialize` keeps all of this out of storage.
  isPaused: boolean;
  hasStarted: boolean;
  mode: RideMode;
  hint: string | null;
  /**
   * How deep the snow lies, 0 to 1. It is session only on purpose: a fresh
   * ride starts on clear ground rather than in yesterday's drifts.
   */
  snowLevel: number;

  /**
   * The live clock, 0 to 24. This is the one every part of the scene reads.
   * It is session state so a ticking minute hand never touches the saved
   * progress, which is polled and uploaded whenever it changes.
   */
  clock: number;

  /** Real seconds since the clock was last written into progress. */
  clockSinceFlush: number;

  /**
   * When the current boost runs out, as a millisecond clock reading. Zero
   * means no boost. It is written twice per boost, never every frame, so the
   * heads up display can watch it without slowing the ride down.
   */
  nosUntil: number;
}

export interface FourWheeler3dActions {
  // Cloud sync
  getProgress: () => FourWheeler3dProgress;
  setProgress: (data: FourWheeler3dProgress) => void;

  // Atomic gameplay edits preserve a single save and lastModified timestamp.
  // An edit that changes nothing keeps the time (shared/lib/progressStamp.ts).
  updateProgress: (
    update: (progress: FourWheeler3dProgress) => FourWheeler3dProgress,
  ) => void;
  // Economy
  addMoney: (delta: number) => void;
  unlockUnlimitedMoney: () => void;

  // Session
  setPaused: (paused: boolean) => void;
  setHasStarted: (started: boolean) => void;
  setMode: (mode: RideMode) => void;
  setHint: (hint: string | null) => void;
  resetSession: () => void;

  /**
   * Wipe back to a brand-new game. Used when the kid or the dog starves: the
   * saved world, the fleet, the land and the cash all go back to day one.
   * Only the comfort settings (sound, tilt, helmet cam) carry over.
   */
  startOver: () => void;

  /**
   * Move the world clock forward by `dtSeconds` of real time. One real second
   * is one game minute. At midnight the day counts up and the weather rolls.
   *
   * Only the session clock moves on a normal tick. Progress is written on a
   * day rollover and once per game hour, so the cloud sync is not woken by a
   * minute hand it does not need to save.
   */
  tick: (dtSeconds: number) => void;

  /** Copy the saved clock into the session clock, on mount. */
  seedClock: () => void;

  /** Write the live clock into progress. Used on pause and on leaving. */
  flushClock: () => void;

  /** Jump the clock: sleeping in the house (a player action), and the development ?tod= parameter. */
  setTimeOfDay: (timeOfDay: number) => void;

  /**
   * Sleep until `wakeHour` (the bed's wake-up picker). Past midnight it is
   * tomorrow: the day counts up once and the weather rolls, like the clock
   * running over midnight does. Returns true when it was a new day.
   */
  sleepUntil: (wakeHour: number) => boolean;

  /**
   * Start the boost. Returns false when a boost is already running, which is
   * what keeps it from being held down forever.
   */
  startNos: () => boolean;

  /** End the boost early. */
  clearNos: () => void;

  // Settings
  updateSettings: (partial: Partial<FourWheeler3dProgress["settings"]>) => void;
}

// ============================================================================
// DEFAULTS
// ============================================================================

export const defaultProgress: FourWheeler3dProgress = {
  adventure: createAdventureProgress(),
  money: START_MONEY,
  totalEarned: 0,
  ownedVehicles: ["atv"],
  currentVehicle: "atv",
  paint: "#e63946",
  trophies: 0,
  fishCaught: Object.fromEntries(FISH_TYPES.map((type) => [type, 0])),
  biggestFish: "",
  bestRaceTimeMs: 0,
  racesWon: 0,
  airPoints: 0,
  land: {},
  hunger: 0,
  day: 1,
  timeOfDay: 8,
  weather: "sunny",
  settings: { soundEnabled: true, tiltEnabled: false, helmetCam: false },
  unlimitedMoney: false,
  // Kept for the save's shape (see the type above).
  starterTopUp: true,
  lastModified: 0,
};

const defaultSession = {
  isPaused: false,
  hasStarted: false,
  mode: "vehicle" as RideMode,
  hint: null,
  snowLevel: 0,
  clock: defaultProgress.timeOfDay,
  clockSinceFlush: 0,
  nosUntil: 0,
};

/** How long one boost lasts, in seconds. The 2D game uses the same 3. */
export const NOS_SECONDS = 3;

/**
 * One game hour of real time. The clock is saved this often, plus whenever a
 * new day starts, the game is paused, or the page goes away.
 */
const CLOCK_FLUSH_SECONDS = 60;

/** A fresh copy, so no two stores ever share the nested objects. */
function createDefaultProgress(): FourWheeler3dProgress {
  return {
    ...defaultProgress,
    adventure: createAdventureProgress(),
    ownedVehicles: [...defaultProgress.ownedVehicles],
    fishCaught: { ...defaultProgress.fishCaught },
    land: {},
    settings: { ...defaultProgress.settings },
  };
}

/**
 * Untouched progress (shared/lib/untouchedProgress.ts). The rider's place,
 * the places of the vehicles and the world clock change with no choice of
 * the player: the code before the sync-time fix saved the rider on pagehide
 * of a ride that never started, and the clock moved by itself.
 */
const UNTOUCHED = defineUntouchedProgress("four-wheeler-3d", {
  defaults: migrateProgress(createDefaultProgress()),
  ignore: ["rider", "position", "heading", "parked", "timeOfDay", "day", "weather", "soundEnabled", "tiltEnabled", "helmetCam"],
  progressOf: (saved) => migrateProgress(saved.progress as FourWheeler3dProgress),
});

// ============================================================================
// STORE
// ============================================================================

export const useFourWheeler3dStore = create<
  FourWheeler3dState & FourWheeler3dActions
>()(
  persist(
    (set, get) => ({
      progress: createDefaultProgress(),
      ...defaultSession,

      // A friend's ride you are driving (multiplayer) is never in your save.
      getProgress: () => withoutVisitorRides(get().progress),

      setProgress: (data) => {
        resetActivitiesSession();
        useAdventureSession.getState().reset();
        const progress = migrateProgress(data),
          rider = savedRider(progress.adventure);
        set({
          progress,
          mode: rider.mode,
          clock: progress.timeOfDay,
          clockSinceFlush: 0,
        });
        useAdventureSession.getState().relocate(rider.position, rider.heading);
      },
      updateProgress: (update) =>
        set((state) => ({
          progress: stampIfChanged(
            state.progress,
            withUnlimitedMoney(update(state.progress)),
          ),
        })),

      addMoney: (delta) =>
        set((state) => ({
          progress: stampIfChanged(
            state.progress,
            withUnlimitedMoney({
            ...state.progress,
            // Money never goes below zero. Hunger and repairs take carried
            // cash only, so the kid can never owe anything.
            money: Math.max(0, state.progress.money + delta),
            totalEarned:
              delta > 0
                ? state.progress.totalEarned + delta
                : state.progress.totalEarned,
            }),
          ),
        })),
      unlockUnlimitedMoney: () =>
        set((state) => ({
          progress: stampIfChanged(state.progress, {
            ...state.progress,
            unlimitedMoney: true,
            money: UNLIMITED_MONEY,
          }),
        })),

      tick: (dtSeconds) =>
        set((state) => {
          const { timeOfDay, newDay } = advanceClock(state.clock, dtSeconds);
          const weather = newDay
            ? rollWeather(Math.random, state.progress.day + 1)
            : (state.progress.weather as Weather);
          const snowLevel = updateSnowLevel(
            state.snowLevel,
            weather,
            dtSeconds,
          );

          // A new day is real news: the day counts up, the weather changes,
          // and the kid gets a hint about it. That is worth a save. The
          // clock runs while the ride is open, so it keeps the time (a
          // continuous change, see shared/lib/progressStamp.ts): a stamp
          // made an idle ride newer than what the kid did on another
          // device. The clock reaches the account with the next action.
          if (newDay) {
            return {
              clock: timeOfDay,
              clockSinceFlush: 0,
              snowLevel,
              hint: `🌤️ A new day! It is ${weather}.`,
              progress: {
                ...state.progress,
                timeOfDay,
                day: state.progress.day + 1,
                weather,
              },
            };
          }

          const sinceFlush = state.clockSinceFlush + dtSeconds;
          if (sinceFlush >= CLOCK_FLUSH_SECONDS) {
            return {
              clock: timeOfDay,
              clockSinceFlush: 0,
              snowLevel,
              progress: {
                ...state.progress,
                timeOfDay,
              },
            };
          }

          // The usual tick: the session clock moves, nothing is saved.
          return { clock: timeOfDay, clockSinceFlush: sinceFlush, snowLevel };
        }),

      seedClock: () =>
        set((state) => ({
          clock: state.progress.timeOfDay,
          clockSinceFlush: 0,
        })),

      // A pause, a hidden tab or the page going away saves the clock. It
      // keeps the time: the clock is a continuous change.
      flushClock: () =>
        set((state) => {
          if (state.clock === state.progress.timeOfDay) return {};
          return {
            clockSinceFlush: 0,
            progress: {
              ...state.progress,
              timeOfDay: state.clock,
            },
          };
        }),

      setTimeOfDay: (timeOfDay) =>
        set((state) => {
          const wrapped = ((timeOfDay % 24) + 24) % 24;
          return {
            clock: wrapped,
            clockSinceFlush: 0,
            // Sleeping in the house (a player's choice) sets the clock.
            progress:
              wrapped === state.progress.timeOfDay
                ? state.progress
                : { ...state.progress, timeOfDay: wrapped, lastModified: Date.now() },
          };
        }),

      sleepUntil: (wakeHour) => {
        const { timeOfDay, newDay } = sleepWake(get().clock, wakeHour);
        // Sleeping is a player's choice: a stamp when it changed the save.
        set((state) => ({
          clock: timeOfDay,
          clockSinceFlush: 0,
          progress: stampIfChanged(state.progress, {
            ...state.progress,
            timeOfDay,
            ...(newDay && {
              day: state.progress.day + 1,
              weather: rollWeather(Math.random, state.progress.day + 1),
            }),
          }),
        }));
        return newDay;
      },

      startNos: () => {
        const now = Date.now();
        if (get().nosUntil > now) return false;
        set({ nosUntil: now + NOS_SECONDS * 1000 });
        return true;
      },

      clearNos: () => set({ nosUntil: 0 }),

      setPaused: (paused) => set({ isPaused: paused }),
      setHasStarted: (started) => set({ hasStarted: started }),
      setMode: (mode) => set({ mode }),
      setHint: (hint) => set({ hint }),

      // Clears the run only. Money, vehicles, land and trophies stay saved.
      resetSession: () => {
        const progress = get().progress;
        set({
          ...defaultSession,
          mode: savedRider(progress.adventure).mode,
          clock: progress.timeOfDay,
        });
      },

      // Starving is a full restart: the save on this device is overwritten and
      // the new `lastModified` is what tells the cloud sync to upload it.
      startOver: () => {
        resetActivitiesSession();
        useAdventureSession.getState().reset();
        const before = get().progress;
        // A stamp when there was something to wipe (shared/lib/progressStamp.ts).
        const progress = stampIfChanged(before, {
          ...createDefaultProgress(),
          settings: { ...before.settings },
          lastModified: before.lastModified,
        });
        const rider = savedRider(progress.adventure);
        set({
          ...defaultSession,
          progress,
          mode: rider.mode,
          clock: progress.timeOfDay,
        });
        useAdventureSession.getState().relocate(rider.position, rider.heading);
      },

      updateSettings: (partial) =>
        set((state) => ({
          progress: stampIfChanged(state.progress, {
            ...state.progress,
            settings: { ...state.progress.settings, ...partial },
          }),
        })),
    }),
    {
      storage: createOwnerPersistStorage("four-wheeler-3d-game-state", "four-wheeler-3d"),
      skipHydration: true,
      name: "four-wheeler-3d-game-state",
      partialize: (state) => markSaved({ progress: withoutVisitorRides(state.progress) }),
      // A save of the code before the sync-time fix first gets the real
      // time of its progress. The version stays, so that code still loads a
      // new save (shared/lib/untouchedProgress.ts).
      merge: settleOnLoad<FourWheeler3dState & FourWheeler3dActions>(UNTOUCHED, (saved, current) => {
        const progress = (
          saved as { progress?: FourWheeler3dProgress } | undefined
        )?.progress;
        if (!progress) return current;
        const migrated = migrateProgress({
          ...current.progress,
          ...progress,
          adventure: progress.adventure,
        });
        return {
          ...current,
          progress: migrated,
          mode: savedRider(migrated.adventure).mode,
          clock: migrated.timeOfDay,
          clockSinceFlush: 0,
        };
      }),
    },
  ),
);

bindPersistedStore("four-wheeler-3d-game-state", useFourWheeler3dStore.persist, () => useFourWheeler3dStore.setState({}));
