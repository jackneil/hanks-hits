"use client";
/**
 * The Tesla Roadster: the red concept car from beside the dealership sales
 * desk, the very same model (conceptCar.tsx), with the Tesla touches:
 *   - a smooth, closed nose: the hood vents and the engine are gone, because
 *     an electric car has a battery in the floor instead
 *   - a black glass roof
 *   - the stylized T badge on the nose and TESLA across the tail (badges.tsx)
 *   - no license plate artwork, no exhaust
 * Paint: the factory red is the model's own Carmine paint, untouched. A kid
 * who repaints it at Custom Works gets the same clear-coated paint in the new
 * color.
 *
 * Far away (parked across town, on the lot) a light stand-in shell is drawn
 * and the 213k-triangle model only streams in once you come close, the way
 * the showroom car always worked.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { VehicleModelProps } from "./AtvModel";
import { LandVehicleModel } from "./LandVehicleModel";
import {
  CONCEPT_SCALE,
  CONCEPT_WHEELS,
  conceptGlass,
  useConceptReady,
  useConceptScene,
} from "./conceptCar";
import { AssetGate } from "../WorldAssets";
import { parkedPose } from "../../lib/vehicles";
import { hasWave, setLiveryBox, wavePaint } from "./waveLivery";

/** The model's own red, so the factory paint is drawn exactly as shipped. */
export const TESLA_FACTORY_RED = "#d40000";

/** Hidden: logo artwork, the hood vents, the engine, and the loose wheels. */
const HIDDEN = /^(License Plate|InteriorSteeringEmblem|BodyHoodTopgrill|BodyHoodInterior02|Engine|Wheel(Front|Rear)(L|R))$/;

/** One cloned paint material per color, shared by every Tesla in it. */
const paints = new Map<string, THREE.Material>();
function paintFor(base: THREE.Material, paint: string): THREE.Material {
  const key = `${base.uuid}|${paint}`;
  let m = paints.get(key);
  if (!m) {
    m = base.clone();
    if ("color" in m && m.color instanceof THREE.Color) m.color.set(paint);
    paints.set(key, m);
  }
  return m;
}

/** The black glass roof panel. */
let roofGlass: THREE.MeshPhysicalMaterial | null = null;
function glassRoof() {
  roofGlass ??= new THREE.MeshPhysicalMaterial({
    name: "Tesla glass roof",
    color: "#06090c",
    metalness: 0.5,
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  });
  return roofGlass;
}

/** A picture painted into the body paint (King of the Sea's wave). */
export type TeslaLivery = "wave";

/** Which material a part of the body wears (the same rules as always). */
function materialFor(child: THREE.Mesh, paint: string, livery?: TeslaLivery): THREE.Material {
  const material = child.material as THREE.Material;
  if (child.name === "BodyRoofPanel") return glassRoof();
  if (material.name === "Glass") return conceptGlass();
  if (/^Paint 1/.test(material.name) && livery === "wave") return wavePaint(material, paint);
  if (/^Paint 1/.test(material.name) && paint.toLowerCase() !== TESLA_FACTORY_RED) return paintFor(material, paint);
  return material;
}

/**
 * The body's ~100 parts merged into one mesh per material (a dozen or two
 * draw calls instead of a hundred), built once per paint color and shared
 * by every Tesla wearing it: the dealership's row of Teslas stays cheap.
 */
const merged = new Map<string, THREE.Group>();
function mergedBody(scene: THREE.Object3D, paint: string, livery?: TeslaLivery): THREE.Group {
  const key = `${scene.uuid}|${paint.toLowerCase()}|${livery ?? ""}`;
  const hit = merged.get(key);
  if (hit) return hit;
  scene.updateMatrixWorld(true);
  const toRoot = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    // Skip anything hidden, or inside a hidden part.
    for (let o: THREE.Object3D | null = child; o && o !== scene; o = o.parent) if (HIDDEN.test(o.name)) return;
    const src = child.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", src.getAttribute("position").clone());
    if (src.getAttribute("normal")) g.setAttribute("normal", src.getAttribute("normal").clone());
    const count = src.getAttribute("position").count;
    g.setAttribute("uv", src.getAttribute("uv") ? src.getAttribute("uv").clone() : new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, child.matrixWorld));
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const m = materialFor(child, paint, livery);
    const list = buckets.get(m) ?? [];
    list.push(geo);
    buckets.set(m, list);
  });
  const group = new THREE.Group();
  group.name = "tesla-body-merged";
  // The livery is placed from the whole body's box (one box for every paint part).
  const box = new THREE.Box3();
  for (const list of buckets.values())
    for (const g of list) {
      g.computeBoundingBox();
      if (g.boundingBox) box.union(g.boundingBox);
    }
  for (const m of buckets.keys()) if (hasWave(m)) setLiveryBox(m, box);
  for (const [m, list] of buckets) {
    const geo = mergeGeometries(list, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  merged.set(key, group);
  return group;
}

function TeslaBody({ paint, livery }: { paint: string; livery?: TeslaLivery }) {
  const scene = useConceptScene();
  // Each Tesla shows the shared merged meshes through its own lightweight copy.
  const body = useMemo(() => mergedBody(scene, paint, livery).clone(), [scene, paint, livery]);
  useEffect(() => {
    if (!useConceptReady.getState().ready)
      useConceptReady.setState({ ready: true });
  }, []);
  return <primitive object={body} dispose={null} />;
}

/** Near enough to draw the real body, with a little slack so it never flickers. */
const SHOW_WITHIN = 70;
const HIDE_BEYOND = 90;
const scratch = new THREE.Vector3();

export function TeslaModel({ livery, ...props }: VehicleModelProps & { livery?: TeslaLivery }) {
  const { tuning, paint, detail = "full" } = props;
  const live = detail === "full";
  const [near, setNear] = useState(live);
  const root = useRef<THREE.Group>(null);
  const check = useRef(0);
  useFrame(({ camera }, dt) => {
    if (live || !root.current) return;
    check.current -= dt;
    if (check.current > 0) return;
    check.current = 0.4;
    const d = root.current.getWorldPosition(scratch).distanceTo(camera.position);
    const next = d < (near ? HIDE_BEYOND : SHOW_WITHIN);
    if (next !== near) setNear(next);
  });
  // The body sits on the wheels the way physics stands them at rest.
  const pose = parkedPose(tuning);
  const axle = -tuning.chassis.height / 2 - pose.suspension;
  const y = axle - CONCEPT_WHEELS.axleY * CONCEPT_SCALE;
  const z = -CONCEPT_WHEELS.axleMidZ * CONCEPT_SCALE;
  const shell = <LandVehicleModel id="tesla" {...props} />;
  return (
    <group ref={root} name="tesla-roadster">
      {near || live ? (
        <AssetGate fallback={shell}>
          <group position={[0, y, z]} scale={CONCEPT_SCALE}>
            <TeslaBody paint={paint} livery={livery} />
          </group>
        </AssetGate>
      ) : (
        shell
      )}
    </group>
  );
}
export default TeslaModel;
