"use client";

import { gameHour, seededBladeScale, seededInChunk } from "../lib/grassSeed";
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CapsuleCollider, CuboidCollider, RigidBody } from "@react-three/rapier";
import { useAdventureSession } from "../lib/adventureSession";
import { parseAirImpact } from "../lib/transport";
import { useFourWheeler3dStore } from "../lib/store";
import { useActivitiesSession } from "../lib/activitiesSession";
import { isGrassCut, sceneryId } from "../lib/activities";
import { isPlayerRideHit, isTreeCrash } from "../lib/treeCrash";
import { speedBeforeImpact } from "../lib/treeCrashSession";
import { crashIntoTree } from "./TreeCrash";
import { LOD_FRAME_INTERVAL, WORLD } from "../lib/constants";
import {
  chunkOrigin,
  chunkCoordsFor,
  heightAt,
  propsForChunk,
  type PlacedProp,
} from "../lib/terrain";
import { useGameContext } from "../lib/gameContext";
import { forestGeometry, forestMaterials } from "./forestGeometry";
import { GrassAssets, RockAssets, type AssetPlacement } from "./WorldAssets";

// Six shared geometry pairs; tree count never creates more meshes or materials.
const TREES = ([0, 1, 2] as const).map((species) => ({
  near: forestGeometry(species),
  far: forestGeometry(species, true),
}));
/**
 * Far and simple rocks: a lumpy boulder (an icosahedron pushed in and out
 * by noise, flattened so it sits like a real stone) wearing the same local
 * mossy rock photo textures as the detailed Poly Haven rocks up close.
 */
function boulderGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute("position");
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n =
      Math.sin(v.x * 3.1 + v.y * 1.7) * 0.12 +
      Math.sin(v.z * 4.3 - v.x * 2.2) * 0.08 +
      Math.sin(v.y * 7.9 + v.z * 5.1) * 0.04;
    v.multiplyScalar(1 + n);
    v.y = v.y > 0 ? v.y * 0.72 : v.y * 0.5;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
const ROCK = boulderGeometry();
const ROCK_MATERIAL = (() => {
  const material = new THREE.MeshStandardMaterial({
    color: "#c4c4bc",
    roughness: 1,
  });
  if (typeof window === "undefined") return material;
  const loader = new THREE.TextureLoader();
  const base =
    "/games/four-wheeler-3d/assets/rock_moss_set_01/textures/rock_moss_set_01";
  const map = loader.load(`${base}_diff_1k.jpg`);
  map.colorSpace = THREE.SRGBColorSpace;
  const normal = loader.load(`${base}_nor_gl_1k.jpg`);
  for (const t of [map, normal]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
  }
  material.map = map;
  material.normalMap = normal;
  return material;
})();
/**
 * Forest floor deadwood: a fallen branch or small log lying near some trees.
 * Solid like a real log: a lying capsule you bump and climb over, never
 * pass through (see DEADWOOD_RADIUS). Lies along +x, 1 m long before the
 * per-instance scale.
 */
const DEADWOOD = (() => {
  const g = new THREE.CylinderGeometry(0.06, 0.09, 1, 7, 1);
  g.rotateZ(Math.PI / 2);
  // A side twig, so it reads as a branch rather than a pole.
  const twig = new THREE.CylinderGeometry(0.015, 0.03, 0.4, 5, 1);
  twig.rotateZ(Math.PI / 2 - 0.7);
  twig.translate(0.15, 0.12, 0.04);
  const merged = mergeGeometries([g.toNonIndexed(), twig.toNonIndexed()])!;
  g.dispose();
  twig.dispose();
  merged.translate(0, 0.07, 0);
  return merged;
})();
/** Collider radius per unit of deadwood scale: the log's mean thickness. */
const DEADWOOD_RADIUS = 0.075;

const DETAIL_DISTANCE = 72;
const TREE_DETAIL_DISTANCE = 110;
const DETAIL_ROCKS = 8;
let lastSceneryImpact: object | null = null;

/** A repeatable 0..1 number from a placed prop, for natural variation. */
function vary(item: PlacedProp, salt: number): number {
  const s = Math.sin(item.x * 12.9898 + item.z * 78.233 + salt * 37.719) * 43758.5453;
  return s - Math.floor(s);
}

const leafTint = new THREE.Color();

function fillInstances(
  mesh: THREE.InstancedMesh | null,
  items: PlacedProp[],
  originX: number,
  originZ: number,
  natural = false,
) {
  if (!mesh) return;
  const transform = new THREE.Object3D();
  items.forEach((item, i) => {
    transform.position.set(item.x - originX, item.y, item.z - originZ);
    transform.rotation.set(0, item.rotation, 0);
    transform.scale.setScalar(item.scale);
    if (natural) {
      // No two trees alike: a slight lean, taller or squatter, wider or
      // narrower, and a crown colour from deep green to sun-yellowed.
      transform.rotation.x = (vary(item, 1) - 0.5) * 0.07;
      transform.rotation.z = (vary(item, 2) - 0.5) * 0.07;
      const tall = 0.85 + vary(item, 3) * 0.35;
      const wide = 0.88 + vary(item, 4) * 0.25;
      transform.scale.set(item.scale * wide, item.scale * tall, item.scale * wide);
      const hue = vary(item, 5);
      leafTint.setRGB(0.85 + hue * 0.2, 0.9 + hue * 0.12, 0.8 + (1 - hue) * 0.15);
      mesh.setColorAt(i, leafTint);
    }
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
  });
  if (natural && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}

// Memo boundaries: the whole scene re-renders whenever the game shell does,
// and rebuilding these elements is pure churn: everything they animate is
// driven by refs and instance matrices, not by props.
const PlacedMesh = memo(function PlacedMesh({
  geometry,
  material,
  items,
  origin,
  shadow = false,
  natural = false,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: PlacedProp[];
  origin: { x: number; z: number };
  shadow?: boolean;
  /** Trees: lean, shape and colour variation per instance. */
  natural?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const instance = ref.current;
    return () => {
      instance?.dispose();
    };
  }, [geometry, material, items.length]);
  useLayoutEffect(
    () => fillInstances(ref.current, items, origin.x, origin.z, natural),
    [items, origin, geometry, natural],
  );
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, Math.max(1, items.length)]}
      castShadow={shadow}
      receiveShadow
      dispose={null}
    />
  );
});

/** Placement and collision data remain unchanged; only nearby visual detail is streamed. */
export const ChunkProps = memo(function ChunkProps({
  cx,
  cz,
}: {
  cx: number;
  cz: number;
}) {
  const { playerPos, playerQuat, playerSpeedRef } = useGameContext();
  const origin = useMemo(() => chunkOrigin(cx, cz), [cx, cz]);
  const original = useMemo(() => propsForChunk(cx, cz), [cx, cz]);
  useEffect(
    () =>
      useAdventureSession.subscribe((session, previous) => {
        if (
          session.action?.name !== "air:impact" ||
          session.action.id === previous.action?.id
        )
          return;
        if (lastSceneryImpact === session.action) return;
        lastSceneryImpact = session.action;
        const hit = parseAirImpact(session.action.payload);
        if (!hit) return;
        // Bombs keep traveling after the pilot moves away: query deterministic placement
        // at the impact, including chunks which are not currently rendered.
        const first = chunkCoordsFor(
            hit.x - hit.treeRadius,
            hit.z - hit.treeRadius,
          ),
          last = chunkCoordsFor(hit.x + hit.treeRadius, hit.z + hit.treeRadius);
        const removed: string[] = [];
        for (let x = first.cx; x <= last.cx; x++)
          for (let z = first.cz; z <= last.cz; z++) {
            const placed = propsForChunk(x, z);
            for (const [kind, items] of [
              ["tree", placed.trees],
              ["grass", placed.grass],
            ] as const)
              for (const p of items)
                if (Math.hypot(p.x - hit.x, p.z - hit.z) < hit.treeRadius)
                  removed.push(sceneryId(kind, p));
          }
        if (!removed.length) return;
        useFourWheeler3dStore.getState().updateProgress((p) => ({
          ...p,
          adventure: {
            ...p.adventure,
            activities: {
              ...p.adventure.activities,
              brokenProps: [
                ...new Set([...p.adventure.activities.brokenProps, ...removed]),
              ].slice(0, 5000),
            },
          },
        }));
      }),
    [],
  );
  const broken = useFourWheeler3dStore(
    (s) => s.progress.adventure.activities.brokenProps,
  );
  const savedGrass = useFourWheeler3dStore(
    (s) => s.progress.adventure.activities.cutGrass,
  );
  const liveGrass = useActivitiesSession((s) => s.liveActivities?.cutGrass);
  const cut = liveGrass ?? savedGrass;
  // Grass seed sown here hides the old tufts until the new lawn has filled in.
  const sown = useFourWheeler3dStore((s) =>
    seededInChunk(s.progress.adventure.seededGrass, cx, cz),
  );
  const seedHour = useFourWheeler3dStore((s) =>
    sown ? Math.floor(gameHour(s.progress.day, s.clock)) : 0,
  );
  const props = useMemo(
    () => ({
      trees: original.trees.filter(
        (p) => !broken.includes(sceneryId("tree", p)),
      ),
      rocks: original.rocks.filter(
        (p) => !broken.includes(sceneryId("rock", p)),
      ),
      grass: original.grass.filter(
        (p) =>
          !broken.includes(sceneryId("grass", p)) &&
          !isGrassCut(cut, p.x, p.z) &&
          seededBladeScale(sown, p.x, p.z, seedHour) >= 0.6,
      ),
    }),
    [original, broken, cut, sown, seedHour],
  );
  const species = useMemo(
    () =>
      [0, 1, 2].map((id) => props.trees.filter((tree) => tree.species === id)),
    [props],
  );
  const materials = useMemo(() => forestMaterials(), []);
  const [detail, setDetail] = useState(false);
  const [nearTrees, setNearTrees] = useState(false);
  const frame = useRef(0);

  const placements = useMemo(() => {
    const place = (item: PlacedProp, scale = 1): AssetPlacement => ({
      position: [item.x - origin.x, item.y, item.z - origin.z],
      rotation: [0, item.rotation, 0],
      scale: item.scale * scale,
    });
    return {
      rocks: props.rocks
        .slice(0, DETAIL_ROCKS)
        .map((item) => place(item, 0.75)),
      grass: props.grass.slice(0, 240).map((item) => place(item, 2.1)),
      tallGrass: props.grass.slice(240, 290).map((item) => place(item, 1.2)),
    };
  }, [props, origin]);
  // Every few trees drop a branch or log nearby (deterministic per tree).
  const deadwood = useMemo(
    () =>
      props.trees
        .filter((_, i) => i % 4 === 0)
        .map((t) => {
          const a = t.rotation * 3.1;
          const x = t.x + Math.cos(a) * (2.2 + t.scale);
          const z = t.z + Math.sin(a) * (2.2 + t.scale);
          return {
            x,
            z,
            y: heightAt(x, z) - 0.03,
            species: t.species,
            scale: 1.6 + (t.rotation % 1) * 2.6,
            rotation: t.rotation * 7.3,
          };
        }),
    [props],
  );
  const simpleRocks = useMemo(
    () => (detail ? props.rocks.slice(DETAIL_ROCKS) : props.rocks),
    [props, detail],
  );

  useFrame(() => {
    frame.current = (frame.current + 1) % LOD_FRAME_INTERVAL;
    if (frame.current !== 0) return;
    const player = playerPos.current;
    const dx = Math.max(0, Math.abs(player.x - origin.x) - WORLD.CHUNK / 2);
    const dz = Math.max(0, Math.abs(player.z - origin.z) - WORLD.CHUNK / 2);
    const distance = Math.hypot(dx, dz);
    // Hysteresis avoids flickering between representations on a chunk boundary.
    setDetail((current) => distance < DETAIL_DISTANCE + (current ? 12 : 0));
    setNearTrees(
      (current) => distance < TREE_DETAIL_DISTANCE + (current ? 18 : 0),
    );
  });

  const breakScenery = (kind: string, p: PlacedProp) => {
    const store = useFourWheeler3dStore.getState();
    const speed = playerSpeedRef.current;
    if (kind === "tree") {
      // Trees follow Hank's crash rule (lib/treeCrash.ts): faster than 15 mph
      // on a land ride and the tree falls and you fly off. Slower, it stands.
      const ride =
        store.progress.adventure.fleet[
          store.progress.adventure.activeVehicleId ?? ""
        ];
      const before = speedBeforeImpact(speed);
      const at = playerPos.current,
        q = playerQuat.current;
      if (
        Math.hypot(at.x - p.x, at.z - p.z) <= 8 &&
        isTreeCrash({
          kind,
          mode: store.mode,
          vehicleType: ride?.type,
          speed: before,
        })
      )
        crashIntoTree(
          p,
          {
            x: at.x,
            y: at.y,
            z: at.z,
            heading: Math.atan2(
              2 * (q.w * q.y + q.x * q.z),
              1 - 2 * (q.x * q.x + q.y * q.y),
            ),
          },
          before,
        );
      return;
    }
    if (
      store.mode !== "vehicle" ||
      Math.abs(speed) < 8 ||
      Math.hypot(playerPos.current.x - p.x, playerPos.current.z - p.z) > 8
    )
      return;
    const id = sceneryId(kind, p);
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
    useActivitiesSession.setState((s) => ({
      debris: [...s.debris.slice(-15), { id, ...p, kind }],
    }));
    store.setHint("Rock broken!");
  };
  return (
    <group>
      {TREES.map((tree, i) => {
        const geometry = nearTrees ? tree.near : tree.far;
        return (
          <group key={i}>
            <PlacedMesh
              geometry={geometry.bark}
              material={materials[i].bark}
              items={species[i]}
              origin={origin}
              shadow={detail}
              natural
            />
            <PlacedMesh
              geometry={geometry.leaves}
              material={materials[i].leaves}
              items={species[i]}
              origin={origin}
              shadow={detail}
              natural
            />
          </group>
        );
      })}
      <PlacedMesh
        geometry={DEADWOOD}
        material={materials[0].bark}
        items={deadwood}
        origin={origin}
        shadow={detail}
      />
      <PlacedMesh
        geometry={ROCK}
        material={ROCK_MATERIAL}
        items={simpleRocks}
        origin={origin}
        shadow={detail}
      />
      {detail && (
        <>
          <RigidBody type="fixed" colliders={false}>
            {props.trees.map((p) => (
              <CuboidCollider
                key={sceneryId("tree", p)}
                args={[0.19 * p.scale, 2 * p.scale, 0.19 * p.scale]}
                position={[p.x - origin.x, p.y + 2 * p.scale, p.z - origin.z]}
                onCollisionEnter={({ other }) => {
                  if (isPlayerRideHit(other.rigidBodyObject?.name))
                    breakScenery("tree", p);
                }}
              />
            ))}
            {deadwood.map((p, i) => (
              <CapsuleCollider
                key={`log-${i}`}
                args={[
                  Math.max(0.05, 0.5 * p.scale - DEADWOOD_RADIUS * p.scale),
                  DEADWOOD_RADIUS * p.scale,
                ]}
                position={[
                  p.x - origin.x,
                  p.y + 0.07 * p.scale,
                  p.z - origin.z,
                ]}
                rotation={[0, p.rotation, Math.PI / 2]}
              />
            ))}
            {props.rocks.map((p) => (
              <CuboidCollider
                key={sceneryId("rock", p)}
                args={[0.65 * p.scale, 0.4 * p.scale, 0.65 * p.scale]}
                position={[
                  p.x - origin.x,
                  p.y + 0.25 * p.scale,
                  p.z - origin.z,
                ]}
                onCollisionEnter={({ other }) => {
                  if (isPlayerRideHit(other.rigidBodyObject?.name))
                    breakScenery("rock", p);
                }}
              />
            ))}
          </RigidBody>
          <RockAssets
            instances={placements.rocks}
            variant={2}
            fallback={
              <PlacedMesh
                geometry={ROCK}
                material={ROCK_MATERIAL}
                items={props.rocks.slice(0, DETAIL_ROCKS)}
                origin={origin}
                shadow
              />
            }
          />
          <GrassAssets instances={placements.grass} variant={0} />
          <GrassAssets instances={placements.tallGrass} variant={6} />
        </>
      )}
    </group>
  );
});

export default ChunkProps;
