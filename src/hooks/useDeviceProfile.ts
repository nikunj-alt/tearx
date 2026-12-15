"use client";

import { useEffect, useState } from "react";

export type DeviceKind = "phone" | "tablet" | "desktop";

export interface DeviceProfile {
  device: DeviceKind;
  isPhone: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isTouch: boolean;
}

const DEFAULT_PROFILE: DeviceProfile = {
  device: "desktop",
  isPhone: false,
  isTablet: false,
  isDesktop: true,
  isTouch: false,
};

export function detectDeviceProfile(): DeviceProfile {
  if (typeof window === "undefined") return DEFAULT_PROFILE;

  const width = window.innerWidth;
  const uaMobile =
    typeof navigator !== "undefined" &&
    /Android.*Mobile|iPhone|iPod|Windows Phone|BlackBerry|Opera Mini/i.test(navigator.userAgent);
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  const isTouch = coarse || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0);

  let device: DeviceKind = "desktop";
  if (width < 640 || (uaMobile && width < 768)) {
    device = "phone";
  } else if (width < 1024) {
    device = "tablet";
  }

  return {
    device,
    isPhone: device === "phone",
    isTablet: device === "tablet",
    isDesktop: device === "desktop",
    isTouch,
  };
}

/**
 * Runtime device classifier that keeps `device` and `isTouch` synchronized
 * across resizes and orientation changes.
 */
export function useDeviceProfile(): DeviceProfile {
  const [profile, setProfile] = useState<DeviceProfile>(DEFAULT_PROFILE);

  useEffect(() => {
    const sync = () => {
      const next = detectDeviceProfile();
      setProfile((prev) =>
        prev.device === next.device && prev.isTouch === next.isTouch ? prev : next,
      );
      document.documentElement.dataset.device = next.device;
      document.documentElement.dataset.pointer = next.isTouch ? "touch" : "fine";
    };

    sync();
    window.addEventListener("resize", sync, { passive: true });
    window.addEventListener("orientationchange", sync, { passive: true });
    const mq = window.matchMedia?.("(pointer: coarse)");
    mq?.addEventListener?.("change", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
      mq?.removeEventListener?.("change", sync);
    };
  }, []);

  return profile;
}
