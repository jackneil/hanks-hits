"use client";
/**
 * The Cybertruck parts that are more than flat steel (cybertruckBody.ts):
 *   - the 18.5 in center screen on the dash and the small screen for the
 *     back seats, both showing a picture (the map, the truck)
 *   - the thin ambient light line right across the dash
 *   - the vault: the hard black tonneau cover over the bed, ribbed across,
 *     which rolls forward and opens when someone walks up to the tailgate
 *     (lib/cybertruck.ts), and slides shut again when they walk away
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { wheelsOf } from "./carBodies";
import { cybertruckShape } from "./cybertruckBody";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { useVault, VAULT_REACH, vaultSlide, vaultStep } from "../../lib/cybertruck";

function canvasMaterial(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  if (typeof document === "undefined") return new THREE.MeshStandardMaterial({ color: "#111" });
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.9, roughness: 0.15, toneMapped: false });
}

let mats: Record<"front" | "rear" | "ambient" | "vault" | "bezel", THREE.Material> | null = null;
function materials() {
  mats ??= {
    // Map on the left with a blue route, the truck drawn on the right.
    front: canvasMaterial(640, 288, (ctx) => {
      ctx.fillStyle = "#1c2024";
      ctx.fillRect(0, 0, 640, 288);
      ctx.strokeStyle = "#454c53";
      ctx.lineWidth = 7;
      for (const [a, b, c, d] of [[0, 150, 400, 130], [120, 0, 150, 288], [300, 0, 270, 288]]) {
        ctx.beginPath();
        ctx.moveTo(a, b);
        ctx.lineTo(c, d);
        ctx.stroke();
      }
      ctx.strokeStyle = "#3e8eff";
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(135, 288);
      ctx.lineTo(142, 145);
      ctx.lineTo(285, 135);
      ctx.lineTo(292, 20);
      ctx.stroke();
      ctx.fillStyle = "#e9ebee";
      ctx.fillRect(400, 0, 240, 288);
      // The truck from the side: the famous triangle.
      ctx.fillStyle = "#b8bcc0";
      ctx.beginPath();
      ctx.moveTo(420, 190);
      ctx.lineTo(500, 120);
      ctx.lineTo(620, 175);
      ctx.lineTo(620, 215);
      ctx.lineTo(420, 215);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#20262c";
      for (const x of [455, 585]) {
        ctx.beginPath();
        ctx.arc(x, 218, 20, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#30353b";
      ctx.font = "bold 22px Arial, sans-serif";
      ctx.fillText("CYBERTRUCK", 445, 262);
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(0, 0, 400, 28);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 17px Arial, sans-serif";
      ctx.fillText("P R N D", 10, 20);
      ctx.fillText("\u{1F50B} 88%", 320, 20);
    }),
    // The back-seat screen: music and the climate.
    rear: canvasMaterial(256, 160, (ctx) => {
      ctx.fillStyle = "#15181b";
      ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = "#3e8eff";
      ctx.fillRect(20, 110, 150, 6);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 20px Arial, sans-serif";
      ctx.fillText("♫ Now playing", 20, 50);
      ctx.font = "16px Arial, sans-serif";
      ctx.fillText("72°  ❄️", 20, 90);
    }),
    ambient: new THREE.MeshStandardMaterial({ color: "#c8b6ff", emissive: "#8f6bff", emissiveIntensity: 2.2, toneMapped: false }),
    vault: new THREE.MeshPhysicalMaterial({ color: "#16181b", roughness: 0.4, metalness: 0.3, clearcoat: 0.6 }),
    bezel: new THREE.MeshStandardMaterial({ color: "#121416", roughness: 0.35, metalness: 0.3 }),
  };
  return mats;
}

/**
 * The vault cover: one slab on the slope of the sail line, ribbed across,
 * merged into one mesh. Built once and shared by every Cybertruck (making
 * it per mount leaked GPU memory).
 */
let coverCache: ReturnType<typeof buildVaultCover> | null = null;
export const vaultCover = () => (coverCache ??= buildVaultCover());
function buildVaultCover() {
  const s = cybertruckShape(wheelsOf("cybertruck", 0.4));
    const z0 = s.zBed,
      z1 = s.zTail;
    const y0 = s.up(s.top(z0)) + 0.012,
      y1 = s.up(s.top(z1)) + 0.012;
    const len = Math.hypot(z0 - z1, y0 - y1);
    const tilt = Math.atan2(y0 - y1, z0 - z1);
    const width = s.topHalf(z0) + s.topHalf(z1) - 0.06;
    // The slab and its twelve ribs, merged: one draw call.
    const parts = [new THREE.BoxGeometry(width, 0.02, len)];
    for (let i = 0; i < 12; i++) parts.push(new THREE.BoxGeometry(width - 0.02, 0.006, 0.012).translate(0, 0.012, -len / 2 + ((i + 0.5) * len) / 12));
    return { z: (z0 + z1) / 2, y: (y0 + y1) / 2, len, tilt, width, geometry: mergeGeometries(parts)! };
}

export function CybertruckExtras({ lift = 0 }: { lift?: number }) {
  const s = useMemo(() => cybertruckShape(wheelsOf("cybertruck", 0.4)), []);
  const m = materials();
  const vault = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const open = useRef(0);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const cover = vaultCover();
  useFrame((_, dt) => {
    if (!vault.current || !root.current) return;
    // At the tailgate on foot: slide open. Anyone else, or driving: shut.
    const store = useFourWheeler3dStore.getState();
    const me = useAdventureSession.getState().playerSnapshot;
    root.current.localToWorld(tmp.set(0, 0, s.zTail - 0.6));
    const near = store.mode === "foot" && Math.hypot(me.x - tmp.x, me.z - tmp.z) < VAULT_REACH;
    // The Open vault button: the truck you're driving is the one under you.
    root.current.localToWorld(tmp.set(0, 0, 0));
    const mine = store.mode === "vehicle" && Math.hypot(me.x - tmp.x, me.z - tmp.z) < 3;
    const wanted = near || (mine && useVault.getState().open);
    open.current = vaultStep(open.current, Math.min(dt, 0.1), wanted);
    const slide = vaultSlide(open.current);
    // Roll forward along the slope (it tucks under the roof's back edge).
    vault.current.position.set(0, cover.y + Math.sin(cover.tilt) * slide, cover.z + Math.cos(cover.tilt) * slide);
    vault.current.scale.z = 1 - (slide / cover.len) * 0.92;
  });
  const dashY = s.up(s.belt + 0.04),
    dashZ = s.zWs - 0.3;
  return (
    <group ref={root} position={[0, lift, 0]} name="cybertruck-extras">
      {/* The 18.5 in screen floating over the dash, tipped to the driver. */}
      <group position={[0, dashY + 0.14, dashZ - 0.08]} rotation={[-0.2, 0, 0]}>
        <mesh material={m.bezel}>
          <boxGeometry args={[0.43, 0.21, 0.02]} />
        </mesh>
        <mesh position={[0, 0, -0.011]} rotation={[0, Math.PI, 0]} material={m.front}>
          <planeGeometry args={[0.41, 0.185]} />
        </mesh>
      </group>
      {/* The rear passengers' screen at the back of the console. */}
      <group position={[0, s.up(1.1), s.zB + 0.02]} rotation={[0.2, 0, 0]}>
        <mesh material={m.bezel}>
          <boxGeometry args={[0.22, 0.14, 0.02]} />
        </mesh>
        <mesh position={[0, 0, -0.011]} rotation={[0, Math.PI, 0]} material={m.rear}>
          <planeGeometry args={[0.2, 0.125]} />
        </mesh>
      </group>
      {/* The ambient light line right across the dash. */}
      <mesh position={[0, dashY + 0.002, dashZ - 0.04]} material={m.ambient}>
        <boxGeometry args={[(s.half - 0.18) * 2, 0.004, 0.006]} />
      </mesh>
      {/* The vault cover over the bed. */}
      <group ref={vault} position={[0, cover.y, cover.z]}>
        {/* Tip the front (bed wall) end up and the tailgate end down. */}
        <group rotation={[-cover.tilt, 0, 0]}>
          <mesh geometry={cover.geometry} material={m.vault} castShadow />
        </group>
      </group>
    </group>
  );
}

export default CybertruckExtras;
