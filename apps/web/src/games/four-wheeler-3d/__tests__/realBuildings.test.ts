import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { SURFACES } from "../components/architecture/materials";
import { HUB_BUILDINGS } from "../components/Buildings";
import { hubArchitecture } from "../components/architecture/hub";
import { ATLAS_KEY } from "../components/architecture/paintAtlas";

const ASSETS = join(__dirname, "../../../../public/games/four-wheeler-3d/assets");

describe("real-world building materials", () => {
  const manifest = JSON.parse(readFileSync(join(ASSETS, "manifest.json"), "utf8")) as {
    assets: { id: string; license: string; files: { path: string }[] }[];
  };
  const listed = new Set(manifest.assets.flatMap((a) => a.files.map((f) => f.path)));

  it("vendors every texture a surface loads, and lists it in the manifest", () => {
    for (const [name, s] of Object.entries(SURFACES)) {
      const files = [`${s.slug}/${s.slug}_diff_${s.diff ?? "1k"}.jpg`];
      if (s.normal !== null) files.push(`${s.slug}/${s.slug}_nor_gl_${s.normal ?? "512"}.jpg`);
      if (s.arm) files.push(`${s.slug}/${s.slug}_arm_${s.arm}.jpg`);
      if (s.rough) files.push(`${s.slug}/${s.slug}_rough_${s.rough}.jpg`);
      for (const f of files) {
        expect(existsSync(join(ASSETS, f)), `${name}: ${f}`).toBe(true);
        expect(listed.has(f), `${name}: ${f} in manifest.json`).toBe(true);
      }
    }
  });

  it("credits every new set as CC0", () => {
    const credits = readFileSync(join(ASSETS, "CREDITS.html"), "utf8");
    for (const id of ["box_profile_metal_sheet", "concrete_block_wall", "stone_wall", "wood_trunk_wall", "weathered_planks", "roofing_tiles_003"]) {
      expect(manifest.assets.find((a) => a.id === id)?.license, id).toBe("CC0-1.0");
    }
    expect(credits).toContain("Roofing Tiles 003");
    expect(credits).toContain("Box Profile Metal Sheet");
  });

  it("merges every flat paint in town into one atlas draw", () => {
    const hub = hubArchitecture(HUB_BUILDINGS);
    expect(hub.filter((p) => p.key.startsWith("paint|"))).toHaveLength(0);
    expect(hub.filter((p) => p.key === ATLAS_KEY)).toHaveLength(1);
  });

  it("writes the ground line every wall's grime is measured from", () => {
    for (const { key, geometry } of hubArchitecture(HUB_BUILDINGS)) {
      const g = geometry.getAttribute("aGround");
      expect(g, key).toBeDefined();
      // Hub buildings stand on the hub floor at y = 2.
      expect(g.getX(0), key).toBeCloseTo(2, 5);
    }
  });

  it("builds the farmhouse two stories tall and the barn with a real gambrel", () => {
    const hub = hubArchitecture(HUB_BUILDINGS);
    const top = (id: string) => {
      const b = HUB_BUILDINGS.find((x) => x.id === id)!;
      let max = 0;
      for (const { geometry } of hub) {
        const p = geometry.attributes.position;
        for (let i = 0; i < p.count; i++)
          if (Math.abs(p.getX(i) - b.x) < b.width / 2 && Math.abs(p.getZ(i) - b.z) < b.depth / 2)
            max = Math.max(max, p.getY(i) - 2);
      }
      return max;
    };
    // A two-story farmhouse ridge is about 10 m; a 12 m gambrel barn, 10 m.
    expect(top("house")).toBeGreaterThan(9.5);
    expect(top("farmBarn")).toBeGreaterThan(9.5);
  });
});
