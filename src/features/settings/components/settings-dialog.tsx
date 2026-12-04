"use client";

import { useEffect, useState, type ReactNode } from "react";
import { getCodecSupport, type CodecSupport } from "@/core/realtime/codec-support";
import { VIDEO_CODECS } from "@/core/realtime/sdp";
import { Button } from "@/core/ui/button";
import { Card } from "@/core/ui/card";
import { Dialog } from "@/core/ui/dialog";
import { Field, Segmented, Select, Slider } from "@/core/ui/form-controls";
import { Headphones, Play, Wrench } from "@/core/ui/icons";
import { Switch } from "@/core/ui/switch";
import { LevelMeter } from "@/features/call/components/level-meter";
import { useLocalMedia } from "@/features/call/local-media-context";
import { useAudioLevel } from "@/features/call/use-audio-level";
import { canPickSpeaker } from "../audio-output";
import { useMicMonitor, useTestTone } from "../audio-tests";
import {
  BUFFER_ORDER,
  BUFFER_PRESETS,
  CLEANUP_ORDER,
  CLEANUP_PRESETS,
  CODEC_LABELS,
  PRIORITY_ORDER,
  PRIORITY_PRESETS,
  QUALITY_ORDER,
  QUALITY_PRESETS,
  mediaPrefs,
  useMediaPrefs,
  type CodecPreference,
  type StreamBuffer,
  type StreamPriority,
  type StreamQuality,
  type VoiceCleanup,
} from "../media-prefs";
import { useMediaDevices } from "../use-media-devices";
import { CameraSettings } from "@/features/camera/components/camera-settings";

type Tab = "audio" | "stream" | "camera" | "fix";

export function SettingsDialog({
  open,
  onClose,
  onOpenHealth,
}: {
  open: boolean;
  onClose: () => void;
  /** Inside a room: jump to the live connection troubleshooter. */
  onOpenHealth?: () => void;
}) {
  const [tab, setTab] = useState<Tab>("stream");

  return (
    <Dialog open={open} onClose={onClose} title="Ayarlar" className="sm:max-w-xl">
      <div className="shrink-0 border-b border-line px-4 py-3">
        <Segmented<Tab>
          aria-label="Ayar bölümü"
          value={tab}
          onValueChange={setTab}
          options={[
            { value: "stream", label: "Yayın" },
            { value: "audio", label: "Ses" },
            { value: "camera", label: "Kamera" },
            { value: "fix", label: "Sorun giderme" },
          ]}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        {tab === "audio" ? (
          <AudioTab />
        ) : tab === "camera" ? (
          <CameraSettings />
        ) : tab === "fix" ? (
          <FixTab onOpenHealth={onOpenHealth} />
        ) : (
          <StreamTab />
        )}
      </div>
    </Dialog>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="px-1 text-xs font-medium text-muted">{title}</h3>
      <Card padding="none" className="divide-y divide-line">
        {children}
      </Card>
    </section>
  );
}

function AudioTab() {
  const { media, state } = useLocalMedia();
  const prefs = useMediaPrefs();
  const { mics, speakers } = useMediaDevices(state.mic.permission);
  const level = useAudioLevel(state.mic.on ? state.micTrack : null);
  const tone = useTestTone(prefs.speakerId);
  const monitor = useMicMonitor(state.mic.on ? state.micTrack : null, prefs.speakerId);
  const cleanupHint =
    prefs.voiceCleanup !== "off" && state.cleanup === "basic"
      ? "Bu tarayıcıda yapay zekâ temizleme çalışmıyor; tarayıcının kendi gürültü engellemesi kullanılıyor."
      : CLEANUP_PRESETS[prefs.voiceCleanup].hint;

  return (
    <>
      <Group title="Mikrofon">
        <Field label="Cihaz">
          <Select value={prefs.micId} onChange={(e) => void media.selectDevice(e.target.value)} aria-label="Mikrofon">
            <option value="">Sistem varsayılanı</option>
            {mics.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Seviye" hint={state.mic.on ? "Konuş, çubuk hareket etmeli." : "Mikrofon kapalı."}>
          <div className="flex items-center gap-3">
            <LevelMeter level={level} className="flex-1" />
            <Button size="sm" pressed={monitor.on} onClick={monitor.toggle} disabled={!state.mic.on} title="Kulaklıkla dene">
              <Headphones /> Kendini dinle
            </Button>
          </div>
        </Field>
        <Field label="Ses temizleme" hint={cleanupHint} stacked>
          <Segmented<VoiceCleanup>
            aria-label="Ses temizleme"
            value={prefs.voiceCleanup}
            onValueChange={(v) => media.setCleanup(v)}
            options={CLEANUP_ORDER.map((k) => ({ value: k, label: CLEANUP_PRESETS[k].label }))}
          />
        </Field>
        <Field
          label="Yankı engelleme"
          hint="Varsayılan kapalı. Hoparlörden çıkan her sesi (film, arkadaşının sesi) mikrofondan temizler. Kulaklıksız konuşurken yankı olursa aç."
        >
          <div className="flex justify-end">
            <Switch
              checked={prefs.echoCancellation}
              onCheckedChange={(v) => void media.setProcessing({ echoCancellation: v })}
              aria-label="Yankı engelleme"
            />
          </div>
        </Field>
      </Group>

      <Group title="Hoparlör">
        <Field label="Çıkış">
          {canPickSpeaker() ? (
            <Select value={prefs.speakerId} onChange={(e) => mediaPrefs.set({ speakerId: e.target.value })} aria-label="Hoparlör">
              <option value="">Sistem varsayılanı</option>
              {speakers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </Select>
          ) : (
            <p className="text-xs text-muted">Bu tarayıcı çıkış seçimini desteklemiyor. Sistem ses ayarlarından değiştir.</p>
          )}
        </Field>
        <Field label="Test" hint="Duyuyorsan hoparlör doğru.">
          <Button size="sm" onClick={() => void tone.play()} disabled={tone.playing}>
            <Play /> Test sesi çal
          </Button>
        </Field>
        <VolumeField label="Arkadaşının sesi" value={prefs.voiceVolume} onChange={(v) => mediaPrefs.set({ voiceVolume: v })} />
        <VolumeField label="Yayın sesi" value={prefs.screenVolume} onChange={(v) => mediaPrefs.set({ screenVolume: v })} />
        <Field
          label="Konuşurken yayını kıs"
          hint="Biri konuşurken film sesi azalır. Kulaklıksız kullanımda yankıyı ve sesin kesilmesini önler."
        >
          <div className="flex justify-end">
            <Switch
              checked={prefs.duckWhileTalking}
              onCheckedChange={(v) => mediaPrefs.set({ duckWhileTalking: v })}
              aria-label="Konuşurken yayını kıs"
            />
          </div>
        </Field>
      </Group>
    </>
  );
}

function VolumeField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Field label={label}>
      <div className="flex items-center gap-3">
        <Slider value={value} onValueChange={onChange} aria-label={label} />
        <span className="w-10 text-right text-xs text-muted tabular-nums">{Math.round(value * 100)}%</span>
      </div>
    </Field>
  );
}

function useCodecSupport() {
  const [support, setSupport] = useState<{ encode: CodecSupport; decode: CodecSupport } | null>(null);
  useEffect(() => {
    let alive = true;
    void getCodecSupport().then((s) => alive && setSupport(s));
    return () => {
      alive = false;
    };
  }, []);
  return support;
}

const TOLERANCES = ["0.3", "0.5", "1", "2"] as const;

function StreamTab() {
  const prefs = useMediaPrefs();
  const support = useCodecSupport();
  const hardware = support ? VIDEO_CODECS.filter((c) => support.encode[c].powerEfficient) : [];

  return (
    <>
      <Group title="Paylaştığın yayın">
        <Field label="Kalite" hint={QUALITY_PRESETS[prefs.streamQuality].hint} stacked>
          <Segmented<StreamQuality>
            aria-label="Yayın kalitesi"
            value={prefs.streamQuality}
            onValueChange={(v) => mediaPrefs.set({ streamQuality: v })}
            options={QUALITY_ORDER.map((k) => ({ value: k, label: QUALITY_PRESETS[k].label }))}
          />
        </Field>
        <Field label="Öncelik" hint={PRIORITY_PRESETS[prefs.streamPriority].hint} stacked>
          <Segmented<StreamPriority>
            aria-label="Yayın önceliği"
            value={prefs.streamPriority}
            onValueChange={(v) => mediaPrefs.set({ streamPriority: v })}
            options={PRIORITY_ORDER.map((k) => ({ value: k, label: PRIORITY_PRESETS[k].label }))}
          />
        </Field>
        <Field
          label="Kodlayıcı"
          hint={
            hardware.length
              ? `Donanım hızlandırma: ${hardware.map((c) => CODEC_LABELS[c]).join(", ")}. Otomatik, arkadaşının da çözebildiği en verimli kodlayıcıyı seçer.`
              : "Bu bilgisayarda donanım kodlayıcı bulunamadı; Otomatik en hafif yazılım kodlayıcıyı (VP8) kullanır."
          }
        >
          <Select value={prefs.streamCodec} onChange={(e) => mediaPrefs.set({ streamCodec: e.target.value as CodecPreference })} aria-label="Kodlayıcı">
            <option value="auto">Otomatik (önerilen)</option>
            {VIDEO_CODECS.map((c) => {
              const enc = support?.encode[c];
              const note = !enc ? "" : !enc.supported ? " (desteklenmiyor)" : enc.powerEfficient ? " (donanım)" : " (yazılım)";
              return (
                <option key={c} value={c} disabled={!!enc && !enc.supported}>
                  {CODEC_LABELS[c]}
                  {note}
                </option>
              );
            })}
          </Select>
        </Field>
      </Group>

      <Group title="İzlediğin yayın">
        <Field label="Gecikme" hint={BUFFER_PRESETS[prefs.streamBuffer].hint} stacked>
          <Segmented<StreamBuffer>
            aria-label="Yayın gecikmesi"
            value={prefs.streamBuffer}
            onValueChange={(v) => mediaPrefs.set({ streamBuffer: v })}
            options={BUFFER_ORDER.map((k) => ({ value: k, label: BUFFER_PRESETS[k].label }))}
          />
        </Field>
        <Field label="Sesi geciktir" hint="Yayında ses görüntüden önce geliyorsa artır.">
          <div className="flex items-center gap-3">
            <Slider
              value={prefs.audioDelayMs}
              min={0}
              max={1000}
              step={10}
              onValueChange={(v) => mediaPrefs.set({ audioDelayMs: v })}
              aria-label="Ses gecikmesi"
            />
            <span className="w-14 text-right text-xs text-muted tabular-nums">{prefs.audioDelayMs} ms</span>
          </div>
        </Field>
      </Group>
    </>
  );
}

function FixTab({ onOpenHealth }: { onOpenHealth?: () => void }) {
  const prefs = useMediaPrefs();

  return (
    <>
      <Group title="Otomatik">
        <Field label="Otomatik düzelt" hint="Takılma ve işlemci darboğazında ayarları kendiliğinden uyarlar.">
          <div className="flex justify-end">
            <Switch checked={prefs.autoFix} onCheckedChange={(v) => mediaPrefs.set({ autoFix: v })} aria-label="Otomatik düzelt" />
          </div>
        </Field>
        <Field label="Senkron toleransı" hint="YouTube ve video linklerinde bu kadar fark oluşunca otomatik hizalanır." stacked>
          <Segmented<(typeof TOLERANCES)[number]>
            aria-label="Senkron toleransı"
            value={(TOLERANCES.find((t) => Number(t) === prefs.syncTolerance) ?? "1") as (typeof TOLERANCES)[number]}
            onValueChange={(v) => mediaPrefs.set({ syncTolerance: Number(v) })}
            options={TOLERANCES.map((t) => ({ value: t, label: `${t.replace(".", ",")} sn` }))}
          />
        </Field>
        {onOpenHealth && (
          <Field label="Canlı durum" hint="Gecikme, kayıp, kodlayıcı ve sorunun hangi tarafta olduğu.">
            <div className="flex justify-end">
              <Button size="sm" onClick={onOpenHealth}>
                <Wrench /> Sorun gidericiyi aç
              </Button>
            </div>
          </Field>
        )}
      </Group>
    </>
  );
}
