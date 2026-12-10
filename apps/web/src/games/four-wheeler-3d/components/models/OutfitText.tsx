"use client";

import { useState } from "react";
import type { Group } from "three";
import { Html } from "@react-three/drei";
import { useFourWheeler3dStore } from "../../lib/store";
import { labelOccluder } from "../../lib/labelOcclusion";

/** Private customization stays visible on the rider but outside the captured
 * WebGL canvas. Raycast occlusion preserves the shirt's position in the scene;
 * never use Html's blending mode, which introduces a canvas-backed plane.
 *
 * The occlusion test is lib/labelOcclusion.ts: the same raycast drei's plain
 * `occlude` runs over the whole scene, stopped at the label's distance and at
 * the first hit, so the text hides on exactly the same frames for a fraction
 * of the work.
 */
export function OutfitText({
  position,
  back = false,
  width = 0.3,
}: {
  position: [number, number, number];
  back?: boolean;
  width?: number;
}) {
  const text = useFourWheeler3dStore((s) => s.progress.adventure.outfit.text);
  // The marker group's ref and drei's occlude list, made once per label.
  const [{ marker, occlude }] = useState(() => {
    const marker: { current: Group | null } = { current: null };
    return { marker, occlude: [{ current: labelOccluder(marker) }] };
  });
  if (!text) return null;
  return (
    <>
    {/* Marks where the text is, for the occlusion test. */}
    <group ref={marker} position={position} />
    <Html
      position={position}
      rotation={[0, back ? Math.PI : 0, 0]}
      transform
      occlude={occlude}
      distanceFactor={width * 400 / 512}
      pointerEvents="none"
      zIndexRange={[1, 0]}
    >
      <div
        aria-hidden="true"
        data-private-outfit-text=""
        style={{
          width: 512,
          height: 128,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          whiteSpace: "nowrap",
          color: "#fff8dc",
          font: `700 ${Math.min(64, 490 / Math.max(1, Array.from(text).length))}px sans-serif`,
          backfaceVisibility: "hidden",
          pointerEvents: "none",
          userSelect: "none",
        }}
      >
        {text}
      </div>
    </Html>
    </>
  );
}
