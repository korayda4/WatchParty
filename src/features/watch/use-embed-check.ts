"use client";

import { useEffect, useState } from "react";

export type EmbedStatus = "checking" | "ok" | "blocked" | "unknown";

/** Asks the server whether `url` allows being framed. Null url → "ok". */
export function useEmbedCheck(url: string | null): EmbedStatus {
  const [result, setResult] = useState<{ url: string; status: EmbedStatus } | null>(null);

  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    fetch(`/api/embed-check?url=${encodeURIComponent(url)}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<{ embeddable: boolean | null }>)
      .then((d) => setResult({ url, status: d.embeddable === false ? "blocked" : d.embeddable ? "ok" : "unknown" }))
      .catch(() => !ctrl.signal.aborted && setResult({ url, status: "unknown" }));
    return () => ctrl.abort();
  }, [url]);

  if (!url) return "ok";
  return result?.url === url ? result.status : "checking";
}
