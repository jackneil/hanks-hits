"use client";
/**
 * The red concept car from beside the dealership sales desk (Khronos
 * CarConcept, CC-BY 4.0, see public/.../assets/CREDITS.html), shared by the
 * Tesla's body (TeslaModel.tsx) and its four wheels (WheelModel "concept").
 *
 * Hank: "that is the most realistic car in the whole entire game", so the
 * Tesla IS that car: the same meshes, proportions and materials, scaled by
 * CONCEPT_SCALE so it is a real 4.7 m long, with a Tesla badge on the nose.
 */
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { create } from "zustand";
import { AssetGate, CAR_CONCEPT_URL } from "../WorldAssets";

/** The model is 4.36 m long as shipped; a Tesla Roadster is about 4.7 m. */
export const CONCEPT_SCALE = 1.08;
/**
 * Measured off the model's own wheels (model meters, before scaling): the
 * axle height, the middle between the axles, the track and the tire radius.
 * lib/vehicles.ts builds the Tesla's axles from these, so the physics wheels
 * land exactly in the arches.
 */
export const CONCEPT_WHEELS = {
  axleY: 0.384,
  axleMidZ: 0.091,
  halfTrack: 0.983,
  radius: 0.384,
} as const;

/** Set once the model has loaded anywhere, so the wheels can switch over. */
export const useConceptReady = create<{ ready: boolean }>(() => ({
  ready: false,
}));

export function useConceptScene(): THREE.Group {
  // Every dependency is vendored. No compression decoders are needed.
  const { scene } = useGLTF(CAR_CONCEPT_URL, false, false);
  return scene;
}

/**
 * See-through glass that does not need a second render pass. The shipped
 * glass uses real transmission, which renders the whole world twice: fine
 * for one car standing in a showroom, far too slow for one driving around.
 */
let cheapGlass: THREE.MeshStandardMaterial | null = null;
export function conceptGlass(): THREE.MeshStandardMaterial {
  cheapGlass ??= new THREE.MeshStandardMaterial({
    name: "Tesla glass",
    color: "#10161c",
    metalness: 0.35,
    roughness: 0.04,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  return cheapGlass;
}

/** One tire, rim and brake disc, centered on its axle, axle along X. */
function ConceptWheelMesh() {
  const scene = useConceptScene();
  const holder = useRef<THREE.Group>(null);
  const wheel = useMemo(() => {
    scene.updateMatrixWorld(true);
    const source = scene.getObjectByName("WheelRearL");
    if (!source) throw new Error("Concept car wheel missing");
    const copy = source.clone(true);
    copy.matrixAutoUpdate = false;
    copy.matrix.copy(source.matrixWorld);
    copy.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      child.castShadow = true;
      // The caliper does not turn with a real wheel, so it is left off.
      if (/BrakePad/.test(child.name)) child.visible = false;
    });
    const box = new THREE.Box3().setFromObject(source);
    const center = box.getCenter(new THREE.Vector3());
    const group = new THREE.Group();
    group.add(copy);
    group.position.copy(center).multiplyScalar(-1);
    return group;
  }, [scene]);
  // The right-hand wheels are the left one mirrored, so the rims face out.
  useLayoutEffect(() => {
    const mount = holder.current?.parent?.parent;
    if (holder.current && mount && mount.position.x < 0)
      holder.current.scale.x = -CONCEPT_SCALE;
  });
  return (
    <group ref={holder} scale={CONCEPT_SCALE}>
      <primitive object={wheel} dispose={null} />
    </group>
  );
}

/**
 * The concept car's own wheel. Until the model has loaded (it streams in the
 * first time a Tesla comes close), a plain street tire stands in.
 */
export function ConceptWheel({ fallback }: { fallback: ReactNode }) {
  const ready = useConceptReady((s) => s.ready);
  if (!ready) return <>{fallback}</>;
  return (
    <group name="concept-wheel">
      <AssetGate fallback={fallback}>
        <ConceptWheelMesh />
      </AssetGate>
    </group>
  );
}
