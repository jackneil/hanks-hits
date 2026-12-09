"use client";
import { AtvModel, type VehicleModelProps } from "./AtvModel";
import { LandVehicleModel } from "./LandVehicleModel";
import { TeslaModel } from "./TeslaModel";
import { isTeslaModel } from "../../lib/teslaModels";
import { hasLongBattery } from "../../lib/teslaRoadster";
import * as THREE from "three";
import { parkedPose } from "../../lib/vehicles";
import { CybertruckExtras } from "./CybertruckExtras";
import { HarvesterRig } from "./HarvesterRig";
import { farmAccent } from "./FarmMachineModel";
import { KING, seaAbility } from "../../lib/seaCar";
import { bodyLift } from "../../lib/parts";
import { VehicleBadges } from "./badges";
export { GenericVehicleModel } from "./GenericVehicleModel";
export type { VehicleModelProps };
export { AtvModel, LandVehicleModel };
import { GooseneckHitch } from "./GooseneckHitch";
import { CarDoorModel } from "./CarDoorModel";
import { carDoorSpec } from "../../lib/carDoors";
export type VehicleModelSwitchProps = VehicleModelProps & {
  id: string;
  /** A Farm Equipment store model on this ride (lib/farmModels.ts): its own badges. */
  model?: string;
};
/**
 * Rides drawn with the Tesla Roadster's own body (TeslaModel.tsx), and the
 * picture painted into its paint, if any. Model S, X, Y and King of the Sea
 * all wear the Roadster; King adds the wave.
 */
export function roadsterBodyFor(id: string): { livery?: "wave" } | null {
  if (id === KING) return { livery: "wave" };
  if (id === "tesla" || isTeslaModel(id)) return {};
  return null;
}

function BodyFor({ id, ...props }: VehicleModelSwitchProps) {
  if (id === "atv") return <AtvModel {...props} />;
  // The red showroom car with a Tesla badge (TeslaModel.tsx).
  // With the long-lasting battery: a glowing blue stripe and a MAX badge.
  if (id === "tesla")
    return (
      <>
        <TeslaModel {...props} />
        {hasLongBattery(props.parts) && <MaxBatteryStripe tuning={props.tuning} />}
        {/* The Boat and Boat/Submarine Roadsters: a folded propeller and a white keel. */}
        {seaAbility(id, props.parts).boat && <SeaKit tuning={props.tuning} sub={seaAbility(id, props.parts).sub} />}
      </>
    );
  // Hank: "make every single Tesla look the same, but they all have
  // different speeds". Model S, X and Y wear the Roadster's body.
  if (isTeslaModel(id)) return <TeslaModel {...props} />;
  // Hank's King of the Sea: a Tesla on a boat hull (lib/seaCar.ts).
  // Hank: "exactly like the normal Tesla Roadster, but with a big wave
  // painted on it". The same Roadster body, wheels and sea kit, with the
  // wave painted into the paint (waveLivery.ts).
  if (id === KING)
    return (
      <>
        <TeslaModel {...props} livery={roadsterBodyFor(id)?.livery} />
        {hasLongBattery(props.parts) && <MaxBatteryStripe tuning={props.tuning} />}
        <SeaKit tuning={props.tuning} sub={seaAbility(id, props.parts).sub} />
      </>
    );
  // The Cybertruck: steel body plus its screens and the sliding vault cover.
  if (id === "cybertruck")
    return (
      <>
        <LandVehicleModel id={id} {...props} />
        <CybertruckExtras lift={bodyLift({ parts: props.parts ?? [] }, props.tuning.wheelRadius)} />
      </>
    );
  // The combines: their reel, pipe and grain tank move (HarvesterRig.tsx).
  if (id === "combine" || id === "bigcombine")
    return (
      <>
        <LandVehicleModel id={id} {...props} />
        <HarvesterRig type={id} lift={bodyLift({ parts: props.parts ?? [] }, props.tuning.wheelRadius)} driven={props.detail !== "parked"} accent={farmAccent(id)} />
      </>
    );
  return <LandVehicleModel id={id} {...props} />;
}
let maxBadge: THREE.MeshStandardMaterial | null = null;
function maxBadgeMaterial() {
  if (maxBadge) return maxBadge;
  maxBadge = new THREE.MeshStandardMaterial({ color: "#7cc8ff", transparent: true, roughness: 0.3 });
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 48;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#0b2a4a";
    ctx.fillRect(0, 0, 128, 48);
    ctx.fillStyle = "#7cc8ff";
    ctx.font = "900 34px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("MAX", 64, 37);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    maxBadge.map = t;
    maxBadge.color.set("#ffffff");
    maxBadge.emissive.set("#2a9bff");
    maxBadge.emissiveMap = t;
    maxBadge.emissiveIntensity = 0.6;
  }
  return maxBadge;
}

/** The long-lasting battery's look: a glowing blue sill stripe each side and a MAX badge on the back. */
function MaxBatteryStripe({ tuning }: { tuning: VehicleModelProps["tuning"] }) {
  const pose = parkedPose(tuning);
  const ground = -tuning.chassis.height / 2 - pose.suspension - tuning.wheelRadius;
  return (
    <group name="max-battery-stripe">
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.985, ground + 0.3, 0]}>
          <boxGeometry args={[0.02, 0.025, 1.9]} />
          <meshStandardMaterial color="#7cc8ff" emissive="#2a9bff" emissiveIntensity={2.4} toneMapped={false} />
        </mesh>
      ))}
      <mesh position={[0.62, ground + 0.78, -tuning.chassis.length / 2 - 0.02]} rotation={[0, Math.PI, 0]} material={maxBadgeMaterial()}>
        <planeGeometry args={[0.3, 0.11]} />
      </mesh>
    </group>
  );
}

const seaKitMaterials = {
  brass: new THREE.MeshStandardMaterial({ color: "#d9b25a", metalness: 0.85, roughness: 0.25 }),
  keel: new THREE.MeshPhysicalMaterial({ color: "#f1f5f8", roughness: 0.35, clearcoat: 0.8 }),
  sub: new THREE.MeshStandardMaterial({ color: "#7de8ff", emissive: "#2ad4ff", emissiveIntensity: 1.6, toneMapped: false }),
};
/** How you can tell a sea Roadster on land: a folded brass propeller at the back and a white keel strip. */
function SeaKit({ tuning, sub }: { tuning: VehicleModelProps["tuning"]; sub: boolean }) {
  const pose = parkedPose(tuning);
  const ground = -tuning.chassis.height / 2 - pose.suspension - tuning.wheelRadius;
  const back = -tuning.chassis.length / 2;
  return (
    <group name="sea-kit">
      <mesh material={seaKitMaterials.brass} position={[0, ground + 0.42, back - 0.06]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.06, 0.09, 0.16, 10]} />
      </mesh>
      {[0, 1, 2].map((b) => (
        <mesh key={b} material={seaKitMaterials.brass} position={[0, ground + 0.42, back - 0.12]} rotation={[0, 0, (b * Math.PI * 2) / 3]}>
          <boxGeometry args={[0.07, 0.34, 0.02]} />
        </mesh>
      ))}
      <mesh material={seaKitMaterials.keel} position={[0, ground + 0.24, 0]}>
        <boxGeometry args={[0.5, 0.04, tuning.chassis.length * 0.8]} />
      </mesh>
      {sub &&
        [-1, 1].map((s) => (
          <mesh key={s} material={seaKitMaterials.sub} position={[s * 1.0, ground + 0.36, 0]}>
            <boxGeometry args={[0.02, 0.025, 2.2]} />
          </mesh>
        ))}
    </group>
  );
}

export function VehicleModel({ id, model, ...props }: VehicleModelSwitchProps) {
  if (id === "foot") return null;
  // Every ride wears its real brand badge (lib/brands.ts, badges.tsx).
  return (
    <group name={`ride-${id}`}>
      <BodyFor id={id} {...props} />
      <VehicleBadges id={id} model={model} />
      {/* The gooseneck ball in a pickup's bed (lib/gooseneck.ts). */}
      <GooseneckHitch id={id} tuning={props.tuning} />
      {/* Doors, trunk and frunk that open, the cabin screens and the riders (lib/carDoors.ts). */}
      {props.rvId && carDoorSpec(id) && (
        <CarDoorModel
          type={id}
          fleetId={props.rvId}
          paint={props.paint}
          mud={props.mud}
          lift={carDoorSpec(id)!.body === "built" ? bodyLift({ parts: props.parts ?? [] }, props.tuning.wheelRadius) : 0}
          driven={props.detail !== "parked"}
        />
      )}
    </group>
  );
}
export default VehicleModel;
