"use client";

import { FileVideo, Globe, Link, QueueAdd, YoutubeLogo } from "@/core/ui/icons";
import { useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { parseSource, type VideoSource } from "../source";

const ICONS: Record<VideoSource["kind"], React.ReactNode> = {
  youtube: <YoutubeLogo weight="fill" className="text-youtube" />,
  file: <FileVideo className="text-accent" />,
  iframe: <Globe className="text-muted" />,
};

const SEGMENT =
  "flex h-full shrink-0 cursor-pointer items-center gap-1.5 border border-line bg-surface-2 text-[13px] font-medium transition-colors hover:bg-surface-3 disabled:cursor-default disabled:text-subtle disabled:hover:bg-surface-2 [&_svg]:size-4";

/**
 * YouTube-search-style bar. The leading icon previews what kind of link you pasted.
 * Enter / the first button opens the link; with `onQueue` a second button adds it to the queue instead.
 */
export function LinkBar({
  onOpen,
  onQueue,
  submitLabel = "Aç",
  disabled,
  autoFocus,
  className,
}: {
  onOpen: (input: string) => boolean;
  onQueue?: (input: string) => boolean;
  submitLabel?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const detected = value.trim() ? parseSource(value) : null;

  const run = (action: (input: string) => boolean) => {
    if (!value.trim()) return;
    const ok = action(value);
    setInvalid(!ok);
    if (ok) setValue("");
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(onOpen);
  };

  return (
    <form onSubmit={submit} className={cn("flex h-9 w-full text-left", className)}>
      <label
        className={cn(
          "flex min-w-0 flex-1 items-center gap-2 rounded-l-md border border-r-0 bg-surface pl-3 transition-colors focus-within:border-fg/30",
          invalid ? "border-danger" : "border-line",
        )}
      >
        <span className="flex shrink-0 [&_svg]:size-4">{detected ? ICONS[detected.kind] : <Link className="text-subtle" />}</span>
        <input
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setInvalid(false);
          }}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder="Link veya <iframe> kodu yapıştır"
          aria-label="İzlenecek link"
          className="h-full min-w-0 flex-1 bg-transparent pr-2 text-[13px] outline-none focus-visible:outline-none placeholder:text-subtle"
        />
      </label>
      <button type="submit" disabled={disabled || !value.trim()} className={cn(SEGMENT, "px-4", !onQueue && "rounded-r-md")}>
        {submitLabel}
      </button>
      {onQueue && (
        <button
          type="button"
          onClick={() => run(onQueue)}
          disabled={disabled || !value.trim()}
          title="Sıraya ekle"
          aria-label="Sıraya ekle"
          className={cn(SEGMENT, "rounded-r-md border-l-0 px-3")}
        >
          <QueueAdd />
          <span className="hidden sm:inline">Sıraya ekle</span>
        </button>
      )}
    </form>
  );
}
