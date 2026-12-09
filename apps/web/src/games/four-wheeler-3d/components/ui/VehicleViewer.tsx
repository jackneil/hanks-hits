"use client";
import { brandName } from "../../lib/brands";
import { RoadsterCard, TeslaModelCard } from "./RoadsterCard";
import { useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import { VehicleModel } from "../models";
import { WheelModel, treadFor, rimColorFor } from "../models/WheelModel";
import { TransportModel } from "../models/TransportModel";
import { StudioEnvironment } from "../models/StudioEnvironment";
import {
  liftedTuning,
  parkedPose,
  tuningFor,
  VEHICLE_IDS,
  wheelRadiusAt,
} from "../../lib/vehicles";
import {
  AIR_VEHICLES,
  BIKES,
  isAirVehicle,
  isWaterVehicle,
  STORE_CATALOGS,
  WATER_VEHICLES,
} from "../../lib/catalog";
import { defaultPaintFor } from "../../lib/paint";
import { displaySpeedMph } from "../../lib/displaySpeed";
import { transportTuning } from "../../lib/transport";
import { liftProfile, PARTS } from "../../lib/parts";
import { useFourWheeler3dStore } from "../../lib/store";

/** Every drivable thing, in the order the kid flips through them. */
export const VIEWER_KEYS: string[] = [
  ...VEHICLE_IDS.filter((id) => id !== "foot"),
  ...WATER_VEHICLES,
  ...AIR_VEHICLES,
];

// One flat list of shop offers so a name and a price never have to be guessed.
const OFFERS = Object.values(STORE_CATALOGS).flat();
const offerFor = (key: string) => OFFERS.find((o) => o.key === key);

/** The shop name for a ride, falling back to its tuning label. */
export function viewerLabel(key: string): string {
  return offerFor(key)?.label ?? tuningFor(key).label;
}
/** Sticker price, which the shop knows and the tuning table backs up. */
export function viewerPrice(key: string): number {
  return offerFor(key)?.price ?? tuningFor(key).price;
}

/** The fast street cars roll on slicks instead of trail knobbies. */

const twoWheeled = (key: string) =>
  key === "moto" || key === "bike" || BIKES.some(([id]) => id === key);

/** How big to draw a ride and where its middle lands, so framing stays steady. */
function stageFraming(vehicleKey: string) {
  const craft = isAirVehicle(vehicleKey) || isWaterVehicle(vehicleKey);
  const tuning = tuningFor(vehicleKey);
  const pose = parkedPose(tuning);
  const length = craft
    ? transportTuning(vehicleKey).length
    : tuning.chassis.length;
  // Frame on the biggest dimension, so a tall monster truck still fits.
  const tall = craft ? 3 : (pose.chassisY + tuning.chassis.height / 2) * 1.9;
  const fit = 5.6 / Math.max(3, length, tall);
  return {
    craft,
    tuning,
    pose,
    fit,
    center: fit * (craft ? 1 : pose.chassisY),
  };
}

/** One ride on a turntable, sitting on its wheels on the studio floor. */
export function ViewerStage({
  vehicleKey,
  paint,
  parts,
  model,
}: {
  vehicleKey: string;
  paint: string;
  parts: string[];
  model?: string;
}) {
  const { craft, tuning: stock, fit } = stageFraming(vehicleKey);
  // Lift kits and big tires show for real: taller springs, bigger wheels.
  const tuning = useMemo(
    () => (craft ? stock : liftedTuning(stock, liftProfile({ parts }))),
    [craft, stock, parts],
  );
  const pose = parkedPose(tuning);
  const two = twoWheeled(vehicleKey);
  return (
    <group scale={fit}>
      <group position={[0, craft ? 0.6 : pose.chassisY, 0]}>
        {craft ? (
          <TransportModel type={vehicleKey} paint={paint} />
        ) : (
          <>
            <VehicleModel
              id={vehicleKey}
              model={model}
              tuning={tuning}
              paint={paint}
              parts={parts}
              detail="parked"
              lightsEnabled={false}
            />
            {tuning.wheelPositions.map((mount, i) =>
              two && i % 2 ? null : (
                <group
                  key={i}
                  position={[
                    two ? 0 : mount[0],
                    mount[1] - pose.suspension,
                    mount[2],
                  ]}
                >
                  <WheelModel
                    radius={wheelRadiusAt(tuning, i)}
                    // Bought tires show up here too, so the kid sees them.
                    tread={treadFor(vehicleKey, parts)} rim={rimColorFor(vehicleKey)}
                  />
                </group>
              ),
            )}
          </>
        )}
      </group>
    </group>
  );
}

const buttonStyle: React.CSSProperties = {
  minHeight: 52,
  minWidth: 52,
  flex: "1 1 auto",
  padding: "12px 14px",
  borderRadius: 14,
  border: "1px solid #7f8f78",
  background: "#33473a",
  color: "#f6f1e2",
  font: "700 16px system-ui",
  cursor: "pointer",
};

/** A showpiece on a store pad: its own paint, its own parts, its own price. */
export type ViewerPreset = {
  paint?: string;
  parts?: string[];
  /** Sticker price, which for a built ride is the lot price plus the markup. */
  price?: number;
  /** A Farm Equipment store model on this ride (lib/farmModels.ts): its name and badges. */
  model?: string;
};

/**
 * A big "look at my ride" window: one vehicle spinning on a turntable, with
 * arrows to walk the whole roster. Drag to spin it yourself.
 */
export function VehicleViewer({
  startKey,
  onClose,
  preset,
  onBuy,
}: {
  startKey: string;
  onClose: () => void;
  /** Shows this exact build instead of the kid's own ride, for one key. */
  preset?: ViewerPreset;
  onBuy?: () => void;
}) {
  const start = Math.max(0, VIEWER_KEYS.indexOf(startKey));
  const [index, setIndex] = useState(start);
  const fleet = useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  const vehicleKey = VIEWER_KEYS[index] ?? VIEWER_KEYS[0];
  // Show the kid's own ride when they own one, bolt-ons and paint included.
  const owned = useMemo(
    () => Object.values(fleet).find((v) => v.type === vehicleKey),
    [fleet, vehicleKey],
  );
  // A showpiece wins over the kid's own ride, but only on the page it is on:
  // arrow away and the viewer goes back to showing what they already own.
  const showcase = preset && vehicleKey === startKey ? preset : null;
  const paint =
    showcase?.paint ??
    owned?.paint ??
    offerFor(vehicleKey)?.color ??
    defaultPaintFor(vehicleKey);
  const parts = showcase?.parts ?? owned?.parts ?? [];
  const price = showcase?.price ?? viewerPrice(vehicleKey);
  const step = (delta: number) =>
    setIndex((i) => (i + delta + VIEWER_KEYS.length) % VIEWER_KEYS.length);
  useEffect(() => {
    // Arrows flip rides and Escape closes, without the game seeing the key.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else return;
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  });
  const framing = stageFraming(vehicleKey);
  const partLabels = parts
    .map((id) => PARTS.find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => `${p!.emoji} ${p!.label}`);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Look at the ${viewerLabel(vehicleKey)}`}
      style={{
        position: "fixed",
        inset: 0,
        // Under the hint toast (60), so a message like "you need more money"
        // is still readable while this window is open.
        zIndex: 55,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0b120ecc",
        padding: 12,
        // The HUD around it lets clicks fall through by default, but this
        // window is a real window: it catches the drag that spins the ride.
        pointerEvents: "auto",
      }}
    >
      <section
        style={{
          width: "min(560px, 100%)",
          maxHeight: "94vh",
          overflowY: "auto",
          background: "#1d2a24",
          border: "1px solid #7f8f78",
          borderRadius: 20,
          padding: 16,
          color: "#f6f1e2",
          font: "500 15px system-ui",
        }}
      >
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
          }}
        >
          <div>
            <small style={{ letterSpacing: "0.16em", color: "#d8c28e" }}>
              LOOK AT EVERY RIDE
            </small>
            <h3 style={{ margin: "6px 0", font: "800 22px system-ui" }}>
              {(showcase?.model && brandName(showcase.model)) || viewerLabel(vehicleKey)}
            </h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Close the vehicle viewer"
            style={{ ...buttonStyle, flex: "0 0 auto", fontSize: 22 }}
          >
            ×
          </button>
        </header>
        <div
          style={{
            height: 260,
            borderRadius: 14,
            overflow: "hidden",
            touchAction: "none",
          }}
        >
          <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [4.8, 2.6, 5.6], fov: 34 }}
          >
            <color attach="background" args={["#243029"]} />
            <StudioEnvironment />
            {/* Soft studio light: one key, one fill, one rim. */}
            <ambientLight intensity={1.1} />
            <directionalLight position={[5, 7, 4]} intensity={2.6} />
            <directionalLight
              position={[-5, 3, -2]}
              intensity={1.3}
              color="#bcd4d8"
            />
            <directionalLight
              position={[0, 2, -6]}
              intensity={0.9}
              color="#ffe3b0"
            />
            <ViewerStage
              key={vehicleKey}
              vehicleKey={vehicleKey}
              model={showcase?.model}
              paint={paint}
              parts={parts}
            />
            {/* A dim studio floor, so the contact shadow has something to land on. */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
              <circleGeometry args={[7, 40]} />
              <meshStandardMaterial color="#33423a" roughness={1} />
            </mesh>
            <ContactShadows
              position={[0, 0.01, 0]}
              opacity={0.7}
              scale={14}
              blur={2.4}
              far={5}
              resolution={512}
            />
            <OrbitControls
              autoRotate
              autoRotateSpeed={0.9}
              enablePan={false}
              minDistance={4}
              maxDistance={14}
              minPolarAngle={0.5}
              maxPolarAngle={Math.PI * 0.49}
              target={[0, framing.center, 0]}
            />
          </Canvas>
        </div>
        <p style={{ margin: "10px 0 4px" }}>
          ${price.toLocaleString("en-US")} · {displaySpeedMph(vehicleKey)} mph
          top speed
        </p>
        {vehicleKey === "tesla" && <RoadsterCard />}
        <TeslaModelCard id={vehicleKey} />
        <p style={{ margin: "0 0 10px", color: "#cfd8c6" }}>
          {partLabels.length
            ? `Bolted on: ${partLabels.join(", ")}`
            : owned
              ? "No parts bolted on yet."
              : "You do not own this one yet."}
        </p>
        {showcase && onBuy && (
          <button
            onClick={onBuy}
            style={{
              ...buttonStyle,
              width: "100%",
              minHeight: 60,
              marginBottom: 10,
              background: "#2f7a3f",
              border: "1px solid #9fd6a5",
              font: "800 20px system-ui",
            }}
          >
            🛒 Buy for ${price.toLocaleString("en-US")}
          </button>
        )}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button onClick={() => step(-1)} style={buttonStyle}>
            ⬅️ Before
          </button>
          <button onClick={() => step(1)} style={buttonStyle}>
            Next ➡️
          </button>
        </div>
        <p style={{ margin: "10px 0 0", color: "#a9b5a3", fontSize: 13 }}>
          Ride {index + 1} of {VIEWER_KEYS.length}. Drag to spin it. Pinch or
          scroll to get closer.
        </p>
      </section>
    </div>
  );
}

export default VehicleViewer;
