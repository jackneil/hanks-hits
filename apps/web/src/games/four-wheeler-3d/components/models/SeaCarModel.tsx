"use client";
/**
 * A sea car in the water (lib/seaCar.ts): King of the Sea or a sea Roadster
 * as a boat or a submarine. The change plays over MORPH_SECONDS:
 *   boat: the wheels fold up flat into the body and painted covers close
 *         over the wheel wells, a big outboard propeller unfolds out the
 *         back and spins, and a pointed boat bow grows out of the nose.
 *   sub:  side fins and a tail fin pop out, a glass canopy seals the cabin,
 *         and a headlight comes on so you can see the coral.
 * The car's middle rides CENTER_ABOVE_WATER over the surface; the Transport
 * body sits at the water line (y = 0) or under it as a submarine.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { useAdventureSession } from "../../lib/adventureSession";
import { parkedPose, tuningFor } from "../../lib/vehicles";
import { morphAmount, useSea } from "../../lib/seaCar";
import { VehicleModel } from "./index";
import { treadFor, WheelModel } from "./WheelModel";

/** How high the car's middle floats over the water surface. */
export const CENTER_ABOVE_WATER = 0.2;

let bowGeometry: THREE.BufferGeometry | null = null;
/** A pointed boat bow: a deck triangle and two V sides meeting at a keel. */
function bow() {
  if (bowGeometry) return bowGeometry;
  const A = [-0.95, 0, 0],
    B = [0.95, 0, 0],
    C = [0, -0.55, 0],
    T = [0, 0.12, 1.5];
  const tris = [A, T, B, A, C, T, B, T, C];
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(tris.flat(), 3));
  g.computeVertexNormals();
  bowGeometry = g;
  return g;
}

const brass = new THREE.MeshStandardMaterial({ color: "#d9b25a", metalness: 0.85, roughness: 0.25 });
const hullWhite = new THREE.MeshPhysicalMaterial({ color: "#f1f5f8", roughness: 0.35, clearcoat: 0.8 });
const seaStripe = new THREE.MeshStandardMaterial({ color: "#7de8ff", emissive: "#2ad4ff", emissiveIntensity: 1.6, toneMapped: false });
const darkTrim = new THREE.MeshStandardMaterial({ color: "#20262c", metalness: 0.4, roughness: 0.5 });
const glass = new THREE.MeshPhysicalMaterial({ color: "#8fd8ff", transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1 });
const lamp = new THREE.MeshStandardMaterial({ color: "#fff6d8", emissive: "#fff2c4", emissiveIntensity: 3, toneMapped: false });
const spray = new THREE.MeshBasicMaterial({ color: "#eaf8ff", transparent: true, opacity: 0.55, depthWrite: false });
// The submarine's headlight beam: a soft glowing cone, not a real light
// (adding a light makes every material in the scene recompile: a long freeze).
const beam = new THREE.MeshBasicMaterial({ color: "#d8f6ff", transparent: true, opacity: 0.045, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

export function SeaCarModel({ vehicle }: { vehicle: FleetVehicle }) {
  const tuning = tuningFor(vehicle.type);
  const chassisY = parkedPose(tuning).chassisY;
  const L = tuning.chassis.length;
  const ground = -chassisY;
  const paint = useMemo(
    () => new THREE.MeshPhysicalMaterial({ color: vehicle.paint, metalness: 0.45, roughness: 0.3, clearcoat: 1 }),
    [vehicle.paint],
  );
  const root = useRef<THREE.Group>(null);
  const wheels = useRef<(THREE.Group | null)[]>([]);
  const covers = useRef<(THREE.Group | null)[]>([]);
  const motor = useRef<THREE.Group>(null);
  const prop = useRef<THREE.Group>(null);
  const bowRef = useRef<THREE.Group>(null);
  const fins = useRef<THREE.Group>(null);
  const canopy = useRef<THREE.Mesh>(null);
  const plume = useRef<THREE.Mesh>(null);
  const light = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    const sea = useSea.getState();
    const m = morphAmount(sea.since, performance.now());
    // How far out the boat parts and the submarine parts are, 0..1.
    const boat = sea.from === "car" ? m : 1;
    const sub = sea.mode === "sub" ? (sea.from === "sub" ? 1 : m) : sea.from === "sub" ? 1 - m : 0;
    const speed = Math.abs(useAdventureSession.getState().transport?.speed ?? 0);
    tuning.wheelPositions.forEach((w, i) => {
      const g = wheels.current[i];
      if (!g) return;
      const side = Math.sign(w[0]) || 1;
      // Up and in, flat, and gone inside the body by the end of the change.
      g.position.set(w[0] - side * 0.5 * boat, tuning.wheelRadius - chassisY + 0.3 * boat, w[2]);
      g.rotation.z = side * boat * (Math.PI / 2);
      g.scale.setScalar(Math.max(0.001, 1 - boat));
      g.visible = boat < 0.99;
      // The wheel-well cover slides down over the opening behind it.
      const c = covers.current[i];
      if (c) {
        const shut = Math.min(1, Math.max(0, (boat - 0.35) / 0.55));
        c.visible = shut > 0.01;
        c.scale.set(1, Math.max(0.001, shut), 1);
      }
    });
    if (motor.current) {
      motor.current.rotation.x = (1 - boat) * -1.4;
      motor.current.scale.setScalar(Math.max(0.001, boat));
    }
    if (prop.current) prop.current.rotation.z += (4 + speed * 1.2) * boat * dt;
    if (bowRef.current) bowRef.current.scale.set(1, 1, Math.max(0.001, boat));
    if (fins.current) fins.current.scale.setScalar(Math.max(0.001, sub));
    if (canopy.current) {
      canopy.current.visible = sub > 0.02;
      canopy.current.scale.set(0.92, Math.max(0.001, sub) * 0.42, 1.6);
    }
    if (light.current) {
      light.current.visible = sub > 0.05;
      light.current.scale.setScalar(Math.max(0.001, sub));
    }
    if (plume.current) {
      plume.current.visible = sea.mode === "boat" && speed > 3;
      plume.current.scale.set(1, 1, Math.min(3, speed / 10));
    }
    // Nose up a little as it gets on the plane.
    if (root.current) root.current.rotation.x = sea.mode === "boat" ? -Math.min(0.07, speed * 0.002) : 0;
  });
  return (
    <group ref={root} position={[0, CENTER_ABOVE_WATER, 0]} name="sea-car">
      <VehicleModel id={vehicle.type} tuning={tuning} paint={vehicle.paint} parts={vehicle.parts} lightsEnabled={false} />
      {tuning.wheelPositions.map((w, i) => (
        <group key={i} ref={(g) => void (wheels.current[i] = g)} position={[w[0], tuning.wheelRadius - chassisY, w[2]]}>
          <WheelModel radius={tuning.wheelRadius} tread={treadFor(vehicle.type, vehicle.parts)} />
        </group>
      ))}
      {/* Covers close over the wheel wells, hanging from the fender top. */}
      {tuning.wheelPositions.map((w, i) => (
        <group
          key={`cover-${i}`}
          ref={(g) => void (covers.current[i] = g)}
          position={[(Math.sign(w[0]) || 1) * (Math.abs(w[0]) + 0.05), tuning.wheelRadius - chassisY + 0.44, w[2]]}
          visible={false}
        >
          {/* Flush with the side, from the fender top down to the hull line. */}
          <mesh material={paint} position={[0, -0.34, 0]} scale={[0.035, 0.34, 0.5]} castShadow>
            <sphereGeometry args={[1, 20, 12]} />
          </mesh>
        </group>
      ))}
      {/* The boat bow grows forward out of the nose. */}
      <group ref={bowRef} position={[0, ground + 0.55, L / 2 - 0.3]}>
        <mesh geometry={bow()} material={paint} castShadow />
        <mesh geometry={bow()} material={hullWhite} position={[0, -0.02, 0]} scale={[1.01, 1.04, 1.01]} />
      </group>
      {/* The outboard: it folds down out of the back, its propeller at the water line. */}
      <group ref={motor} position={[0, ground + 0.98, -L / 2 + 0.1]}>
        {/* A big painted cowling standing up behind the tail, easy to see from the chase camera. */}
        <mesh material={paint} position={[0, 0.16, -0.34]} castShadow>
          <boxGeometry args={[0.5, 0.5, 0.56]} />
        </mesh>
        <mesh material={darkTrim} position={[0, 0.43, -0.34]}>
          <boxGeometry args={[0.44, 0.06, 0.5]} />
        </mesh>
        <mesh material={seaStripe} position={[0, 0.16, -0.625]}>
          <boxGeometry args={[0.38, 0.06, 0.01]} />
        </mesh>
        <mesh material={darkTrim} position={[0, -0.12, -0.46]}>
          <boxGeometry args={[0.14, 0.3, 0.16]} />
        </mesh>
        {/* The propeller's hub at the water line: the spinning blades break the surface. */}
        <group ref={prop} position={[0, -0.24, -0.62]}>
          <mesh material={brass} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.09, 0.11, 0.26, 12]} />
          </mesh>
          {[0, 1, 2].map((b) => (
            <mesh key={b} material={brass} rotation={[0.35, 0, (b * Math.PI * 2) / 3]} position={[0, 0, 0]}>
              <boxGeometry args={[0.14, 0.9, 0.035]} />
            </mesh>
          ))}
        </group>
        <mesh ref={plume} material={spray} position={[0, -0.45, -1.7]} rotation={[-Math.PI / 2 - 0.25, 0, 0]}>
          <coneGeometry args={[0.45, 2, 10, 1, true]} />
        </mesh>
      </group>
      {/* Submarine: fins, a sealed glass canopy and a headlight. */}
      <group ref={fins}>
        {[-1, 1].map((s) => (
          <mesh key={s} material={paint} position={[s * 1.25, ground + 0.62, -0.4]} rotation={[0, 0, s * -0.15]}>
            <boxGeometry args={[0.6, 0.05, 0.9]} />
          </mesh>
        ))}
        <mesh material={paint} position={[0, ground + 1.2, -L / 2 + 1.0]}>
          <boxGeometry args={[0.06, 0.55, 0.7]} />
        </mesh>
        {[-0.45, 0.45].map((x) => (
          <mesh key={x} material={lamp} position={[x, ground + 0.6, L / 2 + 0.02]}>
            <sphereGeometry args={[0.08, 10, 8]} />
          </mesh>
        ))}
      </group>
      {/* Sealing glass over the cabin, just over the car's own low canopy. */}
      <mesh ref={canopy} material={glass} position={[0, ground + 0.86, -0.15]} scale={[0.92, 0.42, 1.6]} visible={false}>
        <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh ref={light} material={beam} position={[0, ground + 0.6, L / 2 + 6]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <coneGeometry args={[3, 12, 20, 1, true]} />
      </mesh>
    </group>
  );
}
