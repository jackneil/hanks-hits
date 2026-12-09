import { create } from "zustand";
import type { AdventurePosition } from "./adventureTypes";
import type { Gear } from "./gears";
import type { FishingSession } from "./fishing";
import type { RaceSession } from "./race";
import type { RailSession } from "./rail";
import type { SpaceSession } from "./space";
import type { RescuePhase } from "./rescue";

export type WorldPanel =
  | "phone"
  | "map"
  | "shop"
  | "garage"
  | "inventory"
  | "land"
  | "home"
  | "race"
  | "fishing"
  | "train"
  | "space"
  | "help"
  | "settings"
  | "trophies"
  | "activities"
  | "ride"
  | "sell"
  | "army"
  | null;
export type TravelMode =
  | "vehicle"
  | "foot"
  | "stand"
  | "deck"
  | "boat"
  | "aircraft"
  | "train"
  | "space"
  | "planet"
  | "mount"
  | "interior"
  | "parachute";
export type Waypoint = { id: string; label: string; x: number; z: number };
export type Interaction = {
  id: string;
  label: string;
  icon: string;
  kind: string;
  distance: number;
  ready: boolean;
};
/** A tagged animal lying in the field, waiting for the dog to go fetch it. */
export type Retrievable = {
  id: string;
  kind: "carcass";
  position: AdventurePosition;
  label: string;
};
export type InteriorState = {
  id: string;
  kind: string;
  returnPosition: AdventurePosition;
  rooms: number;
};

let nextRelocationId = 0;
let nextActionId = 0;

/** UI and world transitions are session state; ownership lives in the persisted game store. */
export const useAdventureSession = create<{
  generation: number;
  panel: WorldPanel;
  panelId: string | null;
  phoneApp: string | null;
  waypoint: Waypoint | null;
  interaction: Interaction | null;
  /** The store showpiece the look-at window is open on, by display id. */
  viewingDisplay: string | null;
  /** The shelf package the look-at window is open on, by catalog offer id. */
  viewingItem: string | null;
  /** The offer the "are you sure?" card is asking about, by offer id. */
  confirmBuy: string | null;
  interior: InteriorState | null;
  mountId: string | null;
  standId: string | null;
  /** Which gear the shifter is in. Every ride starts in DRIVE. */
  gear: Gear;
  scope: boolean;
  cameraPreset: number;
  lightsOn: boolean;
  dogTarget: AdventurePosition | null;
  dogPosition: AdventurePosition | null;
  retrievables: Retrievable[];
  transport: {
    vehicleId: string;
    speed: number;
    altitude: number;
    netDeployed: boolean;
    anchorDown: boolean;
    lightsOn: boolean;
    canopyOpen: boolean;
  } | null;
  fishing: FishingSession | null;
  race: RaceSession | null;
  milking: { progress: number; origin: AdventurePosition } | null;
  rail: RailSession | null;
  spaceflight: SpaceSession | null;
  /** A rescue chopper is fetching a ride that drove off the edge of the map. */
  rescue: { phase: RescuePhase } | null;
  captureView: (() => string) | null;
  /** A 2 second eat or chomp is playing. `until` is a Date.now() reading. */
  eating: { kind: "you" | "dog"; until: number } | null;
  /** The X on the hunger card hid it until this many game hours have passed. */
  hungerSnooze: { untilHours: number; critical: boolean } | null;
  /** Set the moment a meter hits empty. The HUD then shows the start-over card. */
  starved: "you" | "dog" | null;
  relocation: {
    id: number;
    position: AdventurePosition;
    heading: number;
  } | null;
  appliedFootRelocationId: number;
  playerSnapshot: AdventurePosition & { heading: number; speed: number };
  action: { id: number; name: string; payload?: string } | null;
  openPanel: (panel: WorldPanel, id?: string) => void;
  setPhoneApp: (app: string | null) => void;
  setWaypoint: (point: Waypoint | null) => void;
  setInteraction: (interaction: Interaction | null) => void;
  setViewingDisplay: (id: string | null) => void;
  setViewingItem: (id: string | null) => void;
  setConfirmBuy: (id: string | null) => void;
  setGear: (gear: Gear) => void;
  relocate: (position: AdventurePosition, heading?: number) => void;
  requestAction: (name: string, payload?: string) => void;
  reset: () => void;
}>((set) => ({
  generation: 0,
  panel: null,
  panelId: null,
  phoneApp: null,
  waypoint: null,
  interaction: null,
  viewingDisplay: null,
  viewingItem: null,
  confirmBuy: null,
  captureView: null,
  eating: null,
  hungerSnooze: null,
  starved: null,
  interior: null,
  mountId: null,
  standId: null,
  gear: "drive",
  scope: false,
  lightsOn: true,
  cameraPreset: 4,
  dogTarget: null,
  dogPosition: null,
  retrievables: [],
  relocation: null,
  appliedFootRelocationId: 0,
  transport: null,
  fishing: null,
  race: null,
  milking: null,
  rail: null,
  spaceflight: null,
  rescue: null,
  playerSnapshot: { x: -400, y: 3, z: 12, heading: 0, speed: 0 },
  action: null,
  openPanel: (panel, id) =>
    set({
      panel,
      panelId: id ?? null,
      phoneApp: null,
      ...(panel ? { scope: false } : {}),
    }),
  setPhoneApp: (phoneApp) => set({ phoneApp }),
  setWaypoint: (waypoint) => set({ waypoint, panel: null, phoneApp: null }),
  setInteraction: (interaction) => set({ interaction }),
  setViewingDisplay: (viewingDisplay) => set({ viewingDisplay }),
  setViewingItem: (viewingItem) =>
    // Opening or closing the window always drops a half-asked buy question.
    set({ viewingItem, confirmBuy: null }),
  setConfirmBuy: (confirmBuy) => set({ confirmBuy }),
  setGear: (gear) => set({ gear }),
  relocate: (position, heading = 0) =>
    set(() => ({
      relocation: {
        id: ++nextRelocationId,
        position: { x: position.x, y: position.y, z: position.z },
        heading,
      },
      playerSnapshot: {
        x: position.x,
        y: position.y,
        z: position.z,
        heading,
        speed: 0,
      },
    })),
  requestAction: (name, payload) =>
    set({ action: { id: ++nextActionId, name, payload } }),
  reset: () =>
    set((s) => ({
      generation: s.generation + 1,
      eating: null,
      hungerSnooze: null,
      starved: null,
      panel: null,
      panelId: null,
      phoneApp: null,
      waypoint: null,
      interaction: null,
      viewingDisplay: null,
      viewingItem: null,
      confirmBuy: null,
      interior: null,
      mountId: null,
      standId: null,
      gear: "drive",
      scope: false,
      lightsOn: true,
      cameraPreset: 4,
      relocation: null,
      appliedFootRelocationId: 0,
      action: null,
      dogTarget: null,
      dogPosition: null,
      retrievables: [],
      transport: null,
      fishing: null,
      race: null,
      milking: null,
      rail: null,
      spaceflight: null,
      rescue: null,
    })),
}));
