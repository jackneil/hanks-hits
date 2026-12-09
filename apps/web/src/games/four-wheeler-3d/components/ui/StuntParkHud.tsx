"use client";
/**
 * Hank's Stunt Park on screen: the big celebration popup after every stunt,
 * the dirt-track lap timer, the boost flash, and the ⭐ Stunts button that
 * opens the Stunt Challenges board (components/StuntParkRuntime.ts).
 */
import { useEffect, useState } from "react";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { CHALLENGES, emptyStuntProgress } from "../../lib/stuntScore";
import { useStuntHud } from "../StuntParkRuntime";
import { HudButton } from "./HudButton";

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

function Popup() {
  const popup = useStuntHud((s) => s.popup);
  // The popup id whose time is up (it hides itself after a few seconds).
  const [gone, setGone] = useState<number | null>(null);
  useEffect(() => {
    if (!popup) return;
    const t = window.setTimeout(() => setGone(popup.id), popup.tone === "star" ? 4200 : 3000);
    return () => window.clearTimeout(t);
  }, [popup]);
  if (!popup || gone === popup.id) return null;
  return (
    <div className={`fw-stunt-pop is-${popup.tone}`} role="status" aria-live="polite" key={popup.id}>
      {popup.text}
    </div>
  );
}

function Flash() {
  const at = useStuntHud((s) => s.flashAt);
  const [doneAt, setDoneAt] = useState(0);
  useEffect(() => {
    if (!at) return;
    const t = window.setTimeout(() => setDoneAt(at), 350);
    return () => window.clearTimeout(t);
  }, [at]);
  return at && doneAt !== at ? <div className="fw-boost-flash" aria-hidden="true" /> : null;
}

function LapTimer() {
  const lap = useStuntHud((s) => s.lap);
  const best = useFourWheeler3dStore((s) => s.progress.adventure.stuntPark?.bestLap ?? 0);
  if (lap === null) return null;
  return (
    <div className="fw-lap-timer" role="timer" aria-label={`Lap time ${lap.toFixed(1)} seconds`}>
      {"\u{1F3C1}"} Lap {lap.toFixed(1)} s{best > 0 && <small> · Best {best.toFixed(1)} s</small>}
    </div>
  );
}

/** The Stunt Challenges board. */
export function StuntBoard() {
  const open = useStuntHud((s) => s.board);
  const saved = useFourWheeler3dStore((s) => s.progress.adventure.stuntPark);
  if (!open) return null;
  const p = saved ?? emptyStuntProgress();
  const stars = CHALLENGES.filter((c) => p.stars.includes(c.id)).length;
  const close = () => useStuntHud.setState({ board: false });
  const bests: [string, string][] = [
    ["\u{1F31F} Best stunt", p.bestScore ? `${p.bestScore.toLocaleString("en-US")} points` : "-"],
    ["\u{1F680} Best air", p.bestAir ? `${p.bestAir.toFixed(1)} s` : "-"],
    ["\u{1F68C} Most buses", String(p.mostBuses)],
    ["\u{1F3AF} Longest launch", p.bestLaunch ? `${p.bestLaunch} m` : "-"],
    ["\u{1F4CF} Long jump", p.bestJump ? `${p.bestJump} m` : "-"],
    ["\u{1F3C1} Best lap", p.bestLap ? `${p.bestLap.toFixed(1)} s` : "-"],
    ["\u{1F504} Loops", String(p.loops)],
    ["\u{1F4A5} Cars crushed", String(p.crushed)],
    ["\u{1F9F1} Wall ride", p.bestWallRide ? `${p.bestWallRide.toFixed(1)} s` : "-"],
  ];
  const spoken =
    `Stunt Challenges. You have ${stars} of ${CHALLENGES.length} stars. ` +
    CHALLENGES.map((c) => `${c.label}, ${p.stars.includes(c.id) ? "done" : `${dollars(c.reward)} prize`}.`).join(" ");
  return (
    <div className="fw-buy-confirm fw-stunt-board" role="dialog" aria-modal="true" aria-label="Stunt Challenges">
      <div>
        <ReadAloudButton variant="icon" text={spoken} />
        <h3>{"⭐"} Stunt Challenges</h3>
        <p className="fw-stunt-stars">
          {stars} of {CHALLENGES.length} stars
        </p>
        <ul className="fw-stunt-list">
          {CHALLENGES.map((c) => {
            const done = p.stars.includes(c.id);
            return (
              <li key={c.id} className={done ? "is-done" : undefined}>
                <span className="fw-stunt-star" aria-label={done ? "done" : "not yet"}>
                  {done ? "⭐" : "☆"}
                </span>
                <span>
                  {c.emoji} {c.label}
                </span>
                <span className="fw-stunt-prize">{done ? "Done!" : dollars(c.reward)}</span>
              </li>
            );
          })}
        </ul>
        <dl className="fw-stunt-bests">
          {bests.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        <button type="button" className="fw-offer-no" onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}

/**
 * The ⭐ Stunts button by the park. On a phone AdventureHUD puts it in the
 * one context slot (lib/hudLayout.ts), clear of the thumb controls.
 */
export function StuntsButton() {
  const near = useStuntHud((s) => s.near);
  const board = useStuntHud((s) => s.board);
  // Out of the way while the map, phone or a shop is open.
  const panel = useAdventureSession((s) => s.panel);
  if (!near || board || panel) return null;
  return (
    <HudButton className="fw-stunt-button" onPress={() => useStuntHud.setState({ board: true })}>
      {"⭐"} Stunts
    </HudButton>
  );
}

/**
 * Everything the park puts on screen (mounted by AdventureHUD). `button`
 * false leaves the Stunts button to the phone's context slot.
 */
export function StuntParkHud({ button = true }: { button?: boolean }) {
  return (
    <>
      <Popup />
      <Flash />
      <LapTimer />
      {button && <StuntsButton />}
      <StuntBoard />
    </>
  );
}
