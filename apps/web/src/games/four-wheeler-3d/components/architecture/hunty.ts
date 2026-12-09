/**
 * HUNTY'S mascot (our own art, kid-safe and cartoony): Hunty, a camo soldier
 * in a big round helmet, zapping a Robot Army robot with a laser blaster.
 * The robot is a boxy metal bot with glowing visor eyes and an antenna, and
 * it is throwing sparks. No blood, no real guns: a laser zap and sparks.
 *
 * Hank: "the Bucky's at the army should be called Hunty's. And the mascot is
 * an army person shooting at a robot. Like shooting the type of robot that
 * you'll be fighting in the army."
 *
 * Two pieces: drawHunty() paints the logo badge art on a canvas, and
 * huntyStatue() adds the 3D statue to a geometry kit.
 */
import * as THREE from "three";
import type { Kit } from "./kit";

const OLIVE = "#4b5320",
  TAN = "#c2a878",
  DARK = "#2f3324",
  SKIN = "#e8c39e",
  STEEL = "#9aa3ad",
  STEEL_DARK = "#5d6670",
  VISOR = "#39e8ff",
  LASER = "#ff3b3b",
  SPARK = "#ffd21f";

function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2,
      rr = i % 2 ? r * 0.4 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

/** The soldier on the left zapping the robot on the right, centered on (c, c). */
export function drawHunty(ctx: CanvasRenderingContext2D, c: number, u: number) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 6 * u;
  const sx = c - 95 * u,
    rx = c + 105 * u,
    base = c + 85 * u;

  // ---- The robot (behind the laser) ----
  // Legs and feet.
  for (const s of [-1, 1]) {
    ctx.fillStyle = STEEL_DARK;
    ctx.fillRect(rx + s * 22 * u - 9 * u, base - 50 * u, 18 * u, 46 * u);
    ctx.fillRect(rx + s * 22 * u - 16 * u, base - 8 * u, 32 * u, 12 * u);
  }
  // Boxy body with rivets and a chest light.
  ctx.fillStyle = STEEL;
  ctx.fillRect(rx - 48 * u, base - 140 * u, 96 * u, 92 * u);
  ctx.strokeRect(rx - 48 * u, base - 140 * u, 96 * u, 92 * u);
  ctx.fillStyle = STEEL_DARK;
  for (const [px, py] of [[-38, -130], [38, -130], [-38, -58], [38, -58]]) blob(ctx, rx + px * u, base + py * u, 4 * u, 4 * u, STEEL_DARK);
  blob(ctx, rx, base - 95 * u, 14 * u, 14 * u, "#ff8a1f");
  // Arms thrown up in surprise.
  ctx.lineWidth = 14 * u;
  ctx.strokeStyle = STEEL_DARK;
  ctx.beginPath();
  ctx.moveTo(rx - 46 * u, base - 128 * u);
  ctx.lineTo(rx - 70 * u, base - 168 * u);
  ctx.moveTo(rx + 46 * u, base - 128 * u);
  ctx.lineTo(rx + 70 * u, base - 168 * u);
  ctx.stroke();
  for (const s of [-1, 1]) blob(ctx, rx + s * 72 * u, base - 172 * u, 11 * u, 11 * u, STEEL);
  // Head with a glowing visor and an antenna.
  ctx.lineWidth = 6 * u;
  ctx.strokeStyle = "#111111";
  ctx.fillStyle = STEEL;
  ctx.fillRect(rx - 36 * u, base - 196 * u, 72 * u, 54 * u);
  ctx.strokeRect(rx - 36 * u, base - 196 * u, 72 * u, 54 * u);
  ctx.fillStyle = DARK;
  ctx.fillRect(rx - 28 * u, base - 182 * u, 56 * u, 20 * u);
  ctx.shadowColor = VISOR;
  ctx.shadowBlur = 14 * u;
  for (const s of [-1, 1]) blob(ctx, rx + s * 13 * u, base - 172 * u, 8 * u, 6 * u, VISOR);
  ctx.shadowBlur = 0;
  ctx.strokeStyle = STEEL_DARK;
  ctx.beginPath();
  ctx.moveTo(rx, base - 196 * u);
  ctx.lineTo(rx, base - 222 * u);
  ctx.stroke();
  blob(ctx, rx, base - 226 * u, 9 * u, 9 * u, "#ff3b3b");

  // ---- The laser zap and the sparks where it hits ----
  const muzzle = { x: sx + 92 * u, y: base - 112 * u },
    hit = { x: rx - 44 * u, y: base - 104 * u };
  ctx.shadowColor = LASER;
  ctx.shadowBlur = 18 * u;
  ctx.strokeStyle = LASER;
  ctx.lineWidth = 9 * u;
  ctx.beginPath();
  ctx.moveTo(muzzle.x, muzzle.y);
  ctx.lineTo(hit.x, hit.y);
  ctx.stroke();
  ctx.strokeStyle = "#ffe0e0";
  ctx.lineWidth = 3 * u;
  ctx.stroke();
  ctx.shadowColor = SPARK;
  star(ctx, hit.x, hit.y, 30 * u, SPARK);
  star(ctx, hit.x, hit.y, 15 * u, "#ffffff");
  for (const [dx, dy, r] of [[-6, -38, 8], [10, 30, 7], [28, -24, 6], [-20, 26, 5]]) star(ctx, hit.x + dx * u, hit.y + dy * u, r * u, SPARK);
  ctx.shadowBlur = 0;

  // ---- Hunty the soldier ----
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 6 * u;
  // Boots and legs.
  for (const s of [-1, 1]) {
    ctx.fillStyle = OLIVE;
    ctx.fillRect(sx + s * 20 * u - 11 * u, base - 56 * u, 22 * u, 50 * u);
    ctx.fillStyle = "#1d1f1a";
    ctx.fillRect(sx + s * 20 * u - 13 * u, base - 10 * u, 30 * u, 14 * u);
  }
  // Camo jacket: olive with tan and dark patches.
  ctx.fillStyle = OLIVE;
  ctx.beginPath();
  ctx.roundRect(sx - 44 * u, base - 146 * u, 88 * u, 96 * u, 18 * u);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.clip();
  for (const [px, py, r, col] of [[-24, -126, 16, TAN], [18, -92, 18, DARK], [-14, -72, 14, DARK], [26, -134, 12, TAN], [-30, -96, 10, TAN]] as const)
    blob(ctx, sx + px * u, base + py * u, r * u, r * 0.7 * u, col);
  ctx.restore();
  // Head and a big round helmet.
  blob(ctx, sx, base - 172 * u, 34 * u, 32 * u, SKIN);
  ctx.beginPath();
  ctx.ellipse(sx, base - 172 * u, 34 * u, 32 * u, 0, 0, Math.PI * 2);
  ctx.stroke();
  // A happy, determined face looking at the robot.
  blob(ctx, sx + 12 * u, base - 174 * u, 5 * u, 6 * u, "#111111");
  blob(ctx, sx + 28 * u, base - 174 * u, 5 * u, 6 * u, "#111111");
  ctx.lineWidth = 4 * u;
  ctx.beginPath();
  ctx.arc(sx + 18 * u, base - 160 * u, 10 * u, 0.1 * Math.PI, 0.9 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = OLIVE;
  ctx.beginPath();
  ctx.ellipse(sx, base - 186 * u, 46 * u, 34 * u, 0, Math.PI, 0);
  ctx.fill();
  ctx.lineWidth = 6 * u;
  ctx.stroke();
  ctx.fillRect(sx - 50 * u, base - 190 * u, 100 * u, 10 * u);
  blob(ctx, sx - 14 * u, base - 204 * u, 10 * u, 6 * u, TAN);
  blob(ctx, sx + 16 * u, base - 196 * u, 8 * u, 5 * u, DARK);
  // Arms out front holding a chunky laser blaster.
  ctx.strokeStyle = OLIVE;
  ctx.lineWidth = 16 * u;
  ctx.beginPath();
  ctx.moveTo(sx + 30 * u, base - 128 * u);
  ctx.lineTo(sx + 56 * u, base - 112 * u);
  ctx.moveTo(sx - 20 * u, base - 122 * u);
  ctx.lineTo(sx + 30 * u, base - 104 * u);
  ctx.stroke();
  ctx.strokeStyle = "#111111";
  ctx.lineWidth = 5 * u;
  ctx.fillStyle = "#2b6cb0";
  ctx.beginPath();
  ctx.roundRect(sx + 28 * u, base - 124 * u, 62 * u, 22 * u, 8 * u);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#f2f2f2";
  ctx.fillRect(sx + 84 * u, base - 119 * u, 10 * u, 12 * u);
  ctx.fillStyle = "#1d4f86";
  ctx.fillRect(sx + 40 * u, base - 104 * u, 12 * u, 20 * u);
  ctx.restore();
}

/**
 * The 3D statue on a concrete plinth by the front door: Hunty on the left
 * aiming the blaster at the robot on the right, a red laser between them and
 * yellow sparks on the robot. Faces the front of the lot (+z).
 */
/** A cylinder lying along x (the blaster nose, the laser, the chest light). */
function sideways(k: Kit, key: string, r: number, length: number, pos: [number, number, number], segs = 12) {
  k.raw(key, new THREE.CylinderGeometry(r, r, length, segs).rotateZ(Math.PI / 2), pos);
}

export function huntyStatue(k: Kit, x: number, z: number) {
  const olive = `paint|${OLIVE}|0.8`,
    tan = `paint|${TAN}|0.8`,
    dark = `paint|${DARK}|0.8`,
    skin = `paint|${SKIN}|0.7`,
    steel = `paint|${STEEL}|0.35|0.8`,
    steelDark = `paint|${STEEL_DARK}|0.4|0.7`,
    glow = "lamp",
    blaster = "paint|#2b6cb0|0.4|0.2";
  k.box("concrete|#b9b5aa", [4.6, 0.5, 1.8], [x, 0.25, z]);
  const top = 0.5;
  const sx = x - 1.35,
    rx = x + 1.35;

  // ---- Hunty ----
  for (const s of [-1, 1]) {
    k.box(olive, [0.3, 0.9, 0.34], [sx, top + 0.55, z + s * 0.2]);
    k.box("paint|#1d1f1a|0.7", [0.44, 0.18, 0.4], [sx + 0.06, top + 0.09, z + s * 0.2]);
  }
  k.box(olive, [0.5, 0.95, 0.78], [sx, top + 1.45, z]);
  k.raw(tan, new THREE.SphereGeometry(0.16, 10, 8).scale(1, 0.6, 0.3), [sx + 0.06, top + 1.7, z + 0.39]);
  k.raw(dark, new THREE.SphereGeometry(0.18, 10, 8).scale(1, 0.6, 0.3), [sx - 0.05, top + 1.25, z + 0.4]);
  k.raw(tan, new THREE.SphereGeometry(0.14, 10, 8).scale(0.3, 0.6, 1), [sx + 0.25, top + 1.4, z - 0.1]);
  k.raw(skin, new THREE.SphereGeometry(0.3, 18, 14), [sx, top + 2.2, z]);
  for (const s of [-1, 1]) k.raw("paint|#111111|0.4", new THREE.SphereGeometry(0.05, 8, 6), [sx + 0.27, top + 2.25, z + s * 0.1]);
  // The helmet, with a brim.
  k.raw(olive, new THREE.SphereGeometry(0.38, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 0.8, 1), [sx, top + 2.27, z]);
  k.cylinder(dark, 0.42, 0.42, 0.06, [sx, top + 2.27, z], 20);
  // Arms reaching forward (toward the robot, +x) to a chunky blaster.
  for (const s of [-1, 1]) k.box(olive, [0.62, 0.18, 0.18], [sx + 0.38, top + 1.65, z + s * 0.22], { rot: [0, 0, -0.1] });
  k.box(blaster, [0.8, 0.24, 0.24], [sx + 0.95, top + 1.65, z]);
  k.box(blaster, [0.14, 0.3, 0.14], [sx + 0.75, top + 1.45, z]);
  sideways(k, "paint|#f2f2f2|0.3", 0.08, 0.14, [sx + 1.4, top + 1.65, z]);

  // ---- The laser zap and sparks ----
  const from = sx + 1.47,
    to = rx - 0.5;
  sideways(k, glow, 0.05, to - from, [(from + to) / 2, top + 1.65, z], 8);
  for (const [dy, dz, r] of [[0, 0.1, 0.16], [0.25, -0.2, 0.1], [-0.22, 0.25, 0.09], [0.12, 0.35, 0.07]])
    k.raw("paint|#ffd21f|0.3", new THREE.OctahedronGeometry(r), [to + 0.02, top + 1.65 + dy, z + dz]);

  // ---- The Robot Army robot ----
  for (const s of [-1, 1]) {
    k.box(steelDark, [0.26, 0.9, 0.26], [rx, top + 0.55, z + s * 0.24]);
    k.box(steelDark, [0.5, 0.14, 0.38], [rx - 0.04, top + 0.07, z + s * 0.24]);
  }
  k.box(steel, [0.9, 1.0, 1.0], [rx, top + 1.5, z]);
  sideways(k, "paint|#ff8a1f|0.4", 0.12, 0.06, [rx - 0.46, top + 1.55, z], 14);
  // Arms thrown up in surprise.
  for (const s of [-1, 1]) {
    k.box(steelDark, [0.16, 0.8, 0.16], [rx, top + 2.25, z + s * 0.62], { rot: [s * 0.45, 0, 0] });
    k.raw(steel, new THREE.SphereGeometry(0.13, 10, 8), [rx, top + 2.62, z + s * 0.8]);
  }
  k.box(steel, [0.7, 0.56, 0.7], [rx, top + 2.3, z]);
  // The glowing visor faces Hunty.
  k.box(dark, [0.04, 0.2, 0.56], [rx - 0.36, top + 2.34, z]);
  for (const s of [-1, 1]) k.box(glow, [0.05, 0.1, 0.14], [rx - 0.38, top + 2.34, z + s * 0.14]);
  k.cylinder(steelDark, 0.03, 0.03, 0.4, [rx, top + 2.78, z], 8);
  k.raw("paint|#ff3b3b|0.4", new THREE.SphereGeometry(0.08, 10, 8), [rx, top + 3.0, z]);
}
