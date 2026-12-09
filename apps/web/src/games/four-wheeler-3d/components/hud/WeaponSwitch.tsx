"use client";

import { useFourWheeler3dStore } from "../../lib/store";
import { useAdventureSession } from "../../lib/adventureSession";
import {
  ammoCount,
  ammoWord,
  canAim,
  currentWeapon,
  ownsWeapon,
} from "../../lib/hunting";

/**
 * The weapon button on the right, just above the BRAKE lever.
 *
 * It shows what is in your hands right now and how much ammo is left, and one
 * tap swaps between the rifle and the bow. It hides itself when you own
 * neither, so a kid never taps a button that cannot do anything.
 */
export function WeaponSwitch() {
  const a = useFourWheeler3dStore((s) => s.progress.adventure);
  const mode = useFourWheeler3dStore((s) => s.mode);
  const weapon = currentWeapon(a);
  if (!weapon || !canAim(mode)) return null;
  const bothOwned = ownsWeapon(a, "rifle") && ownsWeapon(a, "bow");
  const ammo = ammoCount(a, weapon);
  return (
    <button
      type="button"
      aria-label={`Weapon: ${weapon}. ${ammo} ${ammoWord(weapon, ammo)} left.${
        bothOwned ? " Tap to switch." : ""
      }`}
      onClick={() =>
        useAdventureSession
          .getState()
          .requestAction(bothOwned ? "hunt:swap" : "hunt:scope")
      }
      style={{
        position: "absolute",
        right: 16,
        bottom: 244,
        minWidth: 96,
        minHeight: 64,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 1,
        padding: 6,
        borderRadius: 14,
        border: "2px solid #ffe6a8",
        background: ammo > 0 ? "#3b6b2f" : "#6b4030",
        color: "#fff",
        lineHeight: 1.1,
        fontWeight: 800,
      }}
    >
      <span style={{ fontSize: 22 }} aria-hidden="true">
        {weapon === "bow" ? "🏹" : "🔫"}
      </span>
      <strong style={{ fontSize: 13 }}>
        {weapon === "bow" ? "BOW" : "RIFLE"}
      </strong>
      <small style={{ fontSize: 10 }}>
        {ammo} {ammoWord(weapon, ammo)}
        {bothOwned ? " · swap" : ""}
      </small>
    </button>
  );
}
