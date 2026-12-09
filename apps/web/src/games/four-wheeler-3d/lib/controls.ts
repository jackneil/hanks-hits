/**
 * The pure input reducer.
 *
 * Keyboard, touch buttons and phone tilt all become the same `ControlValues`,
 * so a test can prove that pressing W and holding GAS drive the ATV the same
 * way. Nothing here touches the window or React: `hooks/useControls.ts` owns
 * the listeners and calls into this file.
 */

export type ControlValues = {
  /** -1 full reverse, 0 coasting, 1 full throttle. */
  throttle: number;
  /** -1 hard left, 0 straight, 1 hard right. */
  steer: number;
  /** 1 while the brake is held. */
  brake: number;
  handbrake: boolean;
  jump: boolean;
  horn: boolean;
  reset: boolean;
  camera: boolean;
  interact: boolean;
  nos: boolean;
  /** The chainsaw rack key. */
  lumber: boolean;
};

export const NEUTRAL: ControlValues = {
  throttle: 0,
  steer: 0,
  brake: 0,
  handbrake: false,
  jump: false,
  horn: false,
  reset: false,
  camera: false,
  interact: false,
  nos: false,
  lumber: false,
};

/**
 * The actions that happen once per press, however long the button is held.
 *
 * A kid's tap can be shorter than one frame, so these are LATCHED: the press
 * is remembered until the game reads it, and reading it takes it away. Holding
 * the key down does not do the action again.
 */
export const ONE_SHOTS = [
  "jump",
  "horn",
  "reset",
  "camera",
  "interact",
  "nos",
  "lumber",
] as const;

export type OneShot = (typeof ONE_SHOTS)[number];

/** Which key does each one. */
export const ONE_SHOT_CODES: Record<OneShot, string> = {
  jump: "Space",
  horn: "KeyH",
  reset: "KeyR",
  camera: "KeyC",
  interact: "KeyE",
  nos: "KeyN",
  lumber: "KeyL",
};

/**
 * Keys that are down, and one-shot presses that have not been read yet.
 *
 * `held` answers "is the throttle down right now". `pending` answers "was the
 * jump button pressed since the last time we looked", which is the question a
 * quick tap needs.
 */
export type InputLatch = { held: Set<string>; pending: Set<string> };

export function createLatch(): InputLatch {
  return { held: new Set(), pending: new Set() };
}

/**
 * A key went down.
 *
 * A one-shot only latches on the way down from not being held, so the
 * browser's own key repeat cannot fire the action over and over.
 */
export function latchDown(latch: InputLatch, code: string): void {
  const isOneShot = ONE_SHOT_CODE_SET.has(code);
  if (isOneShot && !latch.held.has(code)) latch.pending.add(code);
  latch.held.add(code);
}

export function latchUp(latch: InputLatch, code: string): void {
  latch.held.delete(code);
}

/** Let go of everything. A tab away must never leave the throttle stuck on. */
export function clearLatch(latch: InputLatch): void {
  latch.held.clear();
  latch.pending.clear();
}

const ONE_SHOT_CODE_SET = new Set(Object.values(ONE_SHOT_CODES));

/**
 * Read one waiting press and take it away.
 *
 * Each action has exactly one reader in the game, so nothing else can eat a
 * press before the part that acts on it gets to see it.
 */
/**
 * One-shot presses from on-screen HUD buttons, like FLIP for the R key.
 *
 * WHY: iPad keyboards are missing keys and phones have none, so every key
 * action needs a button. The HUD lives outside the controls hook's tree (same
 * reason as `uiBrakePedal`), so its presses wait here until the game reads them.
 */
export const uiOneShots = new Set<OneShot>();

/** Press a one-shot action from an on-screen button. */
export function pressUiOneShot(action: OneShot): void {
  uiOneShots.add(action);
}

export function takeOneShot(
  latch: InputLatch,
  touch: TouchState,
  action: OneShot,
): boolean {
  const code = ONE_SHOT_CODES[action];
  let pressed = latch.pending.delete(code);
  // A HUD button (outside the controls tree) can press it too.
  if (uiOneShots.delete(action)) pressed = true;
  if (action === "jump" && touch.jumpPending) {
    touch.jumpPending = false;
    pressed = true;
  }
  if (action === "horn" && touch.hornPending) {
    touch.hornPending = false;
    pressed = true;
  }
  return pressed;
}

/** What the touch buttons and the tilt sensor report. */
export type TouchState = {
  gas: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  /** True while the finger is on the button. This is what colors it in. */
  jump: boolean;
  horn: boolean;
  /** A press waiting to be read. See ONE_SHOTS above. */
  jumpPending: boolean;
  hornPending: boolean;
  /** Tilt steering, -1 to 1. Zero when tilt is off. */
  steerAxis: number;
};

export const NEUTRAL_TOUCH: TouchState = {
  gas: false,
  brake: false,
  left: false,
  right: false,
  jump: false,
  horn: false,
  jumpPending: false,
  hornPending: false,
  steerAxis: 0,
};

/*
 * Tilt sign. The phone reports `gamma`, which grows as the top of the screen
 * rolls to the RIGHT. `hooks/useControls.ts` divides it by 20 degrees and
 * clamps, so a 20 degree roll to the right is a full right turn, the same
 * direction the monster-truck game uses.
 */
export const TILT_FULL_DEGREES = 20;

/** Turn a tilt reading in degrees into a steering axis, -1 to 1. */
export function steerFromGamma(gammaDegrees: number): number {
  const clamped = Math.max(
    -TILT_FULL_DEGREES,
    Math.min(TILT_FULL_DEGREES, gammaDegrees),
  );
  return clamped / TILT_FULL_DEGREES;
}

/**
 * Keys down to control values.
 *
 * W or the up arrow goes, S or the down arrow backs up, A and D steer, the
 * space bar jumps, left shift or X is the handbrake, Option (Alt) is the
 * brake, H honks, R flips you back over, C switches the camera, E uses the
 * thing in front of you, and N is the boost.
 *
 * `pending` holds the one-shot presses waiting to be read. With only one set
 * given, a key that is down counts as a press, which is what a plain reading
 * of the keyboard means.
 */
export function reduceKeyboard(
  keys: Set<string>,
  pending: Set<string> = keys,
): ControlValues {
  const forward = keys.has("KeyW") || keys.has("ArrowUp");
  const backward = keys.has("KeyS") || keys.has("ArrowDown");
  const left = keys.has("KeyA") || keys.has("ArrowLeft");
  const right = keys.has("KeyD") || keys.has("ArrowRight");

  // Option (Alt) is the brake, the way Hank asked for it: hold it and the
  // ride stops, whatever the gas is doing.
  const braking = keys.has("AltLeft") || keys.has("AltRight");

  return {
    throttle: (forward ? 1 : 0) - (backward ? 1 : 0),
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    brake: braking ? 1 : 0,
    handbrake: keys.has("ShiftLeft") || keys.has("KeyX"),
    jump: pending.has("Space"),
    horn: pending.has("KeyH"),
    reset: pending.has("KeyR"),
    camera: pending.has("KeyC"),
    interact: pending.has("KeyE"),
    nos: pending.has("KeyN"),
    lumber: pending.has("KeyL"),
  };
}

/**
 * Touch buttons to control values.
 *
 * GAS is the throttle and BRAKE is the brake, so a kid can hold both, which is
 * how a real quad stops fast. Steering takes whichever push is bigger, the
 * arrows or the tilt, which is the same rule `combine` uses. In practice the
 * arrows are hidden while tilt is on, so only one of them is ever moving.
 */
export function reduceTouch(touch: TouchState): ControlValues {
  const arrows = (touch.right ? 1 : 0) - (touch.left ? 1 : 0);
  const tilt = touch.steerAxis;
  const steer = Math.abs(tilt) > Math.abs(arrows) ? tilt : arrows;

  return {
    throttle: touch.gas ? 1 : 0,
    steer,
    brake: touch.brake ? 1 : 0,
    handbrake: false,
    jump: touch.jumpPending,
    horn: touch.hornPending,
    reset: false,
    camera: false,
    interact: false,
    nos: false,
    lumber: false,
  };
}

/** Whichever of the two axes is pushed harder. */
function strongest(a: number, b: number): number {
  return Math.abs(a) >= Math.abs(b) ? a : b;
}

/**
 * One set of values from both hands.
 *
 * Buttons are an OR, so a kid on a laptop with a touchscreen can use either.
 * Axes take the bigger push, so a leaning phone never fights the arrow keys.
 */
export function combine(
  keyboard: ControlValues,
  touch: ControlValues,
): ControlValues {
  return {
    throttle: strongest(keyboard.throttle, touch.throttle),
    steer: strongest(keyboard.steer, touch.steer),
    brake: Math.max(keyboard.brake, touch.brake),
    handbrake: keyboard.handbrake || touch.handbrake,
    jump: keyboard.jump || touch.jump,
    horn: keyboard.horn || touch.horn,
    reset: keyboard.reset || touch.reset,
    camera: keyboard.camera || touch.camera,
    interact: keyboard.interact || touch.interact,
    nos: keyboard.nos || touch.nos,
    lumber: keyboard.lumber || touch.lumber,
  };
}

/*
 * The on-screen BRAKE button.
 *
 * A kid holds it to stop and taps it to slow down a little, so a press has to
 * remember when it started. Holding is a full brake; a tap shorter than
 * BRAKE_TAP_MS leaves a gentle brake on for BRAKE_PULSE_MS after the finger
 * lifts, which is the "just brake a little" Hank asked for.
 */

/** A press shorter than this counts as a tap, in milliseconds. */
export const BRAKE_TAP_MS = 250;

/** How long a tap keeps braking after the finger lifts, in milliseconds. */
export const BRAKE_PULSE_MS = 600;

/** How hard a tap brakes. A hold is always a full 1. */
export const BRAKE_PULSE_STRENGTH = 0.5;

export type BrakePedal = {
  /** True while the button is held down. */
  held: boolean;
  /** When the press started, in milliseconds. */
  downAt: number;
  /** A tap's gentle brake runs until this time. */
  pulseUntil: number;
};

export function createBrakePedal(): BrakePedal {
  return { held: false, downAt: 0, pulseUntil: 0 };
}

export function pressBrake(pedal: BrakePedal, now: number): void {
  pedal.held = true;
  pedal.downAt = now;
  pedal.pulseUntil = 0;
}

/** Let go. A quick tap leaves the gentle brake on for a moment. */
export function releaseBrake(pedal: BrakePedal, now: number): void {
  if (!pedal.held) return;
  pedal.held = false;
  if (now - pedal.downAt < BRAKE_TAP_MS)
    pedal.pulseUntil = now + BRAKE_PULSE_MS;
}

/** Forget the press. A menu opening must never leave the brake stuck on. */
export function clearBrake(pedal: BrakePedal): void {
  pedal.held = false;
  pedal.pulseUntil = 0;
}

/** How hard the on-screen button is braking right now, 0 to 1. */
export function brakeAmount(pedal: BrakePedal, now: number): number {
  if (pedal.held) return 1;
  return now < pedal.pulseUntil ? BRAKE_PULSE_STRENGTH : 0;
}

/**
 * The one pedal the BRAKE button and the input hook share.
 *
 * The button lives in the HUD and the reading happens in the physics step, and
 * the two never meet in the React tree, so the press lives here instead.
 */
export const uiBrakePedal = createBrakePedal();
