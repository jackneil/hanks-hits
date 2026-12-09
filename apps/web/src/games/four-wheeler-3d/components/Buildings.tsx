"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CarWash } from "./CarWash";
import { AirportSolids } from "./Airport";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import { LANDMARKS, COW_PEN } from "../lib/landmarks";
import { STORE_LABELS, type StoreId } from "../lib/catalog";
import { nightFactor } from "../lib/dayNight";
import { hubArchitecture, hubSolids, signPlacement, SIGN_OFFSET } from "./architecture/hub";
import { SolidBoxes } from "./architecture/SolidBoxes";
import { hubInterior, hubInteriorSolids } from "./architecture/interiors";
import { materialFor, setWindowGlow } from "./architecture/materials";

type Building = {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  color: string;
  accent: string;
  garage?: boolean;
  home?: boolean;
};
const STORE_STYLE: Record<StoreId, [number, number, string, string]> = {
  dealership: [15, 10, "#c6c6bf", "#28454f"],
  boatDealer: [14, 9, "#c5c8c1", "#294e63"],
  anyStore: [12, 8, "#ae9178", "#334339"],
  huntStore: [12, 8, "#928778", "#3f4938"],
  flyStore: [10, 7, "#c9cbca", "#334951"],
  standStore: [10, 8, "#998573", "#4b5042"],
  saddleShop: [10, 8, "#a68f79", "#654438"],
  bucketShop: [10, 8, "#bcb7a7", "#3b5355"],
  bikeStore: [10, 7, "#c9c7bc", "#37555d"],
  // A wide machine shed: big machines need a wide lot out front.
  farmDealer: [16, 10, "#b9a57e", "#2f5a2c"],
  // Bucky's is its own huge travel center (components/Buckys.tsx), not a hub shop.
  buckys: [34, 20, "#c9b48a", "#c8102e"],
  buckysArmy: [22, 14, "#6b7445", "#4b5320"],
  // Mudfest Row draws its own (components/Buckys.tsx, components/MudfestRow.tsx).
  muddys: [22, 14, "#d8c7a6", "#e8892b"],
  mudDealer: [16, 10, "#c9b48a", "#5a3a20"],
  rvTown: [9, 7, "#f1ead8", "#2f6d8c"],
};
export const HUB_BUILDINGS: Building[] = [
  ...Object.entries(STORE_LABELS)
    .filter(
      ([key]) =>
        !["buckys", "buckysArmy", "muddys", "mudDealer", "rvTown"].includes(key),
    )
    .map(([key, label]) => {
    const id = key as StoreId,
      [width, depth, color, accent] = STORE_STYLE[id];
    return {
      id,
      label,
      ...LANDMARKS[id],
      width,
      depth,
      height: 4.4,
      color,
      accent,
    };
  }),
  {
    id: "garage",
    label: "HANK'S GARAGE",
    ...LANDMARKS.garage,
    width: 16,
    depth: 12,
    height: 5.2,
    color: "#9e7462",
    accent: "#343e3f",
    garage: true,
  },
  {
    id: "customGarage",
    label: "CUSTOMIZATION",
    ...LANDMARKS.customGarage,
    width: 13,
    depth: 10,
    height: 4.6,
    color: "#aaa69b",
    accent: "#364c54",
    garage: true,
  },
  {
    id: "trophyRoom",
    label: "THE TROPHY LODGE",
    ...LANDMARKS.trophyRoom,
    width: 12,
    depth: 9,
    height: 4.6,
    color: "#a48c70",
    accent: "#3a4b40",
    home: true,
  },
  {
    id: "house",
    label: "HANK'S HOME",
    ...LANDMARKS.house,
    width: 14,
    depth: 10,
    height: 4.8,
    color: "#d5cdbb",
    accent: "#536057",
    home: true,
  },
  {
    id: "farmBarn",
    label: "HANK'S FARM",
    x: COW_PEN.x,
    z: COW_PEN.z - 14,
    width: 12,
    depth: 8,
    height: 4.2,
    color: "#925b49",
    accent: "#e0d4b8",
    garage: true,
  },
];
const signCache = new Map<string, THREE.CanvasTexture>();
/** Device-local system font is rasterized once; no font CDN or runtime text service. */
function signTexture(label: string, accent: string) {
  const key = label + accent;
  if (signCache.has(key)) return signCache.get(key)!;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = accent;
  x.fillRect(0, 0, 1024, 128);
  x.strokeStyle = "#d4ccb7";
  x.lineWidth = 3;
  x.strokeRect(10, 10, 1004, 108);
  x.font = "700 62px Arial, Helvetica, sans-serif";
  x.textAlign = "center";
  x.textBaseline = "middle";
  x.fillStyle = "#fff4dc";
  x.fillText(label.toUpperCase(), 512, 68, 945);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  signCache.set(key, t);
  return t;
}
function Shell({ building: b, night }: { building: Building; night: number }) {
  const sign = useMemo(
    () => signTexture(b.label, b.accent),
    [b.label, b.accent],
  );
  const door = b.garage ? 5 : 2.5,
    side = (b.width - door) / 2,
    place = signPlacement(b);
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[b.x, 2, b.z]}
      name={`building-${b.id}`}
    >
      <CuboidCollider
        args={[b.width / 2, b.height / 2, 0.14]}
        position={[0, b.height / 2, -b.depth / 2]}
      />
      {[-1, 1].map((s) => (
        <group key={s}>
          <CuboidCollider
            args={[0.14, b.height / 2, b.depth / 2]}
            position={[(s * b.width) / 2, b.height / 2, 0]}
          />
          <CuboidCollider
            args={[side / 2, b.height / 2, 0.14]}
            position={[s * (door / 2 + side / 2), b.height / 2, b.depth / 2]}
          />
        </group>
      ))}
      <CuboidCollider
        args={[door / 2, (b.height - 3) / 2, 0.14]}
        position={[0, (b.height + 3) / 2, b.depth / 2]}
      />
      {/* Camera obstruction must include the canopy projecting beyond the front wall. */}
      <CuboidCollider
        args={[(b.width + 0.35) / 2, 0.04, 0.575]}
        position={[0, 3.12, b.depth / 2 + 0.5]}
      />
      {/* Walls, roofs and windows are merged town-wide in HubArchitecture. */}
      <mesh position={[0, place.y, b.depth / 2 + SIGN_OFFSET]}>
        <planeGeometry args={[place.width, place.height]} />
        <meshStandardMaterial
          map={sign}
          roughness={0.75}
          emissive="#ffffff"
          emissiveMap={sign}
          emissiveIntensity={night * 0.5}
        />
      </mesh>
      <BuildingInterior kind={b.id} width={b.width} depth={b.depth} height={b.height} />
    </RigidBody>
  );
}
/**
 * Every hub building's real-world shell (textured siding, brick, steel,
 * shingle roofs, trim, glass) merged into one draw call per material.
 */
function HubArchitecture({ night }: { night: number }) {
  const parts = useMemo(() => hubArchitecture(HUB_BUILDINGS), []);
  const solids = useMemo(() => hubSolids(HUB_BUILDINGS), []);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  useEffect(() => setWindowGlow(night), [night]);
  return (
    <group name="hub-architecture">
      <SolidBoxes solids={solids} name="hub-solids" />
      {parts.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key, true)}
          castShadow={!key.startsWith("glass") && !key.startsWith("lamp")}
          receiveShadow={!key.startsWith("glass")}
        />
      ))}
    </group>
  );
}
/** Permanently visible geometry; root owns interior interaction and state. */
export function BuildingInterior({
  kind,
  width = 10,
  depth = 8,
  height = 4.4,
}: {
  kind: string;
  width?: number;
  depth?: number;
  height?: number;
}) {
  const parts = useMemo(
    () => hubInterior(kind, width, depth, height),
    [kind, width, depth, height],
  );
  // Furniture is solid; these attach to the building's fixed body.
  const solids = useMemo(
    () => hubInteriorSolids(kind, width, depth, height),
    [kind, width, depth, height],
  );
  // Rooms are only drawn when the camera is near the building (you can see
  // in through the door and windows); the furniture colliders always stay.
  const room = useRef<THREE.Group>(null);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = room.current;
    if (!g) return;
    g.getWorldPosition(at);
    g.visible = camera.position.distanceTo(at) < 28 + Math.max(width, depth) / 2;
  });
  return (
    <>
      {solids.map((c, i) => (
        <CuboidCollider key={i} args={c.half} position={c.center} rotation={[0, c.yaw, 0]} />
      ))}
    <group name={`${kind}-interior`} ref={room}>
      {parts.map(({ key, geometry }) => (
        <mesh
          key={key}
          geometry={geometry}
          material={materialFor(key)}
          castShadow={!key.startsWith("lamp") && !key.startsWith("glass")}
          receiveShadow
          dispose={null}
        />
      ))}
    </group>
    </>
  );
}
function YardStructures() {
  const dog = LANDMARKS.dogHouse;
  return (
    <>
      {/* The car wash lives in its own file with its brushes and jets. */}
      <CarWash />
      <AirportSolids />
      <RigidBody type="fixed" colliders={false} position={[dog.x, 2, dog.z]}>
        <CuboidCollider args={[1, 0.7, 0.1]} position={[0, 0.7, -1]} />
        {[-1, 1].map((s) => (
          <group key={s}>
            <CuboidCollider args={[0.1, 0.7, 1]} position={[s, 0.7, 0]} />
            <mesh position={[s, 0.7, 0]} castShadow>
              <boxGeometry args={[0.16, 1.4, 2]} />
              <meshStandardMaterial color="#927557" />
            </mesh>
            <mesh
              position={[s * 0.52, 1.65, 0]}
              rotation={[0, 0, -s * 0.45]}
              castShadow
            >
              <boxGeometry args={[1.25, 0.12, 2.3]} />
              <meshStandardMaterial color="#424c43" />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.7, -1]}>
          <boxGeometry args={[2, 1.4, 0.15]} />
          <meshStandardMaterial color="#927557" />
        </mesh>
      </RigidBody>
    </>
  );
}
export function Buildings({ timeOfDay }: { timeOfDay: number }) {
  const night = nightFactor(timeOfDay);
  return (
    <group>
      <HubArchitecture night={night} />
      {HUB_BUILDINGS.map((b) => (
        <Shell key={b.id} building={b} night={night} />
      ))}
      <YardStructures />
    </group>
  );
}
export default Buildings;
