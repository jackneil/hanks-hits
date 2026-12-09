"use client";
import { isRvTownTrailer } from "../../lib/rvTownData";
import { RvTrailerModel } from "./RvTrailerModel";
import { useMemo } from "react";
import * as THREE from "three";
import { bar, combine } from "./modelGeometry";
import { trailerLength } from "../../lib/activities";
import { useFourWheeler3dStore } from "../../lib/store";
import { tuningFor } from "../../lib/vehicles";
import { isWaterVehicle } from "../../lib/catalog";
import { VehicleModel } from "./index";
import { TransportModel } from "./TransportModel";
import { ArmyModel } from "../army/ArmyModel";
import { militarySpec } from "../../lib/armyCatalog";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { isImplement } from "../../lib/implements";
import { ImplementModel } from "./ImplementModel";
import { WheelModel } from "./WheelModel";
import { MowerDeck } from "./MowerDeck";
import { PartMeshes, mergeBuckets, type Buckets } from "./vehicleParts";
import { MeterKit } from "./carBodies";
import { lathe, roundLoft } from "./shapes";
import { paintFinish, solidFinish } from "./materials";
/** Farm tools draw their own shapes; everything else is a deck trailer. */
export function TrailerModel({ vehicle }: { vehicle: FleetVehicle }) {
  // RV Town's campers and tents draw their own shells (rvBodies.ts).
  if (isRvTownTrailer(vehicle.type)) return <RvTrailerModel vehicle={vehicle} />;
  return isImplement(vehicle.type) ? (
    <ImplementModel vehicle={vehicle} />
  ) : (
    <DeckTrailerModel vehicle={vehicle} />
  );
}
function DeckTrailerModel({ vehicle: v }: { vehicle: FleetVehicle }) {
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  const length = trailerLength(v),
    width = v.type === "megatrailer" ? 2.5 : 2.1;
  const lumber = v.type === "lumbertrailer";
  const stacked = v.capacity > 1 && v.cargo.length > Math.ceil(v.capacity / 2);
  const geometry = useMemo(
    () => deckGeometry(v.type, length, width, lumber, stacked),
    [v.type, length, width, lumber, stacked],
  );
  return <DeckTrailerView v={v} fleet={fleet} geometry={geometry} length={length} width={width} lumber={lumber} />;
}

/**
 * Deck trailer frames and decks, built once per shape and shared by every
 * trailer of that shape (never per mount: remounting a trailer must not
 * leak a new geometry onto the GPU).
 */
const DECK_CACHE = new Map<string, { frame: THREE.BufferGeometry; deck: THREE.BufferGeometry }>();
function deckGeometry(type: string, length: number, width: number, lumber: boolean, stacked: boolean) {
  const key = `${type}|${length}|${width}|${lumber}|${stacked}`;
  let hit = DECK_CACHE.get(key);
  if (!hit) {
    hit = buildDeck(type, length, width, lumber, stacked);
    DECK_CACHE.set(key, hit);
  }
  return hit;
}
function buildDeck(type: string, length: number, width: number, lumber: boolean, stacked: boolean) {
  const v = { type };
  {
    const frame: THREE.BufferGeometry[] = [],
      deck: THREE.BufferGeometry[] = [];
    const box = (
      list: THREE.BufferGeometry[],
      s: [number, number, number],
      p: [number, number, number],
    ) => list.push(new THREE.BoxGeometry(...s).translate(...p));
    for (const x of [-width / 2, width / 2]) {
      frame.push(bar([x, 0, -length / 2], [x, 0, length / 2], 0.055));
      frame.push(bar([x, 0, length / 2], [0, 0, length / 2 + 0.75], 0.045));
    }
    if (v.type === "plow") {
      box(frame, [2.5, 0.85, 0.15], [0, 0.4, 0]);
    } else if (v.type === "boattrailer") {
      for (const s of [-1, 1])
        box(deck, [0.14, 0.14, length * 0.75], [s * 0.65, 0.1, 0]);
      for (let i = 0; i < 5; i++)
        frame.push(
          bar(
            [-width / 2, 0, -length / 2 + (i * length) / 4],
            [width / 2, 0, -length / 2 + (i * length) / 4],
            0.04,
          ),
        );
    } else
      for (let i = 0; i < Math.ceil(length / 0.25); i++)
        box(
          deck,
          [width, 0.07, 0.23],
          [0, 0.07, -length / 2 + i * 0.25 + 0.125],
        );
    // The lumber trailer is a plain flatbed with stakes up both sides, so a
    // pile of logs cannot roll off on the way to the sell box.
    if (lumber)
      for (const x of [-width / 2, width / 2])
        for (const z of [-length / 2 + 0.2, 0, length / 2 - 0.2])
          frame.push(bar([x, 0, z], [x, 0.75, z], 0.045));
    // The mower's deck and motor move (components/models/MowerDeck.tsx);
    // only the plate on its tongue stays put here.
    if (v.type === "mower") box(deck, [0.34, 0.05, 0.5], [0, 0.03, length / 2 + 0.3]);
    if (stacked) {
      box(frame, [width, 0.07, length], [0, 1.5, 0]);
      for (const x of [-width / 2, width / 2])
        for (const z of [-length / 2, length / 2])
          frame.push(bar([x, 0, z], [x, 1.5, z], 0.04));
    }

    return { frame: combine(frame), deck: combine(deck) };
  }
}

function DeckTrailerView({
  v,
  fleet,
  geometry,
  length,
  width,
  lumber,
}: {
  v: FleetVehicle;
  fleet: Record<string, FleetVehicle>;
  geometry: { frame: THREE.BufferGeometry; deck: THREE.BufferGeometry };
  length: number;
  width: number;
  lumber: boolean;
}) {
  return (
    <group name={`trailer-${v.type}`}>
      <mesh
        geometry={geometry.frame}
        castShadow
        material={paintFinish(v.paint || "#6e7673", v.mud)}
      />
      <mesh
        geometry={geometry.deck}
        castShadow
        receiveShadow
        material={solidFinish(
          v.type === "mower"
            ? "#496e3b"
            : v.type === "camper"
              ? "#ded9c8"
              : "#84715b",
        )}
      />
      {v.type === "mower" && <MowerDeck v={v} width={width} length={length} />}
      {v.type !== "plow" &&
        [-1, 1].map((s) => (
          // Real trailer tires on steel-look rims, muddy when the ride is.
          <group key={s} position={[(s * width) / 2, -0.2, -length * 0.15]}>
            <WheelModel radius={0.36} mud={v.mud} />
          </group>
        ))}
      <PartMeshes parts={trailerDetail(v.type, length, width)} paint={v.type === "camper" ? "#efebe2" : v.paint || "#6e7673"} mud={v.mud} shadows="body" />
      {lumber && v.logLoad > 0 && (
        <LogLoad count={v.logLoad} length={length} width={width} />
      )}
      {v.cargo.map((id, i) =>
        fleet[id] ? (
          <Cargo
            key={id}
            vehicle={fleet[id]}
            index={i}
            capacity={v.capacity}
            length={length}
          />
        ) : null,
      )}
    </group>
  );
}

/** The logs riding on the flatbed, stacked in neat layers. */
function LogLoad({
  count,
  length,
  width,
}: {
  count: number;
  length: number;
  width: number;
}) {
  const radius = 0.17,
    perRow = Math.max(2, Math.floor((width - 0.2) / (radius * 2.1)));
  return (
    <group position={[0, 0.14, 0]}>
      {Array.from({ length: Math.min(count, 24) }, (_, i) => {
        const row = Math.floor(i / perRow),
          slot = i % perRow;
        return (
          <mesh
            key={i}
            position={[
              (slot - (perRow - 1) / 2) * radius * 2.1,
              radius + row * radius * 1.75,
              0,
            ]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
            geometry={logGeometry(radius, length)}
            material={LOG_MATERIAL}
          />
        );
      })}
    </group>
  );
}

function Cargo({
  vehicle: v,
  index,
  capacity,
  length,
}: {
  vehicle: FleetVehicle;
  index: number;
  capacity: number;
  length: number;
}) {
  const rows = capacity > 1 ? Math.ceil(capacity / 2) : 1;
  // An army ride on the deck: its own model, shrunk to fit like any car.
  const army = militarySpec(v.type);
  if (army) {
    const spacing = length / rows,
      scale = Math.min(1, (spacing * 0.85) / army.length, 1.9 / army.width);
    return (
      <group
        position={[0, 0.1 + Math.floor(index / rows) * 1.5, -length / 2 + spacing * ((index % rows) + 0.5)]}
        scale={scale}
      >
        <ArmyModel type={v.type} paint={v.paint || undefined} mud={v.mud} shadows={false} />
      </group>
    );
  }
  const t = tuningFor(v.type),
    spacing = length / rows,
    scale = Math.min(
      1,
      (spacing * 0.85) / t.chassis.length,
      1.9 / t.chassis.width,
    );
  const wheels = cargoWheels(v.type);
  return (
    <group
      position={[
        0,
        0.1 + Math.floor(index / rows) * 1.5,
        -length / 2 + spacing * ((index % rows) + 0.5),
      ]}
      scale={scale}
    >
      <group
        position={[
          0,
          t.chassis.height / 2 + t.wheelRadius + t.suspension.restLength,
          0,
        ]}
      >
        {isWaterVehicle(v.type) ? (
          <TransportModel type={v.type} paint={v.paint} />
        ) : (
          <>
            <VehicleModel
              id={v.type}
              tuning={t}
              paint={v.paint}
              mud={v.mud}
              detail="parked"
              lightsEnabled={false}
            />
            <mesh geometry={wheels} material={solidFinish("#262b29")} />
          </>
        )}
      </group>
    </group>
  );
}

// Shared pieces, cached by shape so remounting never makes new geometry.
const CARGO_WHEELS = new Map<string, THREE.BufferGeometry>();
function cargoWheels(type: string) {
  let g = CARGO_WHEELS.get(type);
  if (!g) {
    const t = tuningFor(type);
    g = combine(
      t.wheelPositions.map((p) =>
        new THREE.CylinderGeometry(t.wheelRadius, t.wheelRadius, 0.23, 12)
          .rotateZ(Math.PI / 2)
          .translate(p[0], p[1] - t.suspension.restLength, p[2]),
      ),
    );
    CARGO_WHEELS.set(type, g);
  }
  return g;
}
const LOG_CACHE = new Map<string, THREE.BufferGeometry>();
function logGeometry(radius: number, length: number) {
  const key = `${radius}|${length}`;
  let g = LOG_CACHE.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(radius, radius, length * 0.9, 8);
    LOG_CACHE.set(key, g);
  }
  return g;
}
const LOG_MATERIAL = new THREE.MeshStandardMaterial({ color: "#6b4d32", roughness: 1 });

/**
 * What makes each deck trailer real, built once per shape: the coupler on
 * the A-frame tongue with its jack stand and safety chains, fenders over the
 * tires, tail lamps and side markers, a fold-up ramp gate on the long
 * trailer, the winch post on the boat trailer. The camper gets a real
 * travel-trailer shell: rounded front cap, two-tone stripes, windows, the
 * entry door, roof vent and air conditioner, awning rail, and propane tanks
 * on the tongue.
 */
const DETAIL_CACHE = new Map<string, Record<string, THREE.BufferGeometry>>();
function trailerDetail(type: string, length: number, width: number) {
  const key = `${type}|${length}|${width}`;
  let hit = DETAIL_CACHE.get(key);
  if (!hit) {
    hit = mergeBuckets(buildDetail(type, length, width));
    DETAIL_CACHE.set(key, hit);
  }
  return hit;
}
function buildDetail(type: string, length: number, width: number): Buckets {
  const b: Buckets = {};
  const k = new MeterKit(b);
  const tip = length / 2 + 0.75;
  if (type === "plow" || type === "mower") return b;
  // Coupler, jack stand with its crank, safety chains.
  k.box("metal", [0.12, 0.1, 0.3], [0, 0.02, tip + 0.1], 0.03);
  k.add("chrome", lathe([[0.05, 0], [0.05, 0.03], [0, 0.05]], [0, -0.04, tip + 0.18], "y", 10));
  k.tube("dark", [0.14, 0.4, tip - 0.25], [0.14, -0.55, tip - 0.25], 0.04);
  k.box("dark", [0.14, 0.03, 0.14], [0.14, -0.57, tip - 0.25], 0.01);
  k.tube("dark", [0.14, 0.42, tip - 0.25], [0.3, 0.42, tip - 0.25], 0.012);
  k.sides((s) => {
    for (let i = 0; i < 6; i++) k.add("metal", new THREE.TorusGeometry(0.03, 0.007, 4, 8).translate(s * (0.06 + i * 0.012), -0.08 - Math.sin((i / 5) * Math.PI) * 0.12, tip - i * 0.06));
  });
  // Fenders over the tires and the lamps at the back corners.
  if (type !== "camper")
    k.sides((s) => {
      k.box("dark", [0.3, 0.03, 0.95], [s * (width / 2 + 0.02), 0.42, -length * 0.15], 0.01);
      k.box("dark", [0.03, 0.3, 0.95], [s * (width / 2 + 0.16), 0.29, -length * 0.15], 0.01);
    });
  k.sides((s) => {
    k.box("red", [0.16, 0.08, 0.04], [s * (width / 2 - 0.12), 0.05, -length / 2 - 0.03], 0.015);
    k.box("amber", [0.04, 0.05, 0.08], [s * (width / 2 + 0.02), 0.05, length / 2 - 0.2], 0.01);
  });
  if (type === "trailer") {
    // Fold-up mesh ramp gate across the back.
    k.box("dark", [width, 0.04, 0.04], [0, 0.1, -length / 2], 0.01);
    k.box("dark", [width, 0.04, 0.04], [0, 0.9, -length / 2 - 0.05], 0.01);
    for (let i = 0; i <= 8; i++) k.tube("dark", [-width / 2 + (i * width) / 8, 0.1, -length / 2], [-width / 2 + (i * width) / 8, 0.9, -length / 2 - 0.05], 0.012);
  }
  if (type === "boattrailer") {
    // Winch post at the front of the bunks, its strap and the bow stop.
    k.box("dark", [0.1, 0.9, 0.1], [0, 0.45, length / 2 - 0.1], 0.02);
    k.add("chrome", lathe([[0.06, -0.06], [0.06, 0.06]], [0, 0.75, length / 2 - 0.02], "x", 12));
    k.box("rubber", [0.2, 0.15, 0.1], [0, 0.95, length / 2 - 0.15], 0.03);
  }
  if (type === "camper") {
    // Shell: a rounded front cap sloping back to the roof, square back.
    const h0 = 0.25,
      h1 = 2.5,
      hw = width / 2;
    k.add(
      "paint",
      roundLoft(
        [
          [-length / 2, hw, h0, h1, 0.12],
          [length / 2 - 0.55, hw, h0, h1, 0.12],
          [length / 2 - 0.2, hw, h0, h1 - 0.2, 0.2],
          [length / 2, hw * 0.95, h0 + 0.05, h1 - 0.65, 0.22],
        ],
        3,
      ),
    );
    // Two-tone stripes along both sides.
    k.sides((s) => {
      k.box("red", [0.01, 0.08, length - 0.3], [s * (hw + 0.004), 0.95, -0.1], 0.004);
      k.box("dark", [0.01, 0.04, length - 0.3], [s * (hw + 0.004), 0.85, -0.1], 0.004);
      // Side windows in black frames.
      for (const z of [length * 0.22, -length * 0.25]) {
        k.box("gloss", [0.02, 0.55, 0.75], [s * (hw + 0.006), 1.6, z], 0.04);
        k.box("glass", [0.022, 0.45, 0.65], [s * (hw + 0.01), 1.6, z], 0.03);
      }
    });
    // Big front window under the cap, the rear window and the entry door.
    k.box("gloss", [width * 0.6, 0.45, 0.03], [0, 1.55, length / 2 + 0.01], 0.05, [-0.25, 0, 0]);
    k.box("glass", [width * 0.55, 0.38, 0.03], [0, 1.55, length / 2 + 0.02], 0.04, [-0.25, 0, 0]);
    k.box("glass", [width * 0.4, 0.35, 0.02], [0, 1.7, -length / 2 - 0.01], 0.03);
    k.box("trim", [0.02, 1.85, 0.65], [hw + 0.008, 1.2, -length * 0.02], 0.03);
    k.box("glass", [0.024, 0.35, 0.3], [hw + 0.012, 1.75, -length * 0.02], 0.02);
    k.box("chrome", [0.03, 0.03, 0.1], [hw + 0.02, 1.15, -length * 0.02 - 0.22], 0.01);
    // Entry step, roof vent, air conditioner, awning rail.
    k.box("metal", [0.25, 0.04, 0.6], [hw + 0.15, 0.15, -length * 0.02], 0.01);
    k.box("trim", [0.4, 0.06, 0.4], [0, h1 + 0.03, -length * 0.25], 0.02);
    k.box("metal", [0.7, 0.28, 0.8], [0, h1 + 0.14, length * 0.12], 0.06);
    // (Its awnings roll out: components/models/RvExtrasModel.tsx.)
    // Twin propane tanks with a cover on the tongue.
    k.sides((s) => k.add("trim", lathe([[0.15, 0], [0.16, 0.05], [0.16, 0.45], [0.12, 0.52], [0, 0.55]], [s * 0.18, 0.06, length / 2 + 0.35], "y", 14)));
    k.box("dark", [0.6, 0.1, 0.3], [0, 0.66, length / 2 + 0.35], 0.04);
    // Wheel skirts over the tires.
    k.sides((s) => k.box("dark", [0.03, 0.3, 0.9], [s * (hw + 0.012), 0.38, -length * 0.15], 0.02));
  }
  return b;
}
