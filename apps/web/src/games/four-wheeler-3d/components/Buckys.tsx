"use client";
/**
 * Bucky's travel center (lib/buckys.ts): the store you walk into, the gas
 * pumps on one side, the EV chargers on the other, and the big sign by the
 * road. The fill-up itself also runs here (BuckysPumps): park under the gas
 * canopy or in a green charging bay, press E (or tap Fill up / Charge), and
 * watch the tank fill.
 *
 * The logo is our own drawing: a cartoon beaver in a red cap inside a yellow
 * circle, with BUCKY'S in red block letters. The army one (theme "army") is
 * olive and tan, the beaver wears a helmet, and the letters are stenciled.
 *
 * REUSE: <BuckysStation site={...} timeOfDay={...}/> draws any Bucky's from
 * lib/buckys.ts. <Buckys/> is the road one, <ArmyBuckys/> the camo one.
 */
import { drawHunty } from "./architecture/hunty";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import {
  ARMY_BUCKYS_SITE,
  MINI_BUCKYS_SITES,
  MUDDYS_SITE,
  BUCKYS_SITE,
  buckysSiteAt,
  lotToWorld,
  worldToLot,
  type BuckysLayout,
  type BuckysSite,
  type BuckysTheme,
} from "../lib/buckys";
import { buckysGeometry, CAMO_NET, storeFittings } from "./architecture/buckys";
import { heightAt } from "../lib/terrain";
import { materialFor } from "./architecture/materials";
import { useAdventureSession } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import {
  CHARGE_PRICE,
  fillPrice,
  fillStep,
  FILL_SECONDS,
  FULL,
  fuelBlocker,
  fuelKindFor,
  fuelLevel,
  GAS_FILL_PRICE,
  parkedAtStopHint,
  type FuelStop,
} from "../lib/fuel";
import { fuelStopAt } from "../lib/fuelStops";
import { sounds } from "../lib/sounds";
import { nightFactor } from "../lib/dayNight";

// ---------------------------------------------------------------------------
// SIGNS
// ---------------------------------------------------------------------------

/** The logo's colors for each theme (army: olive and tan, Hank's camo base). */
const LOGO = {
  classic: { ring: "#111111", disc: "#ffd21f", fur: "#8a5228", muzzle: "#e9c99a", cap: "#c8102e", word: "#c8102e", wordLine: "#111111" },
  army: { ring: "#1d1f1a", disc: "#6b7445", fur: "#c2a878", muzzle: "#e6d6ae", cap: "#3d4230", word: "#1d1f1a", wordLine: "#c2a878" },
  mud: { ring: "#2a1d14", disc: "#e8892b", fur: "#5a3a20", muzzle: "#7a5233", cap: "#4a2f19", word: "#5a3a20", wordLine: "#f6e7c8" },
} as const;

/**
 * Muddy the mud monster: our own cartoon, a lumpy brown blob with mud
 * dripping off it, googly eyes and a big grin, on an orange badge.
 */
function drawMudMonster(ctx: CanvasRenderingContext2D, c: number, u: number) {
  const C = LOGO.mud;
  // The body: one big blob plus lumps, with a lighter wet shine.
  ctx.fillStyle = C.fur;
  ctx.beginPath();
  ctx.ellipse(c, c - 10 * u, 130 * u, 120 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [x, y, r] of [
    [-110, -70, 44], [105, -80, 40], [-40, -125, 46], [45, -128, 42], [-130, 20, 38], [128, 15, 36],
  ])
    {
      ctx.beginPath();
      ctx.arc(c + x * u, c + y * u, r * u, 0, Math.PI * 2);
      ctx.fill();
    }
  // Drips running down off the bottom.
  for (const [x, len] of [[-90, 70], [-35, 95], [30, 60], [85, 85]]) {
    ctx.fillRect(c + (x - 9) * u, c + 80 * u, 18 * u, len * u);
    ctx.beginPath();
    ctx.arc(c + x * u, c + (80 + len) * u, 13 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "rgba(255,230,190,0.28)";
  ctx.beginPath();
  ctx.ellipse(c - 55 * u, c - 75 * u, 40 * u, 18 * u, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7 * u;
  ctx.strokeStyle = "#1a0f08";
  ctx.beginPath();
  ctx.ellipse(c, c - 10 * u, 130 * u, 120 * u, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Googly eyes, a little crooked.
  for (const [s, dy, look] of [[-1, -40, 8], [1, -50, -6]]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(c + s * 48 * u, c + dy * u, 34 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#111111";
    ctx.beginPath();
    ctx.arc(c + (s * 48 + look) * u, c + (dy + 8) * u, 15 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  // The big grin with two square teeth.
  ctx.fillStyle = "#2a120a";
  ctx.beginPath();
  ctx.ellipse(c, c + 30 * u, 70 * u, 42 * u, 0, 0, Math.PI);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(c - 26 * u, c + 30 * u, 22 * u, 22 * u);
  ctx.fillRect(c + 4 * u, c + 30 * u, 22 * u, 22 * u);
  ctx.fillStyle = "#e05a6a";
  ctx.beginPath();
  ctx.ellipse(c, c + 60 * u, 26 * u, 10 * u, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Mud flung over a canvas: brown splats with darker wet middles, and drips. */
function splatter(ctx: CanvasRenderingContext2D, w: number, h: number, count: number, seed0 = 5) {
  let seed = seed0;
  const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    const x = r() * w,
      y = r() * h,
      rad = 3 + r() * r() * Math.min(w, h) * 0.12;
    ctx.fillStyle = `rgba(74,47,25,${0.45 + r() * 0.45})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(40,24,12,0.55)";
    ctx.beginPath();
    ctx.arc(x, y, rad * 0.5, 0, Math.PI * 2);
    ctx.fill();
    if (r() < 0.35) {
      ctx.fillStyle = "rgba(60,38,20,0.7)";
      ctx.fillRect(x - rad * 0.2, y, rad * 0.4, rad * (2 + r() * 4));
    }
  }
}

/** Stencil lettering, the way the army paints crates and walls. */
const STENCIL = "900 {px}px 'Stencil Std', 'Stardos Stencil', Stencil, Impact, 'Arial Black', sans-serif";

/**
 * Cut stencil bridges through letters: thin strips of background color at a
 * steady spacing, so solid letters read like they were sprayed on.
 */
function stencilBridges(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, every: number, color: string) {
  ctx.fillStyle = color;
  for (let bx = x + every / 2; bx < x + w; bx += every) ctx.fillRect(bx, y, Math.max(2, every * 0.08), h);
}

/**
 * Our own Bucky's logo: beaver in a cap, a round badge, BUCKY'S lettering.
 * The army one is olive and tan with a helmet and stencil letters.
 */
export function drawBuckysLogo(ctx: CanvasRenderingContext2D, size: number, theme: BuckysTheme = "classic") {
  const C = LOGO[theme],
    army = theme === "army";
  const c = size / 2,
    r = size / 2 - 6;
  ctx.clearRect(0, 0, size, size);
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.fillStyle = C.ring;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(c, c, r * 0.93, 0, Math.PI * 2);
  ctx.fillStyle = C.disc;
  ctx.fill();
  const u = size / 512;
  if (army) {
    // HUNTY'S: Hunty the soldier zapping a Robot Army robot (architecture/hunty.ts).
    drawHunty(ctx, c, u);
    ctx.font = STENCIL.replace("{px}", String(80 * u));
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 14 * u;
    ctx.strokeStyle = C.wordLine;
    ctx.strokeText("HUNTY'S", c, c + 160 * u);
    ctx.fillStyle = C.word;
    ctx.fillText("HUNTY'S", c, c + 160 * u);
    return;
  }
  if (theme === "mud") {
    drawMudMonster(ctx, c, u - 0.0);
    splatter(ctx, size, size, 30, 3);
    ctx.font = `900 ${84 * u}px 'Arial Black', Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 14 * u;
    ctx.strokeStyle = C.wordLine;
    ctx.strokeText("MUDDY'S", c, c + 175 * u);
    ctx.fillStyle = C.word;
    ctx.fillText("MUDDY'S", c, c + 175 * u);
    return;
  }
  // Head, ears, cheeks.
  ctx.fillStyle = C.fur;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(c + s * 92 * u, c - 92 * u, 30 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(c, c - 10 * u, 118 * u, 108 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 7 * u;
  ctx.strokeStyle = "#111111";
  ctx.stroke();
  ctx.fillStyle = C.muzzle;
  ctx.beginPath();
  ctx.ellipse(c, c + 32 * u, 72 * u, 50 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  // Eyes.
  for (const s of [-1, 1]) {
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(c + s * 40 * u, c - 30 * u, 22 * u, 26 * u, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#111111";
    ctx.beginPath();
    ctx.arc(c + s * 36 * u, c - 26 * u, 11 * u, 0, Math.PI * 2);
    ctx.fill();
  }
  // Nose and the big smile with two buck teeth.
  ctx.fillStyle = "#111111";
  ctx.beginPath();
  ctx.ellipse(c, c + 8 * u, 24 * u, 16 * u, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 6 * u;
  ctx.beginPath();
  ctx.arc(c, c + 24 * u, 38 * u, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(c - 18 * u, c + 58 * u, 17 * u, 26 * u);
  ctx.fillRect(c + 1 * u, c + 58 * u, 17 * u, 26 * u);
  ctx.strokeRect(c - 18 * u, c + 58 * u, 36 * u, 26 * u);
  ctx.fillStyle = C.cap;
  if (army) {
    // A round army helmet with a chin strap.
    ctx.beginPath();
    ctx.ellipse(c, c - 86 * u, 128 * u, 74 * u, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(c - 136 * u, c - 92 * u, 272 * u, 16 * u);
    ctx.strokeStyle = "#1d1f1a";
    ctx.lineWidth = 5 * u;
    ctx.beginPath();
    ctx.moveTo(c - 112 * u, c - 78 * u);
    ctx.lineTo(c - 70 * u, c + 70 * u);
    ctx.moveTo(c + 112 * u, c - 78 * u);
    ctx.lineTo(c + 70 * u, c + 70 * u);
    ctx.stroke();
  } else {
    // A red cap.
    ctx.beginPath();
    ctx.ellipse(c, c - 98 * u, 104 * u, 46 * u, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(c - 104 * u, c - 102 * u, 208 * u, 14 * u);
    ctx.beginPath();
    ctx.ellipse(c + 30 * u, c - 88 * u, 90 * u, 14 * u, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // BUCKY'S across the bottom.
  ctx.font = army ? STENCIL.replace("{px}", String(84 * u)) : `900 ${84 * u}px 'Arial Black', Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 14 * u;
  ctx.strokeStyle = C.wordLine;
  ctx.strokeText("BUCKY'S", c, c + 160 * u);
  ctx.fillStyle = C.word;
  ctx.fillText("BUCKY'S", c, c + 160 * u);
}

function canvasTexture(w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  paint(ctx);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A long flat sign with one word on it. */
function wordSign(ctx: CanvasRenderingContext2D, w: number, h: number, text: string, theme: BuckysTheme) {
  const army = theme === "army";
  if (theme === "mud") {
    ctx.fillStyle = "#e8892b";
    ctx.fillRect(0, 0, w, h);
    ctx.font = `900 ${h * 0.78}px 'Arial Black', Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 16;
    ctx.strokeStyle = "#f6e7c8";
    ctx.strokeText(text, w / 2, h * 0.54);
    ctx.fillStyle = "#4a2f19";
    ctx.fillText(text, w / 2, h * 0.54);
    splatter(ctx, w, h, 60, 9);
    return;
  }
  ctx.fillStyle = army ? "#c2a878" : "#ffd21f";
  ctx.fillRect(0, 0, w, h);
  ctx.font = army ? STENCIL.replace("{px}", String(h * 0.72)) : `900 ${h * 0.78}px 'Arial Black', Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (army) {
    ctx.fillStyle = "#1d1f1a";
    ctx.fillText(text, w / 2, h * 0.54);
    stencilBridges(ctx, 0, 0, w, h, h * 0.42, "#c2a878");
    ctx.strokeStyle = "#1d1f1a";
    ctx.lineWidth = h * 0.06;
    ctx.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    return;
  }
  ctx.lineWidth = 16;
  ctx.strokeStyle = "#111111";
  ctx.strokeText(text, w / 2, h * 0.54);
  ctx.fillStyle = "#c8102e";
  ctx.fillText(text, w / 2, h * 0.54);
}

/**
 * The sign pictures, painted once per theme and shared by every station that
 * uses it (each canvas texture is GPU memory: never make them per mount).
 */
const SIGN_TEXTURES = new Map<BuckysTheme, ReturnType<typeof paintSignTextures>>();
function paintSignTextures(theme: BuckysTheme) {
  return (() => {
    if (typeof document === "undefined") return null;
    const army = theme === "army";
    const logo = canvasTexture(512, 512, (ctx) => drawBuckysLogo(ctx, 512, theme));
    const word = canvasTexture(1024, 192, (ctx) =>
      wordSign(ctx, 1024, 192, army ? "HUNTY'S" : theme === "mud" ? "MUDDY'S" : "BUCKY'S", theme),
    );
    const prices = canvasTexture(512, 300, (ctx) => {
      ctx.fillStyle = army ? "#3d4230" : "#111111";
      ctx.fillRect(0, 0, 512, 300);
      ctx.textBaseline = "middle";
      const rows: [string, string, string][] = army
        ? [
            ["MOGAS FILL", `$${GAS_FILL_PRICE}`, "#e6d6ae"],
            ["DIESEL FILL", `$${GAS_FILL_PRICE}`, "#e6d6ae"],
            ["EV CHARGE", `$${CHARGE_PRICE}`, "#a8c46a"],
          ]
        : [
            ["GAS FILL-UP", `$${GAS_FILL_PRICE}`, "#ffd21f"],
            ["DIESEL FILL", `$${GAS_FILL_PRICE}`, "#ffd21f"],
            ["EV CHARGE", `$${CHARGE_PRICE}`, "#37c46a"],
          ];
      rows.forEach(([name, price, color], i) => {
        const y = 52 + i * 96;
        ctx.font = army ? STENCIL.replace("{px}", "42") : "900 44px Arial, sans-serif";
        ctx.fillStyle = army ? "#c2a878" : "#ffffff";
        ctx.textAlign = "left";
        ctx.fillText(name, 22, y);
        ctx.font = "900 64px 'Courier New', monospace";
        ctx.fillStyle = color;
        ctx.textAlign = "right";
        ctx.fillText(price, 494, y);
      });
    });
    const ev = canvasTexture(512, 128, (ctx) => {
      ctx.fillStyle = army ? "#4b5320" : "#2f9e57";
      ctx.fillRect(0, 0, 512, 128);
      ctx.font = army ? STENCIL.replace("{px}", "64") : "900 70px 'Arial Black', Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = army ? "#e6d6ae" : "#ffffff";
      ctx.fillText("⚡ EV CHARGING", 256, 68);
      if (army) stencilBridges(ctx, 70, 0, 440, 128, 52, "#4b5320");
    });
    return { logo, word, prices, ev };
  })();
}
export function signTexturesFor(theme: BuckysTheme) {
  if (typeof document === "undefined") return null;
  let t = SIGN_TEXTURES.get(theme);
  if (!t) SIGN_TEXTURES.set(theme, (t = paintSignTextures(theme)));
  return t;
}
function useSignTextures(theme: BuckysTheme) {
  return signTexturesFor(theme);
}
/** Each station's built meshes, made once per site and kept (stations never go away). */
const STATION_PARTS = new WeakMap<BuckysSite, ReturnType<typeof buckysGeometry>>();
export function stationPartsFor(site: BuckysSite) {
  let p = STATION_PARTS.get(site);
  if (!p) STATION_PARTS.set(site, (p = buckysGeometry(site)));
  return p;
}
const FITTINGS = new WeakMap<BuckysSite["layout"], ReturnType<typeof storeFittings>>();
function fittingsFor(L: BuckysSite["layout"]) {
  let f = FITTINGS.get(L);
  if (!f) FITTINGS.set(L, (f = storeFittings(L)));
  return f;
}

/** Woodland camo, drawn once: blobs of greens, browns and black. */
function drawCamo(ctx: CanvasRenderingContext2D, size: number, holes: boolean) {
  ctx.fillStyle = "#6b7445";
  ctx.fillRect(0, 0, size, size);
  // A tiny seeded random, so every load paints the same camo.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const color of ["#8b7a55", "#3d4230", "#2a2a1e", "#556b2f"]) {
    ctx.fillStyle = color;
    for (let i = 0; i < 16; i++) {
      const x = rand() * size,
        y = rand() * size,
        r = size * (0.04 + rand() * 0.07);
      ctx.beginPath();
      for (let a = 0; a < 7; a++) {
        const ang = (a / 7) * Math.PI * 2,
          rr = r * (0.6 + rand() * 0.8);
        const px = x + Math.cos(ang) * rr * 1.6,
          py = y + Math.sin(ang) * rr;
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  if (!holes) return;
  // Netting: punch a fine diamond mesh so you can see through it...
  ctx.globalCompositeOperation = "destination-out";
  const step = size / 32;
  for (let y = 0; y < size; y += step)
    for (let x = (y / step) % 2 ? step / 2 : 0; x < size; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, y - step * 0.24);
      ctx.lineTo(x + step * 0.24, y);
      ctx.lineTo(x, y + step * 0.24);
      ctx.lineTo(x - step * 0.24, y);
      ctx.fill();
    }
  ctx.globalCompositeOperation = "source-over";
  // ...then tie on leaf scrim: hundreds of little cloth leaves.
  const leaf = ["#556b2f", "#3d4230", "#8b7a55", "#6b7445", "#2a2a1e", "#a39064"];
  for (let i = 0; i < 1100; i++) {
    ctx.fillStyle = leaf[i % leaf.length];
    ctx.beginPath();
    ctx.ellipse(rand() * size, rand() * size, size * (0.008 + rand() * 0.012), size * (0.004 + rand() * 0.006), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
}

const camoMats = new Map<string, THREE.Material>();
/** The camo wall paint and the see-through camo netting (shared by every mesh). */
function camoMaterial(key: string): THREE.Material {
  const hit = camoMats.get(key);
  if (hit) return hit;
  const net = key === CAMO_NET;
  let mat: THREE.Material;
  if (typeof document === "undefined") {
    mat = new THREE.MeshStandardMaterial({ color: "#6b7445", roughness: 0.9 });
  } else {
    const map = canvasTexture(256, 256, (ctx) => drawCamo(ctx, 256, net));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    // The kit maps UVs in meters: one camo picture covers 6 m of wall.
    map.repeat.set(net ? 1 / 4 : 1 / 6, net ? 1 / 4 : 1 / 6);
    mat = new THREE.MeshStandardMaterial({
      map,
      roughness: 0.92,
      side: net ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: net ? 0.4 : 0,
    });
  }
  camoMats.set(key, mat);
  return mat;
}
let mudWall: THREE.Material | null = null;
/** Muddy's walls: cream stucco flung with mud, drips running down. */
function mudWallMaterial(): THREE.Material {
  if (mudWall) return mudWall;
  if (typeof document === "undefined") {
    mudWall = new THREE.MeshStandardMaterial({ color: "#d8c7a6", roughness: 0.9 });
    return mudWall;
  }
  const map = canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = "#e3d1ad";
    ctx.fillRect(0, 0, 512, 512);
    // Heavier mud low on the wall, where the tires throw it.
    const g = ctx.createLinearGradient(0, 300, 0, 512);
    g.addColorStop(0, "rgba(90,58,32,0)");
    g.addColorStop(1, "rgba(90,58,32,0.85)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 300, 512, 212);
    splatter(ctx, 512, 512, 120, 21);
  });
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(1 / 6, 1 / 6);
  mudWall = new THREE.MeshStandardMaterial({ map, roughness: 0.88 });
  return mudWall;
}
const partMaterial = (key: string) =>
  key.startsWith("camo|")
    ? camoMaterial(key)
    : key.startsWith("mud|")
      ? mudWallMaterial()
      : materialFor(key);

function Sign({
  map,
  size,
  position,
  rotation = [0, 0, 0],
  round = false,
  glow = 0,
}: {
  map: THREE.Texture;
  size: [number, number];
  position: [number, number, number];
  rotation?: [number, number, number];
  round?: boolean;
  glow?: number;
}) {
  return (
    <mesh position={position} rotation={rotation}>
      {round ? <circleGeometry args={[size[0] / 2, 48]} /> : <planeGeometry args={size} />}
      <meshStandardMaterial
        map={map}
        emissiveMap={map}
        emissive="#ffffff"
        emissiveIntensity={0.15 + glow}
        roughness={0.6}
        side={round ? THREE.DoubleSide : THREE.FrontSide}
      />
    </mesh>
  );
}

/** How high a site's lot sits: fixed, or the ground there (the army pad). */
export function siteGround(site: BuckysSite): number {
  return site.ground ?? heightAt(site.x, site.z);
}

// ---------------------------------------------------------------------------
// THE BUILDING
// ---------------------------------------------------------------------------

/**
 * One whole Bucky's: lot, store, gas canopy and pumps, EV chargers, signs
 * and walls. Give it a site from lib/buckys.ts (BUCKYS_SITE on the road,
 * ARMY_BUCKYS_SITE inside the army base). The fill-ups at every site run in
 * one shared <BuckysPumps/>, mounted once in World.tsx.
 */
/**
 * Draws its children only while the camera is within `within` meters of
 * the site (with a little slack so it never flickers at the edge).
 */
function NearOnly({ at, within, children }: { at: { x: number; z: number }; within: number; children: React.ReactNode }) {
  const [near, setNear] = useState(true);
  const wait = useRef(0);
  useFrame(({ camera }, dt) => {
    wait.current -= dt;
    if (wait.current > 0) return;
    wait.current = 0.5;
    const d = Math.hypot(camera.position.x - at.x, camera.position.z - at.z);
    const next = d < (near ? within + 20 : within);
    if (next !== near) setNear(next);
  });
  return near ? <>{children}</> : null;
}

export function BuckysStation({ site = BUCKYS_SITE, timeOfDay }: { site?: BuckysSite; timeOfDay: number }) {
  const parts = stationPartsFor(site);
  const ground = useMemo(() => siteGround(site), [site]);
  const signs = useSignTextures(site.theme);
  const night = nightFactor(timeOfDay);
  const L = site.layout,
    S = L.store,
    G = L.gas;
  const fit = fittingsFor(L);
  const back = S.z - S.depth / 2,
    front = S.z + S.depth / 2,
    hw = S.width / 2,
    h = S.height;
  const sx = S.width / 34,
    sz = S.depth / 20,
    sy = h / 7.5;
  const tw = 9 * Math.max(sx, 0.75);
  const wordW = Math.min(12, hw - tw / 2 - 1),
    wordX = tw / 2 + (hw - tw / 2) / 2;
  const sign = L.sign;
  const signY = sign.height - sign.radius;
  const canopyCX = (G.minX + G.maxX) / 2;
  const islandZ = (L.pumpZ[0] + L.pumpZ[1]) / 2;
  const evX = (L.ev.minX + L.ev.maxX) / 2,
    evMid = (L.ev.minZ + L.ev.maxZ) / 2;
  return (
    <RigidBody
      type="fixed"
      colliders={false}
      position={[site.x, ground, site.z]}
      rotation={[0, site.yaw, 0]}
      name={site.id}
    >
      <group name={`${site.id}-travel-center`}>
        {parts.map(({ key, geometry }) => (
          <mesh
            key={key}
            geometry={geometry}
            material={partMaterial(key)}
            castShadow={!key.startsWith("glass")}
            receiveShadow
          />
        ))}
        {/* The signs, pump and charger lights and ceiling panels are only
            drawn within 150 m (NearOnly): far off, the merged building is
            all that shows, a few draw calls instead of sixty. */}
        <NearOnly at={site} within={150}>
        {signs && (
          <>
            {/* The big round sign on the pole by the road, both faces. */}
            <Sign map={signs.logo} size={[sign.radius * 2, sign.radius * 2]} position={[sign.x, signY, sign.z + 0.32]} round glow={night * 0.8} />
            <Sign map={signs.logo} size={[sign.radius * 2, sign.radius * 2]} position={[sign.x, signY, sign.z - 0.32]} rotation={[0, Math.PI, 0]} round glow={night * 0.8} />
            <mesh position={[sign.x, signY, sign.z]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[sign.radius + 0.1, sign.radius + 0.1, 0.6, 48]} />
              <meshStandardMaterial color={site.theme === "army" ? "#2f3324" : "#111111"} roughness={0.5} />
            </mesh>
            <Sign map={signs.prices} size={[5, 2.8]} position={[sign.x, sign.height - sign.radius * 2 - 3.3, sign.z + 0.21]} glow={night * 0.6} />
            <Sign map={signs.prices} size={[5, 2.8]} position={[sign.x, sign.height - sign.radius * 2 - 3.3, sign.z - 0.21]} rotation={[0, Math.PI, 0]} glow={night * 0.6} />
            {/* The logo up on the entry tower, and the name along the parapet. */}
            <Sign map={signs.logo} size={[6.4 * Math.max(sx, 0.75), 6.4 * Math.max(sx, 0.75)]} position={[0, 7.0 * sy, front + 1.02]} round glow={night * 0.6} />
            <Sign map={signs.word} size={[wordW, wordW * 0.1875]} position={[-wordX, h - 1.3, front + 0.21]} glow={night * 0.5} />
            <Sign map={signs.word} size={[wordW, wordW * 0.1875]} position={[wordX, h - 1.3, front + 0.21]} glow={night * 0.5} />
            {/* The gas canopy fascia says the name on every side you drive in from. */}
            <Sign map={signs.word} size={[9, 1.69 * 0.55]} position={[canopyCX, G.height + 0.55, G.maxZ + 0.16]} glow={night * 0.5} />
            <Sign map={signs.word} size={[9, 1.69 * 0.55]} position={[G.maxX + 0.16, G.height + 0.55, (G.minZ + G.maxZ) / 2]} rotation={[0, Math.PI / 2, 0]} glow={night * 0.5} />
            {/* EV signs on the front edge of each charger shade. */}
            {L.chargerRows.map((rowZ) => {
              const facing = rowZ < evMid ? 1 : -1;
              return <Sign key={rowZ} map={signs.ev} size={[6, 1.5]} position={[evX, 4.75, rowZ + facing * 2.4 + 3.3]} glow={night * 0.5} />;
            })}
          </>
        )}
        {/* Bright lights under the gas canopy, in rows over the lanes. */}
        {L.pumpIslandX.map((ix) =>
          [-1, 1].map((s) => (
            <mesh key={`${ix}:${s}`} position={[ix + s * 1.9, G.height - 0.14, islandZ]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[1.2, L.island.length + 3]} />
              <meshStandardMaterial color="#ffffff" emissive="#fff6e0" emissiveIntensity={0.6 + night * 1.6} side={THREE.DoubleSide} />
            </mesh>
          )),
        )}
        {/* Glow strips on each charger, like real ones. */}
        {L.chargers.map((c, i) => (
          <mesh key={i} position={[c.x, 1.78, c.z + c.facing * 0.165]} rotation={[0, c.facing > 0 ? 0 : Math.PI, 0]}>
            <planeGeometry args={[0.3, 0.05]} />
            <meshStandardMaterial color="#5cff9a" emissive="#37f08a" emissiveIntensity={1.4} />
          </mesh>
        ))}
        {/* Ceiling light panels inside, so the aisles are bright. */}
        {[-10, 0, 10].map((x) =>
          [-5, 3].map((z) => (
            <mesh key={`${x}:${z}`} position={[x * sx, h - 0.68, S.z + z * sz]} rotation={[Math.PI / 2, 0, 0]}>
              <planeGeometry args={[6 * sx, 1.2]} />
              <meshStandardMaterial color="#ffffff" emissive="#fffaf0" emissiveIntensity={1.2} side={THREE.DoubleSide} />
            </mesh>
          )),
        )}
        {/* No real lamps: adding or removing a light recompiles every
            material in the world, which stalls the GPU. Glowing panels only. */}
        </NearOnly>
      </group>

      {/* Walls: the doors stay open so you can walk (or drive a bike) in. */}
      <CuboidCollider args={[hw, h / 2, 0.25]} position={[0, h / 2, back]} />
      <CuboidCollider args={[0.25, h / 2, S.depth / 2]} position={[-hw, h / 2, S.z]} />
      <CuboidCollider args={[0.25, h / 2, S.depth / 2]} position={[hw, h / 2, S.z]} />
      {[-1, 1].map((s) => {
        const len = hw - S.doorWidth / 2;
        return (
          <CuboidCollider key={s} args={[len / 2, h / 2, 0.25]} position={[s * (S.doorWidth / 2 + len / 2), h / 2, front]} />
        );
      })}
      <CuboidCollider args={[S.doorWidth / 2, (h - 3.2) / 2, 0.25]} position={[0, 3.2 + (h - 3.2) / 2, front]} />
      <CuboidCollider args={[hw, 0.2, S.depth / 2]} position={[0, h + 0.1, S.z]} />
      {/* Shelves, the jerky counter, the brisket island, coolers, tills. */}
      {fit.shelves.map((sh) => (
        <CuboidCollider key={sh.x} args={[0.45, 0.95, sh.len / 2]} position={[sh.x, 0.95, sh.z]} />
      ))}
      <CuboidCollider args={[fit.jerky.len / 2, 0.6, 0.5]} position={[fit.jerky.x, 0.6, fit.jerky.z]} />
      <CuboidCollider args={[fit.brisket.len / 2, 0.5, 1.1]} position={[fit.brisket.x, 0.5, fit.brisket.z]} />
      <CuboidCollider args={[0.45, 1.15, fit.coolers.len / 2]} position={[fit.coolers.x, 1.15, fit.coolers.z]} />
      {fit.tills.map((t) => (
        <CuboidCollider key={t.x} args={[1.5, 0.5, 0.45]} position={[t.x, 0.5, t.z]} />
      ))}
      <CuboidCollider args={[1.1, 0.6, 1.1]} position={[fit.plush.x, 0.6, fit.plush.z]} />
      {/* Beaver statue, sign pole, canopy columns, pumps and chargers. */}
      <CuboidCollider args={[1.1, 1.8, 1.1]} position={[L.statue.x, 1.8, L.statue.z]} />
      <CuboidCollider args={[1.8, sign.height / 2, 0.8]} position={[sign.x, sign.height / 2, sign.z]} />
      {L.pumpIslandX.map((ix) => (
        <group key={ix}>
          <CuboidCollider args={[0.25, G.height / 2, 0.25]} position={[ix, G.height / 2, islandZ]} />
          {L.pumpZ.map((pz) => (
            <CuboidCollider key={pz} args={[0.35, 1.1, 0.6]} position={[ix, 1.1, pz]} />
          ))}
        </group>
      ))}
      {L.chargers.map((c, i) => (
        <CuboidCollider key={i} args={[0.24, 0.95, 0.2]} position={[c.x, 0.95, c.z]} />
      ))}
      {/* The canopy roofs block the camera like any other roof. */}
      <CuboidCollider args={[(G.maxX - G.minX) / 2, 0.3, (G.maxZ - G.minZ) / 2]} position={[canopyCX, G.height + 0.3, (G.minZ + G.maxZ) / 2]} />
      {site.theme === "army" && <ArmyWallColliders L={L} />}
    </RigidBody>
  );
}

/** The sandbag walls and jersey barriers are solid (see fortify()). */
function ArmyWallColliders({ L }: { L: BuckysLayout }) {
  const { x: hx, z: hz } = L.half;
  const sideLen = hz - 2 + hz + 1.8;
  return (
    <>
      <CuboidCollider args={[hx - 0.6, 0.45, 0.3]} position={[0, 0.45, -hz - 1.8]} />
      {[-1, 1].map((s) => (
        <CuboidCollider key={s} args={[0.3, 0.45, sideLen / 2]} position={[s * (hx + 0.4), 0.45, (-hz - 1.8 + hz - 2) / 2]} />
      ))}
      {[-9, -5.8, 5.8, 9, -(hx - 1.8), hx - 1.8].map((x) => (
        <CuboidCollider key={x} args={[1.5, 0.5, 0.35]} position={[x, 0.5, hz - 0.8]} />
      ))}
    </>
  );
}

/** The classic Bucky's on the northwest road. */
export function Buckys({ timeOfDay }: { timeOfDay: number }) {
  return <BuckysStation site={BUCKYS_SITE} timeOfDay={timeOfDay} />;
}

/** The camo Bucky's on the army base lot (lib/armyBase.ts ARMY_BUCKYS). */
/** The little roadside Bucky's (Mini) stations (lib/buckys.ts MINI_BUCKYS_SITES). */
export function MiniBuckys({ timeOfDay }: { timeOfDay: number }) {
  return (
    <>
      {MINI_BUCKYS_SITES.map((site) => (
        <BuckysStation key={site.id} site={site} timeOfDay={timeOfDay} />
      ))}
    </>
  );
}

export function ArmyBuckys({ timeOfDay }: { timeOfDay: number }) {
  return <BuckysStation site={ARMY_BUCKYS_SITE} timeOfDay={timeOfDay} />;
}

/** Muddy's at Mudfest Row (lib/buckys.ts MUDDYS_SITE). */
export function Muddys({ timeOfDay }: { timeOfDay: number }) {
  return <BuckysStation site={MUDDYS_SITE} timeOfDay={timeOfDay} />;
}

// ---------------------------------------------------------------------------
// FILLING UP
// ---------------------------------------------------------------------------

type Filling = {
  rideId: string;
  type: string;
  stop: FuelStop;
  level: number;
  /** Where the hose leaves the pump, and where it plugs into the ride (world). */
  from: THREE.Vector3;
  to: THREE.Vector3;
  shownAt: number;
};

/** The pump nozzle (or charger plug) nearest a ride, in world meters. */
function nozzleFor(stop: FuelStop, ride: { x: number; z: number }) {
  if (stop === "depot") {
    // The airport, army base and Marina: you hold the fuel hose yourself.
    const me = useAdventureSession.getState().playerSnapshot;
    const ground = Math.max(0, heightAt(me.x, me.z));
    return { x: me.x, z: me.z, y: ground + 1.1, ground };
  }
  const site = buckysSiteAt(ride.x, ride.z, 4) ?? BUCKYS_SITE;
  const L = site.layout;
  const ground = siteGround(site);
  const lot = worldToLot(ride.x, ride.z, site);
  let best = { x: 0, z: 0, d: Infinity };
  if (stop === "pump") {
    for (const ix of L.pumpIslandX)
      for (const pz of L.pumpZ)
        for (const s of [-1, 1]) {
          const x = ix + s * 0.42,
            z = pz + 0.48;
          const d = Math.hypot(lot.x - x, lot.z - z);
          if (d < best.d) best = { x, z, d };
        }
    return { ...lotToWorld(best.x, best.z, site), y: ground + 1.6, ground };
  }
  for (const c of L.chargers) {
    const z = c.z + c.facing * 0.2;
    const d = Math.hypot(lot.x - c.x, lot.z - z);
    if (d < best.d) best = { x: c.x, z, d };
  }
  return { ...lotToWorld(best.x, best.z, site), y: ground + 1.5, ground };
}

/** The hose (or charge cable) stretched from the pump to the ride. */
function Hose({
  from,
  to,
  electric,
}: {
  from: THREE.Vector3;
  to: THREE.Vector3;
  electric: boolean;
}) {
  const geometry = useMemo(() => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y = Math.min(from.y, to.y) - 0.45;
    const curve = new THREE.CatmullRomCurve3([from, mid, to]);
    return new THREE.TubeGeometry(curve, 24, electric ? 0.05 : 0.045, 8, false);
  }, [from, to, electric]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <group name="fuel-hose">
      <mesh geometry={geometry} castShadow>
        <meshStandardMaterial color={electric ? "#1c1f22" : "#111214"} roughness={0.6} />
      </mesh>
      <mesh position={to}>
        <boxGeometry args={[0.14, 0.14, 0.24]} />
        <meshStandardMaterial
          color={electric ? "#2f9e57" : "#2b2b2b"}
          emissive={electric ? "#37f08a" : "#000000"}
          emissiveIntensity={electric ? 0.8 : 0}
        />
      </mesh>
    </group>
  );
}

/**
 * Runs a fill-up or a charge after the kid taps Fuel (or Charge) beside a
 * ride parked at a Bucky's pump or charger (the "buckys:fill" action from
 * AdventureRuntime). Hank's rule: get out of the car first. The price is
 * flat ($200 gas, $300 charge), paid when the pump starts; the hose runs to
 * the ride and the gauge climbs to full in a few seconds.
 */
export function BuckysPumps() {
  const seen = useRef(0);
  const filling = useRef<Filling | null>(null);
  const [hose, setHose] = useState<Filling | null>(null);
  const nagged = useRef(false);
  useFrame((_, dt) => {
    const s = useAdventureSession.getState(),
      store = useFourWheeler3dStore.getState();
    const action = s.action;
    if (action && action.id !== seen.current) {
      seen.current = action.id;
      if (action.name === "buckys:fill" && !filling.current) {
        const f = startFill(action.payload ?? "");
        filling.current = f;
        setHose(f);
      }
    }
    // Parked at a pump in a ride: remind the kid how Hank's pumps work.
    const p = s.playerSnapshot;
    // (Only at Bucky's: a whole airport or army base is a depot, and stopping
    // there is not asking for gas.)
    const stop = store.mode === "vehicle" ? fuelStopAt(p.x, p.z) : null;
    const at = stop === "depot" ? null : stop;
    if (at && Math.abs(p.speed) < 1 && !nagged.current) {
      nagged.current = true;
      // Any electric ride (every Tesla) is pointed to the chargers.
      const a = store.progress.adventure;
      store.setHint(parkedAtStopHint(at, (a.activeVehicleId && a.fleet[a.activeVehicleId]?.type) || ""));
    }
    if (!at && store.mode === "vehicle") nagged.current = false;

    const f = filling.current;
    if (!f) return;
    // A long frame (a hitch, a tab switch) must not skip the whole fill.
    f.level = fillStep(f.level, Math.min(dt, 0.1));
    f.shownAt -= dt;
    const electric = fuelKindFor(f.type) === "electric";
    if (f.level < FULL && f.shownAt <= 0) {
      f.shownAt = 0.25;
      store.setHint(
        `${electric ? "⚡ Charging" : "⛽ Fueling"}... ${Math.round(f.level)}%`,
      );
    }
    if (f.level < FULL) return;
    filling.current = null;
    setHose(null);
    setRideFuel(f.rideId, FULL);
    store.setHint(
      electric
        ? "All charged up! ⚡ Hop in and go!"
        : "All full! ⛽ Hop in and go!",
    );
  });
  return hose ? (
    <Hose
      from={hose.from}
      to={hose.to}
      electric={fuelKindFor(hose.type) === "electric"}
    />
  ) : null;
}

/** Write a ride's fuel level into the save. */
function setRideFuel(rideId: string, level: number) {
  useFourWheeler3dStore.getState().updateProgress((p) => {
    const v = Object.hasOwn(p.adventure.fleet, rideId)
      ? p.adventure.fleet[rideId]
      : undefined;
    if (!v) return p;
    return {
      ...p,
      adventure: {
        ...p.adventure,
        fleet: { ...p.adventure.fleet, [rideId]: { ...v, fuel: level } },
      },
    };
  });
}

/** Start a fill-up from a "buckys:fill" payload ("pump:<id>", "charger:<id>" or "depot:<id>"). */
export function startFill(payload: string): Filling | null {
  const store = useFourWheeler3dStore.getState();
  const split = payload.indexOf(":");
  const stop = payload.slice(0, split) as FuelStop,
    rideId = payload.slice(split + 1);
  const ride = Object.hasOwn(store.progress.adventure.fleet, rideId)
    ? store.progress.adventure.fleet[rideId]
    : undefined;
  if (!ride || (stop !== "pump" && stop !== "charger" && stop !== "depot")) return null;
  const level = fuelLevel(ride);
  const blocked = fuelBlocker(
    store.mode,
    ride.type,
    stop,
    level,
    store.progress.money,
  );
  if (blocked) {
    store.setHint(blocked);
    return null;
  }
  const price = fillPrice(ride.type);
  store.updateProgress((p) => ({ ...p, money: Math.max(0, p.money - price) }));
  sounds.setEnabled(store.progress.settings.soundEnabled);
  const seconds = ((FULL - level) / FULL) * FILL_SECONDS;
  sounds.playFilling(
    Math.max(0.6, seconds),
    fuelKindFor(ride.type) === "electric",
  );
  const n = nozzleFor(stop, ride.position);
  const from = new THREE.Vector3(n.x, n.y, n.z);
  // Plug into the side of the ride facing the pump, at about door height.
  const side = new THREE.Vector3(
    n.x - ride.position.x,
    0,
    n.z - ride.position.z,
  ).normalize();
  const to = new THREE.Vector3(
    ride.position.x + side.x * 0.9,
    n.ground + 0.9,
    ride.position.z + side.z * 0.9,
  );
  return { rideId, type: ride.type, stop, level, from, to, shownAt: 0 };
}
