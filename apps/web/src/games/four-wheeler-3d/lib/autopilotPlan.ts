/**
 * Autopilot's map of everything solid, and a path that keeps clear of it.
 *
 * Hank: "Autopilot should be good enough to not hit a single tree, not hit a
 * single rock, and not hit anything." So Autopilot doesn't only react to what
 * its rays see: it plans the whole path against the real obstacle data
 *   - every tree trunk, rock and fallen log (the same numbers as the
 *     colliders in components/Props.tsx)
 *   - every building footprint (lib/roadNetwork.ts BUILDING_RECTS)
 *   - each station's store, pump canopy, chargers, big sign and statue
 *   - water deeper than a puddle
 * keeping the car's half width plus 1.5 m of air from all of it. Where a
 * straight leg is clear it stays straight; where it isn't, a grid search
 * (A*, 1 m squares) finds the way round, then the path is pulled tight
 * only as far as the extra-safe zone allows, so the car never cuts a corner
 * through anything.
 */
import { BUILDING_RECTS } from "./roadNetwork";
import { BUCKYS_SITES, lotToWorld, worldToLot, type BuckysSite } from "./buckys";
import { chunkCoordsFor, propsForChunk } from "./terrain";
import { waterDepthAt } from "./water";
import { resolveDisplay, STORE_DISPLAYS } from "./storeDisplays";

export type P = { x: number; z: number };
/** The car's half width, and the air Autopilot keeps around everything. */
export const CAR_HALF_WIDTH = 1.05;
export const CLEARANCE = 1.5;
/** A little extra on top, so pulling the path tight still leaves the full clearance. */
const SOFT = 1.5;

export type Circle = { x: number; z: number; r: number };
export type Rect = { minX: number; maxX: number; minZ: number; maxZ: number };
type LotBox = { site: BuckysSite; rect: Rect };

/** The trunks, rocks and logs of one chunk, with their collider sizes. */
const chunkSolids = new Map<string, Circle[]>();
function solidsOfChunk(cx: number, cz: number): Circle[] {
  const key = `${cx},${cz}`;
  let list = chunkSolids.get(key);
  if (list) return list;
  const props = propsForChunk(cx, cz);
  list = [];
  // Props.tsx: trunk box half 0.19 x scale, rock box half 0.65 x scale.
  for (const t of props.trees) list.push({ x: t.x, z: t.z, r: 0.27 * t.scale + 0.05 });
  for (const r of props.rocks) list.push({ x: r.x, z: r.z, r: 0.92 * r.scale + 0.05 });
  // Every fourth tree drops a log nearby (the same math as Props.tsx).
  props.trees.forEach((t, i) => {
    if (i % 4) return;
    const a = t.rotation * 3.1;
    const scale = 1.6 + (t.rotation % 1) * 2.6;
    list!.push({ x: t.x + Math.cos(a) * (2.2 + t.scale), z: t.z + Math.sin(a) * (2.2 + t.scale), r: 0.5 * scale + 0.1 });
  });
  if (chunkSolids.size > 200) chunkSolids.clear();
  chunkSolids.set(key, list);
  return list;
}

/** Station parts, in the station's own lot meters. */
function stationSolids(site: BuckysSite): { boxes: LotBox[]; circles: Circle[] } {
  const L = site.layout;
  const s = L.store;
  const boxes: LotBox[] = [
    { site, rect: { minX: s.x - s.width / 2, maxX: s.x + s.width / 2, minZ: s.z - s.depth / 2, maxZ: s.z + s.depth / 2 } },
    { site, rect: { minX: L.gas.minX, maxX: L.gas.maxX, minZ: L.gas.minZ, maxZ: L.gas.maxZ } },
  ];
  const circles: Circle[] = [];
  for (const c of L.chargers) circles.push({ ...lotToWorld(c.x, c.z, site), r: 0.45 });
  circles.push({ ...lotToWorld(L.sign.x, L.sign.z, site), r: 0.8 });
  circles.push({ ...lotToWorld(L.statue.x, L.statue.z, site), r: 1.6 });
  return { boxes, circles };
}
const STATIONS = BUCKYS_SITES.map(stationSolids);

/** The showroom rides on their pads at every store (dealer lots, the bike shop...). */
let displays: Rect[] | null = null;
function displayRects(): Rect[] {
  if (displays) return displays;
  displays = [];
  for (const spot of STORE_DISPLAYS) {
    const d = resolveDisplay(spot);
    if (d) displays.push({ minX: d.x - d.halfX, maxX: d.x + d.halfX, minZ: d.z - d.halfZ, maxZ: d.z + d.halfZ });
  }
  return displays;
}

/** Is this spot inside (or within `need` of) a building, a station or a showroom pad? */
export function insideStructure(x: number, z: number, need: number): boolean {
  for (const r of BUILDING_RECTS) if (rectDist(r.rect, x, z) < need) return true;
  for (const r of displayRects()) if (rectDist(r, x, z) < need) return true;
  for (const st of STATIONS)
    for (const l of st.boxes) {
      const p = worldToLot(x, z, l.site);
      if (rectDist(l.rect, p.x, p.z) < need) return true;
    }
  return false;
}

/**
 * Things that are only known while playing: the kid's other parked rides,
 * trailers and so on (components/autopilotDrive.ts sets them before it plans).
 * NOTE: a module global. Every trip (startAutopilot, planSummon) sets it
 * fresh before planning; a new caller of planRoute must do the same, or it
 * plans round wherever the last trip saw the parked rides.
 */
let extra: Circle[] = [];
export function setExtraSolids(list: Circle[]) {
  extra = list;
}

/** Spots a drive got jammed on (lib/autopilot.ts replan): planned round next time. */
let jams: Circle[] = [];
export function setJamSolids(list: Circle[]) {
  jams = list;
}

/**
 * EVERY fixed collider in the world, not a hand list: train platforms and
 * buffers, the marina dock, RV Town, Mudfest, the army base, whatever a
 * builder adds next. While playing, components/AutopilotRuntime.tsx
 * registers a provider that reads the footprints of the fixed colliders in
 * the trip's area straight out of the Rapier world (components/
 * worldSolids.ts); planRoute refreshes them before it plans.
 */
export type WorldSolids = { circles: Circle[]; rects: Rect[] };
let worldSolids: WorldSolids = { circles: [], rects: [] };
let worldProvider: ((area: Rect) => WorldSolids) | null = null;
export function setWorldSolidsProvider(provider: ((area: Rect) => WorldSolids) | null) {
  worldProvider = provider;
}
export function refreshWorldSolids(area: Rect, start?: { x: number; z: number }) {
  const got = worldProvider ? worldProvider(area) : { circles: [], rects: [] };
  // The car's own parked body (a summon plans before it starts moving).
  worldSolids = start
    ? {
        circles: got.circles.filter((c) => Math.hypot(c.x - start.x, c.z - start.z) > 3.5),
        rects: got.rects.filter((r) => rectDist(r, start.x, start.z) > 0.01 || (r.maxX - r.minX) * (r.maxZ - r.minZ) > 60),
      }
    : got;
}
/** For the tests: put solids in the world by hand. */
export function setWorldSolids(solids: WorldSolids) {
  worldSolids = solids;
}

/** Everything solid inside a box (plus `pad`), for planning. */
export function solidsIn(box: Rect, pad = 6) {
  const a = chunkCoordsFor(box.minX - pad, box.minZ - pad),
    b = chunkCoordsFor(box.maxX + pad, box.maxZ + pad);
  const circles: Circle[] = [];
  for (let cx = a.cx; cx <= b.cx; cx++)
    for (let cz = a.cz; cz <= b.cz; cz++)
      for (const c of solidsOfChunk(cx, cz))
        if (c.x >= box.minX - pad && c.x <= box.maxX + pad && c.z >= box.minZ - pad && c.z <= box.maxZ + pad) circles.push(c);
  for (const list of [extra, jams, worldSolids.circles])
    for (const c of list)
      if (c.x >= box.minX - pad && c.x <= box.maxX + pad && c.z >= box.minZ - pad && c.z <= box.maxZ + pad) circles.push(c);
  const rects = [...BUILDING_RECTS.map((b) => b.rect), ...displayRects(), ...worldSolids.rects].filter(
    (r) => r.maxX >= box.minX - pad && r.minX <= box.maxX + pad && r.maxZ >= box.minZ - pad && r.minZ <= box.maxZ + pad,
  );
  const lots: LotBox[] = [];
  for (const st of STATIONS) {
    const near = st.circles.some((c) => c.x >= box.minX - 80 && c.x <= box.maxX + 80 && c.z >= box.minZ - 80 && c.z <= box.maxZ + 80);
    if (!near) continue;
    lots.push(...st.boxes);
    circles.push(...st.circles);
  }
  return { circles, rects, lots, grid: gridOf(circles), rectGrid: rectGridOf(rects) } as Solids;
}
export type Solids = {
  circles: Circle[];
  rects: Rect[];
  lots: LotBox[];
  grid?: Map<number, Circle[]>;
  /** Each 8 m square lists only the rects within FAR of it (clearanceAt). */
  rectGrid?: Map<number, Rect[]>;
};

/** Bucket the trunks into 8 m squares, so "what's near here" only looks close by. */
const CELL = 8;
const cellKey = (ix: number, iz: number) => ix * 100003 + iz;
function gridOf(circles: Circle[]) {
  const grid = new Map<number, Circle[]>();
  for (const c of circles) {
    const k = cellKey(Math.floor(c.x / CELL), Math.floor(c.z / CELL));
    let list = grid.get(k);
    if (!list) grid.set(k, (list = []));
    list.push(c);
  }
  return grid;
}
/** Clearance is only ever compared with a few meters; beyond this it is "plenty". */
const FAR = 14;

/**
 * Rects bucketed into the same 8 m squares, each listed in every square
 * within FAR of it, so a clearance check reads one bucket instead of every
 * building on the trip (review: ~1 s on a long off-road leg).
 */
function rectGridOf(rects: Rect[]) {
  const grid = new Map<number, Rect[]>();
  for (const r of rects) {
    const i0 = Math.floor((r.minX - FAR) / CELL),
      i1 = Math.floor((r.maxX + FAR) / CELL),
      j0 = Math.floor((r.minZ - FAR) / CELL),
      j1 = Math.floor((r.maxZ + FAR) / CELL);
    // A huge slab (bigger than the trip area itself) stays on the slow path.
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 4000) return undefined;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const k = cellKey(i, j);
        let list = grid.get(k);
        if (!list) grid.set(k, (list = []));
        list.push(r);
      }
  }
  return grid;
}

const rectDist = (r: Rect, x: number, z: number) =>
  Math.hypot(Math.max(r.minX - x, 0, x - r.maxX), Math.max(r.minZ - z, 0, z - r.maxZ));

/** How far a point is from the nearest solid surface (negative never happens: 0 inside). */
export function clearanceAt(s: Solids, x: number, z: number): number {
  let d = s.grid ? FAR : Infinity;
  if (s.grid) {
    const reach = Math.ceil((FAR + 2.5) / CELL);
    const ix = Math.floor(x / CELL),
      iz = Math.floor(z / CELL);
    for (let i = -reach; i <= reach; i++)
      for (let j = -reach; j <= reach; j++) {
        const list = s.grid.get(cellKey(ix + i, iz + j));
        if (list) for (const c of list) d = Math.min(d, Math.hypot(c.x - x, c.z - z) - c.r);
      }
  } else for (const c of s.circles) d = Math.min(d, Math.hypot(c.x - x, c.z - z) - c.r);
  // With the grid, anything further than FAR can't lower d (it starts at FAR).
  const nearRects = s.grid && s.rectGrid ? (s.rectGrid.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? []) : s.rects;
  for (const r of nearRects) d = Math.min(d, rectDist(r, x, z));
  for (const l of s.lots) {
    const p = worldToLot(x, z, l.site);
    d = Math.min(d, rectDist(l.rect, p.x, p.z));
  }
  return Math.max(0, d);
}

const wet = (x: number, z: number) => waterDepthAt(x, z) > 0.25;

// ---------------------------------------------------------------------------
// The grid search
// ---------------------------------------------------------------------------

type Grid = {
  minX: number;
  minZ: number;
  cell: number;
  w: number;
  h: number;
  /** 0 free, 1 extra-safe zone (costs more), 2 blocked. */
  cost: Uint8Array;
};

function buildGrid(box: Rect, solids: Solids, need: number, cell: number): Grid {
  const w = Math.ceil((box.maxX - box.minX) / cell) + 1,
    h = Math.ceil((box.maxZ - box.minZ) / cell) + 1;
  const cost = new Uint8Array(w * h);
  const mark = (cx: number, cz: number, r: number, hard: number) => {
    const soft = hard + SOFT;
    const i0 = Math.max(0, Math.floor((cx - soft - box.minX) / cell)),
      i1 = Math.min(w - 1, Math.ceil((cx + soft - box.minX) / cell));
    const j0 = Math.max(0, Math.floor((cz - soft - box.minZ) / cell)),
      j1 = Math.min(h - 1, Math.ceil((cz + soft - box.minZ) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(box.minX + i * cell - cx, box.minZ + j * cell - cz) - r;
        const k = j * w + i;
        if (d < hard) cost[k] = 2;
        else if (d < soft && cost[k] < 1) cost[k] = 1;
      }
  };
  for (const c of solids.circles) mark(c.x, c.z, c.r, need);
  // Rects and station lots: each one marks only the cells near it (review:
  // testing every rect from every cell took ~1 s on a long off-road leg).
  const reach = need + SOFT;
  const markNear = (minX: number, maxX: number, minZ: number, maxZ: number, distAt: (x: number, z: number) => number) => {
    const i0 = Math.max(0, Math.floor((minX - reach - box.minX) / cell)),
      i1 = Math.min(w - 1, Math.ceil((maxX + reach - box.minX) / cell));
    const j0 = Math.max(0, Math.floor((minZ - reach - box.minZ) / cell)),
      j1 = Math.min(h - 1, Math.ceil((maxZ + reach - box.minZ) / cell));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        if (cost[k] === 2) continue;
        const d = distAt(box.minX + i * cell, box.minZ + j * cell);
        if (d < need) cost[k] = 2;
        else if (d < reach && cost[k] < 1) cost[k] = 1;
      }
  };
  for (const r of solids.rects) markNear(r.minX, r.maxX, r.minZ, r.maxZ, (x, z) => rectDist(r, x, z));
  for (const l of solids.lots) {
    // The lot is turned: mark round the world box of its four corners.
    const cs = [
      lotToWorld(l.rect.minX, l.rect.minZ, l.site),
      lotToWorld(l.rect.maxX, l.rect.minZ, l.site),
      lotToWorld(l.rect.minX, l.rect.maxZ, l.site),
      lotToWorld(l.rect.maxX, l.rect.maxZ, l.site),
    ];
    markNear(
      Math.min(...cs.map((c) => c.x)),
      Math.max(...cs.map((c) => c.x)),
      Math.min(...cs.map((c) => c.z)),
      Math.max(...cs.map((c) => c.z)),
      (x, z) => {
        const p = worldToLot(x, z, l.site);
        return rectDist(l.rect, p.x, p.z);
      },
    );
  }
  // Water: test each cell directly.
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (cost[k] !== 2 && wet(box.minX + i * cell, box.minZ + j * cell)) cost[k] = 2;
    }
  return { minX: box.minX, minZ: box.minZ, cell, w, h, cost };
}

/** A* over the grid, 8 ways. Returns world points or null. */
function aStar(g: Grid, from: P, to: P): P[] | null {
  const { w, h, cell } = g;
  const idx = (p: P) => {
    const i = Math.max(0, Math.min(w - 1, Math.round((p.x - g.minX) / cell)));
    const j = Math.max(0, Math.min(h - 1, Math.round((p.z - g.minZ) / cell)));
    return j * w + i;
  };
  const s = idx(from),
    t = idx(to);
  // The car may start (or the bay may sit) close to something: free a small
  // circle round each end so the search can leave and arrive.
  for (const k of [s, t]) {
    const ci = k % w,
      cj = (k / w) | 0;
    const R = Math.ceil(4 / cell);
    for (let j = -R; j <= R; j++)
      for (let i = -R; i <= R; i++) {
        const ii = ci + i,
          jj = cj + j;
        if (ii >= 0 && jj >= 0 && ii < w && jj < h && i * i + j * j <= R * R && g.cost[jj * w + ii] === 2 && !wet(g.minX + ii * cell, g.minZ + jj * cell))
          g.cost[jj * w + ii] = 1;
      }
  }
  const n = w * h;
  const best = new Float32Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  // Binary heap of (f, node).
  const heapF: number[] = [],
    heapN: number[] = [];
  const push = (f: number, k: number) => {
    let i = heapF.length;
    heapF.push(f);
    heapN.push(k);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[i] = heapF[p];
      heapN[i] = heapN[p];
      i = p;
    }
    heapF[i] = f;
    heapN[i] = k;
  };
  const pop = () => {
    const top = heapN[0];
    const lf = heapF.pop()!,
      ln = heapN.pop()!;
    if (heapF.length) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1,
          r = l + 1;
        let m = i,
          mf = lf;
        if (l < heapF.length && heapF[l] < mf) {
          m = l;
          mf = heapF[l];
        }
        if (r < heapF.length && heapF[r] < mf) {
          m = r;
          mf = heapF[r];
        }
        if (m === i) break;
        heapF[i] = heapF[m];
        heapN[i] = heapN[m];
        i = m;
      }
      heapF[i] = lf;
      heapN[i] = ln;
    }
    return top;
  };
  const ti = t % w,
    tj = (t / w) | 0;
  const hfn = (k: number) => {
    const dx = Math.abs((k % w) - ti),
      dz = Math.abs(((k / w) | 0) - tj);
    return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * cell;
  };
  best[s] = 0;
  push(hfn(s), s);
  const DIRS = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
  ];
  while (heapF.length) {
    const k = pop();
    if (closed[k]) continue;
    closed[k] = 1;
    if (k === t) break;
    const ci = k % w,
      cj = (k / w) | 0;
    for (const [di, dj, len] of DIRS) {
      const ii = ci + di,
        jj = cj + dj;
      if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
      const nk = jj * w + ii;
      const c = g.cost[nk];
      if (c === 2 || closed[nk]) continue;
      // No squeezing diagonally between two blocked squares.
      if (di && dj && (g.cost[cj * w + ii] === 2 || g.cost[jj * w + ci] === 2)) continue;
      const nb = best[k] + len * cell * (c === 1 ? 2.5 : 1);
      if (nb < best[nk]) {
        best[nk] = nb;
        prev[nk] = k;
        push(nb + hfn(nk), nk);
      }
    }
  }
  if (!closed[t]) return null;
  const out: P[] = [];
  for (let k = t; k >= 0; k = prev[k]) out.push({ x: g.minX + (k % w) * cell, z: g.minZ + ((k / w) | 0) * cell });
  out.reverse();
  out[0] = from;
  out[out.length - 1] = to;
  return out;
}

/** Is the straight line a-b at least `need` from every solid (and dry)? */
export function lineClear(s: Solids, a: P, b: P, need: number): boolean {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(len / 0.5));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = a.x + (b.x - a.x) * t,
      z = a.z + (b.z - a.z) * t;
    if (clearanceAt(s, x, z) < need || wet(x, z)) return false;
  }
  return true;
}

/** Pull a grid path tight, keeping every straight bit inside the extra-safe zone. */
function tighten(s: Solids, path: P[], need: number): P[] {
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    // Far along the path still reachable in a straight line with full air.
    // Galloping (1, 2, 4... steps, then halving) instead of trying every
    // point back from the end: that was O(n²) line checks, ~1 s on a long
    // off-road leg (review). Every leg it keeps is still checked clear.
    const last = path.length - 1;
    let j = i + 1,
      step = 1;
    while (j + step <= last && lineClear(s, path[i], path[j + step], need + SOFT * 0.8)) {
      j += step;
      step *= 2;
    }
    while (step > 1) {
      step >>= 1;
      if (j + step <= last && lineClear(s, path[i], path[j + step], need + SOFT * 0.8)) j += step;
    }
    if (j === i + 1) {
      // Not even the next step is in the safe zone (a tight squeeze): take
      // the longest straight bit that keeps the plain clearance.
      let k = Math.min(path.length - 1, i + 12);
      while (k > i + 1 && !lineClear(s, path[i], path[k], need)) k--;
      j = k;
    }
    out.push(path[j]);
    i = j;
  }
  return out;
}

const NEED = CAR_HALF_WIDTH + CLEARANCE;

/**
 * Make a route safe: every leg that would pass too close to something is
 * replaced by a way round. `ends` legs (from the car, into the bay) may run
 * closer at their very ends, where the car or the bay already is.
 */
/** Longest leg searched in one go: a long diagonal leg's box is mostly empty map. */
const MAX_LEG = 120;

export function clearPath(input: P[]): { points: P[]; minClearance: number } {
  // Cut long legs into short ones, so each search box hugs the line (review:
  // a far-corner leg searched a ~2 km square, hundreds of ms on the main thread).
  const points: P[] = [input[0]];
  for (let i = 1; i < input.length; i++) {
    const a = input[i - 1],
      b = input[i];
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / MAX_LEG);
    for (let k = 1; k < n; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n };
      // Only cut where the car could really stand: never a waypoint in the
      // lake or inside something (the search would fail round it, widening).
      const here = { minX: p.x, maxX: p.x, minZ: p.z, maxZ: p.z };
      if (!wet(p.x, p.z) && clearanceAt(solidsIn(here, 8), p.x, p.z) >= NEED + SOFT) points.push(p);
    }
    points.push(b);
  }
  const out: P[] = [points[0]];
  let minClear = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = out[out.length - 1],
      b = points[i];
    const box = {
      minX: Math.min(a.x, b.x),
      maxX: Math.max(a.x, b.x),
      minZ: Math.min(a.z, b.z),
      maxZ: Math.max(a.z, b.z),
    };
    const solids = solidsIn(box, 40);
    if (lineClear(solids, a, b, NEED)) {
      out.push(b);
      continue;
    }
    // Search a box around the leg; wider if the first try finds no way.
    let found: P[] | null = null;
    for (const [pad, need] of [[40, NEED], [120, NEED], [120, CAR_HALF_WIDTH + 0.9], [200, CAR_HALF_WIDTH + 0.5], [200, CAR_HALF_WIDTH + 0.2]] as const) {
      const area = { minX: box.minX - pad, maxX: box.maxX + pad, minZ: box.minZ - pad, maxZ: box.maxZ + pad };
      const cells = ((area.maxX - area.minX) * (area.maxZ - area.minZ));
      const cell = cells > 1.5e6 ? 2 : 1;
      const solidsWide = pad > 40 ? solidsIn(area, 8) : solids;
      const grid = buildGrid(area, solidsWide, need, cell);
      const path = aStar(grid, a, b);
      if (path) {
        found = tighten(solidsWide, path, need);
        break;
      }
    }
    if (!found) found = [a, b];
    for (let k = 1; k < found.length; k++) out.push(found[k]);
  }
  // Shortcut little zig-zags (a road junction's kink) wherever the straight
  // line keeps the full air and stays within a few meters of the corner.
  for (let i = 0; i + 2 < out.length; ) {
    const a = out[i],
      b = out[i + 1],
      c = out[i + 2];
    const lc = Math.hypot(c.x - a.x, c.z - a.z) || 1;
    const off = Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / lc;
    const box = { minX: Math.min(a.x, c.x), maxX: Math.max(a.x, c.x), minZ: Math.min(a.z, c.z), maxZ: Math.max(a.z, c.z) };
    if (off < 15 && i + 2 < out.length - 1 && lineClear(solidsIn(box, 8), a, c, NEED)) out.splice(i + 1, 1);
    else i++;
  }
  // Report the tightest spot (skipping the first and last 3 m, where the car and bay are).
  for (let i = 1; i < out.length; i++) {
    const a = out[i - 1],
      b = out[i];
    const box = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z) };
    const s = solidsIn(box, 8);
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0; d <= len; d += 1) {
      const x = a.x + ((b.x - a.x) * d) / (len || 1),
        z = a.z + ((b.z - a.z) * d) / (len || 1);
      if (Math.hypot(x - out[0].x, z - out[0].z) < 3 || Math.hypot(x - out[out.length - 1].x, z - out[out.length - 1].z) < 3) continue;
      minClear = Math.min(minClear, clearanceAt(s, x, z));
    }
  }
  return { points: out, minClearance: minClear };
}

/**
 * Round every bend into an arc the car can really drive (radius `radius`,
 * smaller only where the legs are short), so following the path never
 * swings wide at a hairpin. An arc is only used where it keeps clear of
 * everything; otherwise the sharp corner stays and the car takes it slowly.
 */
export function roundCorners(points: P[], radius = 7): P[] {
  if (points.length < 3) return points;
  const out: P[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1],
      b = points[i],
      c = points[i + 1];
    const l1 = Math.hypot(b.x - a.x, b.z - a.z),
      l2 = Math.hypot(c.x - b.x, c.z - b.z);
    if (l1 < 0.5 || l2 < 0.5) {
      out.push(b);
      continue;
    }
    const u1 = { x: (b.x - a.x) / l1, z: (b.z - a.z) / l1 },
      u2 = { x: (c.x - b.x) / l2, z: (c.z - b.z) / l2 };
    const turn = Math.acos(Math.max(-1, Math.min(1, u1.x * u2.x + u1.z * u2.z)));
    if (turn < 0.05) {
      out.push(b);
      continue;
    }
    // Keep the last leg into the bay straight (it lines the car up).
    const maxT = Math.min(l1 * (i === 1 ? 0.9 : 0.5), l2 * (i === points.length - 2 ? 0.45 : 0.5));
    const t = Math.min(radius * Math.tan(turn / 2), maxT);
    const r = t / Math.tan(turn / 2);
    const p1 = { x: b.x - u1.x * t, z: b.z - u1.z * t };
    // Centre of the arc: from p1, sideways toward the inside of the bend.
    const cross = u1.x * u2.z - u1.z * u2.x;
    const nx = cross > 0 ? -u1.z : u1.z,
      nz = cross > 0 ? u1.x : -u1.x;
    const cx = p1.x + nx * r,
      cz = p1.z + nz * r;
    const a0 = Math.atan2(p1.z - cz, p1.x - cx);
    const steps = Math.max(2, Math.ceil((r * turn) / 1.2));
    const arc: P[] = [];
    const dir = cross > 0 ? 1 : -1;
    for (let k = 0; k <= steps; k++) {
      const ang = a0 + dir * turn * (k / steps);
      arc.push({ x: cx + Math.cos(ang) * r, z: cz + Math.sin(ang) * r });
    }
    const box = {
      minX: Math.min(...arc.map((p) => p.x)),
      maxX: Math.max(...arc.map((p) => p.x)),
      minZ: Math.min(...arc.map((p) => p.z)),
      maxZ: Math.max(...arc.map((p) => p.z)),
    };
    const s = solidsIn(box, 6);
    const ok = arc.every((p) => clearanceAt(s, p.x, p.z) >= CAR_HALF_WIDTH + 0.6 && !wet(p.x, p.z));
    if (ok) out.push(...arc);
    else out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}
