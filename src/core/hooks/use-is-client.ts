import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => {};

/** false during SSR/hydration, true afterwards — safe gate for localStorage & other browser-only APIs. */
export function useIsClient() {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
