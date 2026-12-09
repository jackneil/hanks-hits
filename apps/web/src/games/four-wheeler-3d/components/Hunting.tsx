"use client";

import { getGameAudio, type GameAudioChannel } from "@/shared/lib/audio";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { heightAt } from "../lib/terrain";
import { LANDMARKS } from "../lib/landmarks";
import {
  ANIMAL_TYPES,
  buildWildlife,
  callWildlife,
  canAim,
  HOP_TO_AIM_SECONDS,
  hopsOffToAim,
  huntKeyWorks,
  SHOT_BLOCKER_FILTER,
  consumeCorn,
  isAnimalType,
  aimedShot,
  refillFromCornTrailer,
  addRetrievable,
  retrieveCarcass,
  MAX_WOUNDED,
  TRAIL_DOTS,
  TARGET_HEIGHT,
  coldShiver,
  targetHit,
  sellHuntingKills,
  stepWildlife,
  syncWildlifeRemoval,
  moveMountedWildlife,
  removeLiveWildlife,
  tagWildlife,
  applyHuntingItem,
  applyShotToAnimal,
  currentWeapon,
  fireShot,
  shotRange,
  swapWeapon,
  tickWounded,
  wolfReset,
  canRoadkill,
  blockedMissMessage,
  type ShotResult,
  type WildlifeAnimal,
  type AnimalType,
} from "../lib/hunting";
import type { AdventurePosition } from "../lib/adventureTypes";
import { parseAirImpact } from "../lib/transport";
import { wildlifeMapRuntime } from "../lib/mapData";
import { animalGeometry, animalLegMaterial } from "./animalGeometry";
import { gaitFor, legBendAttribute } from "./animalGait";

// Re-exported so the carcass test (and anyone else) can keep importing it here.
export { animalGeometry };
import { parseAim, scopeSway } from "../lib/scopeAim";
import { guardFire } from "../multiplayer/fireGuard";
import { armyScopeType } from "../lib/armyAim";
import { armyRuntime } from "../lib/armySession";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";

/** Every tagged animal joins the fetch list so the Retrieve button can send the dog. */
function recordRetrievable(animal: {
  id: string;
  type: string;
  position: AdventurePosition;
}) {
  useAdventureSession.setState((s) => ({
    retrievables: addRetrievable(s.retrievables, {
      id: animal.id,
      kind: "carcass",
      position: { ...animal.position },
      label: animal.type[0].toUpperCase() + animal.type.slice(1),
    }),
  }));
}

const DRAW_DISTANCE = 240;
const matrix = new THREE.Matrix4(),
  position = new THREE.Vector3(),
  rotation = new THREE.Quaternion(),
  scale = new THREE.Vector3(1, 1, 1);
const up = new THREE.Vector3(0, 1, 0);
/** Trail dots lie flat on the ground; the drop marker is a plain red bead. */
const flat = new THREE.Quaternion(),
  dotScale = new THREE.Vector3(1, 0.3, 1);
const offset = new THREE.Vector3(),
  legRotation = new THREE.Quaternion(),
  swingRotation = new THREE.Quaternion(),
  sideAxis = new THREE.Vector3(1, 0, 0),
  bodyRotation = new THREE.Quaternion();
const flatDistance = (a: AdventurePosition, b: AdventurePosition) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/** Full logical population; only nearby animals submit geometry to the renderer. */
export function Hunting() {
  const { playerPos, playerSpeedRef } = useGameContext();
  const { camera } = useThree();
  const { world, rapier } = useRapier();
  const progress = useFourWheeler3dStore((s) => s.progress.adventure);
  const models = useMemo(
    () => ANIMAL_TYPES.map((type) => animalGeometry(type)),
    [],
  );
  const population = useMemo(
    () => buildWildlife(progress.hunting.worldSeed),
    [progress.hunting.worldSeed],
  );
  useEffect(() => {
    wildlifeMapRuntime.animals = population;
    const stop = useAdventureSession.subscribe((session, previous) => {
      if (
        session.action?.name !== "air:impact" ||
        session.action.id === previous.action?.id
      )
        return;
      const hit = parseAirImpact(session.action.payload);
      if (!hit) return;
      const tagged = population.filter(
        (a) =>
          a.alive &&
          a.id !== session.mountId &&
          Math.hypot(a.position.x - hit.x, a.position.z - hit.z) <
            hit.animalRadius,
      );
      if (!tagged.length) return;
      useFourWheeler3dStore.getState().updateProgress((p) => {
        let adventure = p.adventure;
        for (const animal of tagged) adventure = tagWildlife(adventure, animal);
        return { ...p, adventure };
      });
      tagged.forEach((animal) => {
        removeLiveWildlife(animal);
        recordRetrievable(animal);
      });
    });
    return () => {
      stop();
      if (wildlifeMapRuntime.animals === population)
        wildlifeMapRuntime.animals = [];
    };
  }, [population]);
  const byType = useMemo(
    () => ANIMAL_TYPES.map((type) => population.filter((a) => a.type === type)),
    [population],
  );
  const aiBatches = useMemo(
    () =>
      [0, 1, 2, 3].map((batch) =>
        population.filter((_, index) => index % 4 === batch),
      ),
    [population],
  );
  const displayed = useMemo(
    () =>
      population.map((a) => new THREE.Vector3(a.position.x, 0, a.position.z)),
    [population],
  );
  const meshes = useRef<Array<THREE.InstancedMesh | null>>([]);
  const legs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const seen = useRef(0),
    aiClock = useRef(0),
    cornClock = useRef(0),
    protection = useRef(3.5),
    fireCooldown = useRef(0);
  // Seconds left to raise the scope once G has hopped you off your ride.
  const aimAfterHop = useRef(0);
  const aiBatch = useRef(0);
  const reducedMotion = useRef(false);
  const retrieval = useRef<{ id: string; phase: "out" | "back" } | null>(null);
  const raycaster = useMemo(() => new THREE.Raycaster(), []);
  // Hank's rule: the shot goes EXACTLY through the crosshair, along the line
  // it had at the moment of the click. No random wobble: cold hands sway the
  // whole view instead (see ChaseCamera).
  const aimRay = (payload: string | undefined | null) => {
    const aimed = parseAim(payload);
    if (aimed) {
      raycaster.ray.origin.set(aimed.origin.x, aimed.origin.y, aimed.origin.z);
      raycaster.ray.direction.set(aimed.direction.x, aimed.direction.y, aimed.direction.z);
    } else raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    return raycaster.ray;
  };
  const audio = useRef<GameAudioChannel | null>(null);
  const impact = useRef<THREE.Mesh>(null),
    impactFor = useRef(0);
  // The red tracking dots and the floating drop over a wounded animal.
  const trailDots = useRef<THREE.InstancedMesh>(null),
    dropMarks = useRef<THREE.InstancedMesh>(null);
  const animalById = useMemo(() => {
    const map = new Map<string, WildlifeAnimal>();
    for (const animal of population) map.set(animal.id, animal);
    return map;
  }, [population]);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      reducedMotion.current = preference.matches;
    };
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    syncWildlifeRemoval(population, progress.hunting.removedAnimalIds);
  }, [population, progress.hunting.removedAnimalIds]);
  // A hurt animal keeps running after a reload, so the save hands back its clock.
  useEffect(() => {
    const saved =
      useFourWheeler3dStore.getState().progress.adventure.hunting.wounded;
    for (const entry of saved) {
      const animal = animalById.get(entry.id);
      if (animal) animal.woundedHoursLeft = entry.hoursLeft;
    }
  }, [animalById]);
  useEffect(
    () => () => {
      models.forEach((m) => {
        m.body.dispose();
        m.leg.dispose();
        m.carcass.dispose();
      });
      audio.current?.dispose();
      audio.current = null;
      useAdventureSession.setState({ dogTarget: null });
    },
    [models],
  );
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const store = useFourWheeler3dStore.getState();
      if (
        !store.hasStarted ||
        store.isPaused ||
        event.repeat ||
        (event.target instanceof HTMLElement &&
          (event.target.matches("input,textarea,select") ||
            event.target.isContentEditable))
      )
        return;
      const names: Record<string, string> = {
        KeyG: "scope",
        KeyN: "grunt",
        KeyB: "corn",
        KeyV: "feeder",
        KeyJ: "stand-tree",
        KeyY: "target",
      };
      const action = names[event.code];
      if (action && huntKeyWorks(action, store.mode)) {
        event.preventDefault();
        useAdventureSession.getState().requestAction(`hunt:${action}`);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const sound = (kind: "rifle" | "bow" | "grunt") => {
    if (!useFourWheeler3dStore.getState().progress.settings.soundEnabled)
      return;
    try {
      const bus = getGameAudio();
      if (!bus) return;
      if (!audio.current || audio.current.disposed) audio.current = bus.channel("four-wheeler-3d:hunting");
      const ctx = audio.current.context;
      bus.unlock();
      if (kind === "rifle") {
        playRifleShot(ctx, audio.current.input);
        return;
      }
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain();
      oscillator.type = kind === "grunt" ? "sawtooth" : "triangle";
      const duration = kind === "grunt" ? 0.36 : 0.18;
      oscillator.frequency.setValueAtTime(
        kind === "grunt" ? 125 : 420,
        ctx.currentTime,
      );
      oscillator.frequency.exponentialRampToValueAtTime(
        kind === "grunt" ? 68 : 110,
        ctx.currentTime + duration,
      );
      gain.gain.setValueAtTime(0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audio.current.input);
      oscillator.start();
      oscillator.stop(ctx.currentTime + duration);
      oscillator.onended = () => {
        oscillator.disconnect();
        gain.disconnect();
      };
    } catch {
      useFourWheeler3dStore
        .getState()
        .setHint("Sound is off. You can keep playing.");
    }
  };

  useFrame((_, rawDelta) => {
    const store = useFourWheeler3dStore.getState(),
      session = useAdventureSession.getState();
    if (!store.hasStarted || store.isPaused) return;
    const dt = Math.min(rawDelta, 0.1),
      player = playerPos.current;
    protection.current = Math.max(0, protection.current - dt);
    fireCooldown.current = Math.max(0, fireCooldown.current - dt);
    impactFor.current = Math.max(0, impactFor.current - dt);
    if (impact.current) {
      impact.current.visible = impactFor.current > 0;
      impact.current.scale.setScalar(
        reducedMotion.current ? 0.5 : 0.3 + (0.3 - impactFor.current) * 2,
      );
    }
    cornClock.current += dt;
    if (cornClock.current >= 5) {
      const hours = cornClock.current / 60;
      cornClock.current = 0;
      let dropped: WildlifeAnimal[] = [];
      store.updateProgress((p) => {
        // An arrow-hit animal lies down on its own after four game hours.
        const timed = tickWounded(p.adventure, hours, (id) =>
          animalById.get(id),
        );
        dropped = timed.dropped;
        return {
          ...p,
          adventure: refillFromCornTrailer(consumeCorn(timed.adventure, hours)),
        };
      });
      for (const entry of useFourWheeler3dStore.getState().progress.adventure
        .hunting.wounded) {
        const hurt = animalById.get(entry.id);
        if (hurt) hurt.woundedHoursLeft = entry.hoursLeft;
      }
      for (const animal of dropped) {
        applyShotToAnimal(animal, "kill");
        recordRetrievable(animal);
      }
      if (dropped.length)
        store.setHint(
          `Your arrow got there. A ${dropped[0].type} went down. Send your dog!`,
        );
    }
    const a = useFourWheeler3dStore.getState().progress.adventure;
    const outside = !["interior", "space", "planet"].includes(store.mode);
    if (!outside && session.scope)
      useAdventureSession.setState({ scope: false });
    // Cold hands sway the scope view; hand warmers hold it still.
    scopeSway.amount = session.scope
      ? coldShiver(a, store.snowLevel, store.clock)
      : 0;
    // G on a ride hopped you off: raise the scope as soon as you are standing.
    if (aimAfterHop.current > 0) {
      aimAfterHop.current = Math.max(0, aimAfterHop.current - dt);
      if (canAim(store.mode)) {
        aimAfterHop.current = 0;
        if (!session.scope) {
          useAdventureSession.setState({ scope: true, panel: null });
          store.setHint(
            isCoarsePointer()
              ? "Scope up! Drag to look around and tap Tag to shoot. Tap Lower scope to put it away."
              : "Scope up! Click or tap to shoot. Press G again to put it away.",
          );
        }
      } else if (aimAfterHop.current === 0)
        store.setHint("Hop off your ride to aim.");
    }
    if (session.action && session.action.id !== seen.current) {
      seen.current = session.action.id;
      if (session.action.name.startsWith("hunt:")) {
        const action = session.action.name.slice(5);
        // In an army ride the same scope aims its big gun (lib/armyAim.ts).
        const gunRide = armyScopeType(store.mode, a.activeVehicleId ? a.fleet[a.activeVehicleId]?.type : null);
        if (gunRide && action === "scope") {
          useAdventureSession.setState({ scope: !session.scope, panel: null });
          if (!session.scope)
            store.setHint(
              isCoarsePointer()
                ? "Gun scope up! Drag to aim and tap Fire."
                : "Gun scope up! Move the mouse to aim, click to fire. G puts it away.",
            );
        } else if (gunRide && action === "fire") {
          if (!session.scope)
            store.setHint(isCoarsePointer() ? "Raise your scope first. Tap 🎯 Aim." : "Raise your scope first. Press G.");
          else armyRuntime.fireTap = true;
        } else if (!outside) store.setHint("Go outside to hunt.");
        else if (action === "scope") {
          if (!(a.inventory.rifle > 0 || a.inventory.bow > 0))
            store.setHint(
              "You need a toy rifle or bow to aim. Buy one at the Hunting Store.",
            );
          else if (!canAim(store.mode)) {
            if (hopsOffToAim(store.mode)) {
              aimAfterHop.current = HOP_TO_AIM_SECONDS;
              session.requestAction("world:exit");
            } else store.setHint("Hop off your ride to aim.");
          }
          else {
            useAdventureSession.setState({
              scope: !session.scope,
              panel: null,
            });
            // Raising the scope with cold hands tells the kid what would help.
            if (!session.scope && coldShiver(a, store.snowLevel, store.clock))
              store.setHint("Brr! Hand warmers would steady your aim.");
          }
        } else if (action === "fire") {
          if (!session.scope || !canAim(store.mode))
            store.setHint("Raise your scope first.");
          else if (!currentWeapon(a))
            store.setHint("Buy a rifle or a bow at the Hunting Store first.");
          else if (
            fireCooldown.current <= 0 &&
            // Hank's rule: never at another player (multiplayer/fireGuard.ts).
            !guardFire(
              currentWeapon(a) ?? "rifle",
              aimRay(session.action.payload).origin,
              aimRay(session.action.payload).at(shotRange(a), new THREE.Vector3()),
            )
          )
            fireCooldown.current = 0.25;
          else if (fireCooldown.current <= 0) {
            fireCooldown.current = 0.25;
            const ray = aimRay(session.action.payload);
            // Test the animals where they are DRAWN, with their real shapes.
            const aimedAnimal = aimedShot(
              population,
              ray.origin,
              ray.direction,
              heightAt,
              shotRange(a),
              (beast) => {
                const drawn = displayed[Number(beast.id.slice(7))];
                if (
                  !drawn ||
                  flatDistance(beast.position, player) > DRAW_DISTANCE
                )
                  return null;
                return { x: drawn.x, y: drawn.y, z: drawn.z };
              },
            );
            const animal = aimedAnimal?.animal ?? null;
            const practice = targetHit(
              a.hunting.targets,
              ray.origin,
              ray.direction,
              heightAt,
              shotRange(a),
            );
            const animalRange = aimedAnimal?.distance ?? Infinity;
            // Whatever is closer down the barrel is what the shot goes into.
            const practiceFirst = practice && practice.distance <= animalRange;
            // The puff lands on the exact spot the crosshair was on.
            const target = aimedAnimal
              ? ray.at(aimedAnimal.distance, new THREE.Vector3())
              : ray.at(40, new THREE.Vector3());
            // Only solid scenery (hills, trees, buildings) can stop a shot.
            // The scope sits inside the hunter's own kinematic body, so
            // kinematic bodies, moving bodies and invisible trigger zones are
            // skipped; counting them made every shot say "Missed!".
            const blocker = world.castRay(
              new rapier.Ray(ray.origin, ray.direction),
              Math.max(0, ray.origin.distanceTo(target) - 1),
              true,
              SHOT_BLOCKER_FILTER,
            );
            // The shot rules (ammo, rifle kill, arrow wound) all live in lib.
            const hit = !practiceFirst && animal && !blocker ? animal : null;
            const offset = practiceFirst ? practice.offset : null;
            let shot: ShotResult | null = null;
            store.updateProgress((p) => {
              shot = fireShot(p, hit, offset);
              return shot.progress;
            });
            const result = shot as ShotResult | null;
            if (result) {
              if (
                result.outcome !== "no-weapon" &&
                result.outcome !== "no-ammo"
              )
                sound(result.weapon === "bow" ? "bow" : "rifle");
              if (hit) applyShotToAnimal(hit, result.outcome);
              if (hit && result.outcome === "kill") recordRetrievable(hit);
              // Aimed right at an animal but a tree or hill stopped the shot:
              // say so, instead of telling the kid to aim better (QA).
              store.setHint(
                blockedMissMessage(result.message, !!(animal && blocker && !practiceFirst)),
              );
              if (practiceFirst)
                target.set(
                  practice.target.position.x,
                  heightAt(
                    practice.target.position.x,
                    practice.target.position.z,
                  ) + TARGET_HEIGHT,
                  practice.target.position.z,
                );
              if (
                result.outcome === "no-ammo" ||
                result.outcome === "no-weapon"
              )
                fireCooldown.current = 0;
              else {
                impact.current?.position.copy(target);
                impactFor.current = 0.3;
              }
            }
          }
        } else if (action === "swap") {
          let message = "";
          store.updateProgress((p) => {
            const result = swapWeapon(p);
            message = result.message;
            return result.progress;
          });
          store.setHint(message);
        } else if (action === "retrieve") {
          if (!a.dog.alive) store.setHint("You don't have a dog right now. Get a new puppy first!");
          else if (retrieval.current)
            store.setHint("Your dog is already fetching.");
          else {
            const carcass = [...a.hunting.carcasses].sort(
              (x, y) =>
                flatDistance(x.position, player) -
                flatDistance(y.position, player),
            )[0];
            if (!carcass)
              store.setHint("Tag an animal first, then send your dog.");
            else {
              retrieval.current = { id: carcass.id, phase: "out" };
              useAdventureSession.setState({
                dogTarget: {
                  ...carcass.position,
                  y: heightAt(carcass.position.x, carcass.position.z),
                },
              });
              store.setHint("Go get it, buddy!");
            }
          }
        } else if (action === "sell") {
          let message = "";
          store.updateProgress((p) => {
            const result = sellHuntingKills(p, player);
            message = result.message;
            return result.progress;
          });
          store.setHint(message);
        } else if (action === "climb") {
          const stand = [...a.stands].sort(
            (x, y) =>
              flatDistance(x.position, player) -
              flatDistance(y.position, player),
          )[0];
          if (
            store.mode !== "foot" ||
            !stand ||
            flatDistance(stand.position, player) > 80 / 18
          )
            store.setHint("Walk close to a stand, then climb.");
          else {
            useAdventureSession.setState({ standId: stand.id, panel: null });
            store.setMode("stand");
            session.relocate({
              ...stand.position,
              y:
                heightAt(stand.position.x, stand.position.z) +
                (stand.type === "tree" ? 3 : 0.45),
            });
            store.setHint("In the stand. Raise your scope when you are ready.");
          }
        } else if (action === "leave") {
          const stand = a.stands.find((s) => s.id === session.standId);
          if (store.mode === "stand" && stand) {
            store.setMode("foot");
            useAdventureSession.setState({ standId: null, scope: false });
            session.relocate({
              x: stand.position.x + 2,
              y: heightAt(stand.position.x + 2, stand.position.z) + 1,
              z: stand.position.z,
            });
          } else if (
            store.mode === "mount" &&
            session.mountId?.startsWith("animal-")
          ) {
            store.setMode("foot");
            useAdventureSession.setState({ mountId: null });
          }
        } else {
          let succeeded = false,
            message = "";
          store.updateProgress((p) => {
            const result = applyHuntingItem(
              p,
              action,
              player,
              store.mode,
              session.playerSnapshot.heading,
            );
            succeeded = result.ok;
            message = result.message;
            return result.progress;
          });
          if (succeeded && action === "grunt") {
            const count = callWildlife(population, player);
            sound("grunt");
            message += ` ${count} deer heard you.`;
          }
          store.setHint(message);
        }
      }
    }
    const fetch = retrieval.current;
    if (fetch) {
      const carcass = a.hunting.carcasses.find((c) => c.id === fetch.id);
      if (!carcass || !a.dog.alive) {
        retrieval.current = null;
        useAdventureSession.setState({ dogTarget: null });
      } else if (session.dogPosition) {
        if (
          fetch.phase === "out" &&
          flatDistance(session.dogPosition, carcass.position) < 1.5
        )
          fetch.phase = "back";
        if (fetch.phase === "back") {
          if (
            !session.dogTarget ||
            flatDistance(session.dogTarget, player) > 0.5
          )
            useAdventureSession.setState({
              dogTarget: { x: player.x, y: player.y, z: player.z },
            });
          if (flatDistance(session.dogPosition, player) < 2) {
            store.updateProgress((p) => ({
              ...p,
              adventure: retrieveCarcass(p.adventure, fetch.id),
            }));
            retrieval.current = null;
            useAdventureSession.setState({ dogTarget: null });
            store.setHint(
              `Your dog brought a ${carcass.type}. Sell your tags for a trophy!`,
            );
          }
        }
      }
    }
    if (outside) {
      aiClock.current += dt;
      if (aiClock.current >= 0.025) {
        const step = aiClock.current;
        aiClock.current = 0;
        const batch = aiBatches[aiBatch.current];
        aiBatch.current = (aiBatch.current + 1) % aiBatches.length;
        const caught = stepWildlife(
          batch,
          {
            player,
            mode: store.mode,
            camo: a.hunting.camoOn,
            feeders: a.feeders,
            protected: protection.current > 0,
            mountId: session.mountId,
          },
          step * aiBatches.length,
        );
        if (caught) {
          store.updateProgress(wolfReset);
          store.setMode("foot");
          session.relocate({
            x: LANDMARKS.garage.x,
            y: 2,
            z: LANDMARKS.garage.z + 11,
          });
          useAdventureSession.setState({
            standId: null,
            mountId: null,
            scope: false,
            interior: null,
            panel: null,
            dogTarget: null,
          });
          protection.current = 3.5;
          retrieval.current = null;
          const rebuilt = buildWildlife(a.hunting.worldSeed);
          population.forEach((animal, i) => Object.assign(animal, rebuilt[i]));
          store.setHint(
            "A wolf caught you! Your fleet and trophies reset. Your cash and land are safe.",
          );
        }
        const ride = a.activeVehicleId ? a.fleet[a.activeVehicleId] : null;
        // Only a ride you are actually driving can hit an animal. On foot your
        // parked ride is still "active", so walking must never count (QA).
        const roadkill = canRoadkill(
          store.mode,
          ride?.type ?? null,
          playerSpeedRef.current,
          player.y - heightAt(player.x, player.z),
        );
        for (const animal of population) {
          if (!animal.alive) continue;
          if (animal.id === session.mountId) {
            moveMountedWildlife(animal, player, session.playerSnapshot.heading);
            continue;
          }
          const reach = flatDistance(animal.position, player);
          if (roadkill && reach < 26 / 18) {
            store.updateProgress((p) => ({
              ...p,
              adventure: tagWildlife(p.adventure, animal),
            }));
            removeLiveWildlife(animal);
          } else if (
            store.mode === "parachute" &&
            animal.type !== "wolf" &&
            reach < 34 / 18 &&
            player.y - heightAt(player.x, player.z) < 60 / 18
          ) {
            store.setMode("mount");
            useAdventureSession.setState({ mountId: animal.id });
            store.setHint(`Riding a ${animal.type}! Tap Hop Off to leave.`);
            break;
          }
        }
        if (store.mode === "foot") {
          const picked = a.hunting.looseSkulls.filter(
            (s) => flatDistance(s.position, player) < 46 / 18,
          );
          if (picked.length) {
            const ids = new Set(picked.map((s) => s.id));
            store.updateProgress((p) => ({
              ...p,
              trophies: p.adventure.collectedSkulls + picked.length,
              adventure: {
                ...p.adventure,
                collectedSkulls: p.adventure.collectedSkulls + picked.length,
                hunting: {
                  ...p.adventure.hunting,
                  looseSkulls: p.adventure.hunting.looseSkulls.filter(
                    (s) => !ids.has(s.id),
                  ),
                },
              },
            }));
          }
        }
      }
    }
    for (let typeIndex = 0; typeIndex < ANIMAL_TYPES.length; typeIndex++) {
      const body = meshes.current[typeIndex],
        leg = legs.current[typeIndex];
      if (!body || !leg) continue;
      let count = 0,
        legCount = 0;
      const type = ANIMAL_TYPES[typeIndex],
        small = type === "rabbit" || type === "bat";
      for (const animal of byType[typeIndex]) {
        if (
          !outside ||
          !animal.alive ||
          animal.type !== type ||
          flatDistance(animal.position, player) > DRAW_DISTANCE
        )
          continue;
        const floor = heightAt(animal.position.x, animal.position.z);
        // Walk, trot or bound by speed: see components/animalGait.ts.
        const stride = gaitFor(
          animal.id,
          animal.speed,
          dt,
          reducedMotion.current,
        );
        position.set(
          animal.position.x,
          floor +
            (type === "bat"
              ? 3 +
                (reducedMotion.current
                  ? 0
                  : Math.sin(_.clock.elapsedTime * 3) * 0.2)
              : stride.bob),
          animal.position.z,
        );
        const rendered = displayed[Number(animal.id.slice(7))];
        if (rendered.distanceToSquared(position) > 25) rendered.copy(position);
        else rendered.lerp(position, 1 - Math.exp(-18 * dt));
        position.copy(rendered);
        rotation.setFromAxisAngle(up, animal.heading);
        // The body rocks nose-up and nose-down with each stride.
        bodyRotation
          .copy(rotation)
          .multiply(swingRotation.setFromAxisAngle(sideAxis, stride.pitch));
        matrix.compose(position, bodyRotation, scale);
        body.setMatrixAt(count++, matrix);
        if (type !== "bat") {
          const bends = legBendAttribute(leg);
          for (let foot = 0; foot < 4; foot++) {
            offset
              .set(
                (foot % 2 ? 1 : -1) * (small ? 0.16 : 0.25),
                small ? 0.28 : 0.9,
                (foot < 2 ? 1 : -1) * (small ? 0.2 : 0.5),
              )
              .applyQuaternion(bodyRotation)
              .add(position);
            legRotation
              .copy(rotation)
              .multiply(
                swingRotation.setFromAxisAngle(
                  sideAxis,
                  stride.pitch + stride.swing[foot],
                ),
              );
            matrix.compose(offset, legRotation, scale);
            bends.setXY(legCount, stride.bend[foot], foot < 2 ? 0 : 1);
            leg.setMatrixAt(legCount++, matrix);
          }
          bends.needsUpdate = true;
        }
      }
      body.count = count;
      leg.count = legCount;
      body.instanceMatrix.needsUpdate = true;
      leg.instanceMatrix.needsUpdate = true;
    }
    // The tracking trail: a floating red drop over a hurt animal, and the
    // small dots it leaves behind so a kid can follow where it went.
    const dots = trailDots.current,
      drops = dropMarks.current;
    if (dots && drops) {
      let dotCount = 0,
        dropCount = 0;
      if (outside)
        for (const entry of a.hunting.wounded) {
          const animal = animalById.get(entry.id);
          if (!animal?.alive) continue;
          for (const dot of animal.trail) {
            if (
              dotCount >= TRAIL_DOTS * MAX_WOUNDED ||
              Math.hypot(dot.x - player.x, dot.z - player.z) > DRAW_DISTANCE
            )
              continue;
            position.set(dot.x, heightAt(dot.x, dot.z) + 0.03, dot.z);
            matrix.compose(position, flat, dotScale);
            dots.setMatrixAt(dotCount++, matrix);
          }
          if (
            dropCount < MAX_WOUNDED &&
            flatDistance(animal.position, player) <= DRAW_DISTANCE
          ) {
            const bob = reducedMotion.current
              ? 0
              : Math.sin(_.clock.elapsedTime * 3) * 0.12;
            position.set(
              animal.position.x,
              heightAt(animal.position.x, animal.position.z) + 2.4 + bob,
              animal.position.z,
            );
            matrix.compose(position, flat, scale);
            drops.setMatrixAt(dropCount++, matrix);
          }
        }
      dots.count = dotCount;
      drops.count = dropCount;
      dots.instanceMatrix.needsUpdate = true;
      drops.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group name="hunting-world">
      <instancedMesh
        ref={trailDots}
        args={[undefined, undefined, TRAIL_DOTS * MAX_WOUNDED]}
        count={0}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.11, 6, 4]} />
        <meshBasicMaterial color="#c62828" transparent opacity={0.85} />
      </instancedMesh>
      <instancedMesh
        ref={dropMarks}
        args={[undefined, undefined, MAX_WOUNDED]}
        count={0}
        frustumCulled={false}
      >
        <sphereGeometry args={[0.22, 8, 6]} />
        <meshBasicMaterial color="#e53935" />
      </instancedMesh>
      {models.map((model, i) => (
        <group key={ANIMAL_TYPES[i]}>
          <instancedMesh
            ref={(m) => {
              meshes.current[i] = m;
            }}
            args={[model.body, undefined, byType[i].length]}
            count={0}
            frustumCulled={false}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              roughness={0.96}
              side={THREE.DoubleSide}
            />
          </instancedMesh>
          <instancedMesh
            ref={(m) => {
              legs.current[i] = m;
            }}
            args={[
              model.leg,
              animalLegMaterial(ANIMAL_TYPES[i]),
              byType[i].length * 4,
            ]}
            count={0}
            frustumCulled={false}
            castShadow
          />
        </group>
      ))}
      {progress.hunting.carcasses
        .filter((c) => isAnimalType(c.type))
        .map((c) => (
          <mesh
            key={c.id}
            geometry={
              models[ANIMAL_TYPES.indexOf(c.type as AnimalType)].carcass
            }
            position={[
              c.position.x,
              heightAt(c.position.x, c.position.z),
              c.position.z,
            ]}
            rotation={[0, c.heading, 0]}
            castShadow
          >
            <meshStandardMaterial vertexColors roughness={1} />
          </mesh>
        ))}
      {progress.feeders.map((f) => (
        <group
          key={f.id}
          position={[
            f.position.x,
            heightAt(f.position.x, f.position.z),
            f.position.z,
          ]}
        >
          <mesh position={[0, 1.25, 0]} castShadow>
            <cylinderGeometry args={[0.48, 0.3, 0.7, 16]} />
            <meshStandardMaterial
              color="#586044"
              roughness={0.8}
              metalness={0.25}
            />
          </mesh>
          <mesh position={[0, 1.65, 0]} castShadow>
            <coneGeometry args={[0.53, 0.14, 16]} />
            <meshStandardMaterial color="#303829" />
          </mesh>
          {[-1, 1].map((side) => (
            <mesh
              key={side}
              position={[side * 0.3, 0.5, 0]}
              rotation={[0, 0, side * 0.2]}
            >
              <cylinderGeometry args={[0.035, 0.04, 1.2, 8]} />
              <meshStandardMaterial color="#4b503c" />
            </mesh>
          ))}
          {f.corn > 0 && (
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
              <circleGeometry args={[0.7, 18]} />
              <meshStandardMaterial color="#c7a34a" roughness={1} />
            </mesh>
          )}
        </group>
      ))}
      {progress.stands.map((s) => (
        <group
          key={s.id}
          position={[
            s.position.x,
            heightAt(s.position.x, s.position.z),
            s.position.z,
          ]}
        >
          <mesh
            position={[0, s.type === "tree" ? 2.8 : 0.1, 0]}
            receiveShadow
            castShadow
          >
            <boxGeometry args={[1.8, 0.18, 1.8]} />
            <meshStandardMaterial color="#665342" />
          </mesh>
          {s.type === "tree" ? (
            <>
              {[-0.75, 0.75].map((x) => (
                <mesh key={x} position={[x, 1.4, -0.7]}>
                  <cylinderGeometry args={[0.045, 0.045, 2.8, 8]} />
                  <meshStandardMaterial color="#444b3a" />
                </mesh>
              ))}
              {Array.from({ length: 9 }, (_, i) => (
                <mesh key={i} position={[0, i * 0.3 + 0.2, -0.7]}>
                  <boxGeometry args={[1.5, 0.06, 0.06]} />
                  <meshStandardMaterial color="#555b48" />
                </mesh>
              ))}
            </>
          ) : (
            <mesh position={[0, 0.85, 0]}>
              <cylinderGeometry args={[0.9, 1.1, 1.6, 8, 1, true]} />
              <meshStandardMaterial color="#5a6543" side={THREE.DoubleSide} />
            </mesh>
          )}
        </group>
      ))}
      {progress.hunting.looseSkulls.map((s) => (
        <mesh
          key={s.id}
          position={[
            s.position.x,
            heightAt(s.position.x, s.position.z) + 0.2,
            s.position.z,
          ]}
          scale={[0.15, 0.18, 0.25]}
        >
          <sphereGeometry args={[1, 10, 8]} />
          <meshStandardMaterial color="#e8dec4" />
        </mesh>
      ))}
      <mesh ref={impact} visible={false}>
        <icosahedronGeometry args={[0.6, 1]} />
        <meshBasicMaterial color="#eac973" wireframe />
      </mesh>
    </group>
  );
}

/** Short toy-rifle noise crack, with nodes released as soon as the burst ends. */
export function playRifleShot(ctx: BaseAudioContext, output: AudioNode): void {
  const duration = 0.18;
  const buffer = ctx.createBuffer(
    1,
    Math.ceil(ctx.sampleRate * duration),
    ctx.sampleRate,
  );
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++)
    samples[i] = (Math.random() * 2 - 1) * (1 - i / samples.length);
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = "highpass";
  filter.frequency.setValueAtTime(700, ctx.currentTime);
  gain.gain.setValueAtTime(0.1, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(output);
  source.onended = () => {
    source.disconnect();
    filter.disconnect();
    gain.disconnect();
  };
  source.start();
  source.stop(ctx.currentTime + duration);
}

