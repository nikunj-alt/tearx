"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

/**
 * The TeaRX dinosaur as a cup of chai: moving a pointer across the
 * emblem stirs small rings through it, and a press sends one stronger
 * ripple out with a little chai-gold glint on the crests. Written fresh
 * for TeaRX in its own deep green and gold.
 *
 * At rest the shader samples the logo untouched, so the mark is never
 * cropped or bent until someone touches it. The plain logo sits
 * underneath the whole time: no WebGL, a failed image, or a preference
 * for reduced motion all simply leave the static emblem. Frames run
 * only while a ripple is alive, and never while the panel is off screen
 * or the tab is hidden, so the sign-in form pays nothing for this.
 */

const MAX_RIPPLES = 12;
const RIPPLE_SECONDS = 1.7;

const VERTEX = `
attribute vec2 aCorner;
varying vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}
`;

const FRAGMENT = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uLogo;
uniform float uNow;
uniform vec4 uRipples[${MAX_RIPPLES}];

void main() {
  float rim = distance(vUv, vec2(0.5));
  if (rim > 0.5) discard;
  // Ripples die out before the edge, so the circle itself stays crisp.
  float inside = 1.0 - smoothstep(0.40, 0.50, rim);

  vec2 shift = vec2(0.0);
  float glint = 0.0;
  for (int i = 0; i < ${MAX_RIPPLES}; i++) {
    vec4 ripple = uRipples[i];
    if (ripple.w <= 0.0) continue;
    float age = uNow - ripple.z;
    if (age < 0.0 || age > ${RIPPLE_SECONDS.toFixed(1)}) continue;
    vec2 away = vUv - ripple.xy;
    float d = length(away);
    vec2 dir = d > 0.0001 ? away / d : vec2(1.0, 0.0);
    float front = age * 0.38;
    float band = exp(-pow((d - front) * 7.5, 2.0));
    float strength = exp(-age * 2.0) * ripple.w;
    float wave = sin(d * 64.0 - age * 17.0);
    // Mostly outward, with a sideways stir so it swirls like tea.
    vec2 tangent = vec2(-dir.y, dir.x);
    shift += (dir + tangent * 0.35) * wave * band * strength * 0.011;
    glint += band * strength * max(wave, 0.0);
  }
  shift *= inside;

  // A whisper of colour separation through the moving surface; with no
  // shift all three samples land on the same texel and the logo is exact.
  vec4 base = texture2D(uLogo, vUv + shift);
  vec3 colour = vec3(
    texture2D(uLogo, vUv + shift * 1.25).r,
    base.g,
    texture2D(uLogo, vUv + shift * 0.75).b
  );
  colour += vec3(0.79, 0.59, 0.19) * glint * 0.16; // chai gold on crests
  float alpha = 1.0 - smoothstep(0.494, 0.5, rim);
  gl_FragColor = vec4(colour, alpha);
}
`;

type Ripple = { x: number; y: number; born: number; strength: number };

function compile(gl: WebGLRenderingContext, kind: number, source: string) {
  const shader = gl.createShader(kind);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export default function ChaiRippleLogo({ className = "" }: { className?: string }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (calm.matches) return; // static logo only

    const gl = canvas.getContext("webgl", { alpha: true, antialias: true });
    if (!gl) return;
    const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const corners = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, corners);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aCorner = gl.getAttribLocation(program, "aCorner");
    gl.enableVertexAttribArray(aCorner);
    gl.vertexAttribPointer(aCorner, 2, gl.FLOAT, false, 0, 0);
    const uNow = gl.getUniformLocation(program, "uNow");
    const uRipples = gl.getUniformLocation(program, "uRipples[0]");

    let ripples: Ripple[] = [];
    let frame = 0;
    let textured = false;
    let onScreen = true;
    let disposed = false;
    const seconds = () => performance.now() / 1000;

    const draw = () => {
      frame = 0;
      if (!textured || disposed) return;
      const now = seconds();
      ripples = ripples.filter((r) => now - r.born <= RIPPLE_SECONDS);
      const packed = new Float32Array(MAX_RIPPLES * 4);
      ripples.slice(-MAX_RIPPLES).forEach((r, i) => {
        packed.set([r.x, r.y, r.born, r.strength], i * 4);
      });
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uNow, now);
      gl.uniform4fv(uRipples, packed);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (ripples.length > 0 && onScreen && !document.hidden) {
        frame = requestAnimationFrame(draw);
      }
    };
    const wake = () => {
      if (!frame && onScreen && !document.hidden) frame = requestAnimationFrame(draw);
    };

    const fit = () => {
      const side = wrap.clientWidth;
      if (!side) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      const pixels = Math.min(Math.round(side * scale), 512);
      if (canvas.width !== pixels) {
        canvas.width = pixels;
        canvas.height = pixels;
      }
      wake();
    };

    const logo = new window.Image();
    logo.onload = () => {
      if (disposed) return;
      const texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, logo);
      textured = true;
      fit();
      draw();
      setLive(true);
    };
    logo.src = "/logo.png"; // a failure just leaves the static logo

    let lastStir = 0;
    let lastAt = { x: -1, y: -1 };
    const place = (event: PointerEvent) => {
      const box = wrap.getBoundingClientRect();
      return {
        x: (event.clientX - box.left) / box.width,
        y: 1 - (event.clientY - box.top) / box.height,
      };
    };
    const stir = (event: PointerEvent) => {
      const at = place(event);
      const now = performance.now();
      const moved = Math.hypot(at.x - lastAt.x, at.y - lastAt.y);
      if (now - lastStir < 70 && moved < 0.08) return;
      lastStir = now;
      lastAt = at;
      ripples.push({ ...at, born: seconds(), strength: 0.5 });
      wake();
    };
    const press = (event: PointerEvent) => {
      ripples.push({ ...place(event), born: seconds(), strength: 1.5 });
      wake();
    };
    const onVisibility = () => {
      if (document.hidden && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      } else {
        wake();
      }
    };
    const onCalm = () => {
      if (!calm.matches) return;
      ripples = [];
      setLive(false);
    };

    const watched = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) wake();
      else if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    });
    watched.observe(wrap);
    const sized = new ResizeObserver(fit);
    sized.observe(wrap);
    wrap.addEventListener("pointermove", stir);
    wrap.addEventListener("pointerdown", press);
    document.addEventListener("visibilitychange", onVisibility);
    calm.addEventListener("change", onCalm);

    return () => {
      disposed = true;
      if (frame) cancelAnimationFrame(frame);
      watched.disconnect();
      sized.disconnect();
      wrap.removeEventListener("pointermove", stir);
      wrap.removeEventListener("pointerdown", press);
      document.removeEventListener("visibilitychange", onVisibility);
      calm.removeEventListener("change", onCalm);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return (
    <div ref={wrapRef} className={`relative aspect-square shrink-0 ${className}`}>
      <Image
        src="/logo.png"
        alt="TeaRX logo — a dinosaur holding a cup of chai"
        fill
        sizes="260px"
        className={`rounded-full object-cover transition-opacity ${live ? "opacity-0" : ""}`}
      />
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 h-full w-full touch-pan-y"
      />
    </div>
  );
}
