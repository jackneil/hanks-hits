"use client";
/**
 * The live 3D preview in the Mudfest Mud Shop: the kid's own ride on a
 * muddy turntable, with every part on it, updating the moment a part is
 * bought. Big tires and lifts show for real (ViewerStage uses the lifted
 * tuning), so a truck on 66s and monster shocks really looks the part.
 */
import { Canvas, useFrame } from "@react-three/fiber";
import { ContactShadows } from "@react-three/drei";
import { useRef } from "react";
import type * as THREE from "three";
import type { FleetVehicle } from "../../lib/adventureTypes";
import { ViewerStage } from "./VehicleViewer";

/** Slowly turns the ride so the kid sees every side. */
function Turntable({ children }: { children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (g.current) g.current.rotation.y += Math.min(dt, 0.1) * 0.45;
  });
  return <group ref={g}>{children}</group>;
}

export function MudPreview({ vehicle }: { vehicle: FleetVehicle }) {
  return (
    <div
      style={{ height: 240, borderRadius: 14, overflow: "hidden", margin: "8px 0" }}
      aria-label={`3D preview of your ${vehicle.type} with its mud parts`}
      role="img"
    >
      <Canvas dpr={[1, 1.5]} camera={{ position: [5.2, 2.4, 5.6], fov: 36 }}>
        <color attach="background" args={["#3b2d22"]} />
        <ambientLight intensity={1.15} />
        <directionalLight position={[5, 7, 4]} intensity={2.6} />
        <directionalLight position={[-5, 3, -2]} intensity={1.1} color="#ffd9a8" />
        <Turntable>
          <ViewerStage
            key={`${vehicle.type}:${vehicle.parts.join(",")}`}
            vehicleKey={vehicle.type}
            paint={vehicle.paint}
            parts={vehicle.parts}
          />
        </Turntable>
        {/* A muddy shop floor. */}
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[7, 40]} />
          <meshStandardMaterial color="#4a3423" roughness={0.75} />
        </mesh>
        <ContactShadows position={[0, 0.01, 0]} opacity={0.7} scale={12} blur={2.2} far={4} />
      </Canvas>
    </div>
  );
}
