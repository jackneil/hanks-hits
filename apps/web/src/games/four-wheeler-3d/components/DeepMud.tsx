"use client";
/**
 * The deep, get-stuck mud pits (MudPatch.deep): a layer of thick, wet slop
 * over the painted mud ground, so these pits read as soupier than the rest.
 * Glossy dark brown with standing puddles, lumpy ripples and a ragged rim
 * that blends into the ordinary mud around it. Rides sink into it to the
 * axles (lib/stuck.ts); this mesh is visual only, no collider.
 */
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { MUD_PATCHES, type MudPatch } from "../lib/activities";
import { heightAt } from "../lib/terrain";

const RINGS = 22,
  SEGMENTS = 72;

function slopGeometry(pit: MudPatch) {
  const count = 1 + RINGS * SEGMENTS;
  const positions = new Float32Array(count * 3),
    rim = new Float32Array(count);
  const put = (i: number, lx: number, lz: number, edge: number) => {
    positions[i * 3] = lx;
    // Slop pools level-ish: a touch above the lowest ground around it.
    positions[i * 3 + 1] = heightAt(pit.x + lx, pit.z + lz) + 0.05;
    positions[i * 3 + 2] = lz;
    rim[i] = edge;
  };
  put(0, 0, 0, 0);
  for (let r = 1; r <= RINGS; r++)
    for (let s = 0; s < SEGMENTS; s++) {
      const a = (s / SEGMENTS) * Math.PI * 2,
        wobble =
          1 + 0.08 * Math.sin(a * 3 + pit.x) + 0.05 * Math.sin(a * 7 + pit.z),
        rad = (r / RINGS) * pit.radius * 0.98 * wobble;
      put(1 + (r - 1) * SEGMENTS + s, Math.cos(a) * rad, Math.sin(a) * rad, r / RINGS);
    }
  const index: number[] = [];
  for (let s = 0; s < SEGMENTS; s++) index.push(0, 1 + ((s + 1) % SEGMENTS), 1 + s);
  for (let r = 0; r < RINGS - 1; r++)
    for (let s = 0; s < SEGMENTS; s++) {
      const a = 1 + r * SEGMENTS + s,
        b = 1 + r * SEGMENTS + ((s + 1) % SEGMENTS);
      index.push(a, b, a + SEGMENTS, b, b + SEGMENTS, a + SEGMENTS);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  g.setAttribute("rim", new THREE.BufferAttribute(rim, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function slopMaterial() {
  const m = new THREE.MeshStandardMaterial({
    color: "#2e1e10",
    // Wet mud is satin, not glass: soft highlights, sheen mostly at grazing angles.
    roughness: 0.72,
    envMapIntensity: 0.35,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nattribute float rim;\nvarying float vRim;\nvarying vec3 vSlop;",
      )
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvRim = rim;\nvSlop = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vRim;
varying vec3 vSlop;
float slopHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float slopNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(slopHash(i), slopHash(i + vec2(1, 0)), f.x),
             mix(slopHash(i + vec2(0, 1)), slopHash(i + vec2(1, 1)), f.x), f.y);
}
float puddle = 0.0;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
{
  vec2 p = vSlop.xz;
  float lumps = slopNoise(p * 1.3) * 0.6 + slopNoise(p * 4.0) * 0.4;
  // Standing brown water in the low spots: darker and mirror-glossy.
  puddle = smoothstep(0.55, 0.62, slopNoise(p * 0.45 + 3.0) * 0.7 + lumps * 0.3);
  diffuseColor.rgb *= 0.8 + 0.35 * lumps;
  // Murky brown standing water, a little darker than the slop around it.
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.1, 0.05), puddle * 0.6);
  // Thick in the middle, feathering into the ordinary mud at the rim.
  float edge = smoothstep(0.7, 1.0, vRim + (lumps - 0.5) * 0.35);
  diffuseColor.a *= 1.0 - edge;
}`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, puddle);",
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
{
  vec2 p = vSlop.xz;
  float e = 0.08;
  float h0 = slopNoise(p * 2.5), hx = slopNoise((p + vec2(e, 0.0)) * 2.5), hz = slopNoise((p + vec2(0.0, e)) * 2.5);
  vec3 bump = vec3(hx - h0, 0.0, hz - h0) * 1.4 * (1.0 - puddle * 0.8);
  normal = normalize(normal - (viewMatrix * vec4(bump, 0.0)).xyz);
}`,
      );
  };
  m.customProgramCacheKey = () => "deep-mud-slop";
  return m;
}

export function DeepMud() {
  const material = useMemo(() => slopMaterial(), []);
  const pits = useMemo(
    () =>
      MUD_PATCHES.filter((p) => p.deep).map((p) => ({
        pit: p,
        geometry: slopGeometry(p),
      })),
    [],
  );
  // Built per mount, so freed per unmount (the pits come and go with the
  // chunks near you; kept, they piled up in graphics memory).
  useEffect(
    () => () => {
      pits.forEach((p) => p.geometry.dispose());
      material.dispose();
    },
    [pits, material],
  );
  return (
    <group name="deep-mud">
      {pits.map(({ pit, geometry }) => (
        <mesh
          key={`${pit.x}:${pit.z}`}
          geometry={geometry}
          material={material}
          position={[pit.x, 0, pit.z]}
          // Drawn before the other see-through things, so flying mud and
          // splashes are never painted over by the slop.
          renderOrder={-1}
          receiveShadow
        />
      ))}
    </group>
  );
}

export default DeepMud;
