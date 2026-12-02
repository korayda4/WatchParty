"use client";

import { useCallback, useState } from "react";

type PipApi = {
  window: Window | null;
  requestWindow(opts?: { width?: number; height?: number }): Promise<Window>;
};

const api = () => (typeof window === "undefined" ? undefined : (window as Window & { documentPictureInPicture?: PipApi }).documentPictureInPicture);

/** Carry the app's styles into the mini window so the same components render the same. */
function copyStyles(target: Document) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.createElement("style");
      style.textContent = Array.from(sheet.cssRules, (r) => r.cssText).join("\n");
      target.head.appendChild(style);
    } catch {
      // Cross-origin sheet: link it instead.
      if (!sheet.href) continue;
      const link = target.createElement("link");
      link.rel = "stylesheet";
      link.href = sheet.href;
      target.head.appendChild(link);
    }
  }
}

/**
 * A small always-on-top window (Document Picture-in-Picture) that stays visible
 * over other tabs, so the room can be followed while watching the shared tab.
 */
export function useDocumentPip() {
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const supported = !!api();

  const open = useCallback(async () => {
    const pip = api();
    if (!pip || pip.window) return;
    try {
      const w = await pip.requestWindow({ width: 300, height: 400 });
      copyStyles(w.document);
      w.document.title = "WatchParty";
      w.document.documentElement.style.colorScheme = "dark";
      w.document.documentElement.style.height = "100%";
      w.document.body.style.height = "100%";
      w.document.body.style.margin = "0";
      w.addEventListener("pagehide", () => setPipWindow(null), { once: true });
      setPipWindow(w);
    } catch {
      /* needs a click (or the browser's automatic trigger); ignore otherwise */
    }
  }, []);

  const close = useCallback(() => {
    api()?.window?.close();
    setPipWindow(null);
  }, []);

  return { supported, pipWindow, open, close };
}
