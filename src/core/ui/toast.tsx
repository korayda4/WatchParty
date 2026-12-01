"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "@/core/hooks/use-fullscreen";
import { cn } from "@/core/lib/cn";
import { CheckCircle, Info, Warning } from "./icons";

export type ToastTone = "info" | "success" | "warning";
type ToastItem = { id: number; text: string; tone: ToastTone };

const VISIBLE_MS = 5000;
const MAX = 3;

let items: ToastItem[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const toast = {
  show(text: string, tone: ToastTone = "info") {
    const id = nextId++;
    items = [...items.filter((t) => t.text !== text), { id, text, tone }].slice(-MAX);
    emit();
    setTimeout(() => toast.dismiss(id), VISIBLE_MS);
  },
  dismiss(id: number) {
    items = items.filter((t) => t.id !== id);
    emit();
  },
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
const EMPTY: ToastItem[] = [];

const ICON = { info: Info, success: CheckCircle, warning: Warning };
const TONE = { info: "text-accent", success: "text-success", warning: "text-warning" };

/** Stack of short notices. Lives inside the fullscreen element when there is one. */
export function Toaster() {
  const list = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  const root = useOverlayRoot();
  if (!root || !list.length) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex flex-col items-center gap-2 px-3" role="status" aria-live="polite">
      {list.map((t) => {
        const Icon = ICON[t.tone];
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => toast.dismiss(t.id)}
            className="material pointer-events-auto flex max-w-md cursor-pointer items-start gap-2.5 rounded-md px-3 py-2.5 text-left text-[13px] text-white shadow-float"
          >
            <Icon weight="fill" className={cn("mt-0.5 size-4 shrink-0", TONE[t.tone])} />
            <span>{t.text}</span>
          </button>
        );
      })}
    </div>,
    root,
  );
}
