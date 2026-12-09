"use client";
/**
 * The world's own local sky, lit into the store and garage viewers.
 *
 * Paint, chrome and glass only look real when they have something to reflect.
 * The viewers used to have direct lights only, so chrome went black. This
 * loads the same local HDR the world uses (OutdoorEnvironment.tsx), once for
 * every viewer, and hands it to the scene as its environment. No network.
 */
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const SKY_HDR =
  "/games/four-wheeler-3d/assets/kloofendal_48d_partly_cloudy_puresky/kloofendal_48d_partly_cloudy_puresky_1k.hdr";

let sky: Promise<THREE.DataTexture> | null = null;
function loadSky() {
  if (!sky)
    sky = new HDRLoader().loadAsync(SKY_HDR).then((texture) => {
      texture.mapping = THREE.EquirectangularReflectionMapping;
      return texture;
    });
  return sky;
}

/** Drop inside a viewer Canvas. Reflections only; the background stays the studio color. */
export function StudioEnvironment({ intensity = 0.7 }: { intensity?: number }) {
  const { scene, invalidate } = useThree();
  useEffect(() => {
    if (!scene) return;
    let live = true;
    const previous = scene.environment;
    const previousIntensity = scene.environmentIntensity;
    loadSky()
      .then((texture) => {
        if (!live) return;
        scene.environment = texture;
        scene.environmentIntensity = intensity;
        // On-demand canvases only redraw when asked.
        invalidate?.();
      })
      .catch(() => {
        // The studio lights still show the ride if the sky file is missing.
      });
    return () => {
      live = false;
      scene.environment = previous;
      scene.environmentIntensity = previousIntensity;
    };
  }, [scene, invalidate, intensity]);
  return null;
}

export default StudioEnvironment;
