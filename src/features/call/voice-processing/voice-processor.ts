import type { RnnoiseWorkletNode } from "@sapphi-red/web-noise-suppressor";
import { DYNAMICS_PROCESSOR, VOICE_ASSETS } from "./assets";
import { resumeOnGesture } from "./resume-on-gesture";

type Lib = typeof import("@sapphi-red/web-noise-suppressor");

/** RNNoise only works at 48 kHz; it is also WebRTC's native rate, so nothing gets resampled. */
const SAMPLE_RATE = 48_000;
/** Rumble, desk thumps and breath pops sit below this; even deep voices start above it. */
const HIGH_PASS_HZ = 80;
/** Web Audio reads a high-pass Q in dB; -3.01 dB is Butterworth: flat, no bump at the cutoff. */
const BUTTERWORTH_Q_DB = -3.0103;
/** Voice is mono end to end; a stereo mic is folded down at the first node. */
const MONO = { channelCount: 1, channelCountMode: "explicit", channelInterpretation: "speakers" } as const;

type Chain = {
  input: MediaStreamTrack;
  source: MediaStreamAudioSourceNode;
  highPass: BiquadFilterNode;
  denoise: RnnoiseWorkletNode;
  dynamics: AudioWorkletNode;
  output: MediaStreamTrack;
  gate: boolean;
  /** The denoiser has produced real audio, so the output is safe to send. */
  alive: boolean;
};

export type AttachOptions = {
  /** Strong mode: also gate the mic down between words. */
  gate: boolean;
  /** Mirrors mute: a muted mic sends a disabled (silent) track. */
  enabled: boolean;
};

const noop = () => {};

/** The wasm is the same for every context on the page; fetch it once (a failed fetch may be retried). */
let wasmLoad: Promise<ArrayBuffer> | null = null;
function loadWasm(lib: Lib): Promise<ArrayBuffer> {
  if (wasmLoad) return wasmLoad;
  const p = lib.loadRnnoise({ url: VOICE_ASSETS.rnnoiseWasm, simdUrl: VOICE_ASSETS.rnnoiseSimdWasm }).then((buf) => {
    // The loader doesn't check the HTTP status: a 404 page would reach the worklet and fail there without a sound.
    if (!WebAssembly.validate(buf)) throw new Error("RNNoise wasm is missing or invalid");
    return buf;
  });
  wasmLoad = p;
  p.catch(() => {
    if (wasmLoad === p) wasmLoad = null;
  });
  return p;
}

/**
 * Cleans the outgoing microphone in the browser, Nvidia Broadcast style:
 *
 *   mic (browser echo cancellation + auto gain) ─► high-pass 80 Hz ─► RNNoise (AI denoise, WASM)
 *     ─► voice dynamics (gate in strong mode, gentle compressor, -1 dBFS limiter) ─► cleaned track
 *
 * One 48 kHz AudioContext, mono throughout, suspended while no mic is attached. The cleaned track
 * is only offered (`liveOutput`) once the denoiser has produced real audio and the context is
 * running, so a slow start or the autoplay policy never puts a silent track on the call; the
 * caller sends the plain mic until then. Any failure sets `failed` for good and drops the chain.
 */
export class VoiceProcessor {
  /** Assets loaded; chains can be built. */
  ready = false;
  /** Can't run here (or broke while running). Permanent for this instance. */
  failed = false;

  private ctx: AudioContext | null = null;
  private lib: Lib | null = null;
  private wasm: ArrayBuffer | null = null;
  private loading: Promise<void> | null = null;
  private chain: Chain | null = null;
  private stopUnlock: (() => void) | null = null;
  private listeners = new Set<() => void>();
  private disposed = false;

  /** Fires (asynchronously) when `ready`, `failed` or `liveOutput` may have changed. */
  onChange(l: () => void) {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  }

  /** The cleaned track, once it is producing audio; null means "send the plain mic". */
  get liveOutput(): MediaStreamTrack | null {
    const c = this.chain;
    return c?.alive && this.ctx?.state === "running" ? c.output : null;
  }

  /** Loads the worklets and wasm (once). Settles when `ready` or `failed` is known; never rejects. */
  prepare(): Promise<void> {
    this.loading ??= this.load().then((ok) => {
      if (this.disposed) return;
      if (!ok) return this.fail();
      this.ready = true;
      this.emit();
    });
    return this.loading;
  }

  /**
   * Routes `input` through the chain, or updates the existing chain: a new device only swaps the
   * source node, so the cleaned track (and what the call sends) stays the same object.
   */
  attach(input: MediaStreamTrack, opts: AttachOptions) {
    const c = this.chain;
    if (c) {
      if (c.input !== input) this.reroute(c, input);
      if (c.gate !== opts.gate) {
        c.gate = opts.gate;
        c.dynamics.port.postMessage({ type: "gate", on: opts.gate });
      }
      c.output.enabled = opts.enabled;
      return;
    }
    const { ctx, lib, wasm } = this;
    if (!this.ready || this.failed || !ctx || !lib || !wasm) return;
    try {
      this.chain = this.build(ctx, lib, wasm, input, opts);
    } catch (e) {
      this.fail(e);
      return;
    }
    this.stopUnlock?.();
    this.stopUnlock = resumeOnGesture(ctx);
  }

  setEnabled(on: boolean) {
    if (this.chain) this.chain.output.enabled = on;
  }

  /** Drops the chain (mic gone or cleanup off) and lets the context idle. */
  detach() {
    const c = this.chain;
    if (!c) return;
    this.chain = null;
    this.stopUnlock?.();
    this.stopUnlock = null;
    teardown(c);
    if (this.ctx?.state === "running") void this.ctx.suspend().catch(noop);
  }

  dispose() {
    if (this.disposed) return;
    this.detach();
    this.disposed = true;
    this.listeners.clear();
    this.closeContext();
  }

  // ---- internals ----

  private async load(): Promise<boolean> {
    try {
      if (typeof AudioWorkletNode === "undefined" || typeof WebAssembly === "undefined") return false;
      const ctx = new AudioContext({ sampleRate: SAMPLE_RATE, latencyHint: "interactive" });
      this.ctx = ctx;
      ctx.addEventListener("statechange", this.onState);
      const lib = await import("@sapphi-red/web-noise-suppressor");
      const [wasm] = await Promise.all([
        loadWasm(lib),
        ctx.audioWorklet.addModule(VOICE_ASSETS.rnnoiseWorklet),
        ctx.audioWorklet.addModule(VOICE_ASSETS.dynamicsWorklet),
      ]);
      if (this.disposed) return false;
      this.lib = lib;
      this.wasm = wasm;
      // Made after a click, a context starts running: idle it until a mic is attached.
      if (!this.chain && ctx.state === "running") void ctx.suspend().catch(noop);
      return true;
    } catch (e) {
      if (!this.disposed) console.warn("[voice] AI cleanup unavailable; sending the plain microphone.", e);
      return false;
    }
  }

  private build(ctx: AudioContext, lib: Lib, wasm: ArrayBuffer, input: MediaStreamTrack, opts: AttachOptions): Chain {
    const made: AudioNode[] = [];
    const make = <T extends AudioNode>(node: T) => (made.push(node), node);
    try {
      const source = make(ctx.createMediaStreamSource(new MediaStream([input])));
      const highPass = make(
        new BiquadFilterNode(ctx, { type: "highpass", frequency: HIGH_PASS_HZ, Q: BUTTERWORTH_Q_DB, ...MONO }),
      );
      const denoise = make(new lib.RnnoiseWorkletNode(ctx, { maxChannels: 1, wasmBinary: wasm }));
      denoise.channelCount = 1;
      denoise.channelCountMode = "explicit";
      const dynamics = make(
        new AudioWorkletNode(ctx, DYNAMICS_PROCESSOR, {
          numberOfInputs: 2, // 0: denoised voice, 1: the voice before denoising (watchdog reference)
          numberOfOutputs: 1,
          outputChannelCount: [1],
          ...MONO,
          processorOptions: { gate: opts.gate },
        }),
      );
      const sink = make(new MediaStreamAudioDestinationNode(ctx, MONO));

      source.connect(highPass).connect(denoise).connect(dynamics, 0, 0);
      highPass.connect(dynamics, 0, 1);
      dynamics.connect(sink);

      const output = sink.stream.getAudioTracks()[0];
      if (!output) throw new Error("no output track");
      output.enabled = opts.enabled;

      const chain: Chain = { input, source, highPass, denoise, dynamics, output, gate: opts.gate, alive: false };
      dynamics.port.onmessage = (e: MessageEvent<{ type?: string; reason?: string }>) => {
        if (this.chain !== chain) return;
        if (e.data?.type === "alive") {
          chain.alive = true;
          this.emit();
        } else if (e.data?.type === "stalled") this.fail(new Error(`denoiser stalled: ${e.data.reason ?? "unknown"}`));
      };
      const onError = () => {
        if (this.chain === chain) this.fail(new Error("worklet processor error"));
      };
      denoise.onprocessorerror = onError;
      dynamics.onprocessorerror = onError;
      return chain;
    } catch (e) {
      made.forEach((n) => {
        n.disconnect();
        if (n instanceof lib.RnnoiseWorkletNode) n.destroy();
        if (n instanceof MediaStreamAudioDestinationNode) n.stream.getTracks().forEach((t) => t.stop());
      });
      throw e;
    }
  }

  private reroute(c: Chain, input: MediaStreamTrack) {
    const ctx = this.ctx;
    if (!ctx) return;
    const next = ctx.createMediaStreamSource(new MediaStream([input]));
    next.connect(c.highPass);
    c.source.disconnect();
    c.source = next;
    c.input = input;
  }

  private onState = () => {
    const ctx = this.ctx;
    if (!ctx || this.disposed) return;
    if (ctx.state === "closed") return this.fail(new Error("audio context closed"));
    // Interrupted while in use (Safari, device changes): try to get it back on the next gesture.
    if (ctx.state !== "running" && this.chain) {
      this.stopUnlock?.();
      this.stopUnlock = resumeOnGesture(ctx);
    }
    this.emit();
  };

  private fail(err?: unknown) {
    if (this.failed || this.disposed) return;
    if (err) console.warn("[voice] AI cleanup stopped; sending the plain microphone.", err);
    this.failed = true;
    this.ready = false;
    this.detach();
    this.closeContext();
    queueMicrotask(() => this.emit());
  }

  private closeContext() {
    const ctx = this.ctx;
    this.ctx = null;
    if (!ctx) return;
    ctx.removeEventListener("statechange", this.onState);
    if (ctx.state !== "closed") void ctx.close().catch(noop);
  }

  private emit() {
    if (!this.disposed) this.listeners.forEach((l) => l());
  }
}

function teardown(c: Chain) {
  c.dynamics.port.onmessage = null;
  c.dynamics.onprocessorerror = null;
  c.denoise.onprocessorerror = null;
  c.source.disconnect();
  c.highPass.disconnect();
  c.denoise.disconnect();
  c.denoise.destroy(); // frees the wasm state; the processor then ends itself
  c.dynamics.port.postMessage({ type: "stop" });
  c.dynamics.disconnect();
  c.output.stop();
}
