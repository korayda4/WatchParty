"use client";

import { Fragment, type ReactNode } from "react";
import { cn } from "@/core/lib/cn";
import { Play, QueueAdd } from "@/core/ui/icons";
import { useLinkInfo } from "@/features/watch/link-info";

/** What a chat link can do on the stage. `live`: something is already playing, so it can also wait its turn. */
export type ChatLinkActions = {
  live: boolean;
  onOpen: (url: string) => void;
  onQueue: (url: string) => void;
};

const URL_RE = /https:\/\/[^\s<>"'`]+/g;
const MAX_ACTION_LINKS = 3;

/** A link's trailing punctuation belongs to the sentence ("bak: https://x.com/a." → without the dot). */
function trimUrl(raw: string) {
  let url = raw.replace(/[.,;:!?]+$/, "");
  // Keep a closing parenthesis only when the link opened one, e.g. Wikipedia titles.
  while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) url = url.slice(0, -1);
  return url;
}

function isUrl(s: string) {
  try {
    new URL(s);
    return true;
  } catch {
    return false;
  }
}

/** Splits a message into text and https links. */
export function splitLinks(text: string): { parts: (string | { url: string })[]; links: string[] } {
  const parts: (string | { url: string })[] = [];
  const links: string[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (!isUrl(url)) continue;
    const start = m.index;
    if (start > last) parts.push(text.slice(last, start));
    parts.push({ url });
    if (!links.includes(url)) links.push(url);
    last = start + url.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return { parts, links };
}

/** Message text with its links clickable (they open in a new tab). */
export function MessageText({ parts }: { parts: (string | { url: string })[] }) {
  return parts.map((p, i) =>
    typeof p === "string" ? (
      <Fragment key={i}>{p}</Fragment>
    ) : (
      <a
        key={i}
        href={p.url}
        target="_blank"
        rel="noopener noreferrer"
        className="break-all underline decoration-current/35 underline-offset-2 transition-colors hover:decoration-current"
      >
        {p.url}
      </a>
    ),
  );
}

/** "Aç" (and "Sıraya ekle" while something plays) under each link of a message. */
export function LinkActionRows({
  links,
  actions,
  align,
  overlay,
}: {
  links: string[];
  actions: ChatLinkActions;
  align: "start" | "end";
  overlay?: boolean;
}) {
  const shown = links.slice(0, MAX_ACTION_LINKS);
  return (
    <div className={cn("mt-1 flex flex-col gap-1", align === "end" ? "items-end" : "items-start")}>
      {shown.map((url) => (
        <LinkActionRow key={url} url={url} actions={actions} labelled={shown.length > 1} overlay={overlay} />
      ))}
    </div>
  );
}

function LinkActionRow({
  url,
  actions,
  labelled,
  overlay,
}: {
  url: string;
  actions: ChatLinkActions;
  /** Several links in one message: say which one each row is for. */
  labelled: boolean;
  overlay?: boolean;
}) {
  const info = useLinkInfo(url);
  return (
    <div className="flex max-w-full items-center gap-1">
      {labelled && info && <span className="min-w-0 max-w-[16ch] truncate px-1 text-[11px] text-subtle">{info.title}</span>}
      <Chip overlay={overlay} onClick={() => actions.onOpen(url)} title="Yayında aç (ikinizde de açılır)">
        <Play weight="fill" /> Aç
      </Chip>
      {actions.live && (
        <Chip overlay={overlay} onClick={() => actions.onQueue(url)} title="Şu an oynatılan bitince açılsın">
          <QueueAdd /> Sıraya ekle
        </Chip>
      )}
    </div>
  );
}

function Chip({ overlay, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { overlay?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 text-[12px] font-medium text-fg/85 transition-colors hover:text-fg [&_svg]:size-3.5",
        overlay ? "bg-white/8 hover:bg-white/14" : "bg-surface-2 hover:bg-surface-3",
      )}
      {...props}
    >
      {children}
    </button>
  );
}
