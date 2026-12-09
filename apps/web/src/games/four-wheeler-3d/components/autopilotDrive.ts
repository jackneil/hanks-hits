/**
 * Autopilot behind the wheel: each physics step of a Tesla, swap the kid's
 * controls for Autopilot's while it is on (lib/autopilotLive.ts). It casts
 * the look-ahead rays through the real physics world (trees, rocks, rides,
 * buildings, fences, animals, people) and feeds them to lib/autopilot.ts.
 * Any real drive key from the kid hands the wheel straight back.
 */
import type { RapierRigidBody, useRapier } from "@react-three/rapier";
type Rapier = ReturnType<typeof useRapier>;
import type { ControlValues } from "../lib/controls";
import { NEUTRAL } from "../lib/controls";
import type { VehicleTuning } from "../lib/vehicles";
import {
  autopilotStep,
  AUTOPILOT_GAVE_UP,
  AUTOPILOT_PARKED,
  hasAutopilot,
  kidTookOver,
  metersLeft,
  RAY_ANGLES,
  RAY_OFF_ROAD,
  RAY_ON_ROAD,
  replan,
  type Ray,
} from "../lib/autopilot";
import { autopilotState, stopAutopilot, useAutopilot, cancelAutopilot } from "../lib/autopilotLive";

/** Drives whose first point has been checked against where the car really is. */
const startChecked = new WeakSet<object>();
import { distanceToRoad, heightAt } from "../lib/terrain";
import { useFourWheeler3dStore } from "../lib/store";

let hudTick = 0;

/** Reused every physics step (review: 32 new rays a frame was GC churn). */
const RAYS: Ray[] = RAY_ANGLES.map((angle) => ({ angle, dist: Infinity }));
let probe: InstanceType<Rapier["rapier"]["Ray"]> | null = null;

export function autopilotDrive(
  kid: ControlValues,
  id: string,
  chassis: RapierRigidBody,
  speed: number,
  tuning: VehicleTuning,
  world: Rapier["world"],
  rapier: Rapier["rapier"],
  dt: number,
): ControlValues {
  const drive = autopilotState.drive;
  if (!drive || !useAutopilot.getState().on) return kid;
  if (!hasAutopilot(id)) {
    stopAutopilot();
    return kid;
  }
  if (kidTookOver(kid)) {
    cancelAutopilot();
    useFourWheeler3dStore.getState().setHint("\u{1F916} You're driving now! Tap \u{1F916} Autopilot to Bucky's any time.");
    return kid;
  }
  const p = chassis.translation();
  const q = chassis.rotation();
  const heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
  // QA: switched on the moment the game loaded, it planned from a stale
  // spot 37 m away and swung into a showroom car. Check the plan starts at
  // the car itself; if not, plan again from right here before moving.
  if (!startChecked.has(drive)) {
    startChecked.add(drive);
    const start = drive.route.points[0];
    if (Math.hypot(start.x - p.x, start.z - p.z) > 6) {
      replan(drive, { x: p.x, z: p.z, heading });
      startChecked.add(drive);
      return { ...NEUTRAL, brake: 1 };
    }
  }
  const reach = distanceToRoad(p.x, p.z) < 6 ? RAY_ON_ROAD : RAY_OFF_ROAD;
  const rays = RAYS;
  probe ??= new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  for (let a = 0; a < RAY_ANGLES.length; a++) {
    const angle = RAY_ANGLES[a];
    const len = Math.abs(angle) > Math.PI / 2 ? 8 : reach;
    const h = heading + angle;
    const ex = p.x + Math.sin(h) * len,
      ez = p.z + Math.cos(h) * len;
    // Aim at waist height over the ground out there, so hills don't count.
    const ey = heightAt(ex, ez) + 1;
    const dx = ex - p.x,
      dy = ey - p.y,
      dz = ez - p.z;
    const l = Math.hypot(dx, dy, dz);
    let best = Infinity;
    // Two rays per angle, one each side of the car's width, so the corners clear.
    for (const off of [-0.95, 0.95]) {
      const ox = Math.cos(h) * off,
        oz = -Math.sin(h) * off;
      const ray = probe;
      ray.origin.x = p.x + ox;
      ray.origin.y = p.y;
      ray.origin.z = p.z + oz;
      ray.dir.x = dx / l;
      ray.dir.y = dy / l;
      ray.dir.z = dz / l;
      const hit = world.castRayAndGetNormal(
        ray,
        l,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        undefined,
        undefined,
        chassis,
      );
      // A hit facing mostly up is the ground itself, not something in the way.
      if (hit && hit.normal.y < 0.7) best = Math.min(best, (hit.timeOfImpact / l) * len);
    }
    rays[a].dist = best;
  }
  const c = autopilotStep(drive, { x: p.x, z: p.z, heading, speed }, rays, tuning, dt, reach);
  // The contact counter is a dev proof for the browser checks only.
  if (process.env.NODE_ENV !== "production") tallyContacts(world, rapier, chassis);
  if (++hudTick % 15 === 0) useAutopilot.setState({ meters: metersLeft(drive, p) });
  // Tried again and again and still can't get there: stop, and say so.
  if (drive.gaveUp) {
    cancelAutopilot();
    useFourWheeler3dStore.getState().setHint(AUTOPILOT_GAVE_UP);
    return { ...NEUTRAL, brake: 1 };
  }
  if (drive.done) {
    const { goal, label } = useAutopilot.getState();
    stopAutopilot();
    // Got there: it won't switch itself on again parked at the charger.
    if (!goal) autopilotState.arm.cancelled = true;
    useFourWheeler3dStore.getState().setHint(goal ? `\u{1F916} You're at ${label}!` : AUTOPILOT_PARKED);
    return { ...NEUTRAL, brake: 1, handbrake: true };
  }
  return { ...kid, throttle: c.throttle, steer: c.steer, brake: c.brake, handbrake: false };
}

/**
 * Proof for Hank's "not hit anything": while Autopilot drives, count every
 * time the car's body touches something side-on (not the ground under it),
 * readable in the browser as window.__fw3dAutopilot.
 */
type Tally = { frames: number; hits: number; touching: Set<number>; log: string[] };
function tally(): Tally {
  const w = globalThis as { __fw3dAutopilot?: Tally };
  return (w.__fw3dAutopilot ??= { frames: 0, hits: 0, touching: new Set(), log: [] });
}
function tallyContacts(world: Rapier["world"], rapier: Rapier["rapier"], chassis: RapierRigidBody) {
  const t = tally();
  t.frames++;
  const now = new Set<number>();
  for (let i = 0; i < chassis.numColliders(); i++) {
    const mine = chassis.collider(i);
    world.contactPairsWith(mine, (other) => {
      world.contactPair(mine, other, (manifold) => {
        if (manifold.numContacts() === 0) return;
        const n = manifold.normal();
        // Something beside or in front, not the ground or a road under the car
        // (the terrain itself never counts, even on a steep bank).
        if (Math.abs(n.y) > 0.6 || other.shapeType() === rapier.ShapeType.HeightField) return;
        now.add(other.handle);
        if (!t.touching.has(other.handle)) {
          t.hits++;
          const p = chassis.translation();
          if (t.log.length < 20) {
            // What it touched: where, what shape and size, and what kind of body.
            const o = other.translation();
            const body = other.parent();
            const kind = !body ? "none" : body.isFixed() ? "fixed" : body.isKinematic() ? "kinematic" : "dynamic";
            let size = "";
            try {
              const h = other.halfExtents();
              size = `half ${h.x.toFixed(2)}x${h.y.toFixed(2)}x${h.z.toFixed(2)}`;
            } catch {
              size = `r ${(() => { try { return other.radius().toFixed(2); } catch { return "?"; } })()}`;
            }
            const q = chassis.rotation();
            const heading = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
            const v = chassis.linvel();
            t.log.push(
              `car ${p.x.toFixed(1)},${p.z.toFixed(1)} h${heading.toFixed(2)} ${Math.hypot(v.x, v.z).toFixed(1)}m/s | collider ${other.handle} type ${other.shapeType()} ${size} at ${o.x.toFixed(1)},${o.y.toFixed(1)},${o.z.toFixed(1)} body ${kind}`,
            );
          }
        }
      });
    });
  }
  t.touching = now;
}
