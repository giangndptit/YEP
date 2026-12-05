// Draw music: /assets/music/draw.mp3 loops as background from page open (swelling during the
// spin, ducked under /assets/music/win.mp3) when present,
// otherwise synthesises a drum roll + arpeggio loop and a fanfare chord with Web Audio.

const DRAW_URL = '/assets/music/draw.mp3';
const WIN_URL = '/assets/music/win.mp3';
const BG_VOL = 0.55; // background level while idle on /draw
const DUCK_VOL = 0.15; // under the win sound

// Vite dev (and the SPA fallback in production) answers missing files with index.html and 200,
// so presence means "the response has an audio/* content-type", not just res.ok.
// A ranged GET (not HEAD): Vite's dev server answers HEAD for real files via its HTML fallback.
export async function hasAudio(url) {
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-1' }, cache: 'no-store' });
    res.body?.cancel?.();
    return res.ok && (res.headers.get('content-type') || '').startsWith('audio/');
  } catch {
    return false;
  }
}

export function createDrawMusic() {
  let ctx = null;
  let master = null;
  let drawAudio = null;
  let winAudio = null;
  let playing = null; // 'file' | 'synth' | null: the branch start() actually took
  let loopTimer = null;
  let loopGain = null;
  let nextNoteTime = 0;
  let step = 0;
  let startedAt = 0;
  let noiseBuf = null;
  let fadeTimer = null;
  let restoreTimer = null;
  let bgOn = false; // draw.mp3 is looping as background music
  let gen = 0; // bumped by dispose(): cancels a startBackground still waiting on play()

  // One fade at a time: a new target cancels the previous fade.
  function fadeTo(target, ms, done) {
    if (!drawAudio) return;
    if (fadeTimer) clearInterval(fadeTimer);
    const from = drawAudio.volume;
    const steps = Math.max(1, Math.round(ms / 40));
    let i = 0;
    fadeTimer = setInterval(() => {
      i += 1;
      drawAudio.volume = Math.min(1, Math.max(0, from + ((target - from) * i) / steps));
      if (i >= steps) {
        clearInterval(fadeTimer);
        fadeTimer = null;
        done?.();
      }
    }, 40);
  }

  // Probe for the mp3 files once, at page load.
  const ready = Promise.all([hasAudio(DRAW_URL), hasAudio(WIN_URL)]).then(([d, w]) => {
    if (d) {
      drawAudio = new Audio(DRAW_URL);
      drawAudio.loop = true;
      drawAudio.preload = 'auto';
    }
    if (w) {
      winAudio = new Audio(WIN_URL);
      winAudio.preload = 'auto';
    }
  });

  function audioCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp).connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function noiseHit(t, dur, gain, freq, dest) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(dest);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function kick(t, gain, dest) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.32);
  }

  function tone(t, freq, dur, gain, type, dest) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2400;
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // A minor pentatonic-ish arpeggio over a 4-chord loop; 16th notes at 132 bpm.
  const SIXTEENTH = 60 / 132 / 4;
  const CHORDS = [
    [220, 261.63, 329.63, 440],
    [174.61, 220, 261.63, 349.23],
    [196, 246.94, 293.66, 392],
    [164.81, 207.65, 246.94, 329.63],
  ];

  function scheduleStep(t) {
    const s = step % 64;
    const bar = Math.floor(s / 16);
    const inBar = s % 16;
    const elapsed = t - startedAt;
    const swell = Math.min(1, 0.35 + elapsed / 8); // crescendo over the first seconds
    // snare roll: every 16th, accents on beats
    noiseHit(t, 0.07, (inBar % 4 === 0 ? 0.35 : 0.16) * swell, 1800, loopGain);
    if (inBar % 4 === 0) kick(t, 0.8, loopGain);
    if (inBar % 2 === 0) {
      const chord = CHORDS[bar];
      const note = chord[(inBar / 2) % chord.length] * 2;
      tone(t, note, 0.18, 0.09 * swell, 'triangle', loopGain);
    }
    if (inBar === 0) tone(t, CHORDS[bar][0] / 2, SIXTEENTH * 15, 0.12, 'sawtooth', loopGain);
    step++;
  }

  function scheduler() {
    while (nextNoteTime < ctx.currentTime + 0.12) {
      scheduleStep(nextNoteTime);
      nextNoteTime += SIXTEENTH;
    }
  }

  function startSynth() {
    const c = audioCtx();
    if (!c) return;
    loopGain = c.createGain();
    loopGain.gain.value = 1;
    loopGain.connect(master);
    step = 0;
    startedAt = c.currentTime + 0.05;
    nextNoteTime = startedAt;
    scheduler();
    loopTimer = setInterval(scheduler, 25);
  }

  function stopSynth() {
    if (loopTimer) clearInterval(loopTimer);
    loopTimer = null;
    if (loopGain && ctx) {
      const g = loopGain;
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
      setTimeout(() => g.disconnect(), 600);
    }
    loopGain = null;
  }

  function synthFanfare() {
    const c = audioCtx();
    if (!c) return;
    const t = c.currentTime + 0.03;
    const out = c.createGain();
    out.gain.value = 1;
    out.connect(master);
    // rising brass-like triplet then a sustained major chord + cymbal
    const lead = [523.25, 659.25, 783.99];
    lead.forEach((f, i) => tone(t + i * 0.13, f, 0.16, 0.22, 'sawtooth', out));
    const chordAt = t + 0.42;
    [261.63, 329.63, 392, 523.25, 659.25, 1046.5].forEach((f) => {
      tone(chordAt, f, 2.6, 0.1, 'sawtooth', out);
      tone(chordAt, f * 1.004, 2.6, 0.06, 'square', out);
    });
    kick(chordAt, 1, out);
    noiseHit(chordAt, 1.8, 0.4, 7000, out);
    noiseHit(chordAt, 0.25, 0.5, 2000, out);
  }

  return {
    ready,
    // Background loop of draw.mp3 from the moment /draw opens. Resolves true when it is
    // playing, false when there is no file or the browser blocked autoplay (no gesture yet).
    async startBackground() {
      const myGen = gen;
      await ready;
      if (!drawAudio || myGen !== gen) return false;
      if (bgOn && !drawAudio.paused) return true;
      drawAudio.volume = BG_VOL;
      try {
        await drawAudio.play();
      } catch {
        return false;
      }
      if (myGen !== gen) { drawAudio.pause(); return false; }
      bgOn = true;
      return true;
    },
    // Must be called from a user gesture (the QUAY SỐ click) to satisfy autoplay policy.
    start() {
      if (playing) return;
      audioCtx(); // unlock Web Audio inside the gesture even when mp3s are used
      playing = drawAudio ? 'file' : 'synth';
      if (playing === 'file') {
        if (bgOn && !drawAudio.paused) {
          fadeTo(1, 400); // background already running: swell it for the spin
        } else {
          if (fadeTimer) clearInterval(fadeTimer);
          fadeTimer = null;
          drawAudio.currentTime = 0;
          drawAudio.volume = 1;
          drawAudio.play().then(() => { bgOn = true; }).catch(() => {});
        }
      } else {
        startSynth();
      }
      // Pre-unlock the win track inside the gesture too.
      if (winAudio) {
        winAudio.muted = true;
        winAudio.play().then(() => { winAudio.pause(); winAudio.currentTime = 0; winAudio.muted = false; })
          .catch(() => { winAudio.muted = false; });
      }
    },
    stop() {
      if (!playing) return;
      const branch = playing;
      playing = null;
      if (branch === 'file') {
        if (bgOn) fadeTo(BG_VOL, 400); // back to background level, keep looping
        else fadeTo(0, 400, () => { drawAudio.pause(); drawAudio.volume = 1; });
      } else {
        stopSynth();
      }
    },
    fanfare() {
      // Duck the background under the win sound, then bring it back.
      if (bgOn && drawAudio) {
        fadeTo(DUCK_VOL, 250);
        if (restoreTimer) clearTimeout(restoreTimer);
        const ms = winAudio && Number.isFinite(winAudio.duration) ? winAudio.duration * 1000 : 3000;
        restoreTimer = setTimeout(() => { restoreTimer = null; if (!playing) fadeTo(BG_VOL, 1200); }, ms + 300);
      }
      if (winAudio) {
        winAudio.muted = false;
        winAudio.currentTime = 0;
        winAudio.play().catch(() => synthFanfare());
      } else {
        synthFanfare();
      }
    },
    // True when a draw.mp3 exists (so a blocked autoplay is worth retrying on a gesture).
    hasBackground() {
      return !!drawAudio;
    },
    // Page unmount: silence everything. Not permanent (React StrictMode unmounts and remounts
    // once in dev), so a later startBackground() may play again.
    dispose() {
      gen += 1;
      if (fadeTimer) clearInterval(fadeTimer);
      if (restoreTimer) clearTimeout(restoreTimer);
      fadeTimer = restoreTimer = null;
      if (loopTimer) stopSynth();
      drawAudio?.pause();
      winAudio?.pause();
      playing = null;
      bgOn = false;
      if (ctx && ctx.state !== 'closed') ctx.close().catch(() => {});
      ctx = null;
    },
  };
}
