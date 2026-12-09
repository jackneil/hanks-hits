"use client";
/**
 * The cabin's screens and gauges, one look per car (lib/carDoors.ts
 * CabinLook), so each interior reads like the real one from the driver's
 * seat:
 *
 *   Tesla Roadster family  a wide 15 in landscape screen over the dash (the
 *                          speed lives on it: no gauges behind the yoke)
 *   Cybertruck             its 18.5 in and rear screens (CybertruckExtras)
 *   Ford F-250             the 12 in portrait SYNC screen and the 12 in
 *                          digital cluster
 *   Lamborghini Huracan    the small 8.4 in screen low in the tunnel, the
 *                          12.3 in digital cluster with the big tach, and
 *                          the red flip-up cover over the start button
 *   Dodge Challenger       the 8.4 in screen in the stack (its round dials
 *                          are already on the dash)
 *   Peterbilt, fire engine a center panel of round gauges and a CB radio
 *
 * Everything on the screens is our own simple drawing (maps, music, a
 * battery), with no real logos. Built once per look and shared, and only
 * mounted while somebody is inside or a door is open (CarDoorModel.tsx).
 */
import { useMemo } from "react";
import * as THREE from "three";
import type { CarDoorSpec } from "../../lib/carDoors";
import type { Point } from "./modelGeometry";

/** A glowing screen face from a little drawing. */
function screenMaterial(w: number, h: number, paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void) {
  if (typeof document === "undefined") return new THREE.MeshStandardMaterial({ color: "#111" });
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  paint(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.85, roughness: 0.2, toneMapped: false });
}

/** A little map: dark ground, gray roads, a blue route and your arrow. */
function drawMap(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, light = false) {
  ctx.fillStyle = light ? "#dfe5e8" : "#1d2226";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = light ? "#ffffff" : "#40484f";
  ctx.lineWidth = Math.max(3, w * 0.02);
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(x, y + (h * i) / 5 + (i % 2) * 8);
    ctx.lineTo(x + w, y + (h * i) / 5 - 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + (w * i) / 5, y);
    ctx.lineTo(x + (w * i) / 5 + 10, y + h);
    ctx.stroke();
  }
  ctx.fillStyle = light ? "#a9d18e" : "#23402b";
  ctx.fillRect(x + w * 0.62, y + h * 0.1, w * 0.18, h * 0.22);
  ctx.strokeStyle = "#3d8bff";
  ctx.lineWidth = Math.max(4, w * 0.03);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + h * 0.85);
  ctx.lineTo(x + w * 0.52, y + h * 0.42);
  ctx.lineTo(x + w * 0.8, y + h * 0.4);
  ctx.stroke();
  ctx.fillStyle = "#3d8bff";
  ctx.beginPath();
  ctx.moveTo(x + w * 0.5, y + h * 0.78);
  ctx.lineTo(x + w * 0.47, y + h * 0.86);
  ctx.lineTo(x + w * 0.53, y + h * 0.86);
  ctx.fill();
}
function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color = "#ffffff", align: CanvasTextAlign = "center") {
  ctx.fillStyle = color;
  ctx.font = `700 ${size}px Arial, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(s, x, y);
}
/** A dial: ring, ticks and a needle at `at` (0..1 of the sweep). */
function dial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, at: number, ring = "#d8dde2", needle = "#ff5a3a") {
  ctx.strokeStyle = ring;
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.25);
  ctx.stroke();
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * 0.75 + (i / 8) * Math.PI * 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78);
    ctx.lineTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + at * Math.PI * 1.5;
  ctx.strokeStyle = needle;
  ctx.lineWidth = r * 0.07;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(a) * r * 0.85, cy + Math.sin(a) * r * 0.85);
  ctx.stroke();
}

type Face = { material: THREE.Material; size: [number, number] };
const FACES = new Map<string, Face>();
function face(key: string, px: [number, number], size: [number, number], paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): Face {
  let f = FACES.get(key);
  if (!f) {
    f = { material: screenMaterial(px[0], px[1], paint), size };
    FACES.set(key, f);
  }
  return f;
}

/** The Tesla landscape screen: the map on the right, the car and its speed on the left. */
const teslaScreen = () =>
  face("tesla", [640, 384], [0.36, 0.215], (ctx, w, h) => {
    ctx.fillStyle = "#0e1013";
    ctx.fillRect(0, 0, w, h);
    drawMap(ctx, w * 0.36, 0, w * 0.64, h * 0.86, true);
    text(ctx, "0", w * 0.17, h * 0.22, 64);
    text(ctx, "MPH", w * 0.17, h * 0.31, 20, "#9aa3ab");
    // The car seen from above, in white.
    ctx.fillStyle = "#e8ecef";
    ctx.beginPath();
    ctx.roundRect(w * 0.13, h * 0.4, w * 0.08, h * 0.3, 18);
    ctx.fill();
    ctx.fillStyle = "#2f3a44";
    ctx.fillRect(w * 0.145, h * 0.47, w * 0.05, h * 0.07);
    text(ctx, "P R N D", w * 0.17, h * 0.84, 22, "#9aa3ab");
    // The bottom bar: climate, music and the battery.
    ctx.fillStyle = "#16191d";
    ctx.fillRect(0, h * 0.86, w, h * 0.14);
    text(ctx, "❄ 70°", w * 0.08, h * 0.95, 22, "#d8dde2");
    text(ctx, "♫", w * 0.5, h * 0.95, 26, "#d8dde2");
    ctx.fillStyle = "#3ad16a";
    ctx.fillRect(w * 0.82, h * 0.9, w * 0.12, h * 0.05);
    ctx.strokeStyle = "#d8dde2";
    ctx.lineWidth = 2;
    ctx.strokeRect(w * 0.82, h * 0.9, w * 0.15, h * 0.05);
  });

/** Ford SYNC 4: a tall portrait screen, the map up top and music tiles below. */
const portraitScreen = () =>
  face("portrait", [320, 480], [0.18, 0.27], (ctx, w, h) => {
    ctx.fillStyle = "#101418";
    ctx.fillRect(0, 0, w, h);
    drawMap(ctx, 0, 0, w, h * 0.62);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = ["#2a5db0", "#3a3f46", "#3a3f46"][i];
      ctx.beginPath();
      ctx.roundRect(10 + i * (w / 3), h * 0.66, w / 3 - 16, h * 0.14, 10);
      ctx.fill();
    }
    text(ctx, "♫  ☎  ⌂", w / 2, h * 0.75, 34);
    ctx.fillStyle = "#1c2329";
    ctx.fillRect(0, h * 0.84, w, h * 0.16);
    text(ctx, "72°     ❄     72°", w / 2, h * 0.94, 28, "#d8dde2");
  });

/** The F-250's 12 in digital cluster: speed on the left, the tach on the right, the truck between. */
const fordCluster = () =>
  face("ford-cluster", [512, 192], [0.3, 0.11], (ctx, w, h) => {
    ctx.fillStyle = "#0b0e12";
    ctx.fillRect(0, 0, w, h);
    dial(ctx, w * 0.18, h * 0.55, h * 0.36, 0.0, "#5fb2ff", "#ff8a3a");
    dial(ctx, w * 0.82, h * 0.55, h * 0.36, 0.12, "#5fb2ff", "#ff8a3a");
    text(ctx, "0", w * 0.18, h * 0.66, 40);
    text(ctx, "P", w * 0.5, h * 0.4, 44, "#ffb648");
    text(ctx, "4X4 AUTO", w * 0.5, h * 0.72, 22, "#9aa3ab");
  });

/** The Huracan's small screen low in the tunnel: hexagons everywhere. */
const tunnelScreen = () =>
  face("tunnel", [384, 256], [0.19, 0.12], (ctx, w, h) => {
    ctx.fillStyle = "#0c0c0e";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#d8b23a";
    ctx.lineWidth = 3;
    for (let i = 0; i < 6; i++) {
      const cx = w * (0.16 + (i % 3) * 0.34),
        cy = h * (0.32 + Math.floor(i / 3) * 0.42),
        r = h * 0.15;
      ctx.beginPath();
      for (let j = 0; j < 6; j++) ctx.lineTo(cx + Math.cos((j * Math.PI) / 3) * r, cy + Math.sin((j * Math.PI) / 3) * r);
      ctx.closePath();
      ctx.stroke();
    }
    text(ctx, "♫", w * 0.16, h * 0.36, 30, "#ffffff");
    text(ctx, "☎", w * 0.5, h * 0.36, 30, "#ffffff");
    text(ctx, "❄", w * 0.84, h * 0.36, 30, "#ffffff");
  });

/** The Huracan's digital cluster: one big yellow tach in the middle. */
const lamboCluster = () =>
  face("lambo-cluster", [512, 192], [0.3, 0.11], (ctx, w, h) => {
    ctx.fillStyle = "#08080a";
    ctx.fillRect(0, 0, w, h);
    dial(ctx, w * 0.5, h * 0.6, h * 0.42, 0.1, "#f2c230", "#ffffff");
    text(ctx, "0", w * 0.5, h * 0.7, 46, "#f2c230");
    text(ctx, "STRADA", w * 0.16, h * 0.6, 24, "#d8dde2");
    text(ctx, "N", w * 0.84, h * 0.62, 44, "#ffffff");
  });

/** The Challenger's 8.4 in screen in the stack. */
const uconnectScreen = () =>
  face("uconnect", [384, 256], [0.19, 0.12], (ctx, w, h) => {
    ctx.fillStyle = "#121417";
    ctx.fillRect(0, 0, w, h);
    drawMap(ctx, 0, 0, w, h * 0.78);
    ctx.fillStyle = "#c8402d";
    ctx.fillRect(0, h * 0.8, w, h * 0.2);
    text(ctx, "♫   ☎   ⌂   ❄", w / 2, h * 0.95, 30);
  });

/** A big rig's center panel: round gauges in two rows and the CB radio under them. */
const gaugePanel = () =>
  face("gauges", [512, 256], [0.5, 0.25], (ctx, w, h) => {
    ctx.fillStyle = "#26282b";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
      const cx = w * (0.1 + (i % 4) * 0.27),
        cy = h * (0.25 + Math.floor(i / 4) * 0.36);
      ctx.fillStyle = "#0b0d10";
      ctx.beginPath();
      ctx.arc(cx, cy, h * 0.14, 0, Math.PI * 2);
      ctx.fill();
      dial(ctx, cx, cy, h * 0.12, (i * 0.13) % 1, "#ffffff", "#ff7a1a");
    }
    ctx.fillStyle = "#111";
    ctx.fillRect(w * 0.25, h * 0.84, w * 0.5, h * 0.13);
    text(ctx, "CB 19", w * 0.5, h * 0.94, 24, "#ff5a3a");
  });

let red: THREE.Material | null = null;
let bezel: THREE.Material | null = null;
const bezelMaterial = () => (bezel ??= new THREE.MeshStandardMaterial({ color: "#0a0b0d", roughness: 0.35, metalness: 0.4 }));
let dark: THREE.Material | null = null;
/** A screen with the car off: black glass with a little shine. */
const darkMaterial = () => (dark ??= new THREE.MeshStandardMaterial({ color: "#050608", roughness: 0.12, metalness: 0.2 }));
const redMaterial = () => (red ??= new THREE.MeshStandardMaterial({ color: "#d01c1c", roughness: 0.3, metalness: 0.2 }));

/** One screen with a thin black bezel, facing the seats (-z), tipped back by `tilt`. */
function Screen({ f, at, tilt = 0.2, yaw = 0, off = false }: { f: Face; at: Point; tilt?: number; yaw?: number; off?: boolean }) {
  const [w, h] = f.size;
  return (
    <group position={at} rotation={[tilt, Math.PI + yaw, 0]}>
      <mesh material={bezelMaterial()} position={[0, 0, -0.006]}>
        <boxGeometry args={[w + 0.016, h + 0.016, 0.01]} />
      </mesh>
      <mesh material={off ? darkMaterial() : f.material}>
        <planeGeometry args={[w, h]} />
      </mesh>
    </group>
  );
}

/**
 * The screens and gauges of one cabin. `off` while the car is off (nobody in
 * the driver's seat): they show black glass, like a real parked car.
 */
export function CabinScreens({ spec, off = false }: { spec: CarDoorSpec; off?: boolean }) {
  const driver = useMemo(() => spec.seats.find((s) => s.driver) ?? spec.seats[0], [spec]);
  const { look, dashZ, dashY } = spec;
  // Behind the wheel: in line with the driver, just over the dash.
  const clusterAt: Point = [driver.x, dashY - 0.075, dashZ - 0.02];
  return (
    <group name="car-cabin-screens">
      {look.screen === "tesla" && <Screen off={off} f={teslaScreen()} at={[0, dashY + 0.13, dashZ - 0.06]} tilt={0.18} />}
      {look.screen === "portrait" && <Screen off={off} f={portraitScreen()} at={[0, dashY - 0.06, dashZ - 0.03]} tilt={0.1} />}
      {look.screen === "tunnel" && (
        <>
          <Screen off={off} f={tunnelScreen()} at={[0, dashY - 0.3, dashZ - 0.06]} tilt={0.55} />
          {look.startCover && (
            // The red flip-up cover over the start button, just behind the screen.
            <mesh material={redMaterial()} position={[0, dashY - 0.4, dashZ - 0.18]} rotation={[0.9, 0, 0]}>
              <boxGeometry args={[0.05, 0.012, 0.06]} />
            </mesh>
          )}
        </>
      )}
      {look.screen === "uconnect" && <Screen off={off} f={uconnectScreen()} at={[0, dashY - 0.12, dashZ - 0.03]} tilt={0.15} />}
      {look.screen === "gauges" && <Screen off={off} f={gaugePanel()} at={[0, dashY - 0.08, dashZ - 0.13]} tilt={0.3} />}
      {look.cluster === "digital" && (
        <Screen off={off} f={look.screen === "tunnel" ? lamboCluster() : fordCluster()} at={clusterAt} tilt={0.25} />
      )}
    </group>
  );
}
