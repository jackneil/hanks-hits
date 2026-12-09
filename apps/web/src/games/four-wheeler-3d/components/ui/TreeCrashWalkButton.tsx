"use client";

/**
 * After a tree crash you limp back to your ride on your own. This big button
 * at the bottom of the screen hands the walking back to the kid ("Take Over"),
 * offers to walk them back again ("Walk me back"), and once they are beside
 * the ride, puts them right back on it ("Hop on"), even if a log is closer.
 */
import { useFourWheeler3dStore } from "../../lib/store";
import { useThrottledPlayerSnapshot } from "../../lib/gameContext";
import {
  crashRideId,
  resumeWalk,
  takeOverWalk,
  useTreeCrash,
} from "../../lib/treeCrashSession";
import { boardVehicle } from "../AdventureRuntime";

const big: React.CSSProperties = {
  minHeight: 52,
  minWidth: 150,
  fontSize: 18,
  fontWeight: 800,
};
/** Close enough to the ride to climb on (boarding reaches 8.4 m). */
const HOP_ON_RANGE = 4;

export function TreeCrashWalkButton() {
  const walk = useTreeCrash((s) => s.walk);
  const onFoot = useFourWheeler3dStore((s) => s.mode === "foot");
  const at = useThrottledPlayerSnapshot(4);
  const rideId = crashRideId();
  const ride = useFourWheeler3dStore((s) =>
    rideId ? s.progress.adventure.fleet[rideId] : null,
  );
  if (!onFoot || !walk) return null;
  if (
    ride &&
    rideId &&
    Math.hypot(ride.position.x - at.x, ride.position.z - at.z) <= HOP_ON_RANGE
  )
    return (
      <button style={big} onClick={() => boardVehicle(rideId)}>
        🛞 Hop on
      </button>
    );
  return walk === "auto" ? (
    <button style={big} onClick={takeOverWalk} aria-label="Take over walking">
      🚶 Take Over
    </button>
  ) : (
    <button
      style={big}
      onClick={resumeWalk}
      aria-label="Walk me back to my ride"
    >
      🧭 Walk me back
    </button>
  );
}

export default TreeCrashWalkButton;
