/**
 * Hank: "When I enter the game on the internet, it says I have $0, but it
 * should say I have $20,000 when I first get on."
 *
 * His save really had $0 (the $20,000 F-250 in the old game leaves exactly
 * that). A save from before this release with less than $20,000 is raised to
 * $20,000 once, with a toast; the flag in the save stops it from happening
 * again. And the cash never shows a made-up number before the save loads.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { AdventureHUD, WELCOME_GIFT_DELAY_MS } from "../components/ui/AdventureHUD";
import { useAdventureSession } from "../lib/adventureSession";
import {
  STARTER_TOP_UP_HINT,
  defaultProgress,
  useFourWheeler3dStore,
  withStarterTopUp,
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
/** A save from before the top-up: no flag. */
function oldSave(money: number) {
  const progress = { ...fresh(), money, totalEarned: 5_000, lastModified: Date.now() - 86_400_000 } as Partial<FourWheeler3dProgress>;
  delete progress.starterTopUp;
  return { progress, [PROGRESS_TIME_MARKER]: 1 };
}
/** Load a save the way the page does, and what the store then saves back. */
function loadAndSave(saved: unknown) {
  const state = merge(saved, { ...useFourWheeler3dStore.getState(), progress: fresh(), welcomeGift: false });
  return { state, saved: { ...partialize(state), [PROGRESS_TIME_MARKER]: 1 } };
}

beforeEach(() => {
  useAdventureSession.getState().reset();
  useFourWheeler3dStore.setState({ progress: fresh(), welcomeGift: false, hint: null, mode: "vehicle", hasStarted: true, isPaused: false });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Hank: $20,000 when I first get on (the one-time welcome-back top-up)", () => {
  it("raises a save under $20,000 to $20,000 once, with the toast", () => {
    for (const money of [0, 1, 4_999.5, 19_999]) {
      const { state } = loadAndSave(oldSave(money));
      expect(state.progress.money).toBe(START_MONEY);
      expect(state.progress.starterTopUp).toBe(true);
      expect(state.welcomeGift).toBe(true);
    }
  });

  it("never again after the kid spends it, however many times the page loads", () => {
    let { saved } = loadAndSave(oldSave(0));
    for (let reload = 0; reload < 5; reload += 1) {
      // Spend almost all of it, then load the page again.
      saved = { ...saved, progress: { ...saved.progress, money: 50 } };
      const next = loadAndSave(saved);
      expect(next.state.progress.money).toBe(50);
      expect(next.state.welcomeGift).toBe(false);
      saved = next.saved;
    }
  });

  it("only below $20,000: a richer save keeps its money and only records the flag", () => {
    for (const money of [START_MONEY, 73_500, 999_999_999]) {
      const { state, saved } = loadAndSave(oldSave(money));
      expect(state.progress.money).toBe(money);
      expect(state.welcomeGift).toBe(false);
      // Spending it later never triggers the top-up.
      const spent = loadAndSave({ ...saved, progress: { ...saved.progress, money: 0 } });
      expect(spent.state.progress.money).toBe(0);
      expect(spent.state.welcomeGift).toBe(false);
    }
  });

  it("a broken wallet (not a number) is a wallet under $20,000", () => {
    expect(withStarterTopUp({ ...fresh(), starterTopUp: undefined, money: Number.NaN }).progress.money).toBe(START_MONEY);
    expect(withStarterTopUp({ ...fresh(), starterTopUp: undefined, money: null as unknown as number }).progress.money).toBe(START_MONEY);
  });

  it("is money set to $20,000, never added: loading the same save twice gives $20,000, not $40,000", () => {
    const save = oldSave(0);
    expect(loadAndSave(save).state.progress.money).toBe(START_MONEY);
    expect(loadAndSave(save).state.progress.money).toBe(START_MONEY);
  });

  it("new games start at $20,000 with no toast, and Restart never gives it", () => {
    expect(defaultProgress.money).toBe(START_MONEY);
    expect(defaultProgress.starterTopUp).toBe(true);
    const none = merge(undefined, { ...useFourWheeler3dStore.getState(), welcomeGift: false });
    expect(none.progress.money).toBe(START_MONEY);
    expect(none.welcomeGift).toBe(false);
    const newSave = loadAndSave({ progress: fresh(), [PROGRESS_TIME_MARKER]: 1 });
    expect(newSave.state.welcomeGift).toBe(false);
    act(() => {
      useFourWheeler3dStore.setState({ progress: { ...fresh(), money: 0, lastModified: 5 } });
      useFourWheeler3dStore.getState().startOver();
    });
    expect(useFourWheeler3dStore.getState().progress).toMatchObject({ money: START_MONEY, starterTopUp: true });
    expect(useFourWheeler3dStore.getState().welcomeGift).toBe(false);
  });

  it("a signed-in kid's cloud save gets it too, once (setProgress)", () => {
    const cloud = { ...oldSave(0).progress } as FourWheeler3dProgress;
    act(() => useFourWheeler3dStore.getState().setProgress(cloud));
    expect(useFourWheeler3dStore.getState().progress.money).toBe(START_MONEY);
    expect(useFourWheeler3dStore.getState().welcomeGift).toBe(true);
    // The account later holds the flag: a cloud save that spent it stays spent.
    act(() => useFourWheeler3dStore.setState({ welcomeGift: false }));
    act(() => useFourWheeler3dStore.getState().setProgress({ ...cloud, money: 0, starterTopUp: true }));
    expect(useFourWheeler3dStore.getState().progress.money).toBe(0);
    expect(useFourWheeler3dStore.getState().welcomeGift).toBe(false);
  });

  it("the server takes the flag, and keeps it once on", async () => {
    expect(validateProgress("four-wheeler-3d", { ...fresh(), starterTopUp: true }).success).toBe(true);
    expect(validateProgress("four-wheeler-3d", { ...fresh(), starterTopUp: "yes" }).success).toBe(false);
    const { PROGRESS_FIELD_RULES } = await import("@/lib/progress-field-rules");
    expect(PROGRESS_FIELD_RULES["four-wheeler-3d"].starterTopUp.rule).toBe("max");
  });

  it("shows the toast once the ride is on screen, then clears the flag", () => {
    vi.useFakeTimers();
    act(() => useFourWheeler3dStore.setState({ welcomeGift: true }));
    render(<AdventureHUD mobile={false} />);
    // Not while the world's first frames load (it would time out unseen).
    expect(useFourWheeler3dStore.getState().hint).toBeNull();
    act(() => vi.advanceTimersByTime(WELCOME_GIFT_DELAY_MS));
    vi.useRealTimers();
    expect(useFourWheeler3dStore.getState().hint).toBe(STARTER_TOP_UP_HINT);
    expect(useFourWheeler3dStore.getState().welcomeGift).toBe(false);
    expect(STARTER_TOP_UP_HINT).toBe("🎁 Welcome back! Here's $20,000 to get you going!");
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
    expect(cash.textContent).not.toMatch(/\$0/);
    act(() => {
      hydrated = true;
      useFourWheeler3dStore.setState({ progress: { ...fresh(), money: 73_500 } });
      done?.(useFourWheeler3dStore.getState());
    });
    expect(cash.textContent).toBe("$73,500");
  });
});
