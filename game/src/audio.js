// Sound: tiny synthesized effects through WebAudio, no audio files. An engine
// hum that follows the player's speed, a beep for each countdown light, a
// two-tone chime at the finish, and a soft scrape while drifting. Everything
// is created lazily on the first user gesture, so the page never needs a
// permission prompt; M toggles mute.
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;
  let driftNode = null;
  let driftGain = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 60;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();
      // Drift scrape: filtered noise, quiet until the car slides.
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      driftNode = ctx.createBufferSource();
      driftNode.buffer = buffer;
      driftNode.loop = true;
      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 900;
      driftGain = ctx.createGain();
      driftGain.gain.value = 0;
      driftNode.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(ctx.destination);
      driftNode.start();
      return true;
    } catch {
      return false;
    }
  }

  function beep(freq, seconds, when = 0) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.22, t + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + seconds + 0.05);
  }

  return {
    /** Call from any user gesture so the context is allowed to start. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume();
    },
    countdownBeep(light) {
      beep(light >= 3 ? 880 : 440, 0.16);
    },
    finishChime() {
      beep(523, 0.18, 0);
      beep(659, 0.18, 0.16);
      beep(784, 0.34, 0.32);
    },
    /** Continuous engine + drift levels, called every frame while racing. */
    update(speedFrac, drift, racing) {
      if (!ctx || muted) {
        if (engineGain) engineGain.gain.value = 0;
        if (driftGain) driftGain.gain.value = 0;
        return;
      }
      const target = racing ? 0.045 + speedFrac * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
      engineOsc.frequency.setTargetAtTime(55 + speedFrac * 165, ctx.currentTime, 0.08);
      driftGain.gain.setTargetAtTime(drift > 0.25 ? 0.05 * drift : 0, ctx.currentTime, 0.05);
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
