import { mediaPrefs } from "@/features/settings/media-prefs";

export type CameraPermission = "unknown" | "prompt" | "granted" | "denied" | "unavailable";
/** Why the camera is not on although it was asked to be. */
export type CameraError = "denied" | "unavailable" | "busy" | "lost";

export type LocalCameraState = {
  /** The user turned it on and a live track is running (the camera light is on). */
  on: boolean;
  permission: CameraPermission;
  busy: boolean;
  /** Live camera track; null while off. A new object after every device switch. */
  track: MediaStreamTrack | null;
  /** `track` wrapped for <video> elements. */
  stream: MediaStream | null;
  /** Last failure; cleared when the camera comes on. */
  error: CameraError | null;
};

const OFF: LocalCameraState = { on: false, permission: "unknown", busy: false, track: null, stream: null, error: null };

const PORTRAIT = "(orientation: portrait)";

/**
 * A phone or tablet held upright: its camera should film upright (720×1280).
 * Desktop webcams are landscape whatever the window's shape, so a narrow desktop
 * window must not ask for a tall crop of one.
 */
function heldUpright() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia(PORTRAIT).matches && window.matchMedia("(pointer: coarse)").matches;
}

const UPRIGHT_ASPECT = 9 / 16;

/**
 * Size and rate only: what follows the device's orientation (re-applied when it turns).
 *
 * Upright, the picture is a 9:16 portrait like any phone video call. `strict` insists
 * on that shape, so a camera that only delivers landscape frames gets cropped to it
 * (Chrome crops and scales); without it, it is only a preference, the fallback for
 * browsers that can't crop.
 */
function shape(strict = true): MediaTrackConstraints {
  const upright = heldUpright();
  return {
    width: { ideal: upright ? 720 : 1280 },
    height: { ideal: upright ? 1280 : 720 },
    ...(upright ? { aspectRatio: strict ? { exact: UPRIGHT_ASPECT } : { ideal: UPRIGHT_ASPECT } } : {}),
    frameRate: { ideal: 30, max: 30 },
  };
}

/**
 * Moderate capture: at most 1280×720 (or 720×1280 upright) at 30 fps. The quality
 * ladder scales it down further on the way out; the capture itself stays put so the
 * self-view is sharp.
 */
function constraints(withDevice: boolean, strict = true): MediaTrackConstraints {
  const id = mediaPrefs.get().camId;
  return {
    ...shape(strict),
    ...(withDevice && id ? { deviceId: { exact: id } } : { facingMode: "user" }),
  };
}

const errorName = (e: unknown) => (e as DOMException)?.name;

function errorOf(e: unknown): CameraError {
  const name = errorName(e);
  if (name === "NotAllowedError" || name === "SecurityError") return "denied";
  // Another app (or tab) holds the camera.
  if (name === "NotReadableError" || name === "AbortError") return "busy";
  return "unavailable";
}

const isMissingDevice = (e: unknown) => errorName(e) === "OverconstrainedError" || errorName(e) === "NotFoundError";

/**
 * Owns the local camera, separate from the microphone (voice never depends on it).
 * Off by default; turning it off stops the track so the camera light goes out.
 */
export class LocalCamera {
  private state: LocalCameraState = OFF;
  private listeners = new Set<() => void>();
  private cleanup: (() => void)[] = [];
  private started = false;
  /** Bumped by dispose(): an acquisition that finishes afterwards is thrown away. */
  private epoch = 0;
  /** What the user asked for most recently (an acquisition still running checks it when it lands). */
  private wanted = false;

  getState = () => this.state;
  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };

  private set(patch: Partial<LocalCameraState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  start() {
    if (this.started) return;
    this.started = true;
    void this.watchPermission();
    this.followOrientation();
  }

  /** Releases the camera. Safe to `start()` again afterwards (strict mode, Activity). */
  dispose() {
    this.epoch += 1;
    this.wanted = false;
    this.state.track?.stop();
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.started = false;
    this.set({ ...OFF, permission: this.state.permission });
  }

  /**
   * Turn the camera back on if it was on when the page went away (a reload back into the room).
   * Resolves false when dispose() interrupted it, so the caller can try again on the next start.
   */
  async restore(): Promise<boolean> {
    const epoch = this.epoch;
    if (mediaPrefs.get().camOn && this.state.permission !== "denied") await this.setOn(true, false);
    return epoch === this.epoch;
  }

  /** Resolves with the reason it couldn't come on (null: it's on, or was turned off). */
  async setOn(on: boolean, persist = true): Promise<CameraError | null> {
    if (persist) mediaPrefs.set({ camOn: on });
    this.wanted = on;
    if (!on) {
      this.release();
      return null;
    }
    if (this.state.track?.readyState === "live") return null;
    if (this.state.busy) return null; // the running acquisition will see `wanted`
    return this.acquire();
  }

  toggle() {
    return this.setOn(!this.state.on);
  }

  /** Switch to another camera; keeps the on/off state. */
  async selectDevice(deviceId: string) {
    mediaPrefs.set({ camId: deviceId });
    if (this.state.on && !this.state.busy) await this.acquire();
  }

  // ---- internals ----
  private release() {
    const t = this.state.track;
    t?.stop();
    if (t || this.state.on) this.set({ on: false, track: null, stream: null });
  }

  private async acquire(): Promise<CameraError | null> {
    const md = typeof navigator === "undefined" ? undefined : navigator.mediaDevices;
    if (!md?.getUserMedia) {
      this.set({ on: false, permission: "unavailable", error: "unavailable" });
      return "unavailable";
    }
    const epoch = this.epoch;
    this.set({ busy: true });
    try {
      const s = await this.open(md).catch(async (e) => {
        // The old camera can't be opened twice on some systems: let it go and try once more.
        if (errorOf(e) !== "busy" || !this.state.track) throw e;
        this.state.track.stop();
        return this.open(md);
      });
      const track = s.getVideoTracks()[0];
      if (epoch !== this.epoch || !this.wanted || !track) {
        s.getTracks().forEach((t) => t.stop());
        return null;
      }
      this.adopt(track);
      return null;
    } catch (e) {
      if (epoch !== this.epoch) return null;
      const error = errorOf(e);
      const permission: CameraPermission =
        error === "denied" ? "denied" : error === "unavailable" ? "unavailable" : this.state.permission;
      // A failed device switch keeps the old camera if it still runs.
      const live = this.state.track?.readyState === "live";
      this.set({ on: live, permission, error, ...(live ? {} : { track: null, stream: null }) });
      return error;
    } finally {
      if (epoch === this.epoch) this.set({ busy: false });
    }
  }

  private async open(md: MediaDevices) {
    let failure: unknown;
    try {
      return await md.getUserMedia({ video: constraints(true), audio: false });
    } catch (e) {
      failure = e;
    }
    // Can't film upright here (no cropping): a landscape picture beats none.
    if (errorName(failure) === "OverconstrainedError" && heldUpright()) {
      try {
        return await md.getUserMedia({ video: constraints(true, false), audio: false });
      } catch (e) {
        failure = e;
      }
    }
    // Saved camera unplugged → forget it and use the default one.
    if (!isMissingDevice(failure) || !mediaPrefs.get().camId) throw failure;
    mediaPrefs.set({ camId: "" });
    return md.getUserMedia({ video: constraints(false, false), audio: false });
  }

  private adopt(track: MediaStreamTrack) {
    const previous = this.state.track;
    track.addEventListener("ended", () => {
      // Unplugged, or the system took the camera away.
      if (this.state.track !== track) return;
      this.set({ on: false, track: null, stream: null, error: "lost" });
    });
    this.set({ on: true, permission: "granted", error: null, track, stream: new MediaStream([track]) });
    if (previous && previous !== track) previous.stop();
  }

  /**
   * Phone turned: film the new way up. The track stays the same object, so nothing is
   * renegotiated; both sides' tiles follow the picture's new shape on their own.
   */
  private followOrientation() {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia(PORTRAIT);
    const onTurn = () => {
      const track = this.state.track;
      if (track?.readyState !== "live") return;
      void track
        .applyConstraints(shape())
        .catch(() => track.applyConstraints(shape(false)))
        .catch(() => {});
    };
    mq.addEventListener("change", onTurn);
    this.cleanup.push(() => mq.removeEventListener("change", onTurn));
  }

  private async watchPermission() {
    try {
      const status = await navigator.permissions.query({ name: "camera" as PermissionName });
      const apply = () => {
        const p = status.state as CameraPermission;
        // Don't downgrade "unavailable" (no device) to "prompt".
        if (this.state.permission !== "unavailable" || p === "granted") this.set({ permission: p });
      };
      apply();
      status.addEventListener("change", apply);
      this.cleanup.push(() => status.removeEventListener("change", apply));
    } catch {
      this.set({ permission: this.state.permission === "unknown" ? "prompt" : this.state.permission });
    }
  }
}
