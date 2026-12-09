"use client";

/**
 * Picking things up, in the scene.
 *
 *   - Every frame a ray goes from the camera through the middle of the screen
 *     (the "+") and finds what it points at within reach: a loose thing, a
 *     lumber log, a ride or a hay bale (too heavy), or the grass.
 *   - B picks it up or puts it down. A too-heavy thing only budges a teensy
 *     bit while you strain. F (or the button) rips grass out of the ground.
 *   - What you carry is drawn in your hands, and the heavier it is the
 *     slower you walk (lib/carry.ts holds every number).
 *
 * The loose things are session only: they are back in the yard every load.
 * Lumber logs keep living in the save, exactly as before (lib/lumber.ts).
 */

import { FEATURE_HINTS, gameFeatureTracker, noteHeavyLift } from "../lib/featureHints";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  BallCollider,
  CuboidCollider,
  RigidBody,
  useRapier,
  type RapierRigidBody,
} from "@react-three/rapier";
import * as THREE from "three";

import { useGameContext } from "../lib/gameContext";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { sounds } from "../lib/sounds";
import { tuningFor } from "../lib/vehicles";
import { carriedLogs } from "../lib/lumber";
import { rideLabelFor } from "../lib/rideNames";
import { canPullGrassAt, pullGrassAt } from "../lib/grassSeed";
import { runLumberAction } from "./AdventureRuntime";
import { MAX_SET_DOWN } from "../lib/adventureSchema";
import { palletWood, sackGeometry, sackMaterials } from "./sackModel";
import { useTouchScreen } from "../hooks/useTouchScreen";
import {
  CARRY_ITEMS,
  HEAVY_THINGS,
  boughtItemFor,
  consumeOne,
  setDownAfterDrop,
  worldItems,
  purchaseHint,
  PALLET,
  palletCenter,
  palletsFor,
  sackLook,
  type SackLook,
  NO_TARGET,
  REACH,
  STRAIN_SECONDS,
  carriedKg,
  contextAction,
  liftHeightFor,
  routeB,
  strainCurve,
  weightClass,
  type AimTarget,
  type CarryKind,
  type CarrySpec,
  type LooseItem,
} from "../lib/carry";
import {
  canPullGrass,
  pullGrass,
  registerGrassPuller,
  setAimTarget,
  strainLive,
  useAimStore,
} from "../lib/aimTarget";

/** Test handle reading: where the camera sits relative to your feet. */
const aimInfo = { camera: [0, 0, 0], dir: [0, 0, 0] };

/** How close to the "+" spot a thing still counts as aimed at, in meters. */
const ASSIST_RADIUS = 0.55;

type Placed = LooseItem;

/** Shared materials, so thirteen props cost a handful of draw states. */
const materialCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: string, roughness = 0.85) {
  const key = `${color}|${roughness}`;
  let m = materialCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness });
    materialCache.set(key, m);
  }
  return m;
}

/** How one carriable thing looks, centered on its box. */
const ItemMesh = memo(function ItemMesh({
  spec,
  look,
}: {
  spec: CarrySpec;
  /** The printed sack front, for bought bags. */
  look?: SackLook;
}) {
  const [w, h, d] = spec.size;
  switch (spec.shape) {
    case "bag": {
      const printed = look ?? sackLook("");
      const materials = sackMaterials(printed);
      return (
        <group>
          {/* A filled sack, slumped into a pillow (components/sackModel.ts). */}
          <mesh
            castShadow
            receiveShadow
            geometry={sackGeometry(w, h, d)}
            material={materials}
          />
          {/* The stitched top seam, folded over into a flap. */}
          <mesh
            position={[w / 2 - 0.035, -h * 0.12, 0]}
            rotation={[0, 0, -0.35]}
            material={materials[0]}
            castShadow
          >
            <boxGeometry args={[0.075, 0.012, d * 0.78]} />
          </mesh>
          <mesh position={[w / 2 - 0.06, -h * 0.07, 0]} material={mat("#6d5a3a", 1)}>
            <boxGeometry args={[0.008, 0.008, d * 0.74]} />
          </mesh>
        </group>
      );
    }
    case "box":
      return (
        <group>
          <mesh castShadow receiveShadow material={mat(spec.color)}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          <mesh position={[0, h / 2 + 0.002, 0]} material={mat(spec.trim)}>
            <boxGeometry args={[w * 1.005, 0.006, d * 0.2]} />
          </mesh>
        </group>
      );
    case "bale":
      return (
        <group>
          <mesh castShadow receiveShadow material={mat(spec.color, 1)}>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          {[-0.25, 0.25].map((x) => (
            <mesh key={x} position={[x * w, 0, 0]} material={mat(spec.trim, 1)}>
              <boxGeometry args={[0.02, h * 1.02, d * 1.02]} />
            </mesh>
          ))}
        </group>
      );
    case "log":
      return (
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow receiveShadow material={mat(spec.color, 1)}>
            <cylinderGeometry args={[h / 2, h / 2, w, 10]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, (s * w) / 2, 0]} material={mat(spec.trim, 0.9)}>
              <cylinderGeometry args={[h / 2 - 0.01, h / 2 - 0.01, 0.01, 10]} />
            </mesh>
          ))}
        </group>
      );
    case "ball":
      return (
        <mesh castShadow material={mat(spec.color, 0.7)}>
          <sphereGeometry args={[w / 2, 14, 10]} />
        </mesh>
      );
    case "rope":
      return (
        <group rotation={[0, 0, Math.PI / 2]}>
          <mesh castShadow material={mat(spec.color, 1)}>
            <cylinderGeometry args={[h / 3, h / 3, w * 0.8, 8]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[0, (s * w) / 2 - s * 0.03, 0]} material={mat(spec.trim, 1)}>
              <sphereGeometry args={[h / 2, 8, 6]} />
            </mesh>
          ))}
        </group>
      );
    case "bucket":
      return (
        <group>
          <mesh castShadow receiveShadow material={mat(spec.color, 0.6)}>
            <cylinderGeometry args={[w / 2, w * 0.4, h, 14, 1, true]} />
          </mesh>
          <mesh position={[0, -h / 2 + 0.01, 0]} material={mat(spec.color, 0.6)}>
            <cylinderGeometry args={[w * 0.4, w * 0.4, 0.02, 14]} />
          </mesh>
          <mesh position={[0, h / 2, 0]} rotation={[0, 0, 0]} material={mat(spec.trim, 0.4)}>
            <torusGeometry args={[w / 2, 0.008, 6, 18, Math.PI]} />
          </mesh>
        </group>
      );
  }
});

/** One loose thing lying in the world: a real physics body you can bump. */
function LooseBody({
  placed,
  bind,
}: {
  placed: Placed;
  bind: (id: string, body: RapierRigidBody | null) => void;
}) {
  const spec = CARRY_ITEMS[placed.item];
  const [w, h, d] = spec.size;
  const [start] = useState<[number, number, number]>(() => [
    placed.x,
    heightAt(placed.x, placed.z) + placed.lift + h / 2 + 0.03,
    placed.z,
  ]);
  return (
    <RigidBody
      ref={(b) => bind(placed.id, b)}
      type="dynamic"
      colliders={false}
      position={start}
      rotation={[0, placed.heading, 0]}
      linearDamping={0.4}
      angularDamping={0.6}
      userData={{ carryId: placed.id }}
    >
      {spec.shape === "ball" ? (
        <BallCollider args={[w / 2]} mass={spec.kg} restitution={0.6} />
      ) : (
        <CuboidCollider args={[w / 2, h / 2, d / 2]} mass={spec.kg} friction={0.9} />
      )}
      <ItemMesh spec={spec} look={sackLook(placed.key)} />
    </RigidBody>
  );
}

/** A real slatted wooden pallet the delivered sacks sit on. */
const Pallet = memo(function Pallet({ index }: { index: number }) {
  const c = palletCenter(index);
  const { wood, dark } = palletWood();
  const { width: w, depth: d, height: h } = PALLET;
  const board = 0.022,
    block = h - 2 * board;
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[c.x, heightAt(c.x, c.z), c.z]}
      name="delivery-pallet"
    >
      <CuboidCollider args={[w / 2, h / 2, d / 2]} position={[0, h / 2, 0]} />
      {/* Seven top deck boards running the long way. */}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh
          key={`t${i}`}
          position={[0, h - board / 2, -d / 2 + 0.05 + (i * (d - 0.1)) / 6]}
          material={i % 3 === 1 ? dark : wood}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[w, board, 0.1]} />
        </mesh>
      ))}
      {/* Three stringers underneath, then three bottom boards. */}
      {[-1, 0, 1].map((s) => (
        <mesh key={`s${s}`} position={[s * (w / 2 - 0.05), board + block / 2, 0]} material={dark} castShadow>
          <boxGeometry args={[0.1, block, d]} />
        </mesh>
      ))}
      {[-1, 0, 1].map((s) => (
        <mesh key={`b${s}`} position={[0, board / 2, s * (d / 2 - 0.06)]} material={wood} receiveShadow>
          <boxGeometry args={[w, board, 0.12]} />
        </mesh>
      ))}
    </RigidBody>
  );
});

/** The near end of a too-heavy thing, being budged right now. */
type Strain = {
  handle: number;
  kg: number;
  start: number;
  origin: THREE.Vector3;
  rotation: THREE.Quaternion;
  /**
   * The body's own axis pointing at the near end or side (toward you), or
   * zero to lift it level. Its far end stays on the ground.
   */
  along: THREE.Vector3;
  /** Center to the near end along that axis, in meters. */
  half: number;
};

const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _chest = new THREE.Vector3();
const _hit = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _pivot = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _scale = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function CarryRuntime() {
  const { world, rapier, rigidBodyStates } = useRapier();
  const { playerPos, playerQuat } = useGameContext();
  // Only bought things lie around: the inventory says how many, the save
  // says where the set-down ones are, the rest wait on the farm pallet.
  const inventory = useFourWheeler3dStore((s) => s.progress.adventure.inventory);
  const setDown = useFourWheeler3dStore((s) => s.progress.adventure.setDown);
  const placed = useMemo(
    () => worldItems(inventory, setDown ?? []),
    [inventory, setDown],
  );
  const [held, setHeld] = useState<string | null>(null);
  const heldGroup = useRef<THREE.Group>(null);
  const logsGroup = useRef<THREE.Group>(null);
  const bodies = useRef(new Map<string, RapierRigidBody>());
  const ray = useMemo(
    () => new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }),
    [rapier],
  );
  const assistBall = useMemo(() => new rapier.Ball(ASSIST_RADIUS), [rapier]);
  const strain = useRef<Strain | null>(null);
  const seenRequest = useRef(0);
  const heldRef = useRef<string | null>(null);
  heldRef.current = held;
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const touch = useTouchScreen();
  const touchRef = useRef(touch);
  touchRef.current = touch;
  const logCount = useFourWheeler3dStore((s) =>
    carriedLogs(s.progress.adventure.inventory),
  );

  // Buying a bag puts it on the farm pallet; using one up (pouring seed into
  // the spreader, feeding the deer) takes the one in your hands first.
  useEffect(() => {
    const counts = (inv: Record<string, number>) =>
      Object.fromEntries(
        Object.keys(inv)
          .filter((k) => boughtItemFor(k))
          .map((k) => [k, inv[k] ?? 0]),
      ) as Record<string, number>;
    let lastInventory = useFourWheeler3dStore.getState().progress.adventure.inventory;
    let last = counts(lastInventory);
    const timers: number[] = [];
    const fresh = new Set<string>();
    const stop = useFourWheeler3dStore.subscribe((state) => {
      const inventory = state.progress.adventure.inventory;
      if (inventory === lastInventory) return;
      lastInventory = inventory;
      const now = counts(inventory);
      const before = last;
      last = now;
      for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) {
        const was = before[key] ?? 0,
          is = now[key] ?? 0;
        if (is > was) {
          // Gather a moment of buying, then say it once.
          fresh.add(key);
          if (!timers.length)
            timers.push(
              window.setTimeout(() => {
                timers.length = 0;
                const kinds = [...fresh];
                fresh.clear();
                useFourWheeler3dStore
                  .getState()
                  .setHint(purchaseHint(kinds, touchRef.current));
              }, 1500),
            );
        } else if (is < was) {
          const carrying = useAimStore.getState().carrying;
          const held = carrying?.kind === "item"
            ? placedRef.current.find((p) => p.id === carrying.id)
            : null;
          if (held && held.key === key) {
            setHeld(null);
            heldRef.current = null;
            useAimStore.setState({ carrying: null });
            useFourWheeler3dStore.getState().updateProgress((p) => ({
              ...p,
              adventure: {
                ...p.adventure,
                setDown: consumeOne(p.adventure.setDown ?? [], key, held.index),
              },
            }));
          }
        }
      }
    });
    return () => {
      stop();
      timers.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Grass pulling comes from the grass code (lib/grassSeed.ts).
  useEffect(
    () => registerGrassPuller({ canPull: canPullGrassAt, pull: pullGrassAt }),
    [],
  );

  const bind = useMemo(
    () => (id: string, body: RapierRigidBody | null) => {
      if (body) bodies.current.set(id, body);
      else bodies.current.delete(id);
    },
    [],
  );

  /** Facing direction on the ground, from the walker's rotation. */
  const heading = () => {
    const q = playerQuat.current;
    return 2 * Math.atan2(q.y, q.w);
  };

  const endStrain = () => {
    const s = strain.current;
    strain.current = null;
    strainLive.since = -1;
    useAimStore.setState({ straining: false });
    if (!s) return;
    const body = world.getRigidBody(s.handle);
    if (!body) return;
    if (body.isFixed()) placeBody(s.handle, s.origin, s.rotation);
  };

  /** Put a fixed body (and the model riding on it) exactly here. */
  const placeBody = (
    handle: number,
    position: THREE.Vector3,
    rotation: THREE.Quaternion,
  ) => {
    const body = world.getRigidBody(handle);
    if (!body) return;
    body.setTranslation(position, false);
    body.setRotation(rotation, false);
    // Fixed bodies may count as asleep, and then nothing redraws the model.
    const state = rigidBodyStates.get(handle);
    if (state && state.meshType === "mesh") {
      _m.compose(position, rotation, state.scale)
        .premultiply(state.invertedWorldMatrix)
        .decompose(state.object.position, state.object.quaternion, _scale);
    }
  };

  const hint = (text: string) =>
    useFourWheeler3dStore.getState().setHint(text);

  const pickUp = (target: AimTarget) => {
    if (target.kind === "item") {
      const spec = CARRY_ITEMS[target.item];
      bodies.current.delete(target.id);
      setHeld(target.id);
      heldRef.current = target.id;
      useAimStore.setState({
        carrying: { kind: "item", id: target.id, item: target.item },
      });
      setAimTarget(NO_TARGET);
      const weight = weightClass(spec.kg);
      if (weight === "heavy")
        hint(`Oof! The ${spec.name.toLowerCase()} is really heavy. You walk really slow.`);
      else if (weight === "medium")
        hint(`Got the ${spec.name.toLowerCase()}! It is heavy, so you walk a bit slower.`);
      return;
    }
    if (target.kind === "log") {
      runLumberAction("lumber:pickup", target.logId);
      return;
    }
    if (target.kind === "heavy") lift(target);
  };

  const lift = (target: Extract<AimTarget, { kind: "heavy" }>) => {
    if (strain.current) return;
    const body = world.getRigidBody(target.body);
    if (!body) return;
    // Never budge a ride somebody is in.
    const store = useFourWheeler3dStore.getState();
    if (
      target.vehicleId &&
      target.vehicleId === store.progress.adventure.activeVehicleId &&
      store.mode !== "foot"
    )
      return;
    const t = body.translation(),
      r = body.rotation();
    const origin = new THREE.Vector3(t.x, t.y, t.z);
    const rotation = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    // Grab the end or the side you are standing at: the far one stays down.
    const local = _dir
      .copy(playerPos.current)
      .sub(origin)
      .applyQuaternion(_q.copy(rotation).invert());
    const along = new THREE.Vector3();
    let half = 1;
    if (target.vehicleId) {
      const chassis = tuningFor(
        store.progress.adventure.fleet[target.vehicleId]?.type ?? "atv",
      ).chassis;
      const halfWidth = Math.max(0.4, chassis.width / 2),
        halfLength = Math.max(0.6, chassis.length / 2);
      if (Math.abs(local.x) / halfWidth > Math.abs(local.z) / halfLength) {
        along.set(Math.sign(local.x) || 1, 0, 0);
        half = halfWidth;
      } else {
        along.set(0, 0, Math.sign(local.z) || 1);
        half = halfLength;
      }
    }
    strain.current = {
      handle: target.body,
      kg: target.kg,
      start: performance.now(),
      origin,
      rotation,
      along,
      half,
    };
    strainLive.since = performance.now();
    useAimStore.setState({ straining: true });
    // Trying a ride again and again: point at the winch (lib/featureHints.ts).
    const again = noteHeavyLift(gameFeatureTracker, Boolean(target.vehicleId), Date.now());
    hint(again ? FEATURE_HINTS[again] : `Too heavy! You can only lift the ${target.name} a tiny bit.`);
  };

  const drop = () => {
    const carrying = useAimStore.getState().carrying;
    if (!carrying) return;
    if (carrying.kind === "logs") {
      runLumberAction("lumber:stack", undefined);
      return;
    }
    const spec = CARRY_ITEMS[carrying.item];
    const h = heading();
    const reach = 0.55 + spec.size[2] / 2;
    const x = playerPos.current.x + Math.sin(h) * reach;
    const z = playerPos.current.z + Math.cos(h) * reach;
    const item = placedRef.current.find((p) => p.id === carrying.id);
    if (item) {
      const store = useFourWheeler3dStore.getState();
      store.updateProgress((p) => ({
        ...p,
        adventure: {
          ...p.adventure,
          setDown: setDownAfterDrop(
            p.adventure.setDown ?? [],
            p.adventure.inventory,
            item.key,
            item.index,
            { x, z, heading: h },
            MAX_SET_DOWN,
          ),
        },
      }));
    }
    setHeld(null);
    heldRef.current = null;
    useAimStore.setState({ carrying: null });
    sounds.playThud(Math.min(1, spec.kg / 60));
  };

  const run = (action: string) => {
    const state = useAimStore.getState();
    const target = state.target;
    if (action === "drop") drop();
    else if (action === "pickup" || action === "lift") pickUp(target);
    else if (action === "pullGrass" && target.kind === "grass") {
      if (pullGrass(target.x, target.z)) setAimTarget(NO_TARGET);
    }
  };

  // B picks up and drops, F rips grass. Caught before the hunting keys see
  // B, and only when there is something to pick up or put down: otherwise B
  // still drops deer corn, and aircraft B still drops bombs.
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.repeat || (event.code !== "KeyB" && event.code !== "KeyF"))
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.matches("input,textarea,select") || target.isContentEditable)
      )
        return;
      const store = useFourWheeler3dStore.getState();
      const aim = useAimStore.getState();
      const blocked = !store.hasStarted || store.isPaused || !aim.active;
      if (event.code === "KeyF") {
        if (store.mode !== "foot" || blocked || aim.carrying) return;
        const action = contextAction(aim.target, null);
        if (action?.action !== "pullGrass") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        run("pullGrass");
        return;
      }
      const route = routeB({
        mode: store.mode,
        carrying: aim.carrying,
        target: aim.target,
        blocked,
      });
      if (route === "pass") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      run(route);
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
    // run reads everything live through refs and stores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A test handle for browser walks. Never attached in a production build.
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as Window & { __fw3dCarry?: unknown };
    w.__fw3dCarry = {
      state: () => {
        const s = useAimStore.getState();
        return {
          active: s.active,
          target: s.target,
          carrying: s.carrying,
          straining: s.straining,
          kg: carriedKg(s.carrying),
        };
      },
      items: () =>
        placedRef.current.map((p) => {
          const b = bodies.current.get(p.id);
          const t = b?.translation();
          return { id: p.id, held: heldRef.current === p.id, at: t ? [t.x, t.y, t.z] : null };
        }),
      act: (action: string) => run(action),
      canPull: (x: number, z: number) => canPullGrass(x, z),
      // Test only: pretend a purchase landed, or a bag got used up.
      grant: (key: string, n: number) =>
        useFourWheeler3dStore.getState().updateProgress((p) => ({
          ...p,
          adventure: {
            ...p.adventure,
            inventory: {
              ...p.adventure.inventory,
              [key]: Math.max(0, (p.adventure.inventory[key] ?? 0) + n),
            },
          },
        })),
      setDown: () => useFourWheeler3dStore.getState().progress.adventure.setDown,
      aim: () => aimInfo,
      strain: () => {
        const st = strain.current;
        const body = st && world.getRigidBody(st.handle);
        if (!st || !body) return null;
        const t = body.translation(),
          r = body.rotation();
        // Near end height above where it started, in meters.
        const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
        const end = st.along.clone().multiplyScalar(st.half).applyQuaternion(q).add(new THREE.Vector3(t.x, t.y, t.z));
        const was = st.along.clone().multiplyScalar(st.half).applyQuaternion(st.rotation).add(st.origin);
        return { nearEndRise: end.y - was.y, centerRise: t.y - st.origin.y };
      },
    };
    return () => {
      delete w.__fw3dCarry;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Work out what the "+" is on, from the camera through the screen middle. */
  const aim = (camera: THREE.Camera): AimTarget => {
    const feet = playerPos.current;
    _chest.set(feet.x, feet.y + 1.0, feet.z);
    camera.getWorldPosition(_origin);
    camera.getWorldDirection(_dir);
    const toChest = _origin.distanceTo(_chest);
    aimInfo.camera = [_origin.x - feet.x, _origin.y - feet.y, _origin.z - feet.z];
    aimInfo.dir = [_dir.x, _dir.y, _dir.z];
    const maxToi = toChest + REACH + 0.5;
    ray.origin = { x: _origin.x, y: _origin.y, z: _origin.z };
    ray.dir = { x: _dir.x, y: _dir.y, z: _dir.z };
    const hit = world.castRay(
      ray,
      maxToi,
      true,
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      notMe,
    );
    if (hit) {
      _hit.copy(_dir).multiplyScalar(hit.timeOfImpact).add(_origin);
      const direct =
        _hit.distanceTo(_chest) <= REACH ? identify(hit.collider, _hit) : null;
      if (direct) return direct;
      // Passing just over a sack on the way down still counts.
      const over = sweep(toChest - 0.5, hit.timeOfImpact);
      if (over) return over;
      if (_hit.distanceTo(_chest) <= REACH) {
        // Something else in the way (a wall, a fence, a tree).
        if (Math.abs(_hit.y - heightAt(_hit.x, _hit.z)) > 0.35) return NO_TARGET;
        return assist(_hit) ?? groundAt(_hit.x, _hit.z);
      }
      if (hit.timeOfImpact < toChest) return NO_TARGET;
    }
    else {
      const over = sweep(toChest - 0.5, maxToi);
      if (over) return over;
    }
    // No collider there yet (streaming chunks): march along the ray over the
    // terrain itself, from the near side of you out to arm's reach.
    const from = Math.max(0, toChest - REACH);
    for (let s = from; s <= maxToi; s += 0.2) {
      const x = _origin.x + _dir.x * s,
        y = _origin.y + _dir.y * s,
        z = _origin.z + _dir.z * s;
      if (y <= heightAt(x, z)) {
        _hit.set(x, y, z);
        if (_hit.distanceTo(_chest) > REACH) return NO_TARGET;
        return assist(_hit) ?? groundAt(x, z);
      }
    }
    // Eyes view looks level, so the ground near your feet is what you mean.
    if (Math.hypot(_origin.x - feet.x, _origin.z - feet.z) < 0.6) {
      const h = heading();
      return groundAt(feet.x + Math.sin(h) * 1.3, feet.z + Math.cos(h) * 1.3);
    }
    return NO_TARGET;
  };

  /**
   * Walk along the aim line and, wherever it runs low over the ground within
   * reach, look for something to pick up right under it. The "+" at head
   * height skims over a low sack before it reaches the grass.
   */
  const sweep = (from: number, to: number): AimTarget | null => {
    for (let s = Math.max(0, from); s <= to; s += 0.35) {
      _probe.copy(_dir).multiplyScalar(s).add(_origin);
      const ground = heightAt(_probe.x, _probe.z);
      if (_probe.y - ground > 0.9 || _probe.distanceTo(_chest) > REACH) continue;
      _probe.y = ground;
      const found = assist(_probe);
      if (found) return found;
    }
    return null;
  };

  /** Look straight through yourself. */
  const notMe = (collider: ReturnType<typeof world.getCollider>) => {
    const parent = collider.parent();
    return !(
      parent &&
      parent.isKinematic() &&
      collider.shapeType() === rapier.ShapeType.Capsule
    );
  };

  /**
   * Aim help for small hands: when the "+" lands on the ground right next to
   * something you can pick up (or under a ride's belly), that thing counts.
   */
  const assist = (point: THREE.Vector3): AimTarget | null => {
    let found: AimTarget | null = null;
    world.intersectionsWithShape(
      { x: point.x, y: point.y + 0.35, z: point.z },
      { x: 0, y: 0, z: 0, w: 1 },
      assistBall,
      (collider) => {
        found = identify(collider, point);
        return found === null;
      },
      rapier.QueryFilterFlags.EXCLUDE_SENSORS,
      undefined,
      undefined,
      undefined,
      notMe,
    );
    return found;
  };

  const groundAt = (x: number, z: number): AimTarget =>
    canPullGrass(x, z) ? { kind: "grass", x, z } : NO_TARGET;

  const identify = (
    collider: ReturnType<typeof world.getCollider>,
    point: THREE.Vector3,
  ): AimTarget | null => {
    const body = collider.parent();
    if (!body) return null;
    const data = body.userData as { carryId?: string; remotePlayer?: boolean } | undefined;
    // Never another player (multiplayer): nobody lifts, grabs or throws them.
    if (data?.remotePlayer) return null;
    if (data?.carryId) {
      const item = placedRef.current.find((p) => p.id === data.carryId);
      if (item && heldRef.current !== item.id)
        return { kind: "item", id: item.id, item: item.item as CarryKind };
    }
    const store = useFourWheeler3dStore.getState();
    const adventure = store.progress.adventure;
    const t = body.translation();
    // A parked ride: its body sits right where the save says it is.
    for (const v of Object.values(adventure.fleet)) {
      if (Math.abs(v.position.x - t.x) < 0.75 && Math.abs(v.position.z - t.z) < 0.75) {
        if (
          v.id === adventure.activeVehicleId &&
          ["vehicle", "boat", "aircraft"].includes(store.mode)
        )
          return null;
        return {
          kind: "heavy",
          // The real display name: "Ford F-250 Super Duty", "Army Jeep (Humvee)".
          name: rideLabelFor(v),
          kg: tuningFor(v.type).mass,
          body: body.handle,
          vehicleId: v.id,
        };
      }
    }
    // The round bales in the yard.
    const object = rigidBodyStates.get(body.handle)?.object;
    if (object?.name === "yard-hay")
      return {
        kind: "heavy",
        name: "round hay bales",
        kg: HEAVY_THINGS.roundBale,
        body: body.handle,
      };
    // A lumber log lying where a tree came down.
    for (const log of adventure.logs ?? []) {
      if (Math.hypot(log.x - point.x, log.z - point.z) < 0.95)
        return { kind: "log", logId: log.id };
    }
    return null;
  };

  useFrame(({ camera }) => {
    const store = useFourWheeler3dStore.getState(),
      session = useAdventureSession.getState(),
      aimState = useAimStore.getState();
    const onFoot = store.mode === "foot";
    const active =
      store.hasStarted && !store.isPaused && onFoot && !session.panel && !session.scope;
    if (aimState.active !== active) useAimStore.setState({ active });

    // A bag that is gone from the inventory (sold, used) leaves your hands too.
    const inHands = aimState.carrying;
    if (
      inHands?.kind === "item" &&
      !placedRef.current.some((p) => p.id === inHands.id)
    ) {
      const gone = inHands;
      setHeld(null);
      heldRef.current = null;
      if (useAimStore.getState().carrying === gone)
        useAimStore.setState({ carrying: null });
    }

    // Hopping on a ride puts down whatever is in your hands first.
    if (!onFoot && aimState.carrying?.kind === "item") drop();

    // Lumber logs in your arms live in the save; mirror them here.
    const current = useAimStore.getState().carrying;
    if (!current || current.kind === "logs") {
      const want = logCount > 0 && onFoot ? { kind: "logs" as const, count: logCount } : null;
      if ((want?.count ?? 0) !== (current?.kind === "logs" ? current.count : 0))
        useAimStore.setState({ carrying: want });
    }

    // HUD taps.
    const request = aimState.request;
    if (request && request.id !== seenRequest.current) {
      seenRequest.current = request.id;
      if (active) run(request.action);
    }

    // Strain on something too heavy: the near end comes up a teensy bit.
    const s = strain.current;
    if (s) {
      const t = (performance.now() - s.start) / 1000;
      if (t >= STRAIN_SECONDS || !onFoot) endStrain();
      else {
        const body = world.getRigidBody(s.handle);
        if (!body) endStrain();
        else if (body.isFixed()) {
          const lift = liftHeightFor(s.kg) * strainCurve(t);
          if (s.along.lengthSq() === 0) {
            _pivot.copy(s.origin);
            _pivot.y += lift;
            placeBody(s.handle, _pivot, s.rotation);
          } else {
            // Tip it up about the far edge, so only the near end leaves the ground.
            const angle = lift / (2 * s.half);
            _forward.copy(s.along).applyQuaternion(s.rotation);
            _axis.crossVectors(_forward, UP).normalize();
            _pivot.copy(s.origin).addScaledVector(_forward, -s.half);
            _q.setFromAxisAngle(_axis, angle);
            const position = _hit.copy(s.origin).sub(_pivot).applyQuaternion(_q).add(_pivot);
            const rotation = new THREE.Quaternion().multiplyQuaternions(_q, s.rotation);
            placeBody(s.handle, position, rotation);
          }
        }
      }
    }

    // A loose thing that slipped under the ground (a chunk not loaded yet)
    // pops back up on top of it.
    for (const [id, body] of bodies.current) {
      const p = body.translation();
      const ground = heightAt(p.x, p.z);
      if (p.y < ground - 0.6) {
        const item = placedRef.current.find((i) => i.id === id);
        const h = item ? CARRY_ITEMS[item.item].size[1] : 0.3;
        body.setTranslation({ x: p.x, y: ground + h / 2 + 0.05, z: p.z }, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
    }

    // What you hold, out in front of your chest.
    const h = heading();
    const carrying = useAimStore.getState().carrying;
    const kg = carriedKg(carrying);
    const heavy = weightClass(kg) === "heavy";
    const feet = playerPos.current;
    for (const group of [heldGroup.current, logsGroup.current]) {
      if (!group) continue;
      const depth =
        group === heldGroup.current && carrying?.kind === "item"
          ? CARRY_ITEMS[carrying.item].size[2]
          : 0.3;
      // Hugged against the chest, a little lower when it is really heavy.
      const out = 0.2 + depth / 2;
      group.position.set(
        feet.x + Math.sin(h) * out,
        feet.y + (heavy ? 0.98 : 1.12) + (heavy ? Math.sin(performance.now() / 160) * 0.01 : 0),
        feet.z + Math.cos(h) * out,
      );
      group.rotation.set(0, h, 0);
    }

    // And finally, what the "+" is on.
    if (!active || strain.current) {
      if (aimState.targetKey !== "none") setAimTarget(NO_TARGET);
      return;
    }
    setAimTarget(aim(camera));
  });

  const heldItem = held ? placed.find((p) => p.id === held) : null;
  const pallets = palletsFor(placed);
  return (
    <>
      {Array.from({ length: pallets }, (_, i) => (
        <Pallet key={i} index={i} />
      ))}
      {placed.map((p) =>
        p.id === held ? null : (
          <LooseBody
            key={`${p.id}@${p.x.toFixed(2)},${p.z.toFixed(2)}`}
            placed={p}
            bind={bind}
          />
        ),
      )}
      {heldItem && (
        <group ref={heldGroup} name="carried-item">
          <ItemMesh
            spec={CARRY_ITEMS[heldItem.item]}
            look={sackLook(heldItem.key)}
          />
        </group>
      )}
      {!heldItem && logCount > 0 && (
        <group ref={logsGroup} name="carried-logs">
          {Array.from({ length: Math.min(4, logCount) }, (_, i) => (
            <group key={i} position={[((i % 2) - 0.5) * 0.24 * (logCount > 1 ? 1 : 0), Math.floor(i / 2) * 0.2, 0]}>
              <ItemMesh spec={CARRY_ITEMS.log} />
            </group>
          ))}
        </group>
      )}
    </>
  );
}

export default CarryRuntime;
