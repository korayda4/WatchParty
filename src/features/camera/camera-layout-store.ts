import { createPersistedStore } from "@/core/lib/persisted-store";

export type CameraLayout = {
  v: number;
  /** Sidebar camera section, as a share of the height the pictures would take at full width (0–1]. */
  scale: number;
};

export const cameraLayout = createPersistedStore<CameraLayout>("wf:camera-layout", { v: 1, scale: 1 });
