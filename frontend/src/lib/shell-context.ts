"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import type { AppLayoutProps } from "@cloudscape-design/components/app-layout";
import type { BreadcrumbGroupProps } from "@cloudscape-design/components/breadcrumb-group";

export interface ShellPageConfig {
  breadcrumbs?: BreadcrumbGroupProps.Item[];
  contentType?: AppLayoutProps.ContentType;
  onFocusFilter?: () => void;
  onCreate?: () => void;
}

let currentConfig: ShellPageConfig = {};
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function setShellPageConfig(config: ShellPageConfig): void {
  currentConfig = config;
  emit();
}

export function clearShellPageConfig(): void {
  currentConfig = {};
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): ShellPageConfig {
  return currentConfig;
}

export function useShellPageConfig(): ShellPageConfig {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useRegisterShellPage(config: ShellPageConfig): void {
  const onFocusFilterRef = useRef(config.onFocusFilter);
  const onCreateRef = useRef(config.onCreate);

  useEffect(() => {
    onFocusFilterRef.current = config.onFocusFilter;
    onCreateRef.current = config.onCreate;
  }, [config.onFocusFilter, config.onCreate]);

  const breadcrumbsKey = JSON.stringify(config.breadcrumbs ?? null);

  const hasFilter = Boolean(config.onFocusFilter);
  const hasCreate = Boolean(config.onCreate);

  useEffect(() => {
    setShellPageConfig({
      breadcrumbs: config.breadcrumbs,
      contentType: config.contentType,
      onFocusFilter: hasFilter ? () => onFocusFilterRef.current?.() : undefined,
      onCreate: hasCreate ? () => onCreateRef.current?.() : undefined,
    });
    return () => {
      clearShellPageConfig();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [breadcrumbsKey, config.contentType, hasFilter, hasCreate]);
}
