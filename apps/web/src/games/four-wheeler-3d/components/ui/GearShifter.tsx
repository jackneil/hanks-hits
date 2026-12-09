"use client";

/**
 * The gear shifter, laid out like the stick in a real truck.
 *
 * HIGH on top, LOW on the left, DRIVE in the middle, NEUTRAL on the right and
 * REVERSE on the bottom. The gear you are in glows. It only shows up while
 * you are actually driving something with wheels, because a boat, a horse and
 * a pair of boots have no gears.
 */

import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { GEAR_LABELS, type Gear } from "../../lib/gears";

function GearButton({
  gear,
  active,
  onPick,
}: {
  gear: Gear;
  active: boolean;
  onPick: (gear: Gear) => void;
}) {
  const { name, hint } = GEAR_LABELS[gear];
  return (
    <button
      type="button"
      className={`fw-gear fw-gear-${gear}${active ? " fw-gear-on" : ""}`}
      aria-pressed={active}
      aria-label={`Shift into ${name}`}
      onClick={() => onPick(gear)}
    >
      <strong>{name}</strong>
      <small>{hint}</small>
    </button>
  );
}

export function GearShifter() {
  const gear = useAdventureSession((s) => s.gear);
  const setGear = useAdventureSession((s) => s.setGear);
  const mode = useFourWheeler3dStore((s) => s.mode);

  // Wheels only. Boats, planes, horses and walking have no shifter.
  if (mode !== "vehicle") return null;

  return (
    <div className="fw-shifter" role="group" aria-label="Gear shifter">
      <GearButton gear="high" active={gear === "high"} onPick={setGear} />
      <GearButton gear="low" active={gear === "low"} onPick={setGear} />
      <GearButton gear="drive" active={gear === "drive"} onPick={setGear} />
      <GearButton gear="neutral" active={gear === "neutral"} onPick={setGear} />
      <GearButton gear="reverse" active={gear === "reverse"} onPick={setGear} />
    </div>
  );
}

export default GearShifter;
