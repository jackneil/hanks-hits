import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { act, render } from "@testing-library/react";
import type { Solid } from "../components/architecture/kit";
import {
  BATHHOUSE,
  MUD_OFFICE,
  MUD_SHOP_SIZE,
  bathhouseArchitecture,
  mudOfficeArchitecture,
  mudShopArchitecture,
} from "../components/architecture/mudfest";
import { SURFACES } from "../components/architecture/materials";
import { ATLAS_KEY } from "../components/architecture/paintAtlas";

const fakeGl = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@react-three/fiber", () => ({
  useThree: (pick: (s: { gl: unknown }) => unknown) => pick({ gl: fakeGl.current }),
}));
import { ContextGuard, RESTORE_WAIT_MS } from "../components/ContextGuard";

const box = (s: Solid) => {
  const c = Math.abs(Math.cos(s.yaw)),
    n = Math.abs(Math.sin(s.yaw));
  const hx = s.half[0] * c + s.half[2] * n,
    hz = s.half[0] * n + s.half[2] * c;
  return new THREE.Box3(
    new THREE.Vector3(s.center[0] - hx, s.center[1] - s.half[1], s.center[2] - hz),
    new THREE.Vector3(s.center[0] + hx, s.center[1] + s.half[1], s.center[2] + hz),
  );
};
const blocked = (solids: Solid[], probe: THREE.Box3) => solids.filter((s) => box(s).intersectsBox(probe));
const src = (file: string) => readFileSync(join(__dirname, "../components", file), "utf8");

describe("Mudfest buildings look real and are solid", () => {
  const shop = mudShopArchitecture(),
    office = mudOfficeArchitecture(),
    bath = bathhouseArchitecture();

  it("builds each one once and shares it (no new GPU buffers per visit)", () => {
    expect(mudShopArchitecture()).toBe(shop);
    expect(mudOfficeArchitecture()).toBe(office);
    expect(bathhouseArchitecture()).toBe(bath);
  });

  it("uses real photo surfaces (ribbed steel, lap siding, logs, fieldstone) and one paint atlas", () => {
    const keys = (b: typeof shop) => [...b.shell, ...b.inside].map((p) => p.key);
    expect(keys(shop).some((k) => k.startsWith("ribSteel|"))).toBe(true);
    expect(keys(office).some((k) => k.startsWith("lapSiding|"))).toBe(true);
    expect(keys(bath).some((k) => k.startsWith("logs|"))).toBe(true);
    expect(keys(bath).some((k) => k.startsWith("fieldstone|"))).toBe(true);
    for (const b of [shop, office, bath]) {
      for (const k of keys(b)) {
        const surface = k.split("|")[0];
        if (!["paint", "glass", "lamp", "glow", "atlas"].includes(surface)) expect(SURFACES, k).toHaveProperty(surface);
      }
      // Paints merge into the atlas: a modest number of draws per building.
      expect(b.shell.filter((p) => p.key === ATLAS_KEY).length).toBe(1);
      expect(b.shell.length + b.inside.length).toBeLessThan(40);
    }
  });

  it("gives every building an inside to walk into, with solid furniture", () => {
    for (const b of [shop, office, bath]) {
      expect(b.inside.length).toBeGreaterThan(3);
      expect(b.solids.length).toBeGreaterThan(12);
    }
  });

  it("Mud Shop: walls solid, the open roll-up door and the half door's gap are clear", () => {
    const { w, d, doorL, doorR, doorW } = MUD_SHOP_SIZE;
    // Ride straight in the open right door up to the lift.
    const right = new THREE.Box3(new THREE.Vector3(doorR - doorW / 2 + 0.4, 0.3, d / 2 - 0.5), new THREE.Vector3(doorR + doorW / 2 - 0.4, 4.3, d / 2 + 2));
    expect(blocked(shop.solids, right)).toEqual([]);
    // Walk in under the half-down left door, through to the parts counter.
    const left = new THREE.Box3(new THREE.Vector3(doorL - 1, 0.3, d / 2 - 0.5), new THREE.Vector3(doorL + 1, 2.0, d / 2 + 2));
    expect(blocked(shop.solids, left)).toEqual([]);
    // But the walls are solid all round.
    for (const p of [
      new THREE.Vector3(0, 2, -d / 2),
      new THREE.Vector3(-w / 2, 2, 0),
      new THREE.Vector3(w / 2, 2, 0),
      new THREE.Vector3(-w / 2 + 0.6, 2, d / 2),
      new THREE.Vector3(doorL, 3.5, d / 2),
    ])
      expect(shop.solids.some((s) => box(s).containsPoint(p)), p.toArray().join(",")).toBe(true);
  });

  it("Mud Trucks office: steps and deck to a clear door, walls and floor solid", () => {
    const { z, d, floor } = MUD_OFFICE;
    const door = new THREE.Box3(new THREE.Vector3(-0.3, floor + 0.3, z + d / 2 - 0.4), new THREE.Vector3(0.3, floor + 1.9, z + d / 2 + 0.6));
    expect(blocked(office.solids, door)).toEqual([]);
    // Each step is at most a stair-step high (the walker climbs 0.3 m).
    const steps = office.solids
      .filter((s) => s.center[2] > z + d / 2 + 1.7 && Math.abs(s.center[0]) < 1)
      .map((s) => s.center[1] + s.half[1])
      .sort((a, b) => a - b);
    expect(steps.length).toBe(3);
    let last = 0;
    for (const top of [...steps, floor]) {
      expect(top - last).toBeLessThanOrEqual(0.3);
      last = top;
    }
    expect(office.solids.some((s) => box(s).containsPoint(new THREE.Vector3(4, 1.5, z - d / 2 + 0.05)))).toBe(true);
  });

  it("bathhouse: both doors open into their own side; outer walls and center wall solid", () => {
    const { d, doors } = BATHHOUSE;
    for (const x of doors) {
      const probe = new THREE.Box3(new THREE.Vector3(x - 0.3, 0.6, d / 2 - 0.5), new THREE.Vector3(x + 0.3, 2.2, d / 2 + 0.6));
      expect(blocked(bath.solids, probe), `door ${x}`).toEqual([]);
    }
    for (const p of [new THREE.Vector3(0, 1.2, 0), new THREE.Vector3(0, 1.2, -d / 2 + 0.1), new THREE.Vector3(2.9, 1.2, 0)])
      expect(bath.solids.some((s) => box(s).containsPoint(p))).toBe(true);
  });

  it("mounts them in the game with colliders and signs painted once", () => {
    const row = src("MudfestRow.tsx");
    expect(row).toContain("mudShopArchitecture()");
    expect(row).toContain("mudOfficeArchitecture()");
    expect(row).toMatch(/SolidColliders solids=\{built\.solids\}/);
    expect(row).toMatch(/signCache\.get\(key\)/);
    const camp = src("MudfestCampground.tsx");
    expect(camp).toContain("bathhouseArchitecture()");
    expect(camp).toMatch(/SolidColliders solids=\{bath\.solids\}/);
  });
});

describe("forest deadwood is solid", () => {
  it("every fallen log near the trees gets a lying capsule collider", () => {
    const props = src("Props.tsx");
    expect(props).toMatch(/deadwood\.map\(\(p, i\) => \(\s*<CapsuleCollider/);
    expect(props).not.toMatch(/Thin enough to ride over, so there is no collider/);
  });
});

describe("memory: nothing piles up as you travel (the white-page crash)", () => {
  it("yard props share one model per kind instead of rebuilding per visit", () => {
    expect(src("YardProp.tsx")).toMatch(/built\.get\(kind\)/);
  });

  it("the game renews its canvas when the 3D context is lost for good", () => {
    const game = readFileSync(join(__dirname, "../Game.tsx"), "utf8");
    expect(game).toMatch(/<Canvas\s+key=\{canvasKey\}/);
    expect(game).toContain("<ContextGuard onDead={renewCanvas} />");
  });

  const fakeCanvas = () => {
    const canvas = document.createElement("canvas");
    let lost = false;
    const gl = {
      domElement: canvas,
      getContext: () => ({ isContextLost: () => lost }),
      dispose: vi.fn(),
    };
    return { canvas, gl, lose: (v: boolean) => (lost = v) };
  };

  it("ContextGuard asks for a new canvas when the context does not come back", () => {
    vi.useFakeTimers();
    const f = fakeCanvas();
    fakeGl.current = f.gl;
    const onDead = vi.fn();
    const view = render(<ContextGuard onDead={onDead} />);
    act(() => {
      f.lose(true);
      f.canvas.dispatchEvent(new Event("webglcontextlost"));
    });
    act(() => vi.advanceTimersByTime(RESTORE_WAIT_MS - 10));
    expect(onDead).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(20));
    expect(onDead).toHaveBeenCalledTimes(1);
    view.unmount();
    // The old renderer lets go of its caches when its canvas is replaced.
    expect(f.gl.dispose).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("ContextGuard waits quietly when the browser restores the context", () => {
    vi.useFakeTimers();
    const f = fakeCanvas();
    fakeGl.current = f.gl;
    const onDead = vi.fn();
    const view = render(<ContextGuard onDead={onDead} />);
    act(() => {
      f.lose(true);
      f.canvas.dispatchEvent(new Event("webglcontextlost"));
    });
    act(() => {
      f.lose(false);
      f.canvas.dispatchEvent(new Event("webglcontextrestored"));
    });
    act(() => vi.advanceTimersByTime(RESTORE_WAIT_MS * 2));
    expect(onDead).not.toHaveBeenCalled();
    view.unmount();
    vi.useRealTimers();
  });
});
