/** Four-Wheeler 3D wallet through the real revision client, route and DB stand-in. */
import { vi } from "vitest";
import { setTimeout as realDelay } from "node:timers/promises";

vi.hoisted(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-12-09T19:00:00Z"));
});

const session = vi.hoisted(() => ({
  current: { data: { user: { id: "kid-user-1" } }, status: "authenticated" as string },
}));

vi.mock("next-auth/react", () => ({
  useSession: () => session.current,
  signOut: vi.fn(async () => undefined),
  signIn: vi.fn(async () => undefined),
  SessionProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/lib/auth", () => ({ auth: async () => session.current.data }));
vi.mock("@/lib/rate-limit", () => ({
  checkProgressRateLimit: () => ({ success: true }),
  checkProgressDeleteRateLimit: () => ({ success: true }),
}));
vi.mock("@/lib/handle-generator", () => ({
  generateUniqueHandle: async () => `SyncHandle${Math.random().toString(36).slice(2, 8)}`,
}));
const pg = await vi.hoisted(async () => (await import("./db-stand-in")).createDbStandIn());
vi.mock("@hank-neil/db", () => pg.module);

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { AppProgressData } from "@hank-neil/db/schema";
import { GET, POST } from "../route";
import { useAuthSync, __unsafeResetForeignPurgeLockForTests } from "@/shared/hooks/useAuthSync";
import { useFourWheeler3dStore, defaultProgress } from "@/games/four-wheeler-3d/lib/store";
import { START_MONEY } from "@/games/four-wheeler-3d/lib/constants";

const USER_ID = "kid-user-1";
const APP = "four-wheeler-3d";
let requests: { method: string; status: number }[] = [];
const posts = () => requests.filter((r) => r.method === "POST");

function installRouteFetch() {
  vi.stubGlobal("fetch", async (input: string | URL, init?: RequestInit) => {
    const url = new URL(String(input), "http://localhost");
    const appId = url.pathname.split("/").pop()!;
    const ctx = { params: Promise.resolve({ appId }) };
    const request = new Request(url, init);
    const response = init?.method === "POST" ? await POST(request, ctx) : await GET(request, ctx);
    requests.push({ method: init?.method ?? "GET", status: response.status });
    return response;
  });
  vi.stubGlobal("navigator", { ...navigator, sendBeacon: vi.fn(() => true) });
}
const row = () => pg.rows("app_progress").find((r) => r.userId === USER_ID && r.appId === APP);
function putRow(data: Record<string, unknown>, updatedAt: Date) {
  const rows = pg.state.committed.get("app_progress") ?? [];
  rows.push({ id: crypto.randomUUID(), userId: USER_ID, appId: APP, data, lastSyncedAt: updatedAt, updatedAt });
  pg.state.committed.set("app_progress", rows);
}
async function settle(ms: number) {
  for (let left = ms; left > 0; left -= 250) {
    await act(async () => {
      await realDelay(5);
      await vi.advanceTimersByTimeAsync(Math.min(250, left));
    });
  }
}
const mount = () =>
  renderHook(() =>
    useAuthSync({
      appId: APP,
      localStorageKey: "four-wheeler-3d-game-state",
      getState: () => useFourWheeler3dStore.getState().getProgress() as AppProgressData,
      setState: (data) => useFourWheeler3dStore.getState().setProgress(data as never),
    }),
  );
const fresh = () => JSON.parse(JSON.stringify(defaultProgress));
const money = () => useFourWheeler3dStore.getState().progress.money;

beforeEach(() => {
  pg.reset();
  requests = [];
  localStorage.clear();
  __unsafeResetForeignPurgeLockForTests();
  useFourWheeler3dStore.getState().setProgress(fresh());
  localStorage.clear();
  installRouteFetch();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Four-Wheeler 3D money for a signed-in kid", () => {
  it("a brand-new account starts with $20,000 and keeps it after play is saved", async () => {
    const view = mount();
    await settle(8000);
    expect(money()).toBe(START_MONEY);
    act(() => useFourWheeler3dStore.getState().addMoney(250));
    await settle(8000);
    expect(money()).toBe(START_MONEY + 250);
    expect((row()!.data as { money: number }).money).toBe(START_MONEY + 250);
    // The schema accepted every save (no 400 from adventureSaveSchema).
    expect(posts().length).toBeGreaterThan(0);
    expect(posts().every((p) => p.status === 200)).toBe(true);
    view.unmount();
  });

  it("an existing account's real money comes back on a fresh device", async () => {
    const now = Date.now();
    putRow({ ...fresh(), money: 73_500, totalEarned: 60_000, lastModified: now - 60_000 }, new Date(now - 60_000));
    const view = mount();
    await settle(8000);
    expect(money()).toBe(73_500);
    expect((row()!.data as { money: number }).money).toBe(73_500);
    view.unmount();
  });

  it("an account that spent everything keeps $0: no welcome-back gift, however many times it loads", async () => {
    // Hank: "if you've started a bunch of times, you should not get a
    // welcome-back gift, because then everybody would just try to come on
    // and off... and make money."
    const now = Date.now();
    for (const flag of [undefined, true]) {
      pg.reset();
      const spent = { ...fresh(), money: 0, totalEarned: 60_000, lastModified: now - 60_000, starterTopUp: flag };
      if (flag === undefined) delete spent.starterTopUp;
      putRow(spent, new Date(now - 60_000));
      for (let load = 0; load < 3; load += 1) {
        act(() => useFourWheeler3dStore.getState().setProgress(fresh()));
        const view = mount();
        await settle(10000);
        expect(money()).toBe(0);
        expect((row()!.data as { money: number }).money).toBe(0);
        expect(useFourWheeler3dStore.getState().hint).toBeNull();
        view.unmount();
      }
    }
    expect(posts().every((p) => p.status === 200)).toBe(true);
  });

  it("a fresh device that already drove a little never zeroes or replaces the account's money", async () => {
    const now = Date.now();
    putRow({ ...fresh(), money: 73_500, totalEarned: 60_000, lastModified: now - 60_000 }, new Date(now - 60_000));
    // Fuel drains as soon as the ride idles, which stamps the save.
    act(() =>
      useFourWheeler3dStore.getState().updateProgress((p) => ({
        ...p,
        adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, "starter-atv": { ...p.adventure.fleet["starter-atv"], fuel: 99.5 } } },
      })),
    );
    const view = mount();
    await settle(10000);
    const cloud = (row()!.data as { money: number }).money;
    expect([money(), cloud]).not.toContain(0);
    expect(cloud).toBe(73_500);
    view.unmount();
  });
});

vi.mock("@/lib/owner-bound-progress", async () => {
  const { useSession: readSession } = await import("next-auth/react");
  const { createSyncOwnerFixture } = await import("@/shared/hooks/__tests__/ownerProgressFixture");
  return createSyncOwnerFixture(readSession);
});
vi.mock("@/lib/owner-bound-progress/persistStorage", async () => {
  const { createJSONStorage } = await import("zustand/middleware");
  return { createOwnerPersistStorage: () => createJSONStorage(() => localStorage) };
});
