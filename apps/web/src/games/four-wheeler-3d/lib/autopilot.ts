/**
 * TESLA AUTOPILOT TO BUCKY'S. Hank: "If you're in a Tesla, it drives full
 * speed, really good, and does not miss a turn, and it goes straight to the
 * closest Buc-ee's. And it does not hit anything... It goes on the roads too,
 * but if it's in an area where there aren't any roads, it dodges every
 * single tree, going full speed. And does not stop till you get to the gas
 * station. But if you're in any other car than the Tesla, you have to drive
 * there."
 *
 * Pure planning and driving math, so the live car (components/Autopilot.tsx)
 * and the tests share it:
 *   - planRoute: from the car to the nearest road, along the road graph to
 *     the road nearest the closest station, then into a free charger bay
 *     (or straight there when the station is close or no road helps)
 *   - autopilotStep: one frame of driving: pure pursuit along the route,
 *     full speed on straights, braking early for every bend so it never
 *     misses a turn, and steering around anything the look-ahead rays see
 *     (trees, rocks, rides, buildings, animals, people)
 *
 * Only Teslas get it (Roadster, Max Battery, Model S, X, Y, Cybertruck). It
 * turns on by itself at 15% battery; a drive key or "Cancel Autopilot"
 * hands the wheel back, and it won't switch itself on again until the
 * battery has been charged above 15%.
 */
import { drivableSegments } from "./terrain";
import { BAY, BUCKYS_SITES, lotToWorld, nearestStation, worldToLot, type BuckysSite } from "./buckys";
import { steerLock } from "./driving";
import { waterDepthAt } from "./water";
import { clearanceAt, clearPath, insideStructure, refreshWorldSolids, roundCorners, setJamSolids, solidsIn } from "./autopilotPlan";
import type { VehicleTuning } from "./vehicles";

export const AUTOPILOT_TRIGGER = 15;
export const AUTOPILOT_TOAST = "\u{1F916} Battery 15%! Autopilot is driving you to Bucky's";
export const AUTOPILOT_BUTTON = "\u{1F916} Autopilot to Bucky's";
export const AUTOPILOT_CANCEL = "Cancel Autopilot";
export const AUTOPILOT_PARKED = "\u{1F50C} Parked at the charger! Hop out and tap Charge.";

const TESLAS = new Set(["tesla", "teslas", "teslax", "teslay", "cybertruck", "kingofsea"]);
/** Every Tesla has Autopilot. Nothing else does: you have to drive those. */
export const hasAutopilot = (type: string | null | undefined) => !!type && TESLAS.has(type);

export type P = { x: number; z: number };
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

// ---------------------------------------------------------------------------
// The road graph
// ---------------------------------------------------------------------------

type Graph = { nodes: P[]; adj: { to: number; len: number }[][]; segs: { a: number; b: number }[] };
let graph: Graph | null = null;

/** Build (once) a graph of every drivable road: corners joined, T-junctions split in. */
export function roadGraph(): Graph {
  if (graph) return graph;
  const nodes: P[] = [];
  const cell = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / 4)},${Math.floor(z / 4)}`;
  const nodeAt = (x: number, z: number) => {
    const cx = Math.floor(x / 4),
      cz = Math.floor(z / 4);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const n of cell.get(`${cx + i},${cz + j}`) ?? []) if (Math.hypot(nodes[n].x - x, nodes[n].z - z) < 1.2) return n;
    nodes.push({ x, z });
    const k = key(x, z);
    (cell.get(k) ?? cell.set(k, []).get(k)!).push(nodes.length - 1);
    return nodes.length - 1;
  };
  const segs: { a: number; b: number }[] = [];
  for (const s of drivableSegments()) {
    // Driveways that run up onto a showroom pad or into a building are not
    // ways through: leave those bits out.
    const mx = (s.x1 + s.x2) / 2,
      mz = (s.z1 + s.z2) / 2;
    if (insideStructure(mx, mz, 1.6) || insideStructure(s.x2, s.z2, 1.2) || insideStructure(s.x1, s.z1, 1.2)) continue;
    const a = nodeAt(s.x1, s.z1),
      b = nodeAt(s.x2, s.z2);
    if (a !== b) segs.push({ a, b });
  }
  const adj: { to: number; len: number }[][] = nodes.map(() => []);
  const link = (a: number, b: number) => {
    const len = dist(nodes[a], nodes[b]);
    adj[a].push({ to: b, len });
    adj[b].push({ to: a, len });
  };
  for (const s of segs) link(s.a, s.b);
  /**
   * Join a road end to the middle of another road at the nearest point on
   * it (a new corner there), so routes turn at the junction instead of
   * running to the end of one road and jumping across.
   */
  const joinAt = (n: number, seg: { a: number; b: number }) => {
    const q = toSegment(nodes[n], nodes[seg.a], nodes[seg.b]).q;
    nodes.push(q);
    adj.push([]);
    const m = nodes.length - 1;
    link(n, m);
    link(m, seg.a);
    link(m, seg.b);
  };
  // A spur that ends partway along another road (a T): join it to that road.
  const segCell = new Map<string, number[]>();
  segs.forEach((s, i) => {
    const m = { x: (nodes[s.a].x + nodes[s.b].x) / 2, z: (nodes[s.a].z + nodes[s.b].z) / 2 };
    const k = `${Math.floor(m.x / 32)},${Math.floor(m.z / 32)}`;
    (segCell.get(k) ?? segCell.set(k, []).get(k)!).push(i);
  });
  // Join roads that cross or nearly touch without sharing a corner: find
  // the separate pieces, and tie each piece to the closest road of another.
  const comp = new Int32Array(nodes.length).fill(-1);
  let comps = 0;
  for (let i = 0; i < nodes.length; i++) {
    if (comp[i] >= 0) continue;
    const stack = [i];
    comp[i] = comps;
    while (stack.length) {
      const k = stack.pop()!;
      for (const e of adj[k]) if (comp[e.to] < 0) {
        comp[e.to] = comps;
        stack.push(e.to);
      }
    }
    comps++;
  }
  nodes.forEach((p, n) => {
    const cx = Math.floor(p.x / 32),
      cz = Math.floor(p.z / 32);
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const si of segCell.get(`${cx + i},${cz + j}`) ?? []) {
          const s = segs[si];
          if (comp[s.a] === comp[n]) continue;
          if (toSegment(p, nodes[s.a], nodes[s.b]).d < 6) joinAt(n, s);
        }
  });
  nodes.forEach((p, n) => {
    if (adj[n].length !== 1) return;
    const cx = Math.floor(p.x / 32),
      cz = Math.floor(p.z / 32);
    let best = -1,
      bestD = 2.5;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const si of segCell.get(`${cx + i},${cz + j}`) ?? []) {
          const s = segs[si];
          if (s.a === n || s.b === n) continue;
          const d = toSegment(p, nodes[s.a], nodes[s.b]).d;
          if (d < bestD) {
            bestD = d;
            best = si;
          }
        }
    if (best >= 0) joinAt(n, segs[best]);
  });
  graph = { nodes, adj, segs };
  return graph;
}

function toSegment(p: P, a: P, b: P) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const l2 = dx * dx + dz * dz || 1e-9;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2));
  const q = { x: a.x + dx * t, z: a.z + dz * t };
  return { t, q, d: dist(p, q) };
}

/** The closest point on any road, and the segment it is on. */
export function nearestRoad(p: P): { q: P; seg: number; d: number } {
  const g = roadGraph();
  let best = { q: p, seg: -1, d: Infinity };
  g.segs.forEach((s, i) => {
    const r = toSegment(p, g.nodes[s.a], g.nodes[s.b]);
    if (r.d < best.d) best = { q: r.q, seg: i, d: r.d };
  });
  return best;
}

/** Shortest road path between two road points (Dijkstra over the graph). */
function roadPath(from: { q: P; seg: number }, to: { q: P; seg: number }): P[] | null {
  const g = roadGraph();
  if (from.seg === to.seg) return [from.q, to.q];
  const n = g.nodes.length;
  const best = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const fs = g.segs[from.seg],
    ts = g.segs[to.seg];
  const open: [number, number][] = [];
  const push = (node: number, d: number, p: number) => {
    if (d >= best[node]) return;
    best[node] = d;
    prev[node] = p;
    open.push([d, node]);
  };
  push(fs.a, dist(from.q, g.nodes[fs.a]), -1);
  push(fs.b, dist(from.q, g.nodes[fs.b]), -1);
  const goal = new Map([[ts.a, dist(to.q, g.nodes[ts.a])], [ts.b, dist(to.q, g.nodes[ts.b])]]);
  let end = -1,
    endD = Infinity;
  while (open.length) {
    // A small binary-heap stand-in: the graph is a few thousand nodes.
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [d, node] = open[bi];
    open[bi] = open[open.length - 1];
    open.pop();
    if (d > best[node] || d >= endD) continue;
    const tail = goal.get(node);
    if (tail !== undefined && d + tail < endD) {
      endD = d + tail;
      end = node;
    }
    for (const e of g.adj[node]) push(e.to, d + e.len, node);
  }
  if (end < 0) return null;
  const chain: P[] = [];
  for (let k = end; k >= 0; k = prev[k]) chain.push(g.nodes[k]);
  chain.reverse();
  return [from.q, ...chain, to.q];
}

// ---------------------------------------------------------------------------
// Picking the charger bay, and the whole route
// ---------------------------------------------------------------------------

export type Bay = {
  x: number;
  z: number;
  heading: number;
  /** Where the pull-in starts, out in the aisle. */
  entry: P;
  /** The pull-in itself, from `entry` to the middle of the bay. */
  approach: P[];
  site: BuckysSite;
  index: number;
};

/** A free charger bay at a station: its middle, the way to face, and a spot out front to line up. */
export function chargerBay(site: BuckysSite, taken: P[] = [], comingFrom?: P): Bay {
  const L = site.layout;
  let fallback: Bay | null = null;
  // Swing in from the side the car arrives on (no hairpin at the aisle).
  const near = comingFrom ? worldToLot(comingFrom.x, comingFrom.z, site) : null;
  for (let i = 0; i < L.chargers.length; i++) {
    const first = near && near.x < L.chargers[i].x ? -1 : 1;
    for (const side of [first, -first]) {
      const bay = pullIn(site, i, side);
      if (taken.some((t) => dist(t, bay) < 2)) break;
      fallback ??= bay;
      // The whole pull-in must keep clear of posts, the statue, the sign...
      const xs = bay.approach.map((p) => p.x),
        zs = bay.approach.map((p) => p.z);
      const solids = solidsIn({ minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }, 6);
      if (bay.approach.every((p) => clearanceAt(solids, p.x, p.z) >= 1.8)) return bay;
    }
  }
  return fallback ?? pullIn(site, 0, 1);
}

/** The pull-in to charger `i`, swinging in from one side of the aisle (+1 or -1 along the row). */
function pullIn(site: BuckysSite, i: number, side: number): Bay {
  const c = site.layout.chargers[i];
  // Stop a little short of the bay's middle: plenty of room to the post.
  const f = c.facing,
    bz = c.z + f * (0.4 + BAY.depth / 2 + 0.4);
  const mid = lotToWorld(c.x, bz, site);
  // Like a driver: down the middle of the aisle, one smooth quarter turn
  // (wider than the car's tightest), then straight in.
  const R = 5.4,
    straight = 7 - R;
  const approach: P[] = [lotToWorld(c.x + side * (R + 10), bz + f * 7, site)];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8) * (Math.PI / 2);
    approach.push(lotToWorld(c.x + side * (R - R * Math.sin(a)), bz + f * (straight + R * Math.cos(a)), site));
  }
  approach.push(mid);
  // Nose in toward the charger post.
  const toPost = lotToWorld(c.x, c.z, site);
  const heading = Math.atan2(toPost.x - mid.x, toPost.z - mid.z);
  return { ...mid, heading, entry: approach[0], approach, site, index: i };
}

/**
 * Where to park for a GPS place: the nearest spot to it with room for the
 * car (not in a building, a tree or water).
 */
export function arrivalSpot(goal: P, site: BuckysSite): Bay {
  // Out in rings (wider steps further out: the lake is big).
  for (let r = 0; r < 700; r += r < 100 ? 2 : 6)
    for (let a = 0; a < Math.PI * 2; a += r ? Math.max(2 / r, 0.02) : 7) {
      const p = { x: goal.x + Math.cos(a) * r, z: goal.z + Math.sin(a) * r };
      const near = solidsIn({ minX: p.x - 6, maxX: p.x + 6, minZ: p.z - 6, maxZ: p.z + 6 }, 0);
      if (clearanceAt(near, p.x, p.z) >= 4 && waterDepthAt(p.x, p.z) <= 0)
        return { ...p, heading: 0, entry: p, approach: [p], site, index: -1 };
    }
  return { ...goal, heading: 0, entry: goal, approach: [goal], site, index: -1 };
}

export type Route = {
  points: P[];
  bay: Bay;
  site: BuckysSite;
  meters: number;
  minClearance?: number;
  /** A GPS place or a summon spot (no goal: a charger at Bucky's). Kept for replanning. */
  goal?: P;
  /** The goal is the exact spot to stop on. */
  exact?: boolean;
};

/** Drop points that add nothing (nearly straight on), keeping every bend. */
function simplify(points: P[]): P[] {
  const out: P[] = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = out[out.length - 1],
      b = points[i],
      c = points[i + 1];
    if (dist(a, b) < 0.5) continue;
    const h1 = Math.atan2(b.x - a.x, b.z - a.z),
      h2 = Math.atan2(c.x - b.x, c.z - b.z);
    const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
    if (turn > 0.01 || dist(a, b) > 40) out.push(b);
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Does the straight line from a to b go through water deeper than a puddle? */
export function crossesWater(a: P, b: P): boolean {
  const n = Math.ceil(dist(a, b) / 4);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (waterDepthAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > 0.25) return true;
  }
  return false;
}

/**
 * The route from a spot to a charger bay at the nearest station (or the
 * station given). Roads where they help; straight across country when the
 * station is close or the roads would be a long way round.
 */
export function planRoute(
  from: P,
  opts: { site?: BuckysSite; taken?: P[]; heading?: number; goal?: P; exact?: boolean } = {},
): Route {
  const site = opts.site ?? nearestStation(from.x, from.z);
  // A GPS trip ends at a clear parking spot by the place; otherwise a charger.
  // Read the world's fixed colliders round this trip first (lib/autopilotPlan.ts),
  // so the parking spot is checked against them too.
  const to = opts.goal ?? lotToWorld(0, 0, site);
  refreshWorldSolids({
    minX: Math.min(from.x, to.x) - 200,
    maxX: Math.max(from.x, to.x) + 200,
    minZ: Math.min(from.z, to.z) - 200,
    maxZ: Math.max(from.z, to.z) + 200,
  }, from);
  // An exact goal was already checked clear and dry (a summon spot beside you).
  const bay = opts.goal
    ? opts.exact
      ? { ...opts.goal, heading: 0, entry: opts.goal, approach: [opts.goal], site, index: -1 }
      : arrivalSpot(opts.goal, site)
    : chargerBay(site, opts.taken, from);
  const direct = dist(from, bay.entry);
  let mid: P[] = [];
  // Never straight through a lake or the river: then it takes the roads.
  const wet = crossesWater(from, bay.entry);
  if (direct > 120 || wet) {
    const start = nearestRoad(from),
      end = nearestRoad(bay.entry);
    const road = roadPath(start, end);
    if (road) {
      const roadLen = road.reduce((a, p, i) => (i ? a + dist(road[i - 1], p) : 0), 0);
      // Use the roads unless they wander more than twice the straight line.
      if (wet || start.d + roadLen + end.d < direct * 2.2) mid = road;
    }
  }
  // Coming in off a road: swing into the bay from that road's side.
  if (!opts.goal && mid.length) {
    const again = chargerBay(site, opts.taken, mid[mid.length - 1]);
    bay.entry = again.entry;
    bay.approach = again.approach;
  }
  // Then make every leg keep clear of trees, rocks, buildings and water
  // (lib/autopilotPlan.ts), going round anything in the way.
  // Start the way the car is already pointing (a few meters straight on, if
  // that is clear), so it doesn't have to swing its nose round on the spot.
  const lead: P[] = [];
  if (opts.heading !== undefined) {
    const h = opts.heading;
    const near = solidsIn({ minX: from.x - 12, maxX: from.x + 12, minZ: from.z - 12, maxZ: from.z + 12 }, 6);
    // Room for 10 m straight on (enough to swing round gently)? Else 5 m.
    let reach = 0;
    for (let d = 0.5; d <= 10; d += 0.5) {
      if (clearanceAt(near, from.x + Math.sin(h) * d, from.z + Math.cos(h) * d) < 2.2) break;
      reach = d;
    }
    const go = reach >= 10 ? 10 : reach >= 5 ? 5 : 0;
    if (go) lead.push({ x: from.x + Math.sin(h) * go, z: from.z + Math.cos(h) * go });
  }
  const safe = clearPath(simplify([from, ...lead, ...mid, bay.entry]));
  // Round every bend, including the turn into the aisle, so the car is lined
  // up before it starts the pull-in.
  const points = roundCorners([...safe.points, ...bay.approach.slice(1)]);
  const meters = points.reduce((a, p, i) => (i ? a + dist(points[i - 1], p) : 0), 0);
  return { points, bay, site, meters, minClearance: safe.minClearance, goal: opts.goal, exact: opts.exact };
}

// ---------------------------------------------------------------------------
// Driving it
// ---------------------------------------------------------------------------

/** Sideways grip the planner trusts in a bend, and how hard it brakes. */
export const A_LAT = 6.5;
export const A_BRAKE = 6;

export type Pose = { x: number; z: number; heading: number; speed: number };
/** One look-ahead ray: angle from the nose (+ is left), and how far it saw (Infinity if clear). */
export type Ray = { angle: number; dist: number };
export const RAY_ANGLES = [-75, -60, -45, -30, -18, -8, 0, 8, 18, 30, 45, 60, 75, 165, 180, 195].map((d) => (d * Math.PI) / 180);
/** Backing stops when the nearest thing behind is this close to the car's middle (about 0.8 m off the tail). */
const BACK_STOP = 3.15;
/** The three rays out the back (for backing out of a jam), not used for picking gaps. */
const isRear = (a: number) => Math.abs(a) > Math.PI / 2;

export type DriveState = {
  route: Route;
  /** Index of the route segment the car is on. */
  seg: number;
  done: boolean;
  /** Seconds pushing without moving, and seconds left of backing up. */
  stuck: number;
  backing: number;
  backSteer: number;
  /** The gap it last swung toward, so it commits to one side of a tree. */
  avoid: number | null;
  /** How many times it has had to back out and replan. */
  jams: number;
  /** The closest it has got (meters left), and seconds since it last got closer. */
  bestLeft: number;
  noProgress: number;
  /**
   * Where it got jammed (something solid the plan didn't know about): every
   * replan goes round these, so backing out really finds a different way.
   */
  blocked: { x: number; z: number; r: number }[];
  /** The spot in front of the nose when it last got stuck. */
  jamAt: { x: number; z: number } | null;
  /** Times this trip has had to plan again (jams, no progress, overshoots). */
  retries: number;
  /** Tried MAX_RETRIES times and still can't get there: it stops for good. */
  gaveUp: boolean;
  /**
   * Seconds of the forward leg of a three-point turn still to go: after
   * backing up it really pulls forward on full lock before it backs again
   * (it used to flip back to reverse the very next frame and dither).
   */
  pullFor?: number;
};

/** How many times one trip may plan again before it gives up (never loops forever). */
export const MAX_RETRIES = 5;
export const AUTOPILOT_GAVE_UP = "\u{1F916} Autopilot can't find a way there. Try driving closer!";

/** Plan again from here during a trip, counting it; false once it has given up. */
function retry(s: DriveState, pose: P & { heading?: number }, jam?: { x: number; z: number } | null): boolean {
  if (++s.retries > MAX_RETRIES) {
    s.gaveUp = true;
    return false;
  }
  replan(s, pose, jam);
  return true;
}

/** The spot just past the nose: what it is pushing against. */
const noseSpot = (pose: Pose) => ({ x: pose.x + Math.sin(pose.heading) * 3, z: pose.z + Math.cos(pose.heading) * 3 });

/** Plan again from where the car is now (same station), e.g. after backing out of a jam. */
export function replan(s: DriveState, pose: P & { heading?: number }, jam?: { x: number; z: number } | null) {
  if (jam) s.blocked.push({ x: jam.x, z: jam.z, r: 2.5 });
  setJamSolids(s.blocked);
  // Same trip: the same station, or the same GPS place or summon spot.
  s.route = planRoute({ x: pose.x, z: pose.z }, { site: s.route.site, heading: pose.heading, goal: s.route.goal, exact: s.route.exact });
  s.jamAt = null;
  s.seg = 0;
  s.avoid = null;
  s.bestLeft = Infinity;
  s.noProgress = 0;
}

export const createDrive = (route: Route): DriveState => {
  // A new trip starts with no remembered jams.
  setJamSolids([]);
  return { route, seg: 0, done: false, stuck: 0, backing: 0, backSteer: 0, avoid: null, jams: 0, bestLeft: Infinity, noProgress: 0, blocked: [], jamAt: null, retries: 0, gaveUp: false };
};

/** Meters left to the bay. */
export function metersLeft(s: DriveState, pose: P): number {
  const pts = s.route.points;
  let m = dist(pose, pts[Math.min(s.seg + 1, pts.length - 1)]);
  for (let i = s.seg + 1; i < pts.length - 1; i++) m += dist(pts[i], pts[i + 1]);
  return m;
}

/** The speed the route allows here: full on straights, slow enough for the next bends and the stop. */
export function speedLimit(s: DriveState, pose: Pose, top: number): number {
  const pts = s.route.points;
  let along = dist(pose, pts[Math.min(s.seg + 1, pts.length - 1)]);
  let limit = top;
  const reach = (top * top) / (2 * A_BRAKE) + 30;
  for (let i = s.seg + 1; i < pts.length - 1 && along < reach; i++) {
    const a = pts[i - 1],
      b = pts[i],
      c = pts[i + 1];
    const h1 = Math.atan2(b.x - a.x, b.z - a.z),
      h2 = Math.atan2(c.x - b.x, c.z - b.z);
    const turn = Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
    if (turn > 0.02) {
      // A sharp corner (not rounded into an arc) is turned within a few meters.
      const len = Math.min(dist(a, b), dist(b, c), 8);
      const r = Math.max(2, len / (2 * Math.tan(Math.min(turn, 3) / 2)));
      const corner = Math.max(4, Math.sqrt(A_LAT * r));
      limit = Math.min(limit, Math.sqrt(corner * corner + 2 * A_BRAKE * along));
    }
    along += dist(b, c);
  }
  // Come to a stop right in the bay.
  const left = metersLeft(s, pose);
  limit = Math.min(limit, Math.sqrt(2 * A_BRAKE * 0.8 * Math.max(0, left - 0.3)) + 0.3);
  // Creep the last few meters into the bay.
  // Pull into the bay slowly, like a careful driver.
  if (left < 25) limit = Math.min(limit, 2 + left * 0.12, 0.3 + left * 0.45);
  return limit;
}

/** Bearing (radians, + is left) from the car's nose to a point. */
function bearing(pose: Pose, p: P) {
  const want = Math.atan2(p.x - pose.x, p.z - pose.z);
  return Math.atan2(Math.sin(want - pose.heading), Math.cos(want - pose.heading));
}

/** The point `ahead` meters further along the route from the car. */
function lookAhead(s: DriveState, pose: P, ahead: number): P {
  const pts = s.route.points;
  const start = toSegment(pose, pts[s.seg], pts[s.seg + 1]).q;
  let left = ahead,
    at = start;
  for (let i = s.seg + 1; i < pts.length; i++) {
    const d = dist(at, pts[i]);
    if (d >= left) {
      const t = left / d;
      return { x: at.x + (pts[i].x - at.x) * t, z: at.z + (pts[i].z - at.z) * t };
    }
    left -= d;
    at = pts[i];
  }
  // Past the end: keep aiming straight on along the last leg (into the
  // bay), so the wheel stays steady while the brakes do the stopping.
  const a = pts[pts.length - 2],
    b = pts[pts.length - 1];
  const len = dist(a, b) || 1;
  return { x: b.x + ((b.x - a.x) / len) * left, z: b.z + ((b.z - a.z) / len) * left };
}

/**
 * One frame of Autopilot. Returns the pedals and wheel (the same numbers a
 * kid's keys give: throttle -1..1, steer -1 left .. 1 right, brake 0..1).
 */
export function autopilotStep(
  s: DriveState,
  pose: Pose,
  allRays: Ray[],
  tuning: Pick<VehicleTuning, "maxSpeed" | "maxSteer" | "frictionSlip" | "wheelPositions">,
  dt: number,
  /** How far the rays reach: it never goes faster than it can stop inside that. */
  rayLength = 60,
): { throttle: number; steer: number; brake: number } {
  // Out of tries: hold still and let the caller say so (lib/autopilotLive.ts, summon).
  if (s.gaveUp) return { throttle: 0, steer: 0, brake: 1 };
  let rays = allRays;
  const pts = s.route.points;
  // Move along the route as segments are passed.
  while (s.seg < pts.length - 2) {
    const here = toSegment(pose, pts[s.seg], pts[s.seg + 1]);
    const next = toSegment(pose, pts[s.seg + 1], pts[s.seg + 2]);
    if (here.t >= 0.999 || next.d < here.d - 0.5) s.seg++;
    else break;
  }
  const left = metersLeft(s, pose);
  // Not getting any closer for a while (circling a corner it can't make):
  // plan again from right here, starting the way it is pointing.
  if (left < s.bestLeft - 0.5) {
    s.bestLeft = left;
    s.noProgress = 0;
  } else if ((s.noProgress += dt) > 6) {
    s.jams++;
    retry(s, pose, noseSpot(pose));
    return { throttle: 0, steer: 0, brake: 1 };
  }
  // Done when it is in the bay (or has rolled just past its middle).
  const end = pts[pts.length - 1];
  const passed = s.seg >= pts.length - 2 && toSegment(pose, pts[pts.length - 2], end).t >= 0.999 && dist(pose, end) < 2;
  // Rolled past the end without getting into the bay: plan the pull-in again
  // from right here instead of driving on into the chargers.
  if (s.seg >= pts.length - 2 && toSegment(pose, pts[pts.length - 2], end).t >= 0.999 && dist(pose, end) >= 2) {
    retry(s, pose);
    return { throttle: 0, steer: 0, brake: 1 };
  }
  if ((left < 2 || passed) && Math.abs(pose.speed) < 1.5) {
    s.done = true;
    return { throttle: 0, steer: 0, brake: 1 };
  }
  // Backing out of a jam (a log it nosed into, a fence it didn't see).
  if (s.backing > 0) {
    let behind = Infinity;
    for (const r of rays) if (isRear(r.angle)) behind = Math.min(behind, r.dist);
    s.backing -= dt;
    // The nose swings out while reversing on full lock: watch beside it too.
    let besideNose = Infinity;
    for (const r of rays) if (Math.abs(r.angle) > 0.6 && Math.abs(r.angle) < 1.4) besideNose = Math.min(besideNose, r.dist);
    // Never back into anything: stop as soon as the tail (or the nose) gets
    // close, and the closer the tail is, the slower it backs (review: it
    // used to reverse at up to 6 m/s). The rays start at the car's middle,
    // 2.35 m ahead of its tail.
    if (behind < BACK_STOP || besideNose < 1.2) {
      s.backing = 0;
      // Still rolling backwards: stop right here first.
      if (pose.speed < -0.05) return { throttle: 0, steer: s.backSteer, brake: 1 };
    } else {
      const reverseTop = Math.min(3, Math.max(0.6, (behind - BACK_STOP) * 1.2));
      return -pose.speed > reverseTop
        ? { throttle: 0, steer: s.backSteer, brake: 1 }
        : { throttle: -0.5, steer: s.backSteer, brake: 0 };
    }
    // Backed out of the jam: find a fresh way round from here, round the
    // spot it got stuck on.
    if (!retry(s, pose, s.jamAt)) return { throttle: 0, steer: 0, brake: 1 };
  }
  // Forward rays only; and anything past the end of the trip (the charger
  // post in front of the bay) is not in the way.
  rays = rays.filter((r) => !isRear(r.angle)).map((r) => (r.dist > left - 0.3 ? { ...r, dist: Infinity } : r));

  const v = Math.max(0, pose.speed);
  // Look-ahead grows with speed; short in twisty bits so it never cuts a corner.
  const ld = Math.min(28, Math.max(3.5, 2.5 + v * 0.3));
  const target = lookAhead(s, pose, ld);
  let want = bearing(pose, target);

  // Look-ahead rays: if something is in the way, swing to the nearest clear gap.
  // Only something between the car and the point it is steering for is in
  // the way: the path past that point is planned clear already.
  const need = Math.min(5 + v * 1.1, ld + 1.5);
  const clear = (a: number) => {
    let d = Infinity;
    for (const r of rays) if (Math.abs(r.angle - a) < 0.2) d = Math.min(d, r.dist);
    return d;
  };
  if (rays.length && clear(want) < need) {
    let pick = want,
      bestScore = -Infinity;
    for (const r of rays) {
      const room = Math.min(r.dist, need * 2);
      const score = room - Math.abs(r.angle - want) * 6 - (s.avoid === null ? 0 : Math.abs(r.angle - s.avoid) * 8);
      if (r.dist >= need * 0.8 && score > bestScore) {
        bestScore = score;
        pick = r.angle;
      }
    }
    // Aim a little past the gap's edge so the car's corner clears too.
    want = pick + Math.sign(pick - want || 1) * 0.12;
    s.avoid = pick;
  } else s.avoid = null;

  // Pure pursuit: the wheel angle that curves the car onto the target.
  const wheelbase = Math.abs(tuning.wheelPositions[0][2] - tuning.wheelPositions[2][2]) || 2.8;
  const curvature = (2 * Math.sin(want)) / ld;
  const wheelAngle = Math.atan(curvature * wheelbase);
  const lock = Math.max(0.05, steerLock(v, tuning as VehicleTuning));
  const steer = Math.max(-1, Math.min(1, -wheelAngle / lock));

  // Speed: the route's limit, and never faster than it can stop for what's
  // in the way it is heading (it still creeps through a tight gap).
  const ahead = rays.length ? clear(Math.max(-1.3, Math.min(1.3, want))) : Infinity;
  let target_v = Math.min(speedLimit(s, pose, tuning.maxSpeed), safeTop(rayLength));
  if (ahead < Infinity) target_v = Math.min(target_v, Math.max(ahead > 3 ? 2 : 0, Math.sqrt(2 * A_BRAKE * Math.max(0, ahead - 3.5))));
  let blockedAhead = false;
  // Weaving through woods: slow down for anything in the cone ahead, and
  // crawl past anything right beside the nose, so no corner clips a trunk.
  for (const r of rays) {
    const a = Math.abs(r.angle);
    if (r.dist === Infinity) continue;
    // Only things close to the line it is driving matter (the path is
    // already planned clear of everything that stands still).
    const lateral = r.dist * Math.sin(Math.abs(r.angle - want));
    // ...but anything right in front of the nose always counts: the nose
    // moves forward even while the car is turning away.
    if (a < 0.55 && (lateral < 2.5 || r.dist < 6)) {
      target_v = Math.min(target_v, Math.max(r.dist < 4 ? 0 : 2, Math.sqrt(2 * A_BRAKE * 0.7 * Math.max(0, r.dist - 4))));
      if (r.dist < 4) blockedAhead = true;
    }
    else if (r.dist < 4) target_v = Math.min(target_v, 4);
  }
  // The way on is behind the car (it was parked facing the wrong way, nose
  // to a tree): a short careful reverse turn first, like a three-point turn.
  s.pullFor = Math.max(0, (s.pullFor ?? 0) - dt);
  if (Math.abs(want) > 1.4 && v < 1.5 && s.backing <= 0 && s.pullFor <= 0) {
    s.backing = 1.2;
    s.backSteer = want > 0 ? 1 : -1;
    s.pullFor = 1.2 + 1.2;
  }
  // Pointing well off the path (just started, or swinging back onto it):
  // turn round slowly, so the car's corners never swing into anything.
  const off = Math.abs(want);
  if (off > 0.35) target_v = Math.min(target_v, Math.max(2, 9 - off * 9));
  const err = target_v - v;
  const throttle = err > 0 ? Math.min(1, 0.2 + err * 0.5) : 0;
  // Something right in front of the nose: really stop, never coast on into
  // it at a crawl (review: it rolled into a wall at 0.5 m/s).
  const brake = err < -0.8 ? Math.min(1, -err * 0.25) : blockedAhead && v > 0.05 ? 1 : 0;

  // Going nowhere for a couple of seconds (pushing, or boxed in): back up
  // and try again.
  if (v < 0.4 && !(left < 2)) s.stuck += dt;
  else s.stuck = 0;
  if (s.stuck > 2) {
    s.stuck = 0;
    s.jams++;
    s.jamAt = noseSpot(pose);
    s.backing = 1.4;
    s.backSteer = steer >= 0 ? -1 : 1;
  }
  return { throttle, steer, brake };
}

/**
 * The speed of the simple driverless car (a summoned Tesla, and the test
 * sim) after one step of pedals. The brake and rolling drag always slow it
 * toward a stop and never past it: the old sum (throttle - brake) pushed a
 * car that was backing up even faster backwards when it braked, up to
 * -6 m/s into whatever was behind it (review).
 */
export function simpleCarSpeed(speed: number, c: { throttle: number; brake: number }, maxSpeed: number, dt: number): number {
  let v = speed + c.throttle * 8 * dt;
  const slow = (c.brake * 9 + 0.2) * dt;
  if (Math.abs(v) <= slow && c.throttle === 0) v = 0;
  else if (c.throttle === 0 || Math.sign(c.throttle) !== Math.sign(v)) v -= Math.sign(v) * Math.min(Math.abs(v), slow);
  else v -= Math.sign(v) * 0.2 * dt;
  return Math.max(-6, Math.min(maxSpeed, v));
}

/** The fastest it may go when it can see this far: it can always stop in time. */
export const safeTop = (rayLength: number) => Math.sqrt(2 * A_BRAKE * Math.max(1, rayLength - 5));
/**
 * Rays reach far down a road (so it can fly along near top speed and still
 * stop for anything that steps out), less far across open ground. The path
 * itself is already planned clear of every tree, rock and building; the rays
 * are for things that move.
 */
export const RAY_ON_ROAD = 300;
export const RAY_OFF_ROAD = 120;

/**
 * A kid touched the controls: hand the wheel back. The wheel needs a real
 * push (phone tilt steering wobbles a little all the time).
 */
export function kidTookOver(c: { throttle: number; steer: number; brake: number }): boolean {
  return Math.abs(c.throttle) > 0.1 || Math.abs(c.steer) > 0.5 || c.brake > 0.1;
}

/**
 * When it switches itself on. It arms again only after the battery has been
 * charged back above 15%, so cancelling it really hands the car back.
 */
export type AutoArm = {
  armed: boolean;
  rideId?: string | null;
  /** Cancelled (or the kid took the wheel, or it already got there) this low cycle. */
  cancelled?: boolean;
};
/**
 * Getting into a Tesla (or loading the game in one) arms the 15% Autopilot
 * fresh, so a ride that is already at or under 15% drives itself to Bucky's
 * right away. Only a trip this low cycle (or Cancel) keeps it off until the
 * battery is charged past 15%.
 */
export function armForRide(arm: AutoArm, rideId: string | null | undefined, gotIn = false): void {
  const changed = (rideId ?? null) !== (arm.rideId ?? null);
  arm.rideId = rideId ?? null;
  // A different ride always arms fresh; climbing back into the same one arms
  // again unless the kid cancelled (or it already reached Bucky's).
  if (changed) {
    arm.armed = true;
    arm.cancelled = false;
  } else if (gotIn && !arm.cancelled) arm.armed = true;
}
/** True when Autopilot should switch itself on: battery at or under 15% and armed. */
export function autoTrigger(arm: AutoArm, battery: number, type: string | null | undefined): boolean {
  if (!hasAutopilot(type)) return false;
  if (battery > AUTOPILOT_TRIGGER) {
    arm.armed = true;
    arm.cancelled = false;
    return false;
  }
  return arm.armed;
}

/** Every station has chargers; Autopilot picks among all of them. */
export const AUTOPILOT_STATIONS = BUCKYS_SITES;

/** "0.8 mi" for the HUD. */
export function milesLabel(meters: number): string {
  const mi = meters / 1609.344;
  return mi < 0.1 ? `${Math.max(10, Math.round(meters / 10) * 10)} m` : `${mi.toFixed(1)} mi`;
}
