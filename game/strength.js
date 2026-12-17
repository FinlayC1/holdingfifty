/* How stiff the grid is, and where.
   Inertia: every synchronous machine, compensator and motor, region by region. What people are using matters: a steelworks spins, a car charger does not.
   Swings: when something trips, the machines nearest feel it first and the regions rock against each other before they settle. Relays on small generators act on what they feel locally.
   Strength: the fault level at the places that depend on it. A short circuit drags voltage down for miles, and older converters stumble when it does.
   Figures: NESO Frequency Risk and Control Report 2025 (102 GVA.s minimum, 0.5 Hz/s, 1,800 MW loss) and its 2026 supplement (relays still on old settings).
   How much inertia each use of power carries is an estimate, fitted to 1.15 s per MW of demand on average, which is what the game has always used. No DOM. */
(function () {
'use strict';
const { M, R, G, T, ZN, CTRY, clamp, hash, log } = Sim, { max, min, abs, round, floor, PI, sqrt } = Math, S = () => Sim.S, Z = ZN.length, yr = () => M.E ? M.E.yr : 2027;

/* ---------- inertia in the demand ---------- */
/* seconds of stored energy for each MW in use, in the order of Sim.loads.SEC: homes, heating, cars, shops, industry, public buildings, data centres, trains, farms and water, losses */
const HS = [.3, .22, 0, .8, 2.3, .65, .35, .5, 1.6, 0], HE = { 1: 5, 2: 3, 3: 4, 4: 3, 5: 2, 9: 3, 13: 2, 14: 3, 15: 3.5 }; // and of small generators behind the meter that really turn
/* reactive power drawn for each MW in use. Motors and old lighting take it, electronics do not */
const QS = [.05, .1, .02, .27, .5, .22, .12, .18, .48, .4];
function refresh() { // once a minute: what each region is using, and so how it behaves
  const s = S(), hd = R.hd = new Float64Array(Z), q = R.zq = new Float64Array(Z), d = R.zd = new Float64Array(Z), g = R.zg = new Float64Array(Z); if (!Sim.loads || !(s.dem > 100) || s.black && !s.black.main) { hd.fill(1.15); q.fill(.2); for (let z = 0; z < Z; z++) d[z] = M.zsh[z]; R.hdn = 1.15; return; }
  M.s.forEach((m, i) => { if (m.z >= 0 && HE[m.t]) g[m.z] += R.so[i] * HE[m.t] * 1.15; }); let D = 0, E = 0; const c = Sim.loads.now();
  for (let z = 0; z < Z; z++) { const v = Sim.loads.zsec(z, c); let t = 0, h = 0, x = 0; for (let k = 0; k < v.length; k++) t += v[k], h += v[k] * HS[k], x += v[k] * QS[k]; const sv = s.z[z].sv; d[z] = t * sv; hd[z] = t ? h / t : 1; q[z] = t ? x / t : .2; D += d[z]; E += (h + g[z]) * sv; } for (let z = 0; z < Z; z++) { hd[z] += d[z] ? g[z] / d[z] : 0; d[z] /= D || 1; } R.hdn = D ? E / D : 1.15; }
Sim.loadInertia = ez => { if (!R.hd || R.hdT !== floor(S().t / 60)) { R.hdT = floor(S().t / 60); refresh(); } let e = 0; const D = S().dem; for (let z = 0; z < Z; z++) { const x = D * R.zd[z] * R.hd[z]; ez[z] += x; e += x; } return e; };
Sim.loadQ = () => { if (!R.zq) refresh(); return R.zq; };

/* ---------- regions swinging against each other ---------- */
/* How far apart two regions are electrically, per MW: the circuits between them in parallel, then the shortest way round. Only the circuits that cross the border are counted, and middle to middle is about three times as far */
const FAR = 3;
function apart() { if (R.apT === R.fc && R.ap) return R.ap; R.apT = R.fc; const k = Array.from({ length: Z }, () => new Float64Array(Z)); for (let i = 0; i < M.C; i++) if (!S().ck[i] && !M.no[i]) { const a = M.nz[M.a[i]], b = M.nz[M.b[i]]; if (a != b) k[a][b] += M.y[i] / FAR, k[b][a] += M.y[i] / FAR; } R.kz = k; const x = k.map((r, a) => Array.from(r, (v, b) => a == b ? 0 : v ? 1 / v : 1)); for (let m = 0; m < Z; m++) for (let a = 0; a < Z; a++) for (let b = 0; b < Z; b++) x[a][b] = min(x[a][b], x[a][m] + x[m][b]); return R.ap = x; }
const mach = z => 2.25 / max(300, R.Ez?.[z] || 300); // the reactance of the machines and their transformers, from their size (0.45 per unit, 5 s)
Sim.jolt = (z, mw) => { if (R.quiet || S().black || abs(mw) < 20 || z == null) return; const x = apart(), w = ZN.map((_, y) => 1 / (mach(y) + x[z][y])), t = w.reduce((a, b) => a + b, 0); R.sw ??= { x: new Float64Array(Z), d: new Float64Array(Z), p: new Float64Array(Z), o: [], z, pk: 0, t: S().t }; R.sw.t = S().t; R.sw.z = z; for (let y = 0; y < Z; y++) R.sw.p[y] -= mw * w[y] / t; };
/* A fiftieth of a second at a time, only while something is ringing. x is how far each region's frequency stands from the national figure */
Sim.sway = f0 => { const w = R.sw, s = S(); if (!w) return; if (s.black) { R.sw = null; return; } const E = R.Ez, tot = E.reduce((a, b) => a + b, 0) || 1, k = R.kz || (apart(), R.kz), dt = .02, K = k.map((r, a) => Array.from(r, (v, b) => v && a != b ? 1 / (1 / v + mach(a) + mach(b)) : 0)), r = R.rz ??= new Float64Array(Z);
  for (let n = 0; n < 50; n++) { let sp = 0; for (let z = 0; z < Z; z++) sp += w.p[z]; for (let z = 0; z < Z; z++) { let a = w.p[z] - sp * E[z] / tot; for (let y = 0; y < Z; y++) if (K[z][y]) a -= K[z][y] * (w.d[z] - w.d[y]); const e = max(300, E[z]); w.x[z] += (a * 25 / e - w.x[z] * .9) * dt; if (abs(w.x[z]) > w.pk) w.pk = abs(w.x[z]); } for (let z = 0; z < Z; z++) w.d[z] += 2 * PI * w.x[z] * dt, w.p[z] *= .9985; const f = f0 + (s.f - f0) * (n + 1) / 50; w.o.push(Float64Array.from(w.x, v => v + f)); if (w.o.length > 25) { const o = w.o.shift(); for (let z = 0; z < Z; z++) { const v = (w.o[24][z] - o[z]) * 2; if (abs(v) > abs(r[z])) r[z] = v; } } } // rate of change over half a second, as the relays measure it
  let big = 0; for (let z = 0; z < Z; z++) big = max(big, abs(w.x[z])); if (s.t - w.t < 12) mains(); if (s.t - w.t > 25 && big < 2e-3) { s.lsw = { t: w.t, z: w.z, r: Array.from(r, v => round(v * 1e3) / 1e3), pk: round(w.pk * 1e3) }; R.sw = null; r.fill(0); } };
/* Small generators that cut themselves off when frequency moves too fast where they are. Nearly all were reset to 1 Hz/s by 2023; these are what NESO believes is left, MW in the country */
const OLD = [[.125, 54], [.2, 20], [.5, 100]];
function mains() { const s = S(); if (yr() < 2023 || R.quiet) return; const T0 = s.lom ??= {}, r = R.rz; let mw = 0; const where = []; for (let z = 0; z < Z; z++) { let m = 0; for (const [lim, all] of OLD) if (abs(r[z]) > lim && s.t - (T0[z + ':' + lim] || -1e9) > 900) T0[z + ':' + lim] = s.t, m += all * M.zsh[z] * clamp(R.embS / 9000, .3, 1); if (abs(r[z]) > 1 && s.t - (T0[z + ':1'] || -1e9) > 900) { T0[z + ':1'] = s.t; let e = 0; for (let n = 0; n < M.N; n++) if (M.nz[n] == z) e += R.en[n]; m += e * .6; } if (m > 1) mw += m, where.push([z, m]); }
  mw = round(mw); if (mw < 5) return; s.pk.push({ t: s.t, mw, d0: 0, pre: 1, dk: 25, f: 1, s: 1 }); s.dem += mw; const w = where.sort((a, b) => abs(r[b[0]]) - abs(r[a[0]]))[0][0]; log(`About ${mw} MW of small generators cut themselves off: frequency moved at ${abs(r[w]).toFixed(2)} Hz/s in ${ZN[w][1]}`, mw > 150 ? 3 : 2); }
const at = (z, mw, h = 0) => { // how fast frequency would move there over the first half second if this much were lost there: national fall plus the local share of the swing
  const E = max(4e3, R.E - h), x = apart(), w = ZN.map((_, y) => 1 / (mach(y) + x[z][y])), t = w.reduce((a, b) => a + b, 0), own = mw * w[z] / t * 25 / max(300, (R.Ez?.[z] || 300) - h); const nat = mw * 25 / E; return nat * .93 + max(0, own - nat) * .12; }; // the swing has turned round before the half second is up, so only part of it shows (checked against the swing itself in test.js)

/* ---------- system strength ---------- */
const LCC = /^(IFA|BritNed|Moyle)$/; // older converters, which need a stiff grid to lean on
const kv = n => G.nodes[n][2], mva = (ka, n) => ka * 1.732 * kv(n);
const heart = () => M.heart ??= ZN.map((_, z) => { let b = -1, v = -1; for (let n = 0; n < M.N; n++) if (M.nz[n] == z && kv(n) >= 275) { const q = M.adj[n].length * (kv(n) >= 400 ? 1.4 : 1) + M.pk[n] / 900; if (q > v) v = q, b = n; } return b; });
const watch = () => M.wat ??= (M.heart = null, [...new Set([...M.ic.map(c => c.nd), ...M.hv.flatMap(h => h.no ? [] : [h.a, h.b]), ...heart()])]);
const level = n => { const L = R.scl ??= {}; return L[n] ??= Sim.faultLevel(n); };
const b0 = Sim.build; Sim.fresh = () => { M.wat = M.heart = null; };
const tick = () => { const s = S(); if (s.black || !R.fc) return; const W = watch(), n = W[floor(s.t / 60) % W.length]; (R.scl ??= {})[n] = Sim.faultLevel(n); }; // one place a minute, so the whole list is never more than half an hour old
/* short-circuit ratio: how strong the grid is at a converter against the size of the converter. Under 3 is weak, under 2 is very weak */
const scr = j => { const c = M.ic[j], mates = M.ic.filter((q, i) => q.nd == c.nd && S().ic[i].out <= S().t); return mva(level(c.nd), c.nd) / max(1, mates.reduce((a, q) => a + q.cap, 0) || c.cap); };
/* Scotland's exports lean on the machines up there. With few of them running, less may cross */
const BEH = { B1a: [0], B2: [0], B4: [0], B5: [0, 1], B6: [0, 1] }, REF = { 1: 6.5e3, 2: 19e3 };
Sim.stiff = B => { const L = BEH[B.n]; if (!L || M.E || !R.Ez || S().black) return 1; return clamp(.88 + .12 * L.reduce((a, z) => a + R.Ez[z], 0) / REF[L.length], .88, 1); };

/* ---------- a fault: voltage falls for miles for a tenth of a second ---------- */
Sim.dipped = i => { const s = S(); if (R.quiet || s.black || !R.fc || R.main[M.a[i]] == 0) return; const n = hash(i, floor(s.t), 5) < .5 ? M.a[i] : M.b[i], x = Sim.thev(n, 1e-3), left = k => clamp(1 - x[k] / x[n], 0, 1), hc = heart(), zs = ZN.map((_, z) => [z, hc[z] < 0 ? 1 : left(hc[z])]).sort((a, b) => a[1] - b[1]);
  s.dip = { t: s.t, n, ck: i, z: zs.filter(q => q[1] < .9).map(([z, v]) => [z, round(v * 100)]), ic: [] }; if (yr() < 1986) return;
  M.ic.forEach((c, j) => { const q = s.ic[j], v = left(c.nd); if (!LCC.test(c.n) || q.out > s.t || abs(q.p) < 50 || v > .8) return; const r = scr(j); s.dip.ic.push(j); if (r < 2.5 && hash(i, j, floor(s.t)) < .25) { log(`${c.n} lost its footing in the voltage dip and shut itself down. The grid there is weak: short-circuit ratio ${r.toFixed(1)}`, 3); Sim.icTrip(j, 35 + 40 * hash(j, i, 3)); } else log(`${c.n} stumbled in the voltage dip and recovered within a second`, 1); });
  if (yr() < 2023) return; let mw = 0; for (const [z, v] of zs) if (v < .7) mw += 371 * M.zsh[z] * (1 - v); mw = round(min(131, mw) * clamp(R.embS / 9000, .3, 1)); /* relays that still mistake a nearby fault for being cut off: 371 MW in the country, never more than about 131 in one region */ if (mw >= 8) { s.pk.push({ t: s.t, mw, d0: 0, pre: 1, dk: 25, f: 1, s: 1 }); s.dem += mw; log(`${mw} MW of small generators took the voltage dip for a power cut and switched off`, 2); } };

/* ---------- what voltage does to everything else ---------- */
Sim.volts = (V, live) => { const s = S(); let dv = 0; s.z.forEach((z, i) => { const e = z.v < 378 ? z.v - 378 : z.v > 422 ? z.v - 422 : 0; if (e) dv += s.dem * M.zsh[i] * 1.2 * e / 400; }); R.dvd = R.quiet ? 0 : dv; /* transformers hold the local voltage until they run out of taps. Past that, people get less, and use less */ if (R.quiet || s.black || M.E) return;
  const H = s.vhi ??= {}; for (let n = 0; n < M.N; n++) { if (!live(n) || kv(n) < 275) { delete H[n]; continue; } const v = V[n]; if (v > 1.1) { (H[n] ??= s.t); } else delete H[n]; }
  const bad = Object.keys(H).filter(n => s.t - H[n] >= 240); if (bad.length) { // wind, solar and batteries cut off to protect themselves, and each that goes was soaking some of it up: how Spain went dark in April 2025
    const L = M.u.filter((m, i) => (m.t >= 6 && m.t <= 8 || m.t == 11) && s.u[i].st == 2 && abs(s.u[i].p) > 5 && bad.some(n => +n == m.nd || M.adj[n].some(([, k]) => k == m.nd))).sort((a, b) => hash(a.i, floor(s.t / 120), 7) - hash(b.i, floor(s.t / 120), 7)).slice(0, 2); for (const m of L) { log(`${m.n} shut down on high voltage: ${round(V[m.nd] * kv(m.nd))} kV at its terminals`, 3); Sim.trip(m.i, 25, 1); } }
  s.z.forEach((z, i) => { if (z.v >= 345 || z.sv < .3) { delete z.lv0; return; } z.lv0 ??= s.t; if (s.t - z.lv0 >= 300) { z.lv0 = s.t; const fr = .12; z.sv *= 1 - fr; log(`Voltage is collapsing in ${ZN[i][1]}, ${round(z.v)} kV: motors are stalling and ${round(fr * 100)}% of the region has dropped off`, 3); } }); };

/* ---------- things you can do ---------- */
Object.assign(Sim.A, {
  sync(i, on) { i = +i; const s = S(), q = M.sync[i]; if (!q) return 'No such machine'; const want = on === '' || on == null ? !s.sy[i] : !!+on; if (want == !!s.sy[i]) return `${q.n} is ${want ? 'already running' : 'already off'}`; if (want) { s.sy[i] = s.t + 480; s.cost.voltage += 600; log(`${q.n} running up, on the bars in eight minutes`, 0); } else { s.sy[i] = 0; log(`${q.n} stood down: ${(q.e / 1e3).toFixed(1)} GVA.s less inertia`, 0); } return ''; },
  bank(id, on) { const s = S(), b = M.bank?.find(b => b.id == id); if (!b) return 'No such bank'; s.bl ??= {}; if (on === '' || on == null) { delete s.bl[id]; return ''; } if (!Sim.bankUp(b)) return `${G.nodes[b.n][1]} is out of service`; const was = !!s.bk?.[id]; s.bl[id] = +on ? 1 : 0; s.bk ??= {}; if (+on) s.bk[id] = 1; else delete s.bk[id]; if (was != !!+on) { const z = s.z[b.z], k = b.k ? 'ca' : 're'; z[k] = clamp(z[k] + (+on ? 1 : -1) * b.q / M.bz[b.z][b.k].tot, 0, 1); } /* an extra one, not one instead of another */ Sim.voltage(); return ''; } });
const bankN = b => `${b.k ? 'Capacitor' : 'Reactor'} ${b.no} at ${G.nodes[b.n][1]}`;

/* ---------- for the screens, the telephone and the AI ---------- */
const KIND = { 0: 'Nuclear', 1: 'Gas', 2: 'Peakers', 3: 'Biomass', 4: 'Energy from waste', 5: 'Biogas', 9: 'Hydro', 10: 'Pumped storage', 13: 'Geothermal', 14: 'Hydrogen', 15: 'CHP', 17: 'Coal', 18: 'Oil', sc: 'Compensators', dem: 'Demand and small plant' };
Sim.str = { HS, QS, KIND, at, scr, level, mva, heart, watch, tick, LCC, bankN, apart,
  parts: () => Object.entries(R.Ek || {}).map(([k, e]) => ({ k, n: KIND[k] || 'Other', e: e / 1e3 })).filter(q => q.e > .05).sort((a, b) => b.e - a.e),
  zone: z => { const s = S(), L = M.u.filter((m, i) => m.z == z && m.H && s.u[i].st == 2 && !(m.t == T.PS && !s.u[i].p)).sort((a, b) => b.H - a.H), big = M.u.reduce((a, m, i) => m.z == z && s.u[i].p > a[1] ? [m, s.u[i].p] : a, [null, 0]); M.ic.forEach((c, j) => { if (c.z == z && s.ic[j].p > big[1]) big[0] = c, big[1] = s.ic[j].p; }); return { e: (R.Ez?.[z] || 0) / 1e3, mach: L, hd: R.hd?.[z] ?? 1.15, dem: s.dem * (R.zd?.[z] ?? M.zsh[z]), big: big[0] ? { n: big[0].n, mw: big[1] } : null, r: big[0] ? at(z, big[1], big[0].H || 0) : 0, f: s.f + (R.sw?.x[z] || 0), ka: heart()[z] >= 0 ? level(heart()[z]) : 0, at: heart()[z] }; },
  f: z => S().f + (R.sw?.x[z] || 0), low: () => (R.mg || []).slice(0, 36).reduce((a, m) => !a || m.E < a.E ? m : a, null),
  banks: z => (M.bank || []).filter(b => z == null || b.z == z).map(b => ({ ...b, on: !!S().bk?.[b.id], lock: S().bl?.[b.id], up: !!Sim.bankUp(b), name: bankN(b), kv: (R.v?.[b.n] || 1) * kv(b.n) })) };
})();
