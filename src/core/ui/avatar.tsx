"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { useEffect, useSyncExternalStore } from "react";
import { cn } from "@/core/lib/cn";

const PALETTE = ["#0a84ff", "#30d158", "#ff9f0a", "#bf5af2", "#ff375f", "#64d2ff", "#ffd60a"];

function colorFor(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

/**
 * Name folded for photo matching: Turkish lower case, accents and anything that isn't
 * a letter dropped, stretched letters collapsed ("Aaaliii K." → "alik").
 */
const fold = (name: string) =>
  name
    .toLocaleLowerCase("tr-TR")
    .normalize("NFD")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");

// ---- photo avatars: asked per name from /api/avatars (the list is private, kept out of the repo) ----

/** While a name is being typed (lobby), ask only once it has settled. */
const ASK_DELAY_MS = 300;
/** Folded name → photo data URL, or null when that name has none. */
const answers = new Map<string, string | null>();
const asking = new Set<string>();
const listeners = new Set<() => void>();

function ask(folded: string) {
  if (answers.has(folded) || asking.has(folded)) return;
  asking.add(folded);
  // v=2: browsers that stored an old "no photo" answer for a day ask afresh.
  fetch(`/api/avatars?n=${encodeURIComponent(folded)}&v=2`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data: { photo?: unknown } | null) => {
      const photo = data?.photo;
      answers.set(folded, typeof photo === "string" && photo.startsWith("data:image/") ? photo : null);
      listeners.forEach((l) => l());
    })
    // Offline or a blip: nothing is remembered, so the next render asks again.
    .catch(() => {})
    .finally(() => asking.delete(folded));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Photo for a name if the private list has one, else null (the initial is shown). */
export function useAvatarPhoto(name: string): string | null {
  const folded = fold(name);
  const photo = useSyncExternalStore(
    subscribe,
    () => answers.get(folded) ?? null,
    () => null,
  );
  useEffect(() => {
    if (folded.length < 2 || answers.has(folded)) return;
    const id = setTimeout(() => ask(folded), ASK_DELAY_MS);
    return () => clearTimeout(id);
  }, [folded]);
  return photo;
}

export const avatarVariants = cva("inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-black/80", {
  variants: {
    size: { sm: "size-6 text-[11px]", md: "size-9 text-sm", lg: "size-16 text-2xl" },
  },
  defaultVariants: { size: "md" },
});

export function Avatar({ name, size, className }: { name: string; className?: string } & VariantProps<typeof avatarVariants>) {
  const photo = useAvatarPhoto(name);
  if (photo) {
    return (
      // Square or round, whatever shape the caller gives it: the photo is cropped to it.
      <span className={cn(avatarVariants({ size }), "overflow-hidden bg-surface-3", className)} aria-hidden>
        {/* An inline data URL: no request, and it also renders inside the Picture-in-Picture window. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" draggable={false} className="size-full object-cover" />
      </span>
    );
  }
  const initial = name.trim().charAt(0).toLocaleUpperCase("tr-TR") || "?";
  return (
    <span className={cn(avatarVariants({ size }), className)} style={{ backgroundColor: colorFor(name) }} aria-hidden>
      {initial}
    </span>
  );
}
