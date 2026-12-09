"use client";
/**
 * Runs the harvesters (lib/harvester.ts): keeps the header switch honest
 * (off when you hop off or change rides), pours grain down the unloading
 * pipe into the crop trailer beside you, and hums while threshing.
 */
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import { trailerTransforms } from "../lib/activitiesSession";
import { useAdventureSession } from "../lib/adventureSession";
import { findCrop } from "../lib/crops";
import {
  drivenHarvester,
  NO_TRAILER,
  pourGrain,
  spoutAt,
  TANK_EMPTY,
  trailerUnderSpout,
  UNLOAD_RATE,
  useHarvestSession,
} from "../lib/harvester";
import { FIELDS, RIPE, decodeField, encodeField, fieldScenery, litersLabel } from "../lib/fields";
import { sounds } from "../lib/sounds";
import { useFourWheeler3dStore } from "../lib/store";
import { tuningFor } from "../lib/vehicles";
import { flushFields, liveGrainLoad } from "./Fields";

/** Turn the header on or off in the harvester you are driving. */
export function setHarvesting(want: boolean) {
  const store = useFourWheeler3dStore.getState();
  const v = drivenHarvester(store.progress.adventure, store.mode);
  if (!v) return;
  useHarvestSession.setState({ on: want ? v.id : null });
  // Like FS25's working-speed limit: LOW gear keeps the combine at cutting
  // speed while the header is on, and DRIVE comes back when it is off.
  const session = useAdventureSession.getState();
  if (want && session.gear !== "reverse") session.setGear("low");
  if (!want && session.gear === "low") session.setGear("drive");
  store.setHint(want ? "🌾 Header down and threshing! Drive over the ripe crop." : "🛑 Header up. Harvesting stopped.");
}

/** Swing the pipe out (and pour) or fold it back in. */
export function setUnloading(want: boolean) {
  const store = useFourWheeler3dStore.getState();
  const v = drivenHarvester(store.progress.adventure, store.mode);
  if (!v) return;
  if (want && liveGrainLoad(v.id) <= 0) return store.setHint(TANK_EMPTY);
  useHarvestSession.setState({ pouring: want ? v.id : null, into: null });
  if (!want) store.setHint("Pipe folded away.");
}

/** Dev only: ripen a field you own, so the browser checks can harvest it. */
function useDevHandle() {
  useEffect(() => {
    if (process.env.NODE_ENV === "production") return;
    const w = window as Window & { __fw3dHarvest?: unknown };
    w.__fw3dHarvest = {
      fields: () => FIELDS.map((f) => ({ id: f.id, rect: f.rect })),
      ripen(id: string, cropId = "wheat") {
        const def = FIELDS.find((f) => f.id === id);
        if (!def) return false;
        useFourWheeler3dStore.getState().updateProgress((p) => {
          const f = decodeField(def, p.adventure.fields[id]);
          f.owned = true;
          f.cropId = cropId as typeof f.cropId;
          f.cells.fill(RIPE);
          // Bought fields have their trees cleared; do the same here.
          const cleared = [...new Set([...p.adventure.activities.brokenProps, ...fieldScenery(def)])];
          return {
            ...p,
            adventure: {
              ...p.adventure,
              activities: { ...p.adventure.activities, brokenProps: cleared },
              fields: { ...p.adventure.fields, [id]: encodeField(f) },
            },
          };
        });
        return true;
      },
      session: () => useHarvestSession.getState(),
      load: (vid: string) => liveGrainLoad(vid),
    };
    return () => {
      delete w.__fw3dHarvest;
    };
  }, []);
}

export function HarvestRuntime() {
  useDevHandle();
  const seen = useRef<string | null>(null);
  const carry = useRef({ liters: 0, save: 0, nag: 0 });
  const humming = useRef(false);
  useFrame((_, delta) => {
    const store = useFourWheeler3dStore.getState();
    const a = store.progress.adventure;
    const v = drivenHarvester(a, store.mode);
    const now = v?.id ?? null;
    const h = useHarvestSession.getState();
    // Off by default, and off whenever you hop off or switch rides.
    if (seen.current !== now) {
      seen.current = now;
      if (h.on || h.pouring) useHarvestSession.setState({ on: null, pouring: null, into: null, state: "off" });
    }
    const threshing = !!v && h.on === v.id && !store.isPaused && store.progress.settings.soundEnabled;
    if (threshing !== humming.current) {
      humming.current = threshing;
      sounds.setThreshHum(threshing);
    }
    if (!v || h.pouring !== v.id || store.isPaused) return;
    // The pipe is out: find the trailer under the spout.
    const me = useAdventureSession.getState().playerSnapshot;
    const body = tuningFor(v.type).chassis;
    const spout = spoutAt(me.x, me.z, me.heading, body.width, body.length);
    const load = liveGrainLoad(v.id);
    if (load <= 0) {
      useHarvestSession.setState({ pouring: null, into: null });
      return store.setHint("Grain tank empty! Pipe folded away. Go harvest more! 🌾");
    }
    const c = carry.current;
    // Grain cut a moment ago has to be in the save before it can be poured.
    if (v.grainLoad < load) flushFields();
    const fresh = useFourWheeler3dStore.getState().progress.adventure;
    const crop = fresh.fleet[v.id]?.grainType;
    const into = crop
      ? trailerUnderSpout(fresh, fresh.fleet[v.id], spout, crop, (t) => trailerTransforms.get(t.id)?.position ?? t.position)
      : null;
    if ((into?.id ?? null) !== h.into) useHarvestSession.setState({ into: into?.id ?? null });
    if (!into) {
      c.nag -= delta;
      if (c.nag <= 0) {
        c.nag = 4;
        store.setHint(NO_TRAILER);
      }
      return;
    }
    c.liters += UNLOAD_RATE * Math.min(delta, 0.1);
    c.save += delta;
    if (c.save < 0.25) return;
    c.save = 0;
    const want = c.liters;
    c.liters = 0;
    let moved = 0;
    store.updateProgress((p) => {
      const r = pourGrain(p.adventure, v.id, into.id, want);
      moved = r.moved;
      return r.moved ? { ...p, adventure: r.adventure } : p;
    });
    const after = useFourWheeler3dStore.getState().progress.adventure;
    const left = after.fleet[v.id]?.grainLoad ?? 0;
    if (!moved || left <= 0) {
      useHarvestSession.setState({ pouring: null, into: null });
      const t = after.fleet[into.id];
      store.setHint(
        left <= 0
          ? `⬇️ Unloaded! The trailer has ${litersLabel(t?.grainLoad ?? 0)} of ${findCrop(t?.grainType ?? "")?.label ?? "grain"}.`
          : "That trailer is full! Bring another one, or go sell it.",
      );
    }
  });
  return null;
}
export default HarvestRuntime;
