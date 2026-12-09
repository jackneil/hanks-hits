"use client";
/**
 * The pull-behind mower's switch (lib/mowerSwitch.ts): one big button while a
 * mower is hitched to the ride you are driving. "🌱 Turn on mower" when it is
 * off, "🛑 Turn mower off" when it is on. J does the same on a keyboard.
 */
import { useEffect } from "react";
import { useActivitiesSession } from "../../lib/activitiesSession";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { hitchedMower, MOWER_KEY, mowerButtonLabel } from "../../lib/mowerSwitch";
import { sounds } from "../../lib/sounds";
import "./mowerButton.css";
import { HudButton } from "./HudButton";

const press = (on: boolean) => useAdventureSession.getState().requestAction("activity:mower", on ? "off" : "on");

export function MowerButton() {
  const mower = useFourWheeler3dStore((s) => hitchedMower(s.progress.adventure, s.mode));
  const saved = useFourWheeler3dStore((s) => s.progress.adventure.activities.mowerOn);
  const live = useActivitiesSession((s) => s.liveActivities?.mowerOn);
  const panel = useAdventureSession((s) => s.panel);
  const on = !!mower && (live ?? saved);
  const paused = useFourWheeler3dStore((s) => s.isPaused);
  const sound = useFourWheeler3dStore((s) => s.progress.settings.soundEnabled);
  // The blades hum while it runs (and the sound setting is on).
  useEffect(() => {
    sounds.setMowerHum(on && !paused && sound);
    return () => sounds.setMowerHum(false);
  }, [on, paused, sound]);
  useEffect(() => {
    if (!mower) return;
    const key = (e: KeyboardEvent) => {
      if (e.code !== MOWER_KEY || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      press(on);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [mower, on]);
  if (!mower || panel) return null;
  return (
    <HudButton
     
      className={`fw-mower-button${on ? " is-on" : ""}`}
      aria-pressed={on}
      onPress={() => press(on)}>
      {mowerButtonLabel(on)}
      <kbd aria-hidden="true">J</kbd>
    </HudButton>
  );
}
export default MowerButton;
