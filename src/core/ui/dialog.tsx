"use client";

import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useEffect, useId, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useOverlayRoot } from "@/core/hooks/use-fullscreen";
import { cn } from "@/core/lib/cn";
import { BandClose, BrandBand, IconBadge, type BadgeIcon, type Tint } from "./brand-band";
import { Wordmark } from "./wordmark";

/** Height of the branded band over a titled dialog. */
const BAND_H = 68;
const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Modal sheet, dressed like the tour card: a softly lit band with the wordmark, the dialog's
 * icon tile half over its edge and the title beside it. Heavy blur + dim behind it so busy video
 * never competes with the content. Portals into the fullscreen element when one is active.
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  icon,
  tint,
  labelledBy,
  children,
  className,
  dismissible = true,
}: {
  open: boolean;
  onClose?: () => void;
  /** Shown beside the icon tile; without one the dialog draws its own top (see `BrandBand`). */
  title?: ReactNode;
  /** One short line under the title. */
  description?: ReactNode;
  icon?: BadgeIcon;
  tint?: Tint;
  /** Id of the heading when the dialog draws its own top. */
  labelledBy?: string;
  children: ReactNode;
  className?: string;
  dismissible?: boolean;
}) {
  const root = useOverlayRoot();
  const still = useReducedMotion();
  const titleId = useId();

  useEffect(() => {
    if (!open || !dismissible) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, dismissible, onClose]);

  if (!root) return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <div key="dialog" className="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">
          <motion.div
            className="absolute inset-0 bg-black/65 backdrop-blur-2xl"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={dismissible ? onClose : undefined}
            aria-hidden
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={title ? titleId : labelledBy}
            initial={still ? { opacity: 0 } : { opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={still ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.24, ease: EASE }}
            className={cn(
              "relative flex max-h-[calc(100dvh-1.5rem)] w-full flex-col overflow-hidden rounded-[14px] border border-white/10 bg-surface shadow-float sm:max-h-[calc(100dvh-3rem)]",
              className,
            )}
          >
            {title && (
              <div className="shrink-0">
                <BrandBand tint={tint} height={BAND_H} soft>
                  <Wordmark size="sm" className="absolute top-[17px] left-4" />
                  {dismissible && onClose && <BandClose onClick={onClose} className="top-[13px]" />}
                </BrandBand>
                {/* The tile sits half over the band; the title starts just under the band's edge. */}
                <div className="relative -mt-6 flex items-start gap-3 px-4 pb-3">
                  <IconBadge icon={icon} tint={tint} />
                  <div className="min-w-0 pt-7">
                    <h2 id={titleId} className="truncate text-[15px] leading-5 font-semibold text-fg">
                      {title}
                    </h2>
                    {description && <p className="mt-0.5 text-xs leading-4 text-muted">{description}</p>}
                  </div>
                </div>
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    root,
  );
}
