"use client";

import { useDeviceProfile } from "@/hooks/useDeviceProfile";

/**
 * Root mount that keeps `<html data-device="..." data-pointer="...">` in sync
 * across phones, tablets, desktops, and orientation changes.
 */
export default function DeviceAdapter() {
  useDeviceProfile();
  return null;
}
