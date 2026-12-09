/**
 * A simple simulated Tesla for the Autopilot tests: a bicycle-model car that
 * does what Autopilot's pedals and wheel say, with look-ahead rays and a
 * contact check against the real solids (lib/autopilotPlan.ts).
 */
import { SPEED_STRIP } from "../lib/speedStrip";
import { corridorPoint, LAUNCH, PARK_ENTRY } from "../lib/stuntPark";
import { BUCKYS_SITE, MUDDYS_SITE } from "../lib/buckys";
import { autopilotStep, createDrive, planRoute, simpleCarSpeed, RAY_ANGLES, RAY_OFF_ROAD, RAY_ON_ROAD, type P, type Pose, type Ray } from "../lib/autopilot";
import { distanceToRoad } from "../lib/terrain";
import { clearanceAt, solidsIn } from "../lib/autopilotPlan";
import { steerLock } from "../lib/driving";
import { tuningFor } from "../lib/vehicles";
import { waterDepthAt } from "../lib/water";

type Solids = ReturnType<typeof solidsIn>;

/** Car-sized look-ahead rays among the real solids (what Rapier would report). */
export function castRays(pose: Pose, s: Solids, reach: number): Ray[] {
  return RAY_ANGLES.map((angle) => {
    const h = pose.heading + angle;
    const dx = Math.sin(h),
      dz = Math.cos(h);
    const len = Math.abs(angle) > Math.PI / 2 ? 8 : reach;
    let best = Infinity;
    for (const t of s.circles) {
      const ox = t.x - pose.x,
        oz = t.z - pose.z;
      const along = ox * dx + oz * dz;
      if (along <= 0 || along > len + t.r) continue;
      const side = Math.abs(ox * dz - oz * dx);
      const r = t.r + 0.95;
      if (side < r) best = Math.min(best, Math.max(0, along - Math.sqrt(r * r - side * side)));
    }
    if (s.rects.length || s.lots.length)
      for (let d = 1; d < Math.min(best, len); d += 1) {
        const x = pose.x + dx * d,
          z = pose.z + dz * d;
        const near = { circles: [], rects: s.rects, lots: s.lots };
        if (clearanceAt(near, x, z) < 1.1) {
          best = d;
          break;
        }
      }
    return { angle, dist: best };
  });
}

/** Points round the car's outline (4.7 m x 2.1 m), for contact checks. */
export function outline(pose: Pose): P[] {
  const out: P[] = [];
  const fx = Math.sin(pose.heading),
    fz = Math.cos(pose.heading);
  const rx = Math.cos(pose.heading),
    rz = -Math.sin(pose.heading);
  for (let a = -2.35; a <= 2.35; a += 0.47)
    for (const b of [-1.05, 1.05]) out.push({ x: pose.x + fx * a + rx * b, z: pose.z + fz * a + rz * b });
  for (let b = -1.05; b <= 1.05; b += 0.42)
    for (const a of [-2.35, 2.35]) out.push({ x: pose.x + fx * a + rx * b, z: pose.z + fz * a + rz * b });
  return out;
}

/** A simple bicycle-model car that does what the pedals and wheel say. */
export function drive(start: Pose, id = "tesla", seconds = 600) {
  const tuning = tuningFor(id);
  const route = planRoute(start, { heading: start.heading });
  const s = createDrive(route);
  const pose = { ...start };
  const wheelbase = 3.03;
  let steerAngle = 0,
    hits = 0,
    maxSpeed = 0,
    t = 0,
    local: Solids | null = null,
    at = { x: Infinity, z: Infinity };
  const contacts: string[] = [];
  const dt = 1 / 30;
  for (; t < seconds && !s.done; t += dt) {
    if (Math.hypot(pose.x - at.x, pose.z - at.z) > 20) {
      at = { x: pose.x, z: pose.z };
      local = solidsIn({ minX: pose.x - 140, maxX: pose.x + 140, minZ: pose.z - 140, maxZ: pose.z + 140 }, 0);
    }
    // The same reach as the live car (components/autopilotDrive.ts).
    const reach = distanceToRoad(pose.x, pose.z) < 6 ? RAY_ON_ROAD : RAY_OFF_ROAD;
    const c = autopilotStep(s, pose, castRays(pose, local!, reach), tuning, dt, reach);
    pose.speed = simpleCarSpeed(pose.speed, c, tuning.maxSpeed, dt);
    const target = -c.steer * steerLock(Math.abs(pose.speed), tuning);
    steerAngle += Math.max(-2 * dt, Math.min(2 * dt, target - steerAngle));
    pose.heading += ((pose.speed * Math.tan(steerAngle)) / wheelbase) * dt;
    pose.x += Math.sin(pose.heading) * pose.speed * dt;
    pose.z += Math.cos(pose.heading) * pose.speed * dt;
    maxSpeed = Math.max(maxSpeed, pose.speed);
    const trace = (globalThis as { __apTrace?: unknown[] }).__apTrace;
    if (trace) trace.push({ t, x: pose.x, z: pose.z, v: pose.speed, seg: s.seg, c: { th: +c.throttle.toFixed(2), st: +c.steer.toFixed(2), br: +c.brake.toFixed(2) } });
    const near = { circles: local!.circles.filter((k) => Math.abs(k.x - pose.x) < 8 && Math.abs(k.z - pose.z) < 8), rects: local!.rects, lots: local!.lots };
    for (const q of outline(pose))
      if (clearanceAt(near, q.x, q.z) < 0.01) {
        hits++;
        if (contacts.length < 5) {
          const what = near.circles.find((k) => Math.hypot(k.x - q.x, k.z - q.z) <= k.r + 0.01);
          contacts.push(`${t.toFixed(1)}s at ${pose.x.toFixed(1)},${pose.z.toFixed(1)} h${pose.heading.toFixed(2)} ${pose.speed.toFixed(1)} m/s ${what ? `circle ${what.x.toFixed(1)},${what.z.toFixed(1)} r${what.r.toFixed(2)}` : "box"} seg ${s.seg}/${route.points.length}`);
        }
        break;
      }
    if (waterDepthAt(pose.x, pose.z) > 0.25) {
      hits++;
      if (contacts.length < 5) contacts.push(`water ${pose.x.toFixed(0)},${pose.z.toFixed(0)}`);
    }
  }
  // The route it finished on (a jam can replan it to another charger bay).
  return { route: s.route, first: route, done: s.done, pose, hits, contacts, maxSpeed, seconds: t };
}

/** A spot near (x, z) with room for the car to sit (not in a trunk, not in water). */
export function freeSpot(x: number, z: number): P {
  for (let r = 0; r < 120; r += 2)
    for (let a = 0; a < Math.PI * 2; a += 0.5) {
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      const s = solidsIn({ minX: p.x - 6, maxX: p.x + 6, minZ: p.z - 6, maxZ: p.z + 6 }, 0);
      // Room to turn round: the car's corners reach 2.6 m from its middle.
      if (clearanceAt(s, p.x, p.z) > 4.5 && waterDepthAt(p.x, p.z) <= 0) return p;
    }
  return { x, z };
}


/** Twenty-plus starts all over the map. */
export const AUTOPILOT_STARTS: [string, P][] = [
    ["a road by the lake", { x: -238.6, z: 357.7 }],
    ["the road east of town", { x: 0.4, z: 430 }],
    ["the road by the big Bucky's", { x: BUCKYS_SITE.x + 160, z: BUCKYS_SITE.z + 60 }],
    ["the woods near Muddy's", { x: MUDDYS_SITE.x - 70, z: MUDDYS_SITE.z + 90 }],
    ["deep forest west", { x: -1300, z: 300 }],
    ["deep forest north-west", { x: -1100, z: 900 }],
    ["deep forest south", { x: -300, z: -1300 }],
    ["forest east", { x: 900, z: 700 }],
    ["forest north", { x: 200, z: 1200 }],
    ["the far north-west corner", { x: -1880, z: 1880 }],
    ["the far north-east corner", { x: 1880, z: 1880 }],
    ["the far south-west corner", { x: -1880, z: -1880 }],
    ["the far south-east corner", { x: 1880, z: -1880 }],
    ["outside the army base", { x: 1450, z: 120 }],
    ["behind the army base", { x: 1850, z: -200 }],
    ["Mudfest", { x: -820, z: -420 }],
    ["the Mudfest hills", { x: -700, z: -560 }],
    ["the mountain road", { x: 600, z: -800 }],
    ["the stunt field", { x: -470, z: -455 }],
    ["the Speed Strip", { x: SPEED_STRIP.x, z: SPEED_STRIP.z }],
    // Hank's Stunt Park: the gate, the middle, and out on the Long Launch.
    ["the stunt park gate", { x: PARK_ENTRY.x, z: PARK_ENTRY.z }],
    ["the middle of the stunt park", { x: -480, z: -560 }],
    ["the Long Launch landing field", corridorPoint(LAUNCH, 600)],
    ["the middle of nowhere", { x: -600, z: 1500 }],
    ["by the river", { x: 300, z: -150 }],
    // QA: the dealership, the Fence Station by the rail spur, the marina, RV Town.
    ["the car dealership", { x: -437, z: 18 }],
    ["the Fence Station", { x: -503, z: 12 }],
    // On land at the marina (the dock itself starts past x = -352).
    ["the marina", { x: -372, z: -40 }],
    ["RV Town", { x: -1016, z: -620 }],
  ];
