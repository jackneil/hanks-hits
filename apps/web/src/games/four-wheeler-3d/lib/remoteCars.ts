/**
 * Multiplayer: other players' rides you can walk up to, as fleet rides, so
 * the same door, trunk, hood, back and seat prompts work at them
 * (lib/carDoors.ts, lib/backDoors.ts). components/multiplayer/SharedCars.tsx
 * keeps this up to date and answers the presses; alone it is empty.
 */
import type { FleetVehicle } from "./adventureTypes";

let cars: Record<string, FleetVehicle> = {};
let taken: (fleetId: string, seat: string) => boolean = () => false;
let press: (action: "toggle" | "sit" | "back", fleetId: string, part: string) => void = () => {};

export function setRemoteCars(next: Record<string, FleetVehicle>, seatTaken: (fleetId: string, seat: string) => boolean) {
  cars = next;
  taken = seatTaken;
}
/** Other players' rides near enough to matter, by their fleet id in this game. */
export const remoteCarsNow = (): Readonly<Record<string, FleetVehicle>> => cars;
export const isRemoteCar = (fleetId: string) => Object.hasOwn(cars, fleetId);
/** A seat somebody sits in, or one you may not take (the wheel, when they did not say yes). */
export const remoteSeatTaken = (fleetId: string, seat: string) => taken(fleetId, seat);

export function setRemoteCarPress(handler: typeof press) {
  press = handler;
}
/** A door, lid, back or seat pressed at another player's ride. */
export function pressRemoteCar(action: "toggle" | "sit" | "back", fleetId: string, part: string) {
  press(action, fleetId, part);
}

/** Your fleet plus the other players' rides (for the prompts), cached per pair of objects. */
let cache: { own: unknown; remote: unknown; both: Record<string, FleetVehicle> } | null = null;
export function withRemoteCars<A extends { fleet: Record<string, FleetVehicle> }>(a: A): A {
  if (!Object.keys(cars).length) return a;
  // Your own rides first, so a tie at the same spot is yours.
  if (cache?.own !== a.fleet || cache.remote !== cars) cache = { own: a.fleet, remote: cars, both: { ...a.fleet, ...cars } };
  return { ...a, fleet: cache.both };
}
