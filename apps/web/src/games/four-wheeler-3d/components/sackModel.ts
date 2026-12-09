"use client";

/**
 * Real feed-store sacks and the wooden pallet they come on.
 *
 * A sack is a box that has been squashed into a pillow: soft and rounded,
 * a little wider at the closed bottom end, pinched flat at the stitched top
 * seam with a folded flap, and a few wrinkles. The top face carries a printed
 * label drawn on a canvas (grass picture, corn cob, crop seed, fertilizer,
 * lime), over a woven-poly or paper texture.
 *
 * Geometry and materials are cached, so twenty sacks cost a handful of
 * buffers and textures.
 */

import * as THREE from "three";

import type { SackLook } from "../lib/carry";

const geometryCache = new Map<string, THREE.BufferGeometry>();

/**
 * A sack lying flat: length along X (seam at +X), thickness along Y, width
 * along Z, centered on the origin and filling the w x h x d box.
 */
export function sackGeometry(w: number, h: number, d: number) {
  const key = `${w}|${h}|${d}`;
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const g = new THREE.BoxGeometry(w, h, d, 14, 3, 10);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / (w / 2), // -1 closed bottom end .. +1 seam
      v = p.getY(i) / (h / 2), // -1 underside .. +1 top
      t = p.getZ(i) / (d / 2); // -1 .. +1 across
    const pinch = smooth(0.5, 1, u);
    // Pillow: full in the middle, thin at the edges, flat at the seam.
    const edge = 1 - 0.7 * Math.abs(t) ** 2.5;
    const end = 1 - 0.55 * Math.abs(Math.min(0, u)) ** 4;
    const puff = edge * end * (1 - 0.88 * pinch);
    // The underside sits flatter on the ground than the top bulges.
    let y = p.getY(i) * puff * (v < 0 ? 0.75 : 1);
    // Settled filling slumps toward the bottom end and the middle.
    if (v > 0)
      y +=
        h *
        (0.05 * Math.sin(11 * u + 2.1 * t) * Math.sin(6.5 * t + 1.3) -
          0.06 * pinch);
    // Wider at the bottom end, narrower at the pinched seam, sides bulge.
    const across =
      (1 + 0.07 * Math.max(0, -u) - 0.14 * pinch) * (1 + 0.05 * (1 - v * v));
    // Corners pull in a little, the way a filled bag rounds off.
    const along = 1 - 0.06 * t * t;
    p.setXYZ(i, p.getX(i) * along, y - h * 0.08, p.getZ(i) * across);
  }
  g.computeVertexNormals();
  geometryCache.set(key, g);
  return g;
}

function smooth(a: number, b: number, x: number) {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** One canvas, or null where there is no 2D canvas (tests). */
function canvas(width: number, height: number) {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  const ctx = c.getContext("2d");
  return ctx ? { c, ctx } : null;
}

/** Woven poly (a fine crosshatch) or kraft paper (soft speckles). */
function paintFabric(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  look: SackLook,
) {
  ctx.fillStyle = look.sack;
  ctx.fillRect(0, 0, width, height);
  if (look.woven) {
    ctx.globalAlpha = 0.09;
    ctx.strokeStyle = "#000";
    ctx.lineWidth = 1;
    for (let x = 0; x < width; x += 3) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.06;
    for (let y = 0; y < height; y += 3) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 900; i++) {
      ctx.globalAlpha = 0.05 + rand() * 0.06;
      ctx.fillStyle = rand() > 0.5 ? "#000" : "#fff";
      ctx.fillRect(rand() * width, rand() * height, 2, 2);
    }
  }
  // A few soft creases.
  ctx.globalAlpha = 0.08;
  ctx.strokeStyle = "#000";
  ctx.lineWidth = 2;
  for (const [x0, y0, x1, y1] of [
    [0.1, 0.2, 0.35, 0.3],
    [0.62, 0.75, 0.9, 0.62],
    [0.2, 0.85, 0.45, 0.8],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x0 * width, y0 * height);
    ctx.quadraticCurveTo(
      ((x0 + x1) / 2) * width,
      ((y0 + y1) / 2 + 0.05) * height,
      x1 * width,
      y1 * height,
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function paintPicture(
  ctx: CanvasRenderingContext2D,
  look: SackLook,
  cx: number,
  cy: number,
  r: number,
) {
  ctx.save();
  ctx.fillStyle = "#ffffffd0";
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  switch (look.picture) {
    case "grass":
      ctx.strokeStyle = "#2f7a2a";
      ctx.lineWidth = 4;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * r * 0.18, cy + r * 0.6);
        ctx.quadraticCurveTo(
          cx + i * r * 0.22,
          cy - r * 0.1,
          cx + i * r * 0.3 + (i % 2 ? 6 : -6),
          cy - r * 0.62 + Math.abs(i) * 5,
        );
        ctx.stroke();
      }
      break;
    case "corn":
      ctx.fillStyle = "#5c9a35";
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.25, cy + r * 0.1, r * 0.2, r * 0.62, -0.5, 0, Math.PI * 2);
      ctx.ellipse(cx + r * 0.25, cy + r * 0.1, r * 0.2, r * 0.62, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2c230";
      ctx.beginPath();
      ctx.ellipse(cx, cy - r * 0.05, r * 0.26, r * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#d89a12";
      for (let y = -4; y <= 4; y++)
        for (let x = -1; x <= 1; x++)
          ctx.fillRect(cx + x * r * 0.13 - 2, cy + y * r * 0.13 - 2, 4, 4);
      break;
    case "seed":
      ctx.fillStyle = look.label;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * r * 0.45, cy + Math.sin(a) * r * 0.45, r * 0.12, r * 0.2, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#4f8a3a";
      ctx.beginPath();
      ctx.ellipse(cx, cy, r * 0.14, r * 0.3, 0.4, 0, Math.PI * 2);
      ctx.fill();
      break;
    case "fertilizer":
      ctx.fillStyle = "#2f63a8";
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.7);
      ctx.quadraticCurveTo(cx + r * 0.55, cy + r * 0.1, cx, cy + r * 0.55);
      ctx.quadraticCurveTo(cx - r * 0.55, cy + r * 0.1, cx, cy - r * 0.7);
      ctx.fill();
      break;
    case "lime":
      ctx.fillStyle = "#b9bbbd";
      for (let i = 0; i < 26; i++) {
        const a = i * 2.4,
          d = (i / 26) * r * 0.7;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
  }
  ctx.restore();
}

const materialCache = new Map<string, THREE.Material[]>();

/**
 * The six materials for a sack box: the printed top, plain fabric for the
 * rest. Order follows BoxGeometry's groups: +X, -X, +Y, -Y, +Z, -Z.
 */
export function sackMaterials(look: SackLook): THREE.Material[] {
  const key = JSON.stringify(look);
  const cached = materialCache.get(key);
  if (cached) return cached;
  const fabric = canvas(128, 128);
  const label = canvas(512, 320);
  let plain: THREE.Material;
  let top: THREE.Material;
  if (!fabric || !label) {
    plain = new THREE.MeshStandardMaterial({ color: look.sack, roughness: 0.95 });
    top = new THREE.MeshStandardMaterial({ color: look.label, roughness: 0.9 });
  } else {
    paintFabric(fabric.ctx, 128, 128, look);
    const fabricTexture = new THREE.CanvasTexture(fabric.c);
    fabricTexture.colorSpace = THREE.SRGBColorSpace;
    plain = new THREE.MeshStandardMaterial({
      map: fabricTexture,
      roughness: look.woven ? 0.8 : 0.95,
    });
    // The printed front: fabric all over, a colored panel, a picture, a name.
    const { ctx } = label;
    paintFabric(ctx, 512, 320, look);
    ctx.fillStyle = look.label;
    ctx.beginPath();
    ctx.roundRect(70, 34, 340, 252, 26);
    ctx.fill();
    paintPicture(ctx, look, 175, 150, 78);
    ctx.fillStyle = look.ink;
    ctx.font = "bold 40px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const [first, ...rest] = look.title.split(" ");
    ctx.fillText(first, 320, rest.length ? 118 : 150);
    if (rest.length) ctx.fillText(rest.join(" "), 320, 168);
    ctx.font = "bold 24px Arial, sans-serif";
    ctx.fillText("50 LB", 320, 236);
    // Stitching across the top seam end (the +X end, right of the picture).
    ctx.strokeStyle = "#00000055";
    ctx.setLineDash([8, 6]);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(468, 20);
    ctx.lineTo(468, 300);
    ctx.stroke();
    const labelTexture = new THREE.CanvasTexture(label.c);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    labelTexture.anisotropy = 4;
    top = new THREE.MeshStandardMaterial({
      map: labelTexture,
      roughness: look.woven ? 0.75 : 0.92,
    });
  }
  const list = [plain, plain, top, plain, plain, plain];
  materialCache.set(key, list);
  return list;
}

const palletCache: { wood?: THREE.MeshStandardMaterial; dark?: THREE.MeshStandardMaterial } = {};

/** Pallet wood: sun-bleached pine, and a darker weathered board. */
export function palletWood() {
  palletCache.wood ??= new THREE.MeshStandardMaterial({ color: "#c09a6b", roughness: 0.95 });
  palletCache.dark ??= new THREE.MeshStandardMaterial({ color: "#9c7a50", roughness: 1 });
  return { wood: palletCache.wood, dark: palletCache.dark };
}
