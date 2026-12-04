/**
 * WatchParty voice dynamics: the last stage of the microphone cleanup chain (AudioWorklet).
 *
 *   denoised voice ─► noise gate (strong mode only) ─► gentle compressor ─► peak limiter ─► out
 *
 * All three share one 2 ms look-ahead: levels are read on the incoming samples and the gains
 * are applied to those same samples 2 ms later. So the gate is already open when a word starts
 * and the limiter is already down when a peak arrives: no chopped onsets, no clipping, and no
 * hard gain jumps that would distort.
 *
 * It also watches the denoiser upstream. Input 1 carries the voice *before* denoising. If that
 * has sound while the denoiser has never produced a single sample (its WebAssembly didn't
 * start), or the denoiser starts producing NaN, we post "stalled" and the app sends the plain
 * microphone instead. The first real sample posts "alive"; only then does the app switch the
 * call over to this output.
 *
 * Mono in, mono out. Messages in: { type: "gate", on: boolean } | { type: "stop" }.
 */

const LOOKAHEAD_S = 0.002;

// Gate. After RNNoise, speech sits far above the residual noise (which is around -65 dBFS),
// so a plain level gate is reliable here. Closed means 40 dB down rather than hard mute,
// and it fades, so the switching itself is never heard.
const GATE_OPEN_DB = -50; // opens above this...
const GATE_CLOSE_DB = -58; // ...and only starts closing below this (hysteresis: no chatter)
const GATE_HOLD_S = 0.3; // keeps word endings and the short pauses inside a sentence
const GATE_FLOOR_DB = -40;
const GATE_ATTACK_S = 0.002; // floor → open
const GATE_RELEASE_S = 0.25; // open → floor
const GATE_DETECT_S = 0.005; // RMS window of the level detector

// Compressor. Only rounds off loud moments (laughing, shouting). The browser's auto gain
// control puts speech around -20 dBFS, so the knee starts above that and normal speech is
// left alone; the slow release keeps it from pumping. No make-up gain: auto gain already
// sets the level, and raising it would raise the noise floor too.
const COMP_THRESHOLD_DB = -14;
const COMP_RATIO = 2.5;
const COMP_KNEE_DB = 8;
const COMP_ATTACK_S = 0.005;
const COMP_RELEASE_S = 0.15;

// Limiter: nothing leaves above -1 dBFS (headroom for the Opus encoder).
const CEILING = Math.pow(10, -1 / 20);
const LIMIT_RELEASE_S = 0.08;

// Watchdog.
const STALL_S = 1.5; // input has sound but the denoiser has stayed silent this long
const BAD_S = 0.25; // this much NaN/Infinity from the denoiser
const SIGNAL = 1e-5; // "has sound" (about -100 dBFS; a live mic's noise floor is far above)

const DB_TO_GAIN = Math.LN10 / 20;
const COMP_SLOPE = 1 / COMP_RATIO - 1;
const TINY = 1e-20; // flush detector state to 0 instead of crawling through denormals

class VoiceDynamics extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = (options && options.processorOptions) || {};
    const sr = sampleRate;
    const coef = (seconds) => 1 - Math.exp(-1 / (seconds * sr));
    const pow = (db) => Math.pow(10, db / 10);

    this.gateOn = !!opts.gate;
    this.running = true;

    // Look-ahead delay line (audio) and the limiter's view of the same window (+1: the sample leaving now).
    this.lookahead = Math.max(1, Math.round(LOOKAHEAD_S * sr));
    this.delay = new Float32Array(this.lookahead);
    this.delayPos = 0;
    this.need = new Float32Array(this.lookahead + 1).fill(1);
    this.needPos = 0;

    // Gate: starts open so switching to strong mode mid-sentence never cuts a word.
    this.detect = coef(GATE_DETECT_S);
    this.openPow = pow(GATE_OPEN_DB);
    this.closePow = pow(GATE_CLOSE_DB);
    this.holdSamples = Math.round(GATE_HOLD_S * sr);
    this.attackStep = -GATE_FLOOR_DB / (GATE_ATTACK_S * sr);
    this.releaseStep = -GATE_FLOOR_DB / (GATE_RELEASE_S * sr);
    this.level = 0;
    this.open = true;
    this.hold = this.holdSamples;
    this.gateDb = 0;
    this.gateGain = 1;

    // Compressor.
    this.compAttack = coef(COMP_ATTACK_S);
    this.compRelease = coef(COMP_RELEASE_S);
    this.compKneeStart = pow(COMP_THRESHOLD_DB - COMP_KNEE_DB / 2);
    this.compEnv = 0;

    // Limiter: the gain must reach what a peak needs within the look-ahead (99% after it).
    this.limitAttack = 1 - Math.exp(-4.6 / this.lookahead);
    this.limitRelease = coef(LIMIT_RELEASE_S);
    this.limitGain = 1;
    this.overLeft = 0;

    // Watchdog.
    this.alive = false;
    this.reported = false;
    this.silentFor = 0;
    this.badFor = 0;

    this.port.onmessage = (e) => {
      const m = e.data;
      if (!m) return;
      if (m.type === "gate") this.gateOn = !!m.on;
      else if (m.type === "stop") this.running = false;
    };
  }

  report(type, reason) {
    this.port.postMessage({ type, reason });
  }

  process(inputs, outputs) {
    if (!this.running) return false;
    const out = outputs[0] && outputs[0][0];
    if (!out) return true;
    const input = inputs[0] && inputs[0][0];
    const n = out.length;

    const { lookahead, delay, need, detect, openPow, closePow, holdSamples, attackStep, releaseStep } = this;
    const { compAttack, compRelease, compKneeStart, limitAttack, limitRelease, gateOn } = this;
    const needLen = need.length;
    let { delayPos, needPos, level, open, hold, gateDb, gateGain, compEnv, limitGain, overLeft } = this;
    let heard = false;
    let bad = false;

    for (let i = 0; i < n; i++) {
      let x = input ? input[i] : 0;
      if (x !== x || x === Infinity || x === -Infinity) {
        x = 0;
        bad = true;
      } else if (x !== 0) heard = true;

      // --- gate (read on the incoming sample)
      level += (x * x - level) * detect;
      if (level < TINY) level = 0;
      if (!gateOn) {
        open = true;
        hold = holdSamples;
      } else if (open) {
        if (level > closePow) hold = holdSamples;
        else if (--hold <= 0) open = false;
      } else if (level > openPow) {
        open = true;
        hold = holdSamples;
      }
      const target = open ? 0 : GATE_FLOOR_DB;
      if (gateDb !== target) {
        gateDb = gateDb < target ? Math.min(target, gateDb + attackStep) : Math.max(target, gateDb - releaseStep);
        gateGain = gateDb === 0 ? 1 : Math.exp(gateDb * DB_TO_GAIN);
      }

      // --- compressor (soft knee, on the gated level)
      const xg = x * gateGain;
      const p = xg * xg;
      compEnv += (p - compEnv) * (p > compEnv ? compAttack : compRelease);
      if (compEnv < TINY) compEnv = 0;
      let compGain = 1;
      if (compEnv > compKneeStart) {
        const over = 10 * Math.log10(compEnv) - COMP_THRESHOLD_DB;
        const reduction =
          over >= COMP_KNEE_DB / 2
            ? over * COMP_SLOPE
            : (COMP_SLOPE * (over + COMP_KNEE_DB / 2) * (over + COMP_KNEE_DB / 2)) / (2 * COMP_KNEE_DB);
        compGain = Math.exp(reduction * DB_TO_GAIN);
      }

      // --- limiter: the lowest gain any sample in the look-ahead window needs
      const peak = Math.abs(xg * compGain);
      const required = peak > CEILING ? CEILING / peak : 1;
      need[needPos] = required;
      needPos = needPos + 1 === needLen ? 0 : needPos + 1;
      if (required < 1) overLeft = needLen;
      let floor = 1;
      if (overLeft > 0) {
        overLeft--;
        for (let k = 0; k < needLen; k++) if (need[k] < floor) floor = need[k];
      }
      limitGain += (floor - limitGain) * (floor < limitGain ? limitAttack : limitRelease);

      // --- output: the sample from 2 ms ago, with the gains decided since
      const delayed = delay[delayPos];
      delay[delayPos] = x;
      delayPos = delayPos + 1 === lookahead ? 0 : delayPos + 1;
      let y = delayed * gateGain * compGain * limitGain;
      if (y > CEILING) y = CEILING;
      else if (y < -CEILING) y = -CEILING;
      out[i] = y;
    }

    Object.assign(this, { delayPos, needPos, level, open, hold, gateDb, gateGain, compEnv, limitGain, overLeft });
    this.watch(heard, bad, inputs[1] && inputs[1][0], n);
    return true;
  }

  watch(heard, bad, reference, n) {
    if (this.reported) return;
    if (bad) {
      this.badFor += n;
      if (this.badFor > BAD_S * sampleRate) {
        this.reported = true;
        this.report("stalled", "invalid output");
      }
      return;
    }
    if (this.alive) return;
    if (heard) {
      this.alive = true;
      this.report("alive");
      return;
    }
    let hasSound = false;
    if (reference) {
      for (let i = 0; i < reference.length; i++) {
        const v = reference[i];
        if (v > SIGNAL || v < -SIGNAL) {
          hasSound = true;
          break;
        }
      }
    }
    if (hasSound) this.silentFor += n;
    if (this.silentFor > STALL_S * sampleRate) {
      this.reported = true;
      this.report("stalled", "no output");
    }
  }
}

registerProcessor("wf-voice-dynamics", VoiceDynamics);
