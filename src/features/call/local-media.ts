import { mediaPrefs } from "@/features/settings/media-prefs";

export type Permission = "unknown" | "prompt" | "granted" | "denied" | "unavailable";

export type DeviceState = {
  /** User wants it on and a real microphone track is live. */
  on: boolean;
  permission: Permission;
  busy: boolean;
};

export type LocalMediaState = {
  /** Always carries exactly one audio track (real mic or silent placeholder). New object on every change. */
  stream: MediaStream | null;
  /** The real microphone track, for level meters / self-monitoring. */
  micTrack: MediaStreamTrack | null;
  mic: DeviceState;
};

const initialDevice: DeviceState = { on: false, permission: "unknown", busy: false };

/**
 * Echo cancellation mode. `true` in Chrome only cancels audio that arrived over
 * WebRTC; the film (YouTube, a video link, shared-screen sound routed through
 * Web Audio) is not in its reference, so without headphones the mic sends the
 * film back and the canceller fights it, cutting the speaker's voice.
 * `"all"` cancels everything this computer plays. Browsers that predate the
 * mode read the string as `true`; if one rejects it outright we retry with `true`.
 */
type EchoMode = "all" | boolean;

function audioConstraints(withDevice = true, echo: EchoMode = "all"): MediaTrackConstraints {
  const p = mediaPrefs.get();
  return {
    echoCancellation: (p.echoCancellation ? echo : false) as boolean,
    noiseSuppression: p.noiseSuppression,
    autoGainControl: true,
    ...(withDevice && p.micId ? { deviceId: { exact: p.micId } } : {}),
  };
}

async function openMic(md: MediaDevices, withDevice: boolean) {
  try {
    return await md.getUserMedia({ audio: audioConstraints(withDevice, "all") });
  } catch (e) {
    if ((e as Error)?.name !== "TypeError") throw e;
    return md.getUserMedia({ audio: audioConstraints(withDevice, true) });
  }
}

function permissionFromError(e: unknown): Permission {
  const name = (e as DOMException)?.name;
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  if (name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError") return "unavailable";
  return "denied";
}

const isMissingDevice = (e: unknown) => {
  const name = (e as DOMException)?.name;
  return name === "OverconstrainedError" || name === "NotFoundError";
};

/**
 * Owns the local microphone (the room is voice-only; the stream is what matters).
 *
 * The outgoing stream always carries one audio track. While the mic is off or
 * not allowed, a silent placeholder fills the slot, so turning it on or
 * switching devices later is a `replaceTrack` — no renegotiation.
 */
export class LocalMedia {
  private state: LocalMediaState = { stream: null, micTrack: null, mic: initialDevice };
  private listeners = new Set<() => void>();
  private trackListeners = new Set<(t: MediaStreamTrack) => void>();
  private real: MediaStreamTrack | null = null;
  private placeholder: MediaStreamTrack | null = null;
  private cleanup: (() => void)[] = [];
  private started = false;

  getState = () => this.state;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  /** Fires when the outgoing track object changes; call sessions forward it via replaceTrack. */
  onTrackReplaced(l: (t: MediaStreamTrack) => void) {
    this.trackListeners.add(l);
    return () => void this.trackListeners.delete(l);
  }

  private set(patch: Partial<LocalMediaState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }
  private setMicState(patch: Partial<DeviceState>) {
    this.set({ mic: { ...this.state.mic, ...patch } });
  }

  start() {
    if (this.started) return;
    this.started = true;
    try {
      const ctx = new AudioContext();
      this.placeholder = ctx.createMediaStreamDestination().stream.getAudioTracks()[0] ?? null;
      this.cleanup.push(() => void ctx.close());
    } catch {
      /* no placeholder: the call still works once the mic is on */
    }
    this.rebuild();
    void this.watchPermission();
  }

  /** Releases the device. Safe to `start()` again afterwards (React strict mode remounts). */
  dispose() {
    this.real?.stop();
    this.placeholder?.stop();
    this.real = null;
    this.placeholder = null;
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.started = false;
    this.set({ stream: null, micTrack: null, mic: initialDevice });
  }

  /** Bring the mic back to the user's last choice (after a reload or in the lobby). */
  async restore() {
    if (mediaPrefs.get().micOn && this.state.mic.permission !== "denied") await this.setMic(true, false);
  }

  /** Ask for microphone access (shows the browser prompt). */
  async requestAccess() {
    await this.setMic(true);
  }

  async setMic(on: boolean, persist = true) {
    if (persist) mediaPrefs.set({ micOn: on });
    if (on && (!this.real || this.real.readyState === "ended")) {
      await this.acquire();
      return;
    }
    if (this.real) this.real.enabled = on;
    this.setMicState({ on: on && !!this.real });
  }

  /** Switch to another microphone; keeps the current on/off state. */
  async selectDevice(deviceId: string) {
    mediaPrefs.set({ micId: deviceId });
    await this.reacquire();
  }

  /** Change noise suppression / echo cancellation; re-opens the mic if live. */
  async setProcessing(patch: { noiseSuppression?: boolean; echoCancellation?: boolean }) {
    mediaPrefs.set(patch);
    await this.reacquire();
  }

  // ---- internals ----
  private async reacquire() {
    if (!this.real) return; // off → picked up next time it's turned on
    const wasOn = this.state.mic.on;
    await this.acquire();
    if (!wasOn && this.real) {
      this.real.enabled = false;
      this.setMicState({ on: false });
    }
  }

  private async acquire() {
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia) {
      this.setMicState({ on: false, permission: "unavailable" });
      return;
    }
    this.setMicState({ busy: true });
    try {
      let s: MediaStream;
      try {
        s = await openMic(md, true);
      } catch (e) {
        // Saved device unplugged → forget it and use the default.
        if (!isMissingDevice(e) || !mediaPrefs.get().micId) throw e;
        mediaPrefs.set({ micId: "" });
        s = await openMic(md, false);
      }
      this.adopt(s.getAudioTracks()[0]);
    } catch (e) {
      this.setMicState({ on: false, permission: permissionFromError(e) });
    } finally {
      this.setMicState({ busy: false });
    }
  }

  private adopt(track: MediaStreamTrack | undefined) {
    if (!track) return;
    this.real?.stop();
    this.real = track;
    track.addEventListener("ended", () => {
      if (this.real !== track) return;
      this.real = null;
      this.setMicState({ on: false });
      this.rebuild();
      this.emitTrack();
    });
    this.setMicState({ on: true, permission: "granted" });
    this.rebuild();
    this.emitTrack();
  }

  private current() {
    return this.real ?? this.placeholder;
  }

  private rebuild() {
    const t = this.current();
    this.set({ stream: new MediaStream(t ? [t] : []), micTrack: this.real });
  }

  private emitTrack() {
    const t = this.current();
    if (t) this.trackListeners.forEach((l) => l(t));
  }

  private async watchPermission() {
    try {
      const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
      const apply = () => {
        const p = status.state as Permission;
        // Don't downgrade "unavailable" (no device) to "prompt".
        if (this.state.mic.permission !== "unavailable" || p === "granted") this.setMicState({ permission: p });
      };
      apply();
      status.addEventListener("change", apply);
      this.cleanup.push(() => status.removeEventListener("change", apply));
    } catch {
      this.setMicState({ permission: "prompt" });
    }
  }
}
