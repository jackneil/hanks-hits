"use client";
import { hasRvRoom, rvRoomKind } from "../lib/rvTownData";
import { getInLabel } from "../lib/sceneryRides";
import { militarySpec } from "../lib/armyCatalog";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import * as THREE from "three";
import { useAdventureSession, type TravelMode } from "../lib/adventureSession";
import { useFourWheeler3dStore } from "../lib/store";
import { DESTINATIONS } from "../lib/destinations";
import {
  propertyDoor,
  propertySlot,
  propertySize,
  PROPERTY_RANGE,
  canBoardPropertyVehicle,
} from "../lib/property";
import { canBoardFleetVehicle } from "../lib/economy";
import { DISPLAY_RANGE, HORSE_RANGE, PLAY_TOYS } from "../lib/interactions";
import { displayLabel, vehicleDisplays } from "../lib/storeDisplays";
import { PLAY_LOCATIONS } from "../lib/activities";
import { LAND_PLOTS } from "../lib/landmarks";
import { rideLabelFor } from "../lib/rideNames";
import { useAimStore } from "../lib/aimTarget";
import type {
  AdventureProgress,
  AdventurePosition,
} from "../lib/adventureTypes";
import type { RailSession } from "../lib/rail";
import { RAIL_BOARD_RANGE } from "../lib/rail";
import { heightAt } from "../lib/terrain";
import { boardReach } from "../lib/transport";

type Marker = {
  id: string;
  label: string;
  icon: string;
  point: AdventurePosition;
  distance: number;
  ready: boolean;
  action: string;
  payload?: string;
  panel?: string;
};
/** Approach and ready ranges are separate; every button carries its own target. */
export function resolveInteractionMarker(
  a: AdventureProgress,
  mode: TravelMode,
  player: AdventurePosition,
  rail: RailSession | null,
): Marker | null {
  if (!["foot", "vehicle", "boat", "deck"].includes(mode)) return null;
  const candidates: Marker[] = [];
  const add = (
    id: string,
    label: string,
    icon: string,
    point: { x: number; y?: number; z: number },
    range: number,
    action: string,
    payload?: string,
    panel?: string,
  ) => {
    const distance = Math.hypot(
      point.x - player.x,
      point.z - player.z,
      point.y === undefined ? 0 : point.y - player.y,
    );
    if (distance <= range + 2)
      candidates.push({
        id,
        label,
        icon,
        point: { ...point, y: point.y ?? heightAt(point.x, point.z) },
        distance,
        ready: distance <= range,
        action,
        payload,
        panel,
      });
  };
  if (mode === "foot") {
    for (const v of Object.values(a.fleet)) {
      const camper = hasRvRoom(v.type);
      if (
        (camper
          ? Object.values(a.fleet).some((parent) => parent.cargo.includes(v.id))
          : !canBoardFleetVehicle(a, v.id)) ||
        !canBoardPropertyVehicle(a, v.id)
      )
        continue;
      if (camper)
        add(
          v.id,
          `Enter ${rvRoomKind(v.type) === "rv" ? "RV" : "camper"}`,
          "⌂",
          v.position,
          8.4,
          "home:camper",
          v.id,
        );
      else
        add(v.id, getInLabel(militarySpec(v.type)?.label ?? rideLabelFor(v)), "↗", v.position, boardReach(v.type), "world:board", v.id);
    }
    // Toys and horses need a bubble too, or a kid never learns they can hop on.
    for (const spot of PLAY_LOCATIONS) {
      const toy = PLAY_TOYS[spot.kind];
      if (toy)
        add(spot.id, toy.label, toy.icon, spot, toy.range, toy.action, spot.id);
    }
    for (const horse of a.horses)
      add(
        horse.id,
        horse.saddle ? "Ride the horse" : "Saddle up",
        "♞",
        horse.position,
        HORSE_RANGE,
        horse.saddle ? "farm:ride" : "farm:saddle",
        horse.id,
      );
    // Store showpieces get a bubble too, so a tap works where there is no E key.
    for (const display of vehicleDisplays())
      add(
        `display:${display.spot.id}`,
        `Look at ${displayLabel(display.spot.item)}`,
        "\u{1F50E}",
        { x: display.x, y: display.y, z: display.z },
        DISPLAY_RANGE,
        "world:view-display",
        display.spot.id,
      );
    if (a.trainOwned && rail)
      add(
        "live-train",
        "Climb aboard train",
        "▥",
        rail.position,
        RAIL_BOARD_RANGE,
        "rail:board",
      );
  }
  if (mode === "foot" || mode === "vehicle")
    for (const plot of LAND_PLOTS) {
      const saved = a.plots[plot.id];
      if (!saved) continue;
      if (!saved.owned) {
        if (mode === "foot")
          add(
            `property:manage:${plot.id}`,
            "Buy this land",
            "⌂",
            plot,
            PROPERTY_RANGE,
            "property:manage",
            plot.id,
          );
        continue;
      }
      for (const slot of [0, 1] as const) {
        if (slot === 1 && !saved.buildings.some((b) => b.slot === 0)) continue;
        const building = saved.buildings.find((b) => b.slot === slot),
          point =
            propertyDoor(a, plot.id, slot) ?? propertySlot(a, plot.id, slot)!;
        if (!building) {
          if (mode === "foot")
            add(
              `property:manage:${plot.id}:${slot}`,
              `Build in spot ${slot + 1}`,
              "⌂",
              point,
              PROPERTY_RANGE,
              "property:manage",
              `${plot.id}:${slot}`,
            );
          continue;
        }
        if (mode === "vehicle" && building.type !== "garage") continue;
        const command =
          mode === "vehicle"
            ? "park"
            : building.type === "garage"
              ? "manage"
              : "enter";
        add(
          `property:${command}:${plot.id}:${slot}`,
          command === "park"
            ? "Park in your garage"
            : building.type === "garage"
              ? "Your garage"
              : "Enter your house",
          "⌂",
          point,
          building.type === "garage" ? PROPERTY_RANGE : 5,
          `property:${command}`,
          `${plot.id}:${slot}`,
        );
      }
      if (mode === "foot")
        add(
          `property:expand:${plot.id}`,
          "Expand your land",
          "⌂",
          { x: plot.x - propertySize(a, plot.id) * 0.55, z: plot.z },
          PROPERTY_RANGE,
          "property:manage",
          plot.id,
        );
    }
  for (const d of DESTINATIONS) {
    if (d.kind === "land") continue; // Property markers above follow actual upgraded slots and signs.
    if (d.kind === "place") continue; // GPS-only pins have no button.
    const action =
      d.kind === "stand"
        ? "hunt:climb"
        : d.kind === "dog"
          ? "dog:feed"
          : d.kind === "wash"
            ? "activity:wash"
            : "panel";
    add(
      d.id,
      d.label,
      d.icon,
      d,
      d.radius,
      action,
      d.id,
      action === "panel" ? (d.kind === "launch" ? "space" : d.kind) : undefined,
    );
  }
  return candidates.sort((a, b) => a.distance - b.distance)[0] ?? null;
}
export function InteractionMarker() {
  const a = useFourWheeler3dStore((s) => s.progress.adventure),
    mode = useFourWheeler3dStore((s) => s.mode);
  // Selectors, not the whole session: the ride writes playerSnapshot ten
  // times a second. The marker is read as the parts it draws (its distance
  // changes on every step and is only used to pick the nearest one), so the
  // ring re-renders when what it shows changes.
  const panel = useAdventureSession((s) => s.panel),
    scope = useAdventureSession((s) => s.scope),
    interacting = useAdventureSession((s) => !!s.interaction);
  const shown = useAdventureSession((s) => {
    const m = resolveInteractionMarker(a, mode, s.playerSnapshot, s.rail);
    return m
      ? JSON.stringify([m.id, m.label, m.icon, m.point.x, m.point.y, m.point.z, m.ready])
      : "";
  });
  // Redraw when the crosshair moves onto or off a ride (see aimedAt below).
  useAimStore((s) => s.targetKey);
  useAimStore((s) => s.active);
  const ring = useRef<THREE.Mesh>(null),
    reduced = useRef(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)"),
      sync = () => {
        reduced.current = query.matches;
      };
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useFrame(({ clock }) => {
    ring.current?.scale.setScalar(
      reduced.current ? 1 : 1 + Math.sin(clock.elapsedTime * 2.3) * 0.05,
    );
  });
  const marker = useMemo(() => {
    if (!shown) return null;
    const [id, label, icon, x, y, z, ready] = JSON.parse(shown) as [
      string, string, string, number, number, number, boolean,
    ];
    return { id, label, icon, point: { x, y, z }, ready };
  }, [shown]);
  // Nothing floats over a raised scope (QA: labels sat on the crosshair).
  if (!marker || panel || scope) return null;
  // The crosshair is on this very ride and its carry button is up: the
  // bubble would sit right behind that button, and the E row still says Ride.
  const aim = useAimStore.getState();
  const aimedAt =
    aim.active && aim.target.kind === "heavy" && aim.target.vehicleId === marker.id;
  const color = marker.ready ? "#e8c879" : "#b6d798";
  const activate = () => {
    const store = useFourWheeler3dStore.getState(),
      s = useAdventureSession.getState();
    if (store.isPaused || !store.hasStarted) return;
    const live = resolveInteractionMarker(
      store.progress.adventure,
      store.mode,
      s.playerSnapshot,
      s.rail,
    );
    if (!live || live.id !== marker.id || !live.ready) {
      store.setHint("Move closer to use this.");
      return;
    }
    if (Math.abs(s.playerSnapshot.speed) > 3) {
      store.setHint("Stop here to use this.");
      return;
    }
    if (live.panel)
      s.openPanel(
        live.panel as Parameters<typeof s.openPanel>[0],
        live.payload,
      );
    else s.requestAction(live.action, live.payload);
  };
  return (
    <group position={[marker.point.x, marker.point.y + 0.06, marker.point.z]}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.5, 1.63, 48]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.8}
          depthWrite={false}
        />
      </mesh>
      {/* When the big use button at the bottom already offers this, the
          floating bubble would only hide behind the tool row: keep the ring. */}
      {!(marker.ready && interacting) && !aimedAt && (
        <Html center position={[0, 2.8, 0]} zIndexRange={[35, 30]}>
          <button
            className="fw-world-bubble"
            onClick={activate}
            aria-label={`${marker.label}${marker.ready ? "" : ". Move closer"}`}
          >
            <span>{marker.icon}</span>
            {marker.label}
            {marker.ready ? <kbd>Use</kbd> : <small>Move closer</small>}
          </button>
        </Html>
      )}
    </group>
  );
}
