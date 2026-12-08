"use client";

import { useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/**
 * The current URL #fragment, kept up to date on hashchange. null during
 * server rendering and hydration, since the server never sees the fragment.
 */
export function useUrlHash(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => null
  );
}
