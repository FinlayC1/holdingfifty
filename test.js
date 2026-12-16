// Engine self-test. Run with: node test.js
const assert = require('assert');
require('./game/data.js'); require('./game/eras.js'); const Sim = require('./game/sim.js'); require('./game/events.js'); require('./game/towns.js'); require('./game/comms.js'); require('./game/wall.js');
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

test('nothing runs before it opened or after it closed', () => {
  for (const sc of Sim.SCN.filter(s => s.cfg.era)) { Sim.newGame(Sim.cfgOf(sc)); const y = M.E.yr, d = M.E.d, ids = M.u.map(u => u.id); assert.equal(new Set(ids).size, ids.length, sc.id + ' lists a unit twice');
    if (d > '2024-09-30') assert(!M.u.some(u => u.t == 17), 'coal after the last station closed: ' + sc.id); if (y < 2021) assert(!M.ic.some(c => /NSL|ElecLink|Viking|IFA2|Greenlink/.test(c.n)), sc.id + ' has cables not yet built'); if (y < 1991) assert(!M.u.some(u => [1, 6, 7, 11].includes(u.t)), 'modern plant in 1990');
      for (const u of M.u) if (S().u[u.i].p > 1 && +u.yr) assert(+u.yr <= y + 1.5, `${u.n} opened ${u.yr}, running in ${y}`); }
});

test('a historic shift survives saving, another game and loading', () => {
  Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == 'wc90'))); Sim.run(900); const j = Sim.save(), n = M.u.length, d = S().dem; calm(); assert.notEqual(M.u.length, n); Sim.load(j); assert.equal(M.u.length, n); assert(Math.abs(S().dem - d) < 1); Sim.run(300); sane('reloaded 1990');
});

test('voltage holds near its rating at every connected substation', () => {
  for (const id of ['winter', 'lowsun', 'wc90']) { Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == id))); Sim.run(1800); R.v.forEach((v, i) => { if (R.main[i]) assert(v > .9 && v < 1.1, `${GRID.nodes[i][1]} ${v} in ${id}`); }); }
});

test('towns: demand adds up and power is traced back to real sources', () => {
  for (const id of ['winter', 'aug19']) { Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == id))); Sim.run(120); let all = 0; assert(Sim.TW.length > 500);
    for (const q of Sim.TW) { const mw = Sim.town.mw(q.i), f = Sim.town.fc(q.i), use = Sim.town.uses(q.i).reduce((a, x) => a + x.mw, 0); assert(q.pop >= 18e3 || q.n == 'City of London', q.n); assert(mw > 1 && mw < 1500, `${q.n} ${mw}`); assert(f.length >= 48 && f.every(x => x[1] > 0), q.n + ' forecast'); assert(Math.abs(use - mw) < mw * .01, `${q.n} uses ${use} of ${mw}`); if (q.ni) continue; all += mw;
      const x = Sim.town.src(q.i, 5), t = Object.values(x.tp).reduce((a, b) => a + b, 0); assert(Math.abs(t - 1) < .02, `${q.n}: sources sum to ${t}`); for (const y of x.top) assert(y.n && y.v > 0 && y.v <= 1, q.n); }
    assert(all > S().dem * .4 && all < S().dem, `towns use ${all} of ${S().dem}`); }
  const f = Sim.TW[Sim.town.find('Formby')]; assert.equal(f.pop, 22890); assert(Sim.town.mw(f.i) > 5 && Sim.town.mw(f.i) < 30);
});

test('the wall draws real substations, joined the way the network is', () => {
  Sim.newGame(Sim.cfgOf(Sim.SCN[0])); const at = Object.fromEntries(WALL.n.map(n => [n[0], n])), ck = {}; GRID.ck.forEach(c => { const k = [GRID.nodes[c[0]][0], GRID.nodes[c[1]][0]].sort().join(); ck[k] = (ck[k] || 0) + 1; }); assert(WALL.n.length > 500);
  for (const [k, x, y] of WALL.n) assert(M.ni[k] != null && x >= 0 && x <= WALL.w && y >= 0 && y <= WALL.h, k); let n = 0;
  for (const [a, b, c, ...p] of WALL.r) { assert(at[a] && at[b], a + b); const k = [a, b].sort().join(); if (k != 'NEWX2,WIMB2') assert(ck[k] >= c, `${k}: ${c} drawn, ${ck[k]} real`); n += c; const near = (q, i) => Math.hypot(p[i] - at[q][1], p[i + 1] - at[q][2]) < 30; assert(near(a, 0) && near(b, p.length - 2), k + ' does not reach its ends'); }
  assert(n > 1050, n + ' circuits drawn'); for (const [, key] of WALL.b) assert(typeof key == 'number' ? M.hv[key] : M.ic.some(c => c.n == key), key);
});

test('dispatch messages follow the published field positions', () => {
  calm(); Sim.run(60); const i = M.u.findIndex(u => u.t == 1 && S().u[u.i].st == 2 && S().u[u.i].p > u.sel + 60); assert.equal(Sim.act('boa', i, M.u[i].sel), ''); const l = S().ed.at(-1).ln, f = (p, n) => l.slice(p - 1, p - 1 + n);
  assert.equal(f(1, 9).trim(), Sim.bmu(i)); assert(/^\d{10}$/.test(f(11, 10)), l); assert(/^\d\d-[A-Z]{3}-\d{4} \d\d:\d\d$/.test(f(22, 17)), l); assert.equal(f(40, 4), 'BOAI'); assert(/^\d{10}$/.test(f(45, 10)), l); assert.equal(f(56, 2), '04'); assert(/^[+-]\d{4}$/.test(f(59, 5)), l); assert(/^\d\d-[A-Z]{3}-\d{4} \d\d:\d\d$/.test(f(65, 17)), l); assert(l.endsWith('^'));
  assert.equal(S().ed.at(-1).st, 'RW'); Sim.run(10); assert.equal(S().ed.filter(e => e.i == i)[0].st, 'RU');
});

test('everyone answers everything you can ask, in three eras', () => {
  const bad = /undefined|NaN|null|\[object|Infinity/; let n = 0;
  for (const id of ['winter', 'aug19', 'wc90']) { Sim.newGame(Sim.cfgOf(Sim.SCN.find(s => s.id == id))); Sim.run(60); const C = Sim.contacts(); assert(C.length > 60); const seen = {}; // every kind of question, and every kind of station
    for (const c of C) { const key = c.k == 'gen' ? 'gen' + M.u[c.us[0]].t + (S().u[c.us[0]].st) : c.id; if (seen[key] > 1) continue; seen[key] = (seen[key] || 0) + 1; assert(c.n && Sim.who(c.id), c.id);
      for (const [k, label, v] of Sim.asks(c.id)) { if (['disc', 'vr', 'DCI'].includes(k)) continue; n++; Sim.ask(c.id, k, v ? v[1] : null); } Sim.hear(c.id, 'what is your status?'); Sim.run(5); }
    Sim.run(120); for (const k in S().cm) { assert(S().cm[k].some(m => !m.me), k + ' never answered'); for (const m of S().cm[k]) assert(!bad.test(m.x), k + ': ' + m.x); } sane('after asking, ' + id); }
  assert(n > 150, n + ' questions');
});

test('stations understand plain English and the command line', () => {
  calm({ auto: MAN }); Sim.run(60); const i = M.u.findIndex(u => u.t == 1 && S().u[u.i].st == 2 && S().u[u.i].p > u.sel + 80 && u.cap > 300), id = Sim.forUnit(i), to = Math.round(M.u[i].sel + 20); Sim.hear(id, `please go to ${to} MW`, i); assert.equal(Math.round(S().u[i].b), to); Sim.hear(id, 'return to your plan', i); assert.equal(S().u[i].b, null);
  const c = Sim.cmd(`BOA ${M.u[i].id} ${to}`); assert(/BOAI/.test(c), c); assert.equal(Math.round(S().u[i].b), to); for (const [l, want] of [['BOA NOPE 5', /REJECTED {2}I001/], ['FROB', /REJECTED {2}I003/], ['HELP', /BOA/], ['SOP', /margin/], ['N1', /%|secure/], ['TOWN Formby', /Formby, 22,890/], ['STAT DRAX4', /kV/], ['FIND drax', /DRAX/], ['TARGET 50.05', /50\.050/], ['TRADE IFA 200', /IFA|REJECTED/], ['EMN', /ELECTRICITY MARGIN NOTICE/], ['CKT HARK4 HUTT4 1 OUT', /open|REJECTED/], ['MSG met: any storms?', /Met Office/]]) assert(want.test(Sim.cmd(l)), l + ': ' + Sim.cmd(l));
});
