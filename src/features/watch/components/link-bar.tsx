"use client";

import { FileVideo, Globe, Link, YoutubeLogo } from "@/core/ui/icons";
import { useState, type FormEvent } from "react";
import { cn } from "@/core/lib/cn";
import { parseSource, type VideoSource } from "../source";

const ICONS: Record<VideoSource["kind"], React.ReactNode> = {
  youtube: <YoutubeLogo weight="fill" className="text-youtube" />,
  file: <FileVideo className="text-accent" />,
  iframe: <Globe className="text-muted" />,
};

/** YouTube-search-style bar. The leading icon previews what kind of link you pasted. */
export function LinkBar({ onOpen, disabled, className }: { onOpen: (input: string) => boolean; disabled?: boolean; className?: string }) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const detected = value.trim() ? parseSource(value) : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    const ok = onOpen(value);
    setInvalid(!ok);
    if (ok) setValue("");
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
          placeholder="Link veya <iframe> kodu yapıştır"
          aria-label="İzlenecek link"
          className="h-full min-w-0 flex-1 bg-transparent pr-2 text-[13px] outline-none focus-visible:outline-none placeholder:text-subtle"
        />
      </label>
      <button
        type="submit"
        disabled={disabled || !value.trim()}
        className="h-full shrink-0 cursor-pointer rounded-r-md border border-line bg-surface-2 px-4 text-[13px] font-medium transition-colors hover:bg-surface-3 disabled:cursor-default disabled:text-subtle"
      >
        Aç
      </button>
    </form>
  );
}
