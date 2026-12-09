"use client";

/**
 * The thick tall grass in the open fields.
 *
 * One InstancedMesh per loaded chunk, all of them sharing a single blade
 * geometry and a single material, so a whole field of grass is one draw call
 * per chunk. Nothing here is touched per frame except one wind uniform: the
 * blades bend in the vertex shader, and the instance matrices are only
 * rewritten when the grass actually changes height, which is once a game day.
 */

import { seasonUniforms } from "./seasonUniforms";
import { gameHour, seededBladeScale, seededInChunk } from "../lib/grassSeed";
import { memo, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import { useFourWheeler3dStore } from "../lib/store";
import { useGameContext } from "../lib/gameContext";
import { LOD_FRAME_INTERVAL, WORLD } from "../lib/constants";
import { chunkKey, chunkOrigin } from "../lib/terrain";
import { FAR_RING, grassBladesForChunk, grassHeightFor } from "../lib/grass";

/** Blade colors, picked to sit just above the terrain mesh green. */
const BASE_COLOR = [0.26, 0.43, 0.18];
const TIP_COLOR = [0.63, 0.79, 0.42];

/**
 * One blade: two quads crossed at a right angle so it looks like grass from
 * any direction without a texture, an alpha map or a second draw call. Each
 * quad tapers to a point, which is what reads as a blade rather than a card.
 * The blade is 1 m tall and anchored at y = 0, so the instance matrix scales
 * it straight to today's height.
 */
function bladeGeometry(): THREE.BufferGeometry {
  const width = 0.055;
  const positions: number[] = [];
  const colors: number[] = [];
  for (const yaw of [0, Math.PI / 2]) {
    const dx = Math.cos(yaw) * width;
    const dz = Math.sin(yaw) * width;
    // Tips lean a little so a crossed pair is never a perfect plus sign.
    const leanX = Math.cos(yaw + 0.6) * 0.09;
    const leanZ = Math.sin(yaw + 0.6) * 0.09;
    const corners = [
      [-dx, 0, -dz],
      [dx, 0, dz],
      [dx * 0.25 + leanX, 1, dz * 0.25 + leanZ],
      [-dx * 0.25 + leanX, 1, -dz * 0.25 + leanZ],
    ];
    for (const index of [0, 1, 2, 0, 2, 3]) {
      const point = corners[index];
      positions.push(point[0], point[1], point[2]);
      const tip = point[1];
      for (let c = 0; c < 3; c++)
        colors.push(BASE_COLOR[c] + (TIP_COLOR[c] - BASE_COLOR[c]) * tip);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** One wind clock for the whole world; every chunk shares this material. */
const windUniforms = { uGrassTime: { value: 0 } };
// (seasonUniforms: the dead-grass winter look, components/seasonUniforms.ts)

function bladeMaterial(): THREE.Material {
  const material = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = windUniforms.uGrassTime;
    shader.uniforms.uDormant = seasonUniforms.uDormant;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uGrassTime;\nuniform float uDormant;",
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        // Only the top of the blade moves, so the roots stay in the ground.
        float grassBend = transformed.y * transformed.y;
        float grassPhase = instanceMatrix[3].x * 0.4 + instanceMatrix[3].z * 0.3;
        transformed.x += sin(uGrassTime * 1.7 + grassPhase) * grassBend * 0.22;
        transformed.z += cos(uGrassTime * 1.3 + grassPhase * 1.4) * grassBend * 0.16;
        // Winter: dead stalks, shorter and bent over.
        transformed.y *= 1.0 - uDormant * 0.4;
        transformed.x += grassBend * uDormant * 0.35;`,
      )
      .replace(
        "#include <color_vertex>",
        `#include <color_vertex>
        vColor.rgb = mix(vColor.rgb, vec3(0.26, 0.19, 0.1) * (0.7 + 0.4 * position.y), uDormant * 0.9);`,
      );
  };
  return material;
}

const BLADE = bladeGeometry();
const BLADE_MATERIAL = bladeMaterial();

/** The ring distance in chunks from the player's chunk to this one. */
function ringDistance(
  origin: { x: number; z: number },
  player: { x: number; z: number },
): number {
  const dx = Math.abs(player.x - origin.x) / WORLD.CHUNK;
  const dz = Math.abs(player.z - origin.z) / WORLD.CHUNK;
  return Math.round(Math.max(dx, dz));
}

export const TallGrass = memo(function TallGrass({
  cx,
  cz,
}: {
  cx: number;
  cz: number;
}) {
  const { playerPos } = useGameContext();
  const key = useMemo(() => chunkKey(cx, cz), [cx, cz]);
  const origin = useMemo(() => chunkOrigin(cx, cz), [cx, cz]);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const frame = useRef(0);
  const [ring, setRing] = useState(() =>
    ringDistance(origin, playerPos.current),
  );

  const day = useFourWheeler3dStore((s) => s.progress.day);
  const cutDay = useFourWheeler3dStore(
    (s) => s.progress.adventure.grassCutDay[key],
  );
  const height = grassHeightFor(day, cutDay);
  // Sown grass seed: the tall grass is gone on fresh seed and grows back in
  // with the lawn. Only chunks with sown cells listen to the clock.
  const sown = useFourWheeler3dStore((s) =>
    seededInChunk(s.progress.adventure.seededGrass, cx, cz),
  );
  const seedHour = useFourWheeler3dStore((s) =>
    sown ? Math.floor(gameHour(s.progress.day, s.clock)) : 0,
  );

  const blades = useMemo(
    () => grassBladesForChunk(cx, cz, ring),
    [cx, cz, ring],
  );

  useLayoutEffect(() => {
    const instance = mesh.current;
    if (!instance) return;
    const transform = new THREE.Object3D();
    blades.forEach((blade, i) => {
      transform.position.set(
        blade.x - origin.x,
        // Sunk slightly so a blade never shows daylight under its own roots.
        blade.y - 0.04,
        blade.z - origin.z,
      );
      transform.rotation.set(0, blade.rotation, 0);
      const grown = seededBladeScale(sown, blade.x, blade.z, seedHour);
      transform.scale.set(
        blade.width * (grown > 0 ? 1 : 0),
        height * blade.heightScale * Math.max(grown, 0.001),
        blade.width * (grown > 0 ? 1 : 0),
      );
      transform.updateMatrix();
      instance.setMatrixAt(i, transform.matrix);
    });
    instance.count = blades.length;
    instance.instanceMatrix.needsUpdate = true;
    if (blades.length) instance.computeBoundingSphere();
  }, [blades, height, origin, sown, seedHour]);

  useLayoutEffect(() => {
    const instance = mesh.current;
    return () => {
      instance?.dispose();
    };
  }, [blades.length]);

  useFrame(({ clock }) => {
    // One shared uniform; writing the same value from every chunk is free.
    windUniforms.uGrassTime.value = clock.elapsedTime;
    frame.current = (frame.current + 1) % LOD_FRAME_INTERVAL;
    if (frame.current !== 0) return;
    const next = ringDistance(origin, playerPos.current);
    // Only the two density steps matter, so clamp before comparing.
    const clamped = Math.min(next, FAR_RING + 1);
    setRing((current) =>
      Math.min(current, FAR_RING + 1) === clamped ? current : clamped,
    );
  });

  // A chunk out past the far ring still renders, with zero instances: the
  // frame loop lives in this component and has to keep running so the grass
  // comes back when the player rides this way again.
  return (
    <instancedMesh
      ref={mesh}
      args={[BLADE, BLADE_MATERIAL, Math.max(1, blades.length)]}
      dispose={null}
    />
  );
});

export default TallGrass;
