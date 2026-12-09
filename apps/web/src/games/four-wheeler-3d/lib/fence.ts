/**
 * Ranch fence layout. Pure math so it can be tested without a canvas: give it
 * a rectangle and a gate, get back posts and the rail runs between them.
 *
 * Convention for sides: north is -z, south is +z, west is -x, east is +x.
 */

export type FenceRect = {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
};

export type FenceSide = "north" | "south" | "east" | "west";

/** `center` runs along the side: x for north/south, z for east/west. */
export type FenceGate = { side: FenceSide; center: number; width: number };

export type FencePost = { x: number; z: number };
export type FenceRail = { x1: number; z1: number; x2: number; z2: number };
export type FenceLayout = { posts: FencePost[]; rails: FenceRail[] };

/** Runs shorter than this are dropped: a stub post pair looks like a mistake. */
const MIN_RUN = 0.2;

type Run = { from: number; to: number };

/** Cut the gate opening out of one side, which can leave 0, 1 or 2 runs. */
function runsForSide(
  side: FenceSide,
  start: number,
  end: number,
  gate: FenceGate,
): Run[] {
  if (gate.side !== side || gate.width <= 0) return [{ from: start, to: end }];
  const half = Math.max(0, gate.width) / 2;
  const gapFrom = Math.max(start, gate.center - half);
  const gapTo = Math.min(end, gate.center + half);
  if (gapTo <= gapFrom) return [{ from: start, to: end }];
  return [
    { from: start, to: gapFrom },
    { from: gapTo, to: end },
  ].filter((run) => run.to - run.from > MIN_RUN);
}

/** Evenly spaced posts along one straight run, always including both ends. */
function postsAlong(
  run: Run,
  spacing: number,
  at: (value: number) => FencePost,
): FencePost[] {
  const length = run.to - run.from;
  const spans = Math.max(1, Math.round(length / spacing));
  const posts: FencePost[] = [];
  for (let i = 0; i <= spans; i++)
    posts.push(at(run.from + (length * i) / spans));
  return posts;
}

const key = (p: FencePost) => `${p.x.toFixed(3)}:${p.z.toFixed(3)}`;

/**
 * Posts and rail runs that ring the rectangle, skipping the gate opening.
 * Corner posts are shared between the two sides that meet there.
 */
export function fenceLayout(
  rect: FenceRect,
  gate: FenceGate,
  spacing = 2.2,
): FenceLayout {
  const step = spacing > 0 ? spacing : 2.2;
  const sides: Array<[FenceSide, number, number, (v: number) => FencePost]> = [
    ["north", rect.minX, rect.maxX, (x) => ({ x, z: rect.minZ })],
    ["south", rect.minX, rect.maxX, (x) => ({ x, z: rect.maxZ })],
    ["west", rect.minZ, rect.maxZ, (z) => ({ x: rect.minX, z })],
    ["east", rect.minZ, rect.maxZ, (z) => ({ x: rect.maxX, z })],
  ];

  const posts: FencePost[] = [];
  const seen = new Set<string>();
  const rails: FenceRail[] = [];

  for (const [side, start, end, at] of sides)
    for (const run of runsForSide(side, start, end, gate)) {
      const line = postsAlong(run, step, at);
      for (const post of line) {
        const id = key(post);
        if (seen.has(id)) continue;
        seen.add(id);
        posts.push(post);
      }
      for (let i = 1; i < line.length; i++)
        rails.push({
          x1: line[i - 1].x,
          z1: line[i - 1].z,
          x2: line[i].x,
          z2: line[i].z,
        });
    }

  return { posts, rails };
}

/** The two end points of the gate opening, handy for tests and markers. */
export function gateOpening(rect: FenceRect, gate: FenceGate) {
  const half = gate.width / 2;
  if (gate.side === "north" || gate.side === "south") {
    const z = gate.side === "north" ? rect.minZ : rect.maxZ;
    return { x1: gate.center - half, z1: z, x2: gate.center + half, z2: z };
  }
  const x = gate.side === "west" ? rect.minX : rect.maxX;
  return { x1: x, z1: gate.center - half, x2: x, z2: gate.center + half };
}
