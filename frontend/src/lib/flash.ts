"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import type { FlashbarProps } from "@cloudscape-design/components/flashbar";

export interface FlashInput {
  id?: string;
  type: FlashbarProps.Type;
  header?: ReactNode;
  content: ReactNode;
  dismissible?: boolean;
  autoDismissMs?: number;
  action?: ReactNode;
}

const DEFAULT_SUCCESS_AUTO_DISMISS_MS = 8000;
const EMPTY_FLASHES: FlashbarProps.MessageDefinition[] = [];

let nextId = 1;
let flashes: FlashbarProps.MessageDefinition[] = [];
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function clearTimer(id: string) {
  const existing = timers.get(id);
  if (existing !== undefined) {
    clearTimeout(existing);
    timers.delete(id);
  }
}

export function dismissFlash(id: string): void {
  clearTimer(id);
  const filtered = flashes.filter((item) => item.id !== id);
  if (filtered.length !== flashes.length) {
    flashes = filtered;
    emitChange();
  }
}

export function clearFlashes(): void {
  for (const id of timers.keys()) {
    clearTimer(id);
  }
  if (flashes.length > 0) {
    flashes = [];
    emitChange();
  }
}

export function addFlash(input: FlashInput): string {
  const id = input.id ?? `r53-flash-${Date.now()}-${nextId++}`;
  clearTimer(id);

  const definition: FlashbarProps.MessageDefinition = {
    id,
    type: input.type,
    header: input.header,
    content: input.content,
    dismissible: input.dismissible ?? true,
    action: input.action,
    onDismiss: () => dismissFlash(id),
  };

  flashes = [definition, ...flashes.filter((item) => item.id !== id)];
  emitChange();

  const autoDismissMs =
    input.autoDismissMs ??
    (input.type === "success" ? DEFAULT_SUCCESS_AUTO_DISMISS_MS : undefined);

  if (autoDismissMs !== undefined && autoDismissMs > 0) {
    const timer = setTimeout(() => {
      dismissFlash(id);
    }, autoDismissMs);
    timers.set(id, timer);
  }

  return id;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): FlashbarProps.MessageDefinition[] {
  return flashes;
}

function getServerSnapshot(): FlashbarProps.MessageDefinition[] {
  return EMPTY_FLASHES;
}

export function useFlashes(): FlashbarProps.MessageDefinition[] {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
