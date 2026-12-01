"use client";

import { useEffect, useState } from "react";

export type DeviceOption = { id: string; label: string };

const toOptions = (list: MediaDeviceInfo[], kind: MediaDeviceKind, fallback: string): DeviceOption[] =>
  list
    .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications")
    .map((d, i) => ({ id: d.deviceId, label: d.label || `${fallback} ${i + 1}` }));

/**
 * Available mics / cameras / speakers. Labels are only exposed after a
 * permission grant, so pass something that changes when that happens.
 */
export function useMediaDevices(refreshKey: unknown) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    const md = navigator.mediaDevices;
    if (!md?.enumerateDevices) return;
    let alive = true;
    const load = () =>
      md
        .enumerateDevices()
        .then((d) => alive && setDevices(d))
        .catch(() => {});
    load();
    md.addEventListener("devicechange", load);
    return () => {
      alive = false;
      md.removeEventListener("devicechange", load);
    };
  }, [refreshKey]);

  return {
    mics: toOptions(devices, "audioinput", "Mikrofon"),
    cams: toOptions(devices, "videoinput", "Kamera"),
    speakers: toOptions(devices, "audiooutput", "Hoparlör"),
  };
}
