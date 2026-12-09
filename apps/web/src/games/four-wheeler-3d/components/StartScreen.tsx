"use client";
import { useFourWheeler3dStore } from "../lib/store";
import "./ui/adventure.css";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";
import { useCoarsePointer } from "@/shared/hooks/useCoarsePointer";
import { useCallback, useState } from "react";
import { PlayChoice, type PlayView } from "./multiplayer/PlayChoice";

export function StartScreen() {
  const start = useFourWheeler3dStore((s) => s.setHasStarted),
    p = useFourWheeler3dStore((s) => s.progress);
  // A phone sees the on-screen controls note instead of the key chips.
  const isCoarse = useCoarsePointer();
  // Hank: tapping Start shows the three ways to play, before the world
  // starts (components/multiplayer/PlayChoice.tsx).
  const [view, setView] = useState<PlayView | "start">("start");
  const begin = useCallback(() => start(true), [start]);
  const menu = view === "menu" || view === "start";
  return (
    <div
      className="fw-start"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Hank County"
    >
      <div className="fw-start-content">
        <div className="fw-start-eyebrow">
          <span /> A WORLD OF YOUR OWN
        </div>
        {menu && (
          <h1>
            HANK
            <br />
            <span>COUNTY</span>
          </h1>
        )}
        {menu && (
          <>
            <p className="fw-start-lead">The trail is only the beginning.</p>
            <p className="fw-start-description">
              A four-wheeler, your best friend, and a whole county waiting outside.
              Ride, hunt, fish, race, build, and see where the day takes you.
            </p>
          </>
        )}
        <ReadAloudButton
          className="fw-start-narration"
          text={
            view === "start"
              ? "Welcome to Hank County. Tap Start your adventure, then pick how to play: by yourself, with friends, or with everybody. On a phone, hold Gas to drive and use the left and right arrows to steer. Tap Use beside a ride or building. On a keyboard, use the arrow keys to drive, E to use something, M for your map, and P for your phone."
              : menu
              ? "Pick how to play. Play by myself is just you. Play with friends gives you a secret six number PIN to share, or lets you type a friend's PIN. Play with everybody puts you in a big world with other players. On a phone, hold Gas to drive and use the left and right arrows to steer. On a keyboard, use the arrow keys to drive, E to use something, M for your map, and P for your phone."
              : "Pick a fun nickname. Do not use your real name! Tap Suggest another for a new idea. Never tell other players your real name, where you live, your school, or your age."
          }
        />
        {view === "start" ? (
          <button
            autoFocus
            aria-label="▶ Play!"
            className="fw-start-play"
            onClick={() => setView("menu")}
          >
            Start your adventure <span aria-hidden="true">↗</span>
          </button>
        ) : (
          <PlayChoice view={view} setView={setView} onStart={begin} />
        )}
        {menu && (
          <>
            <div className="fw-start-save">
              <span />{" "}
              {p.lastModified
                ? "Your saved world is ready"
                : "Your first ride starts at the garage"}
            </div>
            {isCoarse ? (
              <p className="fw-start-touch">
                Hold GAS to drive. Tap the arrows to steer. Tap Use beside a ride
                or a building. Sideways gives you more room to explore.
              </p>
            ) : (
              <div className="fw-start-controls">
                <span>
                  <kbd>W A S D</kbd> Drive
                </span>
                <span>
                  <kbd>E</kbd> Use / hop off
                </span>
                <span>
                  <kbd>M</kbd> Map
                </span>
                <span>
                  <kbd>P</kbd> Phone
                </span>
              </div>
            )}
          </>
        )}
      </div>
      <div className="fw-start-edition">
        <strong>FOUR-WHEELER ADVENTURE</strong>
        <span>Hank’s world. Bigger than ever.</span>
      </div>
    </div>
  );
}
