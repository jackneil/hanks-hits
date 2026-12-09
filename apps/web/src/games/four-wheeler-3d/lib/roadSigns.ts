/**
 * Hank: "there should be a sign that says where the road is going on every
 * single turn, every single spot where there is a different path. It should
 * show every single thing that goes this way."
 *
 * The roads become a graph (every place two roads meet, a driveway leaves a
 * road, or a trail forks). At each fork, the shortest drive over that graph
 * to every GPS place decides which road leaving the fork it goes down. Then
 * every road coming INTO the fork gets a sign a little before it, on the
 * driver's right, listing every place down each of the other roads: one
 * panel per road with an arrow, big places first, then the rest, each group
 * nearest first, with miles. Nothing is ever dropped; a road with lots of
 * places gets a taller, wider panel.
 *
 * The graph is built once; each fork's signs are worked out the first time
 * something asks for them (the view only asks for forks near the rider).
 */

import { DESTINATIONS, type Destination } from "./destinations";
import { MUDFEST_TRAIL, TRAIL_PATCH_RADIUS, TRAIL_STEP } from "./mudfest";
import { noSignAreaAt } from "./noSignAreas";
import { BUILDING_RECTS, TRAIL_LINK_GAP, inRect, onMountain, plannedRoads } from "./roadNetwork";
import { distanceToRoad, drivableSegments, heightAt } from "./terrain";

/** Fork nodes this close together are one fork (a crossroads, a slip road). */
const CLUSTER = 14;
/** The fork's own area: roads leave it at this distance from its middle. */
const ZONE = 16;
/** Signs stand this far (along the road) before the edge of the fork's area. */
const LEAD = 10;
/** Places this close to the fork are "here", not down a road. */
const HERE = 30;
/** The rider's map is a little bigger than the miles a straight line gives. */
const METERS_PER_MILE = 1609;

/** The big places: first on every panel they are on, in big letters. */
export const BIG_PLACES = new Set([
  "mudfest",
  "mountain",
  "armyBase",
  "buckys",
  "airfield",
  "race",
  "lake",
  "house",
  "dealership",
  "yard",
  "anyStore",
]);

export type SignColor = "green" | "brown" | "blue";

export type SignRow = {
  id: string;
  label: string;
  miles: number;
  color: SignColor;
  big: boolean;
};
export type SignPanel = {
  /** Turn from the driver's heading to this road, radians (+ = left). */
  turn: number;
  arrow: "left" | "straight" | "right";
  rows: SignRow[];
};
export type RoadSign = {
  id: string;
  /** Which fork this sign is for, and which road it stands on. */
  fork: number;
  approach: number;
  /** Place in the sequence on this road: 0 is the board nearest the fork. */
  board: number;
  boards: number;
  x: number;
  z: number;
  y: number;
  /** The way the face looks (back toward the drivers who read it). */
  facing: number;
  /** The spot on the road the sign stands beside. */
  roadX: number;
  roadZ: number;
  /** Road half width where it stands (the board is set off past it). */
  roadHalf: number;
  panels: SignPanel[];
};
export type Fork = {
  id: number;
  x: number;
  z: number;
  /** Heading of each road leaving the fork (forward = (sin, cos)). */
  headings: number[];
};

/** Smallest signed difference between two angles. */
export function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Sign colours like real road signs: green to stores and towns, brown to fun, blue to services. */
export function signColor(d: Destination): SignColor {
  if (
    d.kind === "wash" ||
    d.kind === "garage" ||
    d.kind === "sell" ||
    d.kind === "train" ||
    /^buckys|^station-|^helipad-|airfield|hydrant/i.test(d.id)
  )
    return "blue";
  if (
    d.kind === "activities" ||
    d.kind === "race" ||
    d.kind === "fishing" ||
    d.kind === "stand" ||
    d.kind === "launch" ||
    /mudfest|mountain|deepMud|camp|lake/i.test(d.id)
  )
    return "brown";
  return "green";
}

/** The name as it reads on a sign: short and plain. */
export function signLabel(d: Destination): string {
  if (d.id === "armyHut") return "Briefing Hut";
  return d.label.replace(/\s*\(.*?\)\s*/g, " ").trim();
}

// ---------------------------------------------------------------------------
// The road graph
// ---------------------------------------------------------------------------

type Edge = { to: number; len: number };
type Graph = {
  nx: number[];
  nz: number[];
  half: number[];
  adj: Edge[][];
};

let graphCache: Graph | null = null;

type Seg = { x1: number; z1: number; x2: number; z2: number; halfWidth: number; trail?: boolean };

/** The Mudfest trail loop is ridden like a road, so its forks get signs too. */
function trailSegments(): Seg[] {
  const out: Seg[] = [];
  const pts = MUDFEST_TRAIL;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    // A gap means a feature cut the trail there; it does not join across.
    if (Math.hypot(b.x - a.x, b.z - a.z) > TRAIL_STEP * 2.2) continue;
    out.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z, halfWidth: TRAIL_PATCH_RADIUS, trail: true });
  }
  return out;
}

function buildGraph(): Graph {
  const segs: Seg[] = [...drivableSegments(), ...trailSegments()];
  const nx: number[] = [],
    nz: number[] = [],
    half: number[] = [];
  const snap = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.round(x / 2)},${Math.round(z / 2)}`;
  const nodeAt = (x: number, z: number, h: number): number => {
    const cx = Math.round(x / 2),
      cz = Math.round(z / 2);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const n of snap.get(`${cx + i},${cz + j}`) ?? [])
          if (Math.hypot(nx[n] - x, nz[n] - z) < 1) {
            half[n] = Math.max(half[n], h);
            return n;
          }
    const n = nx.length;
    nx.push(x);
    nz.push(z);
    half.push(h);
    const k = key(x, z);
    const list = snap.get(k);
    if (list) list.push(n);
    else snap.set(k, [n]);
    return n;
  };

  // Each segment, cut wherever another road ends on it or crosses it.
  type Cut = { t: number; node: number };
  const ends = segs.map((s) => [nodeAt(s.x1, s.z1, s.halfWidth), nodeAt(s.x2, s.z2, s.halfWidth)]);
  const cuts: Cut[][] = segs.map(() => []);
  const degree = new Map<number, number>();
  for (const [a, b] of ends) {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }
  // A grid of segments for the near look-ups.
  const CELL = 48;
  const grid = new Map<string, number[]>();
  segs.forEach((s, i) => {
    for (
      let cx = Math.floor((Math.min(s.x1, s.x2) - 16) / CELL);
      cx <= Math.floor((Math.max(s.x1, s.x2) + 16) / CELL);
      cx++
    )
      for (
        let cz = Math.floor((Math.min(s.z1, s.z2) - 16) / CELL);
        cz <= Math.floor((Math.max(s.z1, s.z2) + 16) / CELL);
        cz++
      ) {
        const k = `${cx},${cz}`;
        const list = grid.get(k);
        if (list) list.push(i);
        else grid.set(k, [i]);
      }
  });
  const near = (x: number, z: number) =>
    grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? [];

  const trailNode = new Set<number>();
  segs.forEach((s, i) => {
    if (s.trail) trailNode.add(ends[i][0]).add(ends[i][1]);
  });
  // Which nodes each node touches, to keep a road end from joining itself.
  const touches = new Map<number, number[]>();
  for (const [a, b] of ends) {
    touches.set(a, [...(touches.get(a) ?? []), b]);
    touches.set(b, [...(touches.get(b) ?? []), a]);
  }
  /** Nodes along the same road within a few steps (and 30 m) of a road end. */
  const ownRoad = (n: number): Set<number> => {
    const seen = new Set([n]);
    let frontier = [n];
    for (let hop = 0; hop < 8; hop++) {
      const next: number[] = [];
      for (const m of frontier)
        for (const o of touches.get(m) ?? [])
          if (!seen.has(o) && Math.hypot(nx[o] - nx[n], nz[o] - nz[n]) < 30) {
            seen.add(o);
            next.push(o);
          }
      frontier = next;
    }
    return seen;
  };
  // A road that ends on the side of another road joins it there.
  for (let n = 0; n < nx.length; n++) {
    if (degree.get(n) !== 1) continue;
    const own = ownRoad(n);
    let best: { i: number; t: number; d: number } | null = null;
    for (const i of near(nx[n], nz[n])) {
      if (own.has(ends[i][0]) && own.has(ends[i][1])) continue;
      const s = segs[i];
      const dx = s.x2 - s.x1,
        dz = s.z2 - s.z1;
      const l2 = dx * dx + dz * dz || 1;
      const t = Math.min(1, Math.max(0, ((nx[n] - s.x1) * dx + (nz[n] - s.z1) * dz) / l2));
      const d = Math.hypot(nx[n] - (s.x1 + dx * t), nz[n] - (s.z1 + dz * t));
      // A mud link stops short of the trail (no trail mud on a road): it still joins it.
      if (s.trail && trailNode.has(n)) continue;
      const reach = s.trail ? TRAIL_LINK_GAP + 4 : s.halfWidth + 3;
      if (d <= reach && (!best || d < best.d)) best = { i, t, d };
    }
    if (best) cuts[best.i].push({ t: best.t, node: n });
  }
  // Roads that cross in the middle meet there too.
  const seen = new Set<string>();
  for (const list of grid.values())
    for (let p = 0; p < list.length; p++)
      for (let q = p + 1; q < list.length; q++) {
        const i = Math.min(list[p], list[q]),
          j = Math.max(list[p], list[q]);
        const k = `${i}:${j}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const [a0, a1] = ends[i],
          [b0, b1] = ends[j];
        if (a0 === b0 || a0 === b1 || a1 === b0 || a1 === b1) continue;
        const A = segs[i],
          B = segs[j];
        const rx = A.x2 - A.x1,
          rz = A.z2 - A.z1,
          sx = B.x2 - B.x1,
          sz = B.z2 - B.z1;
        const den = rx * sz - rz * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((B.x1 - A.x1) * sz - (B.z1 - A.z1) * sx) / den;
        const u = ((B.x1 - A.x1) * rz - (B.z1 - A.z1) * rx) / den;
        if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue;
        const node = nodeAt(A.x1 + rx * t, A.z1 + rz * t, Math.max(A.halfWidth, B.halfWidth));
        cuts[i].push({ t, node });
        cuts[j].push({ t: u, node });
      }

  const adj: Edge[][] = [];
  const link = (a: number, b: number) => {
    if (a === b) return;
    while (adj.length < nx.length) adj.push([]);
    const len = Math.hypot(nx[a] - nx[b], nz[a] - nz[b]);
    if (adj[a].some((e) => e.to === b)) return;
    adj[a].push({ to: b, len });
    adj[b].push({ to: a, len });
  };
  segs.forEach((s, i) => {
    // A road that ended beside this one joins at a new point on this road,
    // with a short stub out to its end.
    for (const c of cuts[i]) {
      const px = s.x1 + (s.x2 - s.x1) * c.t,
        pz = s.z1 + (s.z2 - s.z1) * c.t;
      if (Math.hypot(nx[c.node] - px, nz[c.node] - pz) > 0.5) {
        const mid = nodeAt(px, pz, s.halfWidth);
        link(mid, c.node);
        c.node = mid;
      }
    }
    const chain = [ends[i][0], ...cuts[i].sort((a, b) => a.t - b.t).map((c) => c.node), ends[i][1]];
    for (let k = 0; k + 1 < chain.length; k++) link(chain[k], chain[k + 1]);
  });
  while (adj.length < nx.length) adj.push([]);
  return { nx, nz, half, adj };
}

function graph(): Graph {
  if (!graphCache) {
    const g = buildGraph();
    // A trail that starts on a pad (the mountain road off plot 6) is driven
    // to across the pad: join its start to the nearest road off the trail.
    for (const t of trailStarts()) {
      let start = -1,
        best = Infinity;
      for (let n = 0; n < g.nx.length; n++) {
        const d = Math.hypot(g.nx[n] - t.from.x, g.nz[n] - t.from.z);
        if (d < best) {
          best = d;
          start = n;
        }
      }
      if (start < 0 || best > 3) continue;
      const own = new Set([start]);
      const stack = [start];
      while (stack.length)
        for (const e of g.adj[stack.pop()!])
          if (!own.has(e.to)) {
            own.add(e.to);
            stack.push(e.to);
          }
      let near = -1,
        nd = 100;
      for (let n = 0; n < g.nx.length; n++) {
        if (own.has(n) || !g.adj[n].length) continue;
        const d = Math.hypot(g.nx[n] - g.nx[start], g.nz[n] - g.nz[start]);
        if (d < nd) {
          nd = d;
          near = n;
        }
      }
      if (near >= 0) {
        g.adj[start].push({ to: near, len: nd });
        g.adj[near].push({ to: start, len: nd });
      }
    }
    bridgeGaps(g);
    graphCache = g;
  }
  return graphCache;
}

/** Road ends this close across open ground (a pad, a parade ground) are driven between. */
const BRIDGE = 70;

/**
 * A bit of road cut off from the rest (the army base's own roads, past its
 * parade ground) still gets you somewhere: join it to the main network
 * between the closest pair of points where one of them is a road end.
 */
function bridgeGaps(g: Graph) {
  for (let pass = 0; pass < 8; pass++) {
    const comp = new Int32Array(g.nx.length).fill(-1);
    const sizes: number[] = [];
    for (let n = 0; n < g.nx.length; n++) {
      if (comp[n] >= 0 || !g.adj[n].length) continue;
      const c = sizes.length;
      let size = 0;
      const stack = [n];
      comp[n] = c;
      while (stack.length) {
        const m = stack.pop()!;
        size++;
        for (const e of g.adj[m])
          if (comp[e.to] < 0) {
            comp[e.to] = c;
            stack.push(e.to);
          }
      }
      sizes.push(size);
    }
    const main = sizes.indexOf(Math.max(...sizes));
    let joined = false;
    for (let c = 0; c < sizes.length; c++) {
      if (c === main || sizes[c] < 10) continue;
      let best = { d: BRIDGE, a: -1, b: -1 };
      for (let a = 0; a < g.nx.length; a++) {
        if (comp[a] !== c) continue;
        for (let b = 0; b < g.nx.length; b++) {
          if (comp[b] !== main) continue;
          if (g.adj[a].length > 1 && g.adj[b].length > 1) continue;
          const d = Math.hypot(g.nx[a] - g.nx[b], g.nz[a] - g.nz[b]);
          if (d < best.d) best = { d, a, b };
        }
      }
      if (best.a >= 0) {
        g.adj[best.a].push({ to: best.b, len: best.d });
        g.adj[best.b].push({ to: best.a, len: best.d });
        joined = true;
      }
    }
    if (!joined) return;
  }
}

// ---------------------------------------------------------------------------
// Forks
// ---------------------------------------------------------------------------

type ForkData = Fork & {
  zone: Set<number>;
  /** Per road leaving: the first node outside the fork's area. */
  exits: { from: number; to: number; len: number }[][];
};

let forkCache: ForkData[] | null = null;

/** Walk along a road from `from` -> `to` until `dist` meters from (x, z). */
function walk(g: Graph, from: number, to: number, x: number, z: number, dist: number) {
  let prev = from,
    cur = to;
  for (let steps = 0; steps < 200; steps++) {
    if (Math.hypot(g.nx[cur] - x, g.nz[cur] - z) >= dist) break;
    const next = g.adj[cur].filter((e) => e.to !== prev);
    if (next.length !== 1) break;
    prev = cur;
    cur = next[0].to;
  }
  return { prev, cur };
}

function buildForks(): ForkData[] {
  const g = graph();
  const forkNodes: number[] = [];
  for (let n = 0; n < g.nx.length; n++) if (g.adj[n].length >= 3) forkNodes.push(n);
  // Cluster fork nodes that sit together.
  const parent = forkNodes.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < forkNodes.length; i++)
    for (let j = i + 1; j < forkNodes.length; j++) {
      const a = forkNodes[i],
        b = forkNodes[j];
      if (Math.hypot(g.nx[a] - g.nx[b], g.nz[a] - g.nz[b]) < CLUSTER) parent[find(i)] = find(j);
    }
  const groups = new Map<number, number[]>();
  forkNodes.forEach((n, i) => {
    const r = find(i);
    const list = groups.get(r);
    if (list) list.push(n);
    else groups.set(r, [n]);
  });

  const forks: ForkData[] = [];
  for (const members of groups.values()) {
    const x = members.reduce((s, n) => s + g.nx[n], 0) / members.length;
    const z = members.reduce((s, n) => s + g.nz[n], 0) / members.length;
    // The fork's area: every node reachable from it without leaving ZONE.
    const zone = new Set<number>(members);
    const stack = [...members];
    while (stack.length) {
      const n = stack.pop()!;
      for (const e of g.adj[n])
        if (!zone.has(e.to) && Math.hypot(g.nx[e.to] - x, g.nz[e.to] - z) < ZONE) {
          zone.add(e.to);
          stack.push(e.to);
        }
    }
    // Roads leaving the area, grouped by direction.
    const roads: { heading: number; exits: { from: number; to: number; len: number }[] }[] = [];
    for (const n of zone)
      for (const e of g.adj[n]) {
        if (zone.has(e.to)) continue;
        const far = walk(g, n, e.to, x, z, 35);
        const heading = Math.atan2(g.nx[far.cur] - x, g.nz[far.cur] - z);
        const same = roads.find((r) => Math.abs(angleDiff(r.heading, heading)) < (12 * Math.PI) / 180);
        if (same) same.exits.push({ from: n, to: e.to, len: e.len });
        else roads.push({ heading, exits: [{ from: n, to: e.to, len: e.len }] });
      }
    if (roads.length < 3) continue;
    forks.push({
      id: forks.length,
      x,
      z,
      headings: roads.map((r) => r.heading),
      zone,
      exits: roads.map((r) => r.exits),
    });
  }
  return forks;
}

function forkData(): ForkData[] {
  if (!forkCache) forkCache = buildForks();
  return forkCache;
}

/** Every fork on the map. */
export function forks(): Fork[] {
  return forkData().map(({ id, x, z, headings }) => ({ id, x, z, headings }));
}

// ---------------------------------------------------------------------------
// Routing
// ---------------------------------------------------------------------------

let compCache: { comp: Int32Array; main: number } | null = null;

/** Which connected bit of road each node is on, and which bit is the main network. */
function components() {
  if (compCache) return compCache;
  const g = graph();
  const comp = new Int32Array(g.nx.length).fill(-1);
  const sizes: number[] = [];
  for (let n = 0; n < g.nx.length; n++) {
    if (comp[n] >= 0) continue;
    const c = sizes.length;
    let size = 0;
    const stack = [n];
    comp[n] = c;
    while (stack.length) {
      const m = stack.pop()!;
      size++;
      for (const e of g.adj[m])
        if (comp[e.to] < 0) {
          comp[e.to] = c;
          stack.push(e.to);
        }
    }
    sizes.push(size);
  }
  compCache = { comp, main: sizes.indexOf(Math.max(...sizes)) };
  return compCache;
}

/** Tests: each connected bit of road, biggest first (node count and a sample point). */
export function roadComponentsForTests(): { size: number; x: number; z: number; minX: number; maxX: number }[] {
  const g = graph();
  const { comp } = components();
  const by = new Map<number, { size: number; x: number; z: number; minX: number; maxX: number }>();
  for (let n = 0; n < g.nx.length; n++) {
    const c = by.get(comp[n]) ?? { size: 0, x: g.nx[n], z: g.nz[n], minX: Infinity, maxX: -Infinity };
    c.size++;
    c.minX = Math.min(c.minX, g.nx[n]);
    c.maxX = Math.max(c.maxX, g.nx[n]);
    by.set(comp[n], c);
  }
  return [...by.values()].sort((a, b) => b.size - a.size);
}

/** Tests: is the road point nearest (x, z) on the main road network? */
export function onMainNetworkForTests(x: number, z: number): boolean {
  const g = graph();
  const { comp, main } = components();
  let best = -1,
    bestD = Infinity;
  for (let n = 0; n < g.nx.length; n++) {
    const d = Math.hypot(g.nx[n] - x, g.nz[n] - z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best >= 0 && bestD < 2 && comp[best] === main;
}

let placeNodes: { d: Destination; node: number; off: number }[] | null = null;

/** Each GPS place hangs off its nearest road node. */
function places() {
  if (placeNodes) return placeNodes;
  const g = graph();
  // Only the main road network: a loose bit of trail is no way to get anywhere.
  const { comp, main } = components();
  placeNodes = DESTINATIONS.map((d) => {
    let node = 0,
      off = Infinity;
    for (let n = 0; n < g.nx.length; n++) {
      if (comp[n] !== main) continue;
      const dist = Math.hypot(g.nx[n] - d.x, g.nz[n] - d.z);
      if (dist < off) {
        off = dist;
        node = n;
      }
    }
    return { d, node, off };
  });
  return placeNodes;
}

/** Tiny binary heap for Dijkstra. */
class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size() {
    return this.k.length;
  }
  push(key: number, val: number) {
    const k = this.k,
      v = this.v;
    k.push(key);
    v.push(val);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const k = this.k,
      v = this.v;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!,
      lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1,
          r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/** For one fork: which road out each place's shortest drive takes, and how far. */
export function routesFrom(forkId: number): { id: string; road: number; meters: number }[] {
  const g = graph();
  const f = forkData()[forkId];
  const dist = new Float64Array(g.nx.length).fill(Infinity);
  const road = new Int16Array(g.nx.length).fill(-1);
  const heap = new Heap();
  f.exits.forEach((exits, r) => {
    for (const e of exits) {
      const d = Math.hypot(g.nx[e.from] - f.x, g.nz[e.from] - f.z) + e.len;
      if (d < dist[e.to]) {
        dist[e.to] = d;
        road[e.to] = r;
        heap.push(d, e.to);
      }
    }
  });
  while (heap.size) {
    const [d, n] = heap.pop();
    if (d > dist[n]) continue;
    for (const e of g.adj[n]) {
      if (f.zone.has(e.to)) continue;
      const nd = d + e.len;
      if (nd < dist[e.to]) {
        dist[e.to] = nd;
        road[e.to] = road[n];
        heap.push(nd, e.to);
      }
    }
  }
  const out: { id: string; road: number; meters: number }[] = [];
  for (const p of places()) {
    if (Math.hypot(p.d.x - f.x, p.d.z - f.z) < HERE || f.zone.has(p.node)) continue;
    if (road[p.node] < 0) continue;
    out.push({ id: p.d.id, road: road[p.node], meters: dist[p.node] + p.off });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Signs
// ---------------------------------------------------------------------------

/** Board size helpers, shared with the view so placement keeps the whole board off the road. */
export const SIGN_LAYOUT = {
  colW: 3.2,
  gutter: 0.66,
  bigRow: 0.46,
  row: 0.38,
  gap: 0.08,
  pad: 0.06,
  /** Bottom of the board above the ground. */
  bottom: 1.5,
} as const;

/** The most places on one board; more go on boards further back down the road. */
export const MAX_BOARD_ROWS = 10;
/** Boards in a sequence stand this far apart along the road. */
export const BOARD_SPACING = 18;
/** Closest a squeezed sequence gets. */
const MIN_SPACING = 7;

/** A board's width, meters (one column: about 4 m). */
export function signWidth(): number {
  return SIGN_LAYOUT.gutter + SIGN_LAYOUT.colW + SIGN_LAYOUT.pad * 2;
}

/** A board's height, meters. */
export function signHeight(sign: Pick<RoadSign, "panels">): number {
  const L = SIGN_LAYOUT;
  let h = 0;
  for (const p of sign.panels)
    for (const r of p.rows) h += r.big ? L.bigRow : L.row;
  return h + sign.panels.length * L.pad * 2 + L.gap * (sign.panels.length - 1);
}

const signCache = new Map<number, RoadSign[]>();

function clearSpot(
  x: number,
  z: number,
  halfW: number,
  rx: number,
  rz: number,
  others: readonly { x: number; z: number }[],
): boolean {
  for (const o of others) if (Math.hypot(o.x - x, o.z - z) < halfW * 2 + 0.6) return false;
  if (noSignAreaAt(x, z)) return false;
  // The whole board (from one edge to the other) is off the road and out of buildings.
  for (const s of [-1, -0.5, 0, 0.5, 1]) {
    const px = x + rx * halfW * s,
      pz = z + rz * halfW * s;
    if (distanceToRoad(px, pz) < 0.8) return false;
    if (BUILDING_RECTS.some((b) => inRect({ x: px, z: pz }, b.rect, 1))) return false;
  }
  return true;
}

/**
 * A spot `dist` meters along a road, walking away from a fork: the road from
 * `from` to `to` and on through plain bends. `reached` is false when the road
 * ends (or forks again) first; the spot is then where it stopped.
 */
function alongRoad(g: Graph, from: number, to: number, dist: number) {
  let prev = from,
    cur = to,
    gone = 0;
  for (let steps = 0; steps < 400; steps++) {
    const len = Math.hypot(g.nx[cur] - g.nx[prev], g.nz[cur] - g.nz[prev]);
    if (gone + len >= dist && len > 0) {
      const t = (dist - gone) / len;
      const x = g.nx[prev] + (g.nx[cur] - g.nx[prev]) * t,
        z = g.nz[prev] + (g.nz[cur] - g.nz[prev]) * t;
      return { x, z, fx: -(g.nx[cur] - g.nx[prev]) / len, fz: -(g.nz[cur] - g.nz[prev]) / len, half: g.half[cur], reached: true, length: dist };
    }
    gone += len;
    const next = g.adj[cur].filter((e) => e.to !== prev);
    if (next.length !== 1) break;
    prev = cur;
    cur = next[0].to;
  }
  const len = Math.hypot(g.nx[cur] - g.nx[prev], g.nz[cur] - g.nz[prev]) || 1;
  return {
    x: g.nx[cur],
    z: g.nz[cur],
    fx: -(g.nx[cur] - g.nx[prev]) / len,
    fz: -(g.nz[cur] - g.nz[prev]) / len,
    half: g.half[cur],
    reached: false,
    length: gone,
  };
}

/** Panels for a set of rows, in sign order (straight, left, right). */
function panelsFor(list: readonly { panel: SignPanel; row: SignRow }[], order: readonly SignPanel[]): SignPanel[] {
  return order
    .map((panel) => ({ ...panel, rows: list.filter((x) => x.panel === panel).map((x) => x.row) }))
    .filter((p) => p.rows.length > 0);
}

/**
 * Every board at one fork. Each road coming in gets a sequence of boards on
 * the driver's right: the one nearest the fork has the big places and the
 * nearest ones, each board further back has the next places, and together
 * they list every place down every other road.
 */
export function signsAtFork(forkId: number): RoadSign[] {
  const hit = signCache.get(forkId);
  if (hit) return hit;
  const g = graph();
  const f = forkData()[forkId];
  const byId = new Map(DESTINATIONS.map((d) => [d.id, d]));
  const routes = routesFrom(forkId);
  // Hank: no signs inside the town, the army base, Mudfest or any other area.
  if (noSignAreaAt(f.x, f.z)) {
    signCache.set(forkId, []);
    return [];
  }
  const signs: RoadSign[] = [];
  const placed: { x: number; z: number }[] = [];
  const width = signWidth();
  f.headings.forEach((inHeading, approach) => {
    const driving = inHeading + Math.PI;
    const panels: SignPanel[] = [];
    f.headings.forEach((h, r) => {
      if (r === approach) return;
      const rows: SignRow[] = routes
        .filter((x) => x.road === r)
        .map((x) => {
          const d = byId.get(x.id)!;
          return {
            id: d.id,
            label: signLabel(d),
            miles: Math.max(0.1, Math.round((x.meters / METERS_PER_MILE) * 10) / 10),
            color: signColor(d),
            big: BIG_PLACES.has(d.id),
          };
        })
        .sort(rowOrder);
      if (!rows.length) return;
      const turn = angleDiff(h, driving);
      panels.push({
        turn,
        arrow: Math.abs(turn) < Math.PI / 6 ? "straight" : turn > 0 ? "left" : "right",
        rows,
      });
    });
    if (!panels.length) return;
    // Straight on top, then left, then right (like real guide signs).
    const order = { straight: 0, left: 1, right: 2 };
    panels.sort((a, b) => order[a.arrow] - order[b.arrow] || b.turn - a.turn);

    // Every place, most important first, cut into boards.
    const all = panels
      .flatMap((panel) => panel.rows.map((row) => ({ panel, row })))
      .sort((a, b) => rowOrder(a.row, b.row));
    const boards: SignPanel[][] = [];
    for (let i = 0; i < all.length; i += MAX_BOARD_ROWS)
      boards.push(panelsFor(all.slice(i, i + MAX_BOARD_ROWS), panels));

    const exit = f.exits[approach][0];
    // A short road (into the next fork) squeezes the sequence: closer
    // together, then on both sides of the road so one does not hide the next.
    // The boards stay out of every area: the road's room ends where one starts.
    const roadLength = alongRoad(g, exit.from, exit.to, 1e6).length;
    let usable = roadLength;
    let areaAhead = false;
    for (let d = LEAD; d < roadLength; d += 3) {
      const p = alongRoad(g, exit.from, exit.to, d);
      if (noSignAreaAt(p.x, p.z)) {
        usable = d;
        areaAhead = true;
        break;
      }
    }
    // Straight out of an area there is no room for a sign; a very short road
    // still gets one (the boards stand side by side).
    if (areaAhead && usable <= LEAD) return;
    const room = usable - LEAD - 4;
    const spacing =
      boards.length > 1 ? Math.min(BOARD_SPACING, Math.max(MIN_SPACING, room / (boards.length - 1))) : 0;
    const bothSides = spacing < BOARD_SPACING * 0.7;
    let lastReached = 0;
    boards.forEach((boardPanels, k) => {
      const want = LEAD + k * spacing;
      const fits = want <= Math.max(LEAD, usable - 4);
      const at = alongRoad(g, exit.from, exit.to, fits ? want : Math.max(LEAD, usable - 4));
      if (at.reached && fits) lastReached = k;
      else at.reached = false;
      // Past the end of a very short road, the rest stand side by side.
      const extra = at.reached ? 0 : (k - lastReached) * (width + 0.8);
      const fx = at.fx,
        fz = at.fz;
      const side = bothSides && k % 2 === 1 ? -1 : 1;
      const rx = -fz * side,
        rz = fx * side; // the driver's right for forward (fx, fz) (left for every other board when squeezed)
      const roadHalf = at.half || 3;
      let x = at.x + rx * (roadHalf + 1.5 + width / 2 + extra),
        z = at.z + rz * (roadHalf + 1.5 + width / 2 + extra);
      let pushedBack = 0;
      // Nudge back along the road and out to the side until the board is clear.
      // (Last resort: the other side of the road, or further back.)
      search: for (const flip of [1, -1])
        for (let back = 0; back <= (flip > 0 ? 60 : 120); back += 3)
          for (let side = 0; side <= 30; side += 1.5) {
          const px = at.x - fx * back + rx * flip * (roadHalf + 1.5 + width / 2 + extra + side);
          const pz = at.z - fz * back + rz * flip * (roadHalf + 1.5 + width / 2 + extra + side);
          if (clearSpot(px, pz, width / 2, rx, rz, placed)) {
            x = px;
            z = pz;
            pushedBack = back;
            break search;
          }
        }
      placed.push({ x, z });
      signs.push({
        id: `fork-${forkId}-${approach}-${k}`,
        fork: forkId,
        approach,
        board: k,
        boards: boards.length,
        x,
        z,
        y: heightAt(x, z),
        roadX: at.x - fx * pushedBack,
        roadZ: at.z - fz * pushedBack,
        facing: Math.atan2(fx, fz) + Math.PI,
        roadHalf,
        panels: boardPanels,
      });
    });
  });
  signCache.set(forkId, signs);
  return signs;
}

/** Big places first, then nearest first, then by name. */
export function rowOrder(a: SignRow, b: SignRow): number {
  return Number(b.big) - Number(a.big) || a.miles - b.miles || a.label.localeCompare(b.label);
}

/** Signs at forks within `radius` of a point (what the view mounts). */
export function signsNear(x: number, z: number, radius: number): RoadSign[] {
  const out: RoadSign[] = [];
  for (const f of forkData())
    if (Math.hypot(f.x - x, f.z - z) <= radius) out.push(...signsAtFork(f.id));
  for (const t of trailheadSigns()) if (Math.hypot(t.x - x, t.z - z) <= radius) out.push(t);
  return out;
}

/** Every sign on the map (tests, the dev handle). */
export function roadSigns(): RoadSign[] {
  return [...forkData().flatMap((f) => signsAtFork(f.id)), ...trailheadSigns()];
}

// ---------------------------------------------------------------------------
// Trailheads: where a trail starts off the end of a main road (no fork)
// ---------------------------------------------------------------------------

/** Trails that start without a fork: the mountain road leaves from plot 6's pad. */
function trailStarts(): {
  id: string;
  from: { x: number; z: number };
  next: { x: number; z: number };
  /** The places up this trail. */
  has: (d: Destination) => boolean;
}[] {
  const access = plannedRoads().find((r) => r.id === "mountain-access");
  return access
    ? [{ id: "mountain", from: access.points[0], next: access.points[1], has: (d) => onMountain(d.x, d.z, 40) }]
    : [];
}

let trailheadCache: RoadSign[] | null = null;

/**
 * A sign at the start of each trail, facing riders setting off up it, with
 * every place along the trail (until it next forks).
 */
export function trailheadSigns(): RoadSign[] {
  if (trailheadCache) return trailheadCache;
  const g = graph();
  const out: RoadSign[] = [];
  for (const t of trailStarts()) {
    if (noSignAreaAt(t.from.x, t.from.z)) continue;
    // The road node at the trail's start, then along the trail to its next fork.
    let start = -1,
      best = Infinity;
    for (let n = 0; n < g.nx.length; n++) {
      const d = Math.hypot(g.nx[n] - t.from.x, g.nz[n] - t.from.z);
      if (d < best) {
        best = d;
        start = n;
      }
    }
    if (start < 0 || best > 3) continue;
    // How far each place is by road from the trail's start.
    const dist = new Float64Array(g.nx.length).fill(Infinity);
    dist[start] = 0;
    const heap = new Heap();
    heap.push(0, start);
    while (heap.size) {
      const [d, n] = heap.pop();
      if (d > dist[n]) continue;
      for (const e of g.adj[n])
        if (d + e.len < dist[e.to]) {
          dist[e.to] = d + e.len;
          heap.push(d + e.len, e.to);
        }
    }
    const rows: SignRow[] = places()
      .filter((p) => t.has(p.d) && Number.isFinite(dist[p.node]))
      .map((p) => ({
        id: p.d.id,
        label: signLabel(p.d),
        miles: Math.max(0.1, Math.round(((dist[p.node] + p.off) / METERS_PER_MILE) * 10) / 10),
        color: signColor(p.d),
        big: BIG_PLACES.has(p.d.id),
      }))
      .sort(rowOrder);
    if (!rows.length) continue;
    const fl = Math.hypot(t.next.x - t.from.x, t.next.z - t.from.z) || 1;
    const fx = (t.next.x - t.from.x) / fl,
      fz = (t.next.z - t.from.z) / fl;
    const rx = -fz,
      rz = fx;
    const width = signWidth();
    const half = g.half[start] || 3;
    for (let k = 0; k * MAX_BOARD_ROWS < rows.length; k++) {
      const off = half + 1.5 + width / 2 + k * (width + 0.8);
      let x = t.from.x - fx * 6 + rx * off,
        z = t.from.z - fz * 6 + rz * off;
      search: for (let back = 0; back <= 30; back += 3)
        for (let side = 0; side <= 20; side += 1.5) {
          const px = t.from.x - fx * (6 + back) + rx * (off + side),
            pz = t.from.z - fz * (6 + back) + rz * (off + side);
          if (clearSpot(px, pz, width / 2, rx, rz, out)) {
            x = px;
            z = pz;
            break search;
          }
        }
      out.push({
        id: `trailhead-${t.id}-${k}`,
        fork: -1,
        approach: 0,
        board: k,
        boards: Math.ceil(rows.length / MAX_BOARD_ROWS),
        x,
        z,
        y: heightAt(x, z),
        roadX: t.from.x,
        roadZ: t.from.z,
        facing: Math.atan2(fx, fz) + Math.PI,
        roadHalf: half,
        panels: [{ turn: 0, arrow: "straight", rows: rows.slice(k * MAX_BOARD_ROWS, (k + 1) * MAX_BOARD_ROWS) }],
      });
    }
  }
  trailheadCache = out;
  return out;
}

/** Tests: true when an approach's first board spot (just before the fork) is inside an area. */
export function approachStartsInAreaForTests(forkId: number, approach: number): boolean {
  const exit = forkData()[forkId].exits[approach][0];
  const at = alongRoad(graph(), exit.from, exit.to, LEAD);
  return noSignAreaAt(at.x, at.z) !== null;
}

/** Tests: how the road graph is shaped (node count by number of roads). */
export function roadGraphStatsForTests(): Record<number, number> {
  const g = graph();
  const out: Record<number, number> = {};
  for (const list of g.adj) out[list.length] = (out[list.length] ?? 0) + 1;
  return out;
}

/** Dev/screenshots: a spot on the road `dist` meters before a board, and the heading to drive toward it. */
export function approachSpot(signId: string, dist: number): { x: number; z: number; heading: number } | null {
  const sign = roadSigns().find((s) => s.id === signId);
  if (!sign) return null;
  if (sign.fork < 0) {
    // A trailhead: back along the way riders arrive.
    const h = sign.facing + Math.PI;
    return { x: sign.roadX - Math.sin(h) * dist, z: sign.roadZ - Math.cos(h) * dist, heading: h };
  }
  const g = graph();
  const exit = forkData()[sign.fork].exits[sign.approach][0];
  const at = alongRoad(g, exit.from, exit.to, LEAD + sign.board * BOARD_SPACING + dist);
  return { x: at.x, z: at.z, heading: Math.atan2(at.fx, at.fz) };
}
