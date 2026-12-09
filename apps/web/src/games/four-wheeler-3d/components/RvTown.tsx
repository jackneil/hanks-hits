"use client";
/**
 * RV Town, drawn (lib/rvTownData.ts has the layout, lib/rvTown.ts the till):
 * the sales office with its porch, the tall RV TOWN sign, the lineup of RVs
 * and campers with price cards, tents pitched out front, and the numbered
 * campsites with hookup posts, picnic tables and fire rings. Everything on
 * show is solid. Mounted by components/Mudfest.tsx while you are near.
 */
import { useMemo } from "react";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { heightAt } from "../lib/terrain";
import { tuningFor } from "../lib/vehicles";
import { rentPerDay } from "../lib/rvTownData";
import {
  RV_CAMPSITES,
  RV_LINEUP,
  RV_LINEUP_KEYS,
  RV_TENT_SHOW,
  RV_TOWN_ITEMS,
  RV_TOWN_OFFICE,
  RV_TOWN_SIGN,
  RV_TRAILER_SPECS,
  type RvSpot,
} from "../lib/rvTownData";
import { ShowRide } from "./MudfestRow";
import { RvTrailerModel } from "./models/RvTrailerModel";
import { KitMeshes, SolidColliders } from "./architecture/KitMeshes";
import { MUD_OFFICE, mudOfficeArchitecture } from "./architecture/mudfest";

const TRAILER_LIFT = 0.56;

/**
 * Every painted sign, price card and number plate, made once for the whole
 * game and shared. RV Town comes and goes as you drive in and out of range;
 * rebuilding its canvases each time grew graphics memory (QA cross-review).
 */
const SIGNS = new Map<string, THREE.Material>();
export function rvTownSign(key: string, make: () => THREE.Material): THREE.Material {
  let m = SIGNS.get(key);
  if (!m) {
    m = make();
    SIGNS.set(key, m);
  }
  return m;
}

function canvasMaterial(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void, emissive = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map,
    roughness: 0.6,
    ...(emissive && { emissive: new THREE.Color("#ffffff"), emissiveMap: map, emissiveIntensity: 0.25 }),
  });
}

/** The big RV TOWN sign face: sky-blue panel, sunset stripes, a little RV. */
function bigSign() {
  return canvasMaterial(1024, 512, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 512);
    grd.addColorStop(0, "#2a7fb8");
    grd.addColorStop(1, "#16567f");
    g.fillStyle = grd;
    g.fillRect(0, 0, 1024, 512);
    // Sunset stripes behind the words.
    ["#f2c230", "#f08a24", "#d9442b"].forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect(0, 300 + i * 34, 1024, 26);
    });
    g.strokeStyle = "#f4efe2";
    g.lineWidth = 18;
    g.strokeRect(12, 12, 1000, 488);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "900 190px 'Arial Black', Arial, sans-serif";
    g.lineWidth = 16;
    g.strokeStyle = "#0e2f47";
    g.strokeText("RV TOWN", 512, 170);
    g.fillStyle = "#fffaf0";
    g.fillText("RV TOWN", 512, 170);
    g.font = "800 46px Arial, sans-serif";
    g.fillStyle = "#fffaf0";
    g.fillText("BUY  •  RENT  •  CAMP", 512, 450);
    // A little motorhome silhouette on the stripes.
    g.fillStyle = "#fffaf0";
    g.fillRect(380, 268, 260, 70);
    g.fillRect(600, 290, 60, 48);
    g.fillStyle = "#0e2f47";
    for (const x of [430, 600]) {
      g.beginPath();
      g.arc(x, 342, 18, 0, Math.PI * 2);
      g.fill();
    }
  }, true);
}

/** A price card for one item: name, price, and the daily rent. */
function priceCard(label: string, price: number) {
  return canvasMaterial(768, 384, (g) => {
    g.fillStyle = "#fffaf0";
    g.fillRect(0, 0, 768, 384);
    g.fillStyle = "#2a7fb8";
    g.fillRect(0, 0, 768, 70);
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fffaf0";
    g.font = "900 46px 'Arial Black', Arial, sans-serif";
    g.fillText("RV TOWN", 384, 37);
    g.fillStyle = "#16334a";
    g.font = "800 54px Arial, sans-serif";
    g.fillText(label, 384, 140, 720);
    g.fillStyle = "#c8352b";
    g.font = "900 84px 'Arial Black', Arial, sans-serif";
    g.fillText(`$${price.toLocaleString("en-US")}`, 384, 232, 720);
    g.fillStyle = "#2a6b3a";
    g.font = "800 44px Arial, sans-serif";
    g.fillText(`or rent $${rentPerDay(price).toLocaleString("en-US")} a day`, 384, 322, 720);
  });
}

function numberPlate(n: number) {
  return canvasMaterial(128, 128, (g) => {
    g.fillStyle = "#2e5a3a";
    g.fillRect(0, 0, 128, 128);
    g.strokeStyle = "#f4ecd4";
    g.lineWidth = 8;
    g.strokeRect(6, 6, 116, 116);
    g.fillStyle = "#f4ecd4";
    g.font = "900 80px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(String(n), 64, 70);
  });
}

const MAT = {
  post: new THREE.MeshStandardMaterial({ color: "#5a4632", roughness: 0.9 }),
  steel: new THREE.MeshStandardMaterial({ color: "#3a3f44", roughness: 0.5, metalness: 0.6 }),
  // Packed gravel on each campsite pad, darker than it looks in the sun.
  gravel: new THREE.MeshStandardMaterial({ color: "#5e5a52", roughness: 1 }),
  pedestal: new THREE.MeshStandardMaterial({ color: "#d9d4c4", roughness: 0.6 }),
  table: new THREE.MeshStandardMaterial({ color: "#8a6a45", roughness: 0.85 }),
  stone: new THREE.MeshStandardMaterial({ color: "#6f6a62", roughness: 1 }),
};

/** One item on show: a motorhome on its wheels, or a camper or tent. */
function ShowUnit({ itemKey, spot }: { itemKey: string; spot: RvSpot }) {
  const item = RV_TOWN_ITEMS.find((i) => i.key === itemKey)!;
  const y = heightAt(spot.x, spot.z);
  const motor = item.kind === "vehicle";
  const len = motor ? tuningFor(itemKey).chassis.length : (RV_TRAILER_SPECS[itemKey]?.length ?? 4);
  const card = rvTownSign(`card|${item.label}|${item.price}`, () => priceCard(item.label, item.price));
  // The card stands at the nose, facing the lane.
  const front = len / 2 + (motor ? 0.8 : 1.9);
  const cx = spot.x + Math.sin(spot.heading) * front,
    cz = spot.z + Math.cos(spot.heading) * front;
  return (
    <group>
      {motor ? (
        <ShowRide type={itemKey} parts={[]} paint={item.color} position={[spot.x, y, spot.z]} heading={spot.heading} mud={0} />
      ) : (
        <group position={[spot.x, y + TRAILER_LIFT, spot.z]} rotation={[0, spot.heading, 0]}>
          <RvTrailerModel vehicle={{ type: itemKey, paint: item.color, mud: 0 }} />
        </group>
      )}
      <group position={[cx, heightAt(cx, cz), cz]} rotation={[0, spot.heading, 0]}>
        {[-0.85, 0.85].map((x) => (
          <mesh key={x} position={[x, 0.6, 0]} material={MAT.post}>
            <boxGeometry args={[0.09, 1.2, 0.09]} />
          </mesh>
        ))}
        <mesh position={[0, 1.15, 0.06]} material={card}>
          <planeGeometry args={[1.9, 0.95]} />
        </mesh>
      </group>
    </group>
  );
}

function Campsite({ spot }: { spot: RvSpot }) {
  const y = heightAt(spot.x, spot.z);
  const plate = rvTownSign(`plate|${spot.n}`, () => numberPlate(spot.n));
  // Post and hookups on the left of the pad, table and fire ring on the right.
  return (
    <group position={[spot.x, y, spot.z]} rotation={[0, spot.heading, 0]}>
      <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.gravel} receiveShadow>
        <planeGeometry args={[4, 12.6]} />
      </mesh>
      <mesh position={[-2.9, 0.65, 6.2]} material={MAT.post}>
        <boxGeometry args={[0.16, 1.3, 0.16]} />
      </mesh>
      <mesh position={[-2.9, 1.15, 6.29]} material={plate}>
        <planeGeometry args={[0.3, 0.3]} />
      </mesh>
      {/* Power and water hookup pedestal. */}
      <mesh position={[-2.8, 0.55, -2.5]} material={MAT.pedestal}>
        <boxGeometry args={[0.35, 1.1, 0.3]} />
      </mesh>
      <mesh position={[-2.8, 0.85, -2.34]} material={MAT.steel}>
        <boxGeometry args={[0.25, 0.25, 0.04]} />
      </mesh>
      <mesh position={[-2.75, 0.2, -2.0]} material={MAT.steel}>
        <cylinderGeometry args={[0.04, 0.04, 0.4, 8]} />
      </mesh>
      {/* Picnic table. */}
      <group position={[3.6, 0, 1.5]}>
        <mesh position={[0, 0.75, 0]} material={MAT.table} castShadow>
          <boxGeometry args={[0.8, 0.06, 1.8]} />
        </mesh>
        {[-0.6, 0.6].map((x) => (
          <mesh key={x} position={[x, 0.45, 0]} material={MAT.table}>
            <boxGeometry args={[0.28, 0.05, 1.8]} />
          </mesh>
        ))}
        {/* Two A-frame legs, each a pair of slanted boards. */}
        {[-0.7, 0.7].flatMap((z) =>
          [-1, 1].map((s) => (
            <mesh key={`${z}${s}`} position={[s * 0.3, 0.37, z]} rotation={[0, 0, s * 0.55]} material={MAT.table}>
              <boxGeometry args={[0.08, 0.86, 0.06]} />
            </mesh>
          )),
        )}
      </group>
      {/* Stone fire ring. */}
      <mesh position={[3.6, 0.12, -2.8]} rotation={[-Math.PI / 2, 0, 0]} material={MAT.stone}>
        <torusGeometry args={[0.55, 0.13, 6, 14]} />
      </mesh>
    </group>
  );
}

export function RvTown() {
  const sign = rvTownSign("big", bigSign);
  const office = useMemo(() => mudOfficeArchitecture(), []);
  const officeSign = rvTownSign("office", () =>
      canvasMaterial(1024, 200, (g) => {
        g.fillStyle = "#2a7fb8";
        g.fillRect(0, 0, 1024, 200);
        g.fillStyle = "#fffaf0";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.font = "900 110px 'Arial Black', Arial, sans-serif";
        g.fillText("RV TOWN SALES", 512, 104, 980);
      }),
  );
  // The modular office faces west (its local +z) toward the lot.
  const yaw = -Math.PI / 2;
  const officeAt = { x: RV_TOWN_OFFICE.x + MUD_OFFICE.z, z: RV_TOWN_OFFICE.z };
  const oy = heightAt(RV_TOWN_OFFICE.x, RV_TOWN_OFFICE.z);
  const officeTop = MUD_OFFICE.floor + MUD_OFFICE.wall + 0.25;
  const sy = heightAt(RV_TOWN_SIGN.x, RV_TOWN_SIGN.z);
  return (
    <group name="rv-town">
      <RigidBody type="fixed" colliders={false} position={[officeAt.x, oy, officeAt.z]} rotation={[0, yaw, 0]}>
        <KitMeshes parts={office.shell} name="rv-office-shell" />
        <KitMeshes parts={office.inside} near={32} name="rv-office-inside" />
        <SolidColliders solids={office.solids} />
        {[-2.2, 2.2].map((x) => (
          <mesh key={x} position={[x, officeTop + 0.55, MUD_OFFICE.z + MUD_OFFICE.d / 2 - 0.15]} material={MAT.steel}>
            <boxGeometry args={[0.1, 1.1, 0.1]} />
          </mesh>
        ))}
        <mesh position={[0, officeTop + 0.75, MUD_OFFICE.z + MUD_OFFICE.d / 2 - 0.08]} material={officeSign}>
          <planeGeometry args={[5.4, 1.05]} />
        </mesh>
      </RigidBody>
      {/* The tall RV TOWN sign, two-sided, on twin steel posts. */}
      <RigidBody type="fixed" colliders={false} position={[RV_TOWN_SIGN.x, sy, RV_TOWN_SIGN.z]} rotation={[0, -Math.PI / 2 + 0.5, 0]}>
        {[-2.8, 2.8].map((x) => (
          <mesh key={x} position={[x, 4, 0]} material={MAT.steel} castShadow>
            <boxGeometry args={[0.35, 8, 0.35]} />
          </mesh>
        ))}
        <mesh position={[0, 6.4, 0.2]} material={sign}>
          <planeGeometry args={[7, 3.5]} />
        </mesh>
        <mesh position={[0, 6.4, -0.2]} rotation={[0, Math.PI, 0]} material={sign}>
          <planeGeometry args={[7, 3.5]} />
        </mesh>
        <mesh position={[0, 6.4, 0]} material={MAT.steel}>
          <boxGeometry args={[7.2, 3.7, 0.3]} />
        </mesh>
        {[-2.8, 2.8].map((x) => (
          <CylinderCollider key={x} args={[4, 0.25]} position={[x, 4, 0]} />
        ))}
      </RigidBody>
      {/* The lineup and the tents on show. */}
      {RV_LINEUP.map((spot, i) => (
        <ShowUnit key={RV_LINEUP_KEYS[i]} itemKey={RV_LINEUP_KEYS[i]} spot={spot} />
      ))}
      {RV_TENT_SHOW.map((t) => (
        <ShowUnit key={t.key} itemKey={t.key} spot={t} />
      ))}
      {RV_CAMPSITES.map((spot) => (
        <Campsite key={spot.n} spot={spot} />
      ))}
      {/* Show units are solid (display only: you can't drive them). */}
      <RigidBody type="fixed" colliders={false}>
        {[...RV_LINEUP.map((spot, i) => ({ spot, key: RV_LINEUP_KEYS[i] as string })), ...RV_TENT_SHOW.map((t) => ({ spot: t as RvSpot, key: t.key }))].map(({ spot, key }) => {
          const item = RV_TOWN_ITEMS.find((it) => it.key === key)!;
          const motor = item.kind === "vehicle";
          const size = motor
            ? (() => {
                const c = tuningFor(key).chassis;
                return { w: c.width, h: c.height, l: c.length };
              })()
            : { w: RV_TRAILER_SPECS[key].width, h: RV_TRAILER_SPECS[key].height, l: RV_TRAILER_SPECS[key].length };
          return (
            <CuboidCollider
              key={key}
              args={[size.w / 2, size.h / 2, size.l / 2]}
              position={[spot.x, heightAt(spot.x, spot.z) + size.h / 2, spot.z]}
              rotation={[0, spot.heading, 0]}
            />
          );
        })}
      </RigidBody>
    </group>
  );
}

export default RvTown;
