"use client";

/**
 * The showpieces standing at every hub store.
 *
 * Hank asked to SEE the best things a store sells before he walks in, so each
 * shop shows a few of them: inside along the side walls where there is room,
 * on a small concrete pad beside the building where there is not.
 *
 * These are static scenery. Nothing here ticks every frame: geometry is built
 * once into a module cache, every spot is memoized, and the only physics is a
 * single fixed box per piece so a kid cannot walk through a parked truck. The
 * layout itself (and the rule that a doorway stays clear) lives in
 * `lib/storeDisplays.ts`.
 */

import { projectUV } from "./architecture/kit";
import { materialFor, SURFACES } from "./architecture/materials";
import { memo, useMemo } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";

import {
  STORE_DISPLAYS,
  displaySize,
  resolveDisplay,
  type DisplayPropKind,
  type DisplaySpot,
} from "../lib/storeDisplays";
import { defaultPaintFor } from "../lib/paint";
import { parkedPose, tuningFor, wheelRadiusAt } from "../lib/vehicles";
import { BIKES, isAirVehicle } from "../lib/catalog";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { VehicleModel } from "./models";
import { WheelModel, treadFor, rimColorFor } from "./models/WheelModel";
import { TransportModel } from "./models/TransportModel";
import { bar, combine, rounded } from "./models/modelGeometry";

/** One shared plane for every price tag, so tags cost one geometry in total. */
const TAG_GEOMETRY = new THREE.PlaneGeometry(1, 1);
/** One shared pad geometry, scaled per spot instead of rebuilt per spot. */
const PAD_GEOMETRY = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

const tagCache = new Map<string, THREE.CanvasTexture>();
/** Device-local system font, rasterized once per label. No font service. */
function tagTexture(label: string, price: number) {
  const key = `${label}|${price}`;
  const cached = tagCache.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 192;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f7f1df";
  x.fillRect(0, 0, 512, 192);
  x.fillStyle = "#2f4a3c";
  x.fillRect(0, 0, 512, 14);
  x.fillRect(0, 178, 512, 14);
  x.textAlign = "center";
  x.fillStyle = "#2b3a33";
  x.font = "700 44px Arial, Helvetica, sans-serif";
  x.textBaseline = "middle";
  x.fillText(label, 256, 62, 470);
  x.fillStyle = "#1f7a3f";
  x.font = "800 64px Arial, Helvetica, sans-serif";
  x.fillText(`$${price.toLocaleString("en-US")}`, 256, 130, 470);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  tagCache.set(key, t);
  return t;
}

type PropParts = { main: THREE.BufferGeometry; trim?: THREE.BufferGeometry };
const propCache = new Map<DisplayPropKind, PropParts>();

/** Every prop is built from the same merged-box kit the buildings use. */
function buildProp(kind: DisplayPropKind): PropParts {
  const main: THREE.BufferGeometry[] = [];
  const trim: THREE.BufferGeometry[] = [];
  if (kind === "rodRack") {
    main.push(rounded([0.12, 1.9, 0.12], [0, 0.95, -0.7], 0.03));
    main.push(rounded([0.12, 1.9, 0.12], [0, 0.95, 0.7], 0.03));
    main.push(rounded([0.1, 0.08, 1.5], [0, 1.75, 0], 0.02));
    main.push(rounded([0.1, 0.08, 1.5], [0, 0.35, 0], 0.02));
    // Six rods leaning in the rack, each a thin tapered pole.
    for (let i = 0; i < 6; i++) {
      const z = -0.6 + i * 0.24;
      trim.push(bar([0, 0.25, z], [0.05, 1.95, z + 0.05], 0.025, 0.008));
    }
  } else if (kind === "baitCooler") {
    main.push(rounded([1.1, 0.55, 0.7], [0, 0.28, 0], 0.06));
    trim.push(rounded([1.14, 0.12, 0.74], [0, 0.61, 0], 0.05));
    trim.push(rounded([0.16, 0.08, 0.16], [0, 0.71, 0], 0.03));
  } else if (kind === "bucketStack") {
    // Three nested buckets: a stack reads as "buckets" from across the room.
    for (let i = 0; i < 3; i++) {
      const y = 0.1 + i * 0.32;
      main.push(bar([0, y, 0], [0, y + 0.42, 0], 0.24, 0.3));
      trim.push(
        new THREE.TorusGeometry(0.3, 0.022, 6, 18)
          .rotateX(Math.PI / 2)
          .translate(0, y + 0.42, 0),
      );
    }
  } else if (kind === "saddleStand") {
    trim.push(rounded([0.1, 0.7, 0.1], [0, 0.35, -0.45], 0.02));
    trim.push(rounded([0.1, 0.7, 0.1], [0, 0.35, 0.45], 0.02));
    trim.push(rounded([0.12, 0.08, 1.1], [0, 0.7, 0], 0.02));
    // The saddle itself: a seat with a swell at the front and a cantle behind.
    main.push(rounded([0.44, 0.28, 1.0], [0, 0.88, 0], 0.13));
    main.push(rounded([0.3, 0.34, 0.2], [0, 1.06, -0.34], 0.09));
    main.push(rounded([0.36, 0.2, 0.16], [0, 1.02, 0.42], 0.07));
    main.push(rounded([0.5, 0.06, 0.7], [0, 0.76, 0.05], 0.03));
  } else if (kind === "hayBales") {
    for (const [x, y, z] of [
      [-0.9, 0.4, -0.6],
      [0.0, 0.4, -0.6],
      [0.9, 0.4, -0.6],
      [-0.9, 0.4, 0.6],
      [0.0, 0.4, 0.6],
      [0.9, 0.4, 0.6],
      [-0.45, 1.2, 0],
      [0.45, 1.2, 0],
    ] as [number, number, number][]) {
      main.push(rounded([0.85, 0.78, 1.1], [x, y, z], 0.06));
      trim.push(rounded([0.88, 0.05, 0.05], [x, y + 0.2, z - 0.3], 0.02));
      trim.push(rounded([0.88, 0.05, 0.05], [x, y + 0.2, z + 0.3], 0.02));
    }
  } else if (kind === "bikeRack") {
    main.push(rounded([0.1, 0.5, 3.5], [0, 0.25, 0], 0.03));
    for (let i = 0; i < 4; i++)
      main.push(
        rounded([0.35, 0.09, 0.09], [0.15, 0.45, -1.4 + i * 0.93], 0.03),
      );
  } else if (kind === "treeStand") {
    // A ladder stand: two rails, rungs, and a seat platform up top.
    for (const s of [-1, 1]) {
      main.push(bar([s * 0.4, 0, 0.5], [s * 0.36, 3.4, -0.15], 0.055));
      main.push(bar([s * 0.4, 0, -0.5], [s * 0.36, 3.4, -0.35], 0.055));
    }
    for (let i = 0; i < 9; i++) {
      const y = 0.3 + i * 0.36;
      main.push(
        bar([-0.4, y, 0.45 - i * 0.06], [0.4, y, 0.45 - i * 0.06], 0.04),
      );
    }
    trim.push(rounded([0.95, 0.08, 0.8], [0, 3.45, -0.25], 0.02));
    trim.push(rounded([0.85, 0.5, 0.1], [0, 3.75, -0.6], 0.03));
    for (const s of [-1, 1])
      trim.push(bar([s * 0.42, 3.45, 0.1], [s * 0.42, 4.1, 0.1], 0.035));
  } else if (kind === "groundBlind") {
    // A hub-style pop-up blind: a boxy tent with a window and a door slit.
    main.push(rounded([2.1, 1.6, 2.1], [0, 0.8, 0], 0.12));
    main.push(rounded([1.7, 0.5, 1.7], [0, 1.75, 0], 0.35));
    trim.push(rounded([1.1, 0.42, 0.06], [0, 1.15, 1.06], 0.02));
    trim.push(rounded([0.06, 0.42, 1.1], [1.06, 1.15, 0], 0.02));
    trim.push(rounded([0.55, 1.2, 0.06], [-0.55, 0.6, 1.06], 0.02));
  } else if (kind === "target") {
    trim.push(rounded([0.09, 1.2, 0.09], [-0.4, 0.6, 0], 0.02));
    trim.push(rounded([0.09, 1.2, 0.09], [0.4, 0.6, 0], 0.02));
    main.push(rounded([1.1, 1.1, 0.18], [0, 1.25, 0], 0.05));
    for (let i = 0; i < 3; i++)
      trim.push(
        new THREE.TorusGeometry(0.14 + i * 0.16, 0.03, 6, 20).translate(
          0,
          1.25,
          0.1,
        ),
      );
  } else {
    // decoy: a simple duck body, head and bill on a low stand.
    main.push(rounded([0.42, 0.3, 0.85], [0, 0.3, 0], 0.15));
    main.push(rounded([0.2, 0.26, 0.2], [0, 0.58, -0.28], 0.09));
    trim.push(rounded([0.1, 0.08, 0.2], [0, 0.56, -0.44], 0.03));
    trim.push(rounded([0.5, 0.1, 0.5], [0, 0.05, 0], 0.03));
  }
  const merged = combine(main);
  // Straw and sawn wood get real textures, so UVs are measured in meters.
  const textured = TEXTURED[kind];
  if (textured) projectUV(merged, SURFACES[textured.surface].tile);
  return {
    main: merged,
    trim: trim.length ? combine(trim) : undefined,
  };
}

const TEXTURED: Partial<
  Record<DisplayPropKind, { surface: "straw" | "lumber"; key: string }>
> = {
  hayBales: { surface: "straw", key: "straw|#e4cf8e" },
  rodRack: { surface: "lumber", key: "lumber|#b08a62" },
};

function propGeometry(kind: DisplayPropKind): PropParts {
  const cached = propCache.get(kind);
  if (cached) return cached;
  const built = buildProp(kind);
  propCache.set(kind, built);
  return built;
}

/** The default color a prop wears when the table does not pick one. */
const PROP_COLOR: Record<DisplayPropKind, string> = {
  rodRack: "#6c5a41",
  baitCooler: "#2f7fb8",
  bucketStack: "#e0241f",
  saddleStand: "#8a5a2a",
  hayBales: "#cbab5a",
  bikeRack: "#6a7078",
  treeStand: "#3f4a3c",
  groundBlind: "#4a5340",
  target: "#e8e2cf",
  decoy: "#5c4a36",
};

function DisplayProp({
  kind,
  color,
}: {
  kind: DisplayPropKind;
  color?: string;
}) {
  const parts = useMemo(() => propGeometry(kind), [kind]);
  return (
    <group>
      {TEXTURED[kind] && !color ? (
        <mesh
          geometry={parts.main}
          material={materialFor(TEXTURED[kind]!.key)}
          castShadow
          receiveShadow
          dispose={null}
        />
      ) : (
        <mesh geometry={parts.main} castShadow receiveShadow dispose={null}>
          <meshStandardMaterial
            color={color ?? PROP_COLOR[kind]}
            roughness={0.85}
          />
        </mesh>
      )}
      {parts.trim && (
        <mesh geometry={parts.trim} castShadow dispose={null}>
          <meshStandardMaterial
            color="#8f8a7a"
            roughness={0.6}
            metalness={0.2}
          />
        </mesh>
      )}
    </group>
  );
}

/** A parked showroom vehicle, posed exactly the way the fleet parks one. */
function DisplayVehicle({
  type,
  paint,
  parts,
}: {
  type: string;
  paint?: string;
  parts?: string[];
}) {
  const tuning = tuningFor(type);
  const pose = parkedPose(tuning);
  const twoWheels =
    type === "moto" || type === "bike" || BIKES.some((b) => b[0] === type);
  return (
    <group position={[0, pose.chassisY, 0]}>
      <VehicleModel
        id={type}
        tuning={tuning}
        paint={paint ?? defaultPaintFor(type)}
        parts={parts}
        detail="parked"
        lightsEnabled={false}
      />
      {tuning.wheelPositions.map((p, i) =>
        twoWheels && i % 2 ? null : (
          <group
            key={i}
            position={[twoWheels ? 0 : p[0], p[1] - pose.suspension, p[2]]}
          >
            <WheelModel
              radius={wheelRadiusAt(tuning, i)}
              tread={treadFor(type, parts)} rim={rimColorFor(type)}
            />
          </group>
        ),
      )}
    </group>
  );
}

/** Two timber cradles, so a boat out of the water is not floating on grass. */
function BoatCradle({ length, width }: { length: number; width: number }) {
  return (
    <group>
      {[-1, 1].map((s) => (
        <mesh
          key={s}
          position={[0, -0.25, (s * length) / 4]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[width * 0.9, 0.5, 0.3]} />
          <meshStandardMaterial color="#6b5b45" roughness={0.95} />
        </mesh>
      ))}
    </group>
  );
}

/** Height of the cradle a displayed hull rests on. */
const CRADLE_HEIGHT = 0.5;

/** How close a kid stands before a tap on a showpiece counts. */
const TAP_RANGE = 8;

function Display({ spot }: { spot: DisplaySpot }) {
  const resolved = useMemo(() => resolveDisplay(spot), [spot]);
  const tag = useMemo(
    () => (spot.tag ? tagTexture(spot.tag.label, spot.tag.price) : null),
    [spot.tag],
  );
  if (!resolved) return null;
  const { x, y, z, heading, halfX, halfZ, height } = resolved;
  const [width, length] = displaySize(spot.item);
  const water = spot.item.kind === "transport" && !isAirVehicle(spot.item.type);
  const lift = water ? CRADLE_HEIGHT : 0;
  return (
    <>
      {!spot.inside && (
        <mesh
          geometry={PAD_GEOMETRY}
          position={[x, y + 0.03, z]}
          scale={[halfX * 2 + 1.8, 1, halfZ * 2 + 1.8]}
          receiveShadow
          dispose={null}
        >
          <meshStandardMaterial color="#9a9a92" roughness={0.95} />
        </mesh>
      )}
      {tag && (
        // Two back-to-back faces, so the price reads the right way round from
        // either side of the lot without a per-frame billboard update.
        <group
          position={[x, y + height + lift + 0.85, z + halfZ + 0.08]}
          scale={[1.5, 0.56, 1]}
        >
          {[0, Math.PI].map((turn) => (
            <mesh
              key={turn}
              geometry={TAG_GEOMETRY}
              rotation={[0, turn, 0]}
              dispose={null}
            >
              <meshStandardMaterial map={tag} roughness={0.8} />
            </mesh>
          ))}
        </group>
      )}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[x, y + lift, z]}
        rotation={[0, heading, 0]}
        name={`display-${spot.id}`}
      >
        {!spot.furniture && (
          <CuboidCollider
            args={[width / 2, height / 2, length / 2]}
            position={[0, height / 2, 0]}
          />
        )}
        <group
          // Tapping a ride on the pad opens the same window E opens.
          onClick={(event: ThreeEvent<MouseEvent>) => {
            if (spot.item.kind !== "vehicle") return;
            const session = useAdventureSession.getState();
            if (
              useFourWheeler3dStore.getState().mode !== "foot" ||
              Math.hypot(
                x - session.playerSnapshot.x,
                z - session.playerSnapshot.z,
              ) > TAP_RANGE
            )
              return;
            event.stopPropagation();
            session.setViewingDisplay(spot.id);
          }}
        >
          {spot.item.kind === "vehicle" ? (
            <DisplayVehicle
              type={spot.item.type}
              paint={spot.item.paint}
              parts={spot.item.parts}
            />
          ) : spot.item.kind === "transport" ? (
            <>
              <TransportModel type={spot.item.type} paint={spot.item.paint} />
              {water && <BoatCradle length={length} width={width} />}
            </>
          ) : (
            <DisplayProp kind={spot.item.prop} color={spot.item.color} />
          )}
        </group>
      </RigidBody>
    </>
  );
}

const MemoDisplay = memo(Display);

export function StoreDisplays() {
  return (
    <group>
      {STORE_DISPLAYS.map((spot) => (
        <MemoDisplay key={spot.id} spot={spot} />
      ))}
    </group>
  );
}

export default StoreDisplays;
