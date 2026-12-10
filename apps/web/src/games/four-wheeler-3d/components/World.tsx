"use client";

/**
 * Everything inside the Canvas: the sky, the streamed ground, the lake, the
 * hub and the weather. This is a fragment on purpose, so the scene fog
 * attaches to the scene itself.
 *
 * The rider is the ATV: a raycast vehicle with a chase camera behind it. It
 * writes its position into the shared ref, which is what the chunk streamer,
 * the sun light and the weather all follow.
 */

import { SummonRuntime } from "./SummonRuntime";
import { Underwater } from "./Underwater";
import { AutopilotRuntime } from "./AutopilotRuntime";
import { useCallback, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { Physics } from "@react-three/rapier";

import { useFourWheeler3dStore } from "../lib/store";
import { sounds } from "../lib/sounds";
import type { GameControls } from "../hooks/useControls";
import { readDevParams } from "../lib/devParams";
import { heightAt } from "../lib/terrain";
import { useTimeOfDay } from "../hooks/useTimeOfDay";
import { nightFactor, type Weather } from "../lib/dayNight";
import type { FleetVehicle } from "../lib/adventureTypes";

import { ChunkStreamer } from "./ChunkStreamer";
import { Vehicle } from "./Vehicle";
import { Effects } from "./Effects";
import { ChaseCamera, type LandingReport } from "./ChaseCamera";
import { Water } from "./Water";
import { Roads } from "./Roads";
import { Buildings } from "./Buildings";
import { ArmyBuckys, Buckys, BuckysPumps, MiniBuckys } from "./Buckys";
import { LandingCloud, RoadsterKeys } from "./RoadsterFlight";
import { StuntRamp } from "./StuntRamp";
import { SpeedStrip } from "./SpeedStrip";
import { StuntPark } from "./StuntPark";
import { StoreDisplays } from "./StoreDisplays";
import { StoreShelves } from "./StoreShelves";
import { OutdoorEnvironment } from "./OutdoorEnvironment";
import { GameSky } from "./Sky";
import { WeatherEffects } from "./Weather";
import { useAdventureSession } from "../lib/adventureSession";
import { isAirVehicle, isWaterVehicle } from "../lib/catalog";
import { tuningFor, type VehicleId } from "../lib/vehicles";
import { Player } from "./Player";
import { Dog } from "./Dog";
import { AdventureRuntime } from "./AdventureRuntime";
import { Fleet } from "./Fleet";
import { Hunting } from "./Hunting";
import { PracticeTargets } from "./PracticeTargets";
import { Transport, TransportActions } from "./Transport";
import { HomeLife } from "./HomeLife";
import { InteractionMarker } from "./InteractionMarker";
import { DeliveryVisuals } from "./DeliveryVisuals";
import { Properties } from "./Properties";
import { Farm } from "./Farm";
import { Fields } from "./Fields";
import { Race } from "./Race";
import { Fishing } from "./Fishing";
import { Train } from "./Train";
import { Space } from "./Space";
import { Activities } from "./Activities";
import { Lumber } from "./Lumber";
import { Rescue } from "./Rescue";
import { CarryRuntime } from "./CarryRuntime";
import { ArmyRide, armyCameraId } from "./army/ArmyRide";
import { Marina } from "./Marina";
import { Roadside } from "./Roadside";
import { ToyHaulerRuntime } from "./ToyHaulerRuntime";
import { BackDoorRuntime } from "./BackDoorRuntime";
import { CarDoorRuntime } from "./CarDoorRuntime";
import { HarvestRuntime } from "./HarvestRuntime";
import { HarvestFx } from "./HarvestFx";
import { DockTram } from "./DockTram";
import { YachtRuntime } from "./YachtRuntime";
import { ArmyWorld } from "./army/ArmyWorld";
import { isMilitaryType } from "../lib/armyCatalog";
import { savedRider } from "../lib/migration";
import { MultiplayerLayer } from "./multiplayer/MultiplayerLayer";

/** Anything longer in the air than this lands with a real thump. */
const BIG_AIR_SECONDS = 1.2;

export type WorldProps = {
  /** Keyboard, touch and tilt, read once per step. */
  controls: GameControls;
  /** Called every frame with the speed, for the speedometer. */
  onSpeed: (metersPerSecond: number) => void;
  /**
   * The shell holds the game (a shell overlay is open, or the tab is
   * hidden): the physics stand still, like under the game's own pause.
   */
  held?: boolean;
};

/**
 * World itself must not re-render often: every child below it would render
 * again too (the whole scene). The clock ticks every second and the active
 * ride's save entry changes every couple of seconds while driving (fuel,
 * position), so those are read by the small slots below, each standing where
 * its child used to stand, and only that child re-renders.
 */

/** Renders its child with the live session clock (not the saved one; see lib/store.ts). */
function Clocked({ children }: { children: (timeOfDay: number) => ReactNode }) {
  const timeOfDay = useFourWheeler3dStore((state) => state.clock);
  return children(timeOfDay);
}

/**
 * For parts that read the clock only through nightFactor(timeOfDay) (the
 * buildings and the Bucky's lights): they re-render when the night factor
 * changes, at dusk and dawn, not every game minute. Their output is the same
 * for any clock with the same night factor. A part that uses the time for
 * anything else belongs in Clocked.
 */
function NightClocked({ children }: { children: (timeOfDay: number) => ReactNode }) {
  useFourWheeler3dStore((state) => nightFactor(state.clock));
  return children(useFourWheeler3dStore.getState().clock);
}

/** Renders its child with the snow on the ground (it changes every tick while snowing). */
function Snowy({ children }: { children: (snowLevel: number) => ReactNode }) {
  const snowLevel = useFourWheeler3dStore((state) => state.snowLevel);
  return children(snowLevel);
}

/** The ride the player is in, from the save. */
function useActiveRide(): FleetVehicle | null {
  return useFourWheeler3dStore((s) => {
    const id = s.progress.adventure.activeVehicleId;
    return id ? (s.progress.adventure.fleet[id] ?? null) : null;
  });
}

/** Tanks and army rides, or any other land ride, while driving. */
function LandRideSlot({
  controls,
  onSpeed,
  onAir,
  spawn,
}: {
  controls: GameControls;
  onSpeed: (metersPerSecond: number) => void;
  onAir: (seconds: number) => void;
  spawn: [number, number, number];
}) {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const active = useActiveRide();
  if (mode !== "vehicle" || !active) return null;
  return isMilitaryType(active.type) ? (
    <ArmyRide
      key={active.id}
      vehicle={active}
      controls={controls}
      onSpeed={onSpeed}
    />
  ) : (
    <Vehicle
      key={active.id}
      id={tuningFor(active.type).id}
      spawn={
        active.position.y
          ? [active.position.x, active.position.y, active.position.z]
          : spawn
      }
      heading={active.heading}
      speedUpgrade={active.speedUpgrade}
      getControls={controls.getControlValues}
      takeOneShot={controls.takeOneShot}
      onSpeed={onSpeed}
      onAir={onAir}
    />
  );
}

/** A boat or an aircraft while riding it. */
function TransportSlot({
  controls,
  onSpeed,
}: {
  controls: GameControls;
  onSpeed: (metersPerSecond: number) => void;
}) {
  const mode = useFourWheeler3dStore((s) => s.mode);
  const active = useActiveRide();
  if (!active || !["boat", "aircraft"].includes(mode)) return null;
  return (
    <Transport
      // Remount on a mode change: a sea Roadster goes boat → air.
      key={`${active.id}:${mode}`}
      vehicle={active}
      controls={controls}
      onSpeed={onSpeed}
    />
  );
}

/** The chase camera, tuned for the ride you are in. */
function CameraSlot({
  takeOneShot,
  landing,
}: {
  takeOneShot: GameControls["takeOneShot"];
  landing: MutableRefObject<LandingReport>;
}) {
  // Only the type matters here, so a fuel or position save does not re-render it.
  const id = useFourWheeler3dStore((s) => {
    const active = s.progress.adventure.activeVehicleId
      ? s.progress.adventure.fleet[s.progress.adventure.activeVehicleId]
      : null;
    return (
      active && isMilitaryType(active.type)
        ? armyCameraId(active.type)
        : active && !isAirVehicle(active.type) && !isWaterVehicle(active.type)
          ? tuningFor(active.type).id
          : "foot"
    ) as VehicleId;
  });
  return <ChaseCamera id={id} takeOneShot={takeOneShot} landing={landing} />;
}

export function World({ controls, onSpeed, held = false }: WorldProps) {
  const weather = useFourWheeler3dStore(
    (state) => state.progress.weather,
  ) as Weather;
  const mode = useFourWheeler3dStore((s) => s.mode);
  const inSpace = mode === "space" || mode === "planet";
  const paused = useFourWheeler3dStore((s) => s.isPaused || !s.hasStarted);
  const panel = useAdventureSession((s) => s.panel);

  useTimeOfDay();

  // Where the landing shake comes from. The vehicle writes it, the camera
  // reads it, and nothing re-renders in between.
  const landing = useRef<LandingReport>({ id: 0, airtime: 0 });

  const handleAir = useCallback((seconds: number) => {
    landing.current.id += 1;
    landing.current.airtime = seconds;
    sounds.playThud(Math.min(1, seconds / BIG_AIR_SECONDS));
  }, []);

  // The development ?pos= parameter, so a screenshot can be taken anywhere.
  const [spawn] = useState<[number, number, number]>(() => {
    const { position } = readDevParams();
    if (!position) {
      const p = savedRider(
        useFourWheeler3dStore.getState().progress.adventure,
      ).position;
      return [p.x, Math.max(p.y, heightAt(p.x, p.z) + 1.1), p.z];
    }
    return [position.x, heightAt(position.x, position.z) + 2, position.z];
  });

  return (
    <>
      {!inSpace && (
        <>
          <Clocked>{(timeOfDay) => <GameSky timeOfDay={timeOfDay} weather={weather} />}</Clocked>
          <Clocked>{(timeOfDay) => <OutdoorEnvironment timeOfDay={timeOfDay} />}</Clocked>
          <Snowy>{(snowLevel) => <WeatherEffects weather={weather} snowLevel={snowLevel} />}</Snowy>
          <Roads />
          <DeliveryVisuals />
          <Water />
        </>
      )}

      <Physics gravity={[0, -9.81, 0]} paused={paused || !!panel || held}>
        {!inSpace && (
          <>
            <NightClocked>{(timeOfDay) => <Buildings timeOfDay={timeOfDay} />}</NightClocked>
            {/* Bucky's travel center on the northwest road (lib/buckys.ts). */}
            <NightClocked>{(timeOfDay) => <Buckys timeOfDay={timeOfDay} />}</NightClocked>
            {/* The camo Bucky's on the army base lot (lib/armyBase.ts ARMY_BUCKYS). */}
            <NightClocked>{(timeOfDay) => <ArmyBuckys timeOfDay={timeOfDay} />}</NightClocked>
            <NightClocked>{(timeOfDay) => <MiniBuckys timeOfDay={timeOfDay} />}</NightClocked>
            <BuckysPumps />
            {/* The Tesla Roadster's O key for its thrusters. */}
            <RoadsterKeys />
            {/* Tesla Autopilot: on by itself at 15% battery. */}
            <AutopilotRuntime />
            {/* A Tesla driving itself to you from the phone (lib/summon.ts). */}
            <SummonRuntime />
            {/* Coral, fish and a shipwreck under the lake (sea cars as submarines). */}
            <Underwater />
            <LandingCloud />
            {/* The Tesla Stunt Ramp (lib/stuntRamp.ts). */}
            <StuntRamp />
            {/* The Marina dock, where bought boats wait in their slips (lib/marina.ts). */}
            <Marina />
            <DockTram />
            {/* The Mega Yacht's deck, toys going home, and the water ferry. */}
            <YachtRuntime />
            {/* Roadside cool spots: twelve landmarks along the roads (lib/roadside.ts). */}
            <Roadside />
            {/* The toy hauler's vault, patio, ramp and garage (lib/toyHauler.ts). */}
            <ToyHaulerRuntime />
            {/* Tailgates, ramp gates and rear doors that open (lib/backDoors.ts). */}
            <BackDoorRuntime />
            {/* Car doors, trunks, seats, riders and the inside view (lib/carDoors.ts). */}
            <CarDoorRuntime />
            <HarvestRuntime />
            <HarvestFx />
            <SpeedStrip />
            {/* Hank's Stunt Park (lib/stuntPark.ts). */}
            <StuntPark />
            <StoreDisplays />
            <StoreShelves />
            <ChunkStreamer />
            <Fleet />
            {/* Tanks, army trucks, army aircraft and turrets (components/army). */}
            <LandRideSlot
              controls={controls}
              onSpeed={onSpeed}
              onAir={handleAir}
              spawn={spawn}
            />
            {![
              "vehicle",
              "boat",
              "aircraft",
              "train",
              "space",
              "planet",
            ].includes(mode) && <Player controls={controls} />}
            <TransportSlot controls={controls} onSpeed={onSpeed} />
            <TransportActions />
            <Dog />
            <Hunting />
            <PracticeTargets />
            <HomeLife />
            <Farm />
            <Fields />
            <Properties />
            <InteractionMarker />
            <Race />
            <Fishing />
            <Activities />
            <Lumber />
            <Rescue />
            <Effects />
            {/* The army base, shells and explosions, World War III. */}
            <ArmyWorld />
            <CameraSlot takeOneShot={controls.takeOneShot} landing={landing} />
            {/* After the camera, so the "+" aims where this frame looks. */}
            <CarryRuntime />
          </>
        )}
        {/* Other players, in multiplayer (components/multiplayer). */}
        <MultiplayerLayer />
        <Space
          getControls={controls.getControlValues}
          takeOneShot={controls.takeOneShot}
        />
        <Train
          getControls={controls.getControlValues}
          takeOneShot={controls.takeOneShot}
        />
        <AdventureRuntime controls={controls} />
      </Physics>
    </>
  );
}

export default World;
