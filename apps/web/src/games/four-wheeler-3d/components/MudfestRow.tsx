"use client";
/**
 * Mudfest Row, just east of the park gate (lib/mudfest.ts):
 * - Muddy's, the mud-monster Bucky's (components/Buckys.tsx, theme "mud");
 * - the Mudfest Mud Shop: a steel shop with roll-up doors, a lifted mud
 *   truck up on the lift inside, mud tires stacked out front;
 * - Mudfest Mud Trucks: a dirt sales lot with a sales office, flags, a tall
 *   sign and every mud ride parked on show with its price board.
 */
import { useMemo } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { useFourWheeler3dStore } from "../lib/store";
import { heightAt } from "../lib/terrain";
import { liftedTuning, parkedPose, tuningFor, wheelRadiusAt } from "../lib/vehicles";
import { liftProfile } from "../lib/parts";
import { MUD_DEALER, MUD_SHOP } from "../lib/mudfest";
import { MUD_SHOP_LIFT_TRUCK, MUD_TRUCKS } from "../lib/mudfestGoods";
import { VehicleModel } from "./models";
import { WheelModel, rimColorFor, treadFor } from "./models/WheelModel";
import { Muddys } from "./Buckys";
import { KitMeshes, SolidColliders } from "./architecture/KitMeshes";
import { MUD_OFFICE, MUD_SHOP_SIZE, mudOfficeArchitecture, mudShopArchitecture } from "./architecture/mudfest";

/** A ride parked on show: lifted tuning, so big tires and lifts are real. */
export function ShowRide({
  type,
  parts,
  paint,
  position,
  heading,
  mud = 0.35,
}: {
  type: string;
  parts: readonly string[];
  paint: string;
  position: [number, number, number];
  heading: number;
  mud?: number;
}) {
  const list = useMemo(() => [...parts], [parts]);
  const t = useMemo(() => liftedTuning(tuningFor(type), liftProfile({ parts: list })), [type, list]);
  const pose = parkedPose(t);
  return (
    <group position={[position[0], position[1] + pose.chassisY, position[2]]} rotation={[0, heading, 0]}>
      <VehicleModel id={type} tuning={t} paint={paint} parts={list} detail="parked" lightsEnabled={false} mud={mud} />
      {t.wheelPositions.map((p, i) => (
        <group key={i} position={[p[0], p[1] - pose.suspension, p[2]]}>
          <WheelModel radius={wheelRadiusAt(t, i)} tread={treadFor(type, list)} rim={rimColorFor(type)} mud={Math.min(1, mud + 0.05)} />
        </group>
      ))}
    </group>
  );
}

function canvasMaterial(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
): THREE.MeshStandardMaterial {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
}

/** Mud splats on a sign, so nothing at Mudfest looks too clean. */
function splats(ctx: CanvasRenderingContext2D, w: number, h: number, n: number, seed = 3) {
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const x = r() * w,
      y = r() * h,
      rad = 2 + r() * r() * h * 0.12;
    ctx.fillStyle = `rgba(74,47,25,${0.4 + r() * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    if (r() < 0.3) ctx.fillRect(x - rad * 0.2, y, rad * 0.4, rad * 3);
  }
}

/**
 * Signs are painted once and shared: Mudfest Row mounts every time you ride
 * up to it, and a fresh canvas texture per visit used to pile up in memory.
 */
const signCache = new Map<string, THREE.MeshStandardMaterial>();
function boardSign(lines: [string, number, string][], bg: string, w = 1024, h = 256) {
  const key = JSON.stringify([lines, bg, w, h]);
  const hit = signCache.get(key);
  if (hit) return hit;
  const made = paintBoard(lines, bg, w, h);
  signCache.set(key, made);
  return made;
}
function paintBoard(lines: [string, number, string][], bg: string, w: number, h: number) {
  return canvasMaterial(w, h, (ctx) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#2a1d14";
    ctx.lineWidth = h * 0.05;
    ctx.strokeRect(h * 0.04, h * 0.04, w - h * 0.08, h - h * 0.08);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    lines.forEach(([text, size, color], i) => {
      ctx.font = `900 ${size}px 'Arial Black', Arial, sans-serif`;
      ctx.fillStyle = color;
      ctx.fillText(text, w / 2, (h * (i + 1)) / (lines.length + 1), w * 0.92);
    });
    splats(ctx, w, h, 40);
  });
}

const steelDark = new THREE.MeshStandardMaterial({ color: "#5d6366", metalness: 0.6, roughness: 0.4 });
const lotDirt = new THREE.MeshStandardMaterial({ color: "#6e5a44", roughness: 1 });
const wood = new THREE.MeshStandardMaterial({ color: "#7a5a3a", roughness: 0.85 });

/**
 * The Mud Shop: a pre-engineered steel building (components/architecture/
 * mudfest.ts), front (local +z) facing the park gate. Walk or ride in the
 * open roll-up door: the truck is up on the lift, parts on the shelves.
 */
function MudShop() {
  const y = heightAt(MUD_SHOP.x, MUD_SHOP.z);
  const { d: D, h: H, doorR } = MUD_SHOP_SIZE;
  const built = useMemo(() => mudShopArchitecture(), []);
  const sign = useMemo(
    () => boardSign([["MUDFEST MUD SHOP", 120, "#4a2f19"], ["TIRES  LIFTS  SNORKELS  WINCHES", 52, "#2a1d14"]], "#e8892b"),
    [],
  );
  return (
    <RigidBody type="fixed" colliders={false} position={[MUD_SHOP.x, y, MUD_SHOP.z]} rotation={[0, MUD_SHOP.yaw, 0]}>
      <group name="mudfest-mud-shop">
        <KitMeshes parts={built.shell} name="mud-shop-shell" />
        <KitMeshes parts={built.inside} near={40} name="mud-shop-inside" />
        {/* The big sign on the header between the doors. */}
        <mesh position={[0, H - 0.68, D / 2 + 0.16]} material={sign}>
          <planeGeometry args={[5.2, 1.3]} />
        </mesh>
        {/* Inside: a truck on 44s up on the two-post lift. */}
        <ShowRide
          type={MUD_SHOP_LIFT_TRUCK.type}
          parts={MUD_SHOP_LIFT_TRUCK.parts}
          paint="#2f6fb0"
          position={[doorR, 0.9, 0]}
          heading={Math.PI / 2}
        />
      </group>
      <SolidColliders solids={built.solids} />
      <CuboidCollider args={[2.6, 1.6, 3.5]} position={[doorR, 2.2, 0]} />
    </RigidBody>
  );
}

/** Mudfest Mud Trucks: the lot, the office, the sign and the rides on show. */
function MudDealer() {
  const y = heightAt(MUD_DEALER.x, MUD_DEALER.z);
  const sign = useMemo(
    () => boardSign([["MUDFEST", 130, "#e8892b"], ["MUD TRUCKS", 110, "#f6e7c8"]], "#3a2616", 1024, 420),
    [],
  );
  const office = useMemo(() => boardSign([["SALES OFFICE", 120, "#4a2f19"]], "#e8892b", 1024, 200), []);
  const officeBuilt = useMemo(() => mudOfficeArchitecture(), []);
  const officeTop = MUD_OFFICE.floor + MUD_OFFICE.wall + 0.25;
  const boards = useMemo(
    () =>
      MUD_TRUCKS.map(([, , label, price]) =>
        boardSign(
          [[label, 92, "#2a1d14"], [`$${price.toLocaleString("en-US")}`, 120, "#b5351c"]],
          "#f6e7c8",
          1024,
          380,
        ),
      ),
    [],
  );
  // Rides in two rows facing the front (local +z), office at the back.
  const spots: [number, number][] = [
    [-15, 6],
    [-5, 6],
    [5, 6],
    [15, 6],
    [-10, -7],
    [10, -7],
  ];
  return (
    <RigidBody type="fixed" colliders={false} position={[MUD_DEALER.x, y, MUD_DEALER.z]} rotation={[0, MUD_DEALER.yaw, 0]}>
      <group name="mudfest-mud-trucks">
        <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={lotDirt}>
          <planeGeometry args={[46, 36]} />
        </mesh>
        {/* The sales office: a modular office on skirting, deck and steps. */}
        <KitMeshes parts={officeBuilt.shell} name="mud-office-shell" />
        <KitMeshes parts={officeBuilt.inside} near={32} name="mud-office-inside" />
        {/* Its sign stands on the roof edge over the door. */}
        {[-2.2, 2.2].map((x) => (
          <mesh key={x} position={[x, officeTop + 0.55, MUD_OFFICE.z + MUD_OFFICE.d / 2 - 0.15]} material={steelDark}>
            <boxGeometry args={[0.1, 1.1, 0.1]} />
          </mesh>
        ))}
        <mesh position={[0, officeTop + 0.75, MUD_OFFICE.z + MUD_OFFICE.d / 2 - 0.08]} material={office}>
          <planeGeometry args={[5, 0.98]} />
        </mesh>
        {/* The tall sign at the front of the lot. */}
        {[-3, 3].map((x) => (
          <mesh key={x} position={[x, 3.5, 17]} castShadow material={steelDark}>
            <boxGeometry args={[0.35, 7, 0.35]} />
          </mesh>
        ))}
        <mesh position={[0, 6, 17.2]} material={sign}>
          <planeGeometry args={[8, 3.3]} />
        </mesh>
        <mesh position={[0, 6, 17]} rotation={[0, Math.PI, 0]} material={sign}>
          <planeGeometry args={[8, 3.3]} />
        </mesh>
        {/* Pennant flags strung around the lot. */}
        {Array.from({ length: 28 }, (_, i) => {
          const x = -22 + (i % 14) * (44 / 13),
            z = i < 14 ? 17.5 : -17.5;
          return (
            <mesh key={i} position={[x, 3.2, z]} rotation={[0, 0, Math.PI]}>
              <coneGeometry args={[0.3, 0.6, 3]} />
              <meshStandardMaterial color={["#e8892b", "#f2c230", "#3a7a3a", "#2f6fb0"][i % 4]} side={THREE.DoubleSide} />
            </mesh>
          );
        })}
        {[-22, 22].flatMap((x) =>
          [17.5, -17.5].map((z) => (
            <mesh key={`${x}:${z}`} position={[x, 1.7, z]} material={steelDark}>
              <cylinderGeometry args={[0.07, 0.07, 3.4, 8]} />
            </mesh>
          )),
        )}
        {/* The rides on show, each with its price board out front. */}
        {MUD_TRUCKS.map(([key, rideType, , , parts, color], i) => {
          const [x, z] = spots[i] ?? [0, 0];
          return (
            <group key={key}>
              <ShowRide type={rideType} parts={parts} paint={color} position={[x, 0, z]} heading={0} />
              <mesh position={[x, 0.5, z + 4.6]} material={wood}>
                <boxGeometry args={[0.12, 1, 0.12]} />
              </mesh>
              <mesh position={[x, 1.25, z + 4.66]} material={boards[i]}>
                <planeGeometry args={[2.4, 0.9]} />
              </mesh>
            </group>
          );
        })}
      </group>
      <SolidColliders solids={officeBuilt.solids} />
      {spots.map(([x, z], i) => (
        <CuboidCollider key={i} args={[1.5, 1.4, 2.8]} position={[x, 1.4, z]} />
      ))}
      <CuboidCollider args={[3.4, 0.6, 0.3]} position={[0, 0.6, 17]} />
    </RigidBody>
  );
}

/** All of Mudfest Row (mounted by components/Mudfest.tsx when you are near). */
export function MudfestRow() {
  // A quarter-hour clock is plenty for the signs' night glow.
  const timeOfDay = useFourWheeler3dStore((s) => Math.round(s.clock * 4) / 4);
  return (
    <group name="mudfest-row">
      <Muddys timeOfDay={timeOfDay} />
      <MudShop />
      <MudDealer />
    </group>
  );
}

export default MudfestRow;
