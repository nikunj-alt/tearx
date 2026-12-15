"use client";

import RippleDistortion from "@/components/ui/ripple-distortion";
import { TEARX_LOGO_SRC } from "@/components/ui/BrandLogo";

interface TeaRippleLogoProps {
  className?: string;
  variant?: "panel" | "circle";
}

/**
 * The TeaRX mark as a water surface the pointer disturbs — the exact
 * BhoomiX RippleDistortion effect, re-tuned for the TeaRX logo and its
 * deep green and chai-gold palette.
 *
 * The tuning lives here rather than at each call site, so every placement
 * stays consistent. `swirl` and `rings` in particular only look right in
 * combination.
 */
export default function TeaRippleLogo({
  className = "",
  variant = "panel",
}: TeaRippleLogoProps) {
  const isCircle = variant === "circle";

  const ripple = (
    <RippleDistortion
      src={TEARX_LOGO_SRC}
      brushSize={isCircle ? 120 : 190}
      strength={0.16}
      swirl={1.1}
      rings={5}
      spread={5}
      fade={2.6}
      spacing={12}
      glint={0.35}
      /* A light split is enough to suggest water bending light; heavy
         dispersion reads as an RGB glitch instead of refraction. */
      dispersion={0.12}
      /* The logo keeps its own colour (grayscale off). The tint tips the
         disturbed water toward chai-gold so the ripples read as part of
         the logo rather than an effect laid over it. */
      tint="#e0ad4a"
      tintAmount={0.35}
      highlightColor="#fff3cf"
      grayscale={false}
      trigger="both"
      clickStrength={2.4}
      quality="medium"
      fit={isCircle ? "cover" : "contain"}
      scale={isCircle ? 1.15 : 0.78}
      offsetY={isCircle ? 0 : 0.08}
      circleCrop
      backdropColor="#0e2b21"
      className={isCircle ? "h-full w-full !bg-[#0e2b21]" : `absolute inset-0 !bg-[#0e2b21] ${className}`.trim()}
    />
  );

  if (isCircle) {
    return (
      <div
        className={`relative aspect-square shrink-0 overflow-hidden rounded-full bg-[#0e2b21] ${className}`.trim()}
        aria-label="TeaRX interactive water-ripple logo"
      >
        {ripple}
      </div>
    );
  }

  return (
    <>
      {ripple}
      <span className="sr-only">TeaRX logo on water</span>
    </>
  );
}
