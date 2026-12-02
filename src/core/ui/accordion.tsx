"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { CaretDown } from "./icons";

/** One collapsible section: a header row that toggles a smoothly animated body. */
export function Accordion({
  title,
  meta,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  className,
  headerClassName,
}: {
  title: ReactNode;
  /** Small text on the right of the header, before the caret. */
  meta?: ReactNode;
  defaultOpen?: boolean;
  /** Controlled mode (e.g. only one section open at a time); omit to let it manage itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
  headerClassName?: string;
}) {
  const [inner, setInner] = useState(defaultOpen);
  const open = controlledOpen ?? inner;
  const setOpen = (next: boolean) => {
    setInner(next);
    onOpenChange?.(next);
  };
  const bodyId = useId();

  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={() => setOpen(!open)}
        className={cn(
          "flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 px-3.5 text-left transition-colors hover:bg-white/3",
          headerClassName,
        )}
      >
        <span className="text-[13px] font-semibold text-fg">{title}</span>
        <span className="flex items-center gap-2 text-xs text-muted">
          {meta}
          <CaretDown weight="bold" className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            id={bodyId}
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
