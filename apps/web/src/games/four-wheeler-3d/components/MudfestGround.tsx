"use client";
/**
 * Mudfest's churned-up ground: "a bunch of land, and it's all just muddy."
 *
 * A thin sheet laid over the terrain across the whole park (following
 * heightAt, so it hugs every bump and the hill), painted with a wet clay
 * texture: dark puddled hollows, lighter dried crust, and tire ruts going
 * every which way. It fades out with a ragged edge at the park boundary and
 * leaves the gravel campground and the entrance pad clean. Visual only: the
 * driving side of "it's all mud" is lib/mudfest.ts mudfestMuddy().
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { heightAt } from "../lib/terrain";
import { MUDFEST_CENTER, MUDFEST_HALF, MUDFEST_PADS } from "../lib/mudfest";

/** Grid spacing, meters. */
const STEP = 2;
/** How far the texture repeats, meters per tile. */
const TILE = 14;

/** A tiny deterministic noise for the ragged edge. */
function hashNoise(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function valueNoise(x: number, z: number): number {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz;
  const u = fx * fx * (3 - 2 * fx),
    v = fz * fz * (3 - 2 * fz);
  const a = hashNoise(ix, iz),
    b = hashNoise(ix + 1, iz),
    c = hashNoise(ix, iz + 1),
    d = hashNoise(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Wet clay, painted once on a canvas. */
function mudTexture(): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  g.fillStyle = "#4f3722";
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // Blotches: dried crust and wet dark patches.
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size,
      y = rnd() * size,
      r = 8 + rnd() * 46,
      wet = rnd() < 0.5;
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, wet ? "rgba(38,24,13,0.55)" : "rgba(122,94,64,0.35)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    for (const ox of [-size, 0, size])
      for (const oy of [-size, 0, size]) {
        g.save();
        g.translate(ox, oy);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
  }
  // Tire ruts: pairs of curving dark grooves with a light lip.
  g.lineCap = "round";
  for (let i = 0; i < 9; i++) {
    const x0 = rnd() * size,
      y0 = rnd() * size,
      a = rnd() * Math.PI * 2,
      bend = (rnd() - 0.5) * 0.8,
      len = 160 + rnd() * 300;
    for (const side of [-1, 1]) {
      const off = side * 16;
      for (const [w, col] of [
        [9, "rgba(150,118,84,0.25)"],
        [6, "rgba(28,17,9,0.36)"],
      ] as const) {
        g.strokeStyle = col;
        g.lineWidth = w;
        for (const ox of [-size, 0, size])
          for (const oy of [-size, 0, size]) {
            g.beginPath();
            const sx = x0 + ox + Math.cos(a + Math.PI / 2) * off,
              sy = y0 + oy + Math.sin(a + Math.PI / 2) * off;
            g.moveTo(sx, sy);
            g.quadraticCurveTo(
              sx + Math.cos(a + bend) * len * 0.5,
              sy + Math.sin(a + bend) * len * 0.5,
              sx + Math.cos(a + bend * 2) * len,
              sy + Math.sin(a + bend * 2) * len,
            );
            g.stroke();
          }
      }
      // Tread marks across the rut.
      g.strokeStyle = "rgba(25,15,8,0.35)";
      g.lineWidth = 2;
      for (let t = 0; t < len; t += 7) {
        const cx = x0 + Math.cos(a + Math.PI / 2) * off + Math.cos(a + bend * (t / len) * 2) * t,
          cy = y0 + Math.sin(a + Math.PI / 2) * off + Math.sin(a + bend * (t / len) * 2) * t;
        g.beginPath();
        g.moveTo(cx - Math.cos(a + Math.PI / 2) * 4, cy - Math.sin(a + Math.PI / 2) * 4);
        g.lineTo(cx + Math.cos(a + Math.PI / 2) * 4, cy + Math.sin(a + Math.PI / 2) * 4);
        g.stroke();
      }
    }
  }
  // Fine grit.
  const img = g.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * 18;
    img.data[i] += n;
    img.data[i + 1] += n * 0.85;
    img.data[i + 2] += n * 0.7;
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** How much mud covers a point: 1 inside, a ragged fade at the edge, 0 on pads. */
function cover(x: number, z: number): number {
  const edge =
    MUDFEST_HALF -
    Math.max(Math.abs(x - MUDFEST_CENTER.x), Math.abs(z - MUDFEST_CENTER.z));
  const ragged = edge + (valueNoise(x / 9, z / 9) - 0.5) * 16;
  let c = Math.min(1, Math.max(0, ragged / 14));
  for (const p of Object.values(MUDFEST_PADS)) {
    const inside = p.half - Math.max(Math.abs(x - p.x), Math.abs(z - p.z));
    c = Math.min(c, Math.min(1, Math.max(0, (-inside + 1) / 5)));
  }
  // Some ground is only splashed: a patchy mix, not one flat brown.
  return c * (0.75 + 0.25 * valueNoise(x / 23 + 7, z / 23 - 3));
}

export function MudfestGround() {
  const geometry = useMemo(() => {
    const n = Math.round((MUDFEST_HALF * 2 + 20) / STEP) + 1;
    const x0 = MUDFEST_CENTER.x - MUDFEST_HALF - 10,
      z0 = MUDFEST_CENTER.z - MUDFEST_HALF - 10;
    const positions = new Float32Array(n * n * 3),
      uvs = new Float32Array(n * n * 2),
      colors = new Float32Array(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * n + i,
          x = x0 + i * STEP,
          z = z0 + j * STEP;
        positions[k * 3] = x - MUDFEST_CENTER.x;
        positions[k * 3 + 1] = heightAt(x, z) + 0.05;
        positions[k * 3 + 2] = z - MUDFEST_CENTER.z;
        uvs[k * 2] = x / TILE;
        uvs[k * 2 + 1] = z / TILE;
        // Wetter (darker) in hollows of the noise, white = no tint.
        const shade = 0.82 + 0.18 * valueNoise(x / 31, z / 31);
        colors[k * 4] = shade;
        colors[k * 4 + 1] = shade;
        colors[k * 4 + 2] = shade;
        colors[k * 4 + 3] = cover(x, z);
      }
    const index: number[] = [];
    for (let j = 0; j < n - 1; j++)
      for (let i = 0; i < n - 1; i++) {
        const a = j * n + i,
          b = a + 1,
          c = a + n,
          d = c + 1;
        // Skip quads that are fully clear.
        if (colors[a * 4 + 3] + colors[b * 4 + 3] + colors[c * 4 + 3] + colors[d * 4 + 3] === 0)
          continue;
        index.push(a, c, b, b, c, d);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setAttribute("color", new THREE.BufferAttribute(colors, 4));
    g.setIndex(index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }, []);
  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      map: mudTexture(),
      vertexColors: true,
      transparent: true,
      roughness: 0.82,
      metalness: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    return m;
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.map?.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  return (
    <mesh
      name="mudfest-ground"
      geometry={geometry}
      material={material}
      position={[MUDFEST_CENTER.x, 0, MUDFEST_CENTER.z]}
      receiveShadow
      renderOrder={-2}
    />
  );
}

export default MudfestGround;
