"use client";
import { memo, useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { useAdventureSession } from "../lib/adventureSession";
import { useGameContext } from "../lib/gameContext";
import { BONE_POINTS } from "../lib/mapData";
import { RiderModel } from "./models/RiderModel";
import { breedFor, coatMaterial, livestockGeometry } from "./livestock/livestock";
import {
  advanceFarmPose,
  boundsForHorse,
  cowPoses,
  createFarmPose,
  flushFarmPoses,
  horsePoses,
  horseWithPose,
  nearestCow,
  registerFarmFlush,
} from "../lib/farmRuntime";
import { saddleStyle } from "../lib/life";
import { heightAt } from "../lib/terrain";
import { COW_PEN, HORSE_PEN } from "../lib/landmarks";
import { Fence } from "./Fence";
import type { FenceGate, FenceRect } from "../lib/fence";

// The fence lines sit on the pen edges, which is a full metre outside the
// wander bounds in farmRuntime, so no animal can lean through a rail.
const COW_FENCE: FenceRect = {
  minX: COW_PEN.x - COW_PEN.halfX,
  maxX: COW_PEN.x + COW_PEN.halfX,
  minZ: COW_PEN.z - COW_PEN.halfZ,
  maxZ: COW_PEN.z + COW_PEN.halfZ,
};
// South gate, so it faces away from the barn and toward the player.
const COW_GATE: FenceGate = { side: "south", center: COW_PEN.x, width: 4 };
const HORSE_FENCE: FenceRect = {
  minX: HORSE_PEN.x - HORSE_PEN.w / 2,
  maxX: HORSE_PEN.x + HORSE_PEN.w / 2,
  minZ: HORSE_PEN.z - HORSE_PEN.h / 2,
  maxZ: HORSE_PEN.z + HORSE_PEN.h / 2,
};
const HORSE_GATE: FenceGate = { side: "south", center: HORSE_PEN.x, width: 4 };

function BodyPart({
  at,
  scale,
  color,
}: {
  at: [number, number, number];
  scale: [number, number, number];
  color: string;
}) {
  return (
    <mesh position={at} scale={scale} castShadow>
      <sphereGeometry args={[1, 12, 8]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
  );
}
/** Each saddle in the shop gets its own look, driven by SADDLE_STYLES. */
function SaddleModel({ saddle }: { saddle: string }) {
  const style = saddleStyle(saddle);
  const width = style.slim ? 0.56 : 0.8,
    length = style.slim ? 0.58 : 0.7,
    stirrupY = style.stirrups === "short" ? 1.3 : 1.14;
  return (
    <group>
      {style.blanket && (
        <mesh position={[0, 1.45, -0.15]} castShadow>
          <boxGeometry args={[width + 0.28, 0.06, length + 0.28]} />
          <meshStandardMaterial color={style.blanket} roughness={0.9} />
        </mesh>
      )}
      <mesh position={[0, 1.52, -0.15]} castShadow>
        <boxGeometry args={[width, 0.15, length]} />
        <meshStandardMaterial color={style.seat} roughness={style.roughness} />
      </mesh>
      <mesh position={[0, 1.6, -0.48]} castShadow>
        <boxGeometry args={[width * 0.75, 0.14, 0.1]} />
        <meshStandardMaterial color={style.trim} roughness={style.roughness} />
      </mesh>
      {style.horn && (
        <mesh position={[0, 1.64, 0.14]} castShadow>
          <cylinderGeometry args={[0.05, 0.07, 0.16, 8]} />
          <meshStandardMaterial color={style.trim} roughness={0.7} />
        </mesh>
      )}
      {style.patch && (
        <mesh position={[width / 2 + 0.01, 1.5, -0.15]}>
          <boxGeometry args={[0.02, 0.18, 0.22]} />
          <meshStandardMaterial color="#f8f8f8" roughness={0.6} />
        </mesh>
      )}
      {style.stirrups !== "none" &&
        [1, -1].map((side) => (
          <mesh
            key={side}
            position={[side * (width / 2 + 0.02), stirrupY, -0.15]}
            castShadow
          >
            <boxGeometry args={[0.06, 0.28, 0.12]} />
            <meshStandardMaterial
              color={style.trim}
              roughness={style.roughness}
            />
          </mesh>
        ))}
    </group>
  );
}
// The game shell re-renders the whole scene about 25 times a second, and an
// animal is 20-odd meshes of JSX. Nothing here reads a prop per frame — the
// pose comes from refs — so a memo boundary makes those re-renders free.
const FarmAnimal = memo(function FarmAnimal({
  id,
  horse = false,
  color = "#e0ddd0",
  saddle = null,
  ridden = false,
}: {
  id: string;
  horse?: boolean;
  color?: string;
  saddle?: string | null;
  ridden?: boolean;
}) {
  const legs = useRef<THREE.Group>(null),
    root = useRef<THREE.Group>(null),
    neck = useRef<THREE.Group>(null),
    tailRef = useRef<THREE.Group>(null),
    graze = useRef(0),
    rider = useRef<THREE.Group>(null),
    reduced = useRef(false);
  useEffect(() => {
    if (!ridden) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)"),
      sync = () => {
        reduced.current = query.matches;
      };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, [ridden]);
  const shape = livestockGeometry(horse ? "horse" : breedFor(id)),
    coat = coatMaterial(horse ? color : "#ffffff");
  useFrame(({ clock }, delta) => {
    const pose = (horse ? horsePoses : cowPoses).get(id);
    if (!pose || !root.current) return;
    root.current.position.set(
      pose.position.x,
      pose.position.y,
      pose.position.z,
    );
    root.current.rotation.y = pose.heading;
    const amplitude = Math.min(0.5, pose.speed * 0.65),
      phase = pose.distance * 4.8;
    legs.current?.children.forEach((leg, i) => {
      leg.rotation.x =
        Math.sin(phase + [0, Math.PI, 0.65 * Math.PI, 1.65 * Math.PI][i]) *
        amplitude;
    });
    // Standing still, cows and loose horses drop their heads to graze;
    // tails swish at flies. All of it eases, so a walk-off looks natural.
    const t = clock.elapsedTime + (id.length * 7.3) % 11;
    const wantGraze =
      !ridden && pose.speed < 0.08 && Math.sin(t * 0.21) > -0.35 ? 1 : 0;
    graze.current +=
      (wantGraze - graze.current) * (1 - Math.exp(-Math.min(delta, 0.1) * 1.6));
    if (neck.current) {
      const g = graze.current;
      neck.current.rotation.x = g * (horse ? 1.05 : 1.12) + Math.sin(t * 1.7) * 0.03 * g;
      neck.current.position.y = shape.headPivot[1] - g * (horse ? 0.2 : 0.18);
    }
    if (tailRef.current) {
      tailRef.current.rotation.z =
        Math.sin(t * 1.3) * 0.22 + Math.sin(t * 3.7) * 0.06;
      tailRef.current.rotation.x = 0.08 + Math.min(0.4, pose.speed * 0.15);
    }
    if (rider.current)
      rider.current.position.y =
        1.13 +
        (reduced.current
          ? 0
          : Math.sin(phase * 2) * Math.min(0.035, pose.speed * 0.015));
  });
  return (
    <group ref={root}>
      {/* Real-size lofted anatomy with painted coats (see livestock/). */}
      <mesh geometry={shape.body} material={coat} castShadow receiveShadow />
      <group ref={neck} position={shape.headPivot}>
        <mesh geometry={shape.head} material={coat} castShadow />
      </group>
      <group ref={tailRef} position={shape.tailPivot}>
        <mesh geometry={shape.tail} material={coat} castShadow />
      </group>
      <group ref={legs}>
        {shape.legs.map((leg, i) => (
          <group key={i} position={[leg.x, leg.y, leg.z]}>
            <mesh
              geometry={leg.hind ? shape.hind : shape.fore}
              material={coat}
              castShadow
            />
          </group>
        ))}
      </group>
      {saddle && <SaddleModel saddle={saddle} />}
      {ridden && (
        <group ref={rider} position={[0, 1.13, 0]} scale={[1.25, 1, 1]}>
          <RiderModel paint="#a99b74" helmet="equestrian" outfit="plain" />
        </group>
      )}
    </group>
  );
});
// Same story one level up: Farm takes no props, so the memo stops the shell's
// re-render from walking the whole herd.
export const Farm = memo(function Farm() {
  const horses = useFourWheeler3dStore((s) => s.progress.adventure.horses),
    collected = useFourWheeler3dStore(
      (s) => s.progress.adventure.collectedBones,
    );
  const { playerPos, playerQuat } = useGameContext(),
    timer = useRef(0),
    saveTimer = useRef(0),
    lastMounted = useRef<string | null>(null),
    heldCow = useRef<string | null>(null);
  const snapshots = useRef(new Map<string, string>()),
    euler = useMemo(() => new THREE.Euler(0, 0, 0, "YXZ"), []);
  const mountId = useAdventureSession((s) => s.mountId),
    mode = useFourWheeler3dStore((s) => s.mode),
    helmetCam = useFourWheeler3dStore((s) => s.progress.settings.helmetCam);
  const bonePoints = useMemo(
    () => BONE_POINTS.map((b) => ({ ...b, y: heightAt(b.x, b.z) + 0.7 })),
    [],
  );
  useEffect(() => {
    const ids = new Set(horses.map((h) => h.id));
    for (const id of horsePoses.keys())
      if (!ids.has(id)) {
        horsePoses.delete(id);
        snapshots.current.delete(id);
      }
    for (const h of horses) {
      const signature = JSON.stringify([h.position, h.heading]);
      if (!horsePoses.has(h.id) || snapshots.current.get(h.id) !== signature) {
        const p = createFarmPose(h.id, "horse", h.position, h.heading);
        p.position.y = heightAt(p.position.x, p.position.z);
        horsePoses.set(h.id, p);
      }
      snapshots.current.set(h.id, signature);
    }
  }, [horses]);
  useEffect(() => {
    const persist = () => {
      const store = useFourWheeler3dStore.getState();
      let changed = false;
      const next = store.progress.adventure.horses.map((h) => {
        const pose = horsePoses.get(h.id);
        if (
          !pose ||
          snapshots.current.get(h.id) !==
            JSON.stringify([h.position, h.heading])
        )
          return h;
        if (
          Math.hypot(
            pose.position.x - h.position.x,
            pose.position.z - h.position.z,
          ) < 0.01 &&
          Math.abs(pose.heading - h.heading) < 0.01
        )
          return h;
        changed = true;
        const next = horseWithPose(h, pose);
        snapshots.current.set(
          h.id,
          JSON.stringify([next.position, next.heading]),
        );
        return next;
      });
      if (changed)
        store.updateProgress((p) => ({
          ...p,
          adventure: { ...p.adventure, horses: next },
        }));
      saveTimer.current = 0;
    };
    const unregister = registerFarmFlush(persist);
    const stopStore = useFourWheeler3dStore.subscribe((state, previous) => {
      if (
        (state.isPaused && !previous.isPaused) ||
        (!state.hasStarted && previous.hasStarted) ||
        state.mode !== previous.mode
      )
        persist();
    });
    const stopSession = useAdventureSession.subscribe((state, previous) => {
      if (
        state.action?.id !== previous.action?.id &&
        state.action?.name.startsWith("farm:")
      )
        persist();
    });
    const onPageHide = () => persist();
    window.addEventListener("pagehide", onPageHide);
    return () => {
      persist();
      unregister();
      stopStore();
      stopSession();
      window.removeEventListener("pagehide", onPageHide);
      horsePoses.clear();
    };
  }, []);
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState(),
      session = useAdventureSession.getState();
    if (!store.hasStarted || store.isPaused || session.panel) return;
    const dt = Math.min(delta, 0.1);
    if (dt <= 0) return;
    const mountedId = store.mode === "mount" ? session.mountId : null;
    if (lastMounted.current && lastMounted.current !== mountedId) {
      const horse = horsePoses.get(lastMounted.current);
      if (horse) {
        horse.bounds = boundsForHorse(horse.position);
        horse.target = { x: horse.position.x, z: horse.position.z };
        horse.rest = 5;
      }
    }
    lastMounted.current = mountedId;
    if (!session.milking) heldCow.current = null;
    else if (!heldCow.current)
      heldCow.current = nearestCow(session.milking.origin)?.id ?? null;
    for (const cow of cowPoses.values()) {
      advanceFarmPose(cow, dt, cowPoses.values(), cow.id === heldCow.current);
      cow.position.y = heightAt(cow.position.x, cow.position.z);
    }
    for (const horse of horsePoses.values()) {
      if (horse.id === mountedId) {
        const distance = Math.hypot(
          playerPos.current.x - horse.position.x,
          playerPos.current.z - horse.position.z,
        );
        horse.speed = distance / dt;
        horse.distance += Math.min(distance, dt * 12);
        horse.position = {
          x: playerPos.current.x,
          y: playerPos.current.y,
          z: playerPos.current.z,
        };
        euler.setFromQuaternion(playerQuat.current);
        horse.heading = euler.y;
      } else {
        advanceFarmPose(horse, dt, horsePoses.values());
        horse.position.y = heightAt(horse.position.x, horse.position.z);
      }
    }
    saveTimer.current += dt;
    if (saveTimer.current >= 5) flushFarmPoses();
    timer.current += dt;
    if (timer.current < 0.2 || store.mode === "interior") return;
    timer.current = 0;
    const found = BONE_POINTS.find(
      (b) =>
        !store.progress.adventure.collectedBones.includes(b.id) &&
        Math.hypot(playerPos.current.x - b.x, playerPos.current.z - b.z) < 2,
    );
    if (found) {
      store.updateProgress((p) => ({
        ...p,
        adventure: {
          ...p.adventure,
          collectedBones: [...p.adventure.collectedBones, found.id],
        },
      }));
      store.setHint(
        `Found a bone! ${store.progress.adventure.collectedBones.length + 1} of ${BONE_POINTS.length}.`,
      );
    }
  });
  return (
    <>
      <Fence rect={COW_FENCE} gate={COW_GATE} />
      <Fence rect={HORSE_FENCE} gate={HORSE_GATE} />
      {horses.map((h) => (
        <FarmAnimal
          key={h.id}
          id={h.id}
          horse
          color={h.color}
          saddle={h.saddle}
          ridden={h.id === mountId && mode === "mount" && !helmetCam}
        />
      ))}
      {Array.from(cowPoses.keys()).map((id) => (
        <FarmAnimal key={id} id={id} />
      ))}
      {bonePoints
        .filter((b) => !collected.includes(b.id))
        .map((b) => (
          <group key={b.id} position={[b.x, b.y, b.z]} rotation={[0, 0.4, 0.3]}>
            <mesh>
              <capsuleGeometry args={[0.12, 0.65, 4, 8]} />
              <meshStandardMaterial
                color="#eddfaf"
                emissive="#a28638"
                emissiveIntensity={0.2}
              />
            </mesh>
            {[-0.42, 0.42].flatMap((y) =>
              [-0.1, 0.1].map((x) => (
                <BodyPart
                  key={`${x}:${y}`}
                  at={[x, y, 0]}
                  scale={[0.17, 0.17, 0.17]}
                  color="#eddfaf"
                />
              )),
            )}
          </group>
        ))}
    </>
  );
});
