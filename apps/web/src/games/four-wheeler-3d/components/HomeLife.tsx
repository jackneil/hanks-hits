"use client";
import { MILKING_HINT, canStopMilking, milkStep } from "../lib/milking";
import { isMotorhome, rvRoomKind } from "../lib/rvTownData";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";
import { LANDMARKS } from "../lib/landmarks";
import { DESTINATIONS, distanceTo } from "../lib/destinations";
import {
  DOG_EAT_MS,
  EAT_MS,
  eatMeal,
  pickHorseToRide,
  pickHorseToSaddle,
  adoptDog,
  ADOPT_DOG_PRICE,
  dogStarves,
  saddleHorse,
  starvedBy,
} from "../lib/life";
import { heightAt } from "../lib/terrain";
import * as THREE from "three";
import { VehicleModel } from "./models";
import { WheelModel, treadFor, rimColorFor } from "./models/WheelModel";
import {
  liftedTuning,
  parkedPose,
  tuningFor,
  wheelRadiusAt,
} from "../lib/vehicles";
import { liftProfile } from "../lib/parts";
import { homeInterior } from "./architecture/interiors";
import { YachtInterior } from "./YachtInterior";
import { RV_STATIONS, rvInteriorSlideParts, rvSlideColliders, rvStationShift, SLIDE_SIDE, INTERIOR_SLIDE_SPANS } from "./models/rvInterior";
import { ease, rigOf, rigProgress, rvExtrasSpec, type InteriorSlide } from "../lib/rvExtras";
import type { RapierRigidBody } from "@react-three/rapier";
import { PartMeshes } from "./models/vehicleParts";
import { materialFor, SURFACES } from "./architecture/materials";
import { projectUV } from "./architecture/kit";
import { wornPaint } from "../lib/condition";

import { boardVehicle, parkActive, saveRiderPosition } from "./AdventureRuntime";
import { JetCabin } from "./JetCabin";
import { cabinForKind, cabinStationAt, canSleepAboard, nearbyJetDoor } from "../lib/jetCabins";
import {
  nearbyCamper,
  positionXYZ,
  usesFootController,
} from "../lib/rideTransitions";
import { nearestCow, liveHorses, flushFarmPoses } from "../lib/farmRuntime";

export const INTERIOR_Y = 2000;
export const INTERIOR_EXIT = {
  id: "home:exit",
  label: "Go outside",
  kind: "interior",
  icon: "⌂",
  distance: 0,
  ready: true,
} as const;
const stations = [
  { id: "home:exit", label: "Go outside", x: -4, z: 5 },
  { id: "home:eat", label: "Eat a meal · $100", x: -3, z: -3 },
  { id: "home:rest", label: "Choose wake-up time", x: 4, z: -3 },
  { id: "home:closet", label: "Change your clothes", x: 4, z: 3 },
];
/** True when a walker indoors has dropped below the room's floor. */
export function fellOutOfRoom(y: number): boolean {
  return y < INTERIOR_Y - 3;
}
export function interiorInteraction(
  kind: string,
  position: { x: number; z: number },
  /** RV stations that moved out with a slide: station id to x offset (rvInterior.ts rvStationShift). */
  shift: Record<string, number> = {},
) {
  // A jet cabin (lib/jetCabins.ts): its own stations, the nearest within reach.
  if (cabinForKind(kind)) {
    const station = cabinStationAt(kind, position);
    return station && station.id !== INTERIOR_EXIT.id
      ? { id: station.id, label: station.label, kind: "interior", icon: "⌂", distance: 0, ready: true }
      : { ...INTERIOR_EXIT };
  }
  // The RV coach is narrow, so its stations sit closer and need a closer walk.
  const rv = kind === "rv" || kind === "camper";
  // The nearest station wins (the RV's stations sit close together), and the
  // RV reach is a little wider so a kid who presses E a step early still eats
  // instead of being sent outside. Elsewhere in a room, E still means outside.
  const reach = rv ? 1.25 : 2;
  const nearest = (
    kind === "garage" || kind === "trophy" ? [] : rv ? RV_STATIONS : stations
  )
    .map((v) => ({ v, d: Math.hypot(position.x - v.x - (shift[v.id] ?? 0), position.z - v.z) }))
    .filter(({ d }) => d < reach)
    .sort((a, b) => a.d - b.d)[0]?.v;
  const point = nearest && nearest.id !== INTERIOR_EXIT.id ? nearest : undefined;
  return point
    ? {
        id: point.id,
        label: point.label,
        kind: "interior",
        icon: "⌂",
        distance: 0,
        ready: true,
      }
    : { ...INTERIOR_EXIT };
}
export function enterInterior(id: string, kind: string, rooms = 1) {
  const s = useAdventureSession.getState(),
    store = useFourWheeler3dStore.getState();
  if (["vehicle", "boat", "aircraft"].includes(store.mode)) parkActive();
  if (
    (kind === "rv" || kind === "yacht") &&
    store.progress.adventure.fleet[id]
  ) {
    const craft = store.progress.adventure.fleet[id];
    store.updateProgress((p) => ({
      ...p,
      currentVehicle: craft.type,
      paint: craft.paint,
      adventure: { ...p.adventure, activeVehicleId: id },
    }));
  }
  useAdventureSession.setState({
    interior: {
      id,
      kind,
      rooms,
      returnPosition: positionXYZ(s.playerSnapshot),
    },
    interaction: { ...INTERIOR_EXIT },
    scope: false,
    mountId: null,
    milking: null,
  });
  s.openPanel(null);
  const spot = roomSpawn(kind);
  s.relocate({ x: spot.x, y: INTERIOR_Y + 0.1, z: spot.z }, spot.heading);
  store.setMode("interior");
  store.setHint(
    isCoarsePointer()
      ? "You’re inside. Tap Use or Go outside to leave."
      : "You’re inside. Press E or Go outside to leave.",
  );
  saveRiderPosition();
}
/** Where you appear in a room: by a jet's door, else the middle. */
function roomSpawn(kind: string) {
  const cabin = cabinForKind(kind);
  return cabin ? cabin.spawn : { x: 0, z: kind === "garage" ? 0 : 0.5, heading: Math.PI };
}
/**
 * "✈️ Fly" from the pilot seat: out of the cabin and straight into the
 * jet's controls, the way climbing in from outside does.
 */
export function flyFromCockpit() {
  const s = useAdventureSession.getState(),
    store = useFourWheeler3dStore.getState();
  const id = s.interior?.id;
  const jet = id ? store.progress.adventure.fleet[id] : undefined;
  if (!id || !jet) return;
  s.setInteraction(null);
  useAdventureSession.setState({
    interior: null,
    playerSnapshot: { ...positionXYZ(jet.position), heading: jet.heading, speed: 0 },
  });
  boardVehicle(id);
  // Climbing in failed (a locked jet): back outside by the door, never lost.
  if (useFourWheeler3dStore.getState().mode !== "aircraft") {
    const p = s.interior?.returnPosition ?? jet.position;
    s.relocate({ x: p.x, y: Math.max(heightAt(p.x, p.z) + 0.1, p.y), z: p.z }, 0);
    store.setMode("foot");
  }
}
export function leaveInterior() {
  const s = useAdventureSession.getState(),
    store = useFourWheeler3dStore.getState();
  if (!s.interior) return;
  const interior = s.interior,
    p = interior.returnPosition;
  s.setInteraction(null);
  if (interior.kind === "rv") {
    const rv = store.progress.adventure.fleet[interior.id];
    if (rv) {
      store.updateProgress((p) => ({
        ...p,
        currentVehicle: rv.type,
        paint: rv.paint,
        adventure: {
          ...p.adventure,
          activeVehicleId: rv.id,
          rider: {
            mode: "vehicle",
            position: positionXYZ(rv.position),
            heading: rv.heading,
          },
          fleet: { ...p.adventure.fleet, [rv.id]: { ...rv, parked: false } },
        },
      }));
      useAdventureSession.setState({ interior: null });
      s.relocate(rv.position, rv.heading);
      store.setMode("vehicle");
      s.openPanel(null);
      return;
    }
  }
  if (interior.kind === "yacht") {
    const yacht = store.progress.adventure.fleet[interior.id];
    if (yacht) {
      // Going outside from the cabin puts you on the yacht's deck
      // (components/YachtRuntime.tsx); "Drive the yacht" takes the helm.
      s.requestAction("yacht:deck", interior.id);
      return;
    }
  }
  s.relocate({ ...p, y: Math.max(heightAt(p.x, p.z) + 0.1, p.y) }, 0);
  useAdventureSession.setState({ interior: null });
  store.setMode("foot");
  store.updateProgress((current) => ({
    ...current,
    adventure: {
      ...current.adventure,
      rider: {
        mode: "foot",
        position: { x: p.x, y: Math.max(0, heightAt(p.x, p.z)) + 0.1, z: p.z },
        heading: 0,
      },
    },
  }));
  s.openPanel(null);
}
export function HomeLife() {
  const { playerPos } = useGameContext();
  const elapsed = useRef(0),
    hungerElapsed = useRef(0),
    bowl = useRef(false);
  const interior = useAdventureSession((s) => s.interior);
  useEffect(
    () =>
      useAdventureSession.subscribe((s, previous) => {
        const action = s.action;
        if (!action || action.id === previous.action?.id) return;
        if (action.name.startsWith("farm:")) flushFarmPoses();
        const store = useFourWheeler3dStore.getState(),
          p = store.progress;
        if (!store.hasStarted || store.isPaused) return;
        const home = DESTINATIONS.find(
          (d) =>
            d.kind === "home" && distanceTo(s.playerSnapshot, d) < d.radius,
        );
        if (action.name === "home:enter" && home) {
          if (Math.abs(s.playerSnapshot.speed) > 3) {
            store.setHint("Stop before going inside.");
            return;
          }
          enterInterior(home.id, "house");
          return;
        }
        if (action.name === "home:camper" || action.name === "home:rv") {
          const active = p.adventure.fleet[p.adventure.activeVehicleId ?? ""];
          const camper =
            action.name === "home:rv" &&
            store.mode === "vehicle" &&
            active &&
            isMotorhome(active.type)
              ? active
              : nearbyCamper(p.adventure, s.playerSnapshot, store.mode);
          if (
            !camper ||
            (action.payload && camper.id !== action.payload) ||
            Math.abs(s.playerSnapshot.speed) > 3
          ) {
            store.setHint("Stop your RV, or walk up to a camper to go inside.");
            return;
          }
          // Motorhomes use the RV room, towed campers the camper room.
          enterInterior(camper.id, rvRoomKind(camper.type), 1);
          return;
        }
        if (action.name === "home:exit") {
          leaveInterior();
          return;
        }
        // "🚶 Go inside" at a big jet's airstair (lib/jetCabins.ts).
        if (action.name === "home:jet") {
          const jet = nearbyJetDoor(p.adventure, s.playerSnapshot, store.mode);
          if (!jet || (action.payload && jet.id !== action.payload)) {
            store.setHint("Walk to the bottom of the jet's stairs to go inside.");
            return;
          }
          const cabin = cabinForKind(jet.type === "airliner" ? "airliner" : "g700");
          enterInterior(jet.id, cabin!.kind, 1);
          store.setHint(
            jet.type === "airliner"
              ? "Welcome aboard! Walk to the cockpit to ✈️ Fly, or find seat 6C to 😴 take a nap."
              : "Welcome aboard! The cockpit is up front. The bedroom is at the back. 🛏️",
          );
          return;
        }
        if (action.name === "jet:fly") {
          if (s.interior && cabinForKind(s.interior.kind)) flyFromCockpit();
          return;
        }
        if (action.name === "home:eat") {
          const next = eatMeal(p);
          if (next) {
            store.updateProgress(() => next);
            // On foot you get the little eating animation. In a seat you just
            // eat, because freezing a moving ride would feel broken.
            if (usesFootController(store.mode))
              useAdventureSession.setState({
                eating: { kind: "you", until: Date.now() + EAT_MS },
              });
            store.setHint("Yum! Full again.");
          } else store.setHint("You need $100 for a meal.");
          return;
        }
        // Sleeping aboard a jet only works with it parked on the ground.
        if (
          (action.name === "home:sleep" || action.name === "home:rest") &&
          s.interior &&
          cabinForKind(s.interior.kind) &&
          !canSleepAboard(p.adventure.fleet[s.interior.id])
        ) {
          s.openPanel(null);
          store.setHint("Land and park the jet first, then you can sleep aboard.");
          return;
        }
        if (action.name === "home:sleep" && (home || s.interior)) {
          const hour = Number(action.payload);
          if (Number.isInteger(hour) && hour >= 0 && hour <= 23) {
            // Through midnight it is a real new day (rentals come due, fields
            // grow); a later hour today is just a nap.
            const morning = store.sleepUntil(hour);
            s.openPanel(null);
            const day = useFourWheeler3dStore.getState().progress.day;
            store.setHint(morning ? `Good morning! It’s day ${day}, ${hour}:00.` : `What a nap! It’s ${hour}:00.`);
          }
          return;
        }
        if (action.name === "home:rest" || action.name === "home:closet") {
          if (s.interior) s.openPanel("home");
          return;
        }
        if (action.name === "dog:adopt") {
          const next = adoptDog(p);
          if (next) {
            store.updateProgress(() => next);
            useAdventureSession.setState({ starved: null });
            store.setHint("🐶 Meet your new puppy! Feed it every day.");
          } else if (p.adventure.dog.alive) store.setHint("You already have a dog!");
          else store.setHint(`A new puppy costs $${ADOPT_DOG_PRICE}.`);
          return;
        }
        if (action.name === "dog:feed" || action.name === "dog:whistle") {
          if (action.name === "dog:whistle") {
            if (!s.dogTarget) store.setHint("Your dog is coming!");
            return;
          }
          if (!p.adventure.dog.alive) {
            store.setHint(
              `You don't have a dog right now. Tap "🐶 Get a new puppy" for $${ADOPT_DOG_PRICE}.`,
            );
            return;
          }
          if (s.dogTarget || bowl.current) {
            store.setHint("Your dog is busy. Let it finish first.");
            return;
          }
          if (p.money < 10) {
            store.setHint("You need $10 for dog food.");
            return;
          }
          store.addMoney(-10);
          bowl.current = true;
          useAdventureSession.setState({
            dogTarget: {
              ...LANDMARKS.dogHouse,
              y: heightAt(LANDMARKS.dogHouse.x, LANDMARKS.dogHouse.z),
            },
          });
          store.setHint("Your dog is running to its bowl.");
        }
        if (action.name === "farm:milk") {
          if (s.milking) {
            // A double tap right after starting must not stop it (Hank saw
            // "Stopped milking" the moment he tapped Milk the cow).
            if (!canStopMilking(s.milking.progress)) return;
            useAdventureSession.setState({ milking: null });
            store.setHint("Stopped milking.");
            return;
          }
          if (store.mode !== "foot" || !nearestCow(s.playerSnapshot, 8.4)) {
            store.setHint("Walk up to a cow first.");
            return;
          }
          if (!p.adventure.bucket) {
            store.setHint("Buy a bucket at the bucket shop first.");
            return;
          }
          if (p.adventure.bucket.fill >= 1) {
            store.setHint(
              "Your bucket is full. Sell the milk at the sell box.",
            );
            return;
          }
          useAdventureSession.setState({
            milking: { progress: 0, origin: { ...s.playerSnapshot } },
          });
          store.setHint(MILKING_HINT);
          s.openPanel(null);
        }
        if (action.name === "farm:saddle" || action.name === "farm:ride") {
          if (store.mode === "mount" && action.name === "farm:ride") {
            const id = s.mountId;
            store.updateProgress((p) => ({
              ...p,
              adventure: {
                ...p.adventure,
                horses: p.adventure.horses.map((h) =>
                  h.id === id
                    ? {
                        ...h,
                        position: {
                          x: s.playerSnapshot.x,
                          y: s.playerSnapshot.y,
                          z: s.playerSnapshot.z,
                        },
                        heading: s.playerSnapshot.heading,
                      }
                    : h,
                ),
              },
            }));
            store.setMode("foot");
            useAdventureSession.setState({ mountId: null });
            return;
          }
          if (store.mode !== "foot") {
            store.setHint("Hop off and walk up to a horse first.");
            return;
          }
          // The herd wanders, so honor the horse the prompt named and otherwise
          // pick by what this action actually needs (unsaddled vs saddled).
          const herd = liveHorses(p.adventure.horses);
          const named = action.payload
            ? (herd.find((h) => h.id === action.payload) ?? null)
            : null;
          if (action.name === "farm:saddle") {
            const horse = named ?? pickHorseToSaddle(herd, s.playerSnapshot);
            if (!horse) {
              store.setHint(
                pickHorseToRide(herd, s.playerSnapshot)
                  ? "This horse already has a saddle."
                  : "Walk closer to a horse.",
              );
              return;
            }
            const a = saddleHorse(p.adventure, horse.id);
            if (a) {
              store.updateProgress((p) => ({ ...p, adventure: a }));
              store.setHint("Saddled up! You can ride now.");
            } else
              store.setHint(
                horse.saddle
                  ? "This horse already has a saddle."
                  : "Buy a saddle at the saddle shop.",
              );
            return;
          }
          const horse = named ?? pickHorseToRide(herd, s.playerSnapshot);
          if (!horse?.saddle) {
            store.setHint(
              horse || pickHorseToSaddle(herd, s.playerSnapshot)
                ? "Put a saddle on this horse first."
                : "Walk closer to a horse.",
            );
            return;
          }
          useAdventureSession.setState({ mountId: horse.id });
          s.relocate(
            {
              ...horse.position,
              y: heightAt(horse.position.x, horse.position.z),
            },
            horse.heading,
          );
          store.setMode("mount");
          s.openPanel(null);
        }
      }),
    [],
  );
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState(),
      s = useAdventureSession.getState();
    if (!store.hasStarted || store.isPaused) return;
    if (s.eating && s.eating.until <= Date.now())
      useAdventureSession.setState({
        eating: null,
        // Only a dog dinner parks the dog. A fetch target must survive.
        ...(s.eating.kind === "dog" ? { dogTarget: null } : {}),
      });
    // Once a meter is empty the world stops counting: the start-over card owns
    // the screen until the kid taps it.
    if (s.starved) return;
    // Fell out of a room (its floor was rebuilt under you)? Back inside,
    // instead of falling forever through an empty white sky.
    if (s.interior && store.mode === "interior" && fellOutOfRoom(playerPos.current.y)) {
      const spot = roomSpawn(s.interior.kind);
      s.relocate({ x: spot.x, y: INTERIOR_Y + 0.1, z: spot.z }, spot.heading);
      return;
    }
    if (s.interior) {
      const next = interiorInteraction(s.interior.kind, playerPos.current, interiorSlideShift(s.interior.id));
      if (s.interaction?.id !== next.id || s.interaction?.kind !== "interior")
        s.setInteraction(next);
    }
    // A bowl run that was cut short (the dog starved on the way, a wolf, a
    // new puppy) ends here, or Feed would say "busy" forever.
    if (bowl.current && !s.dogTarget && !s.eating) bowl.current = false;
    if (
      bowl.current &&
      s.dogPosition &&
      distanceTo(s.dogPosition, LANDMARKS.dogHouse) < 1.5
    ) {
      bowl.current = false;
      store.updateProgress((p) => ({
        ...p,
        adventure: {
          ...p.adventure,
          dog: { alive: p.adventure.dog.alive, hungerHours: 0 },
        },
      }));
      // The target stays put so the dog keeps its nose in the bowl while it
      // chomps. Both are cleared together when the animation runs out.
      useAdventureSession.setState({
        eating: { kind: "dog", until: Date.now() + DOG_EAT_MS },
      });
      store.setHint("Munch munch! Good dog.");
    }
    elapsed.current += Math.min(delta, 0.1);
    if (elapsed.current < 1) return;
    const dt = elapsed.current;
    elapsed.current = 0;
    hungerElapsed.current += dt;
    const p = store.progress,
      hunger = Math.min(24, p.hunger + hungerElapsed.current / 60),
      dogHunger = Math.min(
        24,
        p.adventure.dog.hungerHours + hungerElapsed.current / 60,
      );
    const starved = starvedBy(hunger, dogHunger, p.adventure.dog.alive);
    if (starved === "dog") {
      // Hank's rule: only the dog dies. You, your rides and your money stay.
      hungerElapsed.current = 0;
      store.updateProgress((p) => dogStarves({ ...p, hunger }));
      useAdventureSession.setState({ starved, dogTarget: null });
      return;
    }
    if (starved) {
      hungerElapsed.current = 0;
      // Write the empty meters first, then hand the screen to the HUD card.
      store.updateProgress((p) => ({
        ...p,
        hunger,
        adventure: {
          ...p.adventure,
          dog: { ...p.adventure.dog, hungerHours: dogHunger },
        },
      }));
      useAdventureSession.setState({ starved, eating: null, dogTarget: null });
      return;
    }
    // Save hunger in minute batches, not every frame.
    if (hungerElapsed.current >= 10) {
      hungerElapsed.current = 0;
      store.updateProgress((p) => ({
        ...p,
        hunger,
        adventure: {
          ...p.adventure,
          dog: { ...p.adventure.dog, hungerHours: dogHunger },
        },
      }));
    }
    if (s.milking) {
      if (
        distanceTo(playerPos.current, s.milking.origin) > 2 ||
        store.mode !== "foot" ||
        !nearestCow(playerPos.current, 8.4)
      ) {
        useAdventureSession.setState({ milking: null });
        store.setHint("You moved away from the cow.");
      } else {
        const progress = milkStep(s.milking.progress, dt);
        useAdventureSession.setState({
          milking: progress >= 1 ? null : { ...s.milking, progress },
        });
        if (progress >= 1) {
          store.updateProgress((p) => ({
            ...p,
            adventure: {
              ...p.adventure,
              bucket: p.adventure.bucket
                ? {
                    ...p.adventure.bucket,
                    fill: Math.min(1, p.adventure.bucket.fill + 0.2),
                    uses: p.adventure.bucket.uses + 1,
                  }
                : null,
            },
          }));
          store.setHint("Finished milking. Your bucket gained 20% milk!");
        }
      }
    }
  });
  return interior ? (
    <Interior rooms={interior.rooms} kind={interior.kind} id={interior.id} />
  ) : null;
}
function Interior({
  rooms,
  kind,
  id,
}: {
  rooms: number;
  kind: string;
  id: string;
}) {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const [plotId, slot] = id.split(":");
  const stored =
    adventure.plots[plotId]?.buildings.find((b) => b.slot === Number(slot))
      ?.parkedVehicleIds ?? [];
  const garage = kind === "garage",
    trophy = kind === "trophy";
  if (garage) return <GarageInterior stored={stored} fleet={adventure.fleet} />;
  if (kind === "rv" || kind === "camper") return <RvInterior variant={kind} id={id} />;
  // The big jets' cabins (components/JetCabin.tsx).
  const cabin = cabinForKind(kind);
  if (cabin) return <JetCabin kind={cabin.kind} floorY={INTERIOR_Y} />;
  // The Mega Yacht's luxury cabin (components/YachtInterior.tsx).
  if (kind === "yacht") return <YachtInterior floorY={INTERIOR_Y} />;
  return (
    <HouseInterior
      rooms={rooms}
      trophy={trophy}
      trophyCounts={adventure.trophyCounts}
    />
  );
}
function HouseInterior({
  rooms,
  trophy,
  trophyCounts,
}: {
  rooms: number;
  trophy: boolean;
  trophyCounts: Record<string, number>;
}) {
  const width = 12 * rooms;
  const roomParts = useMemo(() => homeInterior(rooms, trophy), [rooms, trophy]);
  return (
    <group position={[0, INTERIOR_Y, 0]}>
      <ambientLight intensity={1.2} />
      <pointLight
        position={[0, 4, 0]}
        intensity={55}
        color="#ffdda0"
        distance={30}
      />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider
          args={[width / 2, 0.1, 7]}
          position={[width / 2 - 6, -0.1, 0]}
        />
        {[
          [width / 2 - 6, 2, -7, width, 4, 0.2],
          [-6, 2, 0, 0.2, 4, 14],
          [width - 6, 2, 0, 0.2, 4, 14],
          [width / 2 - 6, 2, 7, width, 4, 0.2],
        ].map(([x, y, z, w, h, d], i) => (
          <group key={i}>
            <CuboidCollider args={[w / 2, h / 2, d / 2]} position={[x, y, z]} />
          </group>
        ))}
      </RigidBody>
      {/* Plank floor, finished walls, trim, windows, kitchen and bedrooms. */}
      {roomParts.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key)}
          castShadow={!key.startsWith("woodFloor")}
          receiveShadow
          dispose={null}
        />
      ))}
      {trophy && (
        <>
          {Object.entries(trophyCounts)
            .filter(([, n]) => n > 0)
            .map(([type, n], i) => (
              <group
                key={type}
                position={[
                  -4 + (i % 5) * 2,
                  1.6,
                  -6.7 + Math.floor(i / 5) * 12,
                ]}
              >
                <mesh>
                  <boxGeometry args={[1.5, 1.8, 0.15]} />
                  <meshStandardMaterial color="#6e5136" roughness={0.85} />
                </mesh>
                <mesh position={[0, 0, 0.3]} scale={[0.3, 0.4, 0.4]}>
                  <sphereGeometry args={[1, 12, 8]} />
                  <meshStandardMaterial
                    color={type === "buck" ? "#d1c29e" : "#9e7c53"}
                  />
                </mesh>
                {type === "buck" &&
                  [-1, 1].map((side) => (
                    <mesh
                      key={side}
                      position={[side * 0.35, 0.5, 0.3]}
                      rotation={[0, 0, -side * 0.6]}
                    >
                      <capsuleGeometry args={[0.04, 0.8, 4, 8]} />
                      <meshStandardMaterial color="#ddd0ad" />
                    </mesh>
                  ))}
                <mesh
                  position={[0, -0.65, 0.12]}
                  scale={[Math.min(1, n / 10), 1, 1]}
                >
                  <boxGeometry args={[1, 0.08, 0.05]} />
                  <meshStandardMaterial color="#dfbc65" metalness={0.7} />
                </mesh>
              </group>
            ))}
        </>
      )}
    </group>
  );
}

/** The slides this camper's room has (lib/rvExtras.ts), for its fleet id. */
function interiorSlidesOf(id: string): InteriorSlide[] {
  const type = useFourWheeler3dStore.getState().progress.adventure.fleet[id]?.type;
  return type ? (rvExtrasSpec(type)?.interior ?? []) : [];
}
/** How far the room's slides are out right now (0..1, eased). */
function interiorSlideAmount(id: string) {
  return ease(rigProgress(rigOf(id)).slides);
}
/** Stations that ride out with the slides, for the E button. */
function interiorSlideShift(id: string) {
  const slides = interiorSlidesOf(id);
  return slides.length ? rvStationShift(slides, interiorSlideAmount(id)) : {};
}

/**
 * Inside the RV: the narrow coach from models/rvInterior.ts, solid furniture
 * and all. With slides (lib/rvExtras.ts) the dinette, couch and wardrobe
 * walls are their own moving bodies, so the room really gets wider and you
 * can walk into the space they leave.
 */
function RvInterior({ variant, id }: { variant: "rv" | "camper"; id: string }) {
  const type = useFourWheeler3dStore((s) => s.progress.adventure.fleet[id]?.type);
  const slides = useMemo(() => (type ? (rvExtrasSpec(type)?.interior ?? []) : []), [type]);
  const parts = rvInteriorSlideParts(variant, slides);
  const colliders = useMemo(() => rvSlideColliders(slides), [slides]);
  return (
    <group position={[0, INTERIOR_Y, 0]}>
      <ambientLight intensity={0.9} />
      {[2, -1.5].map((z) => (
        <pointLight key={z} position={[0, 2.0, z]} intensity={6} color="#ffe4b8" distance={7} decay={2} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        {colliders.fixed.map(([x, y, z, hx, hy, hz], i) => (
          <CuboidCollider key={i} args={[hx, hy, hz]} position={[x, y, z]} />
        ))}
      </RigidBody>
      <PartMeshes parts={parts.room} paint="#f1efe8" shadows="body" />
      {slides.map((slide) => (
        <SlideSection key={slide} id={id} slide={slide} parts={parts.slides[slide]} boxes={colliders.moving[slide] ?? []} />
      ))}
    </group>
  );
}

/** One slide section of the room: its wall and furniture, moving out together. */
function SlideSection({
  id,
  slide,
  parts,
  boxes,
}: {
  id: string;
  slide: InteriorSlide;
  parts?: Record<string, THREE.BufferGeometry>;
  boxes: [number, number, number, number, number, number][];
}) {
  const body = useRef<RapierRigidBody>(null);
  const last = useRef(-1);
  useFrame(() => {
    const amount = interiorSlideAmount(id);
    if (!body.current || amount === last.current) return;
    last.current = amount;
    body.current.setNextKinematicTranslation({ x: SLIDE_SIDE * INTERIOR_SLIDE_SPANS[slide].depth * amount, y: INTERIOR_Y, z: 0 });
  });
  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false}>
      {boxes.map(([x, y, z, hx, hy, hz], i) => (
        <CuboidCollider key={i} args={[hx, hy, hz]} position={[x, y, z]} />
      ))}
      {parts && <PartMeshes parts={parts} paint="#f1efe8" shadows="body" />}
    </RigidBody>
  );
}

function InteriorSign({
  text,
  at,
  width = 3,
  rotation = [0, 0, 0],
}: {
  text: string;
  at: [number, number, number];
  width?: number;
  rotation?: [number, number, number];
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#293d43";
    ctx.fillRect(0, 0, 768, 160);
    ctx.fillStyle = "#ecebdc";
    ctx.font = "700 78px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 384, 84, 724);
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }, [text]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <mesh position={at} rotation={rotation}>
      <planeGeometry args={[width, (width * 160) / 768]} />
      <meshStandardMaterial map={texture} roughness={0.9} />
    </mesh>
  );
}
function GarageInterior({
  stored,
  fleet,
}: {
  stored: string[];
  fleet: import("../lib/adventureTypes").AdventureProgress["fleet"];
}) {
  // Sealed concrete slab, textured at real-world scale.
  const floor = useMemo(
    () =>
      projectUV(
        new THREE.PlaneGeometry(22, 26).rotateX(-Math.PI / 2),
        SURFACES.concrete.tile,
      ),
    [],
  );
  useEffect(() => () => floor.dispose(), [floor]);
  const box = (
    key: string,
    at: [number, number, number],
    size: [number, number, number],
    color: string,
    metalness = 0,
  ) => (
    <mesh key={key} position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      <meshStandardMaterial
        color={color}
        roughness={metalness ? 0.58 : 0.9}
        metalness={metalness}
      />
    </mesh>
  );
  return (
    <group name="six-bay-garage-interior" position={[0, INTERIOR_Y, 0]}>
      <ambientLight intensity={0.7} />
      <pointLight
        position={[-5, 4.7, -5]}
        intensity={65}
        distance={30}
        color="#e8f0ed"
      />
      <pointLight
        position={[5, 4.7, 5]}
        intensity={65}
        distance={30}
        color="#e8f0ed"
      />
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[11, 0.1, 13]} position={[0, -0.1, 0]} />
        {[
          [0, 2.75, -13, 22, 5.5, 0.18],
          [0, 2.75, 13, 22, 5.5, 0.18],
          [-11, 2.75, 0, 0.18, 5.5, 26],
          [11, 2.75, 0, 0.18, 5.5, 26],
        ].map(([x, y, z, w, h, d], i) => (
          <group key={i}>
            <CuboidCollider args={[w / 2, h / 2, d / 2]} position={[x, y, z]} />
            {box(`wall-${i}`, [x, y, z], [w, h, d], "#b6bbb7")}
            {box(
              `base-${i}`,
              [x, 0.7, z],
              [w + 0.015, 1.4, d + 0.015],
              "#536369",
            )}
          </group>
        ))}
        <mesh
          geometry={floor}
          material={materialFor("concrete|#d4d1ca")}
          position={[0, 0.008, 0]}
          receiveShadow
        />
        {box("ceiling", [0, 5.5, 0], [22, 0.16, 26], "#7d8787")}
      </RigidBody>
      {[-9, -3, 3, 9].map((z) => (
        <group key={z}>
          {box(`beam${z}`, [0, 5.08, z], [22, 0.2, 0.18], "#465459", 0.55)}
          {[-5, 5].map((x) => (
            <mesh key={x} position={[x, 4.95, z]}>
              <boxGeometry args={[3, 0.06, 0.22]} />
              <meshStandardMaterial
                color="#f3f2df"
                emissive="#ecf1e2"
                emissiveIntensity={1.4}
              />
            </mesh>
          ))}
        </group>
      ))}
      {Array.from({ length: 6 }, (_, i) => {
        const x = ((i % 3) - 1) * 6,
          z = Math.floor(i / 3) === 0 ? -6 : 5,
          v = fleet[stored[i]],
          // Parked rides stand on the same lifted springs and tires as the
          // live one, so a lifted truck looks lifted in the garage too.
          tuning = v ? liftedTuning(tuningFor(v.type), liftProfile(v)) : null;
        return (
          <group key={i} name={`parking-bay-${i + 1}`} position={[x, 0, z]}>
            {[-1, 1].map((side) =>
              box(
                `line${side}`,
                [side * 2.5, 0.018, 0],
                [0.07, 0.008, 8.4],
                "#c2bc8d",
              ),
            )}
            {box("end", [0, 0.018, -4.2], [5, 0.008, 0.07], "#c2bc8d")}
            <InteriorSign
              text={`BAY ${i + 1}`}
              at={[0, 0.022, 4.5]}
              width={2}
              rotation={[-Math.PI / 2, 0, 0]}
            />
            {v && tuning && (
              <group
                position={[0, parkedPose(tuning).chassisY, 0]}
                rotation={[0, Math.PI, 0]}
              >
                <VehicleModel
                  id={v.type}
                  tuning={tuning}
                  paint={wornPaint(v.paint, v.wear)}
                  detail="parked"
                  lightsEnabled={false}
                  mud={v.mud}
                  parts={v.parts}
                />
                {tuning.wheelPositions.map((p, j) => (
                  <group
                    key={j}
                    position={[
                      p[0],
                      p[1] - parkedPose(tuning).suspension,
                      p[2],
                    ]}
                  >
                    <WheelModel
                      radius={wheelRadiusAt(tuning, j)}
                      tread={treadFor(v.type, v.parts)} rim={rimColorFor(v.type)}
                      mud={v.mud}
                    />
                  </group>
                ))}
              </group>
            )}
          </group>
        );
      })}
      <InteriorSign text="HANK'S GARAGE" at={[0, 3.7, -12.87]} width={7} />
      <InteriorSign
        text={`${stored.length} / 6 RIDES STORED`}
        at={[0, 2.95, -12.86]}
        width={4}
      />
      {box("worktop", [0, 1.05, -12], [7, 0.13, 1.1], "#8d7b5c")}
      {[-2.7, 0, 2.7].map((x) =>
        box(`cabinet${x}`, [x, 0.5, -12], [2.1, 1, 0.95], "#724f41", 0.25),
      )}
      {[-2.7, 0, 2.7].flatMap((x) =>
        [0.22, 0.48, 0.74].map((y) =>
          box(
            `drawer${x}:${y}`,
            [x, y, -11.51],
            [1.8, 0.02, 0.035],
            "#b4bbb8",
            0.75,
          ),
        ),
      )}
      {box("pegboard", [0, 2.05, -12.82], [6, 1.3, 0.08], "#777468")}
      {Array.from({ length: 9 }, (_, i) =>
        box(
          `tool${i}`,
          [-2.4 + i * 0.6, 2.1 + (i % 2) * 0.15, -12.73],
          [0.045, 0.4 + (i % 3) * 0.06, 0.07],
          "#bec5c2",
          0.8,
        ),
      )}
      {box("shelf", [-9.6, 1.3, -9], [1.4, 2.6, 4], "#435157", 0.5)}
      {[0.45, 1.15, 1.9].flatMap((y) =>
        [-10, -8.7].map((z) =>
          box(`supply${y}:${z}`, [-9.5, y, z], [0.9, 0.45, 0.8], "#8f8065"),
        ),
      )}
      {[0, 1, 2].map((i) => (
        <mesh
          key={i}
          position={[9, 0.3 + i * 0.45, -10]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[0.48, 0.17, 8, 20]} />
          <meshStandardMaterial color="#272c2a" roughness={1} />
        </mesh>
      ))}
      {box("door", [0, 2.1, 12.85], [8, 4.2, 0.12], "#7d898d", 0.45)}
      {Array.from({ length: 14 }, (_, i) =>
        box(
          `door-seam${i}`,
          [0, 0.18 + i * 0.29, 12.76],
          [8, 0.025, 0.03],
          "#4b5d64",
          0.4,
        ),
      )}
      {box("exit", [-9, 1.2, 12.79], [1.4, 2.4, 0.08], "#31584e")}
      <InteriorSign
        text="GO OUTSIDE"
        at={[-9, 2.7, 12.7]}
        width={2.2}
        rotation={[0, Math.PI, 0]}
      />
      <InteriorSign
        text="E TO GO OUTSIDE"
        at={[5.8, 1.9, 12.74]}
        width={3.2}
        rotation={[0, Math.PI, 0]}
      />
    </group>
  );
}
