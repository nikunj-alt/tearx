"use client";

import { useEffect, useRef } from "react";

/**
 * TeaRX click sparks: a small burst of chai-gold rays wherever a click
 * lands. Written fresh for TeaRX.
 *
 * The canvas never intercepts input, adds nothing to layout, and the
 * animation loop exists only while a burst is on screen — an idle page
 * does no work at all. People who prefer reduced motion get no effect.
 */

const RAY_COUNT = 8;
const RAY_COLOUR = "#f3e2bd";
const BURST_MS = 420;
const TRAVEL_PX = 18;
const START_LENGTH_PX = 11;
const START_GAP_PX = 3;

type Burst = { x: number; y: number; born: number };

export default function ClickSparks() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let bursts: Burst[] = [];
    let frame = 0;

    const fit = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * scale);
      canvas.height = Math.round(window.innerHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    fit();

    const paint = (now: number) => {
      frame = 0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      bursts = bursts.filter((b) => now - b.born < BURST_MS);

      ctx.strokeStyle = RAY_COLOUR;
      ctx.lineWidth = 2;
      ctx.lineCap = "round";

      for (const burst of bursts) {
        const t = Math.min((now - burst.born) / BURST_MS, 1);
        const eased = 1 - (1 - t) ** 3; // ease-out cubic
        const gap = START_GAP_PX + TRAVEL_PX * eased;
        const length = START_LENGTH_PX * (1 - t);
        ctx.globalAlpha = 1 - t * t;
        ctx.beginPath();
        for (let i = 0; i < RAY_COUNT; i += 1) {
          const angle = (i / RAY_COUNT) * Math.PI * 2 - Math.PI / 2;
          const dx = Math.cos(angle);
          const dy = Math.sin(angle);
          ctx.moveTo(burst.x + dx * gap, burst.y + dy * gap);
          ctx.lineTo(burst.x + dx * (gap + length), burst.y + dy * (gap + length));
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Keep looping only while something is still visible.
      if (bursts.length > 0) frame = requestAnimationFrame(paint);
    };

    const onClick = (event: MouseEvent) => {
      if (calm.matches) return;
      // Keyboard-activated clicks report 0,0; a burst in the corner
      // would look like a glitch, so those are left alone.
      if (event.detail === 0) return;
      bursts.push({ x: event.clientX, y: event.clientY, born: performance.now() });
      if (!frame) frame = requestAnimationFrame(paint);
    };

    const onCalmChange = () => {
      if (!calm.matches) return;
      bursts = [];
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    };

    // Capture phase, so a click still sparkles even where a control
    // stops the event from bubbling. Touch taps fire click naturally.
    window.addEventListener("click", onClick, true);
    window.addEventListener("resize", fit);
    calm.addEventListener("change", onCalmChange);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("resize", fit);
      calm.removeEventListener("change", onCalmChange);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] h-full w-full"
    />
  );
}
