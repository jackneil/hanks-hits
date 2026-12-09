"use client";

/**
 * The winch on every land ride (rules in lib/winch.ts, state in
 * lib/winchSession.ts, buttons in components/ui/WinchButtons.tsx).
 *
 * This draws a drum on the front bumper of every land ride nearby, the steel
 * cable from the drum to your hand or to whatever it is hooked on, and the
 * hook. It also runs the winch: W at the front of a ride opens it, K attaches
 * (and, in a ride, holds to winch in), U drops or unhooks. Winching frees a
 * stuck ride (lib/stuck.ts) or drags a ride or a log over. Trees and rocks
 * never move: hooked to one, winching in pulls your own ride to it (out of
 * the mud, if you are stuck).
 */
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { liftProfile } from "../lib/parts";
import { liftedTuning, parkedPose, tuningFor } from "../lib/vehicles";
import { chunkCoordsFor, heightAt, propsForChunk, type PlacedProp } from "../lib/terrain";
import { sceneryId } from "../lib/activities";
import { isWaterVehicle } from "../lib/catalog";
import { waterDepthAt } from "../lib/water";
import { treeSpinLive } from "../lib/treeSpin";
import { swampTreesNear } from "../lib/swamp";
import { isStuck, mudPitAt, pullNeeded, STUCK_CORE, SLIDE_SPEED, winchPull } from "../lib/stuck";
import type { FleetVehicle } from "../lib/adventureTypes";
import {
  stickyAttachTarget,
  cablePoints,
  dragToward,
  DRAG_SPEED,
  pullOutcome,
  stepPull,
  strain,
  winchCapacity,
  winchRideAt,
  winchSpec,
  type Anchor,
} from "../lib/winch";
import {
  attachHook,
  openWinch,
  setReeling,
  stowWinch,
  isWinchTap,
  useWinch,
  winchBrake,
  winchLive,
} from "../lib/winchSession";
import { vehicleLabel as offerLabel } from "../lib/lumber";
import { militarySpec } from "../lib/armyCatalog";
/** The name on the Attach button: store rides by their label, army rides too. */
const vehicleLabel = (type: string) => militarySpec(type)?.label ?? offerLabel(type);
import { borrowSceneryRide, borrowedFleetId, isSceneryRideBorrowed, placedSceneryRides, sceneryRide } from "../lib/sceneryRides";
import { toppleTree } from "./TreeCrash";
import { useActivitiesSession } from "../lib/activitiesSession";
import { pressUiOneShot } from "../lib/controls";
import {
  RIGHTED_HINT,
  ROCK_DOWN_HINT,
  TOO_IMPORTANT_HINT,
  TREE_DOWN_HINT,
  TREE_PULL_SECONDS,
  WEAK_WINCH_HINT,
  WINCH_TIERS,
  anchorPull,
  effectivePull,
  fallenTreeLength,
  flipRescue,
  treeFallHeading,
  tierCable,
  tierPull,
  winchTier,
} from "../lib/winchTier";

const SEGMENTS = 24;
const MAX_DRUMS = 40;
const DRUM_RANGE = 70;

type V3 = { x: number; y: number; z: number };

const tuningOf = (v: FleetVehicle) => liftedTuning(tuningFor(v.type), liftProfile(v));
/** Land rides sit on springs and wheels; boats and aircraft are placed flat. */
const onWheels = (type: string) => winchSpec(type)?.mount === "bumper";
/** About how long a vehicle is: twice the winch's reach ahead of its middle. */
const lengthOf = (type: string) => (winchSpec(type)?.front ?? 1) * 2;
/** The ground (or the water, for a boat) under a spot. */
const baseAt = (type: string, x: number, z: number) =>
  isWaterVehicle(type) ? Math.max(0, heightAt(x, z)) : heightAt(x, z);

/** Chassis centre and heading of a ride, live if you are driving it. */
function ridePose(
  v: FleetVehicle,
  live: { id: string | null; pos: THREE.Vector3; quat: THREE.Quaternion } | null,
): { x: number; y: number; z: number; heading: number; quat: THREE.Quaternion } {
  if (live && live.id === v.id) {
    const q = live.quat;
    return {
      x: live.pos.x,
      y: live.pos.y,
      z: live.pos.z,
      heading: Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y)),
      quat: q,
    };
  }
  const y = onWheels(v.type)
    ? Math.max(v.position.y, heightAt(v.position.x, v.position.z) + parkedPose(tuningOf(v)).chassisY)
    : baseAt(v.type, v.position.x, v.position.z) + (winchSpec(v.type)?.height ?? 0.8);
  return {
    x: v.position.x,
    y,
    z: v.position.z,
    heading: v.heading,
    quat: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), v.heading),
  };
}

const local = new THREE.Vector3();
// Scratch objects reused every frame (review: no per-frame allocations).
const TMP = {
  m: new THREE.Matrix4(),
  q: new THREE.Quaternion(),
  turn: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2),
  scale: new THREE.Vector3(),
  up: new THREE.Vector3(0, 1, 0),
  dir: new THREE.Vector3(),
  mid: new THREE.Vector3(),
  badgeAt: new THREE.Vector3(),
};
/** Drum colors by winch: black stock, red Heavy-Duty, gold Super. */
const DRUM_COLORS = {
  stock: new THREE.Color("#1c1f21"),
  hd: new THREE.Color("#9a2a1f"),
  super: new THREE.Color("#d9a520"),
};
/** The winch drum on the front bumper, in the world. */
function drumPoint(v: FleetVehicle, pose: ReturnType<typeof ridePose>): THREE.Vector3 {
  const spec = winchSpec(v.type)!;
  if (onWheels(v.type)) {
    // On the bumper: tilts and bounces with the chassis.
    local.set(0, spec.height - parkedPose(tuningFor(v.type)).chassisY, spec.front);
    return local.clone().applyQuaternion(pose.quat).add(new THREE.Vector3(pose.x, pose.y, pose.z));
  }
  // The bow of a boat or the nose of an aircraft.
  const x = pose.x + Math.sin(pose.heading) * spec.front,
    z = pose.z + Math.cos(pose.heading) * spec.front;
  return new THREE.Vector3(x, baseAt(v.type, x, z) + spec.height, z);
}

/** The parked pose of a ride moved to (x, z): sitting on the ground there. */
function movedRide(v: FleetVehicle, x: number, z: number): FleetVehicle {
  const y = onWheels(v.type) ? heightAt(x, z) + parkedPose(tuningOf(v)).chassisY : v.position.y;
  return { ...v, position: { ...v.position, x, y, z } };
}

/** The placed tree or rock a hook is on (to pull it down), by its scenery id. */
function placedScenery(kind: string, id: string, x: number, z: number): PlacedProp | null {
  const { cx, cz } = chunkCoordsFor(x, z);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const placed = propsForChunk(cx + i, cz + j);
      const list = kind === "tree" ? placed.trees : kind === "rock" ? placed.rocks : [];
      for (const p of list) if (sceneryId(kind, p) === id) return p;
    }
  return null;
}

/** A rock the Super Winch ripped out: gone like a smashed one (and it regrows the same way). */
function breakRock(id: string, p: PlacedProp) {
  const store = useFourWheeler3dStore.getState();
  if (store.progress.adventure.activities.brokenProps.includes(id)) return;
  store.updateProgress((value) => ({
    ...value,
    adventure: {
      ...value.adventure,
      activities: {
        ...value.adventure.activities,
        brokenProps: [...value.adventure.activities.brokenProps, id],
      },
    },
  }));
  useActivitiesSession.setState((s) => ({ debris: [...s.debris.slice(-15), { id, ...p, kind: "rock" }] }));
}

/** Everything near a spot a hook can go on. */
export function anchorsNear(
  at: { x: number; z: number },
  fleet: FleetVehicle[],
  logs: { id: string; x: number; z: number }[],
  broken: readonly string[],
): Anchor[] {
  const out: Anchor[] = [];
  const close = (p: { x: number; z: number }, r: number) =>
    Math.abs(p.x - at.x) < r && Math.abs(p.z - at.z) < r;
  // Any ride can be hooked and pulled: yours, borrowed ones and army rides.
  for (const v of fleet)
    if (close(v.position, 8))
      out.push({ kind: "ride", id: v.id, x: v.position.x, z: v.position.z, label: vehicleLabel(v.type) });
  // World rides not in the fleet yet (the stunt lot, the army motor pool):
  // hooking one borrows it, just like climbing in does.
  for (const r of placedSceneryRides())
    if (!r.display && close(r.position, 8) && !fleet.some((v) => v.id === borrowedFleetId(r.id)))
      out.push({ kind: "ride", id: borrowedFleetId(r.id), scenery: r.id, x: r.position.x, z: r.position.z, label: vehicleLabel(r.type) });
  for (const l of logs) if (close(l, 5)) out.push({ kind: "log", id: l.id, x: l.x, z: l.z });
  // The Mudfest Swamp's cypress trees hold fast too (lib/swamp.ts).
  for (const t of swampTreesNear(at, 5)) out.push({ kind: "tree", id: t.id, x: t.x, z: t.z, scale: t.scale });
  const { cx, cz } = chunkCoordsFor(at.x, at.z);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const placed = propsForChunk(cx + i, cz + j);
      for (const t of placed.trees) {
        if (!close(t, 5)) continue;
        const id = sceneryId("tree", t);
        if (!broken.includes(id)) out.push({ kind: "tree", id, x: t.x, z: t.z, scale: t.scale });
      }
      for (const r of placed.rocks) {
        if (!close(r, 5)) continue;
        const id = sceneryId("rock", r);
        if (!broken.includes(id)) out.push({ kind: "rock", id, x: r.x, z: r.z, scale: r.scale });
      }
    }
  return out;
}

/**
 * A boat's bow winch works when it is pulled up on a beach or in the
 * shallows; an aircraft's only on the ground (when you are on foot beside
 * it, it is parked). Land rides always.
 */
function usableFromFoot(v: FleetVehicle & { x: number; z: number }): boolean {
  if (!isWaterVehicle(v.type)) return true;
  const spec = winchSpec(v.type)!;
  const bx = v.x + Math.sin(v.heading) * spec.front,
    bz = v.z + Math.cos(v.heading) * spec.front;
  return waterDepthAt(bx, bz) < 0.8;
}

const hint = (text: string) => useFourWheeler3dStore.getState().setHint(text);

export function WinchRuntime() {
  const { playerPos, playerQuat } = useGameContext();
  const drums = useRef<THREE.InstancedMesh>(null);
  const cable = useRef<THREE.InstancedMesh>(null);
  const hook = useRef<THREE.Group>(null);
  const badges = useRef<THREE.InstancedMesh>(null);
  const live = useRef({
    force: 0,
    since: 0,
    lastWrite: 0,
    lastTug: -10,
    clock: 0,
    told: "",
    /** Seconds a Super Winch has been heaving on a tree or rock. */
    heave: 0,
    /** When the Super Winch last rolled a flipped ride back over. */
    lastRight: -10,
    /** Counts down to the "pulled back onto its wheels" hint (after the flip hint). */
    rightHintIn: 0,
    /** A parked ride or log sliding out after being freed: where it goes. */
    /** A ride the winch just freed, sliding out of the mud until it is clear. */
    slide: null as null | { left: number; id: string },
  });

  // Keys: W opens at the front of a ride, K attaches (or holds to winch in),
  // U drops the hook or unhooks the cable.
  useEffect(() => {
    // Hank's W opens the winch, but W is also "walk forward": only a quick
    // TAP of W opens it (on the key coming up); holding W to walk never grabs
    // the hook (review).
    let wDownAt = 0;
    const down = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const w = useWinch.getState();
      if (e.code === "KeyW") {
        if (!e.repeat) wDownAt = w.phase === "none" && w.canOpen ? performance.now() : 0;
      } else if (e.code === "KeyK") {
        if (w.phase === "holding" && w.target && !e.repeat) {
          if (attachHook(w.target)) hint("Hooked! Get in either ride and hold Winch in.");
        } else if (w.phase === "attached" && w.inControl) setReeling(true);
      } else if (e.code === "KeyU" && !e.repeat && w.phase !== "none") {
        stowWinch();
        hint(w.phase === "holding" ? "You put the hook back." : "Unhooked. The cable is back on the drum.");
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "KeyK") setReeling(false);
      if (e.code === "KeyW") {
        const tapped = wDownAt > 0 && isWinchTap(performance.now() - wDownAt);
        wDownAt = 0;
        const w = useWinch.getState();
        if (tapped && w.phase === "none" && w.canOpen) {
          openWinch(w.canOpen);
          hint("You grabbed the winch hook! Walk it to a ride, a tree or a log and tap Attach.");
        }
      }
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, []);

  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    const dt = Math.min(delta, 0.1);
    const L = live.current;
    const a = store.progress.adventure;
    const mode = store.mode;
    const activeId = mode === "vehicle" ? a.activeVehicleId : null;
    const liveRide = { id: activeId, pos: playerPos.current, quat: playerQuat.current };
    const fleet = Object.values(a.fleet);
    const player = playerPos.current;
    const w = useWinch.getState();

    // ---- Drums on every land ride nearby. ----
    if (drums.current) {
      let n = 0,
        b = 0;
      const { m, q } = TMP;
      for (const v of fleet) {
        if (n >= MAX_DRUMS || !winchSpec(v.type)) continue;
        if (Math.hypot(v.position.x - player.x, v.position.z - player.z) > DRUM_RANGE && v.id !== activeId)
          continue;
        const pose = ridePose(v, liveRide);
        const d = drumPoint(v, pose);
        // Lying across the bumper.
        q.copy(pose.quat).multiply(TMP.turn);
        const width = onWheels(v.type) ? Math.min(0.32, tuningOf(v).chassis.width * 0.3) : 0.22;
        // A bigger (and colored) drum for an upgraded winch.
        const tier = winchTier(v);
        const fat = WINCH_TIERS[tier].drum;
        m.compose(d, q, TMP.scale.set(fat, (width / 0.3) * Math.min(1.25, fat), fat));
        drums.current.setColorAt(n, DRUM_COLORS[tier]);
        drums.current.setMatrixAt(n++, m);
        // The Super Winch wears a glowing badge on top of its drum.
        if (tier === "super" && badges.current) {
          const pulse = 1 + Math.sin(L.clock * 4) * 0.12;
          TMP.badgeAt.set(d.x, d.y + 0.075 * fat + 0.09, d.z);
          m.compose(TMP.badgeAt, pose.quat, TMP.scale.set(pulse, pulse, pulse));
          badges.current.setMatrixAt(b++, m);
        }
      }
      drums.current.count = n;
      drums.current.instanceMatrix.needsUpdate = true;
      if (drums.current.instanceColor) drums.current.instanceColor.needsUpdate = true;
      if (badges.current) {
        badges.current.count = b;
        badges.current.instanceMatrix.needsUpdate = true;
      }
    }

    if (store.isPaused) return;
    L.clock += dt;
    if (L.rightHintIn > 0 && (L.rightHintIn -= dt) <= 0) hint(RIGHTED_HINT);

    // ---- On foot at the front of a ride: offer W Open Winch. ----
    const heading = (() => {
      const q = playerQuat.current;
      return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
    })();
    if (w.phase === "none") {
      const can =
        mode === "foot"
          ? (winchRideAt(
              { x: player.x, z: player.z, heading },
              fleet.map((v) => ({ ...v, x: v.position.x, z: v.position.z })),
              usableFromFoot,
            )?.id ?? null)
          : null;
      if (can !== w.canOpen) useWinch.setState({ canOpen: can });
    }

    const winchRide = w.rideId ? a.fleet[w.rideId] : null;
    if (w.phase !== "none" && !winchRide) {
      stowWinch();
      return;
    }

    // ---- The cable end: your hand, or what it is hooked on. ----
    let drum: THREE.Vector3 | null = null;
    let end: V3 | null = null;
    let tight = 0;
    if (winchRide) {
      drum = drumPoint(winchRide, ridePose(winchRide, liveRide));
      winchLive.cable = tierCable(winchTier(winchRide));
    }

    if (w.phase === "holding" && drum) {
      if (mode !== "foot") {
        stowWinch();
        hint("You put the winch hook back.");
        return;
      }
      winchLive.drum = { x: drum.x, z: drum.z };
      if (winchLive.tugged) {
        winchLive.tugged = false;
        if (L.clock - L.lastTug > 3) {
          L.lastTug = L.clock;
          hint("The cable won't reach any farther.");
        }
      }
      const fx = Math.sin(heading),
        fz = Math.cos(heading);
      end = { x: player.x + fx * 0.42 - fz * 0.18, y: player.y + 0.95, z: player.z + fz * 0.42 + fx * 0.18 };
      L.since += dt;
      if (L.since > 0.15) {
        L.since = 0;
        const target = stickyAttachTarget(end, anchorsNear(end, fleet, a.logs, a.activities.brokenProps), w.rideId, w.target);
        if ((target?.id ?? null) !== (w.target?.id ?? null)) useWinch.setState({ target });
      }
    }

    if (w.phase === "attached" && drum && w.anchor && w.rideId) {
      const anchor = w.anchor;
      // Where the far end is right now.
      // A world ride hooked on foot joins the fleet as a borrowed ride first.
      if (anchor.kind === "ride" && !a.fleet[anchor.id] && anchor.scenery) {
        const world = sceneryRide(anchor.scenery);
        if (world && !isSceneryRideBorrowed(a, anchor.scenery)) {
          store.updateProgress((p) => {
            const next = borrowSceneryRide(p.adventure, world);
            return next ? { ...p, adventure: next } : p;
          });
          return;
        }
      }
      const anchorRide = anchor.kind === "ride" ? a.fleet[anchor.id] : null;
      const anchorLog = anchor.kind === "log" ? a.logs.find((l) => l.id === anchor.id) : null;
      if ((anchor.kind === "ride" && !anchorRide) || (anchor.kind === "log" && !anchorLog)) {
        stowWinch();
        return;
      }
      const at = anchorRide
        ? ridePose(anchorRide, liveRide)
        : anchorLog
          ? { x: anchorLog.x, y: heightAt(anchorLog.x, anchorLog.z) + 0.2, z: anchorLog.z }
          : {
              x: anchor.x,
              y: heightAt(anchor.x, anchor.z) + (anchor.kind === "rock" ? 0.45 * (anchor.scale ?? 1) : 0.9),
              z: anchor.z,
            };
      end = { x: at.x, y: at.y, z: at.z };

      const inControl = mode === "vehicle" && (activeId === w.rideId || activeId === anchor.id);
      if (inControl !== w.inControl) useWinch.setState({ inControl, ...(inControl ? {} : { reeling: false }) });
      const tier = winchTier(winchRide);
      winchLive.cable = tierCable(tier);
      const capacity = tierPull(winchCapacity(winchRide!.type), tier);
      L.force = stepPull(L.force, capacity, inControl && useWinch.getState().reeling, dt);
      const outcome = pullOutcome(anchor, w.rideId, activeId ?? "", isStuck);

      // Which ride is stuck (if any), and which way it should come out.
      const stuckId = outcome === "free-stuck" ? anchor.id : outcome === "self" ? w.rideId : null;
      // Winching from inside a ride holds it still, unless it is the stuck one
      // coming out.
      const reelingNow = inControl && useWinch.getState().reeling;
      // On its roof or side: a Super Winch hauls it back onto its wheels.
      if (reelingNow && activeId === w.rideId) {
        const q = playerQuat.current;
        const upY = 1 - 2 * (q.x * q.x + q.z * q.z);
        const rescue = flipRescue(tier, true, upY, L.clock - L.lastRight);
        if (rescue) {
          L.lastRight = L.clock;
          if (rescue === "right") {
            pressUiOneShot("reset");
            // Said a moment later so the ride's own "Flipped back over!" never hides it.
            L.rightHintIn = 0.4;
          } else hint(WEAK_WINCH_HINT);
        }
      }
      winchBrake.rideId = reelingNow && activeId !== stuckId ? activeId : null;
      winchBrake.vx = winchBrake.vz = 0;
      const towardWinch = { x: drum.x - at.x, z: drum.z - at.z };
      const pullDir = outcome === "self" ? { x: -towardWinch.x, z: -towardWinch.z } : towardWinch;
      let force = L.force;
      // Stuck yourself and driving toward the anchor: the tires help the winch.
      if (stuckId && stuckId === activeId && treeSpinLive.engine !== 0) {
        const q = playerQuat.current;
        const h = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.x * q.x + q.y * q.y));
        const sign = Math.sign(treeSpinLive.engine);
        if (Math.sin(h) * sign * pullDir.x + Math.cos(h) * sign * pullDir.z > 0)
          force += Math.abs(treeSpinLive.engine) * 4;
      }

      let needed = capacity;
      if (stuckId) needed = pullNeeded(stuckId);
      // A Super Winch gets you out of anything once it has spooled up.
      force = effectivePull(force, needed, tier, L.force >= capacity * 0.25);
      tight = Math.min(1, force / Math.max(1, needed) + (force > 0 ? 0.6 : 0));
      const meter = strain(force, needed);
      if (Math.abs(meter - w.strain) > 0.03 || w.outcome !== outcome)
        useWinch.setState({ strain: meter, outcome });

      const say = (key: string, text: string) => {
        if (L.told === key) return;
        L.told = key;
        hint(text);
      };

      if (stuckId && !L.slide) {
        if (force > 0 && winchPull(stuckId, force, dt, pullDir)) {
          say("freed", "It's coming out! Keep pulling!");
          // You are in it: the ride itself slides out (components/Vehicle.tsx).
          // Parked: slide it out here.
          L.slide = { left: 6, id: stuckId };
        } else if (force > 0 && force < needed && L.force >= capacity)
          say("weak", WEAK_WINCH_HINT);
      }
      if (L.slide) {
        const slideId = L.slide.id;
        const ride = a.fleet[slideId];
        L.slide.left -= dt;
        const pos = slideId === activeId ? playerPos.current : ride?.position;
        const pit = pos ? mudPitAt(pos.x, pos.z) : null;
        // The swamp counts as clear only once it is out of the water: its
        // shallow edge still grabs a ride that stops there.
        const clear = !pit || (!pit.swamp && pit.core < STUCK_CORE * 0.5);
        const other = slideId === w.rideId ? at : drum;
        if (slideId === activeId && !clear) {
          // You are in it: drive it out along the cable so the mud cannot
          // grab it again (components/Vehicle.tsx holds this speed).
          const dx = other.x - pos!.x,
            dz = other.z - pos!.z,
            d = Math.hypot(dx, dz) || 1;
          winchBrake.rideId = activeId;
          winchBrake.vx = (dx / d) * SLIDE_SPEED;
          winchBrake.vz = (dz / d) * SLIDE_SPEED;
        }
        if (ride && slideId !== activeId && !clear && L.clock - L.lastWrite > 0.08) {
          // Parked: slide it out along the cable (written a few times a second).
          const moved = dragToward(ride.position, other, SLIDE_SPEED * Math.min(0.3, L.clock - L.lastWrite), 3);
          L.lastWrite = L.clock;
          store.updateProgress((p) => ({
            ...p,
            adventure: {
              ...p.adventure,
              fleet: { ...p.adventure.fleet, [slideId]: movedRide(p.adventure.fleet[slideId], moved.x, moved.z) },
            },
          }));
        }
        // Out of the mud, or pulled right up to the tree, rock or ride.
        const arrived =
          !!pos &&
          Math.hypot(other.x - pos.x, other.z - pos.z) <=
            lengthOf(ride?.type ?? "atv") / 2 + (pit?.swamp ? 0.6 : 2);
        if (clear || arrived) {
          L.slide = null;
          L.told = "";
          stowWinch();
          hint("Free and clear! The winch unhooked itself.");
          return;
        }
        // Still holding Winch in: keep it coming until it is clear.
        if (L.slide.left <= 0 && !reelingNow) {
          L.slide = null;
          L.told = "";
          hint("Almost out! Hold Winch in again.");
        }
      } else if (!stuckId && force > 0) {
        const heave = outcome === "tow" ? anchorPull(tier, anchor) : "tow";
        if (heave === "protected") say("protected", TOO_IMPORTANT_HINT);
        if (heave === "down" && reelingNow) {
          // The Super Winch holds still and heaves: the tree creaks, tips
          // and falls (the same falling tree and logs as a crash).
          L.heave += dt;
          if (L.heave >= TREE_PULL_SECONDS) {
            L.heave = 0;
            const placed = placedScenery(anchor.kind, anchor.id, anchor.x, anchor.z);
            if (placed && anchor.kind === "tree") {
              // It falls away from your ride along the cable line, never onto it.
              const pose = ridePose(winchRide!, liveRide);
              const body = tuningOf(winchRide!).chassis;
              toppleTree(
                placed,
                treeFallHeading(
                  placed,
                  { x: pose.x, z: pose.z, halfX: body.width / 2, halfZ: body.length / 2, heading: pose.heading },
                  fallenTreeLength(placed.scale),
                ),
              );
              hint(TREE_DOWN_HINT);
            } else if (placed) {
              breakRock(anchor.id, placed);
              hint(ROCK_DOWN_HINT);
            }
            stowWinch();
            return;
          }
        } else if (outcome === "tow") {
          // The tree (or rock) holds fast: the winch ride rolls over to it.
          const dx = at.x - drum.x,
            dz = at.z - drum.z,
            d = Math.hypot(dx, dz);
          if (d <= 1.6) {
            L.heave = 0;
            stowWinch();
            hint("You winched right up to it! The winch unhooked.");
            return;
          }
          if (activeId === w.rideId) {
            const speed = DRAG_SPEED * Math.min(1, force / capacity);
            winchBrake.vx = (dx / d) * speed;
            winchBrake.vz = (dz / d) * speed;
          }
        } else if (outcome === "drag") {
          const gap =
            anchorRide ? (lengthOf(anchorRide.type) + lengthOf(winchRide!.type)) / 2 + 1 : lengthOf(winchRide!.type) / 2 + 1.2;
          const from = anchorRide ? anchorRide.position : anchorLog!;
          const moved = dragToward(
            from,
            drum,
            DRAG_SPEED * Math.min(1, force / capacity) * Math.min(0.3, L.clock - L.lastWrite),
            gap,
          );
          if (L.clock - L.lastWrite > 0.08 || moved.arrived) {
            L.lastWrite = L.clock;
            store.updateProgress((p) => ({
              ...p,
              adventure: anchorRide
                ? {
                    ...p.adventure,
                    fleet: { ...p.adventure.fleet, [anchor.id]: movedRide(p.adventure.fleet[anchor.id], moved.x, moved.z) },
                  }
                : {
                    ...p.adventure,
                    logs: p.adventure.logs.map((l) => (l.id === anchor.id ? { ...l, x: moved.x, z: moved.z } : l)),
                  },
            }));
          }
          if (moved.arrived) {
            stowWinch();
            hint(anchorRide ? "Pulled it right up to you! The winch unhooked." : "Here's your log! The winch unhooked.");
            return;
          }
        }
      }
    } else {
      winchBrake.rideId = null;
      L.force = 0;
      L.slide = null;
      L.told = "";
      winchLive.drum = w.phase === "holding" ? winchLive.drum : null;
    }

    // ---- The cable and the hook. ----
    const c = cable.current;
    if (c) {
      if (drum && end) {
        // A thicker cable on an upgraded winch.
        const wire = WINCH_TIERS[winchTier(winchRide)].wire;
        const pts = cablePoints(drum, end, tight, SEGMENTS);
        const { m, q, up, dir, mid } = TMP;
        for (let i = 0; i < SEGMENTS; i++) {
          const p0 = pts[i],
            p1 = pts[i + 1];
          dir.set(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
          const len = dir.length() || 0.0001;
          q.setFromUnitVectors(up, dir.normalize());
          mid.set((p0.x + p1.x) / 2, (p0.y + p1.y) / 2, (p0.z + p1.z) / 2);
          m.compose(mid, q, TMP.scale.set(wire, len, wire));
          c.setMatrixAt(i, m);
        }
        c.count = SEGMENTS;
      } else c.count = 0;
      c.instanceMatrix.needsUpdate = true;
    }
    if (hook.current) {
      hook.current.visible = !!end;
      if (end) hook.current.position.set(end.x, end.y - 0.08, end.z);
    }
  });

  return (
    <group name="winch">
      <instancedMesh ref={drums} args={[undefined, undefined, MAX_DRUMS]} frustumCulled={false} castShadow>
        <cylinderGeometry args={[0.075, 0.075, 0.3, 12]} />
        {/* White so each drum's own color (by winch) shows through. */}
        <meshStandardMaterial color="#ffffff" metalness={0.6} roughness={0.45} />
      </instancedMesh>
      <instancedMesh ref={badges} args={[undefined, undefined, MAX_DRUMS]} frustumCulled={false}>
        <octahedronGeometry args={[0.07, 0]} />
        <meshStandardMaterial color="#ffd23a" emissive="#ffb300" emissiveIntensity={1.6} toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={cable} args={[undefined, undefined, SEGMENTS]} frustumCulled={false} castShadow>
        <cylinderGeometry args={[0.014, 0.014, 1, 5]} />
        <meshStandardMaterial color="#a9b0b4" metalness={0.85} roughness={0.35} />
      </instancedMesh>
      <group ref={hook} visible={false}>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <torusGeometry args={[0.06, 0.018, 8, 16, Math.PI * 1.4]} />
          <meshStandardMaterial color="#c43c2c" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.08, 0]}>
          <cylinderGeometry args={[0.02, 0.02, 0.08, 6]} />
          <meshStandardMaterial color="#c43c2c" metalness={0.6} roughness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

export default WinchRuntime;
