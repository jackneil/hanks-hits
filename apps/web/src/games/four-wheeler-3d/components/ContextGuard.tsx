"use client";
import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

/** How long the browser gets to hand a lost 3D context back, in milliseconds. */
export const RESTORE_WAIT_MS = 2500;

/**
 * Keeps the 3D view alive. When the computer runs low on graphics memory
 * (or the graphics driver resets), the browser takes the WebGL context away
 * and the world turns into a blank white page with only the buttons left.
 * The browser sometimes hands it back; if it has not within RESTORE_WAIT_MS,
 * `onDead` asks the game to build a fresh canvas, and the ride carries on
 * from where it was (position, cash and progress live in the stores).
 *
 * On unmount it also clears the old renderer's caches (gl.dispose), so a
 * replaced canvas does not keep the last world's buffers alive in memory.
 */
export function ContextGuard({ onDead }: { onDead: () => void }) {
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const canvas = gl?.domElement;
    if (!canvas) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const lost = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (gl.getContext().isContextLost()) onDead();
      }, RESTORE_WAIT_MS);
    };
    const restored = () => {
      if (timer) clearTimeout(timer);
      timer = null;
    };
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    return () => {
      if (timer) clearTimeout(timer);
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
    };
  }, [gl, onDead]);
  useEffect(() => () => gl?.dispose?.(), [gl]);
  return null;
}
