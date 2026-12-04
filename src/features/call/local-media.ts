import { mediaPrefs, type VoiceCleanup } from "@/features/settings/media-prefs";
import { VoiceProcessor } from "./voice-processing/voice-processor";

export type Permission = "unknown" | "prompt" | "granted" | "denied" | "unavailable";

export type DeviceState = {
  /** User wants it on and a real microphone track is live. */
  on: boolean;
  permission: Permission;
  busy: boolean;
};

/** What cleans your voice before it leaves (while the mic is on). */
export type CleanupStatus =
  /** Cleanup is off: the mic goes out as captured (echo cancellation and auto gain still apply). */
  | "off"
  /** The AI cleanup chain runs and the friend hears its output. */
  | "ai"
  /** The AI chain is starting (or waits for the first click to start audio); the plain mic goes out meanwhile. */
  | "starting"
  /** The AI chain can't run in this browser; the browser's own noise suppression is used instead. */
  | "basic";

export type LocalMediaState = {
  /** Always carries exactly one audio track (your voice or a silent placeholder). New object whenever that track changes. */
  stream: MediaStream | null;
  /**
   * Your microphone as the friend hears it: the cleaned track while AI cleanup runs, otherwise the
   * device track. For level meters, talking detection and self-monitoring, so a fan or keyboard the
   * cleanup removes doesn't count as talking. Null without a real microphone.
   */
  micTrack: MediaStreamTrack | null;
  mic: DeviceState;
  cleanup: CleanupStatus;
};

const initialDevice: DeviceState = { on: false, permission: "unknown", busy: false };

/** How long opening the mic waits for the cleanup to finish loading before going ahead without it. */
const PREPARE_WAIT_MS = 1500;

const cleanupLevel = (): VoiceCleanup => mediaPrefs.get().voiceCleanup ?? "standard";

/**
 * Echo cancellation mode. `true` in Chrome only cancels audio that arrived over
 * WebRTC; the film (YouTube, a video link, shared-screen sound routed through
 * Web Audio) is not in its reference, so without headphones the mic sends the
 * film back and the canceller fights it, cutting the speaker's voice.
 * `"all"` cancels everything this computer plays. Browsers that predate the
 * mode read the string as `true`; if one rejects it outright we retry with `true`.
 */
type EchoMode = "all" | boolean;

/**
 * The browser's own noise suppression is only used when the AI cleanup can't run. Stacked in
 * front of RNNoise it hands the network an already-smeared signal it wasn't trained on, and the
 * two suppressors together leave the "underwater", musical-noise sound we want to avoid (the
 * same reason Discord makes Krisp and its standard suppression mutually exclusive).
 */
function audioConstraints(withDevice: boolean, echo: EchoMode, noiseSuppression: boolean): MediaTrackConstraints {
  const p = mediaPrefs.get();
  return {
    echoCancellation: (p.echoCancellation ? echo : false) as boolean,
    noiseSuppression,
    autoGainControl: true,
    ...(withDevice && p.micId ? { deviceId: { exact: p.micId } } : {}),
  };
}

async function openMic(md: MediaDevices, withDevice: boolean, noiseSuppression: boolean) {
  try {
    return await md.getUserMedia({ audio: audioConstraints(withDevice, "all", noiseSuppression) });
  } catch (e) {
    if ((e as Error)?.name !== "TypeError") throw e;
    return md.getUserMedia({ audio: audioConstraints(withDevice, true, noiseSuppression) });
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

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Owns the local microphone (the room is voice-only; the stream is what matters).
 *
 * The outgoing stream always carries one audio track. While the mic is off or
 * not allowed, a silent placeholder fills the slot, so turning it on, switching
 * devices or changing the cleanup later is a `replaceTrack` — no renegotiation.
 *
 * With cleanup on, the device track feeds a `VoiceProcessor` and its cleaned output is
 * what gets sent. The device track goes out directly whenever the cleaned one can't
 * (still starting, autoplay-blocked, or failed), so the voice never depends on it.
 */
export class LocalMedia {
  private state: LocalMediaState = { stream: null, micTrack: null, mic: initialDevice, cleanup: "off" };
  private listeners = new Set<() => void>();
  private trackListeners = new Set<(t: MediaStreamTrack) => void>();
  private real: MediaStreamTrack | null = null;
  /** `real` was opened with the browser's own noise suppression. */
  private realNs = false;
  private placeholder: MediaStreamTrack | null = null;
  private voice: VoiceProcessor | null = null;
  /** The track currently in `stream` (and on the call). */
  private outgoing: MediaStreamTrack | null = null;
  private cleanup: (() => void)[] = [];
  private started = false;
  /** Bumped by dispose(), so a mic that opens after it is released instead of adopted. */
  private session = 0;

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
    const voice = new VoiceProcessor();
    this.voice = voice;
    this.cleanup.push(voice.onChange(() => this.syncVoice()));
    this.cleanup.push(() => voice.dispose());
    // Load the cleanup now so it's ready by the time the mic opens.
    if (cleanupLevel() !== "off") void voice.prepare();
    this.refresh();
    void this.watchPermission();
  }

  /** Releases the device. Safe to `start()` again afterwards (React strict mode remounts). */
  dispose() {
    this.session++;
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.voice = null;
    this.real?.stop();
    this.placeholder?.stop();
    this.real = null;
    this.placeholder = null;
    this.outgoing = null;
    this.started = false;
    this.set({ stream: null, micTrack: null, mic: initialDevice, cleanup: "off" });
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
      await this.acquire(true);
      return;
    }
    const live = on && !!this.real;
    // Mute = both tracks disabled: the call sends silence and the meters read 0.
    if (this.real) this.real.enabled = live;
    this.voice?.setEnabled(live);
    this.setMicState({ on: live });
  }

  /** Switch to another microphone; keeps the current on/off state. */
  async selectDevice(deviceId: string) {
    mediaPrefs.set({ micId: deviceId });
    await this.reacquire();
  }

  /** Change echo cancellation; re-opens the mic if live. */
  async setProcessing(patch: { echoCancellation?: boolean }) {
    mediaPrefs.set(patch);
    await this.reacquire(true);
  }

  /**
   * Change the voice cleanup level. Applies live: Standard ↔ Strong only toggles the gate,
   * Off ↔ on swaps the outgoing track. The mic is re-opened only when the browser's own
   * suppression has to flip (browsers where the AI cleanup can't run).
   */
  setCleanup(level: VoiceCleanup) {
    mediaPrefs.set({ voiceCleanup: level });
    if (level !== "off") void this.voice?.prepare();
    this.syncVoice();
  }

  // ---- internals ----
  /**
   * Re-opens the mic with the current device and settings. `newSettings`: the browser's processing
   * changes. Chrome hands back the already-open source, old processing included, while a track of
   * the same device is live (and ignores applyConstraints for it), so that case lets go of the old
   * track first: a short gap instead of a change that silently doesn't happen. A device switch keeps
   * the old track until the new one is ready.
   */
  private async reacquire(newSettings = false) {
    if (!this.real) return; // off → picked up next time it's turned on
    await this.acquire(this.state.mic.on, newSettings);
  }

  /** The browser's own noise suppression runs only when cleanup is wanted and the AI chain can't do it. */
  private wantsBrowserNs() {
    return cleanupLevel() !== "off" && (!this.voice || this.voice.failed);
  }

  private async acquire(enabled: boolean, releaseFirst = false) {
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia) {
      this.setMicState({ on: false, permission: "unavailable" });
      return;
    }
    const session = this.session;
    let adopted = false;
    this.setMicState({ busy: true });
    try {
      // Whether the AI cleanup can run decides the browser's own suppression, so give loading a
      // moment to finish; on a slow network go ahead without it and syncVoice() corrects later.
      const voice = this.voice;
      if (voice && cleanupLevel() !== "off" && !voice.ready && !voice.failed) {
        await Promise.race([voice.prepare(), wait(PREPARE_WAIT_MS)]);
      }
      if (session !== this.session) return;
      const ns = this.wantsBrowserNs();
      if (releaseFirst) this.real?.stop(); // stays `real` (silent) until the new track replaces it
      let s: MediaStream;
      try {
        s = await openMic(md, true, ns);
      } catch (e) {
        // Saved device unplugged → forget it and use the default.
        if (!isMissingDevice(e) || !mediaPrefs.get().micId) throw e;
        mediaPrefs.set({ micId: "" });
        s = await openMic(md, false, ns);
      }
      if (session !== this.session) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      this.adopt(s.getAudioTracks()[0], ns, enabled);
      adopted = true;
    } catch (e) {
      if (session === this.session) {
        if (releaseFirst && this.real?.readyState === "ended") {
          this.real = null;
          this.syncVoice();
        }
        this.setMicState({ on: false, permission: permissionFromError(e) });
      }
    } finally {
      if (session === this.session) this.setMicState({ busy: false });
    }
    // The cleanup failed to load while the mic was opening: open once more with the browser's own
    // suppression. Only after a success, so a device that refuses to open can't loop us.
    if (adopted && session === this.session && this.realNs !== this.wantsBrowserNs()) await this.reacquire(true);
  }

  private adopt(track: MediaStreamTrack | undefined, ns: boolean, enabled: boolean) {
    if (!track) return;
    const previous = this.real;
    this.real = track;
    this.realNs = ns;
    track.enabled = enabled;
    track.addEventListener("ended", () => {
      if (this.real !== track) return;
      this.real = null;
      this.setMicState({ on: false });
      this.syncVoice();
    });
    this.setMicState({ on: enabled, permission: "granted" });
    this.syncVoice();
    // Only once the new track is wired in (and on the call), so nothing ever holds a dead track.
    previous?.stop();
  }

  /**
   * Routes the mic through the cleanup chain (or not) and puts the right track on the call.
   * Runs after every change to the mic, the cleanup level or the processor's state.
   */
  private syncVoice() {
    const voice = this.voice;
    const real = this.real;
    const level = cleanupLevel();
    if (voice) {
      if (real && level !== "off" && voice.ready) voice.attach(real, { gate: level === "strong", enabled: real.enabled });
      else voice.detach();
    }
    this.refresh();
    // The AI cleanup turned out not to work here (or cleanup was switched on/off on such a browser):
    // re-open the mic with the browser's own suppression set to match.
    if (real && !this.state.mic.busy && this.realNs !== this.wantsBrowserNs()) void this.reacquire(true);
  }

  private current() {
    if (!this.real) return this.placeholder;
    return this.voice?.liveOutput ?? this.real;
  }

  private cleanupStatus(): CleanupStatus {
    if (cleanupLevel() === "off") return "off";
    if (!this.voice || this.voice.failed || (this.real && this.realNs)) return "basic";
    if (!this.real || this.voice.liveOutput) return "ai";
    return "starting";
  }

  private refresh() {
    const t = this.current();
    const changed = t !== this.outgoing || !this.state.stream;
    this.outgoing = t;
    this.set({
      stream: changed ? new MediaStream(t ? [t] : []) : this.state.stream,
      micTrack: this.real ? t : null,
      cleanup: this.cleanupStatus(),
    });
    if (changed && t) this.trackListeners.forEach((l) => l(t));
  }

  private async watchPermission() {
    const session = this.session;
    try {
      const status = await navigator.permissions.query({ name: "microphone" as PermissionName });
      if (session !== this.session) return;
      const apply = () => {
        const p = status.state as Permission;
        // Don't downgrade "unavailable" (no device) to "prompt".
        if (this.state.mic.permission !== "unavailable" || p === "granted") this.setMicState({ permission: p });
      };
      apply();
      status.addEventListener("change", apply);
      this.cleanup.push(() => status.removeEventListener("change", apply));
    } catch {
      if (session === this.session) this.setMicState({ permission: "prompt" });
    }
  }
}
