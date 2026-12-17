// Engine self-test. Run with: node test.js
const assert = require('assert');
require('./game/data.js'); require('./game/eras.js'); const Sim = require('./game/sim.js'); require('./game/abroad.js'); require('./game/events.js'); require('./game/towns.js'); require('./game/comms.js'); require('./game/demand.js'); require('./game/strength.js'); require('./game/localdata.js'); require('./game/local.js'); require('./game/wall.js');
require('./game/people.js'); require('./game/names.js'); require('./game/talk.js'); require('./game/grasp.js'); require('./game/phone.js'); require('./game/answers.js'); require('./game/chatter.js'); require('./game/sense.js'); require('./game/orders.js'); require('./game/links.js'); require('./game/dispatch.js'); require('./game/guide.js'); require('./game/facts.js'); require('./game/ask.js'); require('./game/know.js'); require('./game/deep.js'); require('./game/jobs.js'); require('./game/career.js'); const X = Sim.Phone; X.me = 'Sam';
const { M, R, A } = Sim, S = () => Sim.S, MAN = { energy: 0, network: 0, voltage: 0, strategy: 0, response: 0, restore: 0 };
const later = []; const test = (n, f) => { const t = Date.now(), r = f(), ok = () => console.log(`ok  ${n}  (${Date.now() - t} ms)`); if (r?.then) later.push(r.then(ok)); else ok(); };
const sane = w => { for (const [k, v] of Object.entries({ f: S().f, dem: S().dem, mech: R.mech, E: R.E, price: S().price })) assert(Number.isFinite(v), `${w}: ${k} is ${v}`); for (const x of R.fl) assert(Number.isFinite(x), w + ': flow is not a number'); for (const z of S().z) assert(Number.isFinite(z.v), w + ': voltage is not a number'); };
const lit = f => { const i = M.u.findIndex(u => f(u) && !u.stat && S().u[u.i].st != 3); Object.assign(S().u[i], { st: 2, p: M.u[i].cap * .9, b: null, ton: -1e9, tof: -1e9 }); return i; }; // a unit that is certainly running, whatever the weather did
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

test('every button command has one meaning, and every button has a command', () => {
  const fs = require('fs'), own = {}, src = fs.readdirSync('game').filter(f => f.endsWith('.js') && f != 'data.js').map(f => [f, fs.readFileSync('game/' + f, 'utf8')]);
  for (const [f, s] of src) for (const m of s.matchAll(/Object\.assign\(U, \{|const U = \{/g)) { // read the names at the top level of each list of commands
    let i = m.index + m[0].length, d = 1, q = '', from = i; const end = () => { const k = s.slice(from, i).replace(/\/\*[^]*?\*\//g, '').trim().match(/^[\w$]+/)?.[0]; if (k) { assert(!own[k], `${k} is in both ${own[k]} and ${f}`); own[k] = f; } from = i + 1; };
    for (; d; i++) { const c = s[i]; if (q) { if (c == '\\') i++; else if (c == q) q = ''; } else if ('\'"`'.includes(c)) q = c; else if ('({['.includes(c)) d++; else if (')}]'.includes(c)) { if (!--d) end(); } else if (c == ',' && d == 1) end(); }
  }
  for (const [f, s] of src) for (const m of s.matchAll(/\bU\.(\w+) = /g)) { assert(!own[m[1]], `${m[1]} is set twice`); own[m[1]] = f; }
  for (const [f, s] of src) for (const m of s.matchAll(/\bub\([^\n]*?\['(\w+)'/g)) assert(own[m[1]], `${f} has a button for ${m[1]}, which does nothing`);
  assert(Object.keys(own).length > 50 && own.stay);
});

test('staying on after a shift keeps the grid going', () => {
  const c = Sim.cfgOf(Sim.SCN.find(s => s.id == 'winter')); c.auto = {}; Sim.newGame(c); Sim.run(1e6); const t = S().t; assert.equal(t, S().tend); Sim.run(60); assert.equal(S().t, t, 'the clock stops at the end');
  S().tend += 12 * 3600; Sim.run(1e6); assert.equal(S().t, t + 12 * 3600); sane('twelve hours more'); assert.equal(S().st.lfdd, 0);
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
  for (const [a, b, c, ...p] of WALL.r) { assert(at[a] && at[b], a + b); const k = [a, b].sort().join(); if (k != 'NEWX2,WIMB2') assert(ck[k] >= c, `${k}: ${c} drawn, ${ck[k]} real`); n += c; }
  assert(n > 1050, n + ' circuits drawn'); for (const [, key] of WALL.b) assert(key == -1 || typeof key == 'number' ? key == -1 || M.hv[key] : M.ic.some(c => c.n == key), key);
});

test('the wall drawing is clean: nothing overlaps, every line lands on its substation, every mark sits on a line', () => {
  const N = Object.fromEntries(WALL.n.map(n => [n[0], n])), open = k => 'toeqOQ'.includes(N[k][3]), L = WALL.r.map(([a, b, , ...p]) => ({ a, b, p: Array.from({ length: p.length / 2 }, (_, i) => [p[2 * i], p[2 * i + 1]]) })), tee = (x, y) => WALL.j.some(q => Math.hypot(q[0] - x, q[1] - y) < .3), bad = [];
  const boxes = k => [N[k].slice(1, 3).concat(N[k][4], N[k][5]), ...WALL.e.filter(e => e[0] == k).map(e => e.slice(1, 5))], on = (p, k) => boxes(k).some(([x, y, w, h]) => Math.abs(p[0] - x) <= w / 2 + .5 && Math.abs(p[1] - y) <= h / 2 + .5); for (const l of L) for (const [k, p] of [[l.a, l.p[0]], [l.b, l.p.at(-1)]]) if (!open(k) && !tee(...p) && k != 'SPIT1' && !on(p, k)) bad.push(l.a + '-' + l.b + ' misses ' + k);
  const S1 = L.flatMap((l, i) => l.p.slice(1).map((q, j) => [l.p[j], q, i])); for (let i = 0; i < S1.length; i++) for (let j = 0; j < i; j++) { const [a, b, p] = S1[i], [c, d, q] = S1[j]; if (p == q) continue; for (const x of [0, 1]) { const y = 1 - x; if (Math.abs(a[y] - b[y]) < .2 && Math.abs(c[y] - d[y]) < .2 && Math.abs(a[y] - c[y]) < 1.5 && Math.min(Math.max(a[x], b[x]), Math.max(c[x], d[x])) - Math.max(Math.min(a[x], b[x]), Math.min(c[x], d[x])) > 4) bad.push(L[p].a + '-' + L[p].b + ' on ' + L[q].a + '-' + L[q].b); } }
  for (const l of L) for (let j = 1; j < l.p.length; j++) for (const n of WALL.n) { if (open(n[0]) || n[0] == l.a || n[0] == l.b) continue; const [a, b] = [l.p[j - 1], l.p[j]], W = n[4] / 2 - .8, H = n[5] / 2 - .8; if (Math.max(a[0], b[0]) > n[1] - W && Math.min(a[0], b[0]) < n[1] + W && Math.max(a[1], b[1]) > n[2] - H && Math.min(a[1], b[1]) < n[2] + H) bad.push(l.a + '-' + l.b + ' through ' + n[0]); }
  for (const [k, x, y] of WALL.m) if (!S1.some(([a, b]) => x > Math.min(a[0], b[0]) - .8 && x < Math.max(a[0], b[0]) + .8 && y > Math.min(a[1], b[1]) - .8 && y < Math.max(a[1], b[1]) + .8)) bad.push('mark off its line at ' + k); assert.deepEqual([...new Set(bad)], []);
});

test('substations run split, and boosters and couplers move real power', () => {
  calm(); Sim.run(60); const s = S(), on = () => Object.keys(s.sp).filter(q => s.sp[q].on); assert(on().length > 12, 'normal running arrangement'); const net = () => { const b = Float64Array.from(R.inj); for (let i = 0; i < M.C; i++) if (!s.ck[i]) b[M.a[i]] -= R.fl[i], b[M.b[i]] += R.fl[i]; return b.reduce((a, v, n) => R.main[n] ? Math.max(a, Math.abs(v)) : a, 0); };
  const q = on().find(q => !(s.sp[q].y > s.t)); for (let k = 0; k < 6; k++) Sim.flows(1); const f0 = Float64Array.from(R.fl); assert.equal(Sim.act('split', q, 0), ''); assert(R.fl.some((v, i) => Math.abs(v - f0[i]) > 5), 'coupling changes flows'); assert(net() < 3, 'power still balances'); assert.equal(Sim.act('split', q, 1), ''); for (let k = 0; k < 4; k++) Sim.flows(1); const off = Math.max(...R.fl.map((v, i) => Math.abs(v - f0[i]))); assert(off < 12, 'and back, within ' + off);
  const n = M.ni[q]; s.sp[q].on = 0; const k1 = Sim.faultLevel(n); s.sp[q].on = 1; assert(Sim.faultLevel(n) < k1 && k1 > 5 && k1 < 110, 'splitting cuts fault infeed, ' + k1); const i = +Object.keys(M.qb).find(i => !s.ck[i] && GRID.nodes[M.qb[i].at][0] == 'PEWO4'), a = R.fl[i] * M.qb[i].s; assert.equal(Sim.act('qb', i, 30), ''); Sim.run(150); Sim.flows(1); assert(R.fl[i] * M.qb[i].s > a + 60, 'a higher tap pulls more through'); assert(net() < 3);
});

test('dispatch messages follow the published field positions', () => {
  calm(); Sim.run(60); const i = lit(u => u.t == 1); assert.equal(Sim.act('boa', i, M.u[i].sel), ''); const l = S().ed.at(-1).ln, f = (p, n) => l.slice(p - 1, p - 1 + n);
  assert.equal(f(1, 9).trim(), Sim.bmu(i)); assert(/^\d{10}$/.test(f(11, 10)), l); assert(/^\d\d-[A-Z]{3}-\d{4} \d\d:\d\d$/.test(f(22, 17)), l); assert.equal(f(40, 4), 'BOAI'); assert(/^\d{10}$/.test(f(45, 10)), l); assert.equal(f(56, 2), '04'); assert(/^[+-]\d{4}$/.test(f(59, 5)), l); assert(/^\d\d-[A-Z]{3}-\d{4} \d\d:\d\d$/.test(f(65, 17)), l); assert(l.endsWith('^'));
  assert.equal(S().ed.at(-1).st, 'RW'); Sim.run(130); assert.equal(S().ed.filter(e => e.i == i)[0].st, 'RU');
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
  calm({ auto: MAN }); Sim.run(60); const i = lit(u => u.t == 1 && u.cap > 300), id = Sim.forUnit(i), to = Math.round(M.u[i].sel + 20); Sim.hear(id, `please go to ${to} MW`, i); assert.equal(Math.round(S().u[i].b), to); Sim.hear(id, 'return to your plan', i); assert.equal(S().u[i].b, null);
  const c = Sim.cmd(`BOA ${M.u[i].id} ${to}`); assert(/BOAI/.test(c), c); assert.equal(Math.round(S().u[i].b), to); for (const [l, want] of [['BOA NOPE 5', /REJECTED {2}I001/], ['FROB', /REJECTED {2}I003/], ['HELP', /BOA/], ['SOP', /margin/], ['N1', /%|secure/], ['TOWN Formby', /Formby, 22,890/], ['STAT DRAX4', /kV/], ['FIND drax', /DRAX/], ['TARGET 50.05', /50\.050/], ['TRADE IFA 200', /IFA|REJECTED/], ['EMN', /ELECTRICITY MARGIN NOTICE/], ['CKT HARK4 HUTT4 1 OUT', /open|REJECTED/], ['MSG met: any storms?', /Met Office/]]) assert(want.test(Sim.cmd(l)), l + ': ' + Sim.cmd(l));
});

/* ---------- the telephone ---------- */
const desk = (id = 'winter', o = {}) => { const c = Sim.cfgOf(Sim.SCN.find(s => s.id == id)); c.auto = { energy: 0 }; c.rate = 0; Object.assign(c, o); Sim.newGame(c); S().hand = 1; if (!S().black) Sim.plan(); Sim.run(5); X.st(); }, talk = (s = 1) => { for (let i = 0; i < s * 5; i++) { X.tick(.2); if (i % 5 == 4) Sim.run(1); } }, who = n => Sim.contacts().find(c => c.n.startsWith(n)).id;
const ring = (id, o) => { for (let k = 0; k < 6; k++) { const c = X.dial(id, { emg: 1, ...o }); for (let q = 0; q < 22 && c.st == "ring"; q++) talk(1); if (c.st == 'talk') { talk(2); return c; } } assert.fail(id + ' did not answer'); }, tell = (c, t, w = 5) => { X.say(c.n, t); talk(w); return c.tr.filter(q => q[0] == 0).at(-1)?.[1] || ''; }, clear = () => { for (const m of S().msg) m.done ??= 0; for (const l of [...S().ph.L]) X.hang(l.n, 1); S().ph.cb = null; };

test('no telephone number in the game can belong to anybody', () => {
  const OFCOM = [/^011[3-8] 496 0\d{3}$/, /^01[2-6]1 496 0\d{3}$/, /^020 7946 0\d{3}$/, /^0191 498 0\d{3}$/, /^029 2018 0\d{3}$/, /^01632 960\d{3}$/, /^07700 900\d{3}$/, /^03069 990\d{3}$/];
  for (const id of ['winter', 'wc90', 'aug19']) { desk(id); const D = X.directory(); assert(D.length > 60); assert.equal(new Set(D.map(d => d.num)).size, D.length, 'a number is used twice'); for (const d of D) assert(/^2\d\d$/.test(d.num) || OFCOM.some(r => r.test(d.num)), d.n + ' ' + d.num); }
  desk(); for (const k of Sim.CALLS) Sim.EV.phone(k); talk(2); for (const w of Object.values(S().ph.who)) assert(OFCOM.some(r => r.test(w.num)), w.n + ' ' + w.num);
});

test('plain speech is understood: numbers, units and times', () => {
  desk(); const T = [['unit 2 to four fifty please', { mw: 450, un: '2' }], ['take it up by two hundred', { mw: 200 }], ['units one and two to 400 mw until 17:30', { mw: 400, un: '1,2', until: '17:30' }], ['drop 150 from half past four', { mw: 150, at: '16:30' }], ['half a gig', { mw: 500 }], ['unit 1, four five zero', { mw: 450, un: '1' }], ['come down to one thousand two hundred at 1630', { mw: 1200, at: '16:30' }], ['one point two gigawatts', { mw: 1200 }], ['make it £85', { px: 85 }], ['a hundred and ten more', { mw: 110 }], ['we need 120 off you by half five', { mw: 120, at: '17:30' }]];
  for (const [t, w] of T) { const p = X.parse(t); for (const k in w) assert.equal(k == 'un' ? p.un.join() : k == 'at' || k == 'until' ? Sim.hhmm(p[k]) : p[k], w[k], `${t}: ${k}`); }
});

test('a hundred ways of putting it are understood', () => {
  desk('first'); const H = v => v == null ? null : Sim.hhmm(v), link = n => M.ic.findIndex(c => c.n == n), C = [
    ['Can you bring the Eleclink down to 650 by 0800 BST', { mw: 650, md: 'to', dr: -1, lk: ['ElecLink'], at: '08:00' }], ['Reduce eleclink by 200 by 8 AM BST', { mw: 200, md: 'by', dr: -1, lk: ['ElecLink'], at: '08:00' }], ['Can we reduce our export to 0 by 1730', { mw: 0, md: 'to', sp: 'zero', at: '17:30' }], ['Give me 120MW more please', { mw: 120, md: 'by', dr: 1 }], ['bring ifa 2 up to 900 from half eight until ten', { mw: 900, md: 'to', lk: ['IFA2'], at: '08:30', until: '10:00' }], ['I need another 300 off you', { mw: 300, dr: 1 }], ['drop to 400', { mw: 400, md: 'to' }], ['drop 400', { mw: 400, md: 'by', dr: -1 }],
    ['take unit 2 down to 300 please', { mw: 300, md: 'to', un: ['2'] }], ['can units 1 and 3 go to 450 each', { mw: 450, un: ['1', '3'], ea: true }], ['set eleclnik to 500 mw at 9am', { mw: 500, md: 'to', lk: ['ElecLink'], at: '09:00' }], ['redcue unit 5 by 50', { mw: 50, md: 'by', dr: -1, un: ['5'] }], ['give me two fifty more', { mw: 250, dr: 1 }], ['I want 200 down by 0930', { mw: 200, dr: -1, at: '09:30' }], ['go to six fifty', { mw: 650, md: 'to' }], ['hold at 500 until 1200', { mw: 500, md: 'to', until: '12:00' }], ['sell me 400 megawatts from 9 to 11', { mw: 400, at: '09:00', until: '11:00' }], ['export 300 on britned', { mw: 300, sg: -1, lk: ['BritNed'] }],
    ['float the link', { sp: 'zero' }], ['reverse ewic', { sp: 'rev', lk: ['EWIC'] }], ['full import on IFA', { sp: 'full', sg: 1 }], ['cut ifa by half', { sp: 'half' }], ['500 in ten minutes', { mw: 500, at: '07:10' }], ['1.2 gig by midday', { mw: 1200, at: '12:00' }], ['come down a hundred and fifty', { mw: 150, dr: -1 }], ['minus 200', { mw: 200, dr: -1 }], ['+150', { mw: 150, dr: 1 }], ['knock 80 off', { mw: 80, dr: -1 }], ['no more than 300', { mw: 300, cap: true }], ['can you get to 700 within five minutes', { mw: 700, md: 'to', at: '07:05' }], ['send us 200 more from 14:00 for three hours', { mw: 200, dr: 1, at: '14:00', for: 10800 }],
    ['ramp up to 1400 by quarter past nine', { mw: 1400, md: 'to', at: '09:15' }], ['put 600 on by SP 17', { mw: 600, at: '08:00' }], ['take 20% off', { pc: 20, dr: -1 }], ['wind down to four hundred', { mw: 400, md: 'to' }], ['make it 450 instead', { mw: 450, md: 'to' }], ['between 300 and 400 please', { mw: 350 }], ['could you do 900 from 0800 hours to 1000 hours', { mw: 900, at: '08:00', until: '10:00' }], ['lose 60', { mw: 60, dr: -1 }], ['target 405 kv', { mw: null, kv: 405 }], ['650 by 8', { mw: 650, at: '08:00' }], ['make it three hours', { mw: null, for: 10800 }], ['can you be at 300 for the evening peak', { mw: 300, at: '17:30' }], ['Stop exporting to us at 1900', { sp: 'zero', at: '19:00' }], ['increase our import by 300 from 9', { mw: 300, dr: 1, sg: 1, at: '09:00' }], ['back to schedule please', { sp: 'plan' }], ['run from 2pm for an hour and a half at 300 MW', { mw: 300, at: '14:00', for: 5400 }], ['units 1 to 4 to 30', { mw: 30, un: ['1', '2', '3', '4'] }], ['can you double it', { sp: 'dbl' }], ['500 at 0900 GMT', { mw: 500, at: '10:00' }]];
  for (const [t, w] of C) { const p = Grasp.parse(t); for (const k in w) { const g = k == 'at' || k == 'until' ? H(p[k]) : k == 'lk' ? p.lk.map(j => M.ic[j].n) : p[k] ?? null; assert.deepEqual(g, w[k], `“${t}”: ${k} was ${JSON.stringify(g)}, not ${JSON.stringify(w[k])}`); } }
  for (const [t, c] of [["Is Fiddler's Ferry OK", 'FIDF2'], ['what’s going on at ratcliffe', 'RATS4'], ['split the bars at west weybridge', 'WWEY2'], ['how is HARK4', 'HARK4']]) assert(Grasp.sites(t).flat().some(n => GRID.nodes[n][0] == c), t); assert.equal(Grasp.sites('can you sell me some').length, 0);
});

test('people do what was asked, ask for what is missing, and send you to the right place', () => {
  desk('first'); const last = c => c.tr.filter(q => q[0] == 0).at(-1)[1], cur = n => Sim.planAt(S().pl.ic[M.ic.findIndex(c => c.n == n)], Sim.S.t - Sim.S.t % 1800 + 5400); let c = ring('tso-FR'); tell(c, 'Can you bring the Eleclink down to 650 by 0800 BST'); assert(c.deal && c.deal.v == 650, last(c)); assert(/ElecLink.*650.*08:00/.test(last(c)), last(c)); tell(c, 'make it three hours'); assert.equal(c.deal.h, 3); tell(c, 'agreed'); assert.equal(c.deal, null); assert(S().ic[M.ic.findIndex(c => c.n == 'ElecLink')].tr.some(t => t.by == 'you' && t.b - t.a == 10800)); tell(c, 'bring nemo up to 500'); assert(/Elia/.test(last(c)), last(c)); tell(c, 'cut the flow'); tell(c, 'IFA2'); tell(c, 'by 300'); assert(c.deal && /IFA2/.test(last(c)) && c.deal.mw == 300, last(c)); X.hang(c.n);
  c = ring('to-e'); tell(c, "Is Fiddler's Ferry OK"); assert(/Fiddlers Ferry 275 .*kilovolts/.test(last(c)), last(c)); tell(c, 'switch out harker to hutton 1'); tell(c, 'yes'); Sim.run(420); assert(Object.keys(S().ck).some(i => S().ck[i].w == 'S' && /Harker/.test(M.ckn(+i))), 'circuit is open'); tell(c, 'is peterhead ok'); assert(/SSEN/.test(last(c)), last(c)); X.hang(c.n);
  c = ring(who('Dinorwig')); tell(c, 'is Drax ok?'); assert(/0113/.test(last(c)), last(c)); tell(c, 'what time is it'); assert(/\d\d:\d\d/.test(last(c))); tell(c, 'Dinorwig flibble 300 wibble'); assert(!/pay grade/.test(last(c)), last(c)); X.hang(c.n);
  c = ring(who('Sloy')); const U = Sim.contact(c.id).us; for (const i of U) Object.assign(S().u[i], { st: 2, p: 2, b: 2, bt: S().t + 9e3, ton: S().t - 9e3 }); tell(c, 'Give me 120MW more please'); assert(/so 120 more from us and 128 for the station/i.test(last(c)), last(c)); X.hang(c.n);
});

test('a caller who is told to go away understands, and never loses their own question', () => {
  const arc = (a, ...L) => { desk(); const A = CAST.arcs[a], d = A.steps[0], m = Sim.call(A.who, d.txt, d.ch, { mins: 25, def: d.ch.length - 1 }); m.arc = [a, 0]; for (let k = 0; k < 20; k++) X.tick(.1); const c = S().ph.L.find(c => c.m == m.id); X.answer(c.n); talk(8); for (const t of L) tell(c, t); return [c, m, c.tr.filter(q => q[0] == 0).map(q => q[1])]; };
  let [c, m, T1] = arc('ingrid', 'I’m busy at the moment, is this really an appropriate phone call'); assert(m.done != null && /No\. No|Fair point|When you put it/.test(T1.join(' ')), T1.join(' | ')); [c, m, T1] = arc('ingrid', 'What are you wearing'); assert(/cups of tea/.test(T1.at(-1)), T1.at(-1)); [c, m, T1] = arc('ingrid', 'fifty million'); assert(/more|higher/i.test(T1.at(-1)), T1.at(-1)); [c, m, T1] = arc('ingrid', 'flibble'); assert(/cups of tea/.test(T1.at(-1)) && !/yes or a no/.test(T1.at(-1)), T1.at(-1));
});

test('every alarm explains itself and says what to do, and every movement has a reason', () => {
  desk('winter'); for (const k of ['f', 'inertia', 'resp', 'respE', 'reserve', 'margin', 'ol', 'lfdd', 'black', 'vn', 'v3', 'b' + M.bi.B6]) { const c = Sim.cope(k, { ck: 5, nd: 5, txt: 'High voltage' }); assert(c && c.mean.length > 30 && c.todo.length, k); for (const a of c.acts) assert(a.ring ? Sim.contact(a.ring) : Sim.A[a.act[0]], k + ' ' + a.n); } Sim.run(1800); R.needv = Sim.need(5); const b = Sim.brief(); assert(b.now && b.next); if (b.todo) assert(b.todo.num && b.todo.say); const L = Sim.movers(); assert(L.length > 2 && L.every(q => q.why.length > 5), JSON.stringify(L[0])); assert(Object.values(S().cm || {}).flat().some(m => /market’s plan is/.test(m.x)), 'nobody briefed the desk');
});

test('frequency is yours: left alone it wanders off, looked after it stays', () => {
  const go = on => { desk('first'); const s = S(); let out = 0, n = 0, hi = 0; while (s.t < s.t0 + 4 * 3600) { Sim.run(1); n++; const d = Math.abs(s.f - 50); hi = Math.max(hi, d); if (d > .2) out++; if (on && s.t % 45 == 0) { const e = Sim.need(5) + (50 - s.f) * 1500; if (Math.abs(e) > 200) Sim.bulk(e, { any: 1 }); } } return [out / n, hi]; };
  const [a, h] = go(0), [b] = go(1); assert(h > .2, 'nobody touched anything for four hours and it never left 49.8 to 50.2: ' + h); assert(b < .01 && b <= a, `out of limits ${(a * 100).toFixed(1)}% idle, ${(b * 100).toFixed(1)}% worked`);
});
require('./test-talk.js')(test, { Sim, desk, talk, clear });

test('free conversation uses whatever model is there, and falls back when it fails', async () => {
  const UI0 = globalThis.UI; globalThis.UI = { set: {}, keep() {}, toast() {}, P: {}, U: {}, html() {}, ub: () => '', esc: t => t, modal() {} }; delete require.cache[require.resolve('./game/mind.js')]; require('./game/mind.js'); const brief = 'You are Gwen. Facts: Unit 1 at 300.', c = { n: 1, tr: [[0, 'Dinorwig, Gwen.'], [1, 'what did you have for tea']] };
  assert.equal(await Mind.start('builtin'), false); assert(/no language model/.test(Mind.note)); globalThis.LanguageModel = { availability: async () => 'available', create: async o => ({ prompt: async q => `"*laughs* Egg and chips. ${o.initialPrompts ? o.initialPrompts.length : 0} of them."`, destroy() {} }) }; assert.equal(await Mind.start('builtin'), true); assert(X.free); const a = await X.free(c, 'what did you have for tea', brief); assert(/^Egg and chips\./.test(a), a);
  Mind.gen = async () => 'I can give you 999 MW right now.'; assert.equal(await X.free(c, 'hello', brief), null, 'invented megawatts are thrown away'); Mind.gen = async () => { throw new Error('gone'); }; for (let k = 0; k < 3; k++) await X.free(c, 'hello', brief); assert.equal(Mind.st, 'bad'); assert.equal(X.free, null); delete globalThis.LanguageModel; globalThis.UI = UI0; X.free = null;
});

test('with a model running: it only chooses between true answers, its orders are still read back, and it steps aside when it fails', async () => {
  const before = later.slice(); await new Promise(r => setTimeout(r, 0)); await Promise.all(before); // one at a time: there is only one grid
  const UI0 = globalThis.UI; globalThis.UI = { set: {}, keep() {}, toast() {}, P: {}, U: {}, html() {}, ub: () => '', esc: t => t, modal() {} }; delete require.cache[require.resolve('./game/mind.js')]; require('./game/mind.js'); const rest = ms => new Promise(r => setTimeout(r, ms)), L0 = { want: null, plain: 'NO', mode: '' }, seen = [];
  desk('first'); Sim.run(600); Mind.st = 'on'; X.free = async () => null; Mind.gen = async m => { const u = m.at(-1).content, s = m[0].content; seen.push(u); if (L0.mode == 'junk') return 'Certainly! Here is a poem about 4,321 megawatts.'; if (L0.mode == 'fail') throw new Error('gone'); if (/plain order/.test(s)) return L0.plain; if (/yes or no/.test(s)) return 'no'; if (/list of subjects/.test(s)) { const h = [...u.matchAll(/^(\d+)\. (.*)$/gm)].find(q => L0.want?.test(q[2])); return h ? h[1] : '0'; } return 'It is 4,321 megawatts.'; };
  const b0 = JSON.stringify(S().u.map(u => u.b)), chat = async (n, t) => { const c = ring(who(n)), a = c.tr.length; X.say(c.n, t); for (let i = 0; i < 8; i++) { await rest(1); talk(1); } return [c, c.tr.slice(a).filter(q => !q[0]).map(q => q[1]).join(' ')]; };
  L0.want = /price/; let [c, a] = await chat('Marchwood', 'what would it set me back'); assert(/£\d+ to go up/.test(a), a); X.hang(c.n, 1); L0.want = null; L0.plain = 'unit 1 to 350'; [c, a] = await chat('Drax', 'number one wants to be sat on 350 for me my lovely'); assert(c.pend && /Unit 1 to 350/.test(a), a); assert.equal(JSON.stringify(S().u.map(u => u.b)), b0, 'moved without a yes'); c.pend = null; X.hang(c.n, 1);
  L0.plain = 'unit 1 to 420'; assert.equal(await Mind.plain({ id: who('Drax') }, 'could one have a lie down'), null, 'a figure nobody said'); L0.mode = 'junk'; [c, a] = await chat('Drax', 'what is your minimum stable output'); assert(/215/.test(a) && !/4,321/.test(a), a); X.hang(c.n, 1); L0.mode = 'fail'; for (let k = 0; k < 4; k++) { [c, a] = await chat('Drax', 'what is your minimum stable output'); assert(/215/.test(a), a); X.hang(c.n, 1); } assert.equal(X.free, null, 'it kept asking a model that had stopped'); assert(seen.length > 4); globalThis.UI = UI0;
});

test('every part of the live game is in words, true, and findable; the model may speak from it but never invent a figure', async () => {
  const before = later.slice(); await new Promise(r => setTimeout(r, 0)); await Promise.all(before); desk('winter'); Sim.run(900); const L = Sim.know.all(); assert(L.length > 200, L.length + ' lines'); for (const q of L) assert(/^[A-Z0-9“£]/.test(q.t) && /[.”?]$/.test(q.t) && !/NaN|undefined|\.\./.test(q.t), q.t); assert.equal(new Set(Object.keys(Sim.know.PART)).size >= 18, true);
  for (const [t, re] of [['how full are the norwegian lakes', /Norwegian lakes are \d+%/], ['what frequency are the irish at', /Their frequency’s/], ['how strong is the grid at ifa', /IFA is .*ratio/], ['what is the carbon intensity', /grams of carbon/], ['how full are the batteries', /batteries are \d+% charged/], ['whats the voltage in wales', /Wales is at \d+ kilovolts/], ['how much inertia has scotland got', /Scotland has \d+ of the inertia/]]) assert(re.test(Sim.know.find(t, '', 1)[0].t), t + ' -> ' + Sim.know.find(t, '', 1)[0].t);
  const UI0 = globalThis.UI; globalThis.UI = { set: {}, keep() {}, toast() {}, P: {}, U: {}, html() {}, ub: () => '', esc: t => t, modal() {} }; delete require.cache[require.resolve('./game/mind.js')]; require('./game/mind.js'); let reply = [], sys = ''; Mind.st = 'on'; X.free = async () => null; Mind.gen = async m => { sys = m[0].content; return reply.length > 1 ? reply.shift() : reply[0]; }; const c = ring(who('Drax')), hz = S().f.toFixed(2);
  reply = [`We’re at ${hz} and nobody’s shouting. The kettle’s on.`]; let a = await Mind.speak(c, 'is everyone calm'); assert(/kettle/.test(a.t), JSON.stringify(a)); assert(/Frequency is/.test(sys) && /Drax/.test(sys), 'the model was not shown the game'); reply = ['There are 4,321 megawatts on it. I’d not worry.', 'I’d not worry.']; a = await Mind.speak(c, 'is everyone calm'); assert(!/4,321/.test(a.t), a.t); reply = ['It’s 777 and 888.']; assert.equal(await Mind.speak(c, 'is everyone calm'), null, 'two invented figures and nothing else'); reply = ['DO: unit 1 to 400']; assert.equal(await Mind.speak(c, 'make it a bit lower love'), null, 'a figure nobody said'); reply = ['DO: unit 1 to 400']; assert.equal((await Mind.speak(c, 'sit the first one on 400')).go, 'unit 1 to 400'); X.hang(c.n, 1); globalThis.UI = UI0; X.free = null;
});

test('the harder subjects: inertia, voltage, faults and the grids abroad, asked plainly', () => {
  desk('winter'); Sim.run(900); const ids = { g: who('Drax'), t: 'tso-FR', o: 'to-n', d: 'dno-9', r: 'nbe' }, lost = /don’t know that one|can’t help with that|not sure what you’re after/; let n = 0; for (const [w, d, re, f, ex] of X.DEEP) for (const t of ex) for (const r of w.split(' ')) { if (!ids[r]) continue; const q = X.kit.con(ids[r]), c = { id: q.id, k: q.k, nm: q.n, p: Sim.person(q.id), q: [], tr: [], st: 'talk', n: -1, w: 1, seed: S().seed }; X.heard(c, t); const a = c.q.map(z => z.x).filter(Boolean).join(' '); n++; assert(a && !lost.test(a) && !/NaN|undefined/.test(a), `${r} “${t}” -> ${a}`); } assert(n > 90, n + ' asked');
  const on = () => Object.values(S().bl || {}).filter(v => v == 1).length, b0 = on(), c = ring('to-e'); tell(c, 'switch two reactors in in the south east please'); assert(on() >= b0 + 2, 'nothing was switched'); const e0 = R.Ek.sc; tell(c, 'stand the compensator at Grain down'); assert(M.sync.some((q, i) => /Grain/.test(q.n) && !S().sy[i]), 'it is still running'); Sim.run(5); assert(R.Ek.sc < e0 - 1500); X.hang(c.n, 1);
});

test('the grid is as stiff as what is turning on it, region by region', () => {
  calm(); Sim.run(900); const Q = Sim.str, sum = L => L.reduce((a, b) => a + b, 0); assert(Math.abs(sum([...R.Ez]) - R.E) < 1, 'the regions do not add up'); assert(Math.abs(sum(Q.parts().map(p => p.e)) * 1e3 - R.E) < 200, 'the parts do not add up'); const i = M.u.findIndex((u, i) => /Torness/.test(u.n) && S().u[i].st == 2), z = M.u[i].z, e = R.E, ez = R.Ez[z]; const est = Q.at(z, S().u[i].p, M.u[i].H); Sim.trip(i, 600); assert(R.E < e - 3000 && R.Ez[z] < ez - 3000); Sim.run(40); const w = S().lsw; assert(w && w.z == z, 'nothing swung'); assert(w.pk > 2 && w.pk < 120, w.pk + ' mHz'); assert(Math.abs(Math.abs(w.r[z]) - est) < .06, `felt ${w.r[z]}, expected ${est}`);
  const n = M.ic.find(c => c.n == 'IFA').nd, k = M.adj[n].find(([j]) => !S().ck[j])[0]; Sim.ckFault(k, 'test', 1); assert(S().dip.z.some(q => q[0] == M.nz[n] && q[1] < 80), 'no dip'); assert(S().dip.ic.length, 'IFA did not notice');
  const j = M.sync.findIndex(q => q.nd != null); Sim.act('sync', j, 0); Sim.run(2); const off = R.E; assert.equal(Sim.act('sync', j, 1), ''); Sim.run(60); assert(R.E - off < M.sync[j].e, 'it started at once'); Sim.run(500); assert(S().sy[j] <= S().t);
});

test('voltage: banks are switched where they are needed, one at a time, and yours stay put', () => {
  calm(); Sim.run(1200); const b = M.bank.filter(q => !q.k && !S().bk[q.id] && Sim.bankUp(q) && q.q > 100)[0], v0 = R.v[b.n]; assert.equal(Sim.act('bank', b.id, 1), ''); assert(S().bk[b.id] && R.v[b.n] < v0, 'a reactor should pull voltage down'); Sim.run(3600); assert(S().bk[b.id], 'the desk undid it'); Sim.act('bank', b.id, ''); for (let z = 0; z < 14; z++) assert(S().z[z].v > 380 && S().z[z].v < 420, Sim.ZN[z][1] + ' ' + S().z[z].v); const [lo, hi] = Sim.unitQ(M.u.findIndex((u, i) => u.t == 1 && S().u[i].st == 2)); assert(lo < 0 && hi > 0);
});

test('the grids abroad keep their own time, break by themselves, and only give what they have', () => {
  calm(); Sim.run(60); const A = Sim.abroad, t = S().t; for (const c of ['FR', 'NL', 'BE', 'DK', 'NO', 'IE', 'NI']) { const g = A.give(c), v = A.volt(c, t), f = A.f(c); assert(f > 49.7 && f < 50.3 && g.mkt >= 0 && g.mkt <= g.cable + 10 && v.v > v.b * .9 && v.v < v.b * 1.12, c); } assert(A.f('FR') == A.f('NL') && A.f('FR') != A.f('NO') && A.f('IE') != A.f('NO')); assert(A.e('NO') > 120 && A.e('NO') < 275 && A.e('IE') >= 28); const r = A.reactors(t); assert.equal(r.all, 57); assert(Math.abs(r.mw - A.at(t).FR.N * 1e3) < 1700);
  const k = A.EVA.findIndex(e => e.c == 'IE'), s0 = A.spare('IE', t + 3600); assert(A.strike(k)); Sim.run(4); assert(A.f('IE') < 49.9, 'their frequency did not move'); assert(A.spare('IE', t + 3600) < s0); assert.equal(A.news('IE').length, 1); const j = M.ic.findIndex(c => c.n == 'Viking Link'), q = A.EVA.findIndex(e => e.make(t, .5).ic == 'Viking Link'); assert(A.strike(q)); assert(S().ic[j].av < .6 && /Jutland/i.test(S().ic[j].lm.why)); S().ab.ev.forEach(e => e.tb = S().t + 30); if (S().ic[j].lm) S().ic[j].lm.tb = S().t + 30; Sim.run(120); assert.equal(A.news().length, 0); assert.equal(S().ic[j].av, 1, 'the cable never came back');
  let n = 0; for (let h = 0; h < 12; h++) { S().rate = 1; Sim.run(3600); n = Math.max(n, S().ab.ev.length); } assert(n > 0, 'a whole day and nothing happened in eight countries');
});

test('the local grid: every primary, small substation, turbine and roof adds up to the national one', () => {
  const L = Sim.local; desk('winter'); Sim.run(900); assert.equal(L.P.length, 4205); const A = L.all(); for (let z = 0; z < 14; z++) { const u = A.z[z].use, d = Sim.loads.zone(z); assert(u > d * .5 && u < d * 1.06, `${Sim.ZN[z][1]}: ${u.toFixed(0)} of ${d.toFixed(0)}`); } assert(Math.abs(L.TOT.rn - 2.17e6) < 2e4, 'solar installations ' + L.TOT.rn); assert(Math.abs(M.roof.reduce((a, b) => a + b, 0) - M.roofCap) < 1); assert(L.TOT.h > 26e6 && L.TOT.h < 29e6); assert(A.hot.every(q => q[1].load < 2.2), 'overloaded: ' + A.hot[0][0].n);
  const t = L.tinyNear('the wind turbines at Range High School'); assert.equal(t.filter(q => q.n == 'Range High School').length, 2); assert.equal(t[0].kw, 20); assert(/40 kilowatts/.test(L.tinyTalk(t))); const c = ring('dno-5'); assert(/2 wind turbines/.test(tell(c, 'how much are the wind turbines at Range High School making'))); X.hang(c.n, 1);
  const p = L.P.find(p => p.h > 9000 && L.now(p).use > 8), d0 = S().dem, f = L.strike(p.i, 'a digger', 40, .5); assert(f && f.h > 4000); Sim.run(61); assert(R.dvl < -2, 'nobody went off'); assert(/digger/.test(L.talk(p))); Sim.run(3000); assert(!L.fault(p.i), 'never mended');
  require('./game/lines132.js'); require('./game/lines33.js'); for (const k of [132, 33]) { const s = LOCALG[k]; assert(/^[A-Za-z0-9_.~-]+$/.test(s) && s.split('.').length > 2500, k + ' kV lines'); }
});

test('an order by telephone: say it, hear it back, confirm it, and the unit moves', () => {
  desk(); const id = who('Keadby'), i = lit(u => u.n == 'Keadby 2'), c = ring(id); c.p = { ...c.p, how: 'formal' }; let a = tell(c, 'unit 2 down to six hundred please'); assert(c.pend && /Unit 2 to 600 MW/.test(a), a); assert.equal(S().u[i].b, null, 'moved before it was confirmed'); tell(c, 'yes'); assert.equal(Math.round(S().u[i].b), 600); assert(S().ed.some(e => e.i == i && e.k == 'BOAI')); const p0 = S().u[i].p; Sim.run(600); assert(S().u[i].p < p0 - 50, 'the unit did not move');
  tell(c, 'that’s all, bye', 6); assert.equal(c.st, 'over'); const b = ring(id); a = tell(b, 'unit 1 to 50'); assert(/steady is/.test(a), a); a = tell(b, 'unit 1 to 5000'); assert(/tops out/.test(a), a); a = tell(b, 'shut unit 9 down'); assert(/haven’t got/.test(a), a); X.hang(b.n);
});

test('people mishear. Catch it and it is put right; miss it and the wrong thing happens', () => {
  let got = 0, let1 = 0; for (let seed = 1; seed < 60 && (!got || !let1); seed++) { desk('winter', { seed }); const id = who('Keadby'), i = M.u.findIndex(u => u.n == 'Keadby 2'); if (S().u[i].p < 700) continue; const c = ring(id, { emg: 0 }); c.emg = 0; c.p = { ...c.p, how: 'nervous' }; for (let k = 0; k < 8 && !c.mis && c.st == 'talk'; k++) { c.pend = null; tell(c, `unit 2 to ${600 + k}`); } if (!c.mis) continue; const want = c.mis[0].to, heard = c.pend[0].to; assert.notEqual(want, heard);
    if (!got) { got = 1; tell(c, 'no, that is wrong'); assert.equal(c.pend, null); assert.equal(S().ph.st.caught, 1); tell(c, 'unit 2 to 640'); tell(c, 'yes'); } else { let1 = 1; tell(c, 'yes'); assert.equal(Math.round(S().u[i].b), heard); assert.equal(S().ph.st.wrong, 1); Sim.run(200); assert(Object.values(S().cm || {}).flat().some(m => /Did you mean/.test(m.x)), 'nobody noticed'); } }
  assert(got && let1, 'no mishearing in sixty shifts');
});

test('hanging up, holding and being ignored all have consequences', () => {
  desk(); const c = ring(who('Keadby')); tell(c, 'unit 2 to 600'); assert(c.pend); X.hang(c.n); talk(16); const b = S().ph.L.find(l => l.di == 'in' && l.st == 'ring'); assert(b, 'they did not ring back'); X.answer(b.n); talk(5); assert(b.pend, 'the order was forgotten'); X.hold(b.n); assert.equal(b.st, 'hold'); talk(50); X.hold(b.n); talk(3); assert(b.tr.some(t => t[0] == 0 && /left me|Finally/.test(t[1])), 'nobody minds holding'); X.hold(b.n); talk(250); assert.notEqual(b.st, 'hold');
  clear(); Sim.EV.phone('tea'); talk(66); assert(S().ph.st.miss > 0, 'missed calls are not counted'); const d = X.dial('0161 999 9999'); assert.equal(d.st, 'dead');
});

test('another country haggles, and a trade is made at the agreed price', () => {
  desk('winter', { seed: 4 }); const q = Sim.contacts().find(c => c.k == 'tso' && c.ic.some(j => M.ic[j].cap * S().ic[j].av - S().ic[j].p > 300)), c = ring(q.id); tell(c, 'can you sell me 300 MW?', 22); assert(c.deal, c.tr.map(t => t[1]).join(' | ')); const ask = c.deal.px; tell(c, 'too expensive'); assert(c.deal.px < ask); tell(c, 'deal'); assert(S().ic.some(x => x.tr.some(t => t.mw > 100)), 'no trade');
});

test('every caller understands every one of their own answers', () => {
  const bad = /undefined|NaN|\[object|null|\{\w+\}/; let n = 0; for (const id of ['winter', 'xmas', 'wc90', 'beast']) { desk(id); for (const k of Sim.CALLS) for (const j of [0, 1, 2]) { clear(); Sim.EV.phone(k); const m = S().msg.at(-1); if (!m || m.done != null || !m.ch[j]) continue; talk(1); const c = S().ph.L.find(c => c.m == m.id); assert(c, k + ' never rang'); X.answer(c.n); talk(8); tell(c, 'why is that?', 3); tell(c, m.ch[j][0]); X.hang(c.n, 1); n++; assert.equal(m.ch[m.done]?.[0], m.ch[j][0], k); for (const t of c.tr) assert(!bad.test(t[1]), t[1]); if (S().black) desk(id); } }
  assert(n > 150, n + ' calls'); desk(); for (const a in CAST.arcs) CAST.arcs[a].steps.forEach((d, s) => d.ch.forEach((h, j) => { clear(); S().ph.arcs = [{ a, s, t: 0 }]; S().t -= S().t % 10; Sim.desk(); const m = S().msg.at(-1); talk(1); const c = S().ph.L.find(c => c.m == m.id); X.answer(c.n); talk(11); tell(c, h[0]); X.hang(c.n, 1); assert.equal(m.done, j, `${a} ${s}: ${h[0]}`); assert.equal(X.rel['arc:' + a].s, s + 1); for (const t of c.tr) assert(!bad.test(t[1]), t[1]); }));
});

test('a desk run by telephone does well, and an empty chair does not', () => {
  const go = on => { desk('first', { hours: 4 }); const s = S(); let busy = 0; while (s.t < s.tend) { Sim.run(1); X.tick(1); if (!on) continue; const l = X.active(); if (!l && s.t > busy) { const e = (R.needv = Sim.need(5)) + (50 - s.f) * 1500; if (Math.abs(e) < 400) continue; const b = X.sheet(e, 6).filter(q => q.min < 14)[0]; if (b) X.dial(b.id).v = Math.sign(e) * Math.min(Math.abs(e), b.mw); } else if (l?.st == 'menu' && !l.k1) l.k1 = 1, X.key(l.n, '1'); else if (l?.st == 'talk' && !l.q.length) { if (!l.said) l.said = 1, X.say(l.n, `can you ${l.v > 0 ? 'give me' : 'come down'} ${Math.round(Math.abs(l.v))} MW${l.v > 0 ? ' more' : ''}`); else if (l.mis) X.say(l.n, 'no'), l.said = 0; else if (l.pend || l.offer) X.say(l.n, 'yes'); else X.hang(l.n), busy = s.t + 120; } } return Sim.report().score; };
  const idle = go(0), used = go(1); assert(used > idle + 12 && used > 60, `idle ${idle}, ringing people ${used}`);
});

test('the shift of the day, goals, awards, the paper and the panel', () => {
  const d = new Date(2026, 11, 16), a = Career.day(d); assert.deepEqual(a, Career.day(d)); assert.notEqual(a.cfg.seed, Career.day(new Date(2026, 11, 17)).cfg.seed); for (let k = 0; k < 40; k++) { const q = Career.day(new Date(2026, 0, 1 + k * 9)); assert(q.n && q.cfg.t > 0 && q.cfg.hours == 3); }
  Sim.newGame(a.cfg); S().hand = 1; X.st(); Career.pick(); assert.equal(Career.goals().length, 3); Sim.run(3 * 3600); const r = Sim.report(), car = { hist: [1], n: 0 }; assert(Career.award(car, r, {}, 0).length >= 1); assert(Career.paper(r).head); assert.equal([...Career.share(S(), r).split('\n')[1]].length, 12); Career.streak(car, '2026-12-16'); Career.streak(car, '2026-12-17'); assert.equal(car.streak, 2); Career.streak(car, '2026-12-20'); assert.equal(car.streak, 1);
  desk(); const c = X.exam(); X.answer(c.n); talk(9); const A = [[/legal limits/, '49.5 to 50.5'], [/disconnected automatically/, '48.8'], [/largest single loss/, 'in case it trips'], [/too much generation/, 'too little'], [/inertia/, 'slows it down'], [/read it back wrong/, 'correct them'], [/Which comes first/, 'security'], [/TV pickup/, 'kettles'], [/nothing to full load/, 'pumped storage'], [/lines out of Scotland/, 'turn the wind down'], [/login/, 'no'], [/want the job/, 'I like it']]; let pass = null; X.on = (e, l, p) => { if (e == 'exam') pass = p; }; for (let k = 0; k < 5; k++) { const q = c.tr.filter(t => t[0] == 0).at(-1)[1]; tell(c, A.find(a => a[0].test(q))[1]); } X.on = null; assert.equal(pass, true);
});
Promise.all(later).catch(e => { console.error(e); process.exit(1); });
