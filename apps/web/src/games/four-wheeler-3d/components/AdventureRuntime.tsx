"use client";
import { rideAlong } from "../lib/rideAlong";
import { isRemoteCar, remoteSeatTaken, withRemoteCars } from "../lib/remoteCars";
import { rvRoomKind } from "../lib/rvTownData";
import { getInLabel } from "../lib/sceneryRides";
import { tramInteraction, tramLink } from "../lib/dockTram";
import { routeTeslaPurchase } from "./ui/RoadsterBatteryCard";
import { asksFirst, familyOffer } from "../lib/teslaOrder";
import { canFloat, KING, useSea } from "../lib/seaCar";
import { resetSea } from "./SeaCar";
import { onMudfestHill } from "../lib/mudfest";
import { militarySpec } from "../lib/armyCatalog";
import { hillWinchInteraction } from "../lib/hillWinch";
import { flying } from "../lib/treeCrashSession";
import { isStuck as isMudStuck } from "../lib/stuck";
import { fillSpreader, gameHour, seededGrowthAt } from "../lib/grassSeed";
import { fillHopper, hasUniversalSeed, hopperInteraction } from "../lib/farmHopper";
import { GRASS_SEED_KEY } from "../lib/grassSeedLimits";
import { FEATURE_HINTS, gameFeatureTracker, stepFeatureHints } from "../lib/featureHints";
import { fuelKindFor } from "../lib/fuel";
import { atCharger, atGasPump } from "../lib/buckys";
import { onStuntLane } from "../lib/stuntRamp";
import { useRoadsterFx } from "./RoadsterFlight";
import { fuelInteraction } from "../lib/fuelStops";
import { hopOffPlan, isFlying, landedHeight } from "../lib/hopOff";
import { hopOutSpot, nearbyJetDoor } from "../lib/jetCabins";
import { purchaseBannerText, showPurchaseBanner } from "../lib/purchaseBanner";
import { rideLabelFor } from "../lib/rideNames";
import { washLive } from "../lib/carWash";
import {
  cowInteraction,
  displayInteraction,
  elevatorInteraction,
  fieldSignInteraction,
  grainUnloadInteraction,
  seedBags,
  siloInteraction,
  horseInteraction,
  lumberInteractions,
  spreaderInteraction,
  nearestInteraction,
  playAction,
  playInteraction,
  shelfInteraction,
  trailerInteraction,
  targetInteraction,
  lockedAircraftInteraction,
} from "../lib/interactions";
import {
  showAircraftOffer,
  showAircraftReady,
  useHelpState,
  type ReadyKind,
} from "../lib/helpState";
import {
  allowStuckHint,
  gameStuckTracker,
  STUCK_HINTS,
  stepStuck,
} from "../lib/stuckHints";
import { boardReach, transportTuning } from "../lib/transport";
import { takeoffHeading } from "../lib/airport";
import type { AdventureProgress } from "../lib/adventureTypes";
import {
  CUT_SECONDS,
  fellTreeProgress,
  type LumberResult,
  pickUpLogProgress,
  stackLogsProgress,
  takeStackProgress,
  toggleChainsawRack,
} from "../lib/lumber";
import {
  clearRetrievable,
  nearestRetrievable,
  pruneRetrievables,
  retrieveCarcass,
} from "../lib/hunting";
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";
import {
  aircraftUnlocked,
  canBoardFleetVehicle,
  advanceDelivery,
  advanceHelper,
  buyDisplayVehicle,
} from "../lib/economy";
import {
  STORE_DISPLAYS,
  displayLabel,
  displayPickupSpot,
  displayPrice,
} from "../lib/storeDisplays";
import { findOffer, isAirVehicle, isWaterVehicle } from "../lib/catalog";
import { itemDetails } from "../lib/storeShelves";
import { transact } from "../lib/transactions";
import { buyOffer } from "../lib/economy";
import {
  borrowedFleetId,
  borrowSceneryRide,
  SCENERY_PROMPT_PREFIX,
  sceneryRide,
  sceneryRideInteraction,
} from "../lib/sceneryRides";
import {
  DESTINATIONS,
  distanceTo,
  rideBeatsPlace,
  nearbyDestination,
} from "../lib/destinations";
import { heightAt } from "../lib/terrain";
import {
  removeSunkVehicle,
  setWaterWarning,
  wadeLimits,
  waterDepthAt,
} from "../lib/water";
import { tuningFor } from "../lib/vehicles";
import type { GameControls } from "../hooks/useControls";
import {
  riderResume,
  positionXYZ,
  deliveryOrigin,
  groundDeliveredFleet,
  canSwitchRide,
  nearbyCamper,
  pendingFootRelocation,
} from "../lib/rideTransitions";
import {
  canBoardPropertyVehicle,
  canManageProperty,
  nearbyPropertyInteraction,
} from "../lib/property";

import { flushFarmPoses } from "../lib/farmRuntime";
import {
  buyField,
  moveGrain,
  sellGrain,
  storeGrain,
  takeGrain,
} from "../lib/economy";
import { trailerTransforms } from "../lib/activitiesSession";
import { withLiveRide } from "../lib/activities";
import { takeOverSummon } from "../lib/summon";
import { roadsideInteraction } from "../lib/roadside";
import { toyHaulerInteraction } from "./ToyHaulerRuntime";
import { backInteraction } from "../lib/backDoors";
import { carDoorInteraction, parseCarDoorId } from "../lib/carDoors";
import { seatTaken, useCarSeats } from "../lib/carSeats";
import { findField, fieldProgress, hasCrop, litersLabel } from "../lib/fields";
import { CROPS, findCrop, type CropId } from "../lib/crops";
import { flushFields, liveField, useFarmUi } from "./Fields";
import { RAIL_BOARD_RANGE } from "../lib/rail";

export function saveRiderPosition() {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState();
  // Before the ride starts nothing moved: there is nothing to save. A save
  // here (on pagehide) made an untouched world look played, and the sign-in
  // sync then replaced the account's world with it.
  if (!store.hasStarted) return;
  flushFarmPoses();
  const active = store.progress.adventure.activeVehicleId;
  const rider = riderResume(store.progress.adventure, store.mode, s);
  const driving =
    rider.mode !== "foot" && active && store.progress.adventure.fleet[active];
  store.updateProgress((p) => ({
    ...p,
    adventure: {
      ...p.adventure,
      rider,
      ...(driving && active
        ? {
            fleet: {
              ...p.adventure.fleet,
              [active]: {
                ...p.adventure.fleet[active],
                position: rider.position,
                heading: rider.heading,
                parked: false,
              },
            },
          }
        : {}),
      ...(store.mode === "mount" && s.mountId?.startsWith("horse-")
        ? {
            horses: p.adventure.horses.map((h) =>
              h.id === s.mountId
                ? { ...h, position: rider.position, heading: rider.heading }
                : h,
            ),
          }
        : {}),
    },
  }));
}

export function parkActive() {
  saveRiderPosition();
  const store = useFourWheeler3dStore.getState(),
    id = store.progress.adventure.activeVehicleId;
  if (id && store.progress.adventure.fleet[id])
    store.updateProgress((p) => ({
      ...p,
      adventure: {
        ...p.adventure,
        fleet: {
          ...p.adventure.fleet,
          [id]: { ...p.adventure.fleet[id], parked: true },
        },
      },
    }));
}
export function exitVehicle() {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState();
  // One rule for every ride (lib/hopOff.ts): planes, jets and helicopters
  // too. High up, Hop off opens the parachute; just above the ground it says
  // "Land first"; rolling, it says slow down.
  const me = s.playerSnapshot;
  const activeId = store.progress.adventure.activeVehicleId;
  const rideType = (activeId && store.progress.adventure.fleet[activeId]?.type) || "";
  // (Only while riding: world:exit can also arrive on foot, e.g. to aim.)
  const flying = ["vehicle", "boat", "aircraft"].includes(store.mode) && isFlying(rideType, store.mode);
  const plan = hopOffPlan({
    type: rideType,
    mode: store.mode,
    speed: me.speed,
    altitude: flying ? me.y - Math.max(0, heightAt(me.x, me.z)) - landedHeight(rideType) : 0,
  });
  if (plan.kind === "blocked") {
    store.setHint(plan.hint);
    return;
  }
  if (plan.kind === "parachute") {
    // Park the aircraft where it is (it settles onto the ground below when
    // its controller lets go), then float down beside it.
    parkActive();
    const x = me.x + Math.cos(me.heading) * 2,
      z = me.z - Math.sin(me.heading) * 2;
    // A reload mid-air wakes up on the ground below, never back in the sky.
    store.updateProgress((p) => ({
      ...p,
      adventure: {
        ...p.adventure,
        rider: { mode: "foot", position: { x, y: Math.max(0, heightAt(x, z)) + 0.1, z }, heading: me.heading },
      },
    }));
    s.relocate({ x, y: me.y, z }, me.heading);
    store.setMode("parachute");
    store.clearNos();
    s.openPanel(null);
    store.setHint("\u{1FA82} Parachute open! Your ride lands itself below. Steer toward a clear spot.");
    return;
  }
  // A submarine comes up before anyone climbs out (lib/seaCar.ts).
  const sea = useSea.getState();
  if (sea.mode === "sub" && sea.rideId === store.progress.adventure.activeVehicleId) {
    store.setHint("\u2B06\uFE0F Tap Surface first, then hop off!");
    return;
  }
  parkActive();
  resetSea();
  const heading = s.playerSnapshot.heading;
  // A big jet lets you out at the bottom of its airstair, never under a wing
  // (lib/jetCabins.ts); everything else, right beside the seat.
  const stair = hopOutSpot({ type: rideType, position: s.playerSnapshot, heading });
  const x = stair?.x ?? s.playerSnapshot.x + Math.cos(heading) * 2.3,
    z = stair?.z ?? s.playerSnapshot.z - Math.sin(heading) * 2.3;
  store.updateProgress((p) => ({
    ...p,
    adventure: {
      ...p.adventure,
      rider: {
        mode: "foot",
        position: { x, y: Math.max(0.1, heightAt(x, z)), z },
        heading,
      },
    },
  }));
  store.setMode("foot");
  store.clearNos();
  s.relocate({ x, y: Math.max(0.1, heightAt(x, z)), z }, heading);
  s.openPanel(null);
  store.setHint(
    isCoarsePointer()
      ? "On foot. Walk to a ride and tap Use to hop on."
      : "On foot. Walk to a ride and press E to hop on.",
  );
}
export function boardVehicle(id: string) {
  // In the dock tram you hop off first, then get in your boat (Hank's rule).
  if (tramLink.seat.active) {
    useFourWheeler3dStore.getState().setHint("Hop off the tram first, then get in your boat.");
    return;
  }
  // A parked scenery ride is borrowed into the fleet first (lib/sceneryRides.ts).
  if (id.startsWith(SCENERY_PROMPT_PREFIX)) {
    const ride = sceneryRide(id.slice(SCENERY_PROMPT_PREFIX.length));
    const state = useFourWheeler3dStore.getState();
    const next = ride ? borrowSceneryRide(state.progress.adventure, ride) : null;
    if (!ride || !next) return;
    if (next !== state.progress.adventure) state.updateProgress((p) => ({ ...p, adventure: next }));
    boardVehicle(borrowedFleetId(ride.id));
    return;
  }
  // A Tesla still driving itself to you: get in where it really is (lib/summon.ts).
  {
    const before = useFourWheeler3dStore.getState().progress.adventure;
    const after = takeOverSummon(before, id);
    if (after !== before) {
      trailerTransforms.delete(id);
      useFourWheeler3dStore.getState().updateProgress((p) => ({ ...p, adventure: { ...p.adventure, fleet: after.fleet } }));
    }
  }
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState(),
    parked = store.progress.adventure.fleet[id];
  // An aircraft on its pad always faces the right way: down the runway.
  const v =
    parked && isAirVehicle(parked.type)
      ? { ...parked, heading: takeoffHeading(parked) }
      : parked;
  // A drowned ride has to be towed to shallower water before anyone climbs on.
  if (
    v &&
    !isWaterVehicle(v.type) &&
    !isAirVehicle(v.type) &&
    // King of the Sea and the sea Roadsters float (lib/seaCar.ts).
    !canFloat(v.type, v.parts) &&
    // The army patrol boat floats at the dock (lib/armyCatalog.ts).
    militarySpec(v.type)?.cls !== "boat" &&
    waterDepthAt(v.position.x, v.position.z) >
      wadeLimits(tuningFor(v.type), v.parts ?? []).stall
  ) {
    store.setHint("That ride is too deep under water. Tow it out first!");
    return;
  }
  // A locked starter plane or heli says how to unlock it, not nothing.
  if (v && !aircraftUnlocked(store.progress.adventure, id)) {
    offerAircraft(id);
    return;
  }
  if (
    !v ||
    !canBoardFleetVehicle(store.progress.adventure, id) ||
    !canBoardPropertyVehicle(store.progress.adventure, id) ||
    distanceTo(s.playerSnapshot, v.position) > boardReach(v.type)
  )
    return;
  store.updateProgress((p) => ({
    ...p,
    currentVehicle: v.type,
    paint: v.paint,
    adventure: {
      ...p.adventure,
      rider: {
        mode: isWaterVehicle(v.type)
          ? "boat"
          : isAirVehicle(v.type)
            ? "aircraft"
            : "vehicle",
        position: positionXYZ(v.position),
        heading: v.heading,
      },
      activeVehicleId: id,
      plots: Object.fromEntries(
        Object.entries(p.adventure.plots).map(([key, plot]) => [
          key,
          {
            ...plot,
            buildings: plot.buildings.map((b) => ({
              ...b,
              parkedVehicleIds: b.parkedVehicleIds.filter((v) => v !== id),
            })),
          },
        ]),
      ),
      fleet: { ...p.adventure.fleet, [id]: { ...v, parked: false } },
    },
  }));
  s.relocate(
    {
      ...v.position,
      y: isWaterVehicle(v.type)
        ? 0
        : Math.max(v.position.y, heightAt(v.position.x, v.position.z) + 1),
    },
    v.heading,
  );
  store.setMode(
    isWaterVehicle(v.type)
      ? "boat"
      : isAirVehicle(v.type)
        ? "aircraft"
        : "vehicle",
  );
  // Every ride starts in DRIVE, the same as climbing into a real one.
  s.setGear("drive");
  s.openPanel(null);
  store.setHint(`You’re riding the ${militarySpec(v.type)?.label ?? rideLabelFor(v)}.`);
}
/** The showpiece behind an id, only when it is a ride a kid can buy. */
export function displaySpot(spotId: string | null) {
  const spot = spotId
    ? STORE_DISPLAYS.find((candidate) => candidate.id === spotId)
    : undefined;
  return spot && spot.item.kind === "vehicle" ? spot : null;
}

/**
 * Buy the showpiece a kid is looking at. The display stays on its pad (the
 * store keeps it) and the new ride is parked on free ground out front.
 */
export function buyDisplay(spotId: string) {
  const store = useFourWheeler3dStore.getState();
  const spot = displaySpot(spotId);
  if (!spot || spot.item.kind !== "vehicle") return;
  const at = displayPickupSpot(spot.storeId);
  if (!at) return;
  // The Roadster and King of the Sea on their pads ask first (version, battery).
  const family = spot.item.type;
  if (
    asksFirst(family) &&
    routeTeslaPurchase(familyOffer(family), "store", at, () =>
      store.setHint(family === KING ? "King of the Sea is parked out front! Drive it into the lake." : "Your Tesla Roadster is parked out front!"),
    )
  ) {
    useAdventureSession.getState().setConfirmBuy(null);
    useAdventureSession.getState().setViewingDisplay(null);
    return;
  }
  const result = buyDisplayVehicle(
    store.progress,
    {
      type: spot.item.type,
      paint: spot.item.paint,
      parts: spot.item.parts,
      price: displayPrice(spot.item),
    },
    at,
  );
  if (!result.ok) {
    store.setHint(result.message);
    return;
  }
  const before = store.progress;
  store.updateProgress((prev) => ({ ...prev, ...result.patch }));
  // The big "🎉 You bought it!" banner, like every other till (lib/transactions.ts).
  const banner = purchaseBannerText(before, { ...before, ...result.patch }, result.message);
  if (banner) showPurchaseBanner(banner);
  // The question is answered and the window's work is done: close both.
  useAdventureSession.getState().setConfirmBuy(null);
  useAdventureSession.getState().setViewingDisplay(null);
  store.setHint(result.message);
  useAdventureSession.getState().setWaypoint({
    id: `display-${spot.id}`,
    label: `your ${displayLabel(spot.item)}`,
    x: at.x,
    z: at.z,
  });
}

/**
 * Buy the thing a kid is looking at in a shop.
 *
 * This is the same till the shop panel uses, so gear lands in their bag and a
 * ride rolls out onto free ground in front of that store. The shelf keeps its
 * own package: a shop never runs out.
 */
export function buyItem(offerId: string) {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState();
  const offer = findOffer(offerId);
  const details = itemDetails(offerId);
  if (!offer || !details) return;
  // A ride needs room outside; gear only needs the kid, so it lands on them.
  const parkAt = details.ride ? displayPickupSpot(offer.storeId) : null;
  const at = parkAt ?? {
    x: s.playerSnapshot.x,
    y: s.playerSnapshot.y,
    z: s.playerSnapshot.z,
  };
  // The Roadster and King of the Sea ask first (version, battery).
  if (routeTeslaPurchase(offerId, "store", at, () => store.setHint(`${offer.label} is parked out front!`))) {
    s.setConfirmBuy(null);
    s.setViewingItem(null);
    return;
  }
  if (!transact((p) => buyOffer(p, offerId, at))) {
    noMoneyHint(offer.price);
    return;
  }
  s.setConfirmBuy(null);
  s.setViewingItem(null);
  if (offer.kind === "aircraft-package") {
    announceAircraft();
    return;
  }
  store.setHint(
    parkAt ? `${offer.label} is parked out front!` : "It’s in your gear!",
  );
  if (parkAt)
    s.setWaypoint({
      id: `bought-${offer.id}`,
      label: `your ${offer.label}`,
      x: parkAt.x,
      z: parkAt.z,
    });
}

/**
 * After a failed buy: when the kid is short on cash, point them at Help's
 * "How do I make money?" page (at most once every few minutes).
 */
export function noMoneyHint(price: number) {
  const store = useFourWheeler3dStore.getState();
  if (
    store.progress.money < price &&
    allowStuckHint(gameStuckTracker, "no-money", Date.now())
  )
    store.setHint(STUCK_HINTS["no-money"]);
}

/**
 * A locked starter plane or helicopter: ask, like the train does, whether to
 * buy the whole Aircraft Package or just this one aircraft.
 */
export function offerAircraft(vehicleId: string) {
  const s = useAdventureSession.getState();
  if (Math.abs(s.playerSnapshot.speed) > 3) return;
  s.openPanel(null);
  showAircraftOffer(vehicleId);
}

/** The plane the "Fly now!" button puts you in: the starter plane first. */
export function packagePlane(a: AdventureProgress) {
  const ready = Object.values(a.fleet).filter(
    (v) =>
      isAirVehicle(v.type) &&
      !v.id.includes(":toy:") &&
      canBoardFleetVehicle(a, v.id) &&
      canBoardPropertyVehicle(a, v.id),
  );
  return (
    ready.find((v) => v.id === "starter-plane") ??
    ready.find((v) => v.type === "plane") ??
    ready.find((v) => !transportTuning(v.type).helicopter) ??
    ready[0]
  );
}

/**
 * The Aircraft Package just landed, from a store, a delivery or the helper:
 * show the "Your aircraft are ready!" card and put a gold route to the plane.
 */
export function announceAircraft(kind: ReadyKind = "package") {
  const s = useAdventureSession.getState();
  const plane = packagePlane(useFourWheeler3dStore.getState().progress.adventure);
  s.openPanel(null);
  if (plane)
    s.setWaypoint({
      id: plane.id,
      label: "your plane at the runway",
      x: plane.position.x,
      z: plane.position.z,
    });
  showAircraftReady(kind);
}

/**
 * "Fly now!": hop straight into your plane at the runway. The ride you were
 * on stays parked where you left it. Only from the open air: inside, on a
 * horse or up a stand, the gold route shows the way instead.
 */
export function flyNow(): boolean {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState();
  const plane = packagePlane(store.progress.adventure);
  if (!plane) {
    store.setHint("Buy the Aircraft Package at the Anything Store first!");
    return false;
  }
  const riding = ["vehicle", "boat", "aircraft"].includes(store.mode);
  if (s.interior || !(store.mode === "foot" || riding)) {
    s.setWaypoint({
      id: plane.id,
      label: "your plane at the runway",
      x: plane.position.x,
      z: plane.position.z,
    });
    store.setHint("Head outside, then follow the gold route to your plane!");
    return false;
  }
  if (riding) {
    if (Math.abs(s.playerSnapshot.speed) > 3) {
      store.setHint("Stop first, then tap Fly now!");
      return false;
    }
    if (store.progress.adventure.activeVehicleId === plane.id) return true;
    parkActive();
  }
  useAdventureSession.setState({
    playerSnapshot: {
      ...useAdventureSession.getState().playerSnapshot,
      x: plane.position.x,
      y: plane.position.y,
      z: plane.position.z,
      speed: 0,
    },
  });
  boardVehicle(plane.id);
  s.setWaypoint(null);
  const flying = useFourWheeler3dStore.getState().mode === "aircraft";
  if (flying)
    store.setHint(
      transportTuning(plane.type).helicopter
        ? "You're in! Tap Climb to lift off, then hold GAS to fly."
        : "You're in! Hold GAS down the runway, then tap Climb.",
    );
  return flying;
}

/** Which action each lumber prompt fires. Activities never see these names. */
const LUMBER_ACTIONS: Record<string, string> = {
  "lumber-tree": "lumber:cut",
  "lumber-log": "lumber:pickup",
  "lumber-stack": "lumber:take",
  "lumber-stack-new": "lumber:stack",
  "lumber-rack": "lumber:rack",
};

/**
 * One place every lumber action lands.
 *
 * The pure reducers live in lib/lumber.ts; this only reads the live save,
 * writes the result back and tells the kid what happened.
 */
export function runLumberAction(name: string, payload: string | undefined) {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState();
  const apply = (step: (a: AdventureProgress) => LumberResult) => {
    const result = step(store.progress.adventure);
    if (!result) return;
    store.updateProgress((p) => ({ ...p, adventure: result.adventure }));
    store.setHint(result.message);
  };
  if (name === "lumber:pickup" && payload)
    apply((a) => pickUpLogProgress(a, payload));
  if (name === "lumber:take" && payload)
    apply((a) => takeStackProgress(a, payload));
  if (name === "lumber:stack")
    apply((a) =>
      stackLogsProgress(
        a,
        { x: s.playerSnapshot.x, z: s.playerSnapshot.z },
        s.playerSnapshot.heading,
      ),
    );
  if (name === "lumber:rack" && payload)
    apply((a) => toggleChainsawRack(a, payload));
}

/** Where a fleet machine really is: a towed trailer moves live, outside the save. */
const livePosition = (v: AdventureProgress["fleet"][string]) =>
  trailerTransforms.get(v.id)?.position ?? v.position;

/** Every farm E prompt (fields, grain, elevator, silo) routes here. */
const FARM_KINDS = new Set([
  "field-buy",
  "field-crop",
  "field-info",
  "grain-unload",
  "grain-sell",
  "grain-prices",
  "silo-store",
  "silo-take",
  "silo-info",
]);

/**
 * Run one farm prompt. The id carries its target after the first colon.
 *
 * Field work happens many times a second in Fields.tsx, so every action here
 * saves that live work first: a sale always counts the grain you just cut.
 */
export function runFarmAction(kind: string, id: string) {
  const store = useFourWheeler3dStore.getState();
  const target = id.slice(id.indexOf(":") + 1);
  flushFields();
  const day = store.progress.day;
  switch (kind) {
    case "field-buy":
      transact((p) => buyField(p, target));
      return;
    case "field-crop": {
      // Tap to cycle through the seed you own; the next sowing plants it.
      const def = findField(target);
      const a = store.progress.adventure;
      const saved = a.fields[target];
      if (!def || !saved?.owned) return;
      // Seed from a Seed Big Bag plants any crop (lib/farmHopper.ts).
      const universal = hasUniversalSeed(a);
      const owned = universal
        ? [...CROPS]
        : CROPS.filter((c) => seedBags(a.inventory, c.id) > 0);
      if (!owned.length) {
        store.setHint(
          "Buy seed at the Anything Store or the Farm Equipment store, then come back to pick it!",
        );
        return;
      }
      const at = owned.findIndex((c) => c.id === saved.cropId);
      const next = owned[(at + 1) % owned.length];
      store.updateProgress((p) => ({
        ...p,
        adventure: {
          ...p.adventure,
          fields: {
            ...p.adventure.fields,
            [target]: {
              ...p.adventure.fields[target],
              cropId: next.id as CropId,
              // A half-used bag of another seed stays in the shed.
              seedLeft:
                p.adventure.fields[target].cropId === next.id
                  ? p.adventure.fields[target].seedLeft
                  : 0,
            },
          },
        },
      }));
      store.setHint(
        universal && seedBags(a.inventory, next.id) === 0
          ? `Field ${def.number} will grow ${next.emoji} ${next.label}. Fill a seeder from a Seed Big Bag and sow!`
          : `Field ${def.number} will grow ${next.emoji} ${next.label}. You have ${seedBags(a.inventory, next.id)} bag${seedBags(a.inventory, next.id) === 1 ? "" : "s"}. Hitch a seeder!`,
      );
      return;
    }
    case "field-info": {
      const def = findField(target);
      const field = def ? liveField(def.id) : undefined;
      const crop = findCrop(field?.cropId);
      if (!def || !field || !crop || !hasCrop(field)) return;
      const progress = fieldProgress(field);
      const daysLeft = Math.max(0, crop.growthDays - (day - field.sownDay));
      store.setHint(
        progress.ripe
          ? `Field ${def.number}: the ${crop.label.toLowerCase()} is ripe! Drive a combine over it.`
          : `Field ${def.number}: ${crop.label} is ${Math.round(progress.grown * 100)}% grown. Ripe in about ${daysLeft} day${daysLeft === 1 ? "" : "s"}!`,
      );
      return;
    }
    case "grain-unload": {
      const [from, to] = target.split(":");
      transact((p) => moveGrain(p, from, to));
      return;
    }
    case "grain-sell":
      transact((p) => sellGrain(p, target, day));
      return;
    case "grain-prices":
      useFarmUi.setState({ priceBoard: true });
      return;
    case "silo-store":
      transact((p) => storeGrain(p, target));
      return;
    case "silo-take":
      transact((p) => takeGrain(p, target));
      return;
    case "silo-info": {
      const silo = store.progress.adventure.silo;
      const lines = Object.entries(silo)
        .filter(([, liters]) => liters > 0)
        .map(
          ([crop, liters]) =>
            `${litersLabel(liters)} ${findCrop(crop)?.label ?? crop}`,
        );
      store.setHint(
        lines.length
          ? `The silo holds ${lines.join(", ")}. Bring a grain trailer to take some out.`
          : "The silo is empty. Bring grain here to save it for a better price!",
      );
      return;
    }
  }
}

export function interact() {
  const store = useFourWheeler3dStore.getState(),
    s = useAdventureSession.getState(),
    i = s.interaction;
  if (store.mode === "interior") {
    s.requestAction(i?.kind === "interior" ? i.id : "home:exit");
    return;
  }
  if (i?.kind === "camper") {
    s.requestAction("home:camper", i.id);
    return;
  }
  // "🚶 Go inside" a big jet at its airstair (lib/jetCabins.ts).
  if (i?.kind === "jet-door") {
    s.requestAction("home:jet", i.id.slice("jetdoor:".length));
    return;
  }
  // Fill up at a Bucky's pump, or charge at a charger (components/Buckys.tsx).
  if (i?.kind === "fuel") {
    s.requestAction("buckys:fill", i.id);
    return;
  }
  if (i?.kind === "live-train" && store.mode === "foot" && i.ready) {
    s.requestAction("rail:board");
    return;
  }
  // The toy hauler's vault (lib/toyHauler.ts): the next step at the back.
  if (i?.kind === "toyhauler") {
    const [, command, id, ...ride] = i.id.split(":");
    s.requestAction(`toyhauler:${command}`, JSON.stringify({ id, ride: ride.length ? ride.join(":") : undefined }));
    return;
  }
  // The back of a truck or trailer (lib/backDoors.ts): "back:toggle:<id>".
  if (i?.kind === "back") {
    s.requestAction("back:toggle", i.id.slice("back:toggle:".length));
    return;
  }
  // A car door, trunk or frunk (lib/carDoors.ts): open it, shut it, or sit down.
  if (i?.kind === "cardoor") {
    const c = parseCarDoorId(i.id);
    if (c) s.requestAction(`cardoor:${c.what}`, `${c.fleetId}:${c.part}`);
    return;
  }
  // A roadside cool spot (lib/roadside.ts): find it, climb it, or look.
  if (i?.kind === "roadside") {
    const [, command, id] = i.id.split(":");
    s.requestAction(`roadside:${command}`, id);
    return;
  }
  // The Marina dock tram (components/DockTram.tsx).
  if (i?.kind === "tram" && store.mode === "foot") {
    s.requestAction(i.id === "tram:call" ? "tram:call" : "tram:open");
    return;
  }
  // The hitch lives on the activity bus, so E just asks for the same toggle T does.
  if (i?.kind === "trailer" && store.mode === "vehicle") {
    s.requestAction("activity:hitch");
    return;
  }
  if (i?.kind === "property") {
    const [, command, plot, slot] = i.id.split(":");
    s.requestAction(`property:${command}`, `${plot}:${slot}`);
    return;
  }
  if (store.mode === "stand") {
    s.requestAction("hunt:leave");
    return;
  }
  if (store.mode === "train") {
    s.requestAction("rail:exit");
    return;
  }
  if (store.mode === "mount") {
    s.requestAction(
      s.mountId?.startsWith("horse-") ? "farm:ride" : "hunt:leave",
    );
    return;
  }
  // Pour one bag of grass seed into the spreader (lib/grassSeed.ts).
  if (
    i?.kind === "spreader-fill" &&
    (store.mode === "foot" || store.mode === "vehicle")
  ) {
    const result = fillSpreader(
      store.progress.adventure,
      i.id.slice(i.id.indexOf(":") + 1),
    );
    if (result) {
      store.updateProgress((p) => ({ ...p, adventure: result.adventure }));
      store.setHint(result.message);
    }
    return;
  }
  // Pour one FS25 big bag into a seeder or sprayer (lib/farmHopper.ts).
  if (
    i?.kind === "hopper-fill" &&
    (store.mode === "foot" || store.mode === "vehicle")
  ) {
    flushFields();
    const result = fillHopper(
      useFourWheeler3dStore.getState().progress.adventure,
      i.id.slice(i.id.indexOf(":") + 1),
    );
    if (result) {
      store.updateProgress((p) => ({ ...p, adventure: result.adventure }));
      store.setHint(result.message);
    }
    return;
  }
  // Lumber prompts carry what they act on in the id, after the colon.
  if (i?.kind.startsWith("lumber") && store.mode === "foot") {
    const [kind, target] = [i.kind, i.id.slice(i.id.indexOf(":") + 1)];
    s.requestAction(LUMBER_ACTIONS[kind], target);
    return;
  }
  if (i?.kind === "vehicle" && store.mode === "foot") {
    boardVehicle(i.id);
    return;
  }
  if (i?.kind === "locked-aircraft") {
    offerAircraft(i.id);
    return;
  }
  // A showpiece opens the look-at window, with its own paint, parts and price.
  if (i?.kind === "display" && store.mode === "foot") {
    s.setViewingDisplay(i.id);
    return;
  }
  // A package on a shelf opens its own look-at window, with a way to buy it.
  if (i?.kind === "shelf" && store.mode === "foot") {
    s.setViewingItem(i.id.slice("shelf:".length));
    return;
  }
  // The Mudfest hill winch: hook post at the bottom, tower at the top.
  if (i?.kind === "hill-winch") {
    s.requestAction("activity:hill-winch", i.id);
    return;
  }
  // Yard toys and horses live outside DESTINATIONS, so they route straight to their action.
  // Practice targets: set one up where you stand, or pick the nearest one up.
  if (i?.kind === "hunt:target" && store.mode === "foot") {
    s.requestAction("hunt:target");
    return;
  }
  if ((i?.kind === "play" || i?.kind === "horse") && store.mode === "foot") {
    if (Math.abs(s.playerSnapshot.speed) > 3) {
      store.setHint("Stop here to use this.");
      return;
    }
    if (i.kind === "play") {
      const action = playAction(i.id);
      if (action) s.requestAction(action, i.id);
      return;
    }
    if (!i.ready) {
      store.setHint("This horse needs a saddle. Buy one at the saddle shop.");
      return;
    }
    const horse = store.progress.adventure.horses.find((h) => h.id === i.id);
    s.requestAction(horse?.saddle ? "farm:ride" : "farm:saddle", i.id);
    return;
  }
  // Farm prompts work on foot or from the driver's seat, so a tap on the E
  // button buys a field, unloads, sells or stores grain on a phone or iPad.
  if (
    i &&
    FARM_KINDS.has(i.kind) &&
    (store.mode === "foot" || store.mode === "vehicle")
  ) {
    if (
      !i.kind.endsWith("-info") &&
      i.kind !== "grain-prices" &&
      Math.abs(s.playerSnapshot.speed) > 3
    ) {
      store.setHint("Stop here to use this.");
      return;
    }
    runFarmAction(i.kind, i.id);
    return;
  }
  // Walk up to a cow and press E. HomeLife owns the milking itself, including
  // the "buy a bucket at the bucket shop" hint when there is no bucket yet.
  if (i?.kind === "cow" && store.mode === "foot") {
    s.requestAction("farm:milk");
    return;
  }
  if (i?.ready && i.kind !== "vehicle") {
    if (Math.abs(s.playerSnapshot.speed) > 3) {
      store.setHint("Stop here to use this.");
      return;
    }
    const destination = DESTINATIONS.find((d) => d.id === i.id);
    if (
      !destination ||
      distanceTo(s.playerSnapshot, destination) > destination.radius
    )
      return;
    if (destination.kind === "stand") {
      s.requestAction("hunt:climb", i.id);
      return;
    }
    if (destination.kind === "sell") {
      s.openPanel("sell", destination.id);
      return;
    }
    if (destination.kind === "dog") {
      s.requestAction("dog:feed");
      return;
    }
    if (destination.kind === "wash") {
      s.requestAction("activity:wash");
      return;
    }
    if (destination.kind === "launch") {
      s.openPanel("space");
      return;
    }
    // GPS-only places have nothing to open.
    if (destination.kind === "place") return;
    s.openPanel(destination.kind, i.id);
    return;
  }
  if (["vehicle", "boat", "aircraft"].includes(store.mode)) exitVehicle();
  else store.setHint("Walk closer to a ride, store, or activity.");
}
export function AdventureRuntime({ controls }: { controls: GameControls }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  // The saw is running: the tree comes down when this reaches zero.
  const sawing = useRef<{
    id: string;
    x: number;
    z: number;
    left: number;
  } | null>(null);
  const elapsed = useRef(0),
    saveElapsed = useRef(0),
    deliveryElapsed = useRef(0),
    seenAction = useRef(0);
  // The dog is out on a fetch: run to the item, pause, then bring it home.
  const fetching = useRef<{
    id: string;
    phase: "out" | "wait" | "back";
    wait: number;
  } | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const target = window as Window & { __fw3dWorld?: unknown };
    const handle = {
      state: () => ({
        mode: useFourWheeler3dStore.getState().mode,
        progress: useFourWheeler3dStore.getState().progress,
        session: useAdventureSession.getState(),
      }),
      // Visible meshes per named top-level group, for draw-call budgets.
      meshBudget: () => {
        const out: Record<string, { meshes: number; tris: number }> = {};
        const frustum = new THREE.Frustum().setFromProjectionMatrix(
          new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
        );
        const walk = (o: THREE.Object3D, label: string, depth: number) => {
          if (!o.visible) return;
          const name = depth <= 4 && o.name ? o.name.replace(/[-_]?\d+$/, "") : label;
          const m = o as THREE.Mesh;
          if (m.isMesh && (!m.geometry.boundingSphere || frustum.intersectsObject(m) || !m.frustumCulled)) {
            const g = m.geometry;
            const tris = (g.index ? g.index.count : (g.getAttribute("position")?.count ?? 0)) / 3;
            const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
            const e = (out[name] ??= { meshes: 0, tris: 0 });
            e.meshes++;
            e.tris += tris * inst;
          }
          for (const c of o.children) walk(c, name, depth + 1);
        };
        walk(scene, "scene", 0);
        return Object.entries(out).sort((x, y) => y[1].meshes - x[1].meshes).slice(0, 40);
      },
      renderInfo: () => ({
        calls: gl.info.render.calls,
        triangles: gl.info.render.triangles,
        geometries: gl.info.memory.geometries,
        textures: gl.info.memory.textures,
      }),
      // `y` (optional) drops you at that height, e.g. onto a ramp's deck.
      teleport: (x: number, z: number, heading = 0, y?: number) => {
        if (![x, z, heading].every(Number.isFinite)) return;
        const mode = useFourWheeler3dStore.getState().mode;
        useAdventureSession
          .getState()
          .relocate(
            { x, y: Number.isFinite(y) ? (y as number) : heightAt(x, z) + (mode === "vehicle" ? 1.1 : 0.1), z },
            heading,
          );
      },
    };
    target.__fw3dWorld = handle;
    return () => {
      if (target.__fw3dWorld === handle) delete target.__fw3dWorld;
    };
  }, [gl, scene, camera]);
  useEffect(() => {
    const save = () => saveRiderPosition();
    window.addEventListener("pagehide", save);
    const unsubscribe = useFourWheeler3dStore.subscribe((state, previous) => {
      if (state.isPaused && !previous.isPaused) save();
    });
    return () => {
      window.removeEventListener("pagehide", save);
      unsubscribe();
    };
  }, []);
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState(),
      s = useAdventureSession.getState();
    if (!store.hasStarted || store.isPaused) return;
    if (store.mode === "space" || store.mode === "planet") return;
    const pending = pendingFootRelocation(store.mode, s);
    const dt = Math.min(delta, 0.1),
      p = pending?.position ?? playerPos.current,
      q = playerQuat.current;
    // The chainsaw runs for a beat and then the tree falls into logs.
    if (sawing.current) {
      sawing.current.left -= dt;
      if (sawing.current.left <= 0) {
        const cut = sawing.current;
        sawing.current = null;
        store.updateProgress((prev) => ({
          ...prev,
          adventure: fellTreeProgress(prev.adventure, cut.id, cut),
        }));
        store.setHint("Timber! Grab the logs, each one sells for $100.");
      }
    }
    elapsed.current += dt;
    saveElapsed.current += dt;
    deliveryElapsed.current += dt;
    if (elapsed.current >= 0.1) {
      elapsed.current = 0;
      const heading =
        pending?.heading ??
        Math.atan2(
          2 * (q.w * q.y + q.x * q.z),
          1 - 2 * (q.x * q.x + q.y * q.y),
        );
      useAdventureSession.setState({
        playerSnapshot: {
          x: p.x,
          y: p.y,
          z: p.z,
          heading,
          speed: pending ? 0 : playerSpeedRef.current,
        },
      });
      const near = nearbyDestination(p);
      const vehicle =
        // No "Ride" prompt while flying through the air after a tree crash.
        store.mode === "foot" && !flying()
          ? Object.values(store.progress.adventure.fleet)
              .filter(
                (v) =>
                  canBoardFleetVehicle(store.progress.adventure, v.id) &&
                  canBoardPropertyVehicle(store.progress.adventure, v.id) &&
                  distanceTo(p, v.position) <= boardReach(v.type),
              )
              .sort(
                (a, b) => distanceTo(p, a.position) - distanceTo(p, b.position),
              )[0]
          : undefined;
      const property = nearbyPropertyInteraction(
        store.progress.adventure,
        useAdventureSession.getState().playerSnapshot,
        store.mode,
      );
      const camper = nearbyCamper(
        store.progress.adventure,
        { x: p.x, y: p.y, z: p.z },
        store.mode,
      );
      const jetDoor = nearbyJetDoor(store.progress.adventure, p, store.mode);
      // Riding along in a friend's ride (multiplayer): the seat buttons only.
      const next = rideAlong.active ? null : nearestInteraction([
        property,
        store.mode === "foot" &&
        store.progress.adventure.trainOwned &&
        s.rail &&
        Math.hypot(
          p.x - s.rail.position.x,
          p.y - s.rail.position.y,
          p.z - s.rail.position.z,
        ) <= RAIL_BOARD_RANGE
          ? {
              id: "live-train",
              label: "Climb aboard train",
              icon: "▥",
              kind: "live-train",
              distance: Math.hypot(
                p.x - s.rail.position.x,
                p.y - s.rail.position.y,
                p.z - s.rail.position.z,
              ),
              ready: true,
            }
          : null,
        camper
          ? {
              id: camper.id,
              label: `Enter ${rvRoomKind(camper.type) === "rv" ? "RV" : "camper"}`,
              icon: "⌂",
              kind: "camper",
              distance: distanceTo(p, camper.position),
              ready: true,
            }
          : null,
        jetDoor
          ? {
              id: `jetdoor:${jetDoor.id}`,
              label: "🚶 Go inside",
              icon: "⌂",
              kind: "jet-door",
              distance: 0.5,
              ready: true,
            }
          : null,
        vehicle
          ? null
          : lockedAircraftInteraction(store.progress.adventure, p, store.mode),
        vehicle
          ? {
              id: vehicle.id,
              label: getInLabel(militarySpec(vehicle.type)?.label ?? rideLabelFor(vehicle)),
              icon: "↗",
              kind: "vehicle",
              distance: distanceTo(p, vehicle.position),
              ready: true,
            }
          : null,
        // The Space Launch prompt never takes E from a closer ride (the
        // starter helicopter parks right beside the launch tower).
        near && !rideBeatsPlace(near, vehicle, p)
          ? {
              id: near.id,
              label: near.label,
              icon: near.icon,
              kind: near.kind,
              distance: distanceTo(p, near),
              ready: true,
            }
          : null,
        vehicle ? null : sceneryRideInteraction(p, store.progress.adventure, store.mode),
        tramInteraction(p, store.mode),
        roadsideInteraction(p, store.mode, store.progress.adventure, heightAt),
        toyHaulerInteraction(store.progress.adventure, p, store.mode),
        // The back of a truck or trailer you are standing at (lib/backDoors.ts).
        // ...and at other players' rides too (multiplayer: lib/remoteCars.ts).
        backInteraction(withRemoteCars(store.progress.adventure), p, store.mode),
        // A car door or trunk you are standing at (lib/carDoors.ts).
        carDoorInteraction(withRemoteCars(store.progress.adventure), p, store.mode, (id, seat) =>
          isRemoteCar(id) ? remoteSeatTaken(id, seat) : seatTaken(useCarSeats.getState(), id, seat),
        ),
        ...lumberInteractions(p, store.mode, store.progress.adventure),
        trailerInteraction(
          withLiveRide(
            store.progress.adventure,
            store.mode === "vehicle" ? useAdventureSession.getState().playerSnapshot : null,
          ),
          store.mode,
        ),
        displayInteraction(p, store.mode),
        shelfInteraction(p, store.mode),
        playInteraction(p, store.mode),
        hillWinchInteraction(p, store.mode),
        targetInteraction(
          p,
          store.progress.adventure.hunting,
          store.progress.adventure.inventory,
          store.mode,
        ),
        horseInteraction(
          p,
          store.progress.adventure.horses,
          store.progress.adventure.inventory,
          store.mode,
        ),
        cowInteraction(
          p,
          store.mode,
          store.progress.adventure.bucket,
          s.milking ? s.milking.progress : false,
        ),
        fieldSignInteraction(p, store.mode, store.progress.adventure),
        grainUnloadInteraction(
          store.progress.adventure,
          store.mode,
          p,
          livePosition,
        ),
        elevatorInteraction(
          store.progress.adventure,
          store.mode,
          p,
          store.progress.day,
          livePosition,
        ),
        siloInteraction(store.progress.adventure, store.mode, p, livePosition),
        spreaderInteraction(
          store.progress.adventure,
          store.mode,
          p,
          livePosition,
        ),
        // FS25 big bags into a seeder or sprayer hopper (lib/farmHopper.ts).
        hopperInteraction(
          store.progress.adventure,
          store.mode,
          p,
          livePosition,
        ),
        // Bucky's gas pumps and EV chargers (lib/fuelStops.ts).
        fuelInteraction(store.progress.adventure, store.mode, p),
      ]);
      if (
        store.mode !== "interior" &&
        // The label changes on its own (a horse gets saddled), so watch it too.
        (next?.id !== s.interaction?.id ||
          next?.ready !== s.interaction?.ready ||
          next?.label !== s.interaction?.label)
      ) {
        s.setInteraction(next);
        // The rack asks the question out loud the first time you walk up.
        if (next?.kind === "lumber-rack" && next.label.startsWith("Put"))
          store.setHint(
            isCoarsePointer()
              ? "Put your chainsaw on the rack? Tap the button."
              : "Put your chainsaw on the rack? Press L or tap the button.",
          );
      }
      // A carcass the player already collected leaves no marker to chase.
      const live = useAdventureSession.getState().retrievables;
      const pruned = pruneRetrievables(
        live,
        store.progress.adventure.hunting.carcasses,
      );
      if (pruned !== live)
        useAdventureSession.setState({ retrievables: pruned });
      if (
        store.mode !== "interior" &&
        s.waypoint &&
        distanceTo(p, s.waypoint) < 2.5
      ) {
        store.setHint(`You’ve arrived at ${s.waypoint.label}.`);
        s.setWaypoint(null);
      }
      if (store.mode !== "interior" && s.panel && s.panelId) {
        const d = DESTINATIONS.find((d) => d.id === s.panelId);
        if (
          s.panel === "land"
            ? !canManageProperty(store.progress.adventure, s.panelId, p)
            : d && distanceTo(p, d) > d.radius + 4
        )
          s.openPanel(null);
      }
    }
    // The dog fetch: run out to the item, a beat to pick it up, then home to you.
    const fetch = fetching.current;
    if (fetch) {
      const item = useAdventureSession
        .getState()
        .retrievables.find((r) => r.id === fetch.id);
      if (!item) {
        // The prize is gone, so never leave the dog standing out there.
        fetching.current = null;
        useAdventureSession.setState({ dogTarget: null });
      } else if (s.dogPosition) {
        const atItem = Math.hypot(
          s.dogPosition.x - item.position.x,
          s.dogPosition.z - item.position.z,
        );
        const atPlayer = Math.hypot(
          s.dogPosition.x - p.x,
          s.dogPosition.z - p.z,
        );
        if (fetch.phase === "out" && atItem < 1.6) {
          fetch.phase = "wait";
          fetch.wait = 1;
        } else if (fetch.phase === "wait") {
          fetch.wait -= dt;
          if (fetch.wait <= 0) fetch.phase = "back";
        } else if (fetch.phase === "back") {
          if (
            !s.dogTarget ||
            Math.hypot(s.dogTarget.x - p.x, s.dogTarget.z - p.z) > 0.5
          )
            useAdventureSession.setState({
              dogTarget: { x: p.x, y: p.y, z: p.z },
            });
          if (atPlayer < 2) {
            // Same reward path the player would have used on foot.
            store.updateProgress((prev) => ({
              ...prev,
              adventure: retrieveCarcass(prev.adventure, item.id),
            }));
            fetching.current = null;
            useAdventureSession.setState({
              dogTarget: null,
              retrievables: clearRetrievable(
                useAdventureSession.getState().retrievables,
                item.id,
              ),
            });
            store.setHint(`Good dog! ${item.label} delivered.`);
          }
        }
      }
    }
    if (saveElapsed.current >= 5) {
      saveElapsed.current = 0;
      if (Math.abs(playerSpeedRef.current) > 0.2) saveRiderPosition();
    }
    if (deliveryElapsed.current >= 1) {
      const seconds = deliveryElapsed.current;
      deliveryElapsed.current = 0;
      for (const kind of ["delivery", "helperTask"] as const) {
        const current = useFourWheeler3dStore.getState().progress;
        if (current.adventure[kind]) {
          const result =
            kind === "delivery"
              ? advanceDelivery(
                  current,
                  seconds,
                  deliveryOrigin(useAdventureSession.getState()),
                )
              : advanceHelper(
                  current,
                  seconds,
                  deliveryOrigin(useAdventureSession.getState()),
                );
          if (result.ok) {
            result.patch.adventure = groundDeliveredFleet(
              current.adventure,
              result.patch.adventure,
            );
            store.updateProgress((prev) => ({ ...prev, ...result.patch }));
            const order = current.adventure[kind]?.offerId;
            if (
              !result.patch.adventure[kind] &&
              order &&
              findOffer(order)?.kind === "aircraft-package"
            ) {
              store.setHint(result.message);
              announceAircraft();
            } else if (!result.patch.adventure[kind]) {
              store.setHint(result.message);
              const newest = Object.values(result.patch.adventure.fleet).at(-1);
              if (newest && !current.adventure.fleet[newest.id])
                s.setWaypoint({
                  id: newest.id,
                  label: "Your delivery",
                  ...newest.position,
                });
            }
          }
        }
      }
    }
    // Stuck hints: gas held but going nowhere, a plane that will not lift
    // off, or flying at the ceiling. Never while a window or card is open.
    {
      const craft =
        store.progress.adventure.fleet[
          store.progress.adventure.activeVehicleId ?? ""
        ];
      const tune = craft ? transportTuning(craft.type) : null;
      const values = controls.getControlValues();
      const stuck = stepStuck(
        gameStuckTracker,
        {
          mode: store.mode,
          busy: Boolean(
            s.panel ||
              s.confirmBuy ||
              s.viewingItem ||
              s.viewingDisplay ||
              s.starved ||
              useHelpState.getState().aircraftReady ||
              useHelpState.getState().aircraftOffer,
          ),
          throttle: values.throttle,
          brake: values.brake,
          speed: s.playerSnapshot.speed,
          gear: s.gear,
          altitude:
            s.playerSnapshot.y -
            Math.max(0, heightAt(s.playerSnapshot.x, s.playerSnapshot.z)) -
            (tune?.deckHeight ?? 0),
          height: s.playerSnapshot.y,
          helicopter: Boolean(tune?.helicopter),
          // Bogged in a pit, or spinning on the Mudfest hill (which gives
          // its own hill-winch hint): no "flip back over" hint.
          stuckInMud:
            isMudStuck(store.progress.adventure.activeVehicleId ?? "") ||
            onMudfestHill(s.playerSnapshot.x, s.playerSnapshot.z),
        },
        dt,
        Date.now(),
      );
      if (stuck) store.setHint(STUCK_HINTS[stuck]);
      // Hints for the newer things (lib/featureHints.ts): the pumps, the
      // Roadster, the stunt ramp, the seed spreader and the growing grass.
      else {
        const me = s.playerSnapshot;
        const a = store.progress.adventure;
        const growth =
          store.mode === "foot"
            ? seededGrowthAt(a.seededGrass, me.x, me.z, gameHour(store.progress.day, store.clock))
            : null;
        const tip = stepFeatureHints(
          gameFeatureTracker,
          {
            busy: Boolean(s.panel || s.confirmBuy || s.viewingItem || s.viewingDisplay || s.starved),
            mode: store.mode,
            speed: me.speed,
            rideType: craft?.type,
            fuelKind: craft ? fuelKindFor(craft.type) : undefined,
            gauge: craft?.fuel,
            atGasPump: atGasPump(me.x, me.z),
            atCharger: atCharger(me.x, me.z),
            onStuntLane: onStuntLane(me.x, me.z),
            fansOn: useRoadsterFx.getState().fans,
            spreaderPrompt:
              s.interaction?.kind === "spreader-fill" && (a.inventory[GRASS_SEED_KEY] ?? 0) > 0,
            onGrowingGrass: growth !== null && growth < 1,
          },
          dt,
          Date.now(),
        );
        if (tip) store.setHint(FEATURE_HINTS[tip]);
      }
    }
    if (controls.takeOneShot("interact")) interact();
    // L is the chainsaw rack key, so a kid can stow the saw without hunting
    // for the right prompt.
    if (controls.takeOneShot("lumber")) {
      const rack = s.interaction;
      if (rack?.kind === "lumber-rack")
        runLumberAction("lumber:rack", rack.id.slice(rack.id.indexOf(":") + 1));
      else store.setHint("Stand next to your ride to use the chainsaw rack.");
    }
    if (s.action && s.action.id !== seenAction.current) {
      seenAction.current = s.action.id;
      const action = s.action;
      if (action.name === "world:interact") interact();
      if (action.name.startsWith("lumber:")) {
        if (action.name === "lumber:cut" && action.payload) {
          const [, x, z] = action.payload.split(":");
          if (sawing.current) store.setHint("Your saw is already running!");
          else {
            sawing.current = {
              id: action.payload,
              x: Number(x),
              z: Number(z),
              left: CUT_SECONDS,
            };
            store.setHint("Cutting the tree down...");
          }
        } else runLumberAction(action.name, action.payload);
      }
      if (action.name === "world:exit") exitVehicle();
      if (action.name === "world:retrieve") {
        const session = useAdventureSession.getState();
        const item = nearestRetrievable(session.retrievables, p);
        if (!store.progress.adventure.dog.alive)
          store.setHint("You don't have a dog right now. Get a new puppy first!");
        else if (fetching.current || session.dogTarget)
          store.setHint("Your dog is already fetching!");
        else if (!item) store.setHint("Nothing to fetch yet.");
        else {
          fetching.current = { id: item.id, phase: "out", wait: 0 };
          useAdventureSession.setState({
            dogTarget: {
              ...item.position,
              y: heightAt(item.position.x, item.position.z),
            },
          });
          store.setHint("Go get it, buddy!");
        }
      }
      if (action.name === "world:drown" || action.name === "world:sink") {
        // The engine is under water, so the ride stops here whatever speed it
        // was doing: clear the snapshot speed so the hop off is never refused.
        setWaterWarning(false);
        const sunkId = store.progress.adventure.activeVehicleId;
        const sunkType = sunkId
          ? store.progress.adventure.fleet[sunkId]?.type
          : null;
        useAdventureSession.setState({
          playerSnapshot: { ...s.playerSnapshot, speed: 0 },
        });
        exitVehicle();
        if (action.name === "world:sink" && sunkId) {
          // Too heavy to fish back out: it is gone from the fleet for good.
          store.updateProgress((prev) => ({
            ...prev,
            adventure: removeSunkVehicle(prev.adventure, sunkId),
          }));
          store.setHint(
            `Your ${sunkType ?? "ride"} sank to the bottom! It is gone for good.`,
          );
        } else
          store.setHint(
            "The engine drowned! Swim back and get a tow, or grab another ride.",
          );
      }
      if (action.name.startsWith("world:switch:")) {
        const id = action.name.slice("world:switch:".length),
          a = store.progress.adventure,
          current = a.fleet[a.activeVehicleId ?? ""],
          target = a.fleet[id];
        if (
          current &&
          target &&
          canSwitchRide(a, id, store.mode, s.playerSnapshot.speed)
        ) {
          parkActive();
          const live =
            useFourWheeler3dStore.getState().progress.adventure.fleet[
              current.id
            ];
          store.updateProgress((p) => ({
            ...p,
            adventure: {
              ...p.adventure,
              fleet: {
                ...p.adventure.fleet,
                [current.id]: {
                  ...live,
                  position: positionXYZ(target.position),
                  heading: target.heading,
                  parked: true,
                },
                [id]: {
                  ...target,
                  position: positionXYZ(live.position),
                  heading: live.heading,
                },
              },
            },
          }));
          boardVehicle(id);
        } else
          store.setHint(
            "Stop your ride first and choose an available ride of the same travel class.",
          );
      }
      if (action.name === "world:board" && action.payload)
        boardVehicle(action.payload);
      if (action.name === "world:view-display" && action.payload)
        s.setViewingDisplay(action.payload);
      if (action.name === "world:buy-display" && action.payload)
        buyDisplay(action.payload);
      if (action.name === "world:view-item" && action.payload)
        s.setViewingItem(action.payload);
      if (action.name === "world:buy-item" && action.payload)
        buyItem(action.payload);
      if (action.name === "world:wash") {
        const id = store.progress.adventure.activeVehicleId;
        // The car wash runs its real cycle (components/CarWash.tsx), at home
        // or at Mudfest.
        if (
          id &&
          DESTINATIONS.some(
            (d) => d.kind === "wash" && distanceTo(p, d) < d.radius,
          )
        )
          washLive.request = true;
      }
    }
  });
  return null;
}
