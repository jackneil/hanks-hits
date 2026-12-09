"use client";

/**
 * The Mega Yacht's own actions (lib/yacht.ts, lib/yachtTrip.ts):
 *  - yacht:deck   climb onto the yacht's deck (from beside it, or out of the cabin)
 *  - yacht:home   send the toy you're riding home (the side-by-side by water ferry)
 *  - yacht:land   bring the helicopter straight down where it is
 *  - yacht:stop   cancel a trip home
 *  - yacht:stow   (from Transport) a toy arrived home: lift it aboard, you onto the deck
 * and the little water ferry that fetches the side-by-side from the shore.
 * The existing launch/cabin/helm actions stay in components/TransportActions.tsx.
 */
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import type { AdventureProgress } from "../lib/adventureTypes";
import { loadYachtToy, transportTuning } from "../lib/transport";
import { heightAt } from "../lib/terrain";
import {
  ferryShorePoint,
  helipadWorld,
  homeApproach,
  yachtOfToy,
  yachtToWorld,
} from "../lib/yacht";
import { FERRY_LOAD_SECONDS, ferryPhase, flyHomeTrip, useYachtTrip } from "../lib/yachtTrip";
import { parkedPose, tuningFor } from "../lib/vehicles";
import { VehicleModel } from "./models";

/** Put the player on a yacht's deck (amidships), on foot, free to walk. */
export function boardYachtDeck(yachtId: string) {
  const store = useFourWheeler3dStore.getState(),
    session = useAdventureSession.getState();
  const yacht = store.progress.adventure.fleet[yachtId];
  if (!yacht || yacht.type !== "yacht") return;
  const tune = transportTuning("yacht");
  const keep = session.transport?.vehicleId === yachtId ? session.transport : null;
  store.updateProgress((p) => ({
    ...p,
    currentVehicle: "yacht",
    adventure: {
      ...p.adventure,
      activeVehicleId: yachtId,
      fleet: { ...p.adventure.fleet, [yachtId]: { ...p.adventure.fleet[yachtId], parked: true } },
    },
  }));
  // The deck walker reads which boat it is on from here (components/Player.tsx).
  useAdventureSession.setState({
    interior: null,
    panel: null,
    transport: keep ?? {
      vehicleId: yachtId,
      speed: 0,
      altitude: 0,
      netDeployed: false,
      anchorDown: true,
      lightsOn: false,
      canopyOpen: false,
    },
  });
  const spot = yachtToWorld(yacht, 0, tune.deckHeight + 0.1, -tune.length * 0.1);
  session.relocate(spot, yacht.heading);
  store.setMode("deck");
  store.setHint("🚶 On deck! Walk around, fish, or tap a button to go in the cabin or ride a toy.");
}

/** The side-by-side is lifted aboard right away; the ferry brings its picture home. */
function stowToy(a: AdventureProgress, toyId: string, yachtId: string): AdventureProgress {
  const adventure = structuredClone(a);
  const yacht = adventure.fleet[yachtId];
  adventure.fleet[toyId] = { ...adventure.fleet[toyId], position: { ...yacht.position }, parked: true };
  yacht.cargo = [...new Set([...yacht.cargo, toyId])];
  adventure.activeVehicleId = yachtId;
  return adventure;
}

export function YachtRuntime() {
  const seen = useRef(useAdventureSession.getState().action?.id ?? -1);
  useEffect(() => {
    const handle = () => {
      const session = useAdventureSession.getState(),
        action = session.action;
      if (!action || action.id === seen.current || !action.name.startsWith("yacht:")) return;
      seen.current = action.id;
      const store = useFourWheeler3dStore.getState();
      if (!store.hasStarted || store.isPaused) return;
      const a = store.progress.adventure;
      const command = action.name.slice(6);
      if (command === "deck") {
        const id = action.payload ?? a.activeVehicleId ?? "";
        const yacht = a.fleet[id];
        if (!yacht || yacht.type !== "yacht") return;
        const me = session.playerSnapshot;
        const inside = session.interior?.id === id;
        if (!inside && store.mode === "foot" && Math.hypot(me.x - yacht.position.x, me.z - yacht.position.z) > 14) {
          store.setHint("Walk up to your yacht to climb aboard.");
          return;
        }
        boardYachtDeck(id);
        return;
      }
      if (command === "stop") {
        useYachtTrip.getState().set({ trip: null });
        store.setHint("OK! You're in control.");
        return;
      }
      const rideId = command === "stow" ? (JSON.parse(action.payload ?? "{}") as { id?: string }).id : a.activeVehicleId;
      if (!rideId) return;
      const owner = yachtOfToy(a, rideId);
      if (!owner) {
        store.setHint("That's not one of the yacht's toys.");
        return;
      }
      const { yacht, toy } = owner;
      if (command === "land") {
        if (toy.type !== "heli" || store.mode !== "aircraft") return;
        useYachtTrip.getState().set({ trip: { kind: "land", toyId: rideId } });
        store.setHint("🛬 Coming down...");
        return;
      }
      if (command === "home") {
        const me = session.playerSnapshot;
        if (toy.type === "utv") {
          if (store.mode !== "vehicle") return;
          // The ferry comes for it; you wait on the yacht's deck.
          const utv = { x: me.x, y: heightAt(me.x, me.z), z: me.z, heading: me.heading };
          store.updateProgress((p) => ({ ...p, adventure: stowToy(p.adventure, rideId, yacht.id) }));
          useYachtTrip.getState().set({ ferry: { yachtId: yacht.id, utv, t: 0 } });
          boardYachtDeck(yacht.id);
          store.setHint("⛴️ The water ferry is going to fetch your side-by-side!");
          return;
        }
        if (toy.type === "heli") {
          if (store.mode !== "aircraft") return;
          useYachtTrip.getState().set({ trip: flyHomeTrip(rideId, me, helipadWorld(yacht)) });
          store.setHint("🏠 Flying home to the yacht's helipad!");
          return;
        }
        if (store.mode !== "boat") return;
        useYachtTrip.getState().set({ trip: { kind: "sail", toyId: rideId } });
        store.setHint(`🏠 Heading home to the yacht!`);
        return;
      }
      if (command === "stow") {
        const live = JSON.parse(action.payload ?? "{}") as { x?: number; y?: number; z?: number; late?: boolean };
        const here: AdventureProgress = structuredClone(a);
        if (Number.isFinite(live.x) && Number.isFinite(live.z))
          here.fleet[rideId].position = { x: live.x!, y: Math.min(live.y ?? 0, 10), z: live.z! };
        const result = loadYachtToy(here, rideId);
        // Too far to tie up (it took too long getting back)? The crew lifts it
        // aboard anyway: nobody is left going round in circles.
        const adventure = result.ok ? result.adventure : stowToy(here, rideId, yacht.id);
        store.updateProgress((p) => ({ ...p, adventure }));
        boardYachtDeck(yacht.id);
        store.setHint(
          result.ok && !live.late
            ? `${toy.emoji} Your ${toy.label.toLowerCase()} is back aboard! You're on the deck.`
            : `${toy.emoji} The crew brought your ${toy.label.toLowerCase()} the rest of the way. It's back aboard!`,
        );
      }
    };
    return useAdventureSession.subscribe(handle);
  }, []);

  // A trip ends if you leave that ride some other way.
  useFrame(() => {
    const trip = useYachtTrip.getState().trip;
    if (trip && useFourWheeler3dStore.getState().progress.adventure.activeVehicleId !== trip.toyId)
      useYachtTrip.getState().set({ trip: null });
  });
  return <WaterFerry />;
}

const UTV_TUNING = tuningFor("utv");
const UTV_POSE = parkedPose(UTV_TUNING);

/**
 * The little water ferry: a flat barge with a crane arm. It leaves the
 * yacht's stern, crosses to the shore nearest the side-by-side, the
 * side-by-side drives aboard, and it carries it home to the yacht.
 */
function WaterFerry() {
  const ferry = useYachtTrip((s) => s.ferry);
  const barge = useRef<THREE.Group>(null),
    car = useRef<THREE.Group>(null);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, raw) => {
    const run = useYachtTrip.getState().ferry;
    const store = useFourWheeler3dStore.getState();
    if (!run || !barge.current || !car.current) return;
    const yacht = store.progress.adventure.fleet[run.yachtId];
    if (!yacht) {
      useYachtTrip.getState().set({ ferry: null });
      return;
    }
    if (store.hasStarted && !store.isPaused) run.t += Math.min(0.1, raw);
    const home = homeApproach(yacht),
      shore = ferryShorePoint(run.utv);
    const out = Math.hypot(shore.x - home.x, shore.z - home.z);
    const { phase, u } = ferryPhase(run, out);
    const ease = u * u * (3 - 2 * u);
    let x = home.x,
      z = home.z;
    if (phase === "out") {
      x = home.x + (shore.x - home.x) * ease;
      z = home.z + (shore.z - home.z) * ease;
    } else if (phase === "load") {
      x = shore.x;
      z = shore.z;
    } else if (phase === "back") {
      x = shore.x + (home.x - shore.x) * ease;
      z = shore.z + (home.z - shore.z) * ease;
    }
    const heading = Math.atan2(
      (phase === "back" ? home.x - shore.x : shore.x - home.x) || 1e-6,
      (phase === "back" ? home.z - shore.z : shore.z - home.z) || 1e-6,
    );
    barge.current.position.set(x, 0.1 + Math.sin(run.t * 2) * 0.05, z);
    barge.current.rotation.y = heading;
    // The side-by-side waits on the shore, drives aboard, then rides home.
    if (phase === "out") {
      car.current.position.set(run.utv.x, run.utv.y, run.utv.z);
      car.current.rotation.y = run.utv.heading;
    } else {
      barge.current.updateMatrixWorld();
      tmp.set(0, 0.55, 0).applyMatrix4(barge.current.matrixWorld);
      if (phase === "load") {
        const t = Math.min(1, u * (FERRY_LOAD_SECONDS / (FERRY_LOAD_SECONDS - 0.5)));
        car.current.position.set(
          run.utv.x + (tmp.x - run.utv.x) * t,
          run.utv.y + (tmp.y - run.utv.y) * t,
          run.utv.z + (tmp.z - run.utv.z) * t,
        );
        car.current.rotation.y = Math.atan2(tmp.x - run.utv.x, tmp.z - run.utv.z);
      } else {
        car.current.position.copy(tmp);
        car.current.rotation.y = heading;
      }
    }
    if (phase === "done") {
      useYachtTrip.getState().set({ ferry: null });
      store.setHint("🚙 Your side-by-side is back aboard the yacht!");
    }
  });
  if (!ferry) return null;
  return (
    <>
      <group ref={barge} name="yacht-water-ferry">
        {/* Flat deck on two pontoons, with a little wheelhouse and a crane arm. */}
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 1.5, -0.1, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.45, 0.45, 7, 14]} />
            <meshStandardMaterial color="#f0b429" roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.6, 0.2, 6.6]} />
          <meshStandardMaterial color="#5b6670" roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.2, -2.8]} castShadow>
          <boxGeometry args={[1.6, 1.5, 1]} />
          <meshStandardMaterial color="#f2efe6" roughness={0.5} />
        </mesh>
        <mesh position={[0, 1.45, -2.29]}>
          <planeGeometry args={[1.3, 0.6]} />
          <meshStandardMaterial color="#21384a" roughness={0.1} metalness={0.3} />
        </mesh>
        <mesh position={[1.4, 2.2, -2]} rotation={[0.5, 0, 0]} castShadow>
          <boxGeometry args={[0.18, 3.4, 0.18]} />
          <meshStandardMaterial color="#e05a2a" roughness={0.5} />
        </mesh>
        {[-1.7, 1.7].flatMap((x) =>
          [-3.2, 3.2].map((z) => (
            <mesh key={`${x}${z}`} position={[x, 0.7, z]}>
              <cylinderGeometry args={[0.05, 0.05, 0.7, 6]} />
              <meshStandardMaterial color="#c9ccc6" metalness={0.6} />
            </mesh>
          )),
        )}
      </group>
      <group ref={car}>
        <group position={[0, UTV_POSE.chassisY, 0]}>
          <VehicleModel id="utv" tuning={UTV_TUNING} paint="#b8432f" detail="parked" />
        </group>
      </group>
    </>
  );
}
