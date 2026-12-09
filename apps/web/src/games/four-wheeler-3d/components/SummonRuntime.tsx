"use client";
/**
 * Drives a summoned Tesla to you (lib/summon.ts): each frame it casts the
 * look-ahead rays through the real physics world (ignoring the car's own
 * body), steps the driverless car, and moves the parked ride's body there
 * (components/Fleet.tsx follows trailerTransforms). It saves where the car
 * is every couple of seconds, and parks it for good when it arrives.
 */
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { useRef } from "react";
import { RAY_ANGLES, RAY_OFF_ROAD, RAY_ON_ROAD, metersLeft, type Ray } from "../lib/autopilot";
import { stopSummon, summonFlightStep, summonState, summonStep, summonTakenOver, SUMMON_ARRIVED, SUMMON_GAVE_UP, useSummon } from "../lib/summon";
import { flightBattery } from "../lib/autopilotFlight";
import { hasLongBattery } from "../lib/teslaRoadster";
import { tuningFor } from "../lib/vehicles";
import { distanceToRoad, heightAt } from "../lib/terrain";
import { parkedPose } from "../lib/vehicles";
import { trailerTransforms } from "../lib/activitiesSession";
import { useFourWheeler3dStore } from "../lib/store";
import { spendParkedRideBattery } from "../lib/fuelSession";
import { drainRate, fuelKindFor, rangeFactorFor } from "../lib/fuel";

export function SummonRuntime() {
  const { world, rapier } = useRapier();
  const sinceSave = useRef(0);
  useFrame((_, frameDt) => {
    // Dev handle for the browser checks: who is coming, and how far.
    (globalThis as { __fw3dSummon?: unknown }).__fw3dSummon ??= () => ({
      ...useSummon.getState(),
      done: summonState.drive?.done ?? null,
      y: summonState.flight ? Math.round(summonState.flight.state.y) : null,
      speed: summonState.pose ? Math.round(summonState.pose.speed * 10) / 10 : null,
      at: summonState.flight
        ? [Math.round(summonState.flight.state.x), Math.round(summonState.flight.state.z)]
        : summonState.pose
          ? [Math.round(summonState.pose.x), Math.round(summonState.pose.z)]
          : null,
    });
    const id = useSummon.getState().rideId;
    const drive = summonState.drive,
      pose = summonState.pose;
    // A flying Roadster has no road route (summonState.flight instead of drive).
    if (!id || !pose || (!drive && !summonState.flight)) return;
    const store = useFourWheeler3dStore.getState();
    const v = store.progress.adventure.fleet[id];
    if (!v) {
      stopSummon();
      return;
    }
    // The kid got in before it arrived: it's theirs to drive now.
    if (summonTakenOver(id, store.progress.adventure.activeVehicleId, store.mode)) {
      trailerTransforms.delete(id);
      stopSummon();
      return;
    }
    const dt = Math.min(frameDt, 1 / 20);
    const tuning = tuningFor(v.type);
    // A Roadster coming by air (lib/summon.ts summonFlight).
    if (summonState.flight) {
      const f = summonState.flight;
      const from = { x: f.state.x, z: f.state.z };
      const landed = summonFlightStep(dt);
      summonState.driven += Math.hypot(f.state.x - from.x, f.state.z - from.z);
      trailerTransforms.set(id, { position: { x: f.state.x, y: f.state.y, z: f.state.z }, heading: f.state.heading });
      useSummon.setState({ meters: Math.hypot(f.plan.spot.x - f.state.x, f.plan.spot.z - f.state.z) });
      if (landed) {
        const meters = summonState.driven;
        spendParkedRideBattery(id, flightBattery(meters, hasLongBattery(v.parts)), meters / 1609.344);
        const position = { x: f.state.x, y: heightAt(f.state.x, f.state.z) + parkedPose(tuning).chassisY, z: f.state.z };
        store.updateProgress((p) => {
          const cur = p.adventure.fleet[id];
          if (!cur) return p;
          return { ...p, adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [id]: { ...cur, position, heading: f.state.heading } } } };
        });
        trailerTransforms.delete(id);
        stopSummon();
        store.setHint(SUMMON_ARRIVED);
      }
      return;
    }
    if (!drive) return;
    const ground = heightAt(pose.x, pose.z);
    const reach = distanceToRoad(pose.x, pose.z) < 6 ? RAY_ON_ROAD : RAY_OFF_ROAD;
    // Skip the car's own body: anything within a meter or so of its middle.
    const notMe = (collider: { parent(): { translation(): { x: number; z: number } } | null }) => {
      const b = collider.parent();
      if (!b) return true;
      const t = b.translation();
      return Math.hypot(t.x - pose.x, t.z - pose.z) > 1.2;
    };
    const rays: Ray[] = RAY_ANGLES.map((angle) => {
      const len = Math.abs(angle) > Math.PI / 2 ? 8 : reach;
      const h = pose.heading + angle;
      let best = Infinity;
      for (const off of [-0.95, 0.95]) {
        const ox = Math.cos(h) * off,
          oz = -Math.sin(h) * off;
        const ex = pose.x + Math.sin(h) * len,
          ez = pose.z + Math.cos(h) * len;
        const ey = heightAt(ex, ez) + 1;
        const from = { x: pose.x + ox, y: ground + 0.8, z: pose.z + oz };
        const dx = ex - pose.x,
          dy = ey - from.y,
          dz = ez - pose.z;
        const l = Math.hypot(dx, dy, dz);
        const hit = world.castRayAndGetNormal(
          new rapier.Ray(from, { x: dx / l, y: dy / l, z: dz / l }),
          l,
          true,
          rapier.QueryFilterFlags.EXCLUDE_SENSORS,
          undefined,
          undefined,
          undefined,
          notMe as never,
        );
        if (hit && hit.normal.y < 0.7) best = Math.min(best, (hit.timeOfImpact / l) * len);
      }
      return { angle, dist: best };
    });
    const before = { x: pose.x, z: pose.z };
    summonStep(drive, pose, rays, tuning, dt, reach);
    summonState.driven += Math.hypot(pose.x - before.x, pose.z - before.z);
    const chassisY = parkedPose(tuning).chassisY;
    const position = { x: pose.x, y: heightAt(pose.x, pose.z) + chassisY, z: pose.z };
    trailerTransforms.set(id, { position, heading: pose.heading });
    useSummon.setState({ meters: metersLeft(drive, pose) });
    sinceSave.current += dt;
    const save = (final: boolean) => {
      sinceSave.current = 0;
      const meters = summonState.driven;
      summonState.driven = 0;
      // Battery for the distance, the same rate as driving it at a cruise.
      const kind = fuelKindFor(v.type);
      const seconds = meters / 15;
      const percent = seconds * drainRate(15, tuning.maxSpeed, kind) * rangeFactorFor(v.type);
      spendParkedRideBattery(id, percent, meters / 1609.344);
      store.updateProgress((p) => {
        const cur = p.adventure.fleet[id];
        if (!cur) return p;
        return {
          ...p,
          adventure: { ...p.adventure, fleet: { ...p.adventure.fleet, [id]: { ...cur, position, heading: pose.heading } } },
        };
      });
      if (final) {
        trailerTransforms.delete(id);
        stopSummon();
        store.setHint(drive.gaveUp ? SUMMON_GAVE_UP : SUMMON_ARRIVED);
      }
    };
    // Arrived, or ran out of tries (lib/autopilot.ts MAX_RETRIES): it parks where it is.
    if (drive.done || drive.gaveUp) save(true);
    else if (sinceSave.current > 2) save(false);
  });
  return null;
}
export default SummonRuntime;
