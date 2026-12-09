"use client";
/**
 * The snow wonderland: a real-looking patch of snow instead of a flat disc.
 *
 * A fine polar mesh follows the ground and adds a soft, uneven layer of snow
 * on top: low wind drifts, a sled run with two runner grooves and a line of
 * boot prints. The edge is ragged and thins out into patches over the grass,
 * the way snow melts back at its edge. The shader adds wind-packed ripples,
 * cool blue in the hollows and tiny sparkles that glint as the camera moves.
 * Visual only: no colliders, nothing the game reads.
 */
import { useMemo } from "react";
import * as THREE from "three";
import { heightAt } from "../lib/terrain";
import { WONDERLAND } from "../lib/landmarks";

const RINGS = 56,
  SEGMENTS = 144,
  /** The mesh reaches past the nominal radius so the ragged edge has room. */
  REACH = 1.3;

const hash = (x: number, z: number) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
/** Smooth value noise, 2D. */
function noise(x: number, z: number) {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    fx = x - ix,
    fz = z - iz,
    ux = fx * fx * (3 - 2 * fx),
    uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz),
    b = hash(ix + 1, iz),
    c = hash(ix, iz + 1),
    d = hash(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/** Where the snow edge sits at this angle: a wobbly, not-round outline. */
function edgeRadius(angle: number) {
  const r = WONDERLAND.r;
  return (
    r *
    (0.92 +
      0.12 * Math.sin(angle * 3 + 0.7) +
      0.07 * Math.sin(angle * 7 + 2.1) +
      0.05 * Math.sin(angle * 13 + 4.2))
  );
}

/** Groove depth along a path of points (sled runners, boot prints). */
function distanceToSegment(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
) {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
// A curving sled run across the patch (local x, z).
const SLED = Array.from({ length: 12 }, (_, i) => {
  const t = i / 11;
  return [-9 + t * 17, -6 + Math.sin(t * 2.6) * 4.5] as const;
});
// Boot prints wandering from the edge to the snowman and back out.
const PRINTS = Array.from({ length: 26 }, (_, i) => {
  const t = i / 25;
  const x = 8 - t * 8 + Math.sin(t * 5) * 1.2,
    z = 6 - t * 10 + Math.cos(t * 4) * 0.8,
    side = i % 2 ? 0.16 : -0.16;
  return [x + side, z] as const;
});

/** Snow depth (meters) at a local point, before the edge thins it out. */
function snowDepth(x: number, z: number) {
  // Soft drifts piled by the wind from the west.
  let d =
    0.12 +
    0.3 * noise(x * 0.18 + 3.1, z * 0.18) +
    0.06 * noise(x * 0.6, z * 0.6 + 7.7) +
    0.02 * noise(x * 2.2, z * 2.2);
  d += 0.18 * Math.max(0, Math.sin(x * 0.35 + z * 0.12 + 1)) ** 2;
  // Sled run: two runner grooves 0.5 m apart, pressed about 6 cm in.
  let sled = Infinity;
  for (let i = 0; i < SLED.length - 1; i++)
    sled = Math.min(sled, distanceToSegment(x, z, ...SLED[i], ...SLED[i + 1]));
  // Distance is unsigned, so one offset carves both runners.
  d -= 0.1 * Math.exp(-((sled - 0.25) * (sled - 0.25)) / 0.006);
  // Boot prints: little oval dents.
  for (const [px, pz] of PRINTS) {
    const q = ((x - px) / 0.13) ** 2 + ((z - pz) / 0.2) ** 2;
    if (q < 1) d -= 0.1 * (1 - q);
  }
  return Math.max(0.01, d);
}

function buildSnowGeometry() {
  const cx = WONDERLAND.x,
    cz = WONDERLAND.z,
    count = (RINGS + 1) * SEGMENTS + 1;
  const positions = new Float32Array(count * 3),
    edge = new Float32Array(count),
    pressed = new Float32Array(count);
  const put = (i: number, lx: number, lz: number, ring: number) => {
    const angle = Math.atan2(lz, lx),
      rim = edgeRadius(angle),
      dist = Math.hypot(lx, lz);
    // 0 well inside the snow, 1 at the ragged rim and beyond.
    const e = Math.max(0, Math.min(1, (dist - rim * 0.72) / (rim * 0.42)));
    const thin = 1 - e * e;
    const ground = heightAt(cx + lx, cz + lz);
    positions[i * 3] = lx;
    const depth = snowDepth(lx, lz);
    positions[i * 3 + 1] = ground + 0.02 + depth * thin;
    // How far below the drift around it this spot is pressed (tracks, prints).
    pressed[i] = Math.max(0, Math.min(1, (0.2 - depth) / 0.15));
    positions[i * 3 + 2] = lz;
    edge[i] = ring < 0 ? 0 : e;
  };
  put(0, 0, 0, -1);
  for (let r = 1; r <= RINGS + 1; r++)
    for (let s = 0; s < SEGMENTS; s++) {
      const angle = (s / SEGMENTS) * Math.PI * 2,
        rad = (r / (RINGS + 1)) * WONDERLAND.r * REACH,
        i = 1 + (r - 1) * SEGMENTS + s;
      if (i >= count) continue;
      put(i, Math.cos(angle) * rad, Math.sin(angle) * rad, r);
    }
  const index: number[] = [];
  for (let s = 0; s < SEGMENTS; s++)
    index.push(0, 1 + ((s + 1) % SEGMENTS), 1 + s);
  for (let r = 0; r < RINGS; r++)
    for (let s = 0; s < SEGMENTS; s++) {
      const a = 1 + r * SEGMENTS + s,
        b = 1 + r * SEGMENTS + ((s + 1) % SEGMENTS),
        c = a + SEGMENTS,
        d = b + SEGMENTS;
      index.push(a, b, c, b, d, c);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("edge", new THREE.BufferAttribute(edge, 1));
  geometry.setAttribute("pressed", new THREE.BufferAttribute(pressed, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

function snowMaterial() {
  const material = new THREE.MeshStandardMaterial({
    color: "#e9eef3",
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float edge;\nattribute float pressed;\nvarying float vPressed;\nvarying float vEdge;\nvarying vec3 vSnowWorld;\nvarying vec3 vSnowNormal;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvPressed = pressed;\nvEdge = edge;\nvSnowWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvSnowNormal = normal;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vEdge;
varying float vPressed;
varying vec3 vSnowWorld;
varying vec3 vSnowNormal;
float snowHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float snowNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(snowHash(i), snowHash(i + vec2(1, 0)), f.x),
             mix(snowHash(i + vec2(0, 1)), snowHash(i + vec2(1, 1)), f.x), f.y);
}
float snowSparkle = 0.0;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vSnowWorld.xz;
  // Ragged, patchy edge: the snow breaks up into islands over the grass.
  float patches = snowNoise(p * 0.9) * 0.6 + snowNoise(p * 3.1) * 0.4;
  if (vEdge > 0.0 && vEdge * 1.15 > patches + 0.25) discard;
  // Cool blue in the hollows and on slopes facing away from the sun.
  float slope = 1.0 - clamp(vSnowNormal.y, 0.0, 1.0);
  float hollow = snowNoise(p * 0.35 + 5.0);
  vec3 shade = vec3(0.78, 0.86, 0.98);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * shade, clamp(slope * 3.0 + (1.0 - hollow) * 0.45, 0.0, 0.9));
  // Packed-down tracks and boot prints are bluer and a little darker.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.72, 0.86), vPressed * 0.65);
  // Wind ripples catch a little shadow in their troughs.
  float ripple = snowNoise(vec2(p.x * 1.2, p.y * 7.0));
  diffuseColor.rgb *= 0.93 + 0.07 * ripple;
  // Thin, grey-brown snow at the melting edge.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.8, 0.78), smoothstep(0.55, 1.0, vEdge) * 0.5);
  // Sparkle: tiny ice crystals that catch the light from some angles only.
  vec2 cell = floor(p * 40.0);
  float glint = step(0.975, snowHash(cell));
  vec3 view = normalize(cameraPosition - vSnowWorld);
  float facing = fract(snowHash(cell + 7.0) * 10.0 + dot(view, vec3(3.0, 5.0, 2.0)));
  snowSparkle = glint * smoothstep(0.85, 1.0, facing);
}`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  // Wind-packed ripples: a gentle bumpy texture on top of the drifts.
  vec2 p = vSnowWorld.xz;
  float e = 0.06;
  float h0 = snowNoise(p * 4.0) * 0.6 + snowNoise(vec2(p.x * 1.2, p.y * 7.0)) * 0.4;
  float hx = snowNoise((p + vec2(e, 0.0)) * 4.0) * 0.6 + snowNoise(vec2((p.x + e) * 1.2, p.y * 7.0)) * 0.4;
  float hz = snowNoise((p + vec2(0.0, e)) * 4.0) * 0.6 + snowNoise(vec2(p.x * 1.2, (p.y + e) * 7.0)) * 0.4;
  vec3 bump = vec3(hx - h0, 0.0, hz - h0) * 2.0;
  normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz);
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * snowSparkle * 2.5;",
      );
  };
  material.customProgramCacheKey = () => "snow-wonderland";
  return material;
}

export function SnowField() {
  const geometry = useMemo(() => buildSnowGeometry(), []);
  const material = useMemo(() => snowMaterial(), []);
  return (
    <mesh
      name="snow-wonderland"
      geometry={geometry}
      material={material}
      position={[WONDERLAND.x, 0, WONDERLAND.z]}
      receiveShadow
    />
  );
}

export default SnowField;
