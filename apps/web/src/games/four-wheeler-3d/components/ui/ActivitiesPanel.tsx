"use client";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { useActivitiesSession } from "../../lib/activitiesSession";
import { hitchedMower, mowerButtonLabel } from "../../lib/mowerSwitch";
import { PLAY_LOCATIONS, NOZZLE, cutGrassCount } from "../../lib/activities";
import { PLAY_TOYS } from "../../lib/interactions";
import { LANDMARKS } from "../../lib/landmarks";
import { useCoarsePointer } from "@/shared/hooks/useCoarsePointer";
import { ActionButton, HudButton } from "./HudButton";
import { isCoarsePointer } from "@/shared/hooks/useCoarsePointer";
const request = (name: string, payload?: string) =>
  useAdventureSession.getState().requestAction(`activity:${name}`, payload);
export function ActivitiesPanel() {
  const a = useFourWheeler3dStore((s) => s.progress.adventure),
    mode = useFourWheeler3dStore((s) => s.mode),
    pos = useAdventureSession((s) => s.playerSnapshot),
    live = useActivitiesSession((s) => s.liveActivities),
    nozzle = useActivitiesSession((s) => s.nozzle);
  // The T key hint is for a keyboard; a finger taps the button.
  const keyHint = useCoarsePointer() ? "" : " (T)";
  const act = live ?? a.activities,
    car = a.fleet[a.activeVehicleId ?? ""];
  const near = (p: { x: number; z: number }, r = 10) =>
    Math.hypot(pos.x - p.x, pos.z - p.z) < r;
  return (
    <div>
      <p className="fw-muted">
        Bring a trailer to haul your vehicles, mow the lawn, or head to the
        recreation yard south of the garage.
      </p>
      <div className="fw-build-list">
        <button disabled={mode !== "vehicle"} onClick={() => request("hitch")}>
          {car?.hitch ? `Detach trailer${keyHint}` : `Hitch nearby equipment${keyHint}`}
        </button>
        <button onClick={() => request("load")}>
          {["vehicle", "boat"].includes(mode)
            ? "Load vehicle onto trailer"
            : "Unload nearby trailer"}
        </button>
        <button
          disabled={!hitchedMower(a, mode)}
          onClick={() => request("mower", act.mowerOn ? "off" : "on")}
        >
          {mowerButtonLabel(!!hitchedMower(a, mode) && act.mowerOn)}
        </button>
        <button
          disabled={act.plowVehicleId !== car?.id}
          onClick={() => request("plow")}
        >
          {act.plowDown ? "Raise plow and dump snow" : "Lower snow plow"}
        </button>
      </div>
      {act.plowVehicleId === car?.id && (
        <p role="status">
          Plow load: {Math.round(act.plowLoad * 20)}%{" "}
          {act.plowLoad >= 4.6 ? " · Raise the plow to keep driving" : ""}
        </p>
      )}
      <p>
        {cutGrassCount(act.cutGrass)} grass patches cut. Grass grows back after
        four game days.
      </p>
      <h3>Water works</h3>
      <div className="fw-build-list">
        <button
          disabled={!near(LANDMARKS.carWash, 5) || mode !== "vehicle"}
          onClick={() => request("wash")}
        >
          Wash vehicle and trailer
        </button>
        <button
          disabled={!nozzle && (mode !== "foot" || !near(NOZZLE, 6.12))}
          onClick={() => request("nozzle")}
        >
          {nozzle ? "Return hose" : "Pick up car-wash hose"}
        </button>
        {car?.type === "firetruck" && (
          <>
            <button
              disabled={!near(LANDMARKS.hydrant, 9.73)}
              onClick={() => request("fill")}
            >
              Fill water tank
            </button>
            <button
              disabled={a.fireWater < 3}
              onClick={() => request("fire-spray")}
            >
              Spray water · {a.fireWater}% left
            </button>
            <button onClick={() => request("ladder")}>
              {a.ladderRaised ? "Lower ladder" : "Raise ladder"}
            </button>
          </>
        )}
      </div>
      <h3>Playground</h3>
      <div className="fw-build-list">
        {/* Every toy you are standing near, so touch players get the same fun as the E key. */}
        {PLAY_LOCATIONS.filter(
          (p) => PLAY_TOYS[p.kind] && near(p, PLAY_TOYS[p.kind].range),
        ).map((p) => (
          <button
            key={p.id}
            disabled={mode !== "foot"}
            onClick={() =>
              useAdventureSession
                .getState()
                .requestAction(PLAY_TOYS[p.kind].action, p.id)
            }
          >
            {PLAY_TOYS[p.kind].icon} {PLAY_TOYS[p.kind].label}
            {p.id.startsWith("winter") ? " (winter)" : ""}
          </button>
        ))}
        <button
          onClick={() =>
            useAdventureSession.getState().setWaypoint({
              id: "playground",
              label: "Recreation yard",
              x: -484,
              z: 33,
            })
          }
        >
          Navigate to playground
        </button>
      </div>
      <p>
        {isCoarsePointer()
          ? "Walk up to any toy in the yard and tap its button to play with it."
          : "Walk up to any toy in the yard and press E to play with it."}{" "}
        Walk into a ball to kick it, and goals earn $100. Step onto the trampoline to
        bounce. Goals scored: {a.activities.goals}.
      </p>
    </div>
  );
}
/**
 * Small live controls remain reachable after the panel closes. They render as
 * plain buttons inside the HUD's context row, so on a phone they sit in the
 * slot the shared layout keeps clear of the thumb controls.
 */
export function ActivitiesControls() {
  const nozzle = useActivitiesSession((s) => s.nozzle);
  const car = useFourWheeler3dStore(
    (s) =>
      s.progress.adventure.fleet[s.progress.adventure.activeVehicleId ?? ""],
  );
  if (!nozzle && car?.type !== "firetruck") return null;
  return (
    <>
      {nozzle ? (
        <button
          className="fw-primary"
          aria-label="Hold to spray hose"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            request("spray-start");
          }}
          onPointerUp={() => request("spray-stop")}
          onPointerCancel={() => request("spray-stop")}
          onLostPointerCapture={() => request("spray-stop")}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") request("spray-start");
          }}
          onKeyUp={() => request("spray-stop")}
          onBlur={() => request("spray-stop")}
        >
          Hold to spray
        </button>
      ) : (
        <ActionButton className="fw-primary" onPress={() => request("fire-spray")}>
          Spray water
        </ActionButton>
      )}
      <HudButton
        onPress={() => useAdventureSession.getState().openPanel("activities")}
      >
        Equipment
      </HudButton>
    </>
  );
}
