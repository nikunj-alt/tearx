"use client";

import { getAvatarBackground, getUserInitials } from "@/lib/avatar";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  name?: string | null;
  userId?: string | null;
  email?: string | null;
  size?: "sm" | "md" | "lg";
  showOnline?: boolean;
  className?: string;
}

const SIZES = {
  sm: "h-8 w-8 text-[11px]",
  md: "h-9 w-9 text-xs",
  lg: "h-11 w-11 text-sm",
} as const;

/**
 * Circular initials profile picture generated from the first letter of the
 * user's first name and surname. Used across both phone and desktop UI
 * in place of displaying the user's name string.
 */
export default function UserAvatar({
  name,
  userId,
  email,
  size = "md",
  showOnline = false,
  className,
}: UserAvatarProps) {
  const initials = getUserInitials(name, userId || email);
  const background = getAvatarBackground(name || userId || email);
  const label = initials;

  return (
    <span
      role="img"
      aria-label={`Profile avatar ${label}`}
      style={{ background }}
      className={cn(
        "relative inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold tracking-wider text-[#fff8e7]",
        "ring-2 ring-[#c99730]/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.32),0_4px_12px_rgba(0,0,0,0.28)]",
        SIZES[size],
        className,
      )}
    >
      <span>{initials}</span>
      {showOnline && (
        <span
          aria-hidden="true"
          className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-white dark:ring-[#0b1f17]"
        />
      )}
    </span>
  );
}
