"use client";

/**
 * 🛍️ Snack bag: the Bucky's food, candy and drinks you bought (lib/snacks.ts).
 * Tap a food to eat it, anywhere, even from the driver's seat. Jerky can be
 * shared with your dog; candy can't (it isn't good for dogs).
 */
import { useState } from "react";
import { create } from "zustand";
import { useAdventureSession } from "../../lib/adventureSession";
import { useFourWheeler3dStore } from "../../lib/store";
import { eatSnack, findSnack, shareWithDog, snackBag, snackCount, SNACK_BAG_MAX } from "../../lib/snacks";
import { EAT_MS } from "../../lib/life";
import { usesFootController } from "../../lib/rideTransitions";
import { sounds } from "../../lib/sounds";
import "./snacks.css";

function munch() {
  const store = useFourWheeler3dStore.getState();
  sounds.setEnabled(store.progress.settings.soundEnabled);
  sounds.playThud(0.25);
  window.setTimeout(() => sounds.playThud(0.2), 180);
}

/** The on-foot eating animation (lib/life.ts EAT_MS). */
function startEating() {
  useAdventureSession.setState({ eating: { kind: "you", until: Date.now() + EAT_MS } });
}
/** A new key per bite, so the yum emoji replays. */
let yumId = 0;

/** Whether the bag is open, shared by the floating button and the phone tool-row button. */
const useSnackUi = create<{ open: boolean; setOpen: (open: boolean) => void }>()((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

/**
 * On a phone the floating button would sit on the hand brake, so the button
 * lives in the top tool row instead (AdventureHUD renders this there).
 */
export function SnackBagTool() {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const { open, setOpen } = useSnackUi();
  const count = snackCount(adventure);
  if (count === 0) return null;
  return (
    <button type="button" className="fw-snack-tool" aria-expanded={open} aria-label={`Snack bag, ${count} things`} onClick={() => setOpen(!open)}>
      <span aria-hidden="true">🛍️</span>Snacks <b>{count}</b>
    </button>
  );
}

/** The bag itself. `floating` adds the round button by the cash (computers and big screens). */
export function SnackBag({ floating = true }: { floating?: boolean }) {
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const panel = useAdventureSession((s) => s.panel);
  const scope = useAdventureSession((s) => s.scope);
  const { open, setOpen } = useSnackUi();
  const [yum, setYum] = useState<{ text: string; at: number } | null>(null);
  const count = snackCount(adventure);
  if (panel || scope || count === 0) return null;
  const items = Object.entries(snackBag(adventure))
    .map(([key, n]) => ({ snack: findSnack(key), n }))
    .filter((x): x is { snack: NonNullable<typeof x.snack>; n: number } => !!x.snack && x.n > 0);
  const eat = (key: string) => {
    const store = useFourWheeler3dStore.getState();
    const r = eatSnack(store.progress, key);
    if (!r.ok) return store.setHint(r.message);
    store.updateProgress(() => r.progress);
    // On foot you get the little eating animation. In a seat you just eat.
    if (usesFootController(store.mode)) startEating();
    munch();
    store.setHint(r.message);
    // On a phone, driving: close the bag after a bite so the pedals are clear.
    if (!floating && !usesFootController(store.mode)) setOpen(false);
    setYum({ text: findSnack(key)?.emoji ?? "\u{1F60B}", at: ++yumId });
  };
  const share = (key: string) => {
    const store = useFourWheeler3dStore.getState();
    const r = shareWithDog(store.progress, key);
    store.setHint(r.message);
    if (!r.ok) return;
    store.updateProgress(() => r.progress);
    munch();
  };
  return (
    <>
      {floating && (
        <button
          type="button"
          className="fw-snack-button"
          aria-expanded={open}
          aria-label={`Snack bag, ${count} things`}
          onClick={() => setOpen(!open)}
        >
          🛍️ Snacks <span>{count}</span>
        </button>
      )}
      {yum && (
        <div key={yum.at} className="fw-snack-yum" aria-hidden="true">
          {yum.text}
        </div>
      )}
      {open && (
        <div className={`fw-snack-panel${floating ? "" : " is-sheet"}`} role="dialog" aria-label="Snack bag">
          <header>
            <strong>🛍️ Snack bag</strong>
            <small>
              {count}/{SNACK_BAG_MAX}
            </small>
            <button type="button" aria-label="Close snack bag" onClick={() => setOpen(false)}>
              ✕
            </button>
          </header>
          <p>Tap a food to eat it. Jerky is the only treat your dog can have.</p>
          <ul>
            {items.map(({ snack, n }) => (
              <li key={snack.key}>
                <button type="button" className="fw-snack-eat" onClick={() => eat(snack.key)}>
                  <span className="fw-snack-emoji" aria-hidden="true">
                    {snack.emoji}
                  </span>
                  <span className="fw-snack-name">
                    {snack.label}
                    <small>{snack.kind === "meal" ? "Fills you up a lot" : snack.kind === "snack" ? "Fills you up some" : snack.kind === "candy" ? "A sweet treat" : "A cold drink"}</small>
                  </span>
                  <span className="fw-snack-n">×{n}</span>
                </button>
                {adventure.dog.alive && (
                  <button type="button" className="fw-snack-dog" aria-label={`Give ${snack.label} to your dog`} onClick={() => share(snack.key)}>
                    🐕
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
export default SnackBag;
