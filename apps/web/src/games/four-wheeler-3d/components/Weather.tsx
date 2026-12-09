"use client";

/**
 * Rain, snow and the snow blanket on the ground.
 *
 * Snow is a point cloud of soft round flakes. Rain is not: real rain reads as
 * thin slanted streaks, so it is one LineSegments with a short line per drop,
 * leaning the way the wind blows it. Both ride along with the player and
 * recycle anything that falls past his feet, and both build their buffer once
 * so the render loop only moves numbers. One geometry each, one draw call
 * each, which is what keeps it cheap on a phone.
 */

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import type { Weather } from "../lib/dayNight";
import { useGameContext } from "../lib/gameContext";
import { useFourWheeler3dStore } from "../lib/store";
import { liveShelters, underShelter } from "../lib/rvExtras";
import { heightAt } from "../lib/terrain";
import { dormancyFor, roadsMuddy, weatherLive } from "../lib/weatherState";
import { seasonUniforms } from "./seasonUniforms";
import {
  setTerrainSnowLevel,
  setTerrainSnowPack,
  setTerrainWetness,
} from "./terrainMaterial";

/** A soft round dot, white in the middle and fading out (alpha in green). */
function flakeTexture(): THREE.DataTexture {
  const n = 32;
  const px = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = Math.hypot(x - n / 2 + 0.5, y - n / 2 + 0.5) / (n / 2);
      const a = Math.round(255 * Math.max(0, 1 - d) ** 1.5);
      px.set([a, a, a, 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(px, n, n);
  t.needsUpdate = true;
  return t;
}

/** How many flakes are in the air at once. */
const PARTICLES = 1500;

/** How many rain drops are in the air at once. */
const DROPS = 2000;

/** How fast rain falls, in meters per second. */
const RAIN_FALL = 26;

/** How hard the wind pushes the rain sideways, in meters per second. */
const RAIN_DRIFT = 4.5;

/** The shortest and longest streak one drop is drawn as, in meters. */
const STREAK_MIN = 0.55;
const STREAK_MAX = 1.1;

/** The box the weather falls inside, centred on the player. */
const SPREAD = 60;
const CEILING = 40;

/**
 * A tiny repeatable number source. The starting scatter is built during a
 * render, so it has to be the same every time the component runs.
 */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * The weather's mark on the land: dirt turns to mud while it rains and all
 * the next day, and the plants follow the seasons (lib/weatherState.ts).
 * Remembers the last rainy day in the save so the mud survives a reload.
 */
function useGroundWeather(weather: Weather) {
  const day = useFourWheeler3dStore((s) => s.progress.day);
  const hour = useFourWheeler3dStore((s) => Math.floor(s.clock));
  const lastRainDay = useFourWheeler3dStore(
    (s) => s.progress.adventure.lastRainDay ?? -1,
  );
  useEffect(() => {
    if (weather === "rainy" && lastRainDay !== day)
      useFourWheeler3dStore.getState().updateProgress((p) => ({
        ...p,
        adventure: { ...p.adventure, lastRainDay: day },
      }));
  }, [weather, day, lastRainDay]);
  useEffect(() => {
    const muddy = roadsMuddy(day, weather, lastRainDay);
    weatherLive.roadsMuddy = muddy;
    seasonUniforms.uRoadMud.value = muddy ? 1 : 0;
    const dormant = devSeason() ?? dormancyFor(day, hour, weather);
    weatherLive.dormancy = dormant;
    seasonUniforms.uDormant.value = dormant;
  }, [weather, day, hour, lastRainDay]);
}

/** Dev only: `?season=winter|fall|spring|summer` forces the plant look. */
function devSeason(): number | null {
  if (process.env.NODE_ENV === "production" || typeof window === "undefined")
    return null;
  const s = new URLSearchParams(window.location.search).get("season");
  return s === "winter" ? 1 : s === "fall" ? 0.55 : s === "spring" ? 0.3 : s === "summer" ? 0 : null;
}

export function WeatherEffects({
  weather,
  snowLevel,
}: {
  weather: Weather;
  snowLevel: number;
}) {
  const { playerPos } = useGameContext();
  const pointsRef = useRef<THREE.Points>(null);
  const recycleRef = useRef(seeded(0xfa11));

  useGroundWeather(weather);
  // The ground's snow blanket lives in the shared terrain material.
  useEffect(() => {
    setTerrainSnowLevel(snowLevel);
    // While it is falling the top layer is fresh powder, and it only packs
    // down once it is deep. After the storm the whole blanket is packed.
    setTerrainSnowPack(
      weather === "snowy" ? Math.max(0, (snowLevel - 0.5) * 2) : 1,
    );
  }, [snowLevel, weather]);

  // Rain soaks the ground: darker soil, glossy trails, fuller puddles.
  useEffect(() => {
    setTerrainWetness(weather === "rainy" ? 1 : 0);
  }, [weather]);

  const geometry = useMemo(() => {
    const random = seeded(0x5eed);
    const positions = new Float32Array(PARTICLES * 3);
    for (let i = 0; i < PARTICLES; i++) {
      positions[i * 3] = (random() - 0.5) * SPREAD * 2;
      positions[i * 3 + 1] = random() * CEILING;
      positions[i * 3 + 2] = (random() - 0.5) * SPREAD * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  // Flakes are soft round dots. Rain has its own component below.
  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: "#ffffff",
        size: 0.3,
        opacity: 0.9,
        transparent: true,
        depthWrite: false,
        // A soft round flake, not a square sprite.
        alphaMap: flakeTexture(),
      }),
    [],
  );

  useEffect(() => () => material.dispose(), [material]);

  const snowing = weather === "snowy";

  useFrame((_state, delta) => {
    if (!snowing) return;
    const points = pointsRef.current;
    if (!points) return;
    const recycle = recycleRef.current;

    const player = playerPos.current;
    points.position.set(player.x, 0, player.z);

    const attribute = points.geometry.getAttribute("position");
    const array = attribute.array as Float32Array;
    const fall = 3.2;
    const drift = 0.9;
    const step = Math.min(delta, 0.1);

    for (let i = 0; i < PARTICLES; i++) {
      const at = i * 3;
      array[at + 1] -= fall * step;
      array[at] += drift * step;
      if (array[at + 1] < -6) {
        // Back to the top of the box, in a fresh spot.
        array[at + 1] = CEILING;
        array[at] = (recycle() - 0.5) * SPREAD * 2;
        array[at + 2] = (recycle() - 0.5) * SPREAD * 2;
      }
      if (array[at] > SPREAD) array[at] -= SPREAD * 2;
    }
    attribute.needsUpdate = true;
  });

  if (weather === "rainy") return <Rain />;
  if (!snowing) return null;

  return (
    <points
      ref={pointsRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}

/**
 * Rain as streaks.
 *
 * Every drop is one short line leaning along the way it travels, which is
 * what a falling drop looks like to an eye (and to a camera). The lean comes
 * straight from the speed: down at `RAIN_FALL`, sideways at `RAIN_DRIFT`.
 * Two points per drop, one buffer, one draw call.
 */
function Rain() {
  const { playerPos } = useGameContext();
  const linesRef = useRef<THREE.LineSegments>(null);
  const recycleRef = useRef(seeded(0x2a12));

  // The streak leans exactly the way the drop moves.
  const speed = Math.hypot(RAIN_DRIFT, RAIN_FALL);
  const leanX = RAIN_DRIFT / speed;
  const leanY = -RAIN_FALL / speed;

  // How long each drop's streak is. Mixed lengths read as depth.
  const lengths = useMemo(() => {
    const random = seeded(0xd20b);
    const out = new Float32Array(DROPS);
    for (let i = 0; i < DROPS; i++)
      out[i] = STREAK_MIN + random() * (STREAK_MAX - STREAK_MIN);
    return out;
  }, []);

  const geometry = useMemo(() => {
    const random = seeded(0x7a11);
    // Two vertices per drop: the head, then the tail behind it.
    const positions = new Float32Array(DROPS * 6);
    for (let i = 0; i < DROPS; i++) {
      const at = i * 6;
      positions[at] = (random() - 0.5) * SPREAD * 2;
      positions[at + 1] = random() * CEILING;
      positions[at + 2] = (random() - 0.5) * SPREAD * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    return geo;
  }, []);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const material = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: "#9fb6cd",
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => () => material.dispose(), [material]);

  useFrame((_state, delta) => {
    const lines = linesRef.current;
    if (!lines) return;
    const recycle = recycleRef.current;

    const player = playerPos.current;
    lines.position.set(player.x, 0, player.z);
    // Rain stops at an RV awning (lib/rvExtras.ts): a drop under one isn't drawn.
    const shelters = liveShelters(useFourWheeler3dStore.getState().progress.adventure.fleet, heightAt);

    const attribute = lines.geometry.getAttribute("position");
    const array = attribute.array as Float32Array;
    const step = Math.min(delta, 0.1);

    for (let i = 0; i < DROPS; i++) {
      const at = i * 6;
      array[at + 1] -= RAIN_FALL * step;
      array[at] += RAIN_DRIFT * step;
      if (array[at + 1] < -6) {
        // Back to the top of the box, in a fresh spot.
        array[at + 1] = CEILING;
        array[at] = (recycle() - 0.5) * SPREAD * 2;
        array[at + 2] = (recycle() - 0.5) * SPREAD * 2;
      }
      if (array[at] > SPREAD) array[at] -= SPREAD * 2;
      // The tail trails behind the head, along the lean.
      const length = lengths[i];
      array[at + 3] = array[at] - leanX * length;
      array[at + 4] = array[at + 1] - leanY * length;
      array[at + 5] = array[at + 2];
      // Under an awning the streak shrinks to nothing (it keeps falling, unseen).
      if (shelters.length && underShelter(shelters, player.x + array[at], array[at + 1], player.z + array[at + 2])) {
        array[at + 3] = array[at];
        array[at + 4] = array[at + 1];
      }
    }
    attribute.needsUpdate = true;
  });

  return (
    <lineSegments
      ref={linesRef}
      geometry={geometry}
      material={material}
      frustumCulled={false}
    />
  );
}

export default WeatherEffects;
