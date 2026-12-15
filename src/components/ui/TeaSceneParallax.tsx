"use client";

import { useEffect } from "react";

const RANGE = 16;
const EASE = 0.08;

/**
 * Drifts the calm loading backdrop gently opposite the pointer so real
 * waiting screens feel grounded rather than flat. Runs only while mounted
 * inside TeaLoading and stops its animation loop once settled.
 */
export default function TeaSceneParallax() {
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia?.("(pointer: fine)").matches) return;

    const root = document.documentElement;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let frame = 0;

    const loop = () => {
      currentX += (targetX - currentX) * EASE;
      currentY += (targetY - currentY) * EASE;
      root.style.setProperty("--tea-scene-x", `${currentX.toFixed(2)}px`);
      root.style.setProperty("--tea-scene-y", `${currentY.toFixed(2)}px`);

      if (Math.abs(targetX - currentX) > 0.05 || Math.abs(targetY - currentY) > 0.05) {
        frame = requestAnimationFrame(loop);
      } else {
        frame = 0;
      }
    };

    const onMove = (e: PointerEvent) => {
      targetX = -((e.clientX / window.innerWidth) * 2 - 1) * RANGE;
      targetY = -((e.clientY / window.innerHeight) * 2 - 1) * RANGE;
      if (!frame) frame = requestAnimationFrame(loop);
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      if (frame) cancelAnimationFrame(frame);
      root.style.removeProperty("--tea-scene-x");
      root.style.removeProperty("--tea-scene-y");
    };
  }, []);

  return null;
}
