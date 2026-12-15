"use client";

import { useEffect } from "react";

const BLOCKED_CTRL_SHIFT = new Set(["i", "j", "c", "k"]);

export default function DisableInspect() {
  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      event.preventDefault();
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const mod = event.ctrlKey || event.metaKey;
      const isF12 = event.key === "F12";
      const isDevTools =
        (mod && event.shiftKey && BLOCKED_CTRL_SHIFT.has(key)) ||
        (event.metaKey && event.altKey && BLOCKED_CTRL_SHIFT.has(key));
      const isViewSource = mod && !event.shiftKey && !event.altKey && key === "u";

      if (isF12 || isDevTools || isViewSource) {
        event.preventDefault();
      }
    };

    document.addEventListener("contextmenu", onContextMenu, true);
    window.addEventListener("contextmenu", onContextMenu, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu, true);
      window.removeEventListener("contextmenu", onContextMenu, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, []);

  return null;
}
