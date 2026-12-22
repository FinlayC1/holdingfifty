// Engine self-test. Run with: node test.js
const assert = require('assert');
require('./game/data.js'); require('./game/eras.js'); const Sim = require('./game/sim.js'); require('./game/abroad.js'); require('./game/events.js'); require('./game/towns.js'); require('./game/comms.js'); require('./game/demand.js'); require('./game/strength.js'); require('./game/localdata.js'); require('./game/local.js'); require('./game/wires.js'); require('./game/wall.js');
require('./game/people.js'); require('./game/names.js'); require('./game/talk.js'); require('./game/grasp.js'); require('./game/phone.js'); require('./game/plain.js'); require('./game/answers.js'); require('./game/chatter.js'); require('./game/sense.js'); require('./game/orders.js'); require('./game/links.js'); require('./game/dispatch.js'); require('./game/guide.js'); require('./game/facts.js'); require('./game/ask.js'); require('./game/know.js'); require('./game/deep.js'); require('./game/faults.js'); require('./game/ops.js'); require('./game/jobs.js'); require('./game/career.js'); require('./game/lessons.js'); require('./game/odd.js'); require('./game/mention.js'); const X = Sim.Phone; X.me = 'Sam';
const { M, R, A, G } = Sim, S = () => Sim.S, MAN = { energy: 0, network: 0, voltage: 0, strategy: 0, response: 0, restore: 0 };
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

test('weather, demand, supply, prices, frequency and voltage stay close to the real figures', () => {
  const avg = L => L.reduce((a, b) => a + b, 0) / L.length, at = (L, p) => [...L].sort((a, b) => a - b)[Math.floor(p * (L.length - 1))], near = (n, v, lo, hi) => assert(v >= lo && v <= hi, `${n}: ${(+v).toFixed(1)}, should be ${lo} to ${hi}`), c = Sim.cfgOf(Sim.SCN.find(s => s.id == 'winter')); for (const k of ['reg', 'Tm', 'sys', 'pk', 'ev', 'units', 'ics', 'fx', 'wf', 'sched', 'gas', 'goals']) delete c[k];
  /* a year of weather, every six hours. Real: Elexon and NESO, 2025 and 2026 */ Sim.newGame({ ...c, seed: 1, ev: [], pk: [] }); const s = S(), a = Sim.utc(2026, 1, 1), W = [], D = {}, cf = { 6: [0, 0], 7: [0, 0] }; s.cfg = { t: s.t }; s.pk = []; s.t = s.t0 = a; s.wx = { sys: [], reg: [], end: a - 2 * 86400 }; for (let t = a; t < a + 365 * 86400; t += 21600) { s.t = t; Sim.extendWx(); const o = Sim.wxAt(t); let w = 0; for (const m of M.u) if ((m.t == 6 || m.t == 7) && m.stat != 1) { Sim.wx(o, m.x, m.y); const v = m.cap * Sim.farmCF(m, Sim.P) * .95; w += v; cf[m.t][0] += v; cf[m.t][1] += m.cap; } W.push(w / 1e3); (D[new Date(t * 1e3).getUTCMonth()] ??= []).push((Sim.demand(t, Sim.tnat(o), 1, o) - Sim.otherEmb(t)) / 1e3); }
  near('wind, GW (real 10)', avg(W), 8, 12); near('onshore farms, % of full (real 33)', cf[6][0] / cf[6][1] * 100, 27, 39); near('offshore farms (real 42)', cf[7][0] / cf[7][1] * 100, 36, 48); near('a calm day (real 2.9)', at(W, .1), 1.5, 4.5); near('a windy day (real 17.5)', at(W, .9), 15, 20); near('January demand, GW (real 36.1)', avg(D[0]), 33, 39); near('July demand (real 27.7)', avg(D[6]), 25.5, 30);
  /* twelve days of the market, one in each month */ const px = [], ic = [], hy = [], b6 = [], ps = { 3: [], 18: [] }; for (let i = 0; i < 12; i++) { Sim.newGame({ ...c, t: Sim.utc(2026, i + 1, 3 + i * 2, 0), hours: 24, seed: 40 + i, rate: 0, ev: [], pk: [], auto: {} }); const p = S().pl; for (let k = 0; k < 48; k++) { px.push(p.px[k]); ic.push(p.ic.reduce((q, x) => q + x[k], 0) / 1e3); hy.push(M.u.reduce((q, m, j) => q + (m.t == 9 ? p.lv[j][k] : 0), 0)); b6.push(R.bfc[M.bi.B6][k]); assert(Math.abs(R.bfc[M.bi.NW1][k]) < 400, `a line round Anglesey is charged with the whole country: ${R.bfc[M.bi.NW1][k]} MW`); const h = Math.floor(Sim.hod(p.t0 + k * 1800)); if (ps[h]) ps[h].push(M.u.reduce((q, m, j) => q + (m.t == 10 ? p.lv[j][k] : 0), 0)); } } near('price, £/MWh (real 114)', avg(px), 80, 145); near('net imports, GW (real 3)', avg(ic), 1, 5); near('river and dam stations, MW (real 430)', avg(hy), 280, 600); near('Scotland to England before anybody acts, MW (real 3,364)', at(b6, .5), 1200, 5500); near('its limit (real 2,250 to 6,000)', R.bl[M.bi.B6], 1900, 6500); near('pumping at three in the morning, MW', avg(ps[3]), -1600, -150); near('pumped storage at six in the evening, MW', avg(ps[18]), 200, 1700);
  /* three hours on full automatic */ calm({ rate: .5 }); const f = [], v = []; for (let m = 0; m < 2160; m++) { Sim.run(5); f.push(S().f); if (m % 120 == 0) v.push(...S().z.map(z => z.v)); } const mf = avg(f); near('spread of frequency, mHz (real 75 to 87)', Math.sqrt(avg(f.map(x => (x - mf) ** 2))) * 1e3, 40, 105); near('time within a fifth of a hertz, %', f.filter(x => Math.abs(x - 50) <= .2).length / f.length * 100, 99, 100); near('lowest regional voltage, kV', Math.min(...v), 385, 402); near('highest', Math.max(...v), 401, 415);
});

test('the towns send reactive power back at night, stations run in the order they really did, and a pumped reservoir gives back three quarters of what it is given', () => {
  const mv = h => { calm({ t: Sim.utc(2026, 4, 11, h) }); Sim.run(120); const zq = Sim.loadQ(), sh = R.sh || M.sh; let q = 0; for (let n = 0; n < M.N; n++) q += sh[n] * S().dem * zq[M.nz[n]] - M.pk[n] * Sim.cab(); return q; }, night = mv(3), day = mv(10); /* NESO's chart of March 2021: -8,200 at half past four, -5,600 at eleven; lower every year since */ assert(night < -6500 && night > -12000, 'at night ' + night); assert(day - night > 1000 && day - night < 4500, `by day ${day}, by night ${night}`);
  assert(S().z.every(z => z.v > 390 && z.v < 420), 'volts ' + S().z.map(z => Math.round(z.v))); const at = re => M.disp.findIndex(i => re.test(M.u[i].n)); assert(at(/^Pembroke 51/) < at(/^Damhead/) && at(/^Keadby 2/) < at(/^Medway/), 'the dear stations are called first');
  const i = M.u.findIndex((m, i) => m.t == 10 && S().u[i].st != 3), u = S().u[i], m = M.u[i]; Object.assign(u, { st: 2, b: -m.cap, p: -m.cap, bt: S().t + 9e4, c: '', h: 1, e: m.em * .2 }); const e = u.e; Sim.run(1800); const kept = (u.e - e) / (m.cap / 2); assert(kept > .7 && kept < .8, 'kept ' + kept);
});

test('a full battery is not counted on, and a full line into a small area holds nobody back outside it', () => {
  calm(); Sim.run(60); const i = M.u.findIndex((m, i) => m.t == 11 && m.bm && m.cap > 90 && S().u[i].st != 3), u = S().u[i], m = M.u[i]; Object.assign(u, { st: 2, b: -m.cap, p: -m.cap, bt: S().t + 7200, c: '' }); u.e = m.em * .3; assert.equal(Sim.tgt(i), -m.cap); u.e = m.em * .999; assert.equal(Math.abs(Sim.tgt(i)), 0, 'a full battery still expected to charge'); u.b = m.cap; u.e = .01; assert.equal(Sim.tgt(i), 0, 'an empty one still expected to give');
  const k = M.bi.NW2, inside = M.u.findIndex(m => /^Dinorwig 3/.test(m.n)), out = M.u.findIndex(m => /^Drax 1$/.test(m.n)); R.act = [k]; R.bf[k] = -600; assert(!Sim.blocked(out, 1), 'Drax held back by a line into north Wales'); R.bf[k] = 1300; assert(Sim.blocked(inside, 1), 'more from Dinorwig into a full line');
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
  calm(); Sim.run(3600); const j = Sim.save(); Sim.run(600); const d = R.dem0, c = R.ic, f = S().f; Sim.load(j); Sim.run(600); /* without the small errors nobody forecast, which are thrown afresh */ assert(Math.abs(R.dem0 - d) < 60 && Math.abs(R.ic - c) < 60 && Math.abs(S().f - f) < .2, `${R.dem0} v ${d}, ${R.ic} v ${c}, ${S().f} v ${f}`);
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
  const src = require('fs').readFileSync(__dirname + '/game/map.js', 'utf8'); assert(!/min\(ay/.test(src) && (src.match(/W\.h, 5\.4\) \* ay \* k/g) || []).length == 2, 'boxes must stretch as far as the lines, or the joints come apart in a tall window');
});

test('every 132 kV line has a name, two ends and a flow that adds up', () => {
  require('./game/lines132.js'); require('./game/lines33.js'); const W = Sim.wires, L = W.load(132), K = W.load(33); calm(); Sim.run(120); assert(L.length > 3000 && K.length > 5000); const F = W.flow(), C = W.places(), net = new Float64Array(C.length); assert(F.it < 1500 && F.f.every(Number.isFinite));
  const all = L.map((q, i) => W.info(i)), big = all.filter(o => o.km > 1); assert(all.every(o => o.n && !/undefined|null|NaN/.test(o.n))); assert(big.filter(o => /–|substation/.test(o.n)).length > big.length * .85, 'named by its two ends'); assert(big.filter(o => o.mw > o.cap * 1.05).length < big.length * .02, 'very few past what such a line carries');
  for (const [a, b] of [['Kirkby', 'Southport'], ['Southport', 'Penwortham']]) { const r = W.find(`the ${a} to ${b} line`); assert(r && r.km > 10 && r.km < 45, a + b); } assert(all.some(o => o.n == 'Southport–Penwortham') && all.some(o => o.n == 'Aintree–Southport')); const s = W.info(W.find('Kirkby to Southport').i); assert(s.mw > 20 && s.to == 'Southport' && s.src == 'KIBY2', JSON.stringify([s.mw, s.to, s.src])); assert.equal(W.owner(s).dno, 'dno-5');
  assert(W.info(W.K33 + 5).n && W.route(W.find('Kirkby to Southport').i).length > 1); for (const p of Sim.local.P) assert(Sim.contact(W.firm(p).id), p.n);
});

test('every name in the text can be clicked: places, lines, people, companies, numbers', () => {
  calm(); Sim.run(60); const dr = Sim.contacts().find(c => c.s == 'Drax'), got = (t, who) => Object.fromEntries((Sim.mention(t, who) || []).map(([a, b, x]) => [t.slice(a, b), x.join(':')])), p = X.person(dr.id), full = `${p.n} ${p.sur}`;
  assert.deepEqual(got(`${full}. Biomass`), { [full]: 'u:who:' + dr.id }); assert.equal(got('Drax control room, 0121 496 0920')['0121 496 0920'], 'u:num:0121 496 0920'); assert.equal(got('Drax is at 600')['Drax'], 'u:stn:' + dr.id); const q = got('Unit 2’s off, and RTE and SP Manweb know. B6 is full. Ask the shift manager.', dr.id); assert(/^f:u:/.test(q['Unit 2']), JSON.stringify(q)); assert.equal(q.RTE, 'u:who:tso-FR'); assert.equal(q['SP Manweb'], 'u:who:dno-5'); assert.equal(q.B6, 'u:bnd:B6'); assert.equal(q['shift manager'], 'u:who:psm');
  const i = M.a.findIndex((a, i) => !M.no[i] && !GRID.ck[i][6]), n = M.ckn(i); assert(/^f:c:/.test(got(n + ' overloaded at 126%')[n]), n); assert.equal(got('Scarisbrick primary: a cable joint')['Scarisbrick primary']?.slice(0, 4), 'f:p:'); assert.equal(got('Bath, 11 MW').Bath?.slice(0, 4), 'f:t:');
  for (const t of ['Reading the meter takes a minute.', 'Will do. March is cold.', 'Right. It stays where it is.', 'Two minutes to confirm.']) assert.equal(Sim.mention(t), null, t); /* and every link goes somewhere real */ for (const l of S().log) for (const [, , x] of Sim.mention(l.txt) || []) assert(x[1] != 'who' || String(x[2]).split(',').every(id => X.rec(id) || Sim.contact(id)), l.txt);
});

test('“do you need to shut it down” gets an answer about the machine, not small talk', () => {
  calm(); Sim.run(60); const s = S(), c0 = Sim.contacts().find(c => c.k == 'gen' && c.us.length > 1 && s.u[c.us[0]].st == 2 && s.u[c.us[0]].p > 50 && M.u[c.us[0]].t == 1), i = c0.us[0], p0 = Math.round(s.u[i].p); Sim.limit(i, { lo: p0, hi: p0, tb: s.t + 5400, id: 'hum', why: 'an unstable flame' }); const c = { id: c0.id, p: X.person(c0.id), tr: [], q: [], n: 1, st: 'talk' };
  const m = { txt: `I’ve had to refuse your instruction for ${M.u[i].n}.`, ch: [['Stay where you are', []]], t: s.t, id: 1, k: 'x', back: s.t + 5400, fx: { i, id: 'hum', kind: 2, from: p0, to: p0 - 50, name: M.u[i].n } }; const ask = t => X.follow(c, { raw: t, x0: ' ' + t.toLowerCase() + ' ' }, m);
  assert(/^No\. .*fine where it is/.test(ask('Do you need to shut it down?')), ask('Do you need to shut it down?')); assert(/hear from me|first to know/.test(ask('Let me know if you need to shut it down'))); assert(/^No, we can manage/.test(ask('do you need any help')));
});

test('the network desk can take load off one line when you ask, and says who it moves', () => {
  calm(); Sim.run(60); const s = S(), talkTo = (id, L) => { let c; for (let z = 0; z < 12; z++) { c = X.dial(id); for (let k = 0; k < 400 && c.st == 'ring'; k++) X.tick(.1); if (c.st == 'talk') break; X.hang(c.n); } for (let k = 0; k < 60; k++) X.tick(.1); const out = []; for (const t of L) { const a = c.tr.length; X.say(c.n, t); for (let k = 0; k < 200; k++) X.tick(.1); out.push(c.tr.slice(a + 1).filter(q => !q[0]).map(q => q[1]).join(' ')); } X.hang(c.n); return out; };
  const i = [...R.ld.keys()].filter(i => !M.no[i] && !s.ck[i] && !GRID.ck[i][6] && R.ld[i] > .42 && Sim.relieveDry(i, 60) > 50)[0], n = M.ckn(i), f0 = Math.abs(R.fl[i]); assert(i != null); const [a, b, c] = talkTo('tsm', [`Get the flow down on ${n} by 60`, 'how long will that take', `why is ${n} so full`]); assert(/taking \d+ off it.*(down|up)/.test(a), a); assert(/five minutes/.test(b), b); assert(/megawatts/.test(c) && /Shall I/.test(c), c);
  Sim.run(600); assert(Math.abs(R.fl[i]) < f0 - 15, `${n}: ${f0} to ${Math.abs(R.fl[i])}`); const [d] = talkTo('to-e', ['Reduce the load on ' + n]); assert(!/kilometres of it in the country/.test(d), d); assert(/needs? moving/.test(Sim.act('relieve', [...R.ld.keys()].find(i => !M.no[i] && !s.ck[i] && R.ld[i] < .5))));
});

test('a caller you put off waits, rings back when they said, and acts only on your word', () => {
  calm(); Sim.run(60); const s = S(); let m = null; for (let z = 0; z < 300 && !m; z++) { s.msg = []; Sim.EV.phone('jelly'); m = s.msg.at(-1); } assert(m, 'a call'); let c = null; for (let k = 0; k < 900 && !c; k++) { X.tick(.1); if (k % 10 == 9) Sim.run(1); c = X.st().L.find(l => l.m == m.id && l.di == 'in' && l.st == 'ring'); } X.answer(c.n); for (let k = 0; k < 80; k++) X.tick(.1);
  const say = t => { const a = c.tr.length; X.say(c.n, t); for (let k = 0; k < 220; k++) X.tick(.1); return c.tr.slice(a + 1).filter(q => !q[0]).map(q => q[1]).join(' '); };
  const a = say('Can you give me 30 minutes then ring back'); assert(/ring you at/.test(a) && m.done == null && m.rb > s.t + 1700, a); for (let k = 0; k < 150; k++) X.tick(.1);
  let back = null; for (let z = 0; z < 40 && !back && m.done == null; z++) { Sim.run(60); X.tick(1); back = X.st().L.find(l => l.m == m.id && l.di == 'in' && l.st == 'ring'); } assert(back || m.done != null, 'they rang back, or did the safe thing and said so'); if (back) { assert(s.t >= m.x - 900 - 120, 'not before the time they gave'); c = back; X.answer(c.n); for (let k = 0; k < 80; k++) X.tick(.1); say('go to seventy'); for (let k = 0; k < 150; k++) X.tick(.1); assert.equal(m.done, 0); }
  for (const [t, re] of [["I'll ring you back in 10 minutes", /wait to hear from you/], ['send me the details by message', /message you|on its way|Sending/], ['your call', /I’ll go with/], ['not now', /When|time|How long/]]) { s.msg = []; let q = null; for (let z = 0; z < 300 && !q; z++) { Sim.EV.phone('jelly'); q = s.msg.at(-1); } for (const l of X.st().L) if (l.st != 'over') X.hang(l.n); c = null; for (let k = 0; k < 900 && !c; k++) { X.tick(.1); if (k % 10 == 9) Sim.run(1); c = X.st().L.find(l => l.m == q.id && l.di == 'in' && l.st == 'ring'); } X.answer(c.n); for (let k = 0; k < 80; k++) X.tick(.1); const r = say(t); assert(re.test(r), `“${t}”: ${r}`); }
});

test('asking for a notice that is already out gets the truth, not an offer to withdraw it', () => {
  calm(); Sim.run(60); const s = S(); s.nt.EMN = s.t - 600; R.mg = Array.from({ length: 20 }, () => ({ m: -900 })); const id = 'psm'; let c; for (let z = 0; z < 10; z++) { c = X.dial(id); for (let k = 0; k < 100 && c.st == 'ring'; k++) X.tick(.1); if (c.st == 'talk') break; X.hang(c.n); } for (let k = 0; k < 40; k++) X.tick(.1); const a = c.tr.length; X.say(c.n, 'Authorise a margin notice'); for (let k = 0; k < 200; k++) X.tick(.1); const r = c.tr.slice(a + 1).map(q => q[1]).join(' '); assert(/already out/.test(r) && !/withdraw/.test(r), r); assert(s.nt.EMN);
});

test('the music plays the same tune calm or tense, and never a broken note', () => {
  require('./game/music.js'); let k = 0, bad = []; const num = (w, a) => { for (const v of a) if (typeof v == 'number' && !Number.isFinite(v) || typeof v == 'number' && v < 0 && /start|stop|Time/.test(w)) bad.push(w + ' ' + v); k++; }, par = w => { let x = 0; return { get value() { return x; }, set value(v) { num(w, [v]); x = v; }, ...Object.fromEntries(['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime', 'cancelScheduledValues'].map(f => [f, (...a) => { num(w + f, a); if (/expon/.test(f) && !(a[0] > 0)) bad.push(w + ' ramps to ' + a[0]); }])) }; }, count = {}, node = w => () => { count[w] = (count[w] || 0) + 1; const o = { connect: z => z, disconnect() {}, start: (...a) => num(w + 'start', a), stop: (...a) => num(w + 'stop', a) }; for (const p of ['gain', 'frequency', 'detune', 'Q', 'delayTime', 'threshold', 'ratio', 'attack', 'release']) o[p] = par(w + p); return o; };
  const ac = { sampleRate: 8000, currentTime: 0, createBuffer: (c, n) => ({ getChannelData: () => new Float32Array(n) }) }; for (const [f, w] of [['Gain', 'g'], ['BiquadFilter', 'f'], ['Oscillator', 'o'], ['BufferSource', 's'], ['Delay', 'd'], ['DynamicsCompressor', 'c']]) ac['create' + f] = node(w);
  const E = Music.make(ac, {}), run = (T, bars) => { count.o = 0; let t = 1, n = 0; while (n < bars * 16) t += E.step(t, T), n++; return [t / bars, count.o / bars]; }; const calm = run(0, 64), mid = run(.5, 16), red = run(1, 32); run(0, 8); const dark = (b, bars) => { let t = 1, n = 0; while (n < bars * 16) t += E.step(t, b ? .8 : 0, b), n++; return E.now(); }; assert(dark(1, 12).song == 'Lights out' && dark(.3, 12).dark, 'a blackout has its own piece'); for (let k = 0; k < 6; k++) dark(0, 1); assert(!E.now().dark, 'and it ends when the lights are back');
  assert.deepEqual(bad.slice(0, 5), []); assert(k > 5e3); assert(calm[0] > 2.8 && calm[0] < 3.9 && red[0] < 2.6, `bar lengths ${calm[0]} and ${red[0]}`); assert(red[1] > calm[1] * 1.4 && mid[1] > calm[1], `tense is busier: ${calm[1]}, ${mid[1]}, ${red[1]}`); assert(!E.now().tense, 'and it calms down again');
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
  const go = (on, id = 'winter') => { desk(id); const s = S(); let out = 0, n = 0, hi = 0; while (s.t < s.t0 + 4 * 3600) { Sim.run(1); n++; const d = Math.abs(s.f - 50); hi = Math.max(hi, d); if (d > .2) out++; if (on && s.t % 45 == 0) { const e = Sim.need(5) + (50 - s.f) * 1500; if (Math.abs(e) > 200) { R.actor = 'you'; Sim.bulk(e, { any: 1 }); R.actor = null; } } } return [out / n, hi]; };
  const L = ['lowsun', 'dunkel', 'thin'].map(id => go(0, id)), h = L.map(q => q[1].toFixed(2)), a = L[1][0], [b] = go(1, 'dunkel'); assert(L.filter(q => q[1] > .2).length >= 2, 'nobody touched anything for four hours, and the worst on three days was ' + h); assert(b < .01 && b <= a, `out of limits ${(a * 100).toFixed(1)}% idle, ${(b * 100).toFixed(1)}% worked`);
});
require('./test-talk.js')(test, { Sim, desk, talk, clear });

test('every part of the live game is in words, true, and findable', () => {
  desk('winter'); Sim.run(900); const L = Sim.know.all(); assert(L.length > 200, L.length + ' lines'); for (const q of L) assert(/^[A-Z0-9“£]/.test(q.t) && /[.”?]$/.test(q.t) && !/NaN|undefined|\.\./.test(q.t), q.t); assert.equal(new Set(Object.keys(Sim.know.PART)).size >= 18, true);
  for (const [t, re] of [['how full are the norwegian lakes', /Norwegian lakes are \d+%/], ['what frequency are the irish at', /Their frequency’s/], ['how strong is the grid at ifa', /IFA is .*ratio/], ['what is the carbon intensity', /grams of carbon/], ['how full are the batteries', /batteries are \d+% charged/], ['whats the voltage in wales', /Wales is at \d+ kilovolts/], ['how much inertia has scotland got', /Scotland has \d+ of the inertia/]]) assert(re.test(Sim.know.find(t, '', 1)[0].t), t + ' -> ' + Sim.know.find(t, '', 1)[0].t);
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
  require('./game/lines132.js'); require('./game/lines33.js'); for (const k of [132, 33]) { const L = Sim.wires.load(k); assert(L.length > 2500 && L.every(q => q.p.every(Number.isFinite)), k + ' kV lines'); }
});

test('an order by telephone: say it, hear it back, confirm it, and the unit moves', () => {
  desk(); const id = who('Keadby'), i = lit(u => u.n == 'Keadby 2'), c = ring(id); c.p = { ...c.p, how: 'formal' }; let a = tell(c, 'unit 2 down to six hundred please'); assert(c.pend && /Unit 2 to 600 MW/.test(a), a); assert.equal(S().u[i].b, null, 'moved before it was confirmed'); tell(c, 'yes'); assert.equal(Math.round(S().u[i].b), 600); assert(S().ed.some(e => e.i == i && e.k == 'BOAI')); const p0 = S().u[i].p; Sim.run(600); assert(S().u[i].p < p0 - 50, 'the unit did not move');
  tell(c, 'that’s all, bye', 6); assert.equal(c.st, 'over'); const b = ring(id); a = tell(b, 'unit 2 to 50'); assert(/steady is/.test(a), a); a = tell(b, 'unit 2 to 5000'); assert(/tops out/.test(a), a); a = tell(b, 'shut unit 9 down'); assert(/haven’t got/.test(a), a); X.hang(b.n);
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

test('an order is understood however it is worded, and a change of mind after it', () => {
  desk('winter', { seed: 4 }); const G = Grasp, hhmm = Sim.hhmm, eq = (f, L) => { for (const [x, w] of L) { const r = f(x); assert.deepEqual(r && typeof r == 'object' ? [r.act, r.v ?? 0, r.sg ?? 0] : r, w, `“${x}” read as ${JSON.stringify(r)}`); } };
  eq(x => G.cable(x), [['get lnk up to 800 import', ['TO', 800, 1]], ['swing lnk to full import', ['FULL', 0, 1]], ['take everything off lnk', ['ZERO', 0, 0]], ['put lnk into reverse', ['REV', 0, 0]], ['change lnk', null], ['bring lnk back by 200', ['MAG', -200, 0]]]);
  eq(x => G.lineAct(x), [['take ckt out of service', 'out'], ['open the breakers on ckt', 'out'], ['would you mind reinstating ckt', 'in'], ['close ckt back in please', 'in'], ['is ckt out', null], ['what if we take ckt out', null]]);
  eq(x => G.dmAct(x), [['black out 5% of your customers', 'cut'], ['bring demand down by 10%', 'cut'], ['give 10% of them their power back', 'rest'], ['how many are off', null]]);
  /* on the phone to a country: several cables, several steps, and second thoughts */ const c = ring('tso-FR'), P = () => (c.deal.prof || []).map(q => `${q.v}@${hhmm(q.a)}-${hhmm(q.b)}`).join(' '), fresh = () => { c.deal = c.slot = c.lineup = null; };
  const s0 = Math.ceil(S().t / 1800) * 1800 + 7200, [A, B, C] = [0, 7200, 14400].map(d => hhmm(s0 + d)); tell(c, `IFA at 1500 import from ${A} to ${B}, then 800 until ${C}`); assert.equal(P(), `1500@${A}-${B} 800@${B}-${C}`); fresh();
  tell(c, `IFA to 1500 and IFA2 to 400 export from ${A} to ${B}`); assert.equal(P(), `-1500@${A}-${B}`); assert.equal(c.lineup.length, 1); assert.equal(c.lineup[0].P[0].v, -400); tell(c, 'the other way'); assert.equal(c.deal.v, 1500); tell(c, `extend it to ${C}`); assert.equal(P(), `1500@${A}-${C}`); tell(c, 'actually make it 900 MW'); assert.equal(c.deal.v, 900); tell(c, 'only one hour'); assert.equal(c.deal.prof.at(-1).b - c.deal.a, 3600); tell(c, 'book it'); assert.equal(c.deal?.v, -400, 'the second cable comes next'); X.hang(c.n);
  const o = ring('trade'); tell(o, 'stop Moyle'); assert.equal(o.errand?.v, 0); X.hang(o.n); });
test('another country haggles, and a trade is made at the agreed price', () => {
  desk('winter', { seed: 4 }); const q = Sim.contacts().find(c => c.k == 'tso' && c.ic.some(j => M.ic[j].cap * S().ic[j].av - S().ic[j].p > 300)), c = ring(q.id); tell(c, 'can you sell me 300 MW?', 22); assert(c.deal, c.tr.map(t => t[1]).join(' | ')); const ask = c.deal.px; tell(c, 'too expensive'); assert(c.deal.px < ask); tell(c, 'deal'); assert(S().ic.some(x => x.tr.some(t => t.mw > 100)), 'no trade');
});

test('every caller understands every one of their own answers', () => {
  const bad = /undefined|NaN|\[object|null|\{\w+\}/; let n = 0; for (const id of ['winter', 'xmas', 'wc90', 'beast']) { desk(id); for (const k of Sim.CALLS) for (const j of [0, 1, 2]) { clear(); Sim.EV.phone(k); const m = S().msg.at(-1); if (!m || m.done != null || !m.ch[j]) continue; talk(1); const c = S().ph.L.find(c => c.m == m.id); assert(c, k + ' never rang'); X.answer(c.n); talk(8); tell(c, 'why is that?', 3); tell(c, m.ch[j][0]); X.hang(c.n, 1); n++; assert.equal(m.ch[m.done]?.[0], m.ch[j][0], k); for (const t of c.tr) assert(!bad.test(t[1]), t[1]); if (S().black) desk(id); } }
  assert(n > 150, n + ' calls'); desk(); for (const a in CAST.arcs) CAST.arcs[a].steps.forEach((d, s) => d.ch.forEach((h, j) => { clear(); S().ph.arcs = [{ a, s, t: 0 }]; S().t -= S().t % 10; Sim.desk(); const m = S().msg.at(-1); talk(1); const c = S().ph.L.find(c => c.m == m.id); X.answer(c.n); talk(11); tell(c, h[0]); X.hang(c.n, 1); assert.equal(m.done, j, `${a} ${s}: ${h[0]}`); assert.equal(X.rel['arc:' + a].s, s + 1); for (const t of c.tr) assert(!bad.test(t[1]), t[1]); }));
});

test('a desk run by telephone does well, and an empty chair does not', () => {
  const go = on => { desk('first', { hours: 6 }); const s = S(); let busy = 0; while (s.t < s.tend) { Sim.run(1); X.tick(1); if (!on) continue; const l = X.active(); if (!l && s.t > busy) { const e = (R.needv = Sim.need(5)) + (50 - s.f) * 1500; if (Math.abs(e) < 400) continue; const b = X.sheet(e, 6).filter(q => q.min < 14)[0]; if (b) X.dial(b.id).v = Math.sign(e) * Math.min(Math.abs(e), b.mw); } else if (l?.st == 'menu' && !l.k1) l.k1 = 1, X.key(l.n, '1'); else if (l?.st == 'talk' && !l.q.length) { if (!l.said) l.said = 1, X.say(l.n, `can you ${l.v > 0 ? 'give me' : 'come down'} ${Math.round(Math.abs(l.v))} MW${l.v > 0 ? ' more' : ''}`); else if (l.mis) X.say(l.n, 'no'), l.said = 0; else if (l.pend || l.offer) X.say(l.n, 'yes'); else X.hang(l.n), busy = s.t + 120; } } return Sim.report().score; };
  const idle = go(0), used = go(1); assert(used > idle + 12 && used > 60, `idle ${idle}, ringing people ${used}`);
});

test('the shift of the day, goals, awards, the paper and the panel', () => {
  const d = new Date(2026, 11, 16), a = Career.day(d); assert.deepEqual(a, Career.day(d)); assert.notEqual(a.cfg.seed, Career.day(new Date(2026, 11, 17)).cfg.seed); for (let k = 0; k < 40; k++) { const q = Career.day(new Date(2026, 0, 1 + k * 9)); assert(q.n && q.cfg.t > 0 && q.cfg.hours == 3); }
  Sim.newGame(a.cfg); S().hand = 1; X.st(); Career.pick(); assert.equal(Career.goals().length, 3); Sim.run(3 * 3600); const r = Sim.report(), car = { hist: [1], n: 0 }; assert(Career.award(car, r, {}, 0).length >= 1); assert(Career.paper(r).head); assert.equal([...Career.share(S(), r).split('\n')[1]].length, 12); Career.streak(car, '2026-12-16'); Career.streak(car, '2026-12-17'); assert.equal(car.streak, 2); Career.streak(car, '2026-12-20'); assert.equal(car.streak, 1);
  assert(!X.exam, 'no exam by telephone');
});

test('everything that is out has one cause, and everybody gives the same one', () => {
  desk('winter', { rate: 0 }); const nth = (n, h) => { const i = M.u.findIndex(u => u.n == n); Object.assign(S().u[i], { st: 2, p: 300 }); Sim.trip(i, h * 60, 1); return i; }, a = nth('Drax 2', 90), b = nth('Drax 3', 30); { const u = S().u[M.u.findIndex(u => u.n == 'Drax 1')]; Object.assign(u, { st: 2, p: 500, tb: 0 }); delete u.pl; } /* one of the four is running, whatever the dice say */ assert(Sim.why('u', a).fresh, 'the cause was known at once'); assert(/don’t know yet/.test(Sim.outSay(Sim.why('u', a), 'why'))); for (const i of [a, b]) S().u[i].off -= 7200;
  const W = i => Sim.why('u', i).why, c = ring(who('Drax')); c.p = { ...c.p, how: 'plain' }; let t = tell(c, 'Why is Unit 2 down'); assert(t.includes(W(a)), t); t = tell(c, 'I said WHY is it down'); assert(t.includes(Sim.why('u', a).short) || t.includes(W(a)), 'asked twice: ' + t); t = tell(c, '3?'); assert(t.includes(W(b)), 'the other unit: ' + t); t = tell(c, 'Why is it down'); assert(t.includes(W(b)) || t.includes(Sim.why('u', b).short), 'it: ' + t); t = tell(c, 'when is it back'); assert(/\d\d:\d\d/.test(t), t); t = tell(c, 'how long has it been off'); assert(/2 hours/.test(t), t); t = tell(c, 'why is unit 1 broken'); assert(/isn’t|not/.test(t), t); X.hang(c.n, 1);
  const n = ring('nbe'); t = tell(n, 'why is drax 2 off'); assert(t.includes(W(a)), t); t = tell(n, 'which units are out'); assert(/units out altogether/.test(t), t); X.hang(n.n, 1); for (const i in S().ck) assert(Sim.why('ck', i).why, 'a line is out for no reason'); M.u.forEach((m, i) => { const q = Sim.why('u', i); if (q) assert(q.short && q.why && q.doing && q.who, m.n); });
  const h = Sim.hurry(a); assert(h.no || h.t < S().u[a].tb && h.cost > 0); if (!h.no) { Sim.act('hurry', a); assert.equal(S().u[a].tb, h.t); assert(Sim.hurry(a).no, 'hurried twice'); }
  /* a station that numbers its units 21 and 31 knows what “unit 2” means */ const p = M.u.findIndex(u => u.n == 'Pembroke 21'); Object.assign(S().u[p], { st: 2, p: 300 }); Sim.trip(p, 900, 1); S().u[p].off -= 7200; const d = ring(who('Pembroke')); t = tell(d, 'why is unit 2 off'); assert(t.includes(W(p)), t);
});

test('a caller names the unit, knows which one when asked, and hears 60 as per cent', () => {
  desk('winter', { rate: 0 }); let m; for (let z = 0; z < 300 && !m; z++) { clear(); Sim.EV.phone('defect'); const q = S().msg.at(-1); if (q && /Drax|Keadby|Grain|Pembroke|Staythorpe/.test(q.from)) m = q; } assert(m); const i = m.ch[0][1][0][1]; talk(1); const c = S().ph.L.find(c => c.m == m.id); X.answer(c.n); talk(8); assert(c.tr.some(q => q[1].includes(M.u[i].n)), 'never said which unit'); for (const q of ['Which unit?', 'which one']) { const t = tell(c, q); assert(t.startsWith(M.u[i].n), `${q}: ${t}`); } const t = tell(c, 'drop it to 60 then'); assert(/sixty/.test(t), t); X.hang(c.n, 1); talk(30); assert(Sim.lim(i), 'nothing was done'); assert(Math.abs(Sim.lim(i).hi / M.u[i].cap - .6) < .02);
});

test('whoever rings can answer for what they rang about: which, how much, since when, is it safe, what do you need', () => {
  desk('winter', { rate: 0 }); Sim.run(900); let n = 0; const call = k => { clear(); for (let z = 0; z < 40; z++) { Sim.EV.phone(k); if (S().msg.at(-1)) break; } const m = S().msg.at(-1); if (!m) return null; for (let y = 0; y < 20; y++) { talk(1); const c = S().ph.L.find(c => c.m == m.id); if (c?.st == 'ring') { X.answer(c.n); talk(8); return [c, m]; } } return null; };
  for (const k of Object.keys(X.cases.CASE)) { const q = call(k); if (!q) continue; const [c, m] = q, F = X.facts(m), seen = [];
    for (const [t, re] of [['say that again', new RegExp(m.txt.slice(0, 18).replace(/[^a-z ]/gi, '.'))], ['since when', /ago|since|hasn’t|haven’t|just come|night|signed off|sun|all night|grumbling|work began|one after another|went up/i], ['how much would we lose', /\d|nothing|no power|nobody can say/i], ['is it safe', /safe|hurt|all fine|not while|no\. they’re|probably|for people|for now|it is now|swallow|eels/i], ['what do you need from me', /“/], ['has this happened before', /./], ['what is your number', /\d{3,}/]]) { if (c.st != 'talk') break; const a = tell(c, t); if (t == 'what do you need from me' && m.ch.length < 2) continue; assert(re.test(a), `${k}, “${t}”: ${a}`); for (const f of ['who', 'risk', 'advice', 'cost']) if (F?.[f] && t != 'is it safe') assert(!a.startsWith(String(F[f]).split('|')[0].slice(0, 30)), `${k}: “${t}” got the ${f} fact: ${a}`); assert(!seen.includes(a), `${k} said the same to two questions: ${a}`); seen.push(a); n++; } X.hang(c.n, 1); talk(1); }
  assert(n > 90, n + ' answers'); /* and an order they refused */
  const i = M.u.findIndex((u, i) => /^Drax [1-4]$/.test(u.n) && S().u[i].st == 2 && !Sim.lim(i)); S().u[i].p = 400; clear(); R.actor = 'you'; Sim.act('boa', i, 500); R.actor = null; const e = S().ed.find(e => e.i == i && e.k == 'BOAI'); Sim.LATER.nay(e.t, i, 500); const m = S().msg.at(-1); let c; for (let y = 0; y < 30 && !c; y++) { talk(1); c = S().ph.L.find(c => c.m == m.id && c.st == 'ring'); } X.answer(c.n); talk(8); assert(tell(c, 'which unit').includes(M.u[i].n)); assert(/500/.test(tell(c, 'what did I ask for'))); assert(/Unit/i.test(tell(c, 'are the others ok')));
});

test('a question with an “if” in it is never an order, and some faults really are mended sooner standing still', () => {
  desk('winter', { rate: 0 }); const ix = n => M.u.findIndex(u => u.n == n), set = (n, id, why, o) => { const i = ix(n); S().u[i].st = 2; if (!M.u[i].st) S().u[i].p = Math.max(S().u[i].p, 400); Sim.limit(i, { tb: S().t + 7200, id, why, ...o }); return i; }, d = set('Dinorwig 3', 'vane', 'a stuck guide vane', { lo: -42 }), id = who('Dinorwig'); const c = ring(id); let t = tell(c, 'Can you get the issue on Unit 3 fixed faster if it\'s shut down'); assert(!c.pend, 'taken as an order: ' + t); assert(/Yes\. .*instead of/.test(t), t); t = tell(c, 'yes'); assert(/coming off/.test(t), t); assert(Sim.lim(d).tb < S().t + 5400 && Sim.lim(d).hi === 0, 'not mended any sooner'); X.hang(c.n, 1); Sim.run(300); assert(Math.abs(S().u[d].p) < 5, 'still running at ' + S().u[d].p); Sim.run(5400); assert(!Sim.lim(d), 'never mended');
  set('Drax 1', 'fuel', 'a blocked fuel belt', { hi: 420 }); const D = who('Drax'); for (const q of ['would unit 2 be any trouble if I shut it down', 'what happens if I take unit 2 off', 'if I shut unit 2 down how long would it take to come back', 'could you do 200 more if I needed it', 'can you fix unit 1 quicker if I bring it down', 'will it be a problem if I bring unit 2 down to 400', 'what if unit 2 trips', 'is it better if we switch unit 1 off', 'how much would we lose if unit 2 went off', 'would it help if I took 100 off you', 'can unit 2 go to zero if I ask you to later', 'do you mind if I ring back later', 'is it ok if we leave it there', 'if I gave you an hour could you stop unit 2']) { const c = ring(D); c.p = { ...c.p, how: 'plain' }; const a = tell(c, q); assert(!c.pend, `“${q}” became an order: ${a}`); assert(a && !/undefined|NaN|confirm|that right\?/i.test(a), `“${q}”: ${a}`); X.hang(c.n, 1); talk(1); }
  for (const q of ['take unit 2 down to 500 if possible', 'can you go to 500 on unit 2 if you can', 'see if you can get unit 2 down to 500', 'unit 2 to 500 if that’s ok']) { const c = ring(D); tell(c, q); assert(c.pend?.length, `“${q}” was not taken as an order: ` + c.tr.at(-1)[1]); X.hang(c.n, 1); talk(1); }
});

test('three hundred things said in any order: nobody crashes, goes silent or talks rubbish', () => {
  desk('winter', { rate: 0, seed: 77 }); const on = M.u.filter((m, i) => S().u[i].st == 2 && [1, 3, 10].includes(m.t)); for (let k = 0; k < 10; k++) Sim.trip(on[k * 3 % on.length].i, 600, 1); Sim.run(1500); let r = 4242; const rnd = () => (r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, pick = L => L[Math.floor(rnd() * L.length)], C = Sim.contacts(); X.strict = 1;
  const Q = 'why|why?|3?|and unit 2?|unit 1|when|how long|I said WHY is it down|thats not what i asked|no|yes|what about the other one|sorry?|2|400|to 400|up a bit|more|less|is it|so?|stop|hold|off|all of them|neither|give me 100 more|come down 50|whats wrong|whats your output|who are you|how many homes are off|arm the intertrip|call 100 of quick reserve|why is it out|what is inertia|any faults|swap them|the first one|half|double it|never mind|how much can you spare|bring it back|can you hurry it up|is it serious|which one|what do you mean|arm 400 on b6|minus 200|go to zero|1 and 2|put it back|when did it trip'.split('|');
  let n = 0; try { for (let z = 0; z < 40 && n < 300; z++) { const c = X.dial(pick(C).id); for (let k = 0; k < 40 && c.st == 'ring'; k++) talk(1); if (c.st == 'menu') X.key(c.n, '1'); talk(5); for (let k = 0; k < 12 && c.st == 'talk'; k++) { const q = pick(Q), a = c.tr.length; X.say(c.n, q); n++; talk(5); for (let y = 0; y < 20 && c.q.length; y++) talk(1); const t = c.tr.slice(a + 1).filter(q => !q[0]).map(q => q[1]).join(' '); if (c.st == 'talk') assert(t, `${c.nm} said nothing to “${q}”`); assert(!/undefined|NaN|\[object|null/.test(t), `“${q}”: ${t}`); } if (c.st != 'over') X.hang(c.n, 1); talk(1); } } finally { X.strict = 0; } assert(n >= 250, n + ' said');
});

test('reserve is there when it is called, and an intertrip fires before the lines overload', () => {
  calm({ t: Sim.utc(2027, 1, 19, 10), hours: 6 }); X.st(); const O = Sim.ops; assert(O.held('QR', 1) > 350 && O.held('SR', 1) > 1200, 'bought ' + O.held('QR', 1)); S().auto.energy = 0; Sim.run(60); const m0 = R.mech; assert.equal(Sim.act('callR', 'QR', 300), ''); Sim.run(75); assert(R.mech - m0 > 200, `a minute later ${(R.mech - m0).toFixed(0)} MW`); assert(O.held('QR', 1) < 320, 'called and still counted as waiting'); assert.equal(Sim.act('callR', 'QR', 0), ''); assert(Sim.act('callR', 'XX', 5)); const c = ring('nbe'); assert(/called/.test(tell(c, 'call 100 of quick reserve'))); X.hang(c.n, 1);
  calm({ t: Sim.utc(2027, 2, 24, 11), seed: 235, reg: 'zonal', hours: 6, blim: { B5: 2, B4: 3, B2: 3, B1a: 3, B7a: 2, B8: 2 } }); Sim.run(60); const k = M.bd.findIndex(b => b.n == 'B6'), l0 = R.bl[k]; assert.equal(Sim.act('arm', 'B6', 600), ''); const g = O.mwOf(k); assert(g > 300 && g < 640, 'armed ' + g); assert(R.bl[k] - l0 > g * .8, 'the limit did not rise'); const L = S().arm.B6.L.slice(), e = M.bd[k].cut.find(q => !S().ck[q[0]] && !M.no[q[0]]); Sim.ckFault(e[0], 'lightning', 1); assert(L.every(i => S().u[i].st == 3), 'the wind farms stayed on'); assert(!S().arm.B6); assert(/intertrip/.test(Sim.why('u', L[0]).why));
  Sim.run(1800); const C = Sim.card(); assert.equal(C.length, 7); for (const q of C) assert(!/NaN|undefined/.test(q.join()), q[0]); const D = Sim.debrief(); assert(Array.isArray(D.L)); Sim.load(Sim.save()); Sim.run(60); sane('after loading');
});

test('you take a balanced desk, the five-minute figure comes true, the other desks keep their own books, and nobody on the list says no', () => {
  const day = Career.day(new Date(Date.UTC(2026, 11, 18, 12))).cfg; Sim.newGame({ ...day, auto: { ...(day.auto || {}), energy: 0 } }); Sim.takeOver(0); const gap = () => S().dem - R.mech; assert(Math.abs(gap()) < 60, 'handed over ' + gap()); Sim.run(10); assert(Math.abs(gap()) < 150, 'ten seconds later ' + gap());
  const q = [], miss = []; let books = 0, no = 0, sent = 0; for (let m = 1; m <= 80; m++) { Sim.run(60); if (q.length == 5) { const [said, n2] = q.shift(); miss.push(Math.abs(said - gap() + S().n2 - n2 * Math.exp(-.5))); } /* less what nobody could have foreseen */ q.push([Sim.need(5), S().n2]); if (m > 15 && Math.abs(R.sq) > 900) books++; if (m % 20 == 0) { const g = Sim.need(5); let l = Math.abs(g); for (const z of X.sheet(g, 8)) { if (l < 30) break; const v = Math.min(l, z.mw); if (Sim.act('send', z.id, Math.sign(g) * v)) no++; else l -= v, sent++; } q.length = 0; } }
  const avg = miss.reduce((a, b) => a + b, 0) / miss.length; assert(avg < 300 /* the northern lines are often full, and each time colleagues act on them something moves that nobody announced */, 'the figure is out by ' + Math.round(avg) + ' MW as a rule'); assert(books < 8, 'the other desks were over 900 MW out for ' + books + ' minutes'); assert(sent > 3 && !no, no + ' on the list said no');
  while (S().t % 1800 != 1680) Sim.run(1); const was = Sim.save(); Sim.need(5); assert.equal(Sim.save(), was, 'looking ahead changed something');
  const hand = d => { const c = Career.day(new Date(Date.UTC(2026, 11, d, 12))).cfg; Sim.newGame({ ...c, auto: { ...(c.auto || {}), energy: 0 } }); Sim.takeOver(0); }, up = () => S().u.reduce((a, u, i) => a + (u.st == 2 && M.u[i].H ? M.u[i].cap : 0), 0); hand(22); const c0 = up(); Sim.run(600); assert(up() > c0 * .9, `plant let go at the handover: ${Math.round(c0)} MW running, then ${Math.round(up())}`); for (const d of [15, 19]) { hand(d); R.mg.forEach((q, k) => assert(q.m > -300 || S().pl.ic.reduce((a, c) => a + c[k], 0) > -300, `${d} December: power sold abroad while the country is ${-q.m} MW short`)); }
});

test('losing any big substation, with the boosters tapped and lines out for work, never sends the sums wild', () => {
  calm(); let z = 7; const rnd = () => (z = z * 16807 % 2147483647) / 2147483647, sp = JSON.stringify(S().sp), ck = JSON.stringify(S().ck); let n = 0; G.nodes.forEach((q, i) => { if (q[2] != 400 || M.adj[i].length < 3 || S().nd[i]) return; S().ck = JSON.parse(ck); S().sp = JSON.parse(sp); for (let k = 0; k < 14; k++) { const c = Math.floor(rnd() * M.C); if (!M.no[c] && G.nodes[M.a[c]][2] >= 275) S().ck[c] = { w: 'P', tb: 9e9 }; } for (const k in M.qb) S().qb[k] = { tap: 1 + Math.floor(rnd() * 39), to: 20 }; S().nd[i] = 9e9; R.topo = 1; R.th.fill(0); Sim.flows(1); assert(R.fl.every(f => Math.abs(f) < 15000), q[1]); delete S().nd[i]; n++; }); assert(n > 80, n + ' tried');
});

test('a station that has refused can say when, why, how much and no, however it is asked', () => {
  const ask = (re, t) => { for (let z = 0; z < 80; z++) { if (!z) { desk('winter'); S().cfg.ease = 0; Sim.run(60); } const i = M.u.findIndex((m, i) => /Grain|Pembroke|Saltend/.test(m.n) && S().u[i].st == 2 && S().u[i].p > 5), u = S().u[i], to = Math.round(Math.min(M.u[i].cap, u.p + 40)); delete u.lm; S().msg = S().msg.filter(m => !m.fx); if (!z) { R.actor = 'you'; Sim.act('boa', i, to); R.actor = null; } const e = S().ed.findLast(e => e.i == i); u.b = to; e.st = 'RW'; Sim.LATER.nay(e.t, i, to); const m = S().msg.find(m => m.fx); if (!re.test(m.txt)) continue; let c = null; for (let y = 0; y < 90 && !c; y++) { talk(1); c = X.st().L.find(l => l.m == m.id && l.st == 'ring'); } X.answer(c.n); talk(6); return [tell(c, t), m, u]; } throw Error('never refused like that: ' + re); };
  for (const t of ['When can you move it', 'when?', 'when can I have it', 'how soon', 'what time', "what's the earliest", 'will it be long', 'how long do you need', 'can you do it later', 'ETA?', 'How long will it take?', 'how long is that going to take', 'how much time', 'how long do i have to wait']) { const [a, m, u] = ask(/two people working/, t); assert(a.includes(Sim.hhmm(m.back)), t + ': ' + a); assert.equal(u.b, null, t + ' moved it'); }
  for (const t of ['why not', 'what is stopping you', 'what are they doing in there']) { const [a] = ask(/two people working/, t); assert(/permit|inside|people|working/i.test(a), t + ': ' + a); }
  { const [a, , u] = ask(/cooling fan/, 'fine, stay where you are'); assert(/stays where it is/.test(a), a); assert.equal(u.b, null, 'told to stay, and moved'); } { const [a] = ask(/two people working/, 'just move it'); assert(/can’t/.test(a), a); } });

test('“max output” and “all” at quick plant mean every unit that is ready; at slow plant, the ones running', () => {
  const set = (re, on) => { desk('winter'); for (const i of M.u.map((m, i) => i).filter(i => /^Ffestiniog 4$/.test(M.u[i].n))) Object.assign(S().u[i], { st: 3, tb: 9e12, p: 0, b: null }); const U = M.u.map((m, i) => i).filter(i => re.test(M.u[i].n)); U.forEach((i, k) => Object.assign(S().u[i], on(k) ? { st: 2, p: 20, b: null, ton: -1e9, e: (M.u[i].em || 0) * .9 } : { st: 0, p: 0, b: null, tof: -1e9, e: (M.u[i].em || 0) * .9 })); return U; };
  const said = (id, ...L) => { const c = ring(id); let a = ''; for (const t of L) a = tell(c, t); X.hang(c.n, 1); return a; };
  for (const t of ['max output please', '90 from all', 'all to 90', 'all three to 90']) { const U = set(/^Ffestiniog [1-3]$/, k => !k); { const a = said(who('Ffestiniog'), t); assert(/all three units to 90/i.test(a), t + ': ' + a); } }
  set(/^Ffestiniog [1-3]$/, k => !k); assert(/all three units to 50/i.test(said(who('Ffestiniog'), 'unit 1 to 50', 'no, all of them')), 'no, all of them');
  for (const [t, re] of [['1 and 2 to -90', /units 1 and 2 pumping at 90 MW each/i], ['both pump at 60', /pumping at 60 MW each/i], ['1 and 2 to -100', /pump at 90 at most.*90 on both/i], ['1 and 2 to minus 100', /pump at 90 at most/i], ['pump 150', /pumping at 90 MW and unit 2 pumping at 60/i]]) { set(/^Ffestiniog [1-3]$/, k => !k); const a = said(who('Ffestiniog'), t); assert(re.test(a), t + ': ' + a); }
  const P = set(/^Pembroke/, k => k < 2), a = said(who('Pembroke'), 'max output please'); assert(/units? \d+ to \d+ MW and unit \d+ to \d+ MW, so/i.test(a) && !/three|four|five/.test(a), 'a cold gas unit was started for max: ' + a); });

test('planning twice at the same moment changes nothing: the other desks’ work is not done again every half hour', () => {
  desk('gale', { rate: 0 }); Sim.run(5400); const t = Math.floor(S().t / 1800) * 1800 + 60; const sum = () => M.disp.concat(M.sto).reduce((a, i) => a + Sim.fpn(i, S().t), 0); while (S().t % 1800 != 60) Sim.run(1); Sim.plan(); const a = sum(); Sim.plan(); Sim.plan(); const b = sum(); assert(Math.abs(a - b) < 400, `${a.toFixed(0)} MW became ${b.toFixed(0)}`);
});

test('the new shifts, their goals and every job make sense', () => {
  const ids = ['thin', 'volts', 'gale', 'trouble', 'nov6']; for (const id of ids) { const x = Sim.SCN.find(s => s.id == id); assert(x, id); desk(id); X.st(); Career.pick(); assert.deepEqual(S().goals, x.cfg.goals, id); Sim.run(5400); sane(id); for (const g of Career.goals()) assert(g.txt && !/undefined|NaN/.test(g.txt + g.how), g.k); for (const k in Sim.JOBS) { const J = Sim.JOBS[k], a = J.make(); if (!a) continue; const t = J.txt(a) + J.how(a) + JSON.stringify(J.go(a)); assert(!/undefined|NaN|null/.test(t), `${id} ${k}: ${t}`); for (const q of J.go(a)) if (q.act) assert(Sim.A[q.act[0]], q.act[0]); } }
  desk('thin', { rate: 0, auto: { energy: 0, strategy: 0 } }); Sim.run(120); assert(R.E < 102e3, 'not thin: ' + R.E); S().sy.forEach((v, i) => v || Sim.act('sync', i, 1)); Sim.run(600); assert(R.E > 102e3, 'compensators were not enough: ' + R.E); assert(new Set(Career.AW.map(a => a[0])).size == Career.AW.length, 'two awards with one name');
});

test('lessons: every step can be read, and doing what it says finishes it', () => {
  const run = (id, DO) => { const L = Sim.lesson(id); Sim.newGame(L.cfg()); if (L.hand) Sim.takeOver(2); else S().hand = 0; X.st(); S().les = { id, k: 0, m: {}, t: S().t }; L.steps.forEach((q, k) => { S().les.k = k; S().les.t = S().t; q.go?.(); const t = typeof q.t == 'function' ? q.t() : q.t; assert(t.length > 5 && !/undefined|NaN|null/.test(t), `${id} ${k}: ${t}`); if (!q.ok) return; DO[k]?.(); let d = 0; for (let n = 0; n < 1000 && !(d = q.ok()); n++) { X.tick(1); Sim.run(1); } assert(d, `${id}: stuck at “${t.slice(0, 60)}”`); }); };
  assert.equal(Sim.LESSONS.length, 7); run('inertia', { 5: () => [6, 7, 8, 9, 10, 11, 14, 20].forEach(i => Sim.act('sync', i, 1)) }); run('lines', { 2: () => Sim.act('constrain', M.bd.findIndex(b => b.n == 'B6'), 500), 4: () => { Sim.act('relAll', 'B6'); Sim.act('arm', 'B6', 800); } });
  run('reserve', { 4: () => { Sim.run(16); Sim.act('callR', 'QR', 400); }, 5: () => { const q = Sim.quote(450); R.actor = 'you'; Sim.act('sendAll', q.L.map(q => [q.i, q.to])); R.actor = null; }, 7: () => Sim.act('callR', 'QR', 0) });
});

test('“didn’t make sense” notes what was said and what was true, without your name', () => {
  desk(); const id = who('Drax'), c = ring(id); tell(c, 'is unit 2 ok'); const t = Sim.oddText(id, c.tr.concat([[1, 'this is Persephone here', 0]]), { me: 'Persephone', view: 'engineer' }); assert(/is unit 2 ok/.test(t) && /Drax 2: /.test(t) && /Frequency \d/.test(t) && /How the last thing/.test(t)); assert(!/Persephone|undefined|NaN/.test(t), t); for (const q of Sim.contacts().filter((_, i) => i % 9 == 0)) assert(!/undefined|NaN/.test(Sim.oddText(q.id, [[1, 'hello', 0]])), q.id);
});
Promise.all(later).catch(e => { console.error(e); process.exit(1); });
