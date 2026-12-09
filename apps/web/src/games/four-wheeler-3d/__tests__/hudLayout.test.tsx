import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { MobileControls } from "../components/MobileControls";
import { useFourWheeler3dStore } from "../lib/store";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ARMY_LAYOUT,
  HAND_BRAKE,
  CONTEXT_MAX_ROWS,
  CONTEXT_SLOT,
  contextSlotVars,
  SHORT_MAX_HEIGHT,
  TOUCH_LAYOUT,
  boxStyle,
  contextRect,
  overlaps,
  rectOf,
  type ControlName,
} from "../lib/hudLayout";

/** The phone the mobile-playability gate uses. */
const PHONE = { width: 390, height: 844 };

/** The smallest screen a kid is likely to hold. */
const SMALL_PHONE = { width: 320, height: 568 };

/**
 * The real iPhone screens the phone gate measures, with Safari's bars
 * showing (phone UX audit 2026-09-29).
 */
const REAL_PHONES = [
  { name: "iPhone SE upright", width: 375, height: 549 },
  { name: "iPhone 15 upright", width: 390, height: 664 },
  { name: "iPhone SE sideways", width: 667, height: 311 },
  { name: "iPhone 15 sideways", width: 844, height: 340 },
];

const NAMES = Object.keys(TOUCH_LAYOUT) as ControlName[];

/** The calibrate chip only shows while tilt is on, and tilt hides the arrows. */
function neverTogether(a: ControlName, b: ControlName) {
  const pair = [a, b];
  return (
    pair.includes("calibrate") &&
    (pair.includes("steerLeft") || pair.includes("steerRight"))
  );
}

/**
 * Sideways the stylesheet moves the speedo to the middle of the top, so its
 * box in the layout only describes an upright phone.
 */
function placedByLayout(name: ControlName, height: number) {
  return !(name === "speedo" && height <= SHORT_MAX_HEIGHT);
}

function clash(
  a: { left: number; right: number; top: number; bottom: number },
  b: { left: number; right: number; top: number; bottom: number },
) {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  );
}

/** Enough of the controls hook to render the buttons. */
function fakeControls() {
  const noop = () => {};
  const handlers = {
    onPointerDown: noop,
    onPointerUp: noop,
    onPointerCancel: noop,
    onPointerLeave: noop,
    onContextMenu: noop,
  };
  return {
    getControlValues: () => ({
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
    }),
    takeOneShot: () => false,
    isMobile: true,
    touch: {
      state: {
        gas: false,
        brake: false,
        left: false,
        right: false,
        jump: false,
        horn: false,
        jumpPending: false,
        hornPending: false,
        steerAxis: 0,
      },
      stateRef: {
        current: {
          gas: false,
          brake: false,
          left: false,
          right: false,
          jump: false,
          horn: false,
          jumpPending: false,
          hornPending: false,
          steerAxis: 0,
        },
      },
      handlers: {
        gas: handlers,
        brake: handlers,
        left: handlers,
        right: handlers,
        jump: handlers,
        horn: handlers,
      },
      setSteerAxis: noop,
    },
    tilt: {
      isSupported: true,
      isPermissionGranted: true,
      requestPermission: async () => true,
      calibrate: noop,
      steerRef: { current: 0 },
    },
    useTilt: false,
    setUseTilt: noop,
  };
}

describe("the touch controls never cover each other", () => {
  it("keeps every pair of controls apart on a phone", () => {
    const clashes: string[] = [];
    for (let i = 0; i < NAMES.length; i += 1) {
      for (let j = i + 1; j < NAMES.length; j += 1) {
        // The calibrate chip only shows while tilt is on, and tilt hides the
        // arrows, so those two pairs can never be on screen together.
        const pair = [NAMES[i], NAMES[j]];
        const tiltOnly =
          pair.includes("calibrate") &&
          (pair.includes("steerLeft") || pair.includes("steerRight"));
        if (tiltOnly) continue;
        if (overlaps(NAMES[i], NAMES[j], PHONE.width, PHONE.height)) {
          clashes.push(`${NAMES[i]} covers ${NAMES[j]}`);
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it("keeps every pair apart on the real iPhone screens, both ways up", () => {
    const clashes: string[] = [];
    for (const phone of REAL_PHONES) {
      const names = NAMES.filter((n) => placedByLayout(n, phone.height));
      for (let i = 0; i < names.length; i += 1) {
        for (let j = i + 1; j < names.length; j += 1) {
          if (neverTogether(names[i], names[j])) continue;
          if (overlaps(names[i], names[j], phone.width, phone.height)) {
            clashes.push(`${phone.name}: ${names[i]} covers ${names[j]}`);
          }
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it("keeps them apart on a small phone too", () => {
    // The TILT chip used to sit under the BRAKE pedal. This is that check.
    expect(
      overlaps("tilt", "brake", SMALL_PHONE.width, SMALL_PHONE.height),
    ).toBe(false);
    expect(overlaps("tilt", "gas", SMALL_PHONE.width, SMALL_PHONE.height)).toBe(
      false,
    );
    expect(
      overlaps("speedo", "horn", SMALL_PHONE.width, SMALL_PHONE.height),
    ).toBe(false);
    expect(
      overlaps("speedo", "jump", SMALL_PHONE.width, SMALL_PHONE.height),
    ).toBe(false);
  });

  it("keeps every control on the screen", () => {
    for (const name of NAMES) {
      const rect = rectOf(name, PHONE.width, PHONE.height);
      expect(rect.left).toBeGreaterThanOrEqual(0);
      expect(rect.right).toBeLessThanOrEqual(PHONE.width);
      expect(rect.top).toBeGreaterThanOrEqual(0);
      expect(rect.bottom).toBeLessThanOrEqual(PHONE.height);
    }
  });

  it("gives every control a thumb-sized target", () => {
    for (const name of NAMES) {
      if (name === "speedo") continue; // A dial, not a button.
      expect(TOUCH_LAYOUT[name].width).toBeGreaterThanOrEqual(44);
      expect(TOUCH_LAYOUT[name].height).toBeGreaterThanOrEqual(44);
    }
    // The pedals are the biggest targets of all.
    expect(TOUCH_LAYOUT.gas.height).toBeGreaterThanOrEqual(56);
    expect(TOUCH_LAYOUT.brake.height).toBeGreaterThanOrEqual(56);
  });
});

describe("the controls render where the layout says", () => {
  it("puts every button on screen with the layout's own box", () => {
    render(
      <MobileControls
        controls={
          fakeControls() as unknown as Parameters<
            typeof MobileControls
          >[0]["controls"]
        }
      />,
    );

    const cases: [string, ControlName][] = [
      ["Gas", "gas"],
      ["Brake", "brake"],
      ["Jump", "jump"],
      ["Honk the horn", "horn"],
      ["Steer left", "steerLeft"],
      ["Steer right", "steerRight"],
    ];

    for (const [label, name] of cases) {
      const button = screen.getByLabelText(label);
      const box = boxStyle(name);
      expect(button.style.width).toBe(box.width);
      expect(button.style.height).toBe(box.height);
      expect(button.style.bottom).toBe(box.bottom);
      expect(button.style.touchAction).toBe("none");
    }
  });

  it("shows the tilt chip where the layout puts it, clear of the pedals", () => {
    render(
      <MobileControls
        controls={
          fakeControls() as unknown as Parameters<
            typeof MobileControls
          >[0]["controls"]
        }
      />,
    );
    const tilt = screen.getByText("📱 TILT");
    expect(tilt.style.bottom).toBe(boxStyle("tilt").bottom);
    expect(tilt.style.left).toBe(`${TOUCH_LAYOUT.tilt.offset}px`);
  });
});

describe("the context slot never covers a touch control", () => {
  it("stays clear with up to three rows of context buttons", () => {
    const clashes: string[] = [];
    for (const phone of REAL_PHONES) {
      for (let rows = 1; rows <= 3; rows += 1) {
        const slot = contextRect(rows, phone.width, phone.height);
        for (const name of NAMES) {
          if (!placedByLayout(name, phone.height)) continue;
          if (clash(slot, rectOf(name, phone.width, phone.height))) {
            clashes.push(`${phone.name}, ${rows} rows: covers ${name}`);
          }
        }
      }
    }
    expect(clashes).toEqual([]);
  });

  it("stays on the screen and leaves room for a real button", () => {
    for (const phone of REAL_PHONES) {
      const slot = contextRect(3, phone.width, phone.height);
      expect(slot.left).toBeGreaterThanOrEqual(0);
      expect(slot.right).toBeLessThanOrEqual(phone.width);
      expect(slot.top).toBeGreaterThanOrEqual(0);
      // Room for "Hop off" and "Use nearby thing" side by side.
      expect(slot.right - slot.left).toBeGreaterThanOrEqual(200);
    }
    expect(CONTEXT_SLOT.upright.width).toBeGreaterThanOrEqual(200);
  });
});

describe("NOS sits with the pedals on a phone", () => {
  const controls = () =>
    fakeControls() as unknown as Parameters<
      typeof MobileControls
    >[0]["controls"];

  it("shows NOS in its layout box on a ride with a boost", () => {
    render(<MobileControls controls={controls()} nos />);
    const nos = screen.getByRole("button", { name: "NOS boost" });
    expect(nos.style.bottom).toBe(boxStyle("nos").bottom);
    expect(nos.style.right).toBe(`${TOUCH_LAYOUT.nos.offset}px`);
  });

  it("boosts on the press of a second finger while the first holds GAS", () => {
    useFourWheeler3dStore.setState({ nosUntil: 0 });
    render(<MobileControls controls={controls()} nos />);
    const nos = screen.getByRole("button", { name: "NOS boost" });
    fireEvent.pointerDown(screen.getByLabelText("Gas"), { pointerId: 1, pointerType: "touch", button: 0 });
    fireEvent.pointerDown(nos, { pointerId: 2, pointerType: "touch", button: 0 });
    expect(useFourWheeler3dStore.getState().nosUntil).toBeGreaterThan(Date.now());
  });

  it("has no NOS on foot", () => {
    render(<MobileControls controls={controls()} walking />);
    expect(screen.queryByRole("button", { name: "NOS boost" })).toBeNull();
  });
});

describe("an army ride's FIRE, Aim and flight buttons on an upright phone", () => {
  const UPRIGHT = [PHONE, ...REAL_PHONES.filter((p) => p.height > SHORT_MAX_HEIGHT)];
  type Box = { side: "left" | "right"; offset: number; bottom: number; width: number; height: number };
  const rect = (b: Box, w: number, h: number) => {
    const left = b.side === "left" ? b.offset : w - b.offset - b.width;
    return { left, right: left + b.width, top: h - b.bottom - b.height, bottom: h - b.bottom };
  };

  it("never covers BRAKE, GAS, Hop off (the context slot), the hand brake or each other", () => {
    const clashes: string[] = [];
    for (const phone of UPRIGHT) {
      const others: [string, ReturnType<typeof rect>][] = [
        ...NAMES.filter((n) => placedByLayout(n, phone.height)).map((n) => [n, rectOf(n, phone.width, phone.height)] as [string, ReturnType<typeof rect>]),
        ["context", contextRect(CONTEXT_MAX_ROWS, phone.width, phone.height)],
      ];
      const { fire, aim, fly } = ARMY_LAYOUT;
      const army: [string, Box][] = [["fire", fire], ["aim", aim], ["fly", fly]];
      for (const [name, box] of army) {
        const r = rect(box, phone.width, phone.height);
        for (const [other, o] of others) if (clash(r, o)) clashes.push(`${phone.width}x${phone.height}: ${name} covers ${other}`);
        // A ground ride has the hand brake; an aircraft has the flight column there instead.
        if (name !== "fly" && clash(r, rect(HAND_BRAKE, phone.width, phone.height))) clashes.push(`${name} covers the hand brake`);
        expect(r.left).toBeGreaterThanOrEqual(0);
        expect(r.top).toBeGreaterThanOrEqual(0);
      }
      for (let i = 0; i < army.length; i += 1)
        for (let j = i + 1; j < army.length; j += 1)
          if (clash(rect(army[i][1], phone.width, phone.height), rect(army[j][1], phone.width, phone.height)))
            clashes.push(`${army[i][0]} covers ${army[j][0]}`);
    }
    expect(clashes).toEqual([]);
  });

  it("keeps every army button a thumb-sized target", () => {
    for (const box of Object.values(ARMY_LAYOUT)) {
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
  });

  it("the stylesheets read the same numbers", () => {
    const vars = contextSlotVars();
    expect(vars["--fw-army-fire-bottom"]).toBe(`${ARMY_LAYOUT.fire.bottom}px`);
    expect(vars["--fw-army-aim-right"]).toBe(`${ARMY_LAYOUT.aim.offset}px`);
    expect(vars["--fw-army-fly-bottom"]).toBe(`${ARMY_LAYOUT.fly.bottom}px`);
    const army = readFileSync(join(__dirname, "..", "components", "army", "army.css"), "utf8");
    for (const v of ["--fw-army-fire-right", "--fw-army-fire-bottom", "--fw-army-aim-bottom", "--fw-army-fly-bottom"]) expect(army).toContain(`var(${v})`);
    const hud = readFileSync(join(__dirname, "..", "components", "ui", "adventure.css"), "utf8");
    const lever = hud.slice(hud.indexOf(".fw-ui .fw-brake-lever {"), hud.indexOf("}", hud.indexOf(".fw-ui .fw-brake-lever {")));
    expect(lever).toContain(`right: ${HAND_BRAKE.offset}px`);
    expect(lever).toContain(`bottom: ${HAND_BRAKE.bottom}px`);
    expect(lever).toContain(`width: ${HAND_BRAKE.width}px`);
    expect(lever).toContain(`height: ${HAND_BRAKE.height}px`);
  });
});

describe("the HUD starts below the site's Share gameplay / Leaderboard bar", () => {
  it("offsets the whole HUD and the start card by the shell's bar variable", () => {
    const hud = readFileSync(join(__dirname, "..", "components", "ui", "adventure.css"), "utf8");
    const ui = hud.slice(hud.indexOf(".fw-ui {"), hud.indexOf("}", hud.indexOf(".fw-ui {")));
    expect(ui).toMatch(/inset: var\(--shell-bar-h, 0px\) 0 0;/);
    expect(hud).toMatch(/inset: calc\(var\(--shell-header-h, 48px\) \+ var\(--shell-bar-h, 0px\)\) 0 0;/);
  });
});
