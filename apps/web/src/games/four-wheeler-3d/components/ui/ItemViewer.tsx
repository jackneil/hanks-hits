"use client";

/**
 * The look-at window for one thing in a shop.
 *
 * Hank asked that clicking anything shows "all the views, how good it is, and
 * what it can do". So this spins the real package on a turntable, says what it
 * is in plain words, and draws a bar for every number the game actually has.
 *
 * Rides keep their own window (VehicleViewer); this one is for the packages on
 * the shelves. Buying happens at the bottom of the screen, beside the store
 * name, which is where the kid asked for it.
 */

import { useEffect, useMemo } from "react";
import { Canvas } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";

import { itemDetails, type ItemDetails } from "../../lib/storeShelves";
import { BOXY, ROUND, SHAPE_SIZE, silhouette } from "../StoreShelves";
import { combine } from "../models/modelGeometry";
import { StudioEnvironment } from "../models/StudioEnvironment";

/** One package standing on the studio floor, sized to fill the window. */
function ItemStage({ details }: { details: ItemDetails }) {
  const shape = details.shape ?? "box";
  const [width, height, depth] = SHAPE_SIZE[shape];
  // Frame on the biggest side, so a fishing rod and a can both fill the shot
  // without the tall ones growing out the top of the window.
  const fit = 1.1 / Math.max(0.3, width, height, depth);
  const merged = useMemo(
    () =>
      BOXY.includes(shape) || ROUND.includes(shape)
        ? null
        : combine(silhouette(shape)),
    [shape],
  );
  return (
    <group scale={fit} position={[0, 0, 0]}>
      {merged ? (
        <mesh geometry={merged} castShadow dispose={null}>
          <meshStandardMaterial color={details.color} roughness={0.7} />
        </mesh>
      ) : (
        <mesh position={[0, height / 2, 0]} castShadow>
          {ROUND.includes(shape) ? (
            <cylinderGeometry args={[width / 2, width / 2, height, 16]} />
          ) : (
            <boxGeometry args={[width, height, depth]} />
          )}
          <meshStandardMaterial color={details.color} roughness={0.75} />
        </mesh>
      )}
    </group>
  );
}

const closeButton: React.CSSProperties = {
  minHeight: 52,
  minWidth: 52,
  padding: "12px 14px",
  borderRadius: 14,
  border: "1px solid #7f8f78",
  background: "#33473a",
  color: "#f6f1e2",
  font: "700 22px system-ui",
  cursor: "pointer",
};

/** The window itself: the thing on a turntable, what it does, how good it is. */
export function ItemViewer({
  offerId,
  onClose,
}: {
  offerId: string;
  onClose: () => void;
}) {
  const details = useMemo(() => itemDetails(offerId), [offerId]);
  useEffect(() => {
    // Escape closes, without the game seeing the key underneath.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      onClose();
      e.stopPropagation();
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  if (!details) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Look at the ${details.label}`}
      className="fw-item-viewer"
    >
      <section>
        <header>
          <div>
            <small>LOOK AT IT</small>
            <h3>
              <span aria-hidden="true">{details.emoji}</span> {details.label}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the look-at window"
            style={closeButton}
          >
            ×
          </button>
        </header>
        <div className="fw-item-stage">
          <Canvas
            dpr={[1, 1.5]}
            camera={{ position: [2.4, 1.6, 2.8], fov: 34 }}
          >
            <color attach="background" args={["#243029"]} />
            <StudioEnvironment />
            {/* Soft studio light: one key, one fill, one rim. */}
            <ambientLight intensity={1.2} />
            <directionalLight position={[4, 6, 3]} intensity={2.4} />
            <directionalLight
              position={[-4, 3, -2]}
              intensity={1.2}
              color="#bcd4d8"
            />
            <ItemStage details={details} />
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[4, 36]} />
              <meshStandardMaterial color="#33423a" roughness={1} />
            </mesh>
            <ContactShadows
              position={[0, 0.01, 0]}
              opacity={0.65}
              scale={6}
              blur={2.2}
              far={3}
              resolution={512}
            />
            <OrbitControls
              autoRotate
              autoRotateSpeed={1.1}
              enablePan={false}
              minDistance={1.6}
              maxDistance={6}
              minPolarAngle={0.4}
              maxPolarAngle={Math.PI * 0.49}
              target={[0, 0.45, 0]}
            />
          </Canvas>
        </div>
        <p className="fw-item-price">
          ${details.price.toLocaleString("en-US")}
        </p>
        <h4>What it does</h4>
        <p className="fw-item-does">{details.does}</p>
        {details.bars.length > 0 && (
          <>
            <h4>How good it is</h4>
            <ul className="fw-item-bars">
              {details.bars.map((bar) => (
                <li key={bar.label}>
                  <span>{bar.label}</span>
                  <i>
                    <b style={{ width: `${bar.percent}%` }} />
                  </i>
                  <strong>{bar.value}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
        <p className="fw-item-note">
          Drag to spin it. The store always keeps one, so you can never buy the
          last one.
        </p>
      </section>
    </div>
  );
}

export default ItemViewer;
