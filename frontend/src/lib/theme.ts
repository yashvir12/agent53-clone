"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  applyDensity,
  applyMode,
  Density,
  Mode,
} from "@cloudscape-design/global-styles";

export type ThemePreference = "light" | "dark" | "system";
export type DensityPreference = "comfortable" | "compact";

export const THEME_STORAGE_KEY = "r53_theme";
export const DENSITY_STORAGE_KEY = "r53_density";

/**
 * Inline pre-paint script to apply Cloudscape body classes (`awsui-dark-mode`,
 * `awsui-compact-mode`) before first paint so reloads do not flash light/comfortable.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}")||"light";var d=localStorage.getItem("${DENSITY_STORAGE_KEY}")||"comfortable";var dark=t==="dark"||(t==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var b=document.body;if(b){b.classList.toggle("awsui-dark-mode",!!dark);b.classList.toggle("awsui-compact-mode",d==="compact");}}catch(e){}})();`;

interface ThemeState {
  theme: ThemePreference;
  density: DensityPreference;
}

const DEFAULT_STATE: ThemeState = {
  theme: "light",
  density: "comfortable",
};

let currentState: ThemeState = DEFAULT_STATE;
let initializedFromStorage = false;
const listeners = new Set<() => void>();

function isValidTheme(value: string | null): value is ThemePreference {
  return value === "light" || value === "dark" || value === "system";
}

function isValidDensity(value: string | null): value is DensityPreference {
  return value === "comfortable" || value === "compact";
}

function readStateFromStorage(): ThemeState {
  if (typeof window === "undefined") {
    return DEFAULT_STATE;
  }
  try {
    const rawTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    const rawDensity = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return {
      theme: isValidTheme(rawTheme) ? rawTheme : "light",
      density: isValidDensity(rawDensity) ? rawDensity : "comfortable",
    };
  } catch {
    return DEFAULT_STATE;
  }
}

export function resolveMode(theme: ThemePreference): Mode {
  if (theme === "dark") {
    return Mode.Dark;
  }
  if (theme === "system" && typeof window !== "undefined") {
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches
      ? Mode.Dark
      : Mode.Light;
  }
  return Mode.Light;
}

function applyThemeToDom(state: ThemeState): void {
  if (typeof document === "undefined" || !document.body) {
    return;
  }
  applyMode(resolveMode(state.theme));
  applyDensity(
    state.density === "compact" ? Density.Compact : Density.Comfortable,
  );
}

function ensureInitialized() {
  if (!initializedFromStorage && typeof window !== "undefined") {
    initializedFromStorage = true;
    currentState = readStateFromStorage();
  }
}

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function setThemePreference(theme: ThemePreference): void {
  ensureInitialized();
  currentState = { ...currentState, theme };
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors (e.g. private browsing restrictions).
  }
  applyThemeToDom(currentState);
  emit();
}

export function setDensityPreference(density: DensityPreference): void {
  ensureInitialized();
  currentState = { ...currentState, density };
  try {
    window.localStorage.setItem(DENSITY_STORAGE_KEY, density);
  } catch {
    // Ignore storage errors.
  }
  applyThemeToDom(currentState);
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ThemeState {
  ensureInitialized();
  return currentState;
}

function getServerSnapshot(): ThemeState {
  return DEFAULT_STATE;
}

export function useThemeSettings() {
  const state = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    applyThemeToDom(state);

    if (state.theme !== "system" || typeof window === "undefined") {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => applyThemeToDom(state);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, [state]);

  return {
    theme: state.theme,
    density: state.density,
    resolvedMode: resolveMode(state.theme),
    setTheme: setThemePreference,
    setDensity: setDensityPreference,
  };
}
