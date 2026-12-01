import { useSyncExternalStore } from "react";

export type PersistedStore<T extends object> = {
  get(): T;
  set(patch: Partial<T>): void;
  subscribe(listener: () => void): () => void;
  getServerSnapshot(): T;
};

/**
 * Tiny external store backed by localStorage (lazy-loaded, merged over defaults).
 * `migrate` upgrades data saved by older versions of the app.
 */
export function createPersistedStore<T extends object>(
  key: string,
  defaults: T,
  migrate?: (saved: Partial<T> & Record<string, unknown>) => Partial<T>,
): PersistedStore<T> {
  let state = defaults;
  let loaded = false;
  const listeners = new Set<() => void>();

  const persist = () => {
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch {
      /* quota / private mode */
    }
  };

  const load = () => {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<T> & Record<string, unknown>;
      const upgraded = migrate ? migrate(saved) : saved;
      state = { ...defaults, ...upgraded };
      if (upgraded !== saved) persist();
    } catch {
      /* corrupted → defaults */
    }
  };

  return {
    get() {
      load();
      return state;
    },
    set(patch) {
      load();
      state = { ...state, ...patch };
      persist();
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getServerSnapshot: () => defaults,
  };
}

export function usePersistedStore<T extends object>(store: PersistedStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}
