import * as THREE from "three";
import { Kit, type Solid } from "./kit";
import { M } from "./parts";

/**
 * The Mega Yacht's cabin: a luxury floating house. Hank: "It's like a luxury
 * house." Teak floors, glass walls looking out at the water, a salon with
 * a big sofa and a giant TV, a dining table, a galley kitchen, the master
 * bedroom with a big bed, and a marble bathroom.
 *
 * Room meters (y = 0 is the floor): x from -6 to 12, z from -7 to 7. The
 * HomeLife stations keep their usual spots so eating, sleeping, changing and
 * going outside all work: the door (-4, 5), the dining table (-3, -3), the
 * bed (4, -3) and the wardrobe (4, 3).
 */
export const YACHT_ROOM = { minX: -6, maxX: 12, minZ: -7, maxZ: 7, height: 3.4 } as const;

const TEAK = "woodFloor|#9a6a44";
const WHITE = "paint|#f4f1ea|0.6";
const CREAM = "paint|#e9e0cc|0.9";
const NAVY = "paint|#1d3a57|0.85";
const WALNUT = "lumber|#6e4a32";
const MARBLE = "paint|#eeece6|0.25";
const CHROME = "paint|#c9ccd0|0.2|0.9";
const BLACK = "paint|#16191c|0.3";
const SCREEN = "glow|#2a6f9a|0.9";
const GLASS = "glass|shop";

let cached: { parts: { key: string; geometry: THREE.BufferGeometry }[]; solids: Solid[] } | null = null;

export function yachtInterior() {
  if (cached) return cached;
  const k = new Kit();
  const { minX, maxX, minZ, maxZ, height: h } = YACHT_ROOM;
  const w = maxX - minX,
    cx = (minX + maxX) / 2;
  // Teak floor with a light inlay border, and a white ceiling with glow strips.
  k.box(TEAK, [w, 0.04, maxZ - minZ], [cx, 0.02, 0]);
  k.box(CREAM, [w - 0.6, 0.005, 0.08], [cx, 0.045, minZ + 0.4]);
  k.box(CREAM, [w - 0.6, 0.005, 0.08], [cx, 0.045, maxZ - 0.4]);
  k.box(WHITE, [w, 0.05, maxZ - minZ], [cx, h, 0]);
  for (const z of [-4, 0, 4]) k.box("glow|#fff3d6|0.8", [w - 2, 0.02, 0.12], [cx, h - 0.04, z]);
  // Glass walls all along both long sides and the far end: white below the
  // windows, a band of glass with the water outside, white above.
  const wall = (len: number, at: [number, number], yaw: number, door = false) =>
    k.at([at[0], 0, at[1]], yaw, () => {
      k.box(WHITE, [len, 0.9, 0.1], [0, 0.45, 0]);
      k.box(WHITE, [len, h - 3, 0.1], [0, (h + 3) / 2, 0]);
      for (let x = -len / 2 + 1.5; x < len / 2 - 0.5; x += 3) {
        if (door && Math.abs(x - (-4 - cx)) < 1.6) continue;
        k.box(GLASS, [2.8, 2.1, 0.04], [x, 1.95, 0]);
      }
      for (let x = -len / 2; x <= len / 2 + 0.01; x += 3) k.box(CHROME, [0.08, 2.1, 0.08], [x, 1.95, 0.02]);
    });
  wall(w, [cx, minZ], 0);
  wall(w, [cx, maxZ], Math.PI, true);
  wall(maxZ - minZ, [maxX, 0], -Math.PI / 2);
  k.at([minX, 0, 0], Math.PI / 2, () => k.box(WALNUT, [maxZ - minZ, h, 0.1], [0, h / 2, 0]));
  // The way out: a glass door on the front wall at x = -4.
  k.at([-4, 0, maxZ - 0.06], Math.PI, () => {
    k.box(GLASS, [1.2, 2.3, 0.04], [0, 1.15, 0]);
    k.box(CHROME, [1.3, 0.06, 0.06], [0, 2.32, 0]);
    k.box(CHROME, [0.04, 0.6, 0.06], [0.45, 1.1, 0.05]);
  });

  // ---- Salon: a big L sofa, a coffee table and a giant TV.
  k.box(NAVY, [4.2, 0.45, 1], [1, 0.25, 5.6]);
  k.box(NAVY, [4.2, 0.6, 0.25], [1, 0.75, 6.05]);
  k.box(NAVY, [1, 0.45, 2.4], [3.6, 0.25, 4.6]);
  for (const x of [-0.5, 1, 2.5]) k.box(CREAM, [0.6, 0.35, 0.18], [x, 0.65, 5.85]);
  k.solid([4.2, 1, 1.2], [1, 0.5, 5.7]);
  k.solid([1, 1, 2.4], [3.6, 0.5, 4.6]);
  k.box(WALNUT, [1.8, 0.08, 1], [1, 0.42, 3.6]);
  k.box(CHROME, [1.6, 0.38, 0.8], [1, 0.19, 3.6]);
  k.solid([1.8, 0.5, 1], [1, 0.25, 3.6]);
  k.box(WALNUT, [3, 0.5, 0.45], [1, 0.25, 1.6]);
  k.box(BLACK, [3.2, 1.8, 0.08], [1, 1.5, 1.6]);
  k.box(SCREEN, [3, 1.65, 0.01], [1, 1.5, 1.65]);
  k.solid([3.2, 2.4, 0.5], [1, 1.2, 1.6]);
  // A soft rug under it all.
  k.box("paint|#c9b79a|1", [4.6, 0.01, 3.6], [1, 0.05, 3.6]);

  // ---- Dining: a long walnut table with six chairs (eat here).
  k.box(WALNUT, [2.4, 0.08, 1.1], [-3, 0.76, -3]);
  for (const x of [-3.9, -2.1]) k.box(CHROME, [0.08, 0.72, 0.8], [x, 0.36, -3]);
  k.solid([2.4, 0.8, 1.1], [-3, 0.4, -3]);
  for (const x of [-3.8, -3, -2.2])
    for (const s of [-1, 1]) {
      k.box(CREAM, [0.48, 0.08, 0.48], [x, 0.46, -3 + s * 0.85]);
      k.box(CREAM, [0.48, 0.6, 0.06], [x, 0.78, -3 + s * 1.08]);
    }
  k.cylinder("lamp|in", 0.25, 0.32, 0.18, [-3, h - 0.5, -3], 16, true);

  // ---- Galley: a run of cabinets with a stone top along the back glass.
  k.box(WALNUT, [5, 0.9, 0.65], [-3, 0.45, -6.5]);
  k.box(MARBLE, [5.1, 0.05, 0.7], [-3, 0.93, -6.5]);
  k.box(CHROME, [0.7, 0.03, 0.45], [-4.3, 0.94, -6.5]);
  k.box(BLACK, [0.6, 0.02, 0.5], [-1.8, 0.95, -6.5]);
  k.box(CHROME, [0.85, 1.95, 0.7], [-0.1, 0.98, -6.5]);
  k.solid([5.9, 1, 0.8], [-2.6, 0.5, -6.5]);

  // ---- Master bedroom: a big bed with a padded headboard (sleep here).
  k.box(WALNUT, [2.4, 0.35, 3], [4, 0.2, -3.6]);
  k.box(CREAM, [2.6, 1.3, 0.15], [4, 0.85, -5.15]);
  k.box("paint|#fbfaf5|0.95", [2.2, 0.28, 2.8], [4, 0.5, -3.6]);
  k.box(NAVY, [2.3, 0.08, 1.8], [4, 0.66, -3]);
  for (const s of [-1, 1]) {
    k.box("paint|#fbfaf5|0.95", [0.9, 0.18, 0.45], [4 + s * 0.55, 0.72, -4.75]);
    k.box(WALNUT, [0.5, 0.55, 0.45], [4 + s * 1.6, 0.28, -4.8]);
    k.cylinder("lamp|in", 0.12, 0.16, 0.22, [4 + s * 1.6, 0.8, -4.8], 12, true);
  }
  k.solid([2.4, 0.8, 3.2], [4, 0.4, -3.6]);
  // Wardrobe with mirrored doors (change your clothes here).
  k.box(WALNUT, [2.2, 2.4, 0.6], [4, 1.2, 4.7]);
  k.box(CHROME, [2, 2.2, 0.01], [4, 1.2, 4.39]);
  k.solid([2.2, 2.4, 0.6], [4, 1.2, 4.7]);

  // ---- A walnut wall with a doorway to the bathroom.
  for (const [z0, z1] of [
    [minZ, -1],
    [1, maxZ],
  ] as const) {
    k.box(WALNUT, [0.12, h, z1 - z0], [6.6, h / 2, (z0 + z1) / 2]);
    k.solid([0.12, h, z1 - z0], [6.6, h / 2, (z0 + z1) / 2]);
  }
  k.box(WALNUT, [0.12, h - 2.3, 2], [6.6, (h + 2.3) / 2, 0]);

  // ---- Bathroom: marble floor, a big tub, a vanity with two sinks, a shower.
  k.box(MARBLE, [maxX - 6.7, 0.01, maxZ - minZ], [(maxX + 6.7) / 2, 0.05, 0]);
  k.box(MARBLE, [1.8, 0.6, 3], [10.8, 0.3, -5]);
  k.box("paint|#bfe3f0|0.1", [1.5, 0.05, 2.6], [10.8, 0.55, -5]);
  k.solid([1.8, 0.6, 3], [10.8, 0.3, -5]);
  k.box(WALNUT, [2.4, 0.8, 0.55], [8.6, 0.4, -6.6]);
  k.box(MARBLE, [2.5, 0.05, 0.6], [8.6, 0.82, -6.6]);
  for (const dx of [-0.6, 0.6]) k.cylinder(WHITE, 0.2, 0.17, 0.12, [8.6 + dx, 0.9, -6.55], 16);
  k.box(CHROME, [2.2, 1, 0.02], [8.6, 1.6, -6.88]);
  k.solid([2.4, 0.9, 0.6], [8.6, 0.45, -6.6]);
  k.box(WHITE, [0.45, 0.45, 0.65], [11.4, 0.23, -1.8]);
  k.box(WHITE, [0.45, 0.5, 0.2], [11.4, 0.6, -2.05]);
  k.box(GLASS, [0.04, 2.2, 1.8], [10, 1.1, 4.6]);
  k.box(MARBLE, [2, 0.05, 1.8], [11, 0.06, 4.6]);
  k.cylinder(CHROME, 0.15, 0.15, 0.02, [11.6, 2.2, 4.6], 12);
  // Towels in navy and white.
  k.box(NAVY, [0.5, 0.7, 0.05], [7.3, 1.2, -6.85]);
  k.box(WHITE, [0.5, 0.7, 0.05], [7.9, 1.2, -6.85]);

  cached = { parts: k.build({ atlas: true }), solids: k.solids() };
  return cached;
}
