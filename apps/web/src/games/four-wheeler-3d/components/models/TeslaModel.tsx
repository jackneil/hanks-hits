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
import { carDoorSpec } from "../../lib/carDoors";
import { doorPose, lidPose, registerLeaf } from "./CarDoorModel";

/**
 * The parts of the model that open (lib/carDoors.ts): its two real doors,
 * the front clamshell (the frunk) and the rear clamshell (the trunk). Each
 * is split off the merged body onto its own hinge, in the model's frame.
 */
const OPENING: { part: string; node: string; pivot: [number, number, number] }[] = [
  { part: "fl", node: "BodyDoorLColor1", pivot: [1.089, 0.643, 0.998] },
  { part: "fr", node: "BodyDoorRColor1", pivot: [-1.087, 0.643, 0.998] },
  // The frunk lifts from the windshield end, the trunk from the roof.
  { part: "hood", node: "BodyHood", pivot: [0, 0.86, 1.17] },
  { part: "trunk", node: "BodyRearPanelsColor1", pivot: [0, 1.13, -0.47] },
];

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

/** How far the wheel and pedals move over to the driver's seat (model meters, +x is the left seat). */
const DRIVER_X = 0.4;

/** The Roadster's Ultrawhite interior (tesla.com), in place of the model's red trim. */
const whites = new Map<string, THREE.Material>();
function ultrawhite(base: THREE.Material): THREE.Material {
  let m = whites.get(base.uuid);
  if (!m) {
    m = base.clone();
    if ("color" in m && m.color instanceof THREE.Color) m.color.set("#e9e8e3");
    whites.set(base.uuid, m);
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
  if (/^Interior 3/.test(material.name)) return ultrawhite(material);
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
  // Each opening part gets buckets of its own.
  const partBuckets = new Map<string, Map<THREE.Material, THREE.BufferGeometry[]>>(OPENING.map((o) => [o.part, new Map()]));
  scene.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    // Skip anything hidden, or inside a hidden part.
    for (let o: THREE.Object3D | null = child; o && o !== scene; o = o.parent) if (HIDDEN.test(o.name)) return;
    let into = buckets;
    for (let o: THREE.Object3D | null = child; o && o !== scene; o = o.parent) {
      const opening = OPENING.find((x) => x.node === o!.name);
      if (opening) {
        into = partBuckets.get(opening.part)!;
        break;
      }
    }
    const src = child.geometry as THREE.BufferGeometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", src.getAttribute("position").clone());
    if (src.getAttribute("normal")) g.setAttribute("normal", src.getAttribute("normal").clone());
    const count = src.getAttribute("position").count;
    g.setAttribute("uv", src.getAttribute("uv") ? src.getAttribute("uv").clone() : new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
    if (src.index) g.setIndex(src.index.clone());
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toRoot, child.matrixWorld));
    // The model's wheel and pedals sit in the middle; a real Roadster is
    // driven from the left seat, so they move over in front of it.
    for (let o: THREE.Object3D | null = child; o && o !== scene; o = o.parent)
      if (/^Interior(Steering|Pedal)/.test(o.name)) {
        g.translate(DRIVER_X, 0, 0);
        break;
      }
    const geo = g.index ? g.toNonIndexed() : g;
    if (!geo.getAttribute("normal")) geo.computeVertexNormals();
    const m = materialFor(child, paint, livery);
    const list = into.get(m) ?? [];
    list.push(geo);
    into.set(m, list);
  });
  const group = new THREE.Group();
  group.name = "tesla-body-merged";
  // The livery is placed from the whole body's box (one box for every paint part).
  const box = new THREE.Box3();
  for (const set of [buckets, ...partBuckets.values()])
    for (const list of set.values())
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
  // The opening parts, each on a hinge group at its pivot.
  for (const o of OPENING) {
    const hinge = new THREE.Group();
    hinge.name = `car-part-${o.part}`;
    hinge.position.set(...o.pivot);
    for (const [m, list] of partBuckets.get(o.part)!) {
      const geo = mergeGeometries(list, false);
      if (!geo) continue;
      geo.translate(-o.pivot[0], -o.pivot[1], -o.pivot[2]);
      const mesh = new THREE.Mesh(geo, m);
      mesh.castShadow = true;
      hinge.add(mesh);
    }
    group.add(hinge);
  }
  merged.set(key, group);
  return group;
}

/** Turn this Tesla's doors, frunk and trunk with the rest (components/CarDoorRuntime.tsx). */
function useOpeningParts(body: THREE.Group, fleetId: string | undefined) {
  useEffect(() => {
    const spec = carDoorSpec("tesla");
    if (!fleetId || !spec) return;
    const off: (() => void)[] = [];
    for (const o of OPENING) {
      const g = body.getObjectByName(`car-part-${o.part}`);
      if (!g) continue;
      const door = spec.doors.find((d) => d.id === o.part);
      const lid = o.part === "hood" ? spec.hood : o.part === "trunk" ? spec.trunk : null;
      const pose = door ? doorPose(door) : lid ? lidPose(lid) : null;
      if (pose) off.push(registerLeaf(g, { fleetId, part: o.part, pose, hideShut: false }));
    }
    return () => off.forEach((f) => f());
  }, [body, fleetId]);
}

function TeslaBody({ paint, livery, fleetId }: { paint: string; livery?: TeslaLivery; fleetId?: string }) {
  const scene = useConceptScene();
  // Each Tesla shows the shared merged meshes through its own lightweight copy.
  const body = useMemo(() => mergedBody(scene, paint, livery).clone(), [scene, paint, livery]);
  useOpeningParts(body, fleetId);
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
            <TeslaBody paint={paint} livery={livery} fleetId={props.rvId} />
          </group>
        </AssetGate>
      ) : (
        shell
      )}
    </group>
  );
}
export default TeslaModel;
