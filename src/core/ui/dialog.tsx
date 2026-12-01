"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "@/core/hooks/use-fullscreen";
import { cn } from "@/core/lib/cn";
import { Close } from "./icons";

/**
 * Modal sheet. Heavy blur + dim behind it so busy video never competes with
 * the content. Portals into the fullscreen element when one is active.
 */
export function Dialog({
  open,
  onClose,
  title,
  children,
  className,
  dismissible = true,
}: {
  open: boolean;
  onClose?: () => void;
  title?: ReactNode;
  children: ReactNode;
  className?: string;
  dismissible?: boolean;
}) {
  const root = useOverlayRoot();

  useEffect(() => {
    if (!open || !dismissible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!open || !root) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-2xl"
        onClick={dismissible ? onClose : undefined}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal
        className={cn(
          "relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-md border border-line bg-surface shadow-float sm:max-h-[calc(100dvh-3rem)]",
          className,
        )}
      >
        {title && (
          <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-line pr-2 pl-4">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {dismissible && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Kapat"
                className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-2 hover:text-fg"
              >
                <Close className="size-4" />
              </button>
            )}
          </div>
        )}
        {children}
      </div>
    </div>,
    root,
  );
}
