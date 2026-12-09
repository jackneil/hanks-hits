"use client";

import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from "react";
import { useTouchScreen } from "../../hooks/useTouchScreen";
import {
  binoculars,
  mouseTurn,
  resetScope,
  snapshotAim,
  SCOPE_DRAG_SPEED,
  SCOPE_KEY_STEP,
  SCOPE_PAD_PITCH_SPEED,
  SCOPE_PAD_YAW_SPEED,
  turnScope,
} from "../../lib/scopeAim";
import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import { armyScopeType } from "../../lib/armyAim";
import { useArmyHud } from "../../lib/armySession";
import {
  ammoCount,
  AMMO_WORDS,
  ammoWord,
  ANIMAL_TYPES,
  canAim,
  currentWeapon,
  killValue,
} from "../../lib/hunting";
import { OFFERS } from "../../lib/catalog";
import { useCoarsePointer } from "@/shared/hooks/useCoarsePointer";

const names = Object.fromEntries(
  OFFERS.filter((o) => ["gear", "saddle"].includes(o.kind)).map((o) => [
    o.key,
    o.label,
  ]),
);
const request = (name: string) =>
  useAdventureSession.getState().requestAction(`hunt:${name}`);

export function HuntingPanel() {
  const a = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const inv = a.inventory,
    weapon = currentWeapon(a),
    held = Object.values(a.heldKills).reduce((sum, n) => sum + n, 0);
  return (
    <div className="fw-hunting">
      <p className="fw-muted">
        Find wildlife beyond the fence. Buy a rifle and bullets, or a bow and
        arrows, then let your dog bring back your tags.
      </p>
      <div className="fw-products">
        <button
          className="fw-primary"
          disabled={!canAim(mode)}
          onClick={() => request("scope")}
        >
          🎯 Raise scope <small>G · on foot or in a stand</small>
        </button>
        <button
          disabled={!a.dog.alive || a.hunting.carcasses.length === 0}
          onClick={() => request("retrieve")}
        >
          🐕 Retrieve <small>{a.hunting.carcasses.length} tags to fetch</small>
        </button>
        <button disabled={held === 0} onClick={() => request("sell")}>
          💰 Sell {held} tags{" "}
          <small>
            $
            {Object.entries(a.heldKills)
              .reduce((sum, [type, n]) => sum + killValue(type) * n, 0)
              .toLocaleString("en-US")}
          </small>
        </button>
        <button
          aria-pressed={a.hunting.camoOn}
          disabled={!inv.camo}
          onClick={() => request("camo")}
        >
          🥷 Camo: {a.hunting.camoOn ? "ON" : "OFF"}
        </button>
        <button
          aria-pressed={weapon === "bow"}
          disabled={!inv.bow || !inv.rifle}
          onClick={() => request("swap")}
        >
          {weapon === "bow" ? "🏹 Bow" : "🔫 Rifle"}{" "}
          <small>
            {weapon
              ? `${ammoCount(a, weapon)} ${AMMO_WORDS[weapon]} · tap to swap`
              : "Buy a rifle or a bow"}
          </small>
        </button>
        <button
          disabled={a.hunting.gruntUses === 0}
          onClick={() => request("grunt")}
        >
          📢 Grunt call <small>{a.hunting.gruntUses} uses · N</small>
        </button>
        <button disabled={!inv.scent} onClick={() => request("scent")}>
          💨 Spray scent <small>{inv.scent ?? 0} bottles · near a feeder</small>
        </button>
        <button
          disabled={!inv.corn && !a.hunting.carryingCorn}
          onClick={() => request("corn")}
        >
          🌽{" "}
          {a.hunting.carryingCorn ? "Fill feeder / load trailer" : "Carry corn"}{" "}
          <small>{inv.corn ?? 0} bags · B</small>
        </button>
        <button
          disabled={!inv.target && !a.hunting.targets.length}
          onClick={() => request("target")}
        >
          🎯 Set up / pick up target{" "}
          <small>
            {inv.target ?? 0} to set up · {a.hunting.targets.length} out · Y
          </small>
        </button>
        <button onClick={() => request("feeder")}>
          🌽 Place / pick up feeder{" "}
          <small>{inv.feeder ?? 0} to place · V</small>
        </button>
        <button
          disabled={!inv["stand-tree"]}
          onClick={() => request("stand-tree")}
        >
          🪜 Place tree stand{" "}
          <small>{inv["stand-tree"] ?? 0} to place · J</small>
        </button>
        <button
          disabled={!inv["stand-ground"]}
          onClick={() => request("stand-ground")}
        >
          🌿 Place ground blind{" "}
          <small>{inv["stand-ground"] ?? 0} to place</small>
        </button>
        <button
          onClick={() =>
            request(mode === "stand" || mode === "mount" ? "leave" : "climb")
          }
        >
          {mode === "stand"
            ? "🪜 Climb down"
            : mode === "mount"
              ? "🦶 Hop off animal"
              : "🪜 Climb nearby stand"}
        </button>
      </div>
      <h3>Your bag</h3>
      <ul>
        {Object.entries(inv)
          // "kind:id" keys are bookkeeping (unlocked aircraft, yacht extras), not gear.
          .filter(([key, n]) => n > 0 && !key.includes(":"))
          .map(([key, n]) => (
            <li key={key}>
              {names[key] ??
                (key === "rifle"
                  ? "Toy Hunting Rifle"
                  : key.replaceAll("-", " "))}{" "}
              × {n}
            </li>
          ))}
      </ul>
      <p>
        Every shot uses one bullet or one arrow. Buy more at the Hunting Store!
        One rifle shot tags an animal. One arrow only hurts it: follow the red
        dots and hit it again, or wait for it to lie down.
      </p>
      <p>
        🎯 Target practice: {a.hunting.targetHits} hits ·{" "}
        {a.hunting.targetBullseyes} bullseyes. Center is $25, anywhere else is
        $10.
      </p>
      {a.hunting.wounded.length > 0 && (
        <p>
          🩸 You are tracking {a.hunting.wounded.length}{" "}
          {a.hunting.wounded.length === 1 ? "animal" : "animals"}. Follow the
          little red dots!
        </p>
      )}
      <h3>Trophy room</h3>
      <dl>
        {ANIMAL_TYPES.map((type) => (
          <div key={type}>
            <dt style={{ textTransform: "capitalize" }}>{type}</dt>
            <dd>{a.trophyCounts[type] ?? 0}</dd>
          </div>
        ))}
      </dl>
      <p>
        💀 Buck skulls: {a.collectedSkulls} · World record:{" "}
        {Math.max(312, a.collectedSkulls)}
      </p>
      <p className="fw-muted">
        Selling a buck tag leaves a skull on the ground. Walk over it to add it
        to your collection.
      </p>
      <button
        onClick={() =>
          useAdventureSession.getState().setWaypoint({
            id: "hunting-stand",
            label: "Tree Stand",
            x: a.stands[0]?.position.x ?? 417,
            z: a.stands[0]?.position.z ?? -417,
          })
        }
      >
        🧭 Find a hunting stand
      </button>
    </div>
  );
}

/** Interactive sight, never a screenshot or a simulated result. The world ray decides the hit. */
export function HuntingScope() {
  const scope = useAdventureSession((s) => s.scope);
  const paused = useFourWheeler3dStore((s) => s.isPaused);
  const adventure = useFourWheeler3dStore((s) => s.progress.adventure);
  const weapon = currentWeapon(adventure);
  const bow = weapon === "bow";
  const ammo = weapon ? ammoCount(adventure, weapon) : 0;
  // A touch screen or a coarse pointer (a finger): the copy names taps,
  // never keys (the site's keyboard-phrase rule).
  const touchScreen = useTouchScreen();
  const isCoarse = useCoarsePointer();
  const mobile = touchScreen || isCoarse;
  // In an army ride the same scope aims the ride's big gun (lib/armyAim.ts).
  const mode = useFourWheeler3dStore((s) => s.mode);
  const gunRide = armyScopeType(mode, adventure.activeVehicleId ? adventure.fleet[adventure.activeVehicleId]?.type : null);
  const gunWeapon = useArmyHud((s) => s.weapon);
  // The crosshair never moves: aiming turns the whole scope view instead, so
  // every shot goes straight through the middle.
  // The click copies the exact crosshair line right now, so the shot goes
  // where the crosshair was at the click even if something moves after.
  // The coin binoculars at a roadside overlook: look, don't shoot.
  const looking = binoculars.on;
  const fire = () =>
    !binoculars.on &&
    useAdventureSession
      .getState()
      .requestAction(
        "hunt:fire",
        JSON.stringify({ x: 0, y: 0, ray: snapshotAim() }),
      );
  // A finger drag turns the view; this remembers where the finger last was.
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!scope || paused) return;
    // Each new scope starts looking straight ahead.
    resetScope();
    const key = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        event.target.matches("input,textarea,select,[contenteditable=true]")
      )
        return;
      if (
        ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.code)
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
        turnScope(
          event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0,
          event.code === "ArrowDown" ? 1 : event.code === "ArrowUp" ? -1 : 0,
          SCOPE_KEY_STEP,
        );
        return;
      }
      if (
        event.repeat ||
        (event.target instanceof HTMLElement && event.target.closest("button"))
      )
        return;
      if (event.code === "Enter") {
        event.preventDefault();
        fire();
      }
      // G puts the binoculars down (there's no rifle to put away).
      if (event.code === "KeyG" && binoculars.on) {
        event.preventDefault();
        event.stopImmediatePropagation();
        useAdventureSession.setState({ scope: false });
      }
    };
    window.addEventListener("keydown", key, true);
    // A mouse turns the scope at once, past the edge of the screen too: lock
    // it now (G or the Aim tap is the click the browser needs), instead of
    // waiting for the first click, which also fires. Esc or G gives it back.
    if (!mobile && !document.pointerLockElement)
      void Promise.resolve(layer.current?.requestPointerLock?.()).catch(() => {});
    return () => {
      window.removeEventListener("keydown", key, true);
      binoculars.on = false;
      // Give the mouse back when the scope goes down.
      // Only the scope ever locks the mouse in this game.
      if (typeof document !== "undefined" && document.pointerLockElement)
        document.exitPointerLock?.();
    };
  }, [scope, paused, mobile]);
  // The aim pad: hold an arrow and the whole view keeps turning (all the way
  // round if you like), for phones and tablets.
  const pad = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => {
    if (!scope || paused) return;
    let raf = 0,
      last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = pad.current;
      if (p) {
        turnScope(p.x * SCOPE_PAD_YAW_SPEED * dt, 0, 1);
        turnScope(0, p.y * SCOPE_PAD_PITCH_SPEED * dt, 1);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      pad.current = null;
    };
  }, [scope, paused]);
  if (!scope || paused) return null;
  const hold = (x: number, y: number) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      e.preventDefault();
      pad.current = { x, y };
    },
    onPointerUp: () => (pad.current = null),
    onPointerLeave: () => (pad.current = null),
    onPointerCancel: () => (pad.current = null),
  });
  return (
    <div
      ref={layer}
      aria-label={
        mobile
          ? gunRide
            ? "Gun scope. Drag to aim. Tap Fire to shoot. Tap Lower scope to put it away."
            : "Hunting scope. Drag to look around. Tap the Tag button to shoot. Tap Lower scope to lower it."
          : gunRide
            ? "Gun scope. Move the mouse, drag, or use the arrow keys to aim. Click or press Enter to fire. G lowers the scope."
            : "Hunting scope. Move the mouse, drag, or use the arrow keys to look around. Click or press Enter to shoot. G lowers the scope."
      }
      className="fixed inset-0 z-40"
      style={{ touchAction: "none", cursor: "none" }}
      onPointerMove={(event) => {
        if ((event.target as HTMLElement).closest("button")) return;
        if (event.pointerType === "mouse") {
          // The mouse turns the whole view, like a real scope.
          mouseTurn(event.movementX, event.movementY);
          return;
        }
        const last = drag.current;
        if (!last || last.id !== event.pointerId) return;
        turnScope(
          event.clientX - last.x,
          event.clientY - last.y,
          SCOPE_DRAG_SPEED,
        );
        drag.current = {
          id: event.pointerId,
          x: event.clientX,
          y: event.clientY,
        };
      }}
      onPointerDown={(event) => {
        if (
          event.button !== 0 ||
          (event.target as HTMLElement).closest("button")
        )
          return;
        if (event.pointerType !== "mouse") {
          // A finger drags the view around; the Tag button shoots.
          drag.current = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
          };
          return;
        }
        // Lock the mouse so it can keep turning past the edge of the screen.
        if (!document.pointerLockElement)
          void Promise.resolve(layer.current?.requestPointerLock?.()).catch(
            () => {},
          );
        fire();
      }}
      onPointerUp={(event) => {
        if (drag.current?.id === event.pointerId) drag.current = null;
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at center, transparent 31%, rgba(0,0,0,.9) 32.5%)",
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-1/2 h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/90"
      >
        <span className="absolute left-1/2 top-[-7px] h-[46px] w-px bg-white/90" />
        <span className="absolute left-[-7px] top-1/2 h-px w-[46px] bg-white/90" />
      </div>
      {gunRide && (
        // Hold to turn: the crosshair stays in the middle and the whole view
        // (and the turret) swings round.
        <div
          className="absolute right-4 top-[210px] grid grid-cols-3 gap-1 rounded-xl bg-black/70 p-2 text-white"
          role="group"
          aria-label="Aim pad: hold an arrow to turn the gun"
        >
          <span />
          <button type="button" aria-label="Aim up" className="h-12 w-12 rounded-lg bg-slate-700 text-xl" {...hold(0, -1)}>▲</button>
          <span />
          <button type="button" aria-label="Turn left" className="h-12 w-12 rounded-lg bg-slate-700 text-xl" {...hold(-1, 0)}>◀</button>
          <span className="flex h-12 w-12 items-center justify-center text-xl" aria-hidden="true">🎯</span>
          <button type="button" aria-label="Turn right" className="h-12 w-12 rounded-lg bg-slate-700 text-xl" {...hold(1, 0)}>▶</button>
          <span />
          <button type="button" aria-label="Aim down" className="h-12 w-12 rounded-lg bg-slate-700 text-xl" {...hold(0, 1)}>▼</button>
          <span />
        </div>
      )}
      <div className="absolute bottom-24 left-1/2 flex -translate-x-1/2 gap-3 rounded-xl bg-black/75 p-3 text-white">
        {!looking && (
          <button
            className="min-h-14 min-w-24 rounded-lg bg-amber-600 px-5 font-bold active:scale-[0.97] motion-reduce:transform-none"
            onClick={fire}
          >
            {gunRide ? "💥 Fire" : bow ? "🎯 Loose arrow" : "🎯 Tag"}
          </button>
        )}
        <button
          className="min-h-14 min-w-24 rounded-lg bg-slate-700 px-5 font-bold active:scale-[0.97] motion-reduce:transform-none"
          onClick={() => useAdventureSession.setState({ scope: false })}
        >
          {looking ? "Put down" : "Lower scope"}
        </button>
      </div>
      <p className="pointer-events-none absolute bottom-44 left-1/2 -translate-x-1/2 rounded bg-black/60 px-3 py-1 text-sm text-white">
        {looking
          ? `\u{1F52D} ${mobile ? "Drag to look around. Tap Put down when you're done." : "Move the mouse to look around. G or Put down when you're done."}`
          : gunRide
          ? `${mobile ? "Drag or hold the arrows to turn the whole gun. Tap Fire to shoot." : "Move the mouse to turn the whole gun, all the way round. Click to fire. G puts it away."} The shell lands on the yellow ring.${gunWeapon ? ` ${gunWeapon}.` : ""}`
          : `${mobile ? "Drag to look around. Tap Tag to shoot." : "Move the mouse to look around. Click to shoot. G puts it away."} ${ammo} ${ammoWord(weapon ?? "rifle", ammo)} left.`}
      </p>
      {!gunRide && !looking && <svg
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-3 w-44"
        viewBox="0 0 180 130"
      >
        {bow ? (
          <>
            <path
              d="M120 15 Q35 65 120 120"
              fill="none"
              stroke="#b17c48"
              strokeWidth="8"
            />
            <path
              d="M120 15 L105 67 L120 120"
              fill="none"
              stroke="#e5d5b4"
              strokeWidth="2"
            />
            <path d="M105 67 L30 18" stroke="#d8bd83" strokeWidth="4" />
            <path d="M30 18 L35 32 L45 17 Z" fill="#e49131" />
          </>
        ) : (
          <>
            <path d="M10 28 L100 42 L106 60 L35 47 Z" fill="#ed9135" />
            <path
              d="M95 43 L163 88 L155 125 L130 112 L130 80 L97 70 Z"
              fill="#2488a4"
            />
            <path d="M18 25 L37 29 L33 47 L14 42 Z" fill="#efb03e" />
            <path d="M105 73 L123 80 L118 100 L99 90 Z" fill="#374747" />
            <circle cx="104" cy="53" r="7" fill="#e8e1c3" />
          </>
        )}
      </svg>}
    </div>
  );
}
