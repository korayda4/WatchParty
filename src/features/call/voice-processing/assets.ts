/**
 * Files the cleanup chain loads at run time. Worklets and WebAssembly can't be bundled into the
 * page's JS, so they are plain static files in public/voice: the RNNoise ones are copied from
 * @sapphi-red/web-noise-suppressor by scripts/sync-voice-assets.mjs (runs before dev/build),
 * voice-dynamics.js is ours.
 */
export const VOICE_ASSETS = {
  rnnoiseWorklet: "/voice/rnnoise-worklet.js",
  rnnoiseWasm: "/voice/rnnoise.wasm",
  rnnoiseSimdWasm: "/voice/rnnoise_simd.wasm",
  dynamicsWorklet: "/voice/voice-dynamics.js",
} as const;

/** Name registered by public/voice/voice-dynamics.js. */
export const DYNAMICS_PROCESSOR = "wf-voice-dynamics";
