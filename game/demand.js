/* The demand model. Who is using the power, where, why, and what can make it jump.
   The national total follows metered half-hourly demand (sim.js). This file splits it into ten uses, places every one of them on the
   network through the towns and substations that really serve them, and adds what half-hourly data cannot show: weather felt on the skin,
   dark skies, cheap-rate charging, television, breakdowns, and what happens when supply comes back.
   Yearly shares: DUKES 2026 table 5.1 and chart 5.2 (homes 96.2 TWh, commercial 67.9, industry 76.7, transport 4%, farming 1%), data centres 4.5 TWh in 2024.
   Hourly shapes and the size of single events are estimates. No DOM. */
(function () {
'use strict';
const { M, R, G, T, ZN, hod, loc, season, clamp, log, hhmm } = Sim, { max, min, abs, round, exp, sqrt, hypot, floor, PI } = Math, S = () => Sim.S, H = () => Sim.TW;
const NS = 10, SEC = ['Homes: lights, cooking and appliances', 'Homes: heating and hot water', 'Electric vehicles', 'Shops and offices', 'Industry', 'Schools, hospitals and public buildings', 'Data centres', 'Trains and trams', 'Farms, water and street lights', 'Lost in cables and transformers'], SHORT = ['Homes', 'Heating', 'Vehicles', 'Shops, offices', 'Industry', 'Public buildings', 'Data centres', 'Trains', 'Farms, water, lights', 'Losses'];
const bump = (h, c, w) => { const d = min(abs(h - c), 24 - abs(h - c)); return exp(-d * d / (2 * w * w)); }, yr = () => M.E ? M.E.yr : 2026;
const era = (P, y = yr()) => { for (let i = 1; i < P.length; i++) if (y < P[i][0]) { const [a, b] = [P[i - 1], P[i]], f = clamp((y - a[0]) / (b[0] - a[0]), 0, 1); return a[1] + (b[1] - a[1]) * f; } return P.at(-1)[1]; };
const EV0 = [[2016, 0], [2020, .25], [2024, .75], [2026, 1]], DC0 = [[1995, .05], [2010, .45], [2020, .71], [2024, 1], [2026, 1.2]], IN0 = [[1990, 1.35], [2005, 1.3], [2015, 1.12], [2025, 1]], HT0 = [[1990, 1.5], [2010, 1.1], [2025, 1]];
/* Yearly weight of each use, so that a simulated year lands on the published shares (checked in test.js) */
const KW = [.92, .63, .86, 1.12, 1.14, 1.04, .51, .84, 1.06];

/* ---------- national split at one moment ---------- */
function raw(t, Tn) {
  const h = hod(t), d = loc(t), w = d.getUTCDay(), wk = w % 6 && !Sim.holiday(d) ? 1 : 0, cold = max(0, 15.5 - Tn), hot = max(0, Tn - 21), se = season(t), dusk = 16.1 + 5.2 * se, dawn = 8 - 3.2 * se, night = clamp((h > 12 ? h - dusk : dawn - h) / 1.2 + .5, 0, 1), day = bump(h, 12.6, 3.5), am = wk ? 7.7 : 9;
  const q = [
    (14 + 11 * bump(h, am, 1.3) + 23 * bump(h, 18.9, 2.5) + (wk ? 5 : 10) * bump(h, 13, 2.6) - 5 * bump(h, 3.5, 2.6)) * (.92 + .16 * night),
    (3 + 6 * bump(h, am - .5, 1.3) + 4 * bump(h, 18.5, 2.2)) + cold * (1 + .55 * bump(h, am - .6, 1.5) + .45 * bump(h, 18.3, 2.4) - .25 * bump(h, 3, 2.5)) * 1.15 + (3 + cold * .45) * 1.5 * bump(h, 2.6, 2.1),
    (1.1 + 5.2 * bump(h, 1.8, 2.6) + 1.9 * bump(h, 19, 2)) * era(EV0),
    (wk ? 9 + 22 * day : 8.5 + 13.5 * day) + hot * 1.3 * day + cold * .32 * day,
    (wk ? 21 + 8.5 * day : w == 6 ? 19.5 + 3 * day : 18.5 + 1.5 * day) * era(IN0), 3 + (wk ? 5.2 : 1.6) * bump(h, 12, 3.6) + cold * .1, (2.8 + .12 * bump(h, 15, 4) + hot * .03) * era(DC0),
    (wk ? .5 + 2.6 * bump(h, 8, 1.4) + 2.5 * bump(h, 17.6, 1.6) + 1.7 * day : .4 + 2 * day) * (h > .6 && h < 4.6 ? .35 : 1), 1.3 + 1.5 * night + .4 * bump(h, 6, 1.5) + .4 * bump(h, 16.5, 1.5)
  ]; q[1] *= era(HT0); let s = 0; for (let k = 0; k < 9; k++) s += q[k] *= KW[k]; q[9] = s * .085 * (.75 + .25 * s / 78); s += q[9]; for (let k = 0; k < NS; k++) q[k] /= s; return q; }

/* ---------- who lives and works at each substation ---------- */
const OFF = { 'City of London': 34, Westminster: 5.2, Camden: 3, 'Tower Hamlets': 3.6, Southwark: 2.2, Islington: 2.1, 'Kensington and Chelsea': 2, 'Hammersmith and Fulham': 1.6, Hillingdon: 2.3, Slough: 1.8, Manchester: 1.9, Birmingham: 1.3, Edinburgh: 1.5, Glasgow: 1.3, Leeds: 1.3, Bristol: 1.3, Reading: 1.8, Crawley: 2, 'Milton Keynes': 1.5, Cambridge: 1.6, Oxford: 1.5, Aberdeen: 1.5 };
const IND = { 'Port Talbot': 6, Scunthorpe: 6, Middlesbrough: 3, Redcar: 3.5, Billingham: 4, Runcorn: 8, Widnes: 2.5, 'Ellesmere Port': 5, Grimsby: 2.6, Immingham: 7, Grangemouth: 12, Sheffield: 2, Rotherham: 2.4, Corby: 2.8, Workington: 3, Barrow: 2, 'Burton upon Trent': 2.2, 'Stoke-on-Trent': 1.6, 'Kingston upon Hull': 1.7, Hartlepool: 2, Wrexham: 2.4, Newport: 2.2, Derby: 1.7, Walsall: 1.6, 'West Bromwich': 1.8, Swindon: 1.3, Falkirk: 1.8, Motherwell: 1.5, Southampton: 1.3, Warrington: 1.4 };
const DCT = { Slough: 46, Hillingdon: 14, Hounslow: 9, 'Tower Hamlets': 22, Ealing: 9, Brent: 8, Newham: 6, Enfield: 4, Havering: 2, 'Hemel Hempstead': 18, Reading: 10, Crawley: 6, Manchester: 4, Newport: 14, Cardiff: 2, 'Milton Keynes': 7, Leeds: 1.5, Edinburgh: 1.5, Woking: 8, Farnborough: 9, 'Welwyn Garden City': 6, Watford: 5, Stockley: 5 };
const GASLESS = [2.4, 1.15, 1.1, .85, .95, 1.25, .9, .95, 1.35, .95, .6, 1.1, 1.2, 1.7], RAIL = [.35, .9, .8, .9, .9, .6, 1.2, 1, .9, 1.1, 2.2, 1.5, .5, .5], CARS = [.7, .85, .85, .95, .85, .9, 1, 1.1, 1.15, 1.2, .9, 1.25, .8, 1], FARM = [2, 1.4, 1, .7, 1.2, 1.5, .8, 1.3, 1.5, .8, .3, .8, 1.5, 1.7];
const at = (L, n) => { for (const k in L) if (n == k || n.startsWith(k + ' ')) return L[k]; return 0; };
let B = null, stamp = null;
function build() { // which town hangs on which substation, then every use at every substation, scaled so that the winter peak at each one is the published figure
  if (stamp === M.era && B) return B; stamp = M.era; const N = M.N, GBPOP = 65e6, near = [], TW = H();
  for (const q of TW) { delete q.w; if (q.ni) continue; const L = []; for (let i = 0; i < N; i++) if (M.pk[i] > 4) L.push([i, hypot(G.nodes[i][3] - q.x, G.nodes[i][4] - q.y)]); L.sort((a, b) => a[1] - b[1]); q.z = M.nz[L[0][0]]; near[q.i] = L.slice(0, q.pop > 3e5 ? 26 : 12).filter(([, d], k) => k < 3 || d < 42); q.m = 1 + (at(OFF, q.n) || 1) * .24 - .24 + ((at(IND, q.n) || 1) - 1) * .2 + at(DCT, q.n) / 46 * 1.6e5 / q.pop * 2.6; }
  const zp = ZN.map((_, z) => M.zsh[z] * GBPOP), zt = ZN.map(() => 0); for (const q of TW) if (!q.ni) zt[q.z] += q.pop; zp.forEach((v, z) => zp[z] = max(v, zt[z] * 1.06)); // people outside the listed towns live in smaller places
  const zneed = ZN.map(() => 0); for (const q of TW) if (!q.ni) zneed[q.z] += q.pop * q.m; const unit = ZN.map((_, z) => M.zpk[z] / (zneed[z] + (zp[z] - zt[z]) * 1)), beta = new Float64Array(N).fill(1), use = new Float64Array(N), link = () => { use.fill(0); for (const q of TW) { if (q.ni) continue; let s = 0; const v = near[q.i].map(([i, d]) => { const x = M.pk[i] * beta[i] / (d ** 2.6 + 30); s += x; return x; }); q.w = near[q.i].map(([i], k) => [i, v[k] / s]); for (const [i, f] of q.w) use[i] += f * q.pop * q.m * unit[q.z]; } }; link();
  for (let k = 0; k < 60; k++) { for (let i = 0; i < N; i++) if (M.pk[i] > 4) beta[i] = min(4, beta[i] * clamp(M.pk[i] * .97 / max(use[i], M.pk[i] * .3), .5, 1.2) ** .7); link(); } for (const q of TW) if (!q.ni) { q.w = q.w.filter(x => x[1] > .06).sort((a, b) => b[1] - a[1]).slice(0, 4); const s = q.w.reduce((a, x) => a + x[1], 0); q.w.forEach(x => x[1] /= s); }
  // people and jobs at each substation, from the towns on it and the smaller places around it
  const X = Array.from({ length: NS }, () => new Float64Array(N)), town = Array.from({ length: NS }, () => new Float64Array(TW.length)), rest = Array.from({ length: NS }, () => new Float64Array(14)); use.fill(0);
  const put = (i, z, p, o, d, dc, f) => { X[0][i] += p; X[1][i] += p * GASLESS[z]; X[2][i] += p * CARS[z]; X[3][i] += p * o; X[4][i] += p * d; X[5][i] += p * (.6 + .4 * o ** .5); X[6][i] += dc; X[7][i] += p * RAIL[z]; X[8][i] += p * f * FARM[z]; X[9][i] += p * (.7 + .15 * o + .15 * d); };
  const row = (z, p, o, d, dc, f) => [p, p * GASLESS[z], p * CARS[z], p * o, p * d, p * (.6 + .4 * o ** .5), dc, p * RAIL[z], p * f * FARM[z], p * (.7 + .15 * o + .15 * d)];
  for (const q of TW) { if (q.ni) continue; const o = at(OFF, q.n) || 1, d = at(IND, q.n) || 1, dc = at(DCT, q.n) * 1e4; row(q.z, q.pop, o, d, dc, .5).forEach((v, s) => town[s][q.i] = v); for (const [i, f] of q.w) { put(i, q.z, q.pop * f, o, d, dc * f, .5); use[i] += f * q.pop * q.m * unit[q.z]; } }
  const spare = ZN.map(() => 0); for (let i = 0; i < N; i++) if (M.pk[i] > .5) spare[M.nz[i]] += max(M.pk[i] * .06, M.pk[i] - use[i]); for (let i = 0; i < N; i++) if (M.pk[i] > .5) { const z = M.nz[i], p = (zp[z] - zt[z]) * max(M.pk[i] * .06, M.pk[i] - use[i]) / spare[z]; put(i, z, p, .8, 1.1, 250, 1.6); row(z, p, .8, 1.1, 250, 1.6).forEach((v, s) => rest[s][z] += v); }
  // iterative fit: rows to the published peak of each substation, columns to the national split at that peak
  const pkT = Sim.utc(max(1991, yr()), 1, 13, 17, 30), D = raw(pkT, 4).map(v => max(v, 1e-9)); for (let s = 0; s < NS; s++) { const t = X[s].reduce((a, b) => a + b, 0) || 1; for (let i = 0; i < N; i++) X[s][i] *= D[s] / t; }
  for (let k = 0; k < 24; k++) { for (let i = 0; i < N; i++) { let a = 0; for (let s = 0; s < NS; s++) a += X[s][i]; if (a > 0) { const f = M.sh[i] / a; for (let s = 0; s < NS; s++) X[s][i] *= f; } } for (let s = 0; s < NS; s++) { let a = 0; for (let i = 0; i < N; i++) a += X[s][i]; const f = D[s] / (a || 1); for (let i = 0; i < N; i++) X[s][i] *= f; } }
  const zs = Array.from({ length: NS }, (_, s) => { const a = new Float64Array(14); for (let i = 0; i < N; i++) { X[s][i] /= D[s]; a[M.nz[i]] += X[s][i]; } return a; }), tz = Array.from({ length: NS }, (_, s) => { const a = Float64Array.from(rest[s]); for (const q of TW) if (!q.ni) a[q.z] += town[s][q.i]; return a; });
  // last fit: no substation may owe its towns more than it carries, so an overfull one hands the rest to its neighbours
  const tp = TW.map(q => { let a = 0; if (!q.ni) for (let s = 0; s < NS; s++) a += D[s] * zs[s][q.z] * town[s][q.i] / tz[s][q.z]; return a; }), nw = TW.map(q => q.ni ? null : near[q.i].map(([i, d]) => [i, (q.w.find(x => x[0] == i)?.[1] || 0) + .02 * M.pk[i] / (d ** 2 + 60)])), fit = () => { use.fill(0); TW.forEach((q, n) => { if (q.ni) return; const a = nw[n].reduce((v, x) => v + x[1], 0); for (const x of nw[n]) x[1] /= a, use[x[0]] += x[1] * tp[n]; }); };
  for (const keep of [26, 12]) { for (const q of TW) if (!q.ni) nw[q.i] = nw[q.i].sort((a, b) => b[1] - a[1]).slice(0, keep); fit(); for (let k = 0; k < 120; k++) { for (const L of nw) if (L) for (const x of L) x[1] *= min(1, M.sh[x[0]] * .93 / max(1e-12, use[x[0]])); fit(); } } for (const q of TW) if (!q.ni) { q.w = nw[q.i].filter(x => x[1] > .004); const a = q.w.reduce((v, x) => v + x[1], 0); for (const x of q.w) x[1] /= a; }
  return B = { X, zs, town, tz, use, zp, bd: M.bsh.map((_, b) => X.map(x => { let a = 0; for (let i = 0; i < N; i++) if (M.bd[b].side[i]) a += x[i]; return a; })) }; }

/* ---------- now ---------- */
const warmth = z => (4 + max(0, 15.5 - (R.zT?.[z] ?? R.T))) / (4 + max(0, 15.5 - R.T)); // a colder region heats more than its share
const size = (p, t) => Sim.pickAt(p, t, 1);
/* one answer for everybody who asks within the same simulated second */
let C = null, Ct = -1;
function now() {
  const s = S(), b = build(); if (C && Ct === s.t && C.s === s && C.d === s.dem) return C; const N = M.N, served = max(.01, Sim.shareServed()), tot = s.dem / served, Lw = new Float64Array(N), ev = []; let home = 0, put = 0;
  for (const p of s.pk) { const v = size(p, s.t); if (abs(v) < .5) continue; put += v; if (p.tw != null && Sim.TW[p.tw].w) { for (const [n, f] of Sim.TW[p.tw].w) Lw[n] += v * f; ev.push([p, v]); } else if (p.z != null) { const a = b.zs[p.sec ?? 0][p.z] || 1; for (let i = 0; i < N; i++) if (M.nz[i] == p.z) Lw[i] += v * b.X[p.sec ?? 0][i] / a; ev.push([p, v]); } else home += v, ev.push([p, v]); }
  const D = raw(s.t, R.T).map(x => x * (tot - put)); D[0] += home; let hn = 0; const wf = ZN.map((_, z) => warmth(z)); for (let z = 0; z < 14; z++) hn += b.zs[1][z] * wf[z]; const nd = new Float64Array(N); for (let k = 0; k < NS; k++) { const x = b.X[k], d = D[k]; if (k == 1) for (let i = 0; i < N; i++) nd[i] += x[i] * d * wf[M.nz[i]] / hn; else for (let i = 0; i < N; i++) nd[i] += x[i] * d; } let sum = 0; for (let i = 0; i < N; i++) { nd[i] = max(0, nd[i] + Lw[i]); sum += nd[i]; }
  for (let i = 0; i < N; i++) nd[i] *= tot / sum; Ct = s.t; return C = { s, d: s.dem, t: s.t, D, nd, ev, hn, wf, tot }; }
const zsec = (z, c = now()) => c.D.map((v, k) => v * build().zs[k][z] * (k == 1 ? c.wf[z] / c.hn : 1));

/* ---------- what weather does beyond the thermometer ---------- */
const chill = { t: -1, v: 0 }; let yest = {};
const skinny = (t, T1) => { const k = floor(t / 1800), id = (S().seed || 0) + ':' + k; if (yest[id] == null) { if (Object.keys(yest).length > 400) yest = {}; yest[id] = Sim.tnat(Sim.wxAt(t - 86400, S().t)); } return T1 * .65 + yest[id] * .35; }; // walls remember yesterday
const sky = (o, t) => { let c = 0, v = 0; for (let z = 0; z < 14; z++) { const p = Sim.wx(o, M.zc[z][0], M.zc[z][1]); c += p[3] * M.zsh[z]; v += p[6] * M.zsh[z]; } const p = Sim.wx(o, 450, 300); return [c, v, p[5]]; };
const lamps = (c, se) => { const lux = max(0, se) * (1 - .8 * c ** 2.4); return 1 / (1 + exp((lux - .11) / .035)); };
function weather(t, T1, o) { const [c, v, se] = sky(o, t), h = hod(t), awake = clamp((h - 5.5) / 2, 0, 1) * clamp((24.5 - h) / 2, 0, 1), dark = (lamps(c, se) - lamps(.68, se)) * 950 * awake, wind = 46 * (sqrt(max(0, v)) - 2.5) * max(0, 12.5 - T1); return dark + clamp(wind, -500, 900); }
/* Cheap-rate tariffs start and stop on the half hour. Chargers must wait a random time of up to ten minutes (2021 regulations), so it is a steep ramp, not a step. */
const EDGE = [[23.5, 360, 'Cheap-rate car charging starts'], [.5, 420, 'Night-rate heating and charging starts'], [4, 160, 'Heat pump cheap rate starts'], [5.5, -380, 'Cheap-rate car charging ends'], [7.5, -210, 'Night-rate heating ends'], [13, 120, 'Heat pump afternoon rate starts'], [16, -170, 'Heat pump afternoon rate ends'], [22, 170, 'Evening cheap rate starts']];
function edge(t) { const y = yr(), k = y < 2000 ? .5 : y < 2020 ? .25 : clamp((y - 2018) / 8, 0, 1); let v = 0; const h = hod(t); for (const [e, mw] of EDGE) { let x = h - e; if (x > 12) x -= 24; if (x < -12) x += 24; x *= 60; if (x <= -15 || x >= 15) continue; v += mw * k * (clamp(x / 10, 0, 1) - clamp((x + 15) / 30, 0, 1)); } return v; } // the half-hourly figures already hold the level; this puts the edge back

/* ---------- television ---------- */
/* minute of the day, what ends, usual MW today, what viewers do: soaps make kettles */
const TV = { wk: [[1140, 'the early soap ends', 90], [1200, 'the first soap ends', 150], [1230, 'the second soap ends', 210], [1260, 'the third soap ends', 240], [1320, 'the nine o’clock drama ends', 190]], sat: [[1170, 'the talent show ends', 210], [1235, 'the dance results are in', 260], [1300, 'the Saturday drama ends', 160]], sun: [[1200, 'the countryside programme ends', 130], [1260, 'the antiques programme ends', 210], [1320, 'the Sunday drama ends', 300]] };
const TVY = [[1990, 2.6], [2005, 2], [2015, 1.45], [2020, 1.15], [2026, 1]];
function listings(a, b) { const s = S(), L = []; for (let d0 = floor(a / 86400) * 86400; d0 < b + 86400; d0 += 86400) { const d = loc(d0 + 43200), off = (d - (d0 + 43200) * 1e3) / 1e3, w = d.getUTCDay(); for (const [m, n, mw] of TV[w == 0 ? 'sun' : w == 6 ? 'sat' : 'wk']) { const t = d0 + m * 60 - off, h = Sim.hash(floor(d0 / 86400), m, s.seed % 9973); if (t <= a || t > b || h < .12) continue; const t1 = t + round((h * 7 % 1 - .4) * 200); if (s.pk.some(p => p.n && abs(p.t - t1) < 2700)) continue; L.push({ t: t1, mw: round(mw * era(TVY) * (.7 + .6 * (h * 13 % 1)) * (season(t) > .7 ? .8 : 1) / 10) * 10, n: n, d0: 4, pre: -.06, dk: 8, f: .75 + .55 * (h * 29 % 1), tv: 1 }); } } return L; }
function diary() { const s = S(); if (s.black) return; const a = s.tvT ?? s.t, b = s.t + 5 * 3600; if (b <= a) return; s.pk.push(...listings(a, b)); s.tvT = b; }

/* ---------- things nobody forecast ---------- */
/* tw: town it happens in. z: region. rv: seconds until somebody works out what it was. who: who tells you */
const tw = n => Sim.town.find(n), rnd = Sim.rnd, rr = Sim.rr, pick = Sim.pick, r10 = v => round(v / 10) * 10, big = z => { const L = H().filter(q => !q.ni && (z == null || q.z == z) && q.pop > 6e4); return pick(L).i; };
function surprise(p) { const s = S(), q = { t: s.t + 5, d0: 0, pre: 0, dk: 12, f: 1, s: 1, rv: 200, ...p }; s.pk.push(q); if (q.say) { s.ev.push({ t: s.t + q.rv, f: 'dsay', a: [q.who || 'fcst', q.say] }); s.ev.sort((a, b) => a.t - b.t); } return q; }
const EVT = {
  cloud: ['Dark cloud in daytime', .10, () => { const s = S(), L = ZN.map((_, z) => z).filter(z => z && R.zR[z][0] > .08 && R.zR[z][3] > .55); if (!L.length) return 0; const z = pick(L), mw = r10(rr(1200, 2600) * build().zs[0][z] * 1.6 + 60); surprise({ mw, z, dk: 35, n: `Black skies over ${ZN[z][1]}`, say: `It’s gone as dark as teatime over ${ZN[z][1]}. Lights on everywhere, about ${mw} MW we hadn’t allowed for. It’ll pass in half an hour.` }); return 1; }],
  stream: ['Streaming service fails', .06, () => { const h = hod(S().t); if (yr() < 2016 || h < 18 || h > 23) return 0; const mw = r10(rr(180, 430)); surprise({ mw, dk: 11, n: 'A streaming service has gone down', say: `One of the big streaming services fell over ten minutes ago. That ${mw} MW was everyone giving up and putting the kettle on.` }); return 1; }],
  news: ['Breaking news', .05, () => { const h = hod(S().t); if (h < 8 || h > 22) return 0; const mw = r10(rr(140, 330)); surprise({ mw, dk: 16, pre: 0, n: 'Breaking news on every channel', say: `Have you got the news on? Nor had I. Everybody else has. That’s your ${mw} MW.` }); return 1; }],
  works: ['Big factory trips', .10, () => { const [n, what, a, b] = pick([['Runcorn', 'the chlorine works at Runcorn', 110, 220], ['Sheffield', 'the steelworks in Sheffield', 80, 190], ['Scunthorpe', 'the steelworks at Scunthorpe', 60, 120], ['Grangemouth', 'the chemical works at Grangemouth', 50, 110], ['Port Talbot', 'the mills at Port Talbot', 60, 140]]), mw = r10(rr(a, b)), i = tw(n); if (i < 0) return 0; surprise({ mw: -mw, tw: i, dk: 999, hold: rr(25, 70), sec: 4, n: `${what[0].toUpperCase() + what.slice(1)} has tripped`, who: 'dno-' + H()[i].z, say: `${what[0].toUpperCase() + what.slice(1)} has tripped itself off. You’ve lost ${mw} MW of demand. They think under an hour, and it’ll come back all at once.` }); return 1; }],
  dc: ['Data centres jump to batteries', .05, () => dcs()],
  evs: ['Car charging software fault', .05, () => { if (yr() < 2022) return 0; const mw = r10(rr(260, 620)); surprise({ mw, dk: 28, sec: 2, n: 'A car charging firm’s software has started every car at once', say: `Got it. A charging company pushed an update and every car it looks after started at once. ${mw} MW. They’re turning them back off.` }); return 1; }],
  rail: ['Railway loses its wires', .07, () => { const z = pick([10, 11, 9, 8, 6, 3]), mw = r10(rr(40, 130)); surprise({ mw: -mw, z, sec: 7, hold: rr(20, 50), dk: 999, n: `Overhead wires down on the railway, ${ZN[z][1]}`, who: 'dno-' + z, say: `The railway’s got wires down in our area. ${mw} MW of trains not moving. They’ll all start again together.` }); return 1; }],
  town: ['Local power cut', .16, () => cut(big())],
  boost: ['Cold morning boost', .08, () => { const h = hod(S().t); if (R.T > 4 || h < 5.5 || h > 8.5) return 0; const mw = r10(rr(200, 480)); surprise({ mw, dk: 40, sec: 1, n: 'Everyone has pressed “boost” on the heating', say: `It felt colder than the thermometer said. Heating boosts everywhere, ${mw} MW over the forecast.` }); return 1; }]
};
function dcs(why) { if (yr() < 2016) return 0; const i = tw(pick(['Slough', 'Slough', 'Hemel Hempstead', 'Newport'])); if (i < 0) return 0; const n = H()[i].n, mw = r10(rr(90, 190) * era(DC0)); surprise({ mw: -mw, tw: i, sec: 6, hold: rr(12, 35), dk: 999, n: `Data centres at ${n} went on to their own batteries`, who: 'dno-' + H()[i].z, say: `Those data centres at ${n} saw the voltage ${why ? 'dip when your line tripped' : 'wobble'} and jumped to their own supply. ${mw} MW gone. They’ll drift back over the next half hour.` }); return 1; }
/* a local fault: one town goes dark, and when it comes back every fridge, boiler and kettle starts together */
function cut(i, mins) { const q = H()[i]; if (!q || q.ni || !q.w) return 0; const f = rr(.25, .8), m0 = Sim.town.mw(i) * f, mw = -round(m0 * 10) / 10, m = mins || rr(14, 75); if (m0 < 8) return 0; const s = S(), c = round(q.pop * f / 2.36 / 100) * 100; surprise({ mw, tw: i, hold: m, dk: 999, cut: f, n: `Power cut in ${q.n}`, rv: 90, who: 'dno-' + q.z, say: `We’ve lost a transformer in ${q.n}. About ${c.toLocaleString('en-GB')} homes off, ${round(m0)} MW. It’s our network, not yours. Back in about ${max(15, round(m / 15) * 15)} minutes, and expect it to come back hungrier than it left.` }); s.pk.push({ t: s.t + 5 + m * 60, mw: round(m0 * .45), tw: i, d0: 0, pre: 1, dk: 25, f: 1, s: 1, n: `${q.n} switching back on` }); return 1; }
Sim.EV.dsay = (id, x) => { const s = S(); if (s.black) return; if (Sim.Phone && s.hand && id == 'fcst') Sim.Phone.shout('fcst', x); else Sim.put?.(id, 0, x); log(x, 1); };
Sim.EV.demand = (k, ...a) => { const r = EVT[k] ? EVT[k][2]() : k == 'cut' ? cut(...a) : 0; if (!r) log('That could not happen at this hour', 0); };
const ev0 = Sim.events; Sim.events = () => { ev0(); const s = S(); if (s.black) return; diary(); if (s.rate) for (const k in EVT) if (rnd() < EVT[k][1] * s.rate / 60 / (s.cfg.ease ? 2 : 1)) { EVT[k][2](); break; } s.pk = s.pk.filter(p => s.t - p.t < 7200 + (p.hold || 0) * 60); };
const fl0 = Sim.faulted; Sim.faulted = (i, why) => { fl0?.(i, why); if (R.quiet || S().black) return; const a = [M.nz[M.a[i]], M.nz[M.b[i]]], kv = G.nodes[M.a[i]][2]; if (kv >= 275 && a.some(z => [9, 10, 11, 12].includes(z)) && rnd() < .22) dcs(1); };
/* supply restored after disconnection: cold load pickup */
const rs0 = Sim.A.restore; Sim.A.restore = (z, p = 5) => { const s = S(), a = Sim.shareServed(), r = rs0(z, p), d = Sim.shareServed() - a; if (!s.black && d > .001) s.pk.push({ t: s.t, mw: round(d * s.dem * .4), d0: 0, pre: .4, dk: 22, f: 1, s: 1, n: 'Homes coming back on, all at once' }); return r; };

Sim.loads = { SEC, SHORT, NS, build, now, weather, edge, skinny, raw, EVT, EDGE, listings, diary, surprise, cut,
  node: n => now().nd[n], zone: z => zsec(z).reduce((a, b) => a + b, 0) + now().ev.reduce((a, [p, v]) => a + (p.z == z || p.tw != null && H()[p.tw].z == z ? v : 0), 0), zsec, split: () => now().D, at: (t, tot, Tn) => raw(t, Tn).map(x => x * tot),
  share: () => { if (!(S().dem > 100)) return R.sh = Float64Array.from(M.sh); const c = now(); R.sh ??= new Float64Array(M.N); if (R.sh.length != M.N) R.sh = new Float64Array(M.N); for (let i = 0; i < M.N; i++) R.sh[i] = c.nd[i] / c.tot; return R.sh; },
  /* demand behind one boundary at a future half hour */
  behind: (b, t, tot, Tn) => { const x = build().bd[b], r = raw(t, Tn); let a = 0; for (let k = 0; k < NS; k++) a += r[k] * x[k]; return a * tot; },
  ahead: (a, b) => EDGE.map(([h, mw, n]) => { let t = floor(a / 86400) * 86400 + h * 3600 - (loc(a) - a * 1e3) / 1e3; while (t <= a) t += 86400; return [t, n, round(mw * (yr() < 2020 ? .25 : clamp((yr() - 2018) / 8, 0, 1)) / 10) * 10]; }).filter(x => x[0] < b) };

/* ---------- each town's part ---------- */
const N1 = { scale: q => q.pop * 4.6e-4 / 33e3 }, live = q => S().z[q.z].sv * q.w.reduce((a, [n, v]) => a + v * (R.main[n] && Sim.alive(M.nz[n]) ? 1 : 0), 0);
const parts = (i, c = now()) => { const b = build(), q = H()[i]; return c.D.map((v, k) => v * b.zs[k][q.z] * (k == 1 ? c.wf[q.z] / c.hn : 1) * b.town[k][i] / b.tz[k][q.z]); };
Object.assign(Sim.town, {
  w: i => (build(), H()[i].w), cut: i => { const p = S().pk.find(p => p.tw == i && p.cut && size(p, S().t) < -.5); return p || null; },
  mw(i) { const q = H()[i], s = S(); build(); if (q.ni) return N1.scale(q) * s.dem * 1; const c = now(); let v = 0; for (const x of parts(i, c)) v += x; for (const [p, x] of c.ev) if (p.tw == i) v += x; else if (p.z == q.z) v += x * build().town[p.sec ?? 0][i] / build().tz[p.sec ?? 0][q.z]; return max(0, v) * live(q); },
  uses(i) { const q = H()[i]; build(); const v = q.ni ? raw(S().t, R.T).map(x => x * this.mw(i)) : parts(i), t = v.reduce((a, b) => a + b, 0) || 1, m = this.mw(i); return v.map((x, k) => ({ n: SEC[k], s: SHORT[k], f: x / t, mw: m * x / t })).filter(x => x.f > .0005); },
  share(i, t, Tn) { const q = H()[i], b = build(); if (q.ni) return N1.scale(q); const r = raw(t, Tn); let v = 0; for (let k = 0; k < NS; k++) v += r[k] * b.zs[k][q.z] * b.town[k][i] / b.tz[k][q.z]; return v; },
  fc(i) { const p = S().pl; return p.dem.map((v, n) => [p.t0 + n * 1800, v * this.share(i, p.t0 + n * 1800, p.tn?.[n] ?? R.T)]); }, hist(i) { return S().hist.slice(-144).map(h => [h[0], h[2] * this.share(i, h[0], R.T)]); }
});
})();
