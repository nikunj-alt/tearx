"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type LanguageCode = "en" | "hi" | "bn" | "te" | "mr" | "ta" | "gu" | "kn";

export interface AppSettings {
  theme: "light" | "dark";
  language: LanguageCode;
  animations: boolean;
  compactLayout: boolean;
  largerText: boolean;
  highContrast: boolean;
  sidebarCollapsed: boolean;
  useLocation: boolean;
  locationName: string;
  glassTint: number; // 0 ultraclear .. 100 tinted, iOS-style slider
}

const DEFAULT_SETTINGS: AppSettings = {
  theme: "dark",
  language: "en",
  animations: true,
  compactLayout: false,
  largerText: false,
  highContrast: false,
  sidebarCollapsed: false,
  useLocation: true,
  locationName: "Indore",
  glassTint: 50,
};

interface AppSettingsContextType {
  settings: AppSettings;
  updateSetting: <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => void;
  resetDefaults: () => void;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  isSearchOpen: boolean;
  openSearch: () => void;
  closeSearch: () => void;
  isAuthOpen: boolean;
  openAuth: () => void;
  closeAuth: () => void;
}

const AppSettingsContext = createContext<AppSettingsContextType | undefined>(undefined);

export function AppSettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // Load from localStorage on mount scheduled via microtask.
  // One-time migration to dark-glass editorial default while preserving
  // subsequent user light/dark toggles.
  useEffect(() => {
    Promise.resolve().then(() => {
      try {
        const stored = localStorage.getItem("tearx_settings");
        const parsed = stored ? (JSON.parse(stored) as Partial<AppSettings>) : {};
        if (!localStorage.getItem("tearx_theme_v2")) {
          localStorage.setItem("tearx_theme_v2", "1");
          parsed.theme = "dark";
        }
        setSettings((prev) => ({ ...prev, ...parsed }));
      } catch {
        // ignore
      }
    });
  }, []);

  // Sync html root classes for theme, high contrast, text size
  useEffect(() => {
    const root = document.documentElement;
    root.lang = settings.language === "hi" ? "hi" : "en";
    if (settings.theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }

    if (settings.highContrast) {
      root.classList.add("high-contrast");
    } else {
      root.classList.remove("high-contrast");
    }

    if (settings.largerText) {
      root.classList.add("larger-text");
    } else {
      root.classList.remove("larger-text");
    }

    root.style.setProperty("--glass-tint", String(Math.min(100, Math.max(0, settings.glassTint ?? 50)) / 100));
    try {
      localStorage.setItem("tearx_settings", JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  // Global keyboard shortcut for search (⌘K / Ctrl+K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const updateSetting = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setSettings((prev) => ({ ...prev, [key]: value }));
  };

  const resetDefaults = () => {
    setSettings(DEFAULT_SETTINGS);
  };

  return (
    <AppSettingsContext.Provider
      value={{
        settings,
        updateSetting,
        resetDefaults,
        isSettingsOpen,
        openSettings: () => setIsSettingsOpen(true),
        closeSettings: () => setIsSettingsOpen(false),
        isSearchOpen,
        openSearch: () => setIsSearchOpen(true),
        closeSearch: () => setIsSearchOpen(false),
        isAuthOpen,
        openAuth: () => setIsAuthOpen(true),
        closeAuth: () => setIsAuthOpen(false),
      }}
    >
      {children}
    </AppSettingsContext.Provider>
  );
}

export function useAppSettings() {
  const context = useContext(AppSettingsContext);
  if (!context) {
    throw new Error("useAppSettings must be used within an AppSettingsProvider");
  }
  return context;
}
