"use client";
import { resetActivitiesSession } from "./lib/activitiesSession";

import { useState } from "react";
import { GameShell } from "@/shared/components";
import { FourWheeler3dGame, useFourWheeler3dStore } from ".";
import { useAdventureSession } from "./lib/adventureSession";
import { START_MONEY } from "./lib/constants";

/** Says exactly what Restart wipes, so nobody loses their stuff by surprise. */
export const RESTART_WARNING =
  "Your money goes back to $" +
  START_MONEY.toLocaleString("en-US") +
  " and you go back to the starting spot. All your rides, land, farm fields, and stats reset too. This cannot be undone. Tap Continue to start over, or Keep playing to go back to your ride.";

export default function FourWheeler3dGameShell() {
  const startOver = useFourWheeler3dStore((state) => state.startOver);
  // The site's pause menu (and its header pause button) pauses the ride:
  // before, only Escape paused, so a phone could not pause at all.
  const hasStarted = useFourWheeler3dStore((state) => state.hasStarted);
  const setPaused = useFourWheeler3dStore((state) => state.setPaused);
  const [gameKey, setGameKey] = useState(0);

  // Restart means a brand-new game (Hank's rule): money, rides, land, stats,
  // everything back to day one, and the 3D scene remounted so the physics
  // world starts clean too.
  const restart = () => {
    resetActivitiesSession();
    startOver();
    setGameKey((key) => key + 1);
  };

  return (
    <GameShell
      gameName="Four-Wheeler Adventure 3D"
      appId="four-wheeler-3d"
      headerClassName="fw-shell-header"
      canPause={hasStarted}
      onPause={() => setPaused(true)}
      onResume={() => setPaused(false)}
      onRestart={restart}
      restartLabel="Restart"
      restartConfirmationTitle="Start over from the beginning?"
      restartConfirmLabel="Continue"
      restartConfirmationMessage={RESTART_WARNING}
    >
      <FourWheeler3dGame key={gameKey} />
    </GameShell>
  );
}
