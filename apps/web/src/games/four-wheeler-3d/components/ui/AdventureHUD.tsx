"use client";
import { StuntParkHud, StuntsButton } from "./StuntParkHud";
import { useFlightLatch, type VerticalCommand } from "../../lib/flightHold";
import { TramHud } from "./TramHud";
import { YachtBar } from "./YachtBar";
import { SnackBag, SnackBagTool } from "./SnackBag";
import { ToyHaulerBar } from "./ToyHaulerBar";
import { BackDoorButtons } from "./BackDoorButtons";
import { CarDoorButtons } from "./CarDoorButtons";
import { MowerButton } from "./MowerButton";
import { HarvestBar } from "./HarvestBar";
import { RvSwitchButtons } from "./RvSwitchButtons";
import { landmarksFound, ROADSIDE_SPOTS } from "../../lib/roadside";
import { AutopilotOfferCard } from "./AutopilotOfferCard";
import { RoadsterBatteryCard } from "./RoadsterBatteryCard";
import { CybertruckButtons, RoadsterButtons } from "../RoadsterFlight";
import { SeaButtons } from "../SeaCar";
import { useSea } from "../../lib/seaCar";
import { useUnderwater } from "../Underwater";
import { ChargerPointer } from "../hud/ChargerPointer";
import { ArmyPanel, armyPanelTitle } from "../army/ArmyPanel";
import { ArmyHud } from "../army/ArmyHud";
import { TreeCrashWalkButton } from "./TreeCrashWalkButton";
import { WinchButtons } from "./WinchButtons";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  useAdventureSession,
  type WorldPanel,
} from "../../lib/adventureSession";
import { useFourWheeler3dStore, UNLIMITED_MONEY, STARTER_TOP_UP_HINT } from "../../lib/store";
import { useWaterWarning } from "../../lib/water";
import { STORE_LABELS, type StoreId } from "../../lib/catalog";
import { distanceTo } from "../../lib/destinations";
import { fishSaleValue } from "../../lib/fishing";
import { heldKillsValue } from "../../lib/hunting";
import {
  ADOPT_DOG_PRICE,
  fullnessPercent,
  gameHours,
  hungerAlert,
  snoozeHunger,
} from "../../lib/life";
import { WorldMap } from "./WorldMap";
import { PhonePanel } from "./PhonePanel";
import { MoneyParty } from "./MoneyParty";
import { GaragePanel, ShopPanel, dollars } from "./ShopPanel";
import { PropertyPanel, HomePanel } from "./PropertyPanel";
import { DeliveryStatus } from "../DeliveryVisuals";
import { RESCUE_PHASE_LABELS } from "../../lib/rescue";
import {
  CameraControls,
  CameraSettings,
  setFirstPerson,
} from "./CameraControls";
import { RidePanel } from "./RidePanel";
import { GearShifter } from "./GearShifter";
import { WeaponSwitch } from "../hud/WeaponSwitch";
import { SellPanel } from "./SellPanel";
import { VehicleViewer } from "./VehicleViewer";
import { ItemViewer } from "./ItemViewer";
import { buyDisplay, buyItem, displaySpot } from "../AdventureRuntime";
import { displayPrice } from "../../lib/storeDisplays";
import {
  buyConfirmTarget,
  DISPLAY_CONFIRM_PREFIX,
  itemDetails,
} from "../../lib/storeShelves";
import {
  pressBrake,
  pressUiOneShot,
  releaseBrake,
  uiBrakePedal,
} from "../../lib/controls";
import { conditionPercent } from "../../lib/condition";
import {
  AircraftOfferCard,
  AircraftReadyCard,
  AskQuestionButton,
  HelpGuide,
} from "./HelpGuide";
import { openHelp, useHelpState } from "../../lib/helpState";
import { keyBelongsToTarget } from "@/shared/lib/keyboardTarget";
import { ActivitiesControls } from "./ActivitiesPanel";
import { ActionButton, HudButton } from "./HudButton";
import { DepotFuelButton } from "../hud/DepotFuelButton";
import { contextSlotVars } from "../../lib/hudLayout";
import { militarySpec } from "../../lib/armyCatalog";
import "./adventure.css";
import { ReadAloudButton } from "@/shared/components/ReadAloudButton";
import { moneyBlock } from "../../lib/buyFeedback";

const PANEL_NAMES: Record<Exclude<WorldPanel, null>, string> = {
  ride: "Make the most of your ride",
  sell: "County sell box",
  activities: "Outside is the best place",
  phone: "Your phone",
  map: "Hank County",
  shop: "Store",
  garage: "Your rides",
  inventory: "Your gear",
  land: "Make it yours",
  home: "Home sweet home",
  race: "County Raceway",
  fishing: "Lakeside fishing",
  train: "County Railway",
  space: "Beyond the county",
  help: "Help",
  settings: "Make yourself comfortable",
  trophies: "Your trophy room",
  army: "Army Base",
};

/**
 * The big red BRAKE button, on the right above the speedometer.
 *
 * Hold it and the ride stops. Tap it and it brakes a little, which
 * `lib/controls.ts` does by leaving a gentle brake on for a moment after the
 * finger lifts. On a phone it is shaped like the hand brake lever in a truck.
 */
function BrakeButton({ mobile }: { mobile: boolean }) {
  const [down, setDown] = useState(false);
  const press = (event: React.PointerEvent) => {
    event.preventDefault();
    pressBrake(uiBrakePedal, Date.now());
    setDown(true);
    // Keep the press even if the thumb slides off the lever. A pointer the
    // browser has already let go of throws, and the brake still works.
    try {
      event.currentTarget.setPointerCapture?.(event.pointerId);
    } catch {
      // Nothing to capture. The press above already counts.
    }
  };
  const release = () => {
    releaseBrake(uiBrakePedal, Date.now());
    setDown(false);
  };
  return (
    <button
      type="button"
      // The phone already has a BRAKE pedal, so the lever says what it is.
      aria-label={mobile ? "Hand brake" : "Brake"}
      className={`fw-brake${mobile ? " fw-brake-lever" : ""}${
        down ? " fw-brake-on" : ""
      }`}
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(event) => event.preventDefault()}
    >
      {mobile ? (
        <>
          <i aria-hidden="true" />
          <strong>BRAKE</strong>
        </>
      ) : (
        <>
          <strong>BRAKE</strong>
          <small>Hold to stop</small>
        </>
      )}
    </button>
  );
}

/**
 * A small 🔧 chip just above the brake once the ride is beat up (over 20%
 * damage). Look only: it lets every tap through, so it never blocks a pedal.
 */
function ConditionChip({ mobile }: { mobile: boolean }) {
  const damage = useFourWheeler3dStore(
    (s) =>
      s.progress.adventure.fleet[s.progress.adventure.activeVehicleId ?? ""]
        ?.damage ?? 0,
  );
  const show = damage > 0.2,
    told = useRef(false);
  // One friendly hint the first time, so it teaches without nagging.
  useEffect(() => {
    if (!show || told.current) return;
    told.current = true;
    useFourWheeler3dStore
      .getState()
      .setHint(
        "Your ride needs a repair! Visit the Customization shop's Workshop.",
      );
  }, [show]);
  if (!show) return null;
  const percent = conditionPercent(damage);
  return (
    <div
      role="status"
      aria-label={`Ride condition ${percent}%`}
      // Inline like the water badge, so it needs no new stylesheet rules.
      style={{
        position: "absolute",
        right: mobile ? 12 : 16,
        // Above the brake (desktop) or the hand brake lever (touch); a short
        // landscape screen moves the lever down, so the chip follows it.
        bottom: mobile ? "clamp(284px, 404px, calc(100vh - 140px))" : 232,
        background:
          percent < 25
            ? "rgba(190, 30, 30, 0.92)"
            : percent < 50
              ? "rgba(224, 128, 20, 0.95)"
              : "rgba(20, 28, 26, 0.85)",
        color: "#fff",
        fontWeight: 800,
        padding: "4px 10px",
        borderRadius: 999,
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      🔧 {percent}%
    </div>
  );
}

/** Under the lake: an ocean-blue tint and dancing light over the screen. */
function UnderwaterTint() {
  const under = useUnderwater((s) => s.under);
  return under ? <div className="fw-underwater" aria-hidden="true" /> : null;
}

export function AdventureHUD({
  mobile,
  children,
}: {
  mobile: boolean;
  children?: ReactNode;
}) {
  // Selectors, not the whole session: the ride writes playerSnapshot ten times
  // a second, and subscribing to the store as a whole re-rendered this entire
  // HUD every one of those writes.
  const panel = useAdventureSession((s) => s.panel),
    panelId = useAdventureSession((s) => s.panelId),
    interior = useAdventureSession((s) => s.interior),
    interaction = useAdventureSession((s) => s.interaction),
    mountId = useAdventureSession((s) => s.mountId),
    waypoint = useAdventureSession((s) => s.waypoint),
    retrievables = useAdventureSession((s) => s.retrievables),
    openPanel = useAdventureSession((s) => s.openPanel),
    requestAction = useAdventureSession((s) => s.requestAction),
    setWaypoint = useAdventureSession((s) => s.setWaypoint);
  const session = useMemo(
    () => ({
      panel,
      panelId,
      interior,
      interaction,
      mountId,
      waypoint,
      openPanel,
      requestAction,
      setWaypoint,
    }),
    [
      panel,
      panelId,
      interior,
      interaction,
      mountId,
      waypoint,
      openPanel,
      requestAction,
      setWaypoint,
    ],
  );
  // Flipped from the physics step while the water is over the engine.
  const waterDanger = useWaterWarning((s) => s.danger);
  const p = useFourWheeler3dStore((s) => s.progress),
    clock = useFourWheeler3dStore((s) => s.clock),
    mode = useFourWheeler3dStore((s) => s.mode);
  const armyCls = militarySpec(p.adventure.fleet[p.adventure.activeVehicleId ?? ""]?.type ?? "")?.cls;
  const armyAircraft = armyCls === "heli" || armyCls === "jet";
  // The one-time welcome-back top-up (lib/store.ts withStarterTopUp) says so
  // once the ride is on screen, also when a cloud save brings it later.
  const welcomeGift = useFourWheeler3dStore((s) => s.welcomeGift);
  useEffect(() => {
    if (!welcomeGift) return;
    // After the world's first heavy frames: a toast set while they load would
    // run out its time before the kid ever sees it.
    const timer = window.setTimeout(
      () => useFourWheeler3dStore.setState({ welcomeGift: false, hint: STARTER_TOP_UP_HINT }),
      WELCOME_GIFT_DELAY_MS,
    );
    return () => window.clearTimeout(timer);
  }, [welcomeGift]);
  // The money-code party overlay (confetti, disco ball, dancers, announcer).
  const [party, setParty] = useState(false);
  // Any window or card the kid opens ends the party, so it never covers them.
  const cardOpen = useHelpState(
    (s) => Boolean(s.aircraftReady) || Boolean(s.aircraftOffer),
  );
  const confirmOpen = useAdventureSession((s) => Boolean(s.confirmBuy));
  const [partyFor, setPartyFor] = useState({ panel, cardOpen, confirmOpen });
  if (
    partyFor.panel !== panel ||
    partyFor.cardOpen !== cardOpen ||
    partyFor.confirmOpen !== confirmOpen
  ) {
    setPartyFor({ panel, cardOpen, confirmOpen });
    if (party && (panel || cardOpen || confirmOpen)) setParty(false);
  }
  // The tool row can be tucked away with the little arrow; remembered per device.
  const [toolsHidden, setToolsHidden] = useState(() => {
    try {
      return localStorage.getItem("fw3d-tools-hidden") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("fw3d-tools-hidden", toolsHidden ? "1" : "0");
    } catch {}
  }, [toolsHidden]);
  const open = session.openPanel,
    action = session.requestAction;
  // What the fish in the bag are worth right now, for the Sell badge.
  const fishBagValue = fishSaleValue(p.fishCaught);
  // What the animals your dog brought back are worth (same prices as always).
  const huntBagValue = heldKillsValue(p.adventure.heldKills);
  const topLeftBadge: React.CSSProperties = {
    color: "#fff",
    fontWeight: 800,
    fontSize: mobile ? 15 : 17,
    padding: mobile ? "10px 16px" : "12px 20px",
    minHeight: 44,
    border: "2px solid #ffffff55",
    borderRadius: 999,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
  // Only the "how far to the waypoint" line reads the position, so the HUD
  // subscribes to that whole number of metres: it re-renders when the number
  // on screen changes, and not at all without a waypoint. (It used to redraw
  // the whole HUD fifteen times a second while riding.)
  const waypointMeters = useAdventureSession((s) =>
    s.waypoint ? Math.round(distanceTo(s.playerSnapshot, s.waypoint)) : 0,
  );
  const hours = Math.floor(clock),
    time = `${((hours + 11) % 12) + 1}:${Math.floor((clock % 1) * 60)
      .toString()
      .padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`;
  // The E button only shows up when it has something real to say. On a horse or up a
  // tree stand, E always gets you down, so it keeps a label of its own.
  // Under the lake in a submarine: no hopping off or fishing (Surface first).
  const diving = useSea((s) => s.mode === "sub");
  // On a phone the map label says why the food buttons are in the slot.
  const hungry = useHunger() !== null;
  const useLabel =
    mode === "mount"
      ? session.mountId?.startsWith("horse-")
        ? "Hop off the horse"
        : "Climb down"
      : mode === "stand"
        ? "Climb down"
        : (session.interaction?.label ?? null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || keyBelongsToTarget(e)) return;
      const key = e.code;
      if (key === "KeyP" || key === "KeyM" || key === "KeyI") {
        e.preventDefault();
        const panel =
          key === "KeyP" ? "phone" : key === "KeyM" ? "map" : "inventory";
        open(session.panel === panel ? null : panel);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, session.panel]);
  // A tapped or clicked HUD button gives focus back to the game, so the next
  // key (T to hitch, E to use) drives the game instead of the button.
  useEffect(() => releaseButtonFocusAfterClick(), []);
  const interiorButtons = mode === "interior" && (
    <>
      <HudButton onPress={() => action("home:exit")} className="fw-primary">
        Go outside
      </HudButton>
      {session.interior?.kind === "garage" && (
        <HudButton
          onPress={() => action("property:manage", session.interior!.id)}
        >
          Manage parked rides
        </HudButton>
      )}
    </>
  );
  // On a phone every button that depends on where you are (Use, Hop off, Go
  // outside, the mower, the harvester, the toy hauler, the RV switches,
  // Stunts) lives in the one context slot, which the shared layout keeps
  // clear of the thumb controls (lib/hudLayout.ts).
  return (
    <div
      className={`fw-ui ${mobile ? "fw-mobile" : ""}`}
      style={mobile ? (contextSlotVars() as CSSProperties) : undefined}
    >
      <UnderwaterTint />
      <div className="fw-topline">
        <div className="fw-location">
          <strong>HANK COUNTY</strong>
          <span>
            {time} · Day {p.day} · {p.weather}
          </span>
        </div>
        <CashBlock money={p.money} onJackpot={() => setParty(true)} />
      </div>
      {(retrievables.length > 0 || fishBagValue > 0 || huntBagValue > 0) && (
        // Top left, stacked: fetch what you shot, sell what you caught.
        <div
          // Inline so the badges need no new stylesheet rules.
          style={{
            position: "absolute",
            top: mobile ? 118 : 130,
            left: mobile ? 16 : 26,
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 8,
          }}
        >
          {retrievables.length > 0 && (
            <HudButton
              onPress={() => action("world:retrieve")}
              style={{ ...topLeftBadge, background: "rgba(20, 120, 60, 0.94)" }}
            >
              🐕 Fetch it
              {retrievables.length > 1 ? ` (${retrievables.length})` : ""}
            </HudButton>
          )}
          {huntBagValue > 0 && (
            <HudButton
              onPress={() => action("hunt:sell")}
              style={{ ...topLeftBadge, background: "rgba(22, 182, 96, 0.96)" }}
            >
              💵 Sell {dollars(huntBagValue)}
            </HudButton>
          )}
          {fishBagValue > 0 && (
            <HudButton
              onPress={() => action("fishing:sell")}
              style={{ ...topLeftBadge, background: "rgba(22, 182, 96, 0.96)" }}
            >
              💵 Sell {dollars(fishBagValue)}
            </HudButton>
          )}
        </div>
      )}
      <nav
        className={`fw-toolbelt${toolsHidden ? " is-hidden" : ""}`}
        aria-label="Adventure tools"
      >
        {toolsHidden ? (
          // Tucked away: one small arrow pointing back toward where the row
          // lives, so the kid knows where the tools went.
          <HudButton
            className="fw-tools-toggle"
            aria-label="Show tools"
            onPress={() => setToolsHidden(false)}
          >
            ◂
          </HudButton>
        ) : null}
        {/* Help never hides: a stuck kid must always be able to find it. */}
        <HudButton className="fw-help-button" onPress={() => openHelp()}>
          <span aria-hidden="true">❓</span>Help
        </HudButton>
        {toolsHidden ? null : (
          <>
            {/* Phones: the snack bag lives in this row, off the hand brake. */}
            {mobile && <SnackBagTool />}
            <HudButton onPress={() => open("phone")}>
              <span aria-hidden="true">▯</span>Phone<kbd>P</kbd>
            </HudButton>
            <HudButton onPress={() => open("map")}>
              <span aria-hidden="true">⌖</span>Map<kbd>M</kbd>
            </HudButton>
            <HudButton onPress={() => open("inventory")}>
              <span aria-hidden="true">▣</span>Gear<kbd>I</kbd>
            </HudButton>
            <CameraControls />
            <HudButton onPress={() => open("ride")}>Ride</HudButton>
            <HudButton onPress={() => open("activities")}>Activities</HudButton>
            <HudButton onPress={() => open("settings")} aria-label="Game settings">
              ⚙
            </HudButton>
            {/* Buttons for keys an iPad keyboard or a phone may not have. */}
            <HudButton
              onPress={() => pressUiOneShot("reset")}
              aria-label="Flip my ride back over"
            >
              🔄<kbd>R</kbd>
            </HudButton>
            <HudButton
              className="fw-tools-toggle"
              aria-label="Hide tools"
              onPress={() => setToolsHidden(true)}
            >
              ▸
            </HudButton>
          </>
        )}
      </nav>
      <DeliveryStatus />
      <RescueStatus />
      {waterDanger && (
        <div
          role="status"
          // Inline so the badge needs no new stylesheet rules.
          style={{
            position: "absolute",
            top: 170,
            left: "50%",
            transform: "translateX(-50%)",
            background: "rgba(190, 30, 30, 0.92)",
            color: "#fff",
            fontWeight: 800,
            padding: "6px 14px",
            borderRadius: 999,
            pointerEvents: "none",
            whiteSpace: "nowrap",
          }}
        >
          ⚠ Dangerous water level
        </div>
      )}
      {/* On a phone the food buttons are in the context slot below. */}
      {!mobile && <HungerCard />}
      <div className="fw-navigation">
        <GearShifter />
        {mode !== "interior" && <WorldMap mini />}
        <div className="fw-fullness-labels">
          <span>🧑 {fullnessPercent(p.hunger)}%</span>
          {p.adventure.dog.alive ? (
            <span>🐕 {fullnessPercent(p.adventure.dog.hungerHours)}%</span>
          ) : (
            <button
              type="button"
              className="fw-adopt-dog"
              onClick={() =>
                useAdventureSession.getState().requestAction("dog:adopt")
              }
            >
              🐶 Get a new puppy · ${ADOPT_DOG_PRICE}
            </button>
          )}
        </div>
        <div className="fw-status-bars">
          <span
            role="meter"
            aria-label="Your fullness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(0, Math.round(100 - (p.hunger / 24) * 100))}
          >
            <i style={{ width: `${100 - (p.hunger / 24) * 100}%` }} />
          </span>
          <span
            role="meter"
            aria-label="Dog fullness"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.max(
              0,
              Math.round(100 - (p.adventure.dog.hungerHours / 24) * 100),
            )}
          >
            <i
              style={{
                width: `${100 - (p.adventure.dog.hungerHours / 24) * 100}%`,
              }}
            />
          </span>
        </div>
        <div className="fw-route-label">
          {mode === "interior" ? (
            <>
              <strong>
                {session.interior?.kind === "garage" ? "Your garage" : "Inside"}
              </strong>
              <span>
                {mobile
                  ? "Walk around. Tap Use for nearby things."
                  : "Walk around. Press E to use nearby things."}
              </span>
              {!mobile && interiorButtons}
            </>
          ) : mobile && hungry ? (
            <HungerLabel />
          ) : waypoint ? (
            <>
              <strong>{waypoint.label}</strong>
              <span>
                {waypointMeters} m · Follow the gold
                route
              </span>
            </>
          ) : (
            <>
              <strong>Free roam</strong>
              <span>Find a trail. Make a story.</span>
            </>
          )}
        </div>
      </div>
      {/* An army aircraft on a phone has no hand brake: its Climb / Level /
          Descend column stands there (lib/hudLayout.ts ARMY_LAYOUT). */}
      {mode === "vehicle" && !(mobile && armyAircraft) && <BrakeButton mobile={mobile} />}
      {mode === "vehicle" && <ConditionChip mobile={mobile} />}
      {/* An electric ride at the gas pumps: point it to the chargers. */}
      <ChargerPointer />
      <WeaponSwitch />
      <ArmyHud />
      <TramHud />
      <YachtBar />
      <SnackBag floating={!mobile} />
      {/* On a phone these live in the context slot below. */}
      {!mobile && (
        <>
          <ToyHaulerBar />
          <MowerButton />
          <HarvestBar />
        </>
      )}

      <div className="fw-context" hidden={mode === "train"}>
        <TreeCrashWalkButton />
        <WinchButtons />
        {/* The Tesla Roadster: 🚀 Thrusters, ✈️ Fly, 🛬 Land. */}
        <RoadsterButtons />
        <CybertruckButtons />
        {/* King of the Sea and the sea Roadsters: boat, submarine, car. */}
        <SeaButtons />
        {useLabel !== null && (
          <HudButton onPress={() => action("world:interact")}>
            {/* The key badge is for a keyboard; a finger taps the button. */}
            {!mobile && <kbd>E</kbd>}
            {useLabel}
          </HudButton>
        )}
        {/* Fuel an aircraft or army ride at the airport, army base or Marina. */}
        <DepotFuelButton />
        {/* Every ride, planes, jets and helicopters too (lib/hopOff.ts):
            up high it opens the parachute, on the ground you climb out. */}
        {["vehicle", "boat", "aircraft"].includes(mode) && !diving && (
          <HudButton onPress={() => action("world:exit")}>Hop off</HudButton>
        )}
        {mobile && interiorButtons}
        {/* Inside an RV or camper: Open Slides and Open Awning (lib/rvExtras.ts),
            right beside Go outside. */}
        <RvSwitchButtons />
        {/* Open the back of a truck or trailer (lib/backDoors.ts). */}
        <BackDoorButtons />
        {/* Car doors, trunks, seats and riders (lib/carDoors.ts, lib/carSeats.ts). */}
        <CarDoorButtons />
        {/* On a phone NOS sits with the pedals (MobileControls). */}
        {!mobile && ["vehicle", "boat", "aircraft"].includes(mode) && (
          <ActionButton onPress={() => useFourWheeler3dStore.getState().startNos()}>
            NOS
          </ActionButton>
        )}
        {["boat", "deck"].includes(mode) && !diving && (
          <HudButton onPress={() => open("fishing")}>Fishing</HudButton>
        )}
        {mode === "aircraft" && (
          <>
            {/* One tap latches: Climb keeps climbing, Descend keeps going down,
                until another is tapped. Level holds this height (lib/flightHold.ts). */}
            <FlightLatchButtons action={action} />
            <ActionButton onPress={() => action("air:parachute")}>
              Parachute
            </ActionButton>
          </>
        )}
        <ActivitiesControls />
        {mobile && (
          <>
            <HungerButtons />
            <ToyHaulerBar />
            <MowerButton />
            <HarvestBar />
            <StuntsButton />
          </>
        )}
      </div>
      {session.panel && (
        <Panel
          title={
            session.panel === "shop"
              ? (STORE_LABELS[session.panelId as StoreId] ?? "Store")
              : session.panel === "army"
                ? armyPanelTitle(session.panelId)
                : session.panel === "home" && session.interior?.kind === "yacht"
                  ? "Your yacht cabin"
                  : session.panel === "home" && session.interior?.kind === "g700"
                    ? "Your jet's bedroom"
                    : session.panel === "home" && session.interior?.kind === "airliner"
                      ? "Your airliner seat"
                      : PANEL_NAMES[session.panel]
          }
          onClose={() => open(null)}
        >
          {session.panel === "ride" ? (
            <RidePanel />
          ) : session.panel === "sell" ? (
            <SellPanel />
          ) : session.panel === "phone" ? (
            <PhonePanel />
          ) : session.panel === "map" ? (
            <WorldMap />
          ) : session.panel === "shop" ? (
            <ShopPanel storeId={session.panelId} />
          ) : session.panel === "garage" ? (
            <GaragePanel
              custom={
                session.panelId === "customGarage" ||
                session.panelId === "mudShop"
              }
              mud={session.panelId === "mudShop"}
            />
          ) : session.panel === "land" ? (
            <PropertyPanel id={session.panelId} />
          ) : session.panel === "home" ? (
            <HomePanel />
          ) : session.panel === "settings" ? (
            <Settings />
          ) : session.panel === "help" ? (
            <HelpGuide />
          ) : session.panel === "trophies" ? (
            <Trophies />
          ) : session.panel === "army" ? (
            <ArmyPanel id={session.panelId} />
          ) : (
            children
          )}
        </Panel>
      )}
      <DisplayViewer />
      <ItemLookAt />
      <BuyConfirmCard />
      <AircraftReadyCard />
      <AircraftOfferCard />
      <RoadsterBatteryCard />
      {/* Hank's Stunt Park: popups, lap timer, ⭐ Stunts board. */}
      <StuntParkHud button={!mobile} />
      <AutopilotOfferCard />
      <StarveCard />
      {party && (
        <MoneyParty
          amount={dollars(UNLIMITED_MONEY)}
          onDone={() => setParty(false)}
        />
      )}
    </div>
  );
}

/**
 * After a mouse click or finger tap (not a keyboard press, where detail is
 * 0), take focus off the button so game hotkeys work straight away. Returns
 * the cleanup function.
 */
export function releaseButtonFocusAfterClick() {
  const onClick = (event: MouseEvent) => {
    if (event.detail === 0) return;
    const button =
      event.target instanceof Element ? event.target.closest("button") : null;
    if (!button) return;
    window.setTimeout(() => {
      if (document.activeElement === button) button.blur();
    }, 0);
  };
  document.addEventListener("click", onClick);
  return () => document.removeEventListener("click", onClick);
}

/**
 * The look-at window for a store showpiece.
 *
 * A kid presses E beside a built truck out on the lot; this shows that exact
 * truck, its paint, its bolt-ons and its price, with a button to buy it.
 */
function DisplayViewer() {
  const viewingDisplay = useAdventureSession((s) => s.viewingDisplay);
  const setViewingDisplay = useAdventureSession((s) => s.setViewingDisplay);
  const setConfirmBuy = useAdventureSession((s) => s.setConfirmBuy);
  const spot = displaySpot(viewingDisplay);
  if (!spot || spot.item.kind !== "vehicle") return null;
  const item = spot.item;
  return (
    <VehicleViewer
      startKey={item.type}
      preset={{
        paint: item.paint,
        parts: item.parts,
        price: displayPrice(item),
      }}
      // Every purchase in the world asks the same question first.
      onBuy={() => setConfirmBuy(`${DISPLAY_CONFIRM_PREFIX}${spot.id}`)}
      onClose={() => setViewingDisplay(null)}
    />
  );
}

/**
 * Looking at one thing in a shop, and the two taps it takes to buy it.
 *
 * Hank's words: the window shows what it is, then at the bottom beside the
 * store name it asks "do you want to buy it?", and only then does the big
 * "are you sure?" card show up in the middle. Nothing is spent before that.
 */
function ItemLookAt() {
  const viewingItem = useAdventureSession((s) => s.viewingItem),
    setViewingItem = useAdventureSession((s) => s.setViewingItem),
    setConfirmBuy = useAdventureSession((s) => s.setConfirmBuy);
  const details = useMemo(
    () => (viewingItem ? itemDetails(viewingItem) : null),
    [viewingItem],
  );
  if (!viewingItem || !details) return null;
  const storeName = details.storeId
    ? (STORE_LABELS[details.storeId as StoreId] ?? "Store")
    : "Store";
  return (
    <>
      <ItemViewer offerId={viewingItem} onClose={() => setViewingItem(null)} />
      <div className="fw-buy-prompt">
        <strong>{storeName}</strong>
        <button type="button" onClick={() => setConfirmBuy(details.id)}>
          Do you want to buy it? · {dollars(details.price)}
        </button>
      </div>
    </>
  );
}

/**
 * The one "are you sure?" card, for everything a kid can buy out in the world:
 * a package off a shelf and a built ride off a store pad both land here, so a
 * purchase always takes the same two taps. The store panel keeps its own till.
 */
function BuyConfirmCard() {
  const confirmBuy = useAdventureSession((s) => s.confirmBuy),
    setConfirmBuy = useAdventureSession((s) => s.setConfirmBuy),
    money = useFourWheeler3dStore((s) => s.progress.money);
  const target = useMemo(
    () => (confirmBuy ? buyConfirmTarget(confirmBuy) : null),
    [confirmBuy],
  );
  if (!target) return null;
  const short = money < target.price;
  const buy = () =>
    target.kind === "display"
      ? buyDisplay(target.id.slice(DISPLAY_CONFIRM_PREFIX.length))
      : buyItem(target.id);
  return (
    <div
      className="fw-buy-confirm"
      role="dialog"
      aria-modal="true"
      aria-label="Are you sure you want to buy this?"
    >
      <div>
        <h3>Are you sure you want to buy this?</h3>
        <p>
          <span aria-hidden="true">{target.emoji}</span> {target.label} ·{" "}
          {dollars(target.price)}
        </p>
        <div className="fw-buy-choices">
          <button type="button" className="fw-buy-yes" autoFocus onClick={buy}>
            Yes, buy it!
          </button>
          <button type="button" onClick={() => setConfirmBuy(null)}>
            No
          </button>
        </div>
        {short && (
          <>
            <p className="fw-muted">
              You need {dollars(target.price - money)} more.
            </p>
            <AskQuestionButton question="How do I make money?" />
          </>
        )}
      </div>
    </div>
  );
}

/** The hunger alert, with what its buttons do (the card and the phone's slot). */
function useHunger() {
  const p = useFourWheeler3dStore((s) => s.progress),
    clock = useFourWheeler3dStore((s) => s.clock),
    snooze = useAdventureSession((s) => s.hungerSnooze),
    action = useAdventureSession((s) => s.requestAction);
  const now = gameHours(p.day, clock);
  // A dog that has died is not hungry: only your own meter can warn you then.
  const dogHunger = p.adventure.dog.alive ? p.adventure.dog.hungerHours : 0;
  const alert = hungerAlert(p.hunger, dogHunger, now, snooze);
  if (!alert) return null;
  return {
    alert,
    title: alert.critical
      ? "Eat NOW or you’ll starve!"
      : alert.you && alert.dog
        ? "🍔 You and your dog are hungry!"
        : alert.you
          ? "🍔 You’re getting hungry!"
          : "🐕 Your dog is hungry!",
    // You can eat anywhere (Hank's rule): a snack from your pack, same price as
    // a kitchen meal. Making kids drive home while starving felt broken.
    eat: () => action("home:eat"),
    feedDog: () => action("dog:feed"),
    snooze: () =>
      useAdventureSession.setState({
        hungerSnooze: snoozeHunger(now, alert.critical),
      }),
  };
}

/**
 * The friendly "time to eat" card, top center under the tool belt. The X snoozes
 * it for two game hours; under 10% it comes back in red and the snooze is over.
 * On a phone the same buttons sit in the one context slot instead
 * (HungerButtons), and the map label says why.
 */
export function HungerCard() {
  const hunger = useHunger();
  if (!hunger) return null;
  const { alert } = hunger;
  return (
    <div
      className={`fw-hunger-card${alert.critical ? " fw-hunger-red" : ""}`}
      role="status"
    >
      <HudButton className="fw-hunger-x" aria-label="Close" onPress={hunger.snooze}>
        ✕
      </HudButton>
      <strong>{hunger.title}</strong>
      {alert.you && <HudButton onPress={hunger.eat}>🍔 Eat · $100</HudButton>}
      {alert.dog && <HudButton onPress={hunger.feedDog}>🐕 Feed dog · $10</HudButton>}
    </div>
  );
}

/** The hunger card's buttons, for the phone's context slot. */
function HungerButtons() {
  const hunger = useHunger();
  if (!hunger) return null;
  const { alert } = hunger;
  return (
    <>
      {alert.you && <HudButton onPress={hunger.eat}>🍔 Eat · $100</HudButton>}
      {alert.dog && <HudButton onPress={hunger.feedDog}>🐕 Feed dog · $10</HudButton>}
      <HudButton aria-label="Hide the food reminder" onPress={hunger.snooze}>
        ✕
      </HudButton>
    </>
  );
}

/** The phone's map label while the food reminder is up. */
function HungerLabel() {
  const hunger = useHunger();
  if (!hunger) return null;
  return (
    <>
      <strong>{hunger.title}</strong>
      <span>Tap Eat to snack from your pack, anywhere.</span>
    </>
  );
}

/** How long the start-over card waits before restarting on its own, in ms. */
const STARVE_AUTO_MS = 6000;

/**
 * Your dog ran out of food (Hank's rule: only the dog dies, not you). A gentle
 * card: nothing else is lost, and you can get a new puppy now or later.
 */
export function DogGoneCard() {
  const money = useFourWheeler3dStore((s) => s.progress.money);
  const close = () => useAdventureSession.setState({ starved: null });
  const adopt = () => useAdventureSession.getState().requestAction("dog:adopt");
  return (
    <div
      className="fw-starve"
      role="dialog"
      aria-modal="true"
      aria-label="Your dog died"
    >
      <div className="fw-starve-card">
        <h2>🐾 Your dog died...</h2>
        <p>
          Your dog ran out of food. 😢 Dogs need food every day. You are okay,
          and your rides and money are safe.
        </p>
        <button
          type="button"
          autoFocus
          onClick={() => {
            // Short of money: say how much more (it used to be a silent grey button).
            const short = moneyBlock(money, ADOPT_DOG_PRICE);
            if (short) useFourWheeler3dStore.getState().setHint(short);
            else adopt();
          }}
          aria-disabled={money < ADOPT_DOG_PRICE ? true : undefined}
          className={money < ADOPT_DOG_PRICE ? "fw-cant-buy" : undefined}
        >
          🐶 Get a new puppy · ${ADOPT_DOG_PRICE}
        </button>
        {money < ADOPT_DOG_PRICE && (
          <p>You need ${ADOPT_DOG_PRICE} for a new puppy.</p>
        )}
        <button type="button" onClick={close}>
          OK
        </button>
      </div>
    </div>
  );
}

/** Empty meter: the whole world starts fresh, with one big button. */
export function StarveCard() {
  const starved = useAdventureSession((s) => s.starved);
  const startOver = useFourWheeler3dStore((s) => s.startOver);
  useEffect(() => {
    // Only your own empty meter restarts the world. The dog's doesn't.
    if (starved !== "you") return;
    const timer = window.setTimeout(startOver, STARVE_AUTO_MS);
    return () => window.clearTimeout(timer);
  }, [starved, startOver]);
  if (!starved) return null;
  if (starved === "dog") return <DogGoneCard />;
  return (
    <div
      className="fw-starve"
      role="dialog"
      aria-modal="true"
      aria-label="You starved"
    >
      <div className="fw-starve-card">
        <h2>💀 You starved...</h2>
        <p>You ran out of food. Everything starts over.</p>
        <button type="button" autoFocus onClick={startOver}>
          Start over
        </button>
      </div>
    </div>
  );
}
export function Panel({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    panel?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !panel) return;
      const items = Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),[tabindex="0"]',
        ),
      );
      const first = items[0],
        last = items.at(-1);
      if (
        e.shiftKey &&
        (document.activeElement === first || document.activeElement === panel)
      ) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    panel?.addEventListener("keydown", trap);
    return () => {
      panel?.removeEventListener("keydown", trap);
      previous?.focus();
    };
  }, []);
  return (
    <div className="fw-panel-backdrop">
      <div
        className="fw-panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={ref}
        tabIndex={-1}
      >
        <header>
          <div>
            <small>HANK COUNTY</small>
            <h2>{title}</h2>
          </div>
          <button onClick={onClose} aria-label="Close panel">
            ×
          </button>
        </header>
        <div className="fw-panel-body">
          <ReadAloudButton
            variant="icon"
            text={() =>
              // A window can mark the part worth reading (Help reads the
              // answer, not the whole book).
              `${title}. ${
                (
                  ref.current?.querySelector("[data-read-aloud]") ??
                  ref.current?.querySelector("[data-panel-copy]")
                )?.textContent ?? ""
              }`
            }
          />
          <div data-panel-copy>{children}</div>
        </div>
      </div>
    </div>
  );
}
function Settings() {
  const s = useFourWheeler3dStore((s) => s.progress.settings),
    update = useFourWheeler3dStore((s) => s.updateSettings);
  return (
    <div className="fw-settings">
      <CameraSettings />
      <label>
        <span>
          Sound<small>Engine, wildlife and music</small>
        </span>
        <input
          type="checkbox"
          checked={s.soundEnabled}
          onChange={(e) => update({ soundEnabled: e.target.checked })}
        />
      </label>
      <label>
        <span>
          Rider camera<small>See through the rider’s eyes</small>
        </span>
        <input
          type="checkbox"
          checked={s.helmetCam}
          onChange={(e) => setFirstPerson(e.target.checked)}
        />
      </label>
      <p>
        Your rides, cash and progress save automatically on this device. Sign in
        from the game bar to sync between devices.
      </p>
    </div>
  );
}
function Trophies() {
  const p = useFourWheeler3dStore((s) => s.progress);
  return (
    <>
      <p className="fw-muted">Every trip has something worth remembering.</p>
      <div className="fw-trophies">
        <article>
          <strong>{p.racesWon}</strong>
          <span>Races won</span>
        </article>
        <article>
          <strong>{p.adventure.collectedSkulls}</strong>
          <span>Buck skulls</span>
        </article>
        <article>
          <strong>
            {Object.values(p.fishCaught).reduce((a, b) => a + b, 0)}
          </strong>
          <span>Fish caught</span>
        </article>
        <article>
          <strong>{p.airPoints}</strong>
          <span>Air points</span>
        </article>
        {/* Roadside cool spots (lib/roadside.ts). */}
        <article>
          <strong>
            {landmarksFound(p.adventure).length}/{ROADSIDE_SPOTS.length}
          </strong>
          <span>⭐ Landmarks found</span>
        </article>
      </div>
      <h3>Hunting collection</h3>
      {Object.entries(p.adventure.trophyCounts).map(([type, n]) => (
        <p key={type}>
          {type}: {n}
        </p>
      ))}
      <h3>Fishing records</h3>
      {Object.entries(p.fishCaught).map(([type, n]) => (
        <p key={type}>
          {type}: {n}
        </p>
      ))}
    </>
  );
}

/** One line telling the kid the rescue chopper is on its way. */
function RescueStatus() {
  const rescue = useAdventureSession((s) => s.rescue);
  if (!rescue) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      // Inline so the line needs no new stylesheet rules.
      style={{
        position: "absolute",
        top: 204,
        left: "50%",
        transform: "translateX(-50%)",
        background: "rgba(20, 24, 30, 0.88)",
        color: "#ffd75e",
        fontWeight: 800,
        padding: "6px 14px",
        borderRadius: 999,
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      🚁 {RESCUE_PHASE_LABELS[rescue.phase]}
    </div>
  );
}

/** How long after the ride appears the welcome-back toast shows (ms). */
export const WELCOME_GIFT_DELAY_MS = 1500;

/** The secret codes that fill your wallet. Hank picked them. Nothing else works. */
const MONEY_CODES = ["7744", "hank"];

/**
 * Your cash, and the secret way in: tap the number, type the code, get rich.
 * A wrong code just says "Nope!" and gives nothing, so nobody gets it by luck.
 */
function CashBlock({
  money,
  onJackpot,
}: {
  money: number;
  onJackpot: () => void;
}) {
  const [asking, setAsking] = useState(false);
  // Never a made-up number: until the save has loaded, the cash says "...".
  const hydrated = useSyncExternalStore(
    useFourWheeler3dStore.persist.onFinishHydration,
    useFourWheeler3dStore.persist.hasHydrated,
    () => false,
  );
  const [code, setCode] = useState("");
  const submit = () => {
    const store = useFourWheeler3dStore.getState();
    if (MONEY_CODES.includes(code.trim().toLowerCase())) {
      store.unlockUnlimitedMoney();
      store.setHint("Cheat unlocked! Unlimited money! 💰💰💰");
      onJackpot();
    } else store.setHint("Nope! That's not the code.");
    setCode("");
    setAsking(false);
  };
  return (
    <div className="fw-balance">
      <small>YOUR CASH</small>
      <button
        type="button"
        aria-label="Your cash"
        onClick={() => setAsking((v) => !v)}
        style={{
          background: "none",
          border: 0,
          padding: 0,
          font: "inherit",
          color: "inherit",
          cursor: "pointer",
        }}
      >
        <strong>{hydrated ? dollars(money) : "..."}</strong>
      </button>
      {asking && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          style={{
            display: "flex",
            gap: 6,
            marginTop: 6,
            justifyContent: "flex-end",
          }}
        >
          <input
            autoFocus
            inputMode="numeric"
            aria-label="Secret code"
            placeholder="Secret code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            onKeyUp={(e) => e.stopPropagation()}
            style={{
              width: 120,
              minHeight: 44,
              fontSize: 16,
              borderRadius: 10,
              border: "1px solid #7a8a80",
              padding: "0 10px",
            }}
          />
          <button
            type="submit"
            style={{ minHeight: 44, minWidth: 56, borderRadius: 10 }}
          >
            OK
          </button>
        </form>
      )}
    </div>
  );
}

/** Climb / Level / Descend, the latched one lit up (aria-pressed). */
function FlightLatchButtons({ action }: { action: (name: string) => void }) {
  const command = useFlightLatch((s) => s.command);
  const button = (name: VerticalCommand, label: string) => (
    <ActionButton
      key={name}
      className={command === name ? "fw-latch-on" : undefined}
      aria-pressed={command === name}
      onPress={() => action(`air:${name}`)}
    >
      {label}
    </ActionButton>
  );
  return (
    <>
      {button("climb", "⬆️ Climb")}
      {button("level", "➡️ Level")}
      {button("descend", "⬇️ Descend")}
    </>
  );
}
