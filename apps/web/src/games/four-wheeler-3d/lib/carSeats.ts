/**
 * Who sits where in a car (lib/carDoors.ts specs), and the inside view.
 *
 * Hank: "You walk up to the car after you've opened the door, and then you
 * should be able to click 'Sit Down'. Multiple people can sit in one, like
 * two back seats or two front seats." He picked friends and family (game
 * people who ride along) and his dog for the other seats.
 *
 * - The driver's seat drives; any other seat makes you a passenger, and the
 *   ride stays put until someone sits behind the wheel.
 * - Seated as the driver, "Invite a rider" fills the next empty seat with a
 *   friendly game character (never a real name), and the dog can hop in too.
 *   "Riders out" lets them all out.
 * - All of it is this session only, on the global object like the doors, so
 *   nothing here is ever in the save.
 *
 * The inside view sits the camera at the eyes of your seat; drag (or one
 * finger on a phone) to look round the cabin, about 150 degrees each way.
 */
import { create } from "zustand";
import { carDoorSpec, type CarDoorSpec, type CarSeat } from "./carDoors";
import { useFourWheeler3dStore } from "./store";

/** The people (and the dog) who ride along. Generic, kid-safe names only. */
export type RiderKind = "friend" | "grandpa" | "grandma" | "cousin" | "buddy" | "auntie" | "dog";

export const RIDERS: Record<RiderKind, { name: string; emoji: string; shirt: string; pants: string; small?: boolean; gray?: boolean; long?: boolean }> = {
  friend: { name: "Friend", emoji: "\u{1F9D2}", shirt: "#3a7bd5", pants: "#2c3a4a", small: true },
  grandpa: { name: "Grandpa", emoji: "\u{1F474}", shirt: "#6d8b4a", pants: "#5a4a3a", gray: true },
  grandma: { name: "Grandma", emoji: "\u{1F475}", shirt: "#b0528a", pants: "#3e3a46", gray: true, long: true },
  cousin: { name: "Cousin", emoji: "\u{1F9D1}", shirt: "#e8892b", pants: "#30343a", small: true },
  buddy: { name: "Buddy", emoji: "\u{1F466}", shirt: "#2aa86a", pants: "#2c3a4a", small: true },
  auntie: { name: "Auntie", emoji: "\u{1F469}", shirt: "#d94b4b", pants: "#2f3440", long: true },
  dog: { name: "your dog", emoji: "\u{1F436}", shirt: "#6b4a2c", pants: "#6b4a2c" },
};
/** Who "Invite a rider" brings next, round and round. */
export const INVITE_ORDER: readonly Exclude<RiderKind, "dog">[] = ["friend", "grandpa", "grandma", "cousin", "buddy", "auntie"];

export type SeatState = {
  /** Fleet id -> seat id -> who is sitting there. */
  riders: Record<string, Record<string, RiderKind>>;
  /** Where you are sitting, when you are in a car with doors. */
  player: { rideId: string; seat: string } | null;
  /** The next friend "Invite a rider" brings. */
  nextInvite: number;
};
const useFreshCarSeats = create<SeatState>(() => ({ riders: {}, player: null, nextInvite: 0 }));
type SeatStore = typeof useFreshCarSeats;
const holder = globalThis as typeof globalThis & { __fw3dCarSeats?: SeatStore };
export const useCarSeats: SeatStore = (holder.__fw3dCarSeats ??= useFreshCarSeats);

export function resetCarSeats() {
  useCarSeats.setState({ riders: {}, player: null, nextInvite: 0 });
}

/** Who sits in a seat (a rider kind, "you", or nobody). */
export function seatOccupant(s: SeatState, rideId: string, seat: string): RiderKind | "you" | null {
  if (s.player?.rideId === rideId && s.player.seat === seat) return "you";
  return s.riders[rideId]?.[seat] ?? null;
}
export const seatTaken = (s: SeatState, rideId: string, seat: string) => seatOccupant(s, rideId, seat) !== null;

/** The driver's seat of a spec. */
export const driverSeat = (spec: CarDoorSpec): CarSeat => spec.seats.find((x) => x.driver) ?? spec.seats[0];

/** The empty seats of a ride, front first, then the back (left to right). */
export function freeSeats(s: SeatState, rideId: string, spec: CarDoorSpec): CarSeat[] {
  return spec.seats.filter((x) => !seatTaken(s, rideId, x.id));
}

/** Sit you in one seat of a ride (any rider there hops over first, so nobody sits on anybody). */
export function sitPlayer(rideId: string, seat: string): SeatState {
  useCarSeats.setState((s) => {
    const mine = { ...(s.riders[rideId] ?? {}) };
    delete mine[seat];
    return { player: { rideId, seat }, riders: { ...s.riders, [rideId]: mine } };
  });
  return useCarSeats.getState();
}
/** You got out (or into another ride). */
export function standPlayer() {
  if (useCarSeats.getState().player) useCarSeats.setState({ player: null });
}
/** True while you sit in a seat that is not the driver's: the ride does not move for you. */
export function isPassenger(type: string | undefined, rideId: string | null | undefined, s: SeatState = useCarSeats.getState()): boolean {
  if (!s.player || !rideId || s.player.rideId !== rideId) return false;
  const spec = carDoorSpec(type ?? "");
  if (!spec) return false;
  return !spec.seats.find((x) => x.id === s.player!.seat)?.driver;
}

/** The modes where you are aboard a ride whose motor could run. */
const RIDING = new Set(["vehicle", "boat", "aircraft"]);

/**
 * Is the motor running for you? Only the driver's seat turns a ride on
 * (Hank: "Car should not turn on if you sit in the back seat, only if you
 * sit in the front seat"). A passenger seat, front or back, leaves it off:
 * no engine sound, no fuel burn, no driving. Riders never change it, and
 * rides without seats (quad, boat, plane) run as soon as you are aboard.
 */
export function engineOn(
  mode: string,
  type: string | undefined,
  rideId: string | null | undefined,
  s: Pick<SeatState, "player"> = useCarSeats.getState(),
): boolean {
  return RIDING.has(mode) && !isPassenger(type, rideId, s as SeatState);
}

/** `engineOn` for the ride you are aboard, kept live for React (the engine sound). */
export function useEngineOn(): boolean {
  const player = useCarSeats((s) => s.player);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const rideId = useFourWheeler3dStore((s) => s.progress.adventure.activeVehicleId);
  const type = useFourWheeler3dStore((s) => s.progress.adventure.fleet[s.progress.adventure.activeVehicleId ?? ""]?.type);
  return engineOn(mode, type, rideId, { player });
}

export type InviteResult = { ok: boolean; kind?: RiderKind; seat?: string; message: string };

/**
 * Fill the next empty seat. `who` is "friend" for the next friend in line,
 * or "dog". The driver's seat is never given away.
 */
export function inviteRider(rideId: string, type: string, who: "friend" | "dog" = "friend"): InviteResult {
  const spec = carDoorSpec(type);
  if (!spec) return { ok: false, message: "This ride has no seats to share." };
  const s = useCarSeats.getState();
  const riders = s.riders[rideId] ?? {};
  if (who === "dog" && Object.values(riders).includes("dog")) return { ok: false, message: "\u{1F436} Your dog is already riding along!" };
  const seat = freeSeats(s, rideId, spec).find((x) => !x.driver);
  if (!seat) return { ok: false, message: "Every seat is full! \u{1F697}" };
  const kind: RiderKind = who === "dog" ? "dog" : INVITE_ORDER[s.nextInvite % INVITE_ORDER.length];
  useCarSeats.setState({
    riders: { ...s.riders, [rideId]: { ...riders, [seat.id]: kind } },
    nextInvite: who === "dog" ? s.nextInvite : s.nextInvite + 1,
  });
  const where = seat.row === "back" ? "the back seat" : "the front seat";
  return {
    ok: true,
    kind,
    seat: seat.id,
    message: kind === "dog" ? `\u{1F436} Your dog jumped into ${where}! Woof!` : `${RIDERS[kind].emoji} ${RIDERS[kind].name} hopped into ${where}!`,
  };
}

/** Everybody out of one ride. Returns how many got out. */
export function ridersOut(rideId: string): number {
  const s = useCarSeats.getState();
  const n = Object.keys(s.riders[rideId] ?? {}).length;
  if (n) {
    const riders = { ...s.riders };
    delete riders[rideId];
    useCarSeats.setState({ riders });
  }
  return n;
}
export const ridersIn = (s: SeatState, rideId: string) => Object.keys(s.riders[rideId] ?? {}).length;
/** True when the dog is sitting in any car. */
export const dogRiding = (s: SeatState) => Object.values(s.riders).some((r) => Object.values(r).includes("dog"));
/** Which ride the dog sits in, if any. */
export function dogRide(s: SeatState): string | null {
  for (const [id, r] of Object.entries(s.riders)) if (Object.values(r).includes("dog")) return id;
  return null;
}

// ---------------------------------------------------------------------------
// The inside view.
// ---------------------------------------------------------------------------

/** How far you can turn your head from straight ahead, each way (about 150 degrees). */
export const INSIDE_YAW_MAX = (150 * Math.PI) / 180;
/** Look down at the dash or up at the roof, but no further. */
export const INSIDE_PITCH_DOWN = 0.75;
export const INSIDE_PITCH_UP = 0.5;
/** Drag the whole screen width to turn this far (radians). */
export const INSIDE_DRAG_YAW = Math.PI * 1.1;
export const INSIDE_DRAG_PITCH = 1.6;

/** Where your head is turned in the inside view (radians, left and up positive). */
export const insideLook = { yaw: 0, pitch: 0, idle: 0 };

/** Keep a head turn inside what a seat belt allows. */
export function clampLook(yaw: number, pitch: number): { yaw: number; pitch: number } {
  return {
    yaw: Math.max(-INSIDE_YAW_MAX, Math.min(INSIDE_YAW_MAX, yaw)),
    pitch: Math.max(-INSIDE_PITCH_DOWN, Math.min(INSIDE_PITCH_UP, pitch)),
  };
}
/**
 * A drag of (dx, dy) pixels on a screen (w, h) turns the head the way every
 * other view here works: you drag the world, so drag left to look right.
 */
export function dragLook(look: { yaw: number; pitch: number }, dx: number, dy: number, w: number, h: number) {
  const next = clampLook(look.yaw + (dx / Math.max(1, w)) * INSIDE_DRAG_YAW, look.pitch + (dy / Math.max(1, h)) * INSIDE_DRAG_PITCH);
  look.yaw = next.yaw;
  look.pitch = next.pitch;
  return look;
}
/** Seconds of no dragging before the head eases back to the road while driving. */
export const SNAP_BACK_AFTER = 4;
/** Ease the head back toward straight ahead (when driving and left alone). */
export function snapBack(look: { yaw: number; pitch: number; idle: number }, dt: number, moving: boolean) {
  look.idle += dt;
  if (!moving || look.idle < SNAP_BACK_AFTER) return look;
  const k = 1 - Math.exp(-2.2 * dt);
  look.yaw -= look.yaw * k;
  look.pitch -= look.pitch * k;
  return look;
}
export function resetLook() {
  insideLook.yaw = 0;
  insideLook.pitch = 0;
  insideLook.idle = 0;
}

/** The eyes of someone in one seat, in the ride frame (before a lift kit). */
export function seatEye(spec: CarDoorSpec, seatId: string): [number, number, number] {
  const seat = spec.seats.find((x) => x.id === seatId) ?? driverSeat(spec);
  return [seat.x, seat.y + spec.eyeUp, seat.z - spec.eyeBack];
}

/** Where you sit right now in your ride, for the camera, or null. */
export function myEye(type: string, rideId: string | null | undefined): [number, number, number] | null {
  const spec = carDoorSpec(type);
  if (!spec || !rideId) return null;
  const s = useCarSeats.getState();
  const seat = s.player?.rideId === rideId ? s.player.seat : driverSeat(spec).id;
  return seatEye(spec, seat);
}
