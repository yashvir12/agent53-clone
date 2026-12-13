"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

export { ShortcutsModal } from "@/components/shell/ShortcutsModal";

export interface UseShortcutsOptions {
  enabled?: boolean;
  onFocusFilter?: () => void;
  onCreate?: () => void;
  onOpenHelp?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return Boolean(
    target.closest('[contenteditable="true"], [role="textbox"]'),
  );
}

export function useShortcuts({
  enabled = true,
  onFocusFilter,
  onCreate,
  onOpenHelp,
}: UseShortcutsOptions = {}) {
  const router = useRouter();
  const pendingG = useRef(false);
  const gTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const clearChord = () => {
      pendingG.current = false;
      if (gTimer.current !== null) {
        clearTimeout(gTimer.current);
        gTimer.current = null;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }

      const key = event.key;

      if (pendingG.current) {
        clearChord();
        if (key.toLowerCase() === "h") {
          event.preventDefault();
          router.push("/route53/v2/hostedzones");
        }
        return;
      }

      if (key === "/") {
        if (onFocusFilter) {
          event.preventDefault();
          onFocusFilter();
        }
        return;
      }

      if (key.toLowerCase() === "c") {
        if (onCreate) {
          event.preventDefault();
          onCreate();
        }
        return;
      }

      if (key.toLowerCase() === "g") {
        pendingG.current = true;
        gTimer.current = setTimeout(clearChord, 1000);
        return;
      }

      if (key === "?") {
        if (onOpenHelp) {
          event.preventDefault();
          onOpenHelp();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearChord();
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [enabled, onCreate, onFocusFilter, onOpenHelp, router]);
}
