"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { Field, Select } from "@/core/ui/form-controls";
import { VideoCamera, VideoCameraSlash } from "@/core/ui/icons";
import { toast } from "@/core/ui/toast";
import { mediaPrefs, useMediaPrefs } from "@/features/settings/media-prefs";
import { useMediaDevices } from "@/features/settings/use-media-devices";
import { useCameraState, useLocalCamera } from "../camera-context";
import type { CameraPermission } from "../local-camera";
import { CAMERA_ERROR_TEXT } from "../use-camera-link";

const PERMISSION_HINT: Partial<Record<CameraPermission, string>> = {
  denied: "Tarayıcı kamerayı engelledi. Adres çubuğundaki kilit simgesinden izin verebilirsin.",
  unavailable: "Kamera bulunamadı.",
};

/**
 * "Kamera" settings: device, a mirrored preview, and what happens on a weak
 * connection. In the lobby (no camera yet) only the device can be picked.
 */
export function CameraSettings() {
  const camera = useLocalCamera();
  const state = useCameraState(camera);
  const prefs = useMediaPrefs();
  const { cams } = useMediaDevices(state.permission);
  const preview = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = preview.current;
    if (!v) return;
    v.srcObject = state.stream;
    if (state.stream) void v.play().catch(() => {});
  }, [state.stream]);

  const pick = (id: string) => {
    if (camera) void camera.selectDevice(id);
    else mediaPrefs.set({ camId: id });
  };
  const toggle = async () => {
    const error = await camera?.toggle();
    if (error) toast.show(CAMERA_ERROR_TEXT[error], "info");
  };

  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="px-1 text-xs font-medium text-muted">Kamera</h3>
      <Card padding="none" className="divide-y divide-line">
        <Field label="Cihaz">
          <Select value={prefs.camId} onChange={(e) => pick(e.target.value)} aria-label="Kamera" disabled={state.busy}>
            <option value="">Sistem varsayılanı</option>
            {cams.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>

        {camera ? (
          <Field
            label="Önizleme"
            hint={PERMISSION_HINT[state.permission] ?? (state.on ? "Arkadaşın seni böyle görür (sana ayna gibi gösterilir)." : "Kamera kapalı.")}
          >
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              {state.on && (
                <div className="aspect-video w-full overflow-hidden rounded-md bg-black sm:w-56">
                  <video ref={preview} autoPlay playsInline muted className="size-full -scale-x-100 object-cover" />
                </div>
              )}
              <Button size="sm" onClick={() => void toggle()} disabled={state.busy} className="self-end">
                {state.on ? <VideoCameraSlash /> : <VideoCamera />}
                {state.on ? "Kamerayı kapat" : "Kamerayı aç"}
              </Button>
            </div>
          </Field>
        ) : (
          <p className="px-4 py-3 text-xs leading-snug text-muted">
            Kamera varsayılan olarak kapalıdır. Odada alttaki kamera düğmesiyle açabilirsin.
          </p>
        )}

        <p className="px-4 py-3 text-xs leading-snug text-muted">
          Önce yayın, sonra ses gelir. Bağlantı zorlanırsa kamera kendiliğinden kısılır, gerekirse duraklatılır; düzelince
          yavaş yavaş geri döner.
        </p>
      </Card>
    </section>
  );
}
