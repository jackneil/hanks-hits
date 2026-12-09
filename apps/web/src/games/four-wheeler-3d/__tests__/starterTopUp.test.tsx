/**
 * Starting cash (Hank, after #106): "the $20,000 is just like when you start
 * brand new: instead of having $0, you have $20,000. But if you've started a
 * bunch of times, you should not get a welcome-back gift, because then
 * everybody would just try to come on and off... and make money."
 *
 * So only a new game (and Restart) starts with $20,000. A loaded save keeps
 * exactly its own money, with no toast, however many times it loads. And the
 * cash never shows a made-up number before the save loads.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { AdventureHUD } from "../components/ui/AdventureHUD";
import { useAdventureSession } from "../lib/adventureSession";
import {
  defaultProgress,
  useFourWheeler3dStore,
  type FourWheeler3dActions,
  type FourWheeler3dProgress,
  type FourWheeler3dState,
} from "../lib/store";
import { START_MONEY } from "../lib/constants";
import { PROGRESS_TIME_MARKER } from "@/shared/lib/untouchedProgress";
import { validateProgress } from "@/lib/progress-schemas";

type Store = FourWheeler3dState & FourWheeler3dActions;
const merge = useFourWheeler3dStore.persist.getOptions().merge as (saved: unknown, current: Store) => Store;
const partialize = useFourWheeler3dStore.persist.getOptions().partialize as (s: Store) => { progress: FourWheeler3dProgress };
const fresh = () => structuredClone(defaultProgress);
/** A save of a kid who has played before; `flag: false` is one from before #106 (no starterTopUp). */
function playedSave(money: number, flag = true) {
  const progress = { ...fresh(), money, totalEarned: 5_000, lastModified: Date.now() - 86_400_000 } as Partial<FourWheeler3dProgress>;
  if (!flag) delete progress.starterTopUp;
  return { progress, [PROGRESS_TIME_MARKER]: 1 };
}
/** Load a save the way the page does, and what the store then saves back. */
function loadAndSave(saved: unknown) {
  const state = merge(saved, { ...useFourWheeler3dStore.getState(), progress: fresh() });
  return { state, saved: { ...partialize(state), [PROGRESS_TIME_MARKER]: 1 } };
}

beforeEach(() => {
  useAdventureSession.getState().reset();
  useFourWheeler3dStore.setState({ progress: fresh(), hint: null, mode: "vehicle", hasStarted: true, isPaused: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("Hank: $20,000 only when you start brand new", () => {
  it("new games start at $20,000", () => {
    expect(START_MONEY).toBe(20_000);
    expect(defaultProgress.money).toBe(START_MONEY);
    expect(merge(undefined, useFourWheeler3dStore.getState()).progress.money).toBe(START_MONEY);
    expect(loadAndSave({ progress: fresh(), [PROGRESS_TIME_MARKER]: 1 }).state.progress.money).toBe(START_MONEY);
  });

  it("Restart (start over) starts at $20,000 again", () => {
    act(() => {
      useFourWheeler3dStore.setState({ progress: { ...fresh(), money: 0, lastModified: 5 } });
      useFourWheeler3dStore.getState().startOver();
    });
    expect(useFourWheeler3dStore.getState().progress.money).toBe(START_MONEY);
  });

  it("a $0 save stays $0: no welcome-back gift, old (#105) or new save", () => {
    for (const flag of [false, true]) {
      const { state } = loadAndSave(playedSave(0, flag));
      expect(state.progress.money).toBe(0);
    }
  });

  it("reloading never adds money", () => {
    for (const money of [0, 50, 19_999, 73_500]) {
      let saved: unknown = playedSave(money, false);
      for (let reload = 0; reload < 5; reload += 1) {
        const next = loadAndSave(saved);
        expect(next.state.progress.money).toBe(money);
        saved = next.saved;
      }
    }
  });

  it("a signed-in kid's cloud save keeps its own money too (setProgress)", () => {
    const cloud = { ...playedSave(0, false).progress } as FourWheeler3dProgress;
    act(() => useFourWheeler3dStore.getState().setProgress(cloud));
    expect(useFourWheeler3dStore.getState().progress.money).toBe(0);
  });

  it("no toast when a $0 save loads", () => {
    vi.useFakeTimers();
    act(() => useFourWheeler3dStore.getState().setProgress({ ...playedSave(0, false).progress } as FourWheeler3dProgress));
    render(<AdventureHUD mobile={false} />);
    act(() => vi.advanceTimersByTime(5_000));
    expect(useFourWheeler3dStore.getState().hint ?? "").not.toMatch(/Welcome back|\$20,000/);
  });

  it("the save keeps its shape: the starterTopUp flag is still accepted and still only turns on", async () => {
    expect(defaultProgress.starterTopUp).toBe(true);
    expect(validateProgress("four-wheeler-3d", { ...fresh(), starterTopUp: true }).success).toBe(true);
    const { PROGRESS_FIELD_RULES } = await import("@/lib/progress-field-rules");
    expect(PROGRESS_FIELD_RULES["four-wheeler-3d"].starterTopUp.rule).toBe("max");
  });
});

describe("the cash never flashes a made-up number before the save loads", () => {
  it("says ... until the save has loaded, then the real cash", () => {
    let done: ((state: Store) => void) | null = null;
    let hydrated = false;
    vi.spyOn(useFourWheeler3dStore.persist, "hasHydrated").mockImplementation(() => hydrated);
    vi.spyOn(useFourWheeler3dStore.persist, "onFinishHydration").mockImplementation((listener) => {
      done = listener;
      return () => {};
    });
    act(() => useFourWheeler3dStore.setState({ progress: { ...fresh(), money: 0 } }));
    const { getByRole } = render(<AdventureHUD mobile={false} />);
    const cash = getByRole("button", { name: "Your cash" });
    expect(cash.textContent).toBe("...");
    act(() => {
      hydrated = true;
      useFourWheeler3dStore.setState({ progress: { ...fresh(), money: 73_500 } });
      done?.(useFourWheeler3dStore.getState());
    });
    expect(cash.textContent).toBe("$73,500");
  });
});
