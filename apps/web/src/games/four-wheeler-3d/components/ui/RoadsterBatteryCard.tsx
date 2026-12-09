"use client";
/**
 * Buying a sea-going Tesla.
 *
 * The Roadster: Hank's battery question ("Would you like the regular or the
 * long-lasting battery?") now comes after picking one of the three versions:
 * Tesla Roadster Normal $150,000, Boat $340,000, or Boat/Submarine $450,000
 * (lib/seaCar.ts); the long-lasting battery adds $50,000 to any of them.
 * A kid who already has a Roadster can move it up a version, or swap in the
 * long-lasting battery, for the price difference.
 *
 * King of the Sea (it flies, and is a boat and a submarine): the same
 * battery question, $430,000 regular or $480,000 long-lasting.
 */
import { useEffect, useRef } from "react";
import { useAdventureSession } from "../../lib/adventureSession";
import { create } from "zustand";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";
import { useFourWheeler3dStore } from "../../lib/store";
import { transact } from "../../lib/transactions";
import { LONG_BATTERY_UPGRADE } from "../../lib/teslaRoadster";
import type { AdventurePosition } from "../../lib/adventureTypes";
import { buyChoice, choicePrice, familyOf, type TeslaChannel, type TeslaFamily } from "../../lib/teslaOrder";
import { needMoreHint } from "../../lib/buyFeedback";
import { BATTERY_QUESTION, upgradeableRoadsters, upgradeRoadsterBattery } from "../../lib/roadsterBattery";
import {

  KING,

  ROADSTER_VERSIONS,
  upgradeableSeaRides,
  upgradeSeaVersion,
  VERSION_ORDER,
  type RoadsterVersion,
} from "../../lib/seaCar";

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;

export const useBatteryChoice = create<{
  at: AdventurePosition | null;
  onDone: (() => void) | null;
  family: TeslaFamily;
  /** How it is bought: at the counter, by phone (delivered), or army camo. */
  channel: TeslaChannel;
  /**
   * Step 1 picks the Roadster version; step 2 (version set) asks about the
   * battery and is the only step that charges. King of the Sea starts on
   * step 2: it has one version.
   */
  version: RoadsterVersion | null;
}>(() => ({ at: null, onDone: null, family: "tesla", channel: "store", version: null }));

/** Open the Roadster card; `onDone` runs after a purchase (to say where the car is). */
export function askRoadsterBattery(at: AdventurePosition, onDone?: () => void, channel: TeslaChannel = "store") {
  useBatteryChoice.setState({ at, onDone: onDone ?? null, family: "tesla", channel, version: null });
}
/** Open the King of the Sea card. */
export function askKingOfSea(at: AdventurePosition, onDone?: () => void, channel: TeslaChannel = "store") {
  useBatteryChoice.setState({ at, onDone: onDone ?? null, family: "kingofsea", channel, version: "normal" });
}
const close = () => useBatteryChoice.setState({ at: null, onDone: null, channel: "store", version: null });
/** Step 1 → step 2: the kid picked a Roadster version. */
export const pickVersion = (version: RoadsterVersion) => useBatteryChoice.setState({ version });
/** Step 2 → step 1 (Roadster only). */
export const backToVersions = () => useBatteryChoice.setState({ version: null });

/**
 * Every purchase entry point calls this first (the store list, a phone
 * order, a showroom pad, the item viewer, the Army store). For the Tesla
 * Roadster and King of the Sea it opens the questions card and returns true:
 * the caller must not sell it itself. Anything else returns false.
 */
export function routeTeslaPurchase(
  id: string,
  channel: TeslaChannel,
  at: AdventurePosition,
  onDone?: () => void,
): boolean {
  const family = familyOf(id);
  if (!family) return false;
  if (family === KING) askKingOfSea(at, onDone, channel);
  else askRoadsterBattery(at, onDone, channel);
  return true;
}

/** The line under the title that says where the car goes. */
const CHANNEL_NOTE: Record<TeslaChannel, string> = {
  store: "",
  delivery: "\u{1F69A} It will be delivered to you!",
  camo: "\u{1FA96} Camo paint. It waits in your Army Garage.",
};

const VERSION_BLURB: Record<RoadsterVersion, string> = {
  normal: "Drives super fast and flies.",
  boat: "Also turns into a boat in the water!",
  sub: "A boat AND a submarine: dive under the lake!",
};
const VERSION_EMOJI: Record<RoadsterVersion, string> = { normal: "⚡", boat: "\u{1F6A4}", sub: "\u{1FAE7}" };

/**
 * The questions card, in two separate steps (Hank: "it still doesn't ask").
 *   Step 1 (Roadster only): "⚡ Which Tesla Roadster?" Normal, Boat or
 *     Boat/Submarine. Nothing is charged yet.
 *   Step 2: "🔋 Do you want the long-lasting battery or the regular
 *     battery?" with the picked version's two prices, ⬅️ Back and No thanks.
 * King of the Sea starts on step 2.
 */
export function RoadsterBatteryCard() {
  const { at, onDone, family, channel, version } = useBatteryChoice();
  const money = useFourWheeler3dStore((s) => s.progress.money);
  // Re-read the fleet so the upgrade offers stay current.
  useFourWheeler3dStore((s) => s.progress.adventure.fleet);
  // The card belongs to the store it was opened from: closing or leaving that
  // store closes the card too, so it can't sit on top of the game (QA).
  const panel = useAdventureSession((s) => s.panel);
  const openedIn = useRef<typeof panel | undefined>(undefined);
  useEffect(() => {
    if (!at) {
      openedIn.current = undefined;
      return;
    }
    if (openedIn.current === undefined) openedIn.current = panel;
    else if (panel !== openedIn.current) close();
  }, [at, panel]);
  if (!at) return null;
  const progress = useFourWheeler3dStore.getState().progress;
  const short = (price: number) => Math.max(0, price - money);
  const finish = (ok: boolean) => {
    if (!ok) return;
    close();
    onDone?.();
  };
  const king = family === KING;
  const note = CHANNEL_NOTE[channel];
  const noThanks = (
    <button type="button" className="fw-offer-no" onClick={close}>
      No thanks
    </button>
  );

  // ---- Step 1: which Roadster? ----
  if (!king && !version) {
    const ups = channel === "store" ? upgradeableSeaRides(progress).filter((u) => progress.adventure.fleet[u.id].type === "tesla") : [];
    const batteryUps = channel === "store" ? upgradeableRoadsters(progress, "tesla") : [];
    const spoken =
      `Which Tesla Roadster? ${note} ` +
      VERSION_ORDER.map((v) => `${ROADSTER_VERSIONS[v].short}, ${dollars(choicePrice("tesla", channel, v, false))}. ${VERSION_BLURB[v]}`).join(" ") +
      " Tap one, then pick your battery.";
    return (
      <div className="fw-buy-confirm fw-aircraft-offer" role="dialog" aria-modal="true" aria-label="Which Tesla Roadster?" data-step="version">
        <div>
          <ReadAloudButton variant="icon" text={spoken} />
          <h3>{"⚡"} Which Tesla Roadster?</h3>
          {note && <p className="fw-offer-note">{note}</p>}
          {VERSION_ORDER.map((v) => (
            <div key={v}>
              <button type="button" className="fw-offer-main" data-version={v} onClick={() => pickVersion(v)}>
                {VERSION_EMOJI[v]} {ROADSTER_VERSIONS[v].short} · {dollars(choicePrice("tesla", channel, v, false))}
              </button>
              <p>{VERSION_BLURB[v]}</p>
            </div>
          ))}
          {(ups.length > 0 || batteryUps.length > 0) && (
            <div className="fw-offer-single">
              <p>Or upgrade the Roadster you already have:</p>
              {ups.map((u) => (
                <button key={u.id + u.to} type="button" disabled={short(u.cost) > 0} onClick={() => transact((p) => upgradeSeaVersion(p, u.id, u.to)) && close()}>
                  {short(u.cost) > 0
                    ? `You need ${dollars(short(u.cost))} more`
                    : `⬆️ Make my Roadster the ${ROADSTER_VERSIONS[u.to].short} version · ${dollars(u.cost)}`}
                </button>
              ))}
              {batteryUps.length > 0 && (
                <button
                  type="button"
                  disabled={short(LONG_BATTERY_UPGRADE) > 0}
                  onClick={() => transact((p) => upgradeRoadsterBattery(p, batteryUps[0])) && close()}
                >
                  {short(LONG_BATTERY_UPGRADE) > 0
                    ? `You need ${dollars(short(LONG_BATTERY_UPGRADE))} more`
                    : `⬆️ Long-lasting battery · ${dollars(LONG_BATTERY_UPGRADE)}`}
                </button>
              )}
            </div>
          )}
          {noThanks}
        </div>
      </div>
    );
  }

  // ---- Step 2: which battery? (the only step that charges) ----
  const picked: RoadsterVersion = king ? "normal" : version!;
  const price = (long: boolean) => choicePrice(family, channel, picked, long);
  const kingUps = king && channel === "store" ? upgradeableRoadsters(progress, KING) : [];
  const name = king ? "King of the Sea" : `Tesla Roadster ${ROADSTER_VERSIONS[picked].short}`;
  const spoken =
    `${name}. ${king ? "It flies, drives, and turns into a boat and a submarine. " : ""}${note} ${BATTERY_QUESTION} ` +
    `Regular battery, ${dollars(price(false))}. Long-lasting battery, ${dollars(price(true))}: flying uses the same battery as driving.`;
  return (
    <div className="fw-buy-confirm fw-aircraft-offer" role="dialog" aria-modal="true" aria-label={`${name}: which battery?`} data-step="battery">
      <div>
        <ReadAloudButton variant="icon" text={spoken} />
        <p className="fw-offer-note">
          {king ? "\u{1F30A}" : VERSION_EMOJI[picked]} {name}
          {king && ": flies, drives, turns into a boat and a submarine!"}
        </p>
        {note && <p className="fw-offer-note">{note}</p>}
        <h3>
          {"\u{1F50B}"} {BATTERY_QUESTION}
        </h3>
        {[false, true].map((long) => (
          <div key={String(long)}>
            <button
              type="button"
              className="fw-offer-main"
              data-battery={long ? "long" : "regular"}
              aria-disabled={short(price(long)) > 0 ? true : undefined}
              data-cant-buy={short(price(long)) > 0 ? "" : undefined}
              onClick={() => {
                const gap = short(price(long));
                if (gap > 0) useFourWheeler3dStore.getState().setHint(needMoreHint(gap));
                else finish(transact((p) => buyChoice(p, family, channel, at, picked, long)));
              }}
            >
              {short(price(long)) > 0
                ? `You need ${dollars(short(price(long)))} more`
                : `${long ? "\u{1F50B}\u{1F50B} Long-lasting" : "\u{1F50B} Regular"} battery · ${dollars(price(long))}`}
            </button>
            <p>{long ? "Flying uses the same battery as driving." : "Flying uses up the battery fast."}</p>
          </div>
        ))}
        {kingUps.length > 0 && (
          <div className="fw-offer-single">
            <button
              type="button"
              disabled={short(LONG_BATTERY_UPGRADE) > 0}
              onClick={() => transact((p) => upgradeRoadsterBattery(p, kingUps[0])) && close()}
            >
              {short(LONG_BATTERY_UPGRADE) > 0
                ? `You need ${dollars(short(LONG_BATTERY_UPGRADE))} more`
                : `⬆️ Long-lasting battery for my King of the Sea · ${dollars(LONG_BATTERY_UPGRADE)}`}
            </button>
          </div>
        )}
        {!king && (
          <button type="button" className="fw-offer-back" onClick={backToVersions}>
            {"⬅️"} Back
          </button>
        )}
        {noThanks}
      </div>
    </div>
  );
}
export default RoadsterBatteryCard;
