// Hemovore audio: every sound effect and the music are synthesised live with the Web Audio API,
// so the game needs no sample files and stays one self-contained page.
'use strict';

const Sound = (() => {
  let ac = null, master, sfxBus, musicBus, reverb, noiseBuf;
  // Volumes are 0..1; muting keeps the volume so unmuting restores it.
  let musicVol = 0.7, sfxVol = 0.8, musicOn = true, sfxOn = true;
  const MUSIC_MAX = 0.8, SFX_MAX = 1.1;

  // ── setup ─────────────────────────────────────────────────────────────────────────────────
  function init() {
    if (ac) { ac.resume(); return; }
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ac.createGain(); master.gain.value = 0.8;
    master.connect(comp); comp.connect(ac.destination);
    sfxBus = ac.createGain(); sfxBus.gain.value = sfxLevel();
    musicBus = ac.createGain(); musicBus.gain.value = musicLevel();
    sfxBus.connect(master); musicBus.connect(master);
    // A dark, wet reverb: the inside of a blood vessel.
    reverb = ac.createConvolver();
    const len = ac.sampleRate * 2.2, ir = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    reverb.buffer = ir;
    const wet = ac.createGain(); wet.gain.value = 0.32;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400;
    reverb.connect(lp); lp.connect(wet); wet.connect(master);
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const nd = noiseBuf.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  }

  const now = () => ac.currentTime;

  function env(g, t, a, peak, d) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
  }

  function out(node, bus, send) {
    node.connect(bus);
    if (send) { const s = ac.createGain(); s.gain.value = send; node.connect(s); s.connect(reverb); }
  }

  function tone({ type = 'sine', f0, f1 = f0, t = now(), a = 0.005, d = 0.2, vol = 0.3, bus = sfxBus, send = 0.2, filter = 0, q = 1, detune = 0 }) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.detune.value = detune;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + a + d);
    env(g, t, a, vol, d);
    let last = o;
    if (filter) {
      const bq = ac.createBiquadFilter(); bq.type = 'lowpass'; bq.frequency.value = filter; bq.Q.value = q;
      o.connect(bq); last = bq;
    }
    last.connect(g); out(g, bus, send);
    o.start(t); o.stop(t + a + d + 0.05);
  }

  function noise({ t = now(), a = 0.003, d = 0.15, vol = 0.3, type = 'bandpass', f0 = 1200, f1 = f0, q = 1, bus = sfxBus, send = 0.2 }) {
    const s = ac.createBufferSource(), bq = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.playbackRate.value = 0.5 + Math.random();
    bq.type = type; bq.Q.value = q;
    bq.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) bq.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d);
    env(g, t, a, vol, d);
    s.connect(bq); bq.connect(g); out(g, bus, send);
    s.start(t, Math.random() * 0.5); s.stop(t + a + d + 0.05);
  }

  // ── sound effects ─────────────────────────────────────────────────────────────────────────
  const rnd = (a, b) => a + Math.random() * (b - a);
  const sfx = {
    shoot() { // a wet little spit
      tone({ type: 'sine', f0: rnd(700, 820), f1: 180, d: 0.09, vol: 0.09, send: 0.1 });
      noise({ f0: 2600, f1: 900, d: 0.05, vol: 0.05, q: 2 });
    },
    hit() { // squelch
      noise({ f0: rnd(500, 800), f1: 220, d: 0.08, vol: 0.12, q: 4 });
    },
    kill() { // splat and pop
      noise({ type: 'lowpass', f0: 1800, f1: 120, d: 0.25, vol: 0.28, send: 0.35 });
      tone({ type: 'sine', f0: rnd(180, 240), f1: 50, d: 0.18, vol: 0.25 });
    },
    eat() { // gulp
      const t = now();
      tone({ type: 'sine', f0: 220, f1: 520, t, d: 0.07, vol: 0.18, filter: 1200 });
      tone({ type: 'sine', f0: 520, f1: 160, t: t + 0.07, d: 0.12, vol: 0.16, filter: 900 });
    },
    pickup(streak) { // bright drip, climbing with a streak
      const f = 660 * Math.pow(2, Math.min(streak, 12) / 12);
      tone({ type: 'triangle', f0: f, f1: f * 1.5, d: 0.12, vol: 0.12, send: 0.4 });
    },
    hurt() { // heavy distorted thump
      tone({ type: 'sawtooth', f0: 140, f1: 40, d: 0.3, vol: 0.32, filter: 700, send: 0.25 });
      noise({ type: 'lowpass', f0: 900, f1: 80, d: 0.25, vol: 0.25 });
    },
    levelup() { // rising mutation chime
      const t = now();
      [0, 3, 7, 12, 15, 19].forEach((s, i) =>
        tone({ type: 'triangle', f0: 392 * Math.pow(2, s / 12), t: t + i * 0.06, d: 0.5, vol: 0.13, send: 0.6 }));
      noise({ f0: 4000, f1: 9000, d: 0.6, vol: 0.05, q: 0.7, send: 0.6 });
    },
    burst() { // shockwave
      tone({ type: 'sine', f0: 120, f1: 28, d: 0.7, vol: 0.55, send: 0.3 });
      noise({ type: 'lowpass', f0: 3000, f1: 60, d: 0.8, vol: 0.45, send: 0.5 });
    },
    dash() { // whoosh
      noise({ f0: 400, f1: 3500, a: 0.03, d: 0.22, vol: 0.25, q: 1.5, send: 0.2 });
    },
    swarm() { // chittering clones
      const t = now();
      for (let i = 0; i < 7; i++)
        tone({ type: 'square', f0: rnd(900, 1500), f1: rnd(1600, 2400), t: t + i * 0.035, d: 0.05, vol: 0.05, filter: 3000, send: 0.3 });
    },
    boss() { // something huge arrives
      const t = now();
      [55, 55 * 1.06, 77.8].forEach((f) =>
        tone({ type: 'sawtooth', f0: f, t, a: 0.6, d: 2.4, vol: 0.18, filter: 500, q: 6, send: 0.6 }));
      tone({ type: 'sine', f0: 40, f1: 30, t, a: 0.3, d: 2.5, vol: 0.4 });
    },
    wave() { // alarm heartbeat: the immune system closes in
      const t = now();
      for (let i = 0; i < 3; i++) {
        tone({ type: 'sine', f0: 90, f1: 45, t: t + i * 0.42, d: 0.2, vol: 0.4 });
        tone({ type: 'square', f0: 880, f1: 660, t: t + i * 0.42, d: 0.18, vol: 0.05, filter: 2000, send: 0.4 });
      }
    },
    death() {
      const t = now();
      tone({ type: 'sawtooth', f0: 330, f1: 40, t, a: 0.02, d: 2.2, vol: 0.25, filter: 900, send: 0.6 });
      noise({ type: 'lowpass', f0: 2500, f1: 50, d: 1.8, vol: 0.4, send: 0.6 });
    },
    click() { tone({ type: 'triangle', f0: 1200, f1: 900, d: 0.05, vol: 0.08, send: 0.1 }); },
  };

  // Limit how often frequent sounds can fire so a full screen of hits stays pleasant.
  const lastAt = {};
  const minGap = { shoot: 0.05, hit: 0.035, kill: 0.04, eat: 0.06, pickup: 0.04 };
  let streak = 0, streakAt = 0;
  function play(name) {
    if (!ac || !sfxOn) return;
    const t = now();
    if (minGap[name] && t - (lastAt[name] || 0) < minGap[name]) return;
    lastAt[name] = t;
    if (name === 'pickup') {
      streak = t - streakAt < 0.6 ? streak + 1 : 0;
      streakAt = t;
      sfx.pickup(streak);
    } else sfx[name]();
  }

  // ── music: a generative bloodstream groove that intensifies with the threat ───────────────
  const ROOTS = [38, 41, 36, 33]; // D, F, C, A (MIDI): a dark D-minor loop
  const SCALE = [0, 3, 5, 7, 10, 12, 15];
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  let playing = false, step16 = 0, nextT = 0, timer = 0;
  let intensity = 1, boss = false, duck = 1;
  let musicGain;

  function startMusic() {
    if (!ac || playing) return;
    playing = true; step16 = 0; nextT = now() + 0.1;
    musicGain = ac.createGain(); musicGain.gain.value = 1; musicGain.connect(musicBus);
    timer = setInterval(schedule, 25);
  }
  function stopMusic(fade = 1.5) {
    if (!playing) return;
    playing = false; clearInterval(timer);
    const g = musicGain, t = now();
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + fade);
    setTimeout(() => g.disconnect(), fade * 1000 + 200);
  }
  function setState(threat, bossAlive, ducked) {
    intensity = threat; boss = bossAlive;
    const want = ducked ? 0.35 : 1;
    if (musicGain && want !== duck) {
      duck = want;
      musicGain.gain.setTargetAtTime(want, now(), 0.15);
    }
  }

  function schedule() {
    const bpm = Math.min(132, 88 + (intensity - 1) * 6) + (boss ? 10 : 0);
    const dur = 60 / bpm / 4;
    while (nextT < now() + 0.12) {
      voice(step16, nextT, dur);
      nextT += dur; step16++;
    }
  }

  function mt(opts) { tone({ ...opts, bus: musicGain }); }
  function mn(opts) { noise({ ...opts, bus: musicGain }); }

  function voice(s, t, dur) {
    const beat = s % 16, bar = Math.floor(s / 16);
    const root = ROOTS[Math.floor(bar / 2) % 4] + (boss ? -1 : 0);
    // Heartbeat kick: lub-dub.
    if (beat === 0 || beat === 8) mt({ type: 'sine', f0: 110, f1: 38, t, d: 0.22, vol: 0.55, send: 0.05 });
    if (beat === 2 || beat === 10) mt({ type: 'sine', f0: 90, f1: 35, t, d: 0.16, vol: 0.32, send: 0.05 });
    // Pulsing bass, opening its filter as the threat rises.
    if (beat % 2 === 0) {
      const oct = beat % 4 === 2 ? 12 : 0;
      mt({ type: 'sawtooth', f0: mtof(root + oct), t, a: 0.004, d: dur * 1.6, vol: 0.12,
        filter: 260 + Math.min(1800, intensity * 160), q: 5, send: 0.05 });
    }
    // Pad chord every two bars.
    if (s % 32 === 0) {
      [0, 3, 7, 10].forEach((iv, i) => mt({ type: 'sawtooth', f0: mtof(root + 24 + iv), t, a: 1.2,
        d: dur * 30, vol: 0.035, filter: 900, detune: (i - 1.5) * 9, send: 0.7 }));
    }
    // Arpeggio once the immune system wakes up.
    if (intensity > 1.6 && beat % (intensity > 3 ? 1 : 2) === 0) {
      const n = SCALE[(s * 5 + bar) % SCALE.length];
      mt({ type: 'triangle', f0: mtof(root + 36 + n), t, d: dur * 0.9, vol: 0.05, send: 0.5 });
    }
    // Ticking hats later on.
    if (intensity > 2.5 && beat % 2 === 1) mn({ type: 'highpass', f0: 7000, t, d: 0.03, vol: 0.05, send: 0.1 });
    if (intensity > 4 && (beat === 4 || beat === 12)) mn({ type: 'bandpass', f0: 1800, t, d: 0.12, vol: 0.12, q: 0.8, send: 0.3 });
    // The boss brings a low tritone drone.
    if (boss && beat === 0 && bar % 2 === 0) {
      mt({ type: 'sawtooth', f0: mtof(root - 12), t, a: 0.3, d: dur * 28, vol: 0.08, filter: 400, q: 8, send: 0.5 });
      mt({ type: 'sawtooth', f0: mtof(root - 6), t, a: 0.3, d: dur * 28, vol: 0.06, filter: 400, q: 8, send: 0.5 });
    }
  }

  // ── volume ────────────────────────────────────────────────────────────────────────────────
  // Squared so the slider feels even to the ear.
  function musicLevel() { return musicOn ? musicVol * musicVol * MUSIC_MAX : 0; }
  function sfxLevel() { return sfxOn ? sfxVol * sfxVol * SFX_MAX : 0; }
  function apply() {
    if (!ac) return;
    musicBus.gain.setTargetAtTime(musicLevel(), now(), 0.05);
    sfxBus.gain.setTargetAtTime(sfxLevel(), now(), 0.05);
  }
  function configure({ music, sfx, musicMuted, sfxMuted }) {
    if (music !== undefined) musicVol = music;
    if (sfx !== undefined) sfxVol = sfx;
    if (musicMuted !== undefined) musicOn = !musicMuted;
    if (sfxMuted !== undefined) sfxOn = !sfxMuted;
    apply();
  }

  return {
    init, play, startMusic, stopMusic, setState, configure,
    get musicOn() { return musicOn; }, get sfxOn() { return sfxOn; },
  };
})();
