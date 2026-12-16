// Engine self-test. Run with: node test.js
const assert = require('assert');
require('./game/data.js'); require('./game/eras.js'); const Sim = require('./game/sim.js'); require('./game/events.js'); require('./game/towns.js'); require('./game/comms.js');
const { M, R, A } = Sim, S = () => Sim.S, MAN = { energy: 0, network: 0, voltage: 0, strategy: 0, response: 0, restore: 0 };
const test = (n, f) => { const t = Date.now(); f(); console.log(`ok  ${n}  (${Date.now() - t} ms)`); };
const sane = w => { for (const [k, v] of Object.entries({ f: S().f, dem: S().dem, mech: R.mech, E: R.E, price: S().price })) assert(Number.isFinite(v), `${w}: ${k} is ${v}`); for (const x of R.fl) assert(Number.isFinite(x), w + ': flow is not a number'); for (const z of S().z) assert(Number.isFinite(z.v), w + ': voltage is not a number'); };
const calm = (o = {}) => Sim.newGame({ t: Sim.utc(2026, 10, 14, 10), seed: 5, hours: 26, rate: 0, ev: [], ...o });

test('every power source sits on the map and on the network', () => {
  assert(M.u.length + M.s.length > 3900); for (const u of M.u) assert(u.cap > 0 && M.nz[u.nd] != null, u.n);
  for (const q of [...GRID.units, ...GRID.sites]) assert(q.some(v => typeof v == 'string'), 'unnamed source');
});

test('load flow: what enters each substation leaves it', () => {
  calm(); Sim.run(60); Sim.flows(1); const net = Float64Array.from(R.inj);
  for (let i = 0; i < M.C; i++) if (!S().ck[i]) { net[M.a[i]] -= R.fl[i]; net[M.b[i]] += R.fl[i]; }
  const worst = net.reduce((a, v, n) => R.main[n] ? Math.max(a, Math.abs(v)) : a, 0); assert(worst < 2, `worst mismatch ${worst.toFixed(2)} MW`);
});

test('a quiet day on full auto holds 50 Hz', () => {
  calm(); Sim.run(86400); sane('24 h'); const s = S().st; assert(s.f50 / s.n > .995, 'time in limits ' + s.f50 / s.n); assert.equal(s.lfdd, 0); assert(s.ens < 1);
});

test('losing a nuclear-sized unit dips frequency without cutting homes', () => {
  calm(); Sim.run(1800); const i = M.u.map((u, i) => i).filter(i => S().u[i].st == 2).sort((a, b) => S().u[b].p - S().u[a].p)[0], p = S().u[i].p;
  Sim.trip(i, 600); Sim.run(30); const low = S().st.fmin; assert(low < 49.95 && low > 49.2, `${p} MW lost, nadir ${low}`); Sim.run(1800); assert(Math.abs(S().f - 50) < .2, 'recovered to ' + S().f); assert.equal(S().st.lfdd, 0);
});

test('same seed, same shift, whatever was played before', () => {
  const go = () => { Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == 'winter'))); Sim.run(3600); return [S().f, S().dem, R.mech, S().st.boa].join(); };
  const a = go(); Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == 'chaos'))); Sim.run(600); assert.equal(go(), a);
});

test('saving and loading carries on from the same place', () => {
  calm(); Sim.run(3600); const j = Sim.save(); Sim.run(600); const d = S().dem, f = S().f; Sim.load(j); Sim.run(600); assert(Math.abs(S().dem - d) < 400 && Math.abs(S().f - f) < .12, `${S().dem} v ${d}, ${S().f} v ${f}`);
});

test('blackout restores from stations that can start themselves', () => {
  calm({ hours: 72 }); Sim.run(600); Sim.collapse('test'); assert(S().black); assert.equal(Sim.liveShare(), 0); Sim.run(30 * 3600); sane('restoration'); assert(Sim.liveShare() > .5, 'restored ' + Sim.liveShare());
});

test('every scenario starts, runs and takes the coach\'s advice', () => {
  for (const sc of Sim.SCN) { const c = Sim.cfgOf(sc); c.auto = MAN; Sim.newGame(c); for (let k = 0; k < 40; k++) { Sim.run(60); for (const a of Sim.advice()) if (a.btn) Sim.act(...a.a); for (const m of S().msg) if (m.done == null) Sim.choose(m.id, k % m.ch.length); } sane(sc.id); const r = Sim.report(); assert(r.score >= 0 && r.score <= 100 && r.grade, sc.id); }
});

const OWN = { resLoss: [['DC', 50]], target: [[50.05]], disc: [[5]], volt: [[1]], maybe: [[1, 'fine', 'none']], hvdc: [[0, 300], [1, -200]], fuel: [[[1], 200], [[6, 7], -200]], resp: [['DC', 900], ['MFR', 300]], notice: [['EMN'], ['NRAPM']], restore: [['all', 5]], auto: [['energy'], ['energy']] }; // actions that take names, not numbers
test('every action and phone call works', () => {
  assert(Sim.CALLS.length > 15); for (let seed = 1; seed < 4; seed++) { calm({ seed }); Sim.run(300); for (const k of Sim.CALLS) Sim.EV.phone(k); for (const m of S().msg) if (m.done == null) Sim.choose(m.id, seed % m.ch.length);
    for (const k of Object.keys(A)) for (const a of OWN[k] || [[0, 100], [3, -200], [5, 1]]) Sim.act(k, ...a); Sim.run(600); sane('actions, seed ' + seed); Sim.report(); }
});

test('every frequency readout shows three decimals', () => {
  calm(); Sim.run(60); assert(/Range \d+\.\d{3}–\d+\.\d{3}/.test(Sim.report().P[0][3])); Sim.act('target', 50.05); assert(S().log.some(l => l.txt.includes('50.050 Hz')));
});

test('9 August 2019: the real holding loses the first stage, a modern one does not', () => {
  const go = rs => { const c = Sim.cfgOf(Sim.SCN.find(s => s.id == 'aug19')); c.auto = { response: 0 }; if (rs) c.rs = rs; Sim.newGame(c); const E0 = R.E; while (S().t < c.t + 1.45 * 3600) Sim.step(); return [S().st.fmin, S().st.lfdd, E0]; };
  const [lo, n, inertia] = go(); assert(lo > 48.7 && lo < 48.9 && n == 1, `nadir ${lo}, ${n} stages`); assert(Math.abs(inertia / 1e3 - 210) < 35, 'inertia ' + inertia);
  const [lo2, n2] = go({ DC: { lo: 1400, hi: 1200 }, DM: { lo: 450, hi: 450 }, DR: { lo: 480, hi: 480 }, MFR: { lo: 350, hi: 350 } }); assert(n2 == 0 && lo2 > 49.1, `modern nadir ${lo2}`);
});

test('historic grids open with the mix that was really metered', () => {
  for (const sc of Sim.SCN.filter(s => s.cfg.era)) { const c = Sim.cfgOf(sc); c.auto = {}; Sim.newGame(c); const F = M.E.fuel, f = R.fuel, chk = (n, a, b, tol) => assert(Math.abs(a - b) <= Math.max(tol, b * .08), `${sc.id} ${n}: ${Math.round(a)} v ${b}`);
    chk('nuclear', f[0] || 0, F.NUCLEAR, 300); chk('gas', f[1] || 0, F.CCGT || 0, 700); chk('coal', f[17] || 0, F.COAL || 0, 300); chk('wind', (f[6] || 0) + (f[7] || 0), F.WIND || 0, 200); chk('demand', R.ndem, Sim.eAt(M.E.nd, S().t), 600);
    for (const u of M.u) assert(!/Dogger Bank|Sofia/.test(u.n) || M.E.yr > 2023, u.n + ' in ' + sc.id); sane(sc.id); }
});
