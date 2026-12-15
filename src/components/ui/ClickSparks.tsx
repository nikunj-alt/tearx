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
const RAY_COLOUR_DARK = "#f3e2bd";
const RAY_COLOUR_LIGHT = "#b8821c";
const BURST_MS = 420;
const TRAVEL_PX = 18;
const START_LENGTH_PX = 11;
const START_GAP_PX = 3;

type Burst = { x: number; y: number; born: number; colour: string };

/**
 * Picks a visible chai-gold ray colour for the surface directly under the
 * click: bright cream-gold on dark surfaces (matching BhoomiX) and rich
 * amber-gold on light cream/sage surfaces where #f3e2bd would vanish.
 */
function pickRayColour(x: number, y: number): string {
  const stack = document.elementsFromPoint(x, y);
  for (const el of stack) {
    if (el.tagName === "CANVAS") continue;
    const bg = getComputedStyle(el).backgroundColor;
    const match = bg.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/);
    if (!match) continue;
    const alpha = match[4] === undefined ? 1 : Number(match[4]);
    if (alpha < 0.2) continue;
    const lum = (0.2126 * Number(match[1]) + 0.7152 * Number(match[2]) + 0.0722 * Number(match[3])) / 255;
    return lum < 0.5 ? RAY_COLOUR_DARK : RAY_COLOUR_LIGHT;
  }
  return document.documentElement.classList.contains("dark") ? RAY_COLOUR_DARK : RAY_COLOUR_LIGHT;
}

export default function ClickSparks() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    let bursts: Burst[] = [];
    let frame = 0;

    const fit = () => {
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(window.innerWidth * scale);
      canvas.height = Math.round(window.innerHeight * scale);
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    fit();

    const paint = (now: number) => {
      frame = 0;
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      bursts = bursts.filter((b) => now - b.born < BURST_MS);

      ctx.lineWidth = 2;
      ctx.lineCap = "round";

      for (const burst of bursts) {
        const t = Math.min((now - burst.born) / BURST_MS, 1);
        const eased = 1 - (1 - t) ** 3; // ease-out cubic
        const gap = START_GAP_PX + TRAVEL_PX * eased;
        const length = START_LENGTH_PX * (1 - t);
        ctx.strokeStyle = burst.colour;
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
      // Keyboard-activated clicks report 0,0; skip those so a corner burst
      // doesn't fire, while letting all real pointer/touch clicks sparkle.
      if (event.detail === 0 && event.clientX === 0 && event.clientY === 0) return;
      bursts.push({
        x: event.clientX,
        y: event.clientY,
        born: performance.now(),
        colour: pickRayColour(event.clientX, event.clientY),
      });
      if (!frame) frame = requestAnimationFrame(paint);
    };

    // Capture phase, so a click still sparkles even where a control
    // stops the event from bubbling. Touch taps fire click naturally.
    window.addEventListener("click", onClick, true);
    window.addEventListener("resize", fit);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("resize", fit);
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
