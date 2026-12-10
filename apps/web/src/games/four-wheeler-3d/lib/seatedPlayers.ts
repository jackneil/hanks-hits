/**
 * Multiplayer: the other players (and you) sitting in a car, by the car's
 * fleet id in this game and the seat. components/multiplayer/SharedCars.tsx
 * keeps it; components/models/CarDoorModel.tsx draws them in their seats, so
 * you always see each other inside (Hank: "You should always be able to see
 * each other's person on the vehicle or inside of the vehicle").
 * Session only, never in the save.
 */
import { create } from "zustand";

export type SeatedPlayer = { shirt: string; me?: boolean };
export const useSeatedPlayersStore = create<{ byRide: Record<string, Record<string, SeatedPlayer>> }>(() => ({ byRide: {} }));
