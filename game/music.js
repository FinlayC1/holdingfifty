/* Background music, made up note by note while you play, so there is nothing to download.
   Quiet shifts get slow, warm lo-fi: electric piano, brushed drums, a bit of crackle. As trouble builds the same tune tightens: the beat picks up, a pulse comes in underneath, the chords turn minor. One clock drives both, so it never stops and starts. No DOM. */
(function () {
'use strict';
const { max, min, exp, sin, PI } = Math, hz = m => 440 * 2 ** ((m - 69) / 12), ramp = (x, a, b) => { const u = max(0, min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); }, mix = (a, b, u) => a + (b - a) * u;
/* [bass, four notes of the chord]. The calm ones wander round C and A minor, the tense ones sit on D minor. Both know D minor, which is where they meet */
const CALM = [[[38, 53, 57, 60, 64], [43, 53, 57, 59, 64], [36, 52, 55, 59, 62], [45, 55, 59, 60, 64]], [[41, 52, 55, 57, 60], [40, 50, 55, 59, 62], [38, 53, 57, 60, 64], [45, 55, 58, 61, 64]]], HARD = [[38, 50, 53, 57, 62], [34, 50, 53, 58, 62], [31, 50, 55, 58, 62], [33, 49, 52, 57, 61]], TUNE = [69, 72, 74, 76, 79, 81, 84];
const ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 3, 1, 2, 3, 1, 2];
function make(ac, out) {
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; }, filt = (type, f, to, q = .7) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4; comp.attack.value = .006; comp.release.value = .22; const master = gain(0, out); comp.connect(master);
  const tape = filt('lowpass', 2400, comp), soft = gain(1, tape), hard = gain(1, comp), drum = gain(1, comp);
  const echo = ac.createDelay(1.5), back = gain(.34, echo); echo.delayTime.value = .6; echo.connect(back); const wet = gain(.3, soft); echo.connect(wet); const send = gain(1, echo);
  /* the slow wobble of a worn tape */
  const wob = ac.createGain(), lfo = ac.createOscillator(); lfo.frequency.value = .45; wob.gain.value = 7; lfo.connect(wob); lfo.start();
  const N = ac.sampleRate, noise = ac.createBuffer(1, N, N), nd = noise.getChannelData(0); for (let i = 0; i < N; i++) nd[i] = rnd() * 2 - 1;
  const crk = ac.createBuffer(1, N * 5, N), cd = crk.getChannelData(0); for (let i = 0; i < cd.length; i++) cd[i] = (rnd() * 2 - 1) * .012; for (let k = 0; k < 46; k++) { const a = (rnd() * (cd.length - 400)) | 0, v = .1 + .5 * rnd() ** 4; for (let j = 0; j < 160; j++) cd[a + j] += (rnd() * 2 - 1) * v * exp(-j / 22); } const vinyl = ac.createBufferSource(), air = gain(0, filt('bandpass', 2300, comp, .4)); vinyl.buffer = crk; vinyl.loop = true; vinyl.connect(air); vinyl.start();
  const osc = (type, f, t, d, to, det = 0, w = 0) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; if (w) { wob.connect(o.detune); o.onended = () => wob.disconnect(o.detune); } o.connect(to); o.start(t); o.stop(t + d + .05); return o; };
  const env = (t, a, d, v, to) => { const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(v * .001, t + max(d, a + .02)); g.connect(to); return g; };
  const hiss = (t, d, v, type, f, to = drum, q = .8) => { const s = ac.createBufferSource(); s.buffer = noise; s.connect(filt(type, f, env(t, .002, d, v, to), q)); s.start(t, rnd() * .6); s.stop(t + d + .03); };
  const piano = (t, m, d, v) => { const g = env(t, .012, d, v, soft); osc('sine', hz(m), t, d, g, 0, 1); osc('triangle', hz(m), t, d, env(t, .01, d * .6, v * .35, soft), 4, 1); osc('sine', hz(m + 12) * 2, t, .25, env(t, .003, .22, v * .16, soft)); };
  const bell = (t, m, v) => { const g = env(t, .006, 1.4, v, soft); g.connect(send); osc('sine', hz(m), t, 1.4, g, 0, 1); osc('sine', hz(m) * 3, t, .3, env(t, .003, .26, v * .13, soft)); };
  const kick = (t, v, h) => { const g = env(t, .003, mix(.26, .2, h), v, drum), o = osc('sine', 50, t, .3, g); o.frequency.setValueAtTime(mix(105, 165, h), t); o.frequency.exponentialRampToValueAtTime(mix(44, 48, h), t + .09); if (h > .4) hiss(t, .012, v * .25 * h, 'highpass', 2500); };
  const snare = (t, v, h) => { hiss(t, mix(.14, .18, h), v, 'bandpass', mix(1500, 2100, h)); osc('triangle', mix(185, 205, h), t, .1, env(t, .002, .09, v * .5, drum)); };
  let n = 0, C = CALM[0][0], tense = 0, tone = 2, form = 0;
  /* one sixteenth note, at time t, with trouble at T from 0 to 1. Says how long it lasts */
  const step = (t, T) => { const s = n % 16, bar = (n / 16) | 0, d = 60 / mix(74, 102, ramp(T, .1, 1)) / 4, cool = 1 - ramp(T, .3, .72), hot = ramp(T, .22, .75), red = ramp(T, .6, .95), at = t + (s % 2 ? d * .22 * (1 - hot) : 0) + rnd() * .006 * cool;
    if (!s) { /* chords only turn at the bar, and only change sides there */ tense = tense ? T > .34 : T > .46; form = ((bar / 8) | 0) % 4; C = tense ? HARD[((bar / (T > .8 ? 1 : 2)) | 0) % 4] : CALM[((bar / 4) | 0) % 2][bar % 4]; tape.frequency.setTargetAtTime(mix(2400, 4200, hot), t, .6); air.gain.setTargetAtTime(.5 * cool, t, 1.2); hard.gain.setTargetAtTime(mix(.7, 1, red), t, .3); echo.delayTime.setTargetAtTime(d * 3, t, .5); }
    const [b, ...K] = C, rest = !tense && form == 3 && bar % 8 < 4; /* now and then the drums drop out for a few bars */
    /* warm side */
    if (cool > .03) { if (!s || s == 10 && bar % 2) K.forEach((m, i) => piano(at + i * .018, m, s ? d * 5 : d * 13, (s ? .05 : .085) * cool * (tense ? .7 : 1))); if (!rest && (!s || s == 10 || s == 7 && bar % 4 == 3)) osc('triangle', hz(b + (s == 7 ? 7 : 0)), at, d * 5, env(at, .012, d * (s ? 4 : 7), .2 * cool, soft));
      if (!tense && form % 2 == 1 | form == 2 && [0, 3, 6, 8, 11, 14].includes(s) && rnd() < .34) { tone = max(0, min(TUNE.length - 1, tone + ((rnd() * 5) | 0) - 2)); bell(at, TUNE[tone], (.035 + .03 * rnd()) * cool); } }
    /* the beat belongs to both */
    const kv = max(rest ? 0 : [.42, 0, 0, 0, 0, 0, 0, .16, 0, 0, .34, 0, 0, 0, 0, 0][s] * (1 - hot * .6), (s % 4 ? s == 14 ? .4 * red : 0 : .5) * hot); if (kv > .03) kick(at, kv, hot); const sv = s == 4 || s == 12 ? rest ? 0 : mix(.11, .24, hot) : s == 15 && red > .5 ? .07 : 0; if (sv) snare(at, sv, hot); const hv = rest ? 0 : s % 2 ? .05 * hot : mix(s % 4 ? .035 : .018, .06, hot) * mix(.6 + .4 * rnd(), 1, hot); if (hv > .004) hiss(at, s == 14 ? .09 : .035, hv, 'highpass', 7200);
    /* sharp side */
    if (hot > .02) { if (s % 2 == 0) { const f = filt('lowpass', mix(170, 620, hot) * (s % 4 ? .8 : 1.25), env(at, .004, d * 1.7, .2 * hot, hard), 3); osc('sawtooth', hz(b + (s == 14 ? 12 : 0)), at, d * 1.8, f); osc('sawtooth', hz(b), at, d * 1.8, f, 9); }
      if (!s) for (const [m, q] of [[b + 12, 1], [b + 19, .8], [K[1] + 12, .5], [b + 13, red > .5 && bar % 4 == 3 ? .45 : 0]]) if (q) { const g = ac.createGain(), v = .035 * hot * q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * 5); g.gain.setValueAtTime(v, t + d * 12); g.gain.linearRampToValueAtTime(0, t + d * 17); g.connect(hard); const f = filt('lowpass', mix(500, 1900, hot), g); osc('sawtooth', hz(m), t, d * 17, f, -8); osc('sawtooth', hz(m), t, d * 17, f, 8); } }
    const ar = ramp(T, .42, .8); if (ar > .03) osc('square', hz(K[ARP[s] % 4] + 12), at, d, filt('lowpass', mix(700, 2600, ar), env(at, .004, d * 1.1, .04 * ar * (s % 4 ? .7 : 1), hard), 2));
    n++; return d; };
  return { step, master, now: () => ({ n, tense }) }; }
let E = null, next = 0, T = 0, want = 0, vol = 0, was = 0;
const run = () => { const ac = E.ac, t = ac.currentTime, dt = min(1, t - was); was = t; /* up quickly, down slowly */ T += (want - T) * (1 - exp(-dt / (want > T ? 1.6 : 9))); E.master.gain.setTargetAtTime(vol, t, vol ? .5 : .25); if (ac.state != 'running' || vol < .001 && E.master.gain.value < .002) { next = 0; return; } if (next < t) next = t + .08; while (next < t + .7) next += E.step(next, T); };
/* go(audio context, how loud 0 to 1, how much trouble 0 to 1): call it as often as you like */
globalThis.Music = { make, go(ac, v, w) { vol = v > 0 ? v ** 1.2 : 0; want = max(0, min(1, w || 0)); if (!E) { if (!vol || !ac) return; E = make(ac, ac.destination); E.ac = ac; was = ac.currentTime; setInterval(run, 110); } }, get T() { return T; } };
})();
