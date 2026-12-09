"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { FISH_TYPES } from "../lib/constants";
import {
  advanceFish,
  advanceReel,
  BAITS,
  bestOwnedBait,
  catchLakeFish,
  countRods,
  createFishingSession,
  createLakeFish,
  FISH,
  nearbyFish,
  netFish,
  ownsBait,
  rollCastTargets,
  sellFishBag,
  spendBait,
  type BaitBag,
  type LakeFish,
} from "../lib/fishing";

type FishingStore = ReturnType<typeof useFourWheeler3dStore.getState>;
/** Everything the bait helpers need, straight from the save. */
function baitBag(store: FishingStore): BaitBag {
  const a = store.progress.adventure;
  return {
    inventory: a.inventory,
    activeBait: a.hunting.activeBait,
    rainbowBaitUses: a.hunting.rainbowBaitUses,
  };
}
function selectBait(id: string | null): void {
  useFourWheeler3dStore.getState().updateProgress((p) => ({
    ...p,
    adventure: {
      ...p.adventure,
      hunting: { ...p.adventure.hunting, activeBait: id },
    },
  }));
}
/** Cast with the bait on the hook, or grab the best bait in the bag instead. */
function readyBait(store: FishingStore): string | null {
  const bag = baitBag(store);
  if (bag.activeBait && ownsBait(bag.activeBait, bag)) return bag.activeBait;
  const best = bestOwnedBait(bag);
  selectBait(best);
  store.setHint(
    best
      ? `Put ${BAITS[best].label} on your hook.`
      : "No bait on your hook! Buy bait at the Anything Store, then pick it in your fishing kit.",
  );
  return best;
}

export function Fishing() {
  const { playerPos } = useGameContext();
  const [population] = useState(createLakeFish);
  const session = useRef(createFishingSession());
  const hooked = useRef<LakeFish[]>([]);
  const castBait = useRef<string | null>(null);
  const netCooldown = useRef(0);
  const reportAfter = useRef(0);
  const fishMeshes = useRef<Array<THREE.InstancedMesh | null>>([]);
  const bobber = useRef<THREE.Mesh>(null);
  const matrix = useRef(new THREE.Object3D());
  const fishGeometry = useMemo(() => {
    const body = new THREE.SphereGeometry(1, 10, 6);
    const tail = new THREE.ConeGeometry(0.6, 0.65, 3);
    tail.rotateX(Math.PI / 2).translate(0, 0, -1.1);
    const combined = mergeGeometries([body, tail])!;
    body.dispose();
    tail.dispose();
    return combined;
  }, []);
  useEffect(() => {
    fishMeshes.current.forEach((mesh) => {
      if (mesh) mesh.count = 0;
    });
    return () => fishGeometry.dispose();
  }, [fishGeometry]);

  useEffect(() => {
    const reward = (caught: LakeFish[], baitUsed: string | null) => {
      if (!caught.length) return;
      // Held in an object because the hint is shown after the save updates.
      const lastOne = { label: "" };
      const store = useFourWheeler3dStore.getState();
      store.updateProgress((p) => {
        const counts = { ...p.fishCaught };
        let prize = 0;
        let biggest = p.biggestFish;
        for (const f of caught) {
          if (f.type === "rainbow") prize += FISH.rainbow.value;
          else counts[f.type] = (counts[f.type] ?? 0) + 1;
          if (
            FISH_TYPES.indexOf(f.type) >
            FISH_TYPES.indexOf(biggest as (typeof FISH_TYPES)[number])
          )
            biggest = f.type;
        }
        const hunting = { ...p.adventure.hunting };
        let inventory = p.adventure.inventory;
        if (baitUsed) {
          const spent = spendBait(
            {
              inventory,
              activeBait: baitUsed,
              rainbowBaitUses: hunting.rainbowBaitUses,
            },
            caught.length,
          );
          inventory = spent.inventory;
          hunting.rainbowBaitUses = spent.rainbowBaitUses;
          // Only clear the hook if that bait is still the one selected.
          if (spent.ranOut) {
            lastOne.label = BAITS[baitUsed]?.label ?? baitUsed;
            if (hunting.activeBait === baitUsed) hunting.activeBait = null;
          }
        }
        return {
          ...p,
          fishCaught: counts,
          biggestFish: biggest,
          money: p.money + prize,
          totalEarned: p.totalEarned + prize,
          adventure: { ...p.adventure, inventory, hunting },
        };
      });
      if (lastOne.label)
        store.setHint(
          `That was your last ${lastOne.label}. Buy more at the Anything Store.`,
        );
    };
    // The callback lives on the ref because the frame loop completes the reel.
    finishCatch.current = reward;
    return useAdventureSession.subscribe((next, previous) => {
      if (next.generation !== previous.generation) {
        session.current = createFishingSession();
        hooked.current = [];
        castBait.current = null;
        netCooldown.current = 0;
        reportAfter.current = 0;
        return;
      }
      const action = next.action;
      if (!action || action.id === previous.action?.id) return;
      const store = useFourWheeler3dStore.getState();
      if (action.name === "boat:net") {
        const craft =
          store.progress.adventure.fleet[
            store.progress.adventure.activeVehicleId ?? ""
          ];
        if (
          craft?.type !== "yacht" ||
          !["boat", "deck"].includes(store.mode) ||
          netCooldown.current > 0
        )
          return;
        const caught = netFish(
          population,
          playerPos.current.x,
          playerPos.current.z,
        );
        netCooldown.current = 2;
        reward(caught, null);
        store.setHint(
          caught.length
            ? `Nets hauled in ${caught.length} fish. Sell them from your fishing bag.`
            : "Empty nets. Move closer to a school of fish.",
        );
        return;
      }
      if (!action.name.startsWith("fishing:")) return;
      const live = session.current;
      if (action.name === "fishing:find") {
        const nearest = nearbyFish(
          population,
          playerPos.current.x,
          playerPos.current.z,
          Infinity,
          1,
        )[0];
        if (nearest) {
          next.setWaypoint({
            id: "fish-school",
            label: "Nearby fish",
            x: nearest.x,
            z: nearest.z,
          });
          next.openPanel(null);
          store.setHint("Follow the fish marker, stop nearby, and cast.");
        }
        return;
      }
      if (action.name === "fishing:cast") {
        if (!["boat", "deck"].includes(store.mode)) {
          store.setHint("Fish from a boat or its deck.");
          return;
        }
        const rods = countRods(store.progress.adventure.inventory);
        if (!rods) {
          store.setHint("Buy a fishing rod at the store first.");
          return;
        }
        if (["casting", "bite", "reeling"].includes(live.phase)) return;
        // Pick the bait for the kid so an unselected or empty bait never
        // silently wastes a cast.
        const bait = readyBait(store);
        castBait.current = bait;
        hooked.current = rollCastTargets(
          population,
          playerPos.current.x,
          playerPos.current.z,
          rods,
          bait,
          useFourWheeler3dStore.getState().progress.adventure.hunting
            .rainbowBaitUses,
        );
        session.current = {
          ...createFishingSession(),
          rainbowCelebration: live.rainbowCelebration,
          phase: "casting",
          wait: 1.5 + Math.random(),
          fishId: hooked.current[0] ? String(hooked.current[0].id) : null,
          species: hooked.current[0]?.type ?? null,
          message: `Casting ${rods} ${rods === 1 ? "line" : "lines"}...`,
        };
      } else if (action.name === "fishing:reel") live.reeling = true;
      else if (action.name === "fishing:release") live.reeling = false;
      else if (action.name === "fishing:close") {
        session.current = {
          ...createFishingSession(),
          rainbowCelebration: live.rainbowCelebration,
        };
        hooked.current = [];
      } else if (action.name === "fishing:sell") {
        // Held so the hint can name the sale the save actually made.
        const sale = { value: 0, fish: 0 };
        store.updateProgress((p) => {
          const sold = sellFishBag(p.fishCaught);
          sale.value = sold.value;
          sale.fish = sold.fish;
          if (!sold.value) return p;
          return {
            ...p,
            money: p.money + sold.value,
            totalEarned: p.totalEarned + sold.value,
            fishCaught: sold.counts,
          };
        });
        store.setHint(
          sale.value
            ? `Sold ${sale.fish} fish for $${sale.value.toLocaleString("en-US")}!`
            : "Your fish bag is empty.",
        );
      } else if (action.name === "fishing:bait") {
        const wanted = action.payload ?? null;
        if (wanted && !BAITS[wanted]) {
          store.setHint("Choose a bait sold in the store.");
          return;
        }
        if (wanted && !ownsBait(wanted, baitBag(store))) {
          store.setHint(
            `You have no ${BAITS[wanted].label} yet. Buy some at the Anything Store.`,
          );
          return;
        }
        selectBait(wanted);
        store.setHint(
          wanted
            ? `Selected ${BAITS[wanted].label}.`
            : "Bare hook. Pick a bait any time for better odds.",
        );
      }
      useAdventureSession.setState({ fishing: { ...session.current } });
    });
  }, [population, playerPos]);
  const finishCatch = useRef<
    (fish: LakeFish[], baitUsed: string | null) => void
  >(() => {});

  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    if (store.isPaused || !store.hasStarted) return;
    const dt = Math.min(delta, 0.1);
    advanceFish(population, dt);
    netCooldown.current = Math.max(0, netCooldown.current - dt);
    const live = session.current;
    live.rainbowCelebration = Math.max(0, live.rainbowCelebration - dt);
    const previousPhase = live.phase;
    if (live.phase === "casting") {
      live.wait -= dt;
      if (live.wait <= 0) {
        live.phase = hooked.current.length ? "bite" : "escaped";
        live.wait = 0;
        live.message = hooked.current.length
          ? "Bite! Hold Reel, then release before the line gets too tight."
          : "Nothing took the bait. Move nearer a school and try again.";
      }
    } else advanceReel(live, dt);
    if (live.phase === "caught" && previousPhase !== "caught") {
      const caught = hooked.current.filter(
        (f) =>
          f.alive &&
          Math.hypot(f.x - playerPos.current.x, f.z - playerPos.current.z) < 35,
      );
      caught.forEach(catchLakeFish);
      if (caught.some((f) => f.type === "rainbow")) live.rainbowCelebration = 6;
      finishCatch.current(caught, castBait.current);
      // Fish go straight into the bag, so there is nothing for the dog to fetch.
      // The kid sells them with the Sell button instead.
      live.message = caught.some((f) => f.type === "rainbow")
        ? "Rainbow fish! $1,000,000 earned."
        : caught.length
          ? `${caught.length} fish landed. Added to your bag.`
          : "The school moved away. Cast closer next time.";
      hooked.current = [];
    }
    if (bobber.current) {
      const target = hooked.current[0];
      bobber.current.visible = Boolean(
        target && ["casting", "bite", "reeling"].includes(live.phase),
      );
      if (target)
        bobber.current.position.set(
          target.x,
          0.15 + Math.sin(performance.now() * 0.005) * 0.04,
          target.z,
        );
    }
    reportAfter.current += dt;
    if (reportAfter.current < 0.1) return;
    reportAfter.current = 0;
    useAdventureSession.setState({ fishing: { ...live } });
    const counts = [0, 0, 0, 0, 0];
    for (const fish of population) {
      if (
        !fish.alive ||
        Math.hypot(fish.x - playerPos.current.x, fish.z - playerPos.current.z) >
          110
      )
        continue;
      const species = FISH_TYPES.indexOf(fish.type);
      const mesh = fishMeshes.current[species];
      if (!mesh) continue;
      matrix.current.position.set(fish.x, -0.12, fish.z);
      matrix.current.rotation.set(0, fish.heading, 0);
      const size = FISH[fish.type].size;
      matrix.current.scale.set(size * 0.28, size * 0.18, size);
      matrix.current.updateMatrix();
      mesh.setMatrixAt(counts[species]++, matrix.current.matrix);
    }
    fishMeshes.current.forEach((mesh, i) => {
      if (mesh) {
        mesh.count = counts[i];
        mesh.instanceMatrix.needsUpdate = true;
      }
    });
  });

  return (
    <group name="lake-fish">
      {FISH_TYPES.map((type, i) => (
        <instancedMesh
          key={type}
          ref={(mesh) => {
            fishMeshes.current[i] = mesh;
          }}
          args={[fishGeometry, undefined, 902]}
          frustumCulled={false}
        >
          <meshStandardMaterial
            color={FISH[type].color}
            roughness={0.4}
            metalness={0.15}
          />
        </instancedMesh>
      ))}
      <mesh ref={bobber} visible={false}>
        <sphereGeometry args={[0.11, 10, 8]} />
        <meshStandardMaterial color="#e36242" />
      </mesh>
    </group>
  );
}

export default Fishing;
