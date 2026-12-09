"use client";
import { RvRentals } from "./RvRentals";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BallCollider,
  ConvexHullCollider,
  RigidBody,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { liveShelters, underShelter } from "../lib/rvExtras";
import { LANDMARKS, WONDERLAND } from "../lib/landmarks";
import { mudGrip } from "../lib/parts";
import {
  advanceTrailer,
  mergeActivitiesSnapshot,
  createActivitiesProgress,
  loadOrUnload,
  mowSwath,
  NOZZLE,
  PLAY_LOCATIONS,
  regrowGrass,
  scrapeSnow,
  toggleHitch,
  isHitchEcho,
  trailerBehind,
  withLiveRide,
  YARD_PROPS,
  canClaimToday,
  claimToday,
  plaqueLine,
  seesawTilt,
  shotResult,
  type ActivitiesProgress,
} from "../lib/activities";
import { cutGrassChunk } from "../lib/grass";
import { hitchedMower, mowerCuts, mowerSwitch } from "../lib/mowerSwitch";
import { mowCut } from "../lib/harvestFx";
import { PLAY_TOYS } from "../lib/interactions";
import {
  resetActivitiesSession,
  setYardEffect,
  trailerTransforms,
  trailerSnap,
  useActivitiesSession,
} from "../lib/activitiesSession";
import { tuningFor } from "../lib/vehicles";
import type { FleetVehicle } from "../lib/adventureTypes";
import { YardProp } from "./YardProp";
import { CarWashRuntime } from "./CarWash";
import { SnowField } from "./SnowField";
import { DeepMud } from "./DeepMud";
import { Mudfest } from "./Mudfest";
import { resetStuck, unstick } from "../lib/stuck";
import {
  HILL_HINTS,
  hillWinch,
  hookUp,
  resetHillWinch,
  pressTower,
  winchEnd,
} from "../lib/hillWinch";
import { HILL_HOOK_POST } from "../lib/mudfest";
import { liveTraction, mudLedger, stepMud } from "../lib/mud";
import { nearestWashDistance, resetWash, washLive } from "../lib/carWash";
import { driveSurfaceAt } from "../lib/surface";
import { waterDepthAt } from "../lib/water";
import { JUMP_RAMPS } from "../lib/jumpRamps";

const dist = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);
// The jump ramps' spots live in lib/jumpRamps.ts (so placement tests can see them).
const RAMPS = JUMP_RAMPS;
const WEDGE = new Float32Array([
  -2.5, 0, -5, 2.5, 0, -5, -2.5, 0, 5, 2.5, 0, 5, -2.5, 2.2, 5, 2.5, 2.2, 5,
]);
const REQUEST = (name: string, payload?: string) =>
  useAdventureSession.getState().requestAction(`activity:${name}`, payload);

type GameStore = ReturnType<typeof useFourWheeler3dStore.getState>;
type AdventureSessionState = ReturnType<typeof useAdventureSession.getState>;
/**
 * Every yard toy does one short, forgiving thing when you press E beside it.
 * Nothing here can fail hard: the worst outcome is a friendly "try again".
 */
function playYardToy(
  kind: string,
  spot: { id: string; x: number; z: number },
  store: GameStore,
  s: AdventureSessionState,
) {
  const ground = heightAt(spot.x, spot.z),
    hint = (message: string) => store.setHint(message);
  // Pickings reset with the game day so a kid cannot stand here farming cash.
  const claimDaily = (message: string, reward: number) => {
    const day = store.progress.day,
      claims = useActivitiesSession.getState().claims;
    if (!canClaimToday(claims, spot.id, day))
      return hint("All picked for today. Come back tomorrow!");
    useActivitiesSession.setState({ claims: claimToday(claims, spot.id, day) });
    store.addMoney(reward);
    hint(message);
  };
  if (kind === "trampoline") {
    useActivitiesSession.setState({ impulse: { x: 0, y: 7.4, z: 0 } });
    return hint("BOING! Press again to keep bouncing.");
  }
  if (kind === "hay") {
    useActivitiesSession.setState({ impulse: { x: 0, y: 5, z: 0 } });
    return hint("Poof! Hay everywhere.");
  }
  if (kind === "hoop" || kind === "goal") {
    const shot = shotResult(kind, Math.random());
    setYardEffect(spot.id, "shot", 1.2);
    if (shot.reward) store.addMoney(shot.reward);
    return hint(shot.message);
  }
  if (kind === "seesaw") {
    useActivitiesSession.setState({ seesawRemaining: 4, seesawId: spot.id });
    s.relocate({ x: spot.x - 1.6, y: ground + 1.15, z: spot.z });
    return hint("Weee! Up and down.");
  }
  if (kind === "picnic" || kind === "umbrella") {
    useActivitiesSession.setState({ sitRemaining: 3, sitId: spot.id });
    return hint(
      kind === "picnic" ? "Yum! Picnic time." : "Nice and cool in the shade.",
    );
  }
  if (kind === "castle") {
    s.relocate({ x: spot.x, y: ground + 0.9, z: spot.z });
    useActivitiesSession.setState({ impulse: { x: 0, y: 4.5, z: 0 } });
    return hint("Boing! You are king of the castle!");
  }
  if (kind === "sandbox") {
    const built = useActivitiesSession.getState().sandcastles;
    if (built.includes(spot.id))
      return hint("Your sandcastle is already standing. It looks great!");
    useActivitiesSession.setState({ sandcastles: [...built, spot.id] });
    return hint("Nice sandcastle!");
  }
  if (kind === "campfire") {
    setYardEffect(spot.id, "flare", 5);
    return hint("Toasty! Marshmallow time.");
  }
  if (kind === "bbq") {
    setYardEffect(spot.id, "smoke", 4);
    // A burger off the grill takes the edge off being hungry.
    store.updateProgress((p) => ({ ...p, hunger: Math.max(0, p.hunger - 20) }));
    return hint("Sizzle! Burgers are up.");
  }
  if (kind === "lemonade") {
    if (store.progress.money < 5)
      return hint("Lemonade costs $5. Go earn a little first!");
    store.addMoney(-5);
    return hint("Ahh, ice cold lemonade!");
  }
  if (kind === "fountain") {
    if (store.progress.money < 1)
      return hint("You need $1 to toss in the fountain.");
    store.addMoney(-1);
    setYardEffect(spot.id, "splash", 1.5);
    return hint("Plink! Make a wish.");
  }
  if (kind === "statue") return hint(plaqueLine(Math.random()));
  if (kind === "windmill") {
    setYardEffect(spot.id, "spin", 5);
    return hint("Whirrr! The blades are really flying.");
  }
  if (kind === "scarecrow") {
    setYardEffect(spot.id, "wobble", 1.5);
    return hint("High five! He is all straw, but he tried.");
  }
  if (kind === "garden") return claimDaily("Fresh tomato! +$3", 3);
  if (kind === "pumpkins") return claimDaily("Big orange pumpkin! +$4", 4);
  if (kind === "coop") return claimDaily("Three fresh eggs! +$5", 5);
  if (kind === "treehouse") {
    if (useActivitiesSession.getState().perchId === spot.id) {
      useActivitiesSession.setState({ perchId: null });
      s.relocate({ x: spot.x, y: ground + 0.2, z: spot.z + 4 });
      return hint("Climbed back down.");
    }
    useActivitiesSession.setState({ perchId: spot.id });
    s.relocate({ x: spot.x, y: ground + 2.45, z: spot.z + 1.3 });
    return hint("Up in the treehouse! Press again to climb down.");
  }
  return hint("Nothing happens. Try another toy!");
}
export function useActivitiesRuntime() {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const trailers = useRef(new Map<string, FleetVehicle>()),
    pending = useRef<ActivitiesProgress | null>(null);
  const timer = useRef(0),
    simulation = useRef(0),
    lastHour = useRef(-1),
    toldAboutTallGrass = useRef(false),
    trampolineCooldown = useRef(0),
    mowerSeen = useRef<string | null>(null);
  const liveHeading = useRef(new THREE.Euler());
  const air = useRef({ time: 0, height: 0 });
  const flush = useRef(() => {});
  // When the last hitch happened (performance.now ms), for isHitchEcho.
  const hitchedAt = useRef(-Infinity);
  useEffect(() => {
    const persist = () => {
      if (!pending.current && !trailers.current.size && !mudLedger.size)
        return;
      useFourWheeler3dStore.getState().updateProgress((p) => {
        const fleet = { ...p.adventure.fleet };
        for (const [id, v] of trailers.current)
          if (fleet[id])
            fleet[id] = {
              ...fleet[id],
              position: v.position,
              heading: v.heading,
            };
        for (const [id, amount] of mudLedger.entries())
          if (fleet[id]) fleet[id] = { ...fleet[id], mud: amount };
        let feeders = p.adventure.feeders;
        for (const trailer of trailers.current.values()) {
          const saved = fleet[trailer.id];
          if (!saved?.cornLoad) continue;
          feeders = feeders.map((f) => {
            if (
              dist(f.position, trailer.position) > 8.34 ||
              f.corn >= 18 ||
              saved.cornLoad <= 0
            )
              return f;
            const take = Math.min(18 - f.corn, saved.cornLoad);
            saved.cornLoad -= take;
            return { ...f, corn: f.corn + take };
          });
        }
        return {
          ...p,
          adventure: {
            ...p.adventure,
            fleet,
            feeders,
            activities: pending.current
              ? mergeActivitiesSnapshot(p.adventure.activities, pending.current)
              : p.adventure.activities,
          },
        };
      });
      pending.current = null;
      mudLedger.clear();
    };
    flush.current = persist;
    // The car wash saves the clean ride right away when it finishes.
    mudLedger.setFlusher(persist);
    const unactivity = useActivitiesSession.subscribe((s, p) => {
      if (s.generation !== p.generation) {
        trailers.current.clear();
        mudLedger.clear();
        resetWash();
        resetStuck();
        resetHillWinch();
        pending.current = null;
        timer.current = 0;
        simulation.current = 0;
        lastHour.current = -1;
        trampolineCooldown.current = 0;
        air.current = { time: 0, height: 0 };
      }
    });
    const unstore = useFourWheeler3dStore.subscribe((s, old) => {
      if (
        s.progress.adventure.nextId < old.progress.adventure.nextId ||
        s.hasStarted !== old.hasStarted
      ) {
        resetActivitiesSession();
        return;
      }
      if ((s.isPaused && !old.isPaused) || s.mode !== old.mode) persist();
    });
    const unsub = useAdventureSession.subscribe((s, old) => {
      if (
        !s.action ||
        s.action.id === old.action?.id ||
        !s.action.name.startsWith("activity:")
      )
        return;
      persist();
      const store = useFourWheeler3dStore.getState(),
        a = store.progress.adventure,
        pos = s.playerSnapshot,
        active = a.fleet[a.activeVehicleId ?? ""],
        name = s.action.name.slice(9),
        local = useActivitiesSession.getState();
      const update = (next: typeof a, message: string) => {
        store.updateProgress((p) => ({ ...p, adventure: next }));
        useActivitiesSession.setState({ liveActivities: next.activities });
        store.setHint(message);
      };
      // One tap that arrives twice must not hitch and then unhitch at once.
      if (name === "hitch" && !isHitchEcho(Boolean(active?.hitch), performance.now() - hitchedAt.current)) {
        // Hitch from where the ride really is (the saved spot lags behind).
        const result = toggleHitch(
          withLiveRide(a, store.mode === "vehicle" ? pos : null),
          store.mode === "vehicle" ? a.activeVehicleId : null,
        );
        update(result.adventure, result.message);
        if (!active?.hitch && result.adventure.fleet[active?.id ?? ""]?.hitch)
          hitchedAt.current = performance.now();
        trailers.current.clear();
        trailerTransforms.clear();
      }
      if (name === "load") {
        const result = loadOrUnload(
          a,
          pos,
          ["vehicle", "boat"].includes(store.mode) ? a.activeVehicleId : null,
        );
        update(result.adventure, result.message);
        if (result.exitVehicle) {
          store.setMode("foot");
          s.relocate(
            { x: pos.x + 2.5, y: heightAt(pos.x + 2.5, pos.z), z: pos.z },
            pos.heading,
          );
        }
      }
      if (name === "mower") {
        if (!hitchedMower(a, store.mode))
          return store.setHint("Hitch the mower first.");
        // "on"/"off" from the button says what it showed; a plain toggle otherwise.
        const payload = s.action.payload,
          want = payload === "on" ? true : payload === "off" ? false : !a.activities.mowerOn;
        if (want === a.activities.mowerOn) return;
        mowerSeen.current = hitchedMower(a, store.mode);
        update(
          { ...a, activities: { ...a.activities, mowerOn: want } },
          want
            ? "🌱 Mower on! Drive across the grass to mow it."
            : "🛑 Mower off. You aren't mowing anymore.",
        );
      }
      if (name === "plow") {
        if (a.activities.plowVehicleId !== active?.id)
          return store.setHint("Hitch a snow plow first.");
        update(
          {
            ...a,
            activities: {
              ...a.activities,
              plowDown: !a.activities.plowDown,
              plowLoad: 0,
            },
          },
          a.activities.plowDown ? "Plow raised. Snow dumped." : "Plow lowered.",
        );
      }
      if (name === "nozzle") {
        if (local.nozzle) {
          useActivitiesSession.setState({ nozzle: false, spraying: false });
          return;
        }
        if (store.mode !== "foot" || dist(pos, NOZZLE) > 6.12)
          return store.setHint("Walk beside the car wash to pick up the hose.");
        useActivitiesSession.setState({ nozzle: true });
        s.openPanel(null);
        store.setHint("Hose ready. Hold Spray to wash nearby vehicles.");
      }
      if (name === "spray-start" && local.nozzle)
        useActivitiesSession.setState({ spraying: true });
      if (name === "spray-stop")
        useActivitiesSession.setState({ spraying: false });
      if (name === "wash") {
        if (!active || store.mode !== "vehicle")
          return store.setHint("🫧 Drive your ride into the car wash.");
        if (nearestWashDistance(pos.x, pos.z) > 12)
          return store.setHint("🫧 Drive to the car wash first.");
        // The wash runtime (components/CarWash.tsx) runs the real cycle.
        washLive.request = true;
      }
      if (name === "hill-winch") {
        // Mudfest's hill winch (lib/hillWinch.ts): hook on at the bottom
        // post, or send the hook back down from the tower on top.
        const end = winchEnd(s.action.payload ?? "");
        if (end && end !== "post") {
          // The tower on top: Drop to the end, Attach, then Winch up.
          const said = pressTower(
            end,
            a.fleet,
            a.activeVehicleId,
            store.mode === "vehicle" ? a.activeVehicleId : null,
          );
          if (said) store.setHint(said);
          return;
        }
        if (store.mode !== "vehicle" || !active)
          return store.setHint(HILL_HINTS.needRide);
        if (dist(pos, HILL_HOOK_POST) > 12)
          return store.setHint(HILL_HINTS.hookSent);
        // A ride bogged in the mud at the bottom comes free on the cable.
        unstick(active.id);
        hookUp(active.id);
        store.setHint(HILL_HINTS.hooked);
      }
      if (name === "fill") {
        if (active?.type !== "firetruck" || dist(pos, LANDMARKS.hydrant) > 9.73)
          return store.setHint(
            "Bring the fire truck to the hydrant by the dock.",
          );
        update({ ...a, fireWater: 100 }, "Water tank filled.");
      }
      if (name === "fire-spray") {
        if (active?.type !== "firetruck") return;
        if (a.fireWater < 3)
          return store.setHint(
            "The water tank is empty. Refill at the dock hydrant.",
          );
        const tip = {
          x: pos.x + Math.sin(pos.heading) * 5,
          z: pos.z + Math.cos(pos.heading) * 5,
        };
        const fleet = Object.fromEntries(
          Object.entries(a.fleet).map(([id, v]) => [
            id,
            v.parked && dist(v.position, tip) < 3.06
              ? { ...v, mud: Math.max(0, v.mud - 0.05) }
              : v,
          ]),
        );
        update({ ...a, fleet, fireWater: a.fireWater - 3 }, "Water sprayed.");
        useActivitiesSession.setState({ sprayBurst: 0.8 });
      }
      if (name === "ladder" && active?.type === "firetruck")
        update(
          { ...a, ladderRaised: !a.ladderRaised },
          a.ladderRaised ? "Ladder lowered." : "Ladder raised.",
        );
      if (name === "slide" || name === "swing") {
        const kind = name === "slide" ? "slide" : "swings",
          spot =
            PLAY_LOCATIONS.find(
              (p) => p.id === s.action?.payload && p.kind === kind,
            ) ??
            PLAY_LOCATIONS.filter((p) => p.kind === kind).sort(
              (a, b) => dist(a, pos) - dist(b, pos),
            )[0];
        if (
          store.mode !== "foot" ||
          !spot ||
          dist(pos, spot) > (name === "slide" ? 9.45 : 8.9)
        )
          return store.setHint(`Walk closer to the ${kind}.`);
        s.openPanel(null);
        if (name === "slide") {
          s.relocate({
            x: spot.x,
            y: heightAt(spot.x, spot.z) + 2.8,
            z: spot.z - 1.8,
          });
          useActivitiesSession.setState({ impulse: { x: 0, y: 0, z: 14 } });
          store.setHint("Whoosh!");
        } else {
          useActivitiesSession.setState({
            swingRemaining: 6,
            swingId: spot.id,
          });
          s.relocate({
            x: spot.x,
            y: heightAt(spot.x, spot.z) + 0.6,
            z: spot.z,
          });
          store.setHint("Swinging! You will hop off in six seconds.");
        }
      }
      if (name.startsWith("toy-")) {
        const kind = name.slice(4),
          toy = PLAY_TOYS[kind];
        const spot =
          PLAY_LOCATIONS.find(
            (p) => p.id === s.action?.payload && p.kind === kind,
          ) ??
          PLAY_LOCATIONS.filter((p) => p.kind === kind).sort(
            (l, r) => dist(l, pos) - dist(r, pos),
          )[0];
        if (
          store.mode !== "foot" ||
          !toy ||
          !spot ||
          dist(pos, spot) > toy.range
        )
          return store.setHint("Walk closer to play with this.");
        s.openPanel(null);
        playYardToy(kind, spot, store, s);
      }
    });
    const key = (e: KeyboardEvent) => {
      if (
        e.code !== "KeyT" ||
        e.repeat ||
        // Text boxes keep every key; a focused button keeps only Enter and
        // Space. T still hitches right after tapping a HUD button.
        keyBelongsToTarget(e)
      )
        return;
      if (
        useAdventureSession.getState().panel ||
        useFourWheeler3dStore.getState().isPaused
      )
        return;
      e.preventDefault();
      REQUEST("hitch");
    };
    window.addEventListener("keydown", key);
    const hidden = () => {
      if (document.hidden) {
        useActivitiesSession.setState({ spraying: false });
        persist();
      }
    };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      unsub();
      unstore();
      unactivity();
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", hidden);
      persist();
      mudLedger.setFlusher(null);
      resetActivitiesSession();
    };
  }, []);
  useFrame((_, raw) => {
    const store = useFourWheeler3dStore.getState(),
      s = useAdventureSession.getState();
    if (store.isPaused || !store.hasStarted || s.panel) return;
    const dt = Math.min(raw, 0.1),
      a = store.progress.adventure,
      local = useActivitiesSession.getState();
    liveHeading.current.setFromQuaternion(playerQuat.current, "YXZ");
    const heading = liveHeading.current.y,
      pos = playerPos.current,
      speed = playerSpeedRef.current,
      active = a.fleet[a.activeVehicleId ?? ""];
    if (active && store.mode === "vehicle") {
      const tuning = tuningFor(active.type),
        clearance =
          tuning.chassis.height / 2 +
          tuning.wheelRadius +
          tuning.suspension.restLength;
      const above = pos.y - heightAt(pos.x, pos.z) - clearance;
      if (above > 0.6 && Math.abs(speed) > 1) {
        air.current.time += dt;
        air.current.height = Math.max(air.current.height, above);
      } else if (above < 0.35 && air.current.time > 0.15) {
        const points = Math.round(
          air.current.time * 100 + air.current.height * 10,
        );
        store.updateProgress((p) => ({
          ...p,
          airPoints: p.airPoints + points,
        }));
        store.setHint(`Clean landing! +${points} air points.`);
        air.current = { time: 0, height: 0 };
      }
    } else air.current = { time: 0, height: 0 };
    if (local.swingRemaining > 0) {
      const remaining = Math.max(0, local.swingRemaining - dt);
      useActivitiesSession.setState({ swingRemaining: remaining });
      const spot = PLAY_LOCATIONS.find((p) => p.id === local.swingId);
      if (spot) {
        const angle = Math.sin((6 - remaining) * 3) * 0.65;
        const y = heightAt(spot.x, spot.z) + 3 - Math.cos(angle) * 2.4;
        s.relocate({
          x: spot.x,
          y: y - 0.4,
          z: spot.z - Math.sin(angle) * 2.4,
        });
      }
      if (!remaining) {
        useActivitiesSession.setState({ swingId: null });
        store.setHint("That was fun! Back on your feet.");
      }
    }
    if (local.seesawRemaining > 0) {
      const remaining = Math.max(0, local.seesawRemaining - dt);
      useActivitiesSession.setState({ seesawRemaining: remaining });
      const spot = PLAY_LOCATIONS.find((p) => p.id === local.seesawId);
      if (spot)
        s.relocate({
          x: spot.x - 1.6,
          y: heightAt(spot.x, spot.z) + 1.15 - seesawTilt(remaining) * 1.6,
          z: spot.z,
        });
      if (!remaining) {
        useActivitiesSession.setState({ seesawId: null });
        store.setHint("Weee! Time to hop off.");
      }
    }
    if (local.sitRemaining > 0) {
      const remaining = Math.max(0, local.sitRemaining - dt);
      useActivitiesSession.setState({ sitRemaining: remaining });
      const spot = PLAY_LOCATIONS.find((p) => p.id === local.sitId);
      if (spot) {
        const bench =
          spot.kind === "picnic"
            ? { x: 0, y: 0.62, z: 0.95 }
            : { x: 1.2, y: 0.1, z: 0 };
        s.relocate({
          x: spot.x + bench.x,
          y: heightAt(spot.x, spot.z) + bench.y,
          z: spot.z + bench.z,
        });
      }
      if (!remaining) {
        useActivitiesSession.setState({ sitId: null });
        store.setHint("Back on your feet.");
      }
    }
    if (local.perchId) {
      // Walking or falling off the treehouse deck ends the climb on its own.
      const spot = PLAY_LOCATIONS.find((p) => p.id === local.perchId);
      if (
        !spot ||
        dist(pos, spot) > 6 ||
        pos.y < heightAt(spot.x, spot.z) + 1.2
      )
        useActivitiesSession.setState({ perchId: null });
    }
    trampolineCooldown.current = Math.max(0, trampolineCooldown.current - dt);
    const tramp = YARD_PROPS.find((p) => p.kind === "trampoline")!;
    if (
      store.mode === "foot" &&
      dist(pos, tramp) < 1.6 &&
      pos.y < heightAt(tramp.x, tramp.z) + 2.1 &&
      !trampolineCooldown.current
    ) {
      useActivitiesSession.setState({ impulse: { x: 0, y: 6.3, z: 0 } });
      trampolineCooldown.current = 1.1;
      store.setHint("BOING!");
    }
    if (local.nozzle && (store.mode !== "foot" || dist(pos, NOZZLE) > 14.45)) {
      useActivitiesSession.setState({ nozzle: false, spraying: false });
      store.setHint("The hose reached its limit and returned to the wall.");
    }
    if (local.sprayBurst > 0)
      useActivitiesSession.setState({
        sprayBurst: Math.max(0, local.sprayBurst - dt),
      });
    if (active?.hitch && store.mode === "vehicle") {
      const source =
        trailers.current.get(active.hitch) ?? a.fleet[active.hitch];
      if (source) {
        const car = {
            ...active,
            heading,
            position: { x: pos.x, y: pos.y, z: pos.z },
          },
          // Just righted: lined up behind the hitch at once (lib/activitiesSession.ts).
          next = trailerSnap.pending
            ? trailerBehind(car, source, heading)
            : advanceTrailer(car, source, dt);
        trailerSnap.pending = false;
        next.position.y = heightAt(next.position.x, next.position.z) + 0.6;
        trailers.current.set(next.id, next);
        trailerTransforms.set(next.id, {
          position: next.position,
          heading: next.heading,
        });
      }
    }
    timer.current += dt;
    simulation.current += dt;
    if (simulation.current < 0.2) return;
    const step = simulation.current;
    simulation.current = 0;
    let act = pending.current ?? a.activities ?? createActivitiesProgress(),
      changed = false;
    // The mower starts off when hitched and turns off when unhitched or you hop off.
    const mowerNow = hitchedMower(a, store.mode);
    const mowerOn = mowerSwitch(mowerSeen.current, mowerNow, act.mowerOn);
    mowerSeen.current = mowerNow;
    if (mowerOn !== act.mowerOn) {
      act = { ...act, mowerOn };
      changed = true;
    }
    const hour = (store.progress.day - 1) * 24 + store.clock;
    if (Math.floor(hour) !== lastHour.current) {
      lastHour.current = Math.floor(hour);
      const regrown = regrowGrass(act.cutGrass, hour);
      if (Object.keys(regrown).length !== Object.keys(act.cutGrass).length) {
        act = { ...act, cutGrass: regrown };
        changed = true;
      }
    }
    // Mud builds up from what the tires are on (lib/mud.ts). The car wash
    // owns the mud while it runs, so nothing piles back on mid-wash.
    const washing = washLive.state.phase === "washing";
    if (active && store.mode === "vehicle") {
      // Parked under an RV awning, the rain doesn't wash the ride (lib/rvExtras.ts).
      const weather =
        store.progress.weather === "rainy" &&
        underShelter(liveShelters(store.progress.adventure.fleet, heightAt), pos.x, heightAt(pos.x, pos.z) + 0.5, pos.z)
          ? "sunny"
          : store.progress.weather;
      if (!washing) {
        const now = mudLedger.get(active.id) ?? active.mud;
        const amount = stepMud(now, {
          dt: step,
          speed,
          surface: driveSurfaceAt(pos.x, pos.z),
          wheelspin: liveTraction.wheelspin,
          waterDepth: waterDepthAt(pos.x, pos.z),
          weather,
          // Mud tires sling the goo off, so it cakes on at half speed.
          cake: mudGrip(active),
        });
        mudLedger.set(active.id, amount, active.mud);
      }
      const trailer = active.hitch ? trailers.current.get(active.hitch) : null;
      if (trailer) {
        if (!washing) {
          const now = mudLedger.get(trailer.id) ?? trailer.mud;
          const dirt = stepMud(now, {
            dt: step,
            speed,
            surface: driveSurfaceAt(trailer.position.x, trailer.position.z),
            waterDepth: waterDepthAt(trailer.position.x, trailer.position.z),
            weather,
          });
          mudLedger.set(trailer.id, dirt, trailer.mud);
        }
        if (trailer.id === mowerNow && mowerCuts(mowerNow, act.mowerOn, speed)) {
          act = { ...act, cutGrass: mowSwath(act.cutGrass, trailer, hour) };
          // A grass windrow behind the deck, FS25 style (lib/harvestFx.ts).
          mowCut(trailer.position.x, trailer.position.z, trailer.heading);
          changed = true;
          // The tall grass is per chunk, so this only writes once a chunk a day.
          const live = useFourWheeler3dStore.getState();
          const mowed = cutGrassChunk(
            live.progress.adventure.grassCutDay,
            trailer.position.x,
            trailer.position.z,
            live.progress.day,
          );
          if (mowed !== live.progress.adventure.grassCutDay) {
            live.updateProgress((p) => ({
              ...p,
              adventure: { ...p.adventure, grassCutDay: mowed },
            }));
            if (!toldAboutTallGrass.current) {
              toldAboutTallGrass.current = true;
              live.setHint(
                "You cut the tall grass! It grows back a little every day.",
              );
            }
          }
        }
      }
      if (
        act.plowVehicleId === active.id &&
        act.plowDown &&
        Math.abs(speed) > 1.5 &&
        store.snowLevel > 0.12
      ) {
        const old = act.plowLoad;
        act = scrapeSnow(act, pos, heading, step, store.snowLevel);
        changed = true;
        if (old <= 4.6 && act.plowLoad > 4.6)
          store.setHint(
            "Your plow is buried. Raise it to dump the snow and drive again.",
          );
      }
    }
    // The hose rinses whatever it points at (components/CarWash.tsx).
    if (store.progress.weather !== "snowy" && act.snowPiles.length) {
      act = {
        ...act,
        snowPiles: act.snowPiles
          .map((p) => ({ ...p, size: p.size - step * 0.056 }))
          .filter((p) => p.size > 0.22),
      };
      changed = true;
    }
    if (changed) {
      pending.current = act;
      useActivitiesSession.setState({ liveActivities: act });
    }
    if (timer.current >= 5) {
      timer.current = 0;
      flush.current();
    }
  });
}

function JumpRamp({
  x,
  z,
  heading,
}: {
  x: number;
  z: number;
  heading: number;
}) {
  const h = heightAt(x, z);
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[x, h - 0.08, z]}
      rotation={[0, heading, 0]}
    >
      <ConvexHullCollider args={[WEDGE]} />
      <mesh
        position={[0, 1.1, 0]}
        rotation={[-Math.atan2(2.2, 10), 0, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[5, 0.16, 10.24]} />
        <meshStandardMaterial color="#716c59" roughness={0.95} />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[s * 2.42, 1.2, 0]}
          rotation={[-Math.atan2(2.2, 10), 0, 0]}
        >
          <boxGeometry args={[0.08, 0.08, 10.24]} />
          <meshStandardMaterial color="#c6ae65" />
        </mesh>
      ))}
    </RigidBody>
  );
}
function PlayBall({ kind }: { kind: "goal" | "hoop" }) {
  const spot = YARD_PROPS.find((p) => p.kind === kind)!,
    body = useRef<RapierRigidBody>(null),
    cooldown = useRef(0),
    armed = useRef(false),
    { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const y = heightAt(spot.x, spot.z),
    home = { x: spot.x, y: y + 0.3, z: spot.z + 4 };
  useFrame((_, raw) => {
    const b = body.current,
      store = useFourWheeler3dStore.getState();
    if (!b || store.isPaused || useAdventureSession.getState().panel) return;
    cooldown.current = Math.max(0, cooldown.current - Math.min(raw, 0.1));
    const p = b.translation();
    if (
      store.mode === "foot" &&
      dist(p, playerPos.current) < 1 &&
      !cooldown.current
    ) {
      const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(
          playerQuat.current,
        ),
        speed = 8 + Math.abs(playerSpeedRef.current) * 1.5;
      b.setLinvel(
        {
          x: direction.x * speed,
          y: kind === "hoop" ? 7 : 2,
          z: direction.z * speed,
        },
        true,
      );
      cooldown.current = 0.8;
      armed.current = true;
    }
    const scored =
      kind === "goal"
        ? Math.abs(p.x - spot.x) < 2 &&
          Math.abs(p.z - spot.z) < 0.5 &&
          p.y < y + 2.1
        : Math.hypot(p.x - spot.x, p.z - spot.z) < 0.55 &&
          Math.abs(p.y - y - 3) < 0.3;
    if (scored && armed.current) {
      store.updateProgress((v) => ({
        ...v,
        money: v.money + 100,
        totalEarned: v.totalEarned + 100,
        adventure: {
          ...v.adventure,
          activities: {
            ...v.adventure.activities,
            goals: v.adventure.activities.goals + 1,
          },
        },
      }));
      store.setHint("Goal! You earned $100.");
    }
    if (scored || dist(p, home) > 44.45 || p.y < y - 10) {
      b.setTranslation(home, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      cooldown.current = 1;
      armed.current = false;
    }
  });
  return (
    <RigidBody
      ref={body}
      colliders={false}
      position={[home.x, home.y, home.z]}
      mass={0.5}
      restitution={0.65}
      linearDamping={0.45}
      angularDamping={0.4}
      ccd
    >
      <BallCollider args={[0.24]} />
      <mesh castShadow>
        <sphereGeometry args={[0.24, 16, 12]} />
        <meshStandardMaterial
          color={kind === "goal" ? "#e3dfca" : "#be692b"}
          roughness={0.8}
        />
      </mesh>
    </RigidBody>
  );
}
/**
 * The hose stream (and the fire truck's burst): a steady arc of water out of
 * the nozzle in the kid's hand that fans out, falls under gravity and breaks
 * into spray where it lands.
 */
const STREAM = 96;
function WaterSpray() {
  const ref = useRef<THREE.InstancedMesh>(null),
    { playerPos, playerQuat } = useGameContext(),
    dummy = useMemo(() => new THREE.Object3D(), []),
    euler = useMemo(() => new THREE.Euler(), []);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const s = useActivitiesSession.getState();
    const on = s.spraying || s.sprayBurst > 0;
    m.visible = on;
    if (!on) return;
    const heading = euler.setFromQuaternion(playerQuat.current, "YXZ").y,
      fx = Math.sin(heading),
      fz = Math.cos(heading),
      // The nozzle sits in the right hand, a little ahead of the body.
      ox = playerPos.current.x + fx * 0.6 - fz * 0.35,
      oy = playerPos.current.y + 0.15,
      oz = playerPos.current.z + fz * 0.6 + fx * 0.35,
      ground = heightAt(ox, oz);
    for (let i = 0; i < STREAM; i++) {
      const seed = Math.sin(i * 91.7) * 0.5 + 0.5;
      const t = ((clock.elapsedTime * 2.2 + i / STREAM) % 1) * 0.75;
      // About 9 m/s out of the nozzle, angled a little up, then gravity.
      const spread = t * t * 1.6,
        side = Math.sin(i * 7.3) * spread,
        lift = Math.cos(i * 5.1) * spread * 0.5;
      const d = t * 9;
      let y = oy + t * 1.6 - 4.9 * t * t + lift;
      const x = ox + fx * d + -fz * side,
        z = oz + fz * d + fx * side;
      // Landed drops burst into a low splash instead of sinking in.
      const landed = y < ground + 0.05;
      if (landed) y = ground + 0.05 + seed * 0.25;
      dummy.position.set(x, y, z);
      dummy.lookAt(x + fx * 9, y + 1.6 - 9.8 * t, z + fz * 9);
      const size = landed ? 0.05 + seed * 0.05 : 0.025 + t * 0.05;
      dummy.scale.set(size, size, landed ? size : size * (3.5 - t * 2));
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={ref}
      args={[undefined, undefined, STREAM]}
      frustumCulled={false}
    >
      <sphereGeometry args={[1, 6, 4]} />
      <meshStandardMaterial
        color="#d8eef6"
        transparent
        opacity={0.6}
        roughness={0.05}
      />
    </instancedMesh>
  );
}
export function Activities() {
  useActivitiesRuntime();
  const { playerPos } = useGameContext();
  const [cell, setCell] = useState({ x: -400, z: 0 });
  const next = useRef(0);
  useFrame((_, dt) => {
    next.current += dt;
    if (next.current > 0.5) {
      next.current = 0;
      if (dist(cell, playerPos.current) > 45)
        setCell({ x: playerPos.current.x, z: playerPos.current.z });
    }
  });
  const ramps = useMemo(() => RAMPS.filter((p) => dist(p, cell) < 190), [cell]);
  const debris = useActivitiesSession((s) => s.debris);
  const saved = useFourWheeler3dStore((s) => s.progress.adventure.activities),
    live = useActivitiesSession((s) => s.liveActivities),
    act = live ?? saved;
  return (
    <group name="outdoor-activities">
      {ramps.map((p, i) => (
        <JumpRamp key={`${p.x}:${i}`} {...p} />
      ))}
      {PLAY_LOCATIONS.map((p) => (
        <YardProp key={p.id} prop={p} />
      ))}
      <PlayBall kind="goal" />
      <PlayBall kind="hoop" />
      {/* The mud pits are painted into the ground itself by the terrain
          shader (components/terrainMaterial.ts): soaked soil, ruts and
          puddles that reflect the sky. */}
      {act?.snowPiles
        .filter((p) => dist(p, cell) < 180)
        .map((p, i) => (
          <mesh
            key={i}
            position={[p.x, heightAt(p.x, p.z), p.z]}
            scale={[p.size, p.size * 0.55, p.size]}
          >
            <sphereGeometry args={[1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#e0e8e4" roughness={1} />
          </mesh>
        ))}
      <SnowField />
      <DeepMud />
      <Mudfest />
      {/* RV Town rentals go back when their days run out (lib/rvTown.ts). */}
      <RvRentals />
      <WaterSpray />
      <CarWashRuntime />
      <GrassClippings />
      <EquipmentVisual />
      <WashNozzle />
      <Snowman />
      {debris.map((d) => (
        <DebrisBurst key={d.id} at={d} />
      ))}
    </group>
  );
}

function EquipmentVisual() {
  const group = useRef<THREE.Group>(null),
    blade = useRef<THREE.Mesh>(null),
    ladder = useRef<THREE.Group>(null),
    held = useRef<THREE.Mesh>(null),
    { playerPos, playerQuat } = useGameContext();
  useFrame(() => {
    if (!group.current || !blade.current || !ladder.current) return;
    const store = useFourWheeler3dStore.getState(),
      a = store.progress.adventure,
      act = useActivitiesSession.getState().liveActivities ?? a.activities,
      car = a.fleet[a.activeVehicleId ?? ""];
    group.current.position.copy(playerPos.current);
    group.current.quaternion.copy(playerQuat.current);
    group.current.visible =
      store.mode === "vehicle" || useActivitiesSession.getState().nozzle;
    if (held.current)
      held.current.visible = useActivitiesSession.getState().nozzle;
    blade.current.visible = Boolean(
      store.mode === "vehicle" && car && act.plowVehicleId === car.id,
    );
    if (car) {
      blade.current.position.set(
        0,
        act.plowDown ? -0.45 : 0.15,
        tuningFor(car.type).chassis.length / 2 + 0.7,
      );
      blade.current.scale.x = tuningFor(car.type).chassis.width + 0.5;
    }
    ladder.current.visible = car?.type === "firetruck" && a.ladderRaised;
  });
  return (
    <group ref={group}>
      <mesh
        ref={held}
        position={[0.35, 0.1, 0.5]}
        rotation={[Math.PI / 2, 0, 0]}
      >
        <cylinderGeometry args={[0.04, 0.04, 0.35, 10]} />
        <meshStandardMaterial color="#bcc0b8" metalness={0.8} />
      </mesh>
      <mesh ref={blade} rotation={[0.2, 0, 0]} castShadow>
        <boxGeometry args={[1, 0.85, 0.15]} />
        <meshStandardMaterial color="#c8a443" metalness={0.5} roughness={0.5} />
      </mesh>
      <group ref={ladder} position={[0, 2, 0]} rotation={[-0.65, 0, 0]}>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.55, 0, 2.5]}>
            <boxGeometry args={[0.08, 0.09, 6]} />
            <meshStandardMaterial color="#b4b9b4" metalness={0.8} />
          </mesh>
        ))}
        {Array.from({ length: 16 }, (_, i) => (
          <mesh key={i} position={[0, 0, -0.3 + i * 0.37]}>
            <boxGeometry args={[1.1, 0.06, 0.05]} />
            <meshStandardMaterial color="#a0aaa6" metalness={0.75} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
function DebrisBurst({
  at,
}: {
  at: { x: number; y: number; z: number; kind: string };
}) {
  const group = useRef<THREE.Group>(null),
    age = useRef(0);
  useFrame((_, dt) => {
    if (!group.current || age.current > 2) return;
    if (useFourWheeler3dStore.getState().isPaused) return;
    age.current += Math.min(dt, 0.1);
    group.current.visible = age.current < 2;
    group.current.children.forEach((p, i) => {
      const a = i * 2.399;
      p.position.set(
        Math.sin(a) * age.current * 2,
        Math.max(0.08, 1 + age.current * 2 - age.current * age.current * 3),
        Math.cos(a) * age.current * 2,
      );
      p.rotation.set(age.current * (i + 1), age.current, 0);
    });
  });
  return (
    <group ref={group} position={[at.x, at.y, at.z]}>
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} castShadow>
          <boxGeometry
            args={at.kind === "tree" ? [0.13, 0.7, 0.14] : [0.25, 0.2, 0.3]}
          />
          <meshStandardMaterial
            color={at.kind === "tree" ? "#6d614b" : "#6d7168"}
          />
        </mesh>
      ))}
    </group>
  );
}

function WashNozzle() {
  const y = heightAt(NOZZLE.x, NOZZLE.z);
  return (
    <group position={[NOZZLE.x, y + 1.3, NOZZLE.z]}>
      {[0, 0.08, 0.16].map((z) => (
        <mesh key={z} position={[0, 0, z]}>
          <torusGeometry args={[0.35, 0.035, 8, 24]} />
          <meshStandardMaterial color="#313e39" roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0.36, -0.15, 0.13]} rotation={[0, 0, 0.45]}>
        <cylinderGeometry args={[0.045, 0.045, 0.42, 10]} />
        <meshStandardMaterial color="#b2b9b4" metalness={0.8} />
      </mesh>
    </group>
  );
}
function Snowman() {
  const x = WONDERLAND.x,
    z = WONDERLAND.z - 5,
    y = heightAt(x, z);
  return (
    <group position={[x, y, z]}>
      {[
        [0.55, 0.55],
        [1.28, 0.4],
        [1.86, 0.29],
      ].map(([h, r]) => (
        <mesh key={h} position={[0, h, 0]} castShadow>
          <sphereGeometry args={[r, 20, 16]} />
          <meshStandardMaterial color="#e0e8e2" roughness={1} />
        </mesh>
      ))}
      <mesh position={[0, 1.87, 0.36]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.055, 0.24, 12]} />
        <meshStandardMaterial color="#b77a3e" />
      </mesh>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 0.1, 1.95, 0.255]}>
          <sphereGeometry args={[0.027, 8, 6]} />
          <meshStandardMaterial color="#313631" />
        </mesh>
      ))}
    </group>
  );
}

function GrassClippings() {
  const mesh = useRef<THREE.InstancedMesh>(null),
    { playerSpeedRef } = useGameContext(),
    dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const store = useFourWheeler3dStore.getState(),
      a = store.progress.adventure,
      car = a.fleet[a.activeVehicleId ?? ""],
      act = useActivitiesSession.getState().liveActivities ?? a.activities,
      trailer = car?.hitch ? a.fleet[car.hitch] : null,
      at = trailer ? trailerTransforms.get(trailer.id)?.position : undefined;
    m.visible = Boolean(
      at &&
      trailer &&
      hitchedMower(a, store.mode) === trailer.id &&
      act.mowerOn &&
      Math.abs(playerSpeedRef.current) > 0.3 &&
      !store.isPaused,
    );
    if (!m.visible || !at) return;
    for (let i = 0; i < 24; i++) {
      const t = (clock.elapsedTime * 2 + i / 24) % 1;
      dummy.position.set(
        at.x + Math.sin(i * 2.4) * (1 + t * 2),
        at.y + 0.1 + t * 2 - t * t * 2,
        at.z + Math.cos(i * 2.4) * t * 2,
      );
      dummy.rotation.set(t * 5, i, t * 7);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, 24]}
      frustumCulled={false}
    >
      <boxGeometry args={[0.04, 0.015, 0.18]} />
      <meshStandardMaterial color="#597944" roughness={1} />
    </instancedMesh>
  );
}
