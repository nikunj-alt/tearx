"use client";

import { useEffect } from "react";

const RANGE = 22;
const EASE = 0.08;

/**
 * Drifts the fixed cinematic backdrop gently opposite the pointer across the
 * whole site so the hero, translucent sections, and loading states feel grounded
 * in depth.
 */
export default function TeaSceneParallax() {
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    if (!window.matchMedia?.("(pointer: fine)").matches) return;

    const root = document.body;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let frame = 0; let lastX = 999; let lastY = 999;

    const loop = () => {
      currentX += (targetX - currentX) * EASE;
      currentY += (targetY - currentY) * EASE;
      const qx = Math.round(currentX * 2) / 2, qy = Math.round(currentY * 2) / 2;
      if (qx !== lastX) { lastX = qx; root.style.setProperty("--tea-scene-x", `${qx}px`); }
      if (qy !== lastY) { lastY = qy; root.style.setProperty("--tea-scene-y", `${qy}px`); }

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
