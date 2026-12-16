/* Grid simulation engine. No DOM. Runs in the browser and in Node.
   Sim.S = saved state (plain JSON). Sim.M = static model built from GRID. Sim.R = derived values, rebuilt on load.
   Units: MW, km (British National Grid), seconds, £/MWh. */
(function () {
'use strict';
const G = globalThis.GRID, { exp, sin, cos, sqrt, abs, min, max, floor, round, PI } = Math;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, f) => a + (b - a) * f;
const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const SP = 1800, K = 48, FAR = 9e15;
const T = { NUC: 0, CCGT: 1, PEAK: 2, BIO: 3, EFW: 4, BIOG: 5, ONW: 6, OFW: 7, SOL: 8, HYD: 9, PS: 10, BAT: 11, TID: 12, GEO: 13, H2: 14, CHP: 15, ROOF: 16, COAL: 17, OIL: 18 };
if (!G.types[17]) G.types.push('Coal', 'Oil');
const ERAS = globalThis.ERAS || {}, SLOW = new Set([T.CCGT, T.COAL, T.OIL]), THERM = [1, 2, 3, 4, 5, 9, 15, 17, 18]; // slow plant needs hours to start

/* ---------- random numbers and smooth noise ---------- */
let S = null; const M = {}, R = {};
function rnd() { let t = S.rng = (S.rng + 0x6D2B79F5) | 0; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }
const rr = (a, b) => a + rnd() * (b - a), pick = a => a[floor(rnd() * a.length)];
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) * 1.414; };
function hash(a, b, c) { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519); h = Math.imul(h ^ h >>> 13, 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function nz(key, x) { const i = floor(x), f = x - i, u = f * f * (3 - 2 * f); return 2 * lerp(hash(key, i, S.seed), hash(key, i + 1, S.seed), u) - 1; }
function nz2(key, x, y) { const i = floor(x), j = floor(y), u = sstep(0, 1, x - i), v = sstep(0, 1, y - j), h = (a, b) => hash(key + a * 7919, b, S.seed); return 2 * lerp(lerp(h(i, j), h(i + 1, j), u), lerp(h(i, j + 1), h(i + 1, j + 1), u), v) - 1; }

/* ---------- clock: everything is UTC seconds, local time is GMT/BST ---------- */
const bstCache = {};
function bst(t) { const y = new Date(t * 1e3).getUTCFullYear(); if (!bstCache[y]) { const L = m => { const d = new Date(Date.UTC(y, m + 1, 0, 1)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d / 1e3; }; bstCache[y] = [L(2), L(9)]; } return t >= bstCache[y][0] && t < bstCache[y][1]; }
const loc = t => new Date((t + (bst(t) ? 3600 : 0)) * 1e3);             // read with getUTC*()
const hod = t => { const d = loc(t); return d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600; };
const doy = t => { const d = new Date(t * 1e3); return (t - Date.UTC(d.getUTCFullYear(), 0, 1) / 1e3) / 86400; };
const spStart = t => floor(t / SP) * SP, spNo = t => floor(hod(t) * 2) + 1;
const hhmm = t => loc(t).toISOString().slice(11, 16);
const utc = (y, mo, d, h = 0, mi = 0) => { const t = Date.UTC(y, mo - 1, d, h, mi) / 1e3; return bst(t) ? t - 3600 : t; }; // local civil time -> UTC s
function easter(y) { const a = y % 19, b = floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = floor((a + 11 * h + 19 * l) / 433), mo = floor((h + l - 7 * m + 90) / 25), da = (h + l - 7 * m + 33 * mo + 19) % 32; return Date.UTC(y, mo - 1, da) / 1e3; }
function holiday(d) { // d = loc() date
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate(), w = d.getUTCDay(), e = (Date.UTC(y, m - 1, dd) / 1e3 - easter(y)) / 86400;
  if (m == 12 && dd == 25) return 'Christmas Day'; if (m == 12 && dd == 26) return 'Boxing Day'; if (m == 1 && dd == 1) return "New Year's Day";
  if (e == -2) return 'Good Friday'; if (e == 1) return 'Easter Monday'; if (w == 1 && m == 5 && (dd <= 7 || dd > 24)) return 'Bank Holiday'; if (w == 1 && m == 8 && dd > 24) return 'Bank Holiday'; return '';
}

/* ---------- reference data coded by hand ---------- */
const ZN = [ // 14 electricity regions (GSP groups): code, name, customers (m), anchor points used to place each substation
  ['P', 'North Scotland', .78, [270, 840, 390, 810, 300, 960, 340, 750, 130, 800, 445, 1140, 180, 700, 420, 860]],
  ['N', 'South Scotland', 2.05, [260, 665, 325, 670, 300, 600, 230, 620, 370, 650, 220, 560]],
  ['F', 'North East', 1.6, [425, 565, 450, 520, 410, 600, 445, 470]],
  ['G', 'North West', 2.4, [385, 400, 350, 430, 335, 500, 310, 520, 370, 405]],
  ['M', 'Yorkshire', 2.3, [430, 435, 435, 390, 510, 430, 470, 405, 450, 425]],
  ['D', 'Merseyside & N Wales', 1.5, [335, 390, 340, 360, 280, 370, 240, 350, 362, 370]],
  ['E', 'West Midlands', 2.5, [405, 290, 385, 340, 350, 300, 385, 220, 390, 255]],
  ['B', 'East Midlands', 2.7, [460, 310, 435, 335, 480, 350, 500, 370, 475, 260, 430, 275, 520, 350]],
  ['A', 'East England', 3.7, [620, 310, 600, 240, 530, 290, 505, 220, 560, 200, 525, 250]],
  ['C', 'London', 2.35, [530, 180, 545, 180, 520, 180]],
  ['J', 'South East', 2.3, [575, 150, 610, 150, 530, 112, 560, 110, 510, 150]],
  ['H', 'Southern', 3.1, [440, 110, 450, 200, 470, 170, 400, 90, 410, 160, 440, 90, 485, 110]],
  ['K', 'South Wales', 1.15, [310, 185, 280, 195, 250, 200, 200, 205, 330, 190]],
  ['L', 'South West', 1.65, [360, 170, 290, 90, 240, 60, 180, 45, 330, 120]]];
const ICS = [ // name, country, MW, GB node, far end x,y (map), poles, operator, status
  ['IFA', 'FR', 2000, 'SELL4', 666, 118, 2], ['IFA2', 'FR', 1000, 'CHIL4', 529, -84, 1], ['ElecLink', 'FR', 1000, 'SELL4', 667, 119, 2],
  ['BritNed', 'NL', 1000, 'GRAI4', 813, 245, 2], ['Nemo Link', 'BE', 1000, 'RICH4', 758, 169, 1], ['NSL', 'NO', 1400, 'BLYT4', 889, 1104, 2],
  ['Viking Link', 'DK', 1400, 'BICF4', 1086, 679, 2], ['Moyle', 'NI', 500, 'AUCH2', 159, 557, 2], ['EWIC', 'IE', 500, 'CONQ4', 97, 407, 1], ['Greenlink', 'IE', 500, 'PEMB4', 71, 276, 1]];
const CTRY = { FR: 'France', NL: 'Netherlands', BE: 'Belgium', NO: 'Norway', DK: 'Denmark', NI: 'Northern Ireland', IE: 'Ireland' };
const TSO = { FR: 'RTE', NL: 'TenneT', BE: 'Elia', NO: 'Statnett', DK: 'Energinet', NI: 'SONI', IE: 'EirGrid' };
// Synchronous compensators and grid-forming plant from the stability tenders. Locations public; inertia per site is an estimate (GVA.s).
const SYNC = [['Cruachan unit 2 (sync mode)', 'CRUA2', .6, 2020], ['Keith 1', 'KEIT2', .9, 2022], ['Keith 2', 'KEIT2', .9, 2022], ['Rassau', 'RASS4', 1.1, 2023], ['Lister Drive', 'LISD2', .9, 2023], ['Grain 1', 'GRAI4', 2, 2023], ['Grain 2', 'GRAI4', 2, 2023], ['Killingholme 1', 'KILL4', 2, 2022], ['Killingholme 2', 'KILL4', 2, 2022],
  ["Connah's Quay", 'CONQ4', 1.2, 2022], ['Neilston', 'NEIL4', 1.3], ['Gretna', 'GRNA4', 1.3], ['Eccles', 'ECCL4', 1.3], ['Rothienorman', 'ROTI4', 1.3], ['Blackhillock GFM battery', 'BLHI4', .9], ['Kilmarnock South GFM battery', 'KILS4', .9], ['Pembroke', 'PEMB4', 1.5], ['Walpole', 'WALP4', 1], ['Norwich Main', 'NORM4', 1]];
const STORMS = 'Austen Boelo Chloe Dano Evelyn Finn Gwendolyn Heather Ivy Jade Kilian Laoise Miriam Nicola Olaf Phelim Ruban Shaun Theo Vesna Wende'.split(' ');
// per type: inertia constant H (s on MVA), CO2 g/kWh, default marginal cost, default offer, sel fraction, ndz, mzt, mnzt (min), ramp fraction of capacity per minute
const TD = { 0: [5.5, 0, 12, 9999, 1, 999, 999, 999, .005], 1: [5, 394, 98, 285, .5, 85, 360, 360, .035], 2: [3, 580, 190, 420, .2, 5, 20, 20, .12], 3: [4.5, 120, 55, 224, .4, 85, 360, 300, .025], 4: [3, 300, 5, 900, .5, 120, 360, 300, .03], 5: [2, 60, 5, 900, .5, 5, 30, 30, .1], 6: [0, 0, -78, 9999, 0, 2, 0, 0, .4], 7: [0, 0, -120, 9999, 0, 5, 0, 0, .3], 8: [0, 0, -40, 9999, 0, 2, 0, 0, .5], 9: [3, 0, 70, 240, .25, 6, 20, 20, .25], 10: [4.5, 0, 112, 262, .45, 2, 5, 5, 1.2], 11: [0, 0, 125, 262, 0, 0, 0, 0, 6], 12: [0, 0, -60, 9999, 0, 5, 0, 0, .3], 13: [2, 10, 5, 900, .5, 60, 60, 60, .05], 14: [3, 0, 200, 400, .3, 10, 30, 30, .1], 15: [3.5, 300, 60, 400, .5, 60, 120, 120, .05], 16: [0, 0, 0, 9999, 0, 0, 0, 0, 1], 17: [4.6, 937, 68, 190, .46, 240, 240, 240, .022], 18: [4.6, 935, 175, 340, .4, 240, 240, 240, .03] };
const SELFSTART = /Dinorwig|Ffestiniog|Cruachan|Foyers|Fasnakyle|Sloy|Glendoe|Errochty|Indian Queens|Didcot GT|Grain [14]|Cowes|Taylor's Lane|Keadby GT|Rheidol|Blackhillock|Lochaber|Rocksavage|Killingholme|Little Barford|Pillswood|Staythorpe 1/;
const PSE = { Dinorwig: 1520, Ffestiniog: 325, Cruachan: 1750, Foyers: 3150 }; // MWh per unit

/* ---------- static model ---------- */
function zoneOf(x, y) { let b = 0, bd = 1e9; ZN.forEach((z, i) => { for (let k = 0; k < z[3].length; k += 2) { const d = (x - z[3][k]) ** 2 + (y - z[3][k + 1]) ** 2; if (d < bd) bd = d, b = i; } }); return b; }
/* Circuits added since: left out of the older grids. [first year in service, substation pairs] */
const LATER = [[2025, 'HINP4-SEAB4'], [2026, 'NEWX4-WIMB4'], [2016, 'BEAU4-FAUG4 FAUG4-MELG4 BONB4-MELG4 BONB4-DENN4 CRSS2-HUNN2'], [2003, 'LACK4-THTO4']];
const HVY = [2018, 2019, 2024.7];
let E = null; // the historic date in force, or null for today's grid
const series = x => { const o = []; for (const p of x.split(' ')) { const [v, n] = p.split('*'); for (let i = 0; i < (n || 1); i++) o.push(+v); } return o; };
const eAt = (a, t) => { const x = clamp((t - E.t0) / SP, 0, E.n - 1), i = min(floor(x), E.n - 2); return lerp(a[i], a[i + 1], x - i); }, eIn = t => E && t < E.t0 + (E.n - 1) * SP;
function build(era = '') {
  M.era = era; E = null; const raw = ERAS[era]; let gu = G.units, gs = G.sites, yr = 2026.9;
  if (raw) { E = { ...raw, id: era }; for (const k of ['nd', 'ew', 'es', 'px']) E[k] = series(raw[k]); E.ic = {}; for (const k in raw.ic) E.ic[k] = series(raw.ic[k]); E.t1 = E.t0 + (E.n - 1) * SP; yr = E.yr = +E.d.slice(0, 4) + (+E.d.slice(5, 7) - 1) / 12;
    gu = [...G.units, ...globalThis.CLOSED].filter(u => raw.u[u[0]] != null); gs = G.sites.filter((q, i) => parseInt(raw.s[i >> 2], 16) >> (i & 3) & 1).map(q => [...q.slice(0, 6), 0, ...q.slice(7)]); }
  M.E = E; M.esc = E ? E.esc : 22357; M.pf = E ? clamp([...E.px].sort((a, b) => a - b)[E.n >> 1] / 88, .2, 2.2) : 1; M.gs = gs; M.no = new Uint8Array(G.ck.length); M.pop = E && yr < 2000 ? .84 : 1;
  for (const [y, L] of LATER) if (yr < y) G.ck.forEach((c, i) => { const p = G.nodes[c[0]][0], q = G.nodes[c[1]][0]; if (L.includes(p + '-' + q) || L.includes(q + '-' + p)) M.no[i] = 1; });
  const ni = {}; G.nodes.forEach((n, i) => ni[n[0]] = i);
  const N = M.N = G.nodes.length, C = M.C = G.ck.length; M.ni = ni; M.nz = G.nodes.map(n => zoneOf(n[3], n[4]));
  M.pk = Float64Array.from(G.nodes, n => n[5]); const pt = M.pk.reduce((a, b) => a + b); M.sh = M.pk.map(v => v / pt);
  M.zsh = ZN.map((_, z) => M.sh.reduce((a, v, i) => a + (M.nz[i] == z ? v : 0), 0)); M.zpk = ZN.map((_, z) => M.pk.reduce((a, v, i) => a + (M.nz[i] == z ? v : 0), 0));
  M.adj = Array.from({ length: N }, () => []); M.a = new Int32Array(C); M.b = new Int32Array(C); M.y = new Float64Array(C); M.rt = new Float64Array(C);
  G.ck.forEach((c, i) => { M.a[i] = c[0]; M.b[i] = c[1]; M.y[i] = 1e4 / max(c[2], .01); if (M.no[i]) return; M.adj[c[0]].push([i, c[1]]); M.adj[c[1]].push([i, c[0]]); });
  M.ckn = i => { const c = G.ck[i], a = G.nodes[c[0]], b = G.nodes[c[1]]; return a[1] + (c[6] ? ' transformer ' : '–' + b[1] + ' ') + max(a[2], b[2]) + 'kV'; };
  M.par = G.ck.map((c, i) => { let n = 0; for (let j = 0; j < i; j++) if (G.ck[j][0] == c[0] && G.ck[j][1] == c[1]) n++; return n + 1; });
  M.hv = G.hv.map((h, j) => ({ n: h[0], a: h[1], b: h[2], cap: h[3], no: yr < HVY[j] }));
  M.zadj = ZN.map(() => new Set()); G.ck.forEach(c => { const a = M.nz[c[0]], b = M.nz[c[1]]; if (a != b) M.zadj[a].add(b), M.zadj[b].add(a); });
  // which side of each boundary every node is on (1 = exporting side for positive flow)
  M.bd = G.bounds.map(b => {
    const cut = new Map(b[1]), hcut = new Map(b[2]), side = new Int8Array(N).fill(-1), q = [];
    for (const [ck, s] of b[1]) { const c = G.ck[ck]; if (side[c[0]] < 0) side[c[0]] = s > 0 ? 1 : 0, q.push(c[0]); if (side[c[1]] < 0) side[c[1]] = s > 0 ? 0 : 1, q.push(c[1]); }
    while (q.length) { const n = q.shift(); for (const [ck, m] of M.adj[n]) if (!cut.has(ck) && side[m] < 0) side[m] = side[n], q.push(m); M.hv.forEach((h, j) => { if (hcut.has(j)) return; const m = h.a == n ? h.b : h.b == n ? h.a : -1; if (m >= 0 && side[m] < 0) side[m] = side[n], q.push(m); }); }
    return { n: b[0], cut: b[1], hv: b[2], cap: b[4], rev: b[5] || b[4], side, label: BN[b[0]] || '' };
  });
  M.bi = {}; M.bd.forEach((b, i) => M.bi[b.n] = i);
  // units
  M.u = gu.map((u, i) => {
    const er = E && raw.u[u[0]] ? raw.u[u[0]].split('|') : null, t = era == 'beast' && u[0] == 'DRAXX-4' ? T.COAL : u[2], d = TD[t], mx = er ? +er[1] : 0, cap = max(u[3], mx && mx < u[3] * 1.4 ? mx : 0), o = { i, id: u[0], n: u[1], t, cap, x: u[4], y: u[5], nd: u[6], z: M.nz[u[6]], stat: E ? 0 : u[7], conn: u[8], bm: u[8] != 2, op: u[17], yr: u[18], dem: u[20] || 0, g: G.types[t] };
    const st = t == T.PS || t == T.BAT, num = (v, def, a, b) => v == null || !isFinite(v) || v < a || v > b ? def : v;
    o.st = st; o.sel = st ? 0 : t == T.NUC ? cap * .98 : t == 6 || t == 7 || t == 8 ? 0 : min(num(u[9], d[4] * cap, cap * .1, cap * .85), cap * .85);
    o.ndz = t == T.BAT ? 0 : t == T.PS ? 2 : num(u[10], d[5], 0, 480); if (t == T.CCGT) o.ndz = max(o.ndz, 50); if (t == T.PEAK) o.ndz = min(o.ndz, 22);
    o.mzt = st ? 0 : num(u[11], d[6], 0, 480); o.mnzt = st ? 0 : num(u[12], d[7], 0, 480);
    o.ru = clamp(num(u[13], d[8] * cap, 1, 2000), cap * .012, cap * 12); o.rd = clamp(num(u[14], d[8] * cap, 1, 2000), cap * .012, cap * 12); if (t == T.CCGT) o.ru = max(o.ru, 6), o.rd = max(o.rd, 6);
    if (er) { o.er = series(er[0]); o.mx = mx; if (er[2] != null) o.e0 = +er[2]; }
    const b = u[15], of = u[16];
    o.mc = t == T.CCGT ? num(b, 100, 70, 150) : t == T.PEAK ? num(b, 190, 110, 350) : t == T.BIO ? (/Drax (1|2)$/.test(o.n) || /Lynemouth|Tees Ren|Tilbury/.test(o.n) ? 15 : num(b, 70, 55, 110)) : t == T.ONW ? num(b, d[2], -200, -20) : t == T.OFW ? num(b, d[2], -260, -20) : t == T.HYD ? num(b, 70, 30, 130) : d[2];
    o.bid = t == T.NUC ? -9999 : SLOW.has(t) || t == T.PEAK ? o.mc * .78 : t == T.BIO && o.mc < 20 ? -90 : st ? num(b, 100, 50, 175) : o.mc; o.off = t == T.NUC || t == 6 || t == 7 || t == 8 ? 9999 : t == T.CCGT ? o.mc * 1.22 + 14 + .06 * num(of, 280, 100, 400) : t == T.PEAK || t == T.HYD ? max(o.mc * 1.2 + 20, num(of, 300, 100, 600) * .6) : st ? o.bid + 48 + .05 * num(of, 260, 100, 500) : max(num(of, d[3], 80, 999), o.mc * 1.25);
    if (M.pf != 1) { for (const k of ['mc', 'bid', 'off']) if (abs(o[k]) < 9990) o[k] *= o[k] > 0 ? M.pf : min(1, M.pf); }
    o.em = t == T.PS ? (PSE[o.n.split(' ')[0]] || cap * 6) : t == T.BAT ? cap * (u[18] >= 2024 ? 2 : 1.4) : 0; o.H = d[0] * cap * 1.15; o.ss = SELFSTART.test(o.n) && o.stat == 0; return o;
  });
  // group units belonging to one generator connection so a trip can take the lot
  M.wind = M.u.filter(u => u.t == 6 || u.t == 7).map(u => u.i); M.disp = M.u.filter(u => u.stat != 1 && THERM.includes(u.t)).sort((a, b) => a.mc - b.mc).map(u => u.i);
  M.nuc = M.u.filter(u => u.t == 0).map(u => u.i); M.sto = M.u.filter(u => u.st).map(u => u.i); M.bat = M.u.filter(u => u.t == T.BAT && u.stat == 0).map(u => u.i); M.batc = M.bat.reduce((a, i) => a + M.u[i].cap, 0);
  // embedded sites and the unmapped remainder of embedded solar spread by demand
  M.s = gs.map(s => ({ n: s[0], t: s[1], cap: s[2], x: s[3], y: s[4], nd: s[5], uc: s[6], op: s[7], yr: s[8], z: s[5] < 0 ? -1 : M.nz[s[5]] }));
  let sol = 0; for (const s of M.s) if (s.t == T.SOL && s.nd >= 0 && !s.uc) sol += s.cap; M.roofCap = max(0, M.esc - sol);
  const rw = G.nodes.map((n, i) => M.sh[i] * (n[4] < 480 ? 1.15 : n[4] < 650 ? .7 : .45)), rs = rw.reduce((a, b) => a + b); M.roof = rw.map(v => v / rs * M.roofCap);
  M.ic = ICS.filter(c => !E || E.ic[c[0]]).map(c => ({ n: c[0], c: c[1], cap: c[2], nd: ni[c[3]], x: c[4], y: c[5], poles: c[6], z: M.nz[ni[c[3]]] }));
  M.sync = SYNC.filter(q => !E || (q[3] || 2026) <= yr).map(s => { const nd = ni[s[1]] ?? ni[s[1].slice(0, 4) + '4'] ?? ni[s[1].slice(0, 4) + '2'] ?? ni[s[1].slice(0, 4) + '1']; return { n: s[0], nd, e: s[2] * 1e3, z: nd == null ? 0 : M.nz[nd] }; });
  M.fix = new Float64Array(C).fill(1); for (const [i, v] of G.fix || []) M.fix[i] = v; // calibration for circuits whose source rating does not fit the merged network
  M.qgen = G.ck.map(c => c[8] || 0); M.zre = ZN.map((_, z) => G.nodes.reduce((a, n, i) => a + (M.nz[i] == z ? n[7] : 0), 0)); M.zca = ZN.map((_, z) => G.nodes.reduce((a, n, i) => a + (M.nz[i] == z ? n[6] : 0), 0));
  M.ohl = G.ck.map((c, i) => c[7] && c[5] > 1 && !M.no[i] ? i : -1).filter(i => i >= 0);
  M.zc = ZN.map((z, i) => { let x = 0, y = 0, w = 0; G.nodes.forEach((n, k) => { if (M.nz[k] == i) x += n[3] * (n[5] + 1), y += n[4] * (n[5] + 1), w += n[5] + 1; }); return [x / w, y / w]; });
  derive();
}
const BN = { B0: 'Upper North Scotland', B1a: 'North West Scotland', B2: 'North to South SSEN', B4: 'SSEN to SP Transmission', B5: 'North to South SP Transmission', B6: 'Scotland to England', B7a: 'Upper North of England', B8: 'North to Midlands', B9: 'Midlands to South', B13: 'South West', SC1: 'South Coast', 'SC1.5': 'South Coast inner', SC2: 'Kent coast', SC3: 'Thames Estuary south', SW1: 'South Wales', LE1: 'London', NW1: 'Anglesey', NW2: 'Anglesey & Caernarvon', NW3: 'Snowdonia', NW4: 'North Wales', EC5: 'East Anglia' };

/* ---------- weather: closed-form in time, so forecasts are just evaluations ahead with an error that shrinks ---------- */
const REG = { // pressure gradient hPa/100km, hours between lows, low depth range, high strength, temp anomaly winter/summer, cloud bias
  zonal: [.95, 28, 16, 34, 0, 1.2, -1, .12], mixed: [.65, 34, 8, 22, 12, 0, 0, .05], blocked: [.1, 999, 0, 0, 22, -4.5, 5.5, -.12], stormy: [1.25, 17, 32, 54, 0, 1.5, -2, .18], northerly: [.5, 40, 10, 24, 8, -6, -3, 0] };
function season(t) { return .5 + .5 * cos(2 * PI * (doy(t) - 15) / 365); } // 1 mid-winter, 0 mid-summer
function extendWx() { // keep 6 days of weather scheduled
  const W = S.wx; while (W.end < S.t + 6 * 86400) {
    const w = season(W.end), r = rnd(), f = S.cfg.reg && W.end < S.t0 + (S.cfg.regH || 48) * 3600 ? S.cfg.reg : r < .3 ? 'zonal' : r < .6 ? 'mixed' : r < .8 ? 'blocked' : r < .8 + .12 * w ? 'stormy' : 'northerly', g = REG[f], len = (f == 'stormy' ? rr(1.5, 3) : rr(2.5, 6)) * 86400, t0 = W.end;
    W.reg.push({ t: t0, r: f, ta: lerp(g[6], g[5], w) * rr(.6, 1.3), g: g[0] * lerp(.75, 1.1, w) * rr(.8, 1.2) });
    if (g[4]) W.sys.push({ t: t0 - 20 * 3600, l: len / 3600 + 40, x: rr(260, 560), y: rr(260, 640), vx: rr(-3, 4), vy: rr(-3, 3), p: g[4] * rr(.8, 1.2), r: rr(1000, 1400), ex: rr(-2.5, 2.5), ey: rr(-2.5, 2.5) });
    for (let t = t0 + rr(0, g[1]) * 1800; t < t0 + len; t += g[1] * rr(.7, 1.4) * 3600) { const v = rr(34, 62); W.sys.push({ t, l: rr(50, 80), x: rr(-1150, -850), y: rr(350, 1150) - (f == 'northerly' ? 150 : 0), vx: v, vy: rr(-6, 16), p: -rr(g[2], g[3]) * lerp(.6, 1, w), r: rr(260, 520), ex: rr(-3, 3), ey: rr(-3, 3) }); }
    W.end += len;
  }
  W.sys = W.sys.filter(s => s.t + s.l * 3600 > S.t - 86400); while (W.reg.length > 2 && W.reg[1].t < S.t - 2 * 86400) W.reg.shift();
}
/* Field snapshot at time t as seen from time `from` (forecast error grows with lead). */
function wxAt(t, from = t) {
  const W = S.wx, lead = max(0, t - from) / 3600, sy = []; for (const s of W.sys) { const a = (t - s.t) / 3600; if (a < 0 || a > s.l) continue; const env = min(1, a / 14) * min(1, (s.l - a) / 14); sy.push([s.x + s.vx * a + s.ex * lead, s.y + s.vy * a + s.ey * lead, s.p * env, s.r]); }
  let i = W.reg.length - 1; while (i > 0 && W.reg[i].t > t) i--; const b = W.reg[i], a = W.reg[i - 1] || b, f = sstep(0, 14 * 3600, t - b.t), se = season(t), d = doy(t);
  const o = { t, sy, g: lerp(a.g, b.g, f) * (1 + .35 * nz(11, t / 30000)), gx: .28 * nz(12, t / 40000), ta: lerp(a.ta, b.ta, f) + 1.6 * nz(13, t / 60000) + (S.cfg.ta || 0), cb: REG[b.r][7], tm: 11 - 6.4 * cos(2 * PI * (d - 20) / 365), se, reg: b.r, hl: hod(t) - (bst(t) ? 1 : 0) };
  const dec = -.4093 * cos(2 * PI * (d + 10) / 365), B = 2 * PI * (d - 81) / 364; o.sd = sin(dec); o.cd = cos(dec); o.eot = (9.87 * sin(2 * B) - 7.53 * cos(B) - 1.5 * sin(B)) / 60; o.ec = eclipse(t); return o;
}
function eclipse(t) { const e = S.cfg.eclipse; if (!e) return 0; const x = abs(t - e[0]) / e[1]; return x < 1 ? e[2] * (1 - x) ** .9 : 0; }
const P = new Float64Array(7); // p, u, v, cloud, temp, sun, geostrophic speed
function wx(o, x, y) {
  let p = 1014 - o.g * (y - 500) / 100 + o.gx * (x - 400) / 100, px = o.gx / 100, py = -o.g / 100, cl = .66 + o.cb;
  for (const s of o.sy) { const dx = x - s[0], dy = y - s[1], r2 = s[3] * s[3], d2 = dx * dx + dy * dy; if (d2 > 9 * r2) continue; const e = s[2] * exp(-d2 / (2 * r2)); p += e; px -= e * dx / r2; py -= e * dy / r2; if (s[2] < 0) { const a = Math.atan2(dy, dx) + 1.5 * Math.log(1 + sqrt(d2) / 160); cl += -e * .022 * (.6 + .7 * cos(a * 2)); } else cl -= e * .016; }
  const k = 670; let u = -k * py, v = k * px; const V0 = sqrt(u * u + v * v), V = 30 * (sqrt(1 + V0 / 15) - 1) * (S.cfg.wf || 1), f = V0 ? V / V0 : 0; u *= f; v *= f;
  cl = clamp(cl + .42 * nz2(21, (x - o.t / 3600 * 25) / 130, (y - o.t / 3600 * 6) / 130) + .18 * nz2(22, (x - o.t / 3600 * 30) / 34, y / 34), .02, 1);
  const lat = (49.77 + y / 111.2) * .0174533, lon = -2 + (x - 400) / (111.32 * cos(lat)), ha = (o.hl + lon / 15 + o.eot - 12) * .2618, se = Math.sin(lat) * o.sd + cos(lat) * o.cd * cos(ha);
  P[0] = p; P[1] = u; P[2] = v; P[3] = cl; P[6] = V; P[5] = se;
  P[4] = o.tm + o.ta - .0065 * (y - 280) + clamp(v * .22, -4, 4) + lerp(4.6, 2, o.se) * (1 - .55 * cl) * cos((o.hl - 14.5) * .2618) - o.ec * 1.5; return P;
}
const pv = se => se <= .01 ? 0 : min(1, 1.17 * se * exp(-.057 / se) * (1 + .35 * (1 - se))); // per-unit clear-sky output incl. tilt gain
const solarCF = (cl, se, ec) => pv(se) * (1 - .78 * cl ** 2.6) * .82 * (1 - ec);
function windCF(v, off) { const h = off ? v * .8 + .8 : v * .565 + .7; if (h < 3) return 0; const x = min(1, (h - 3) / (off ? 10 : 9.6)), c = x * x * (3 - 2 * x) * (off ? .88 : .82), cut = off ? 29 : 25.5; return h > cut ? c * max(0, 1 - (h - cut) / 4) : c; }
const gust = v => v * .95 + 2;

/* ---------- demand ---------- */
const heat = T => 540 * Math.log(1 + exp((14.5 - T) / 1.5)) * 1.5 + 420 * Math.log(1 + exp((T - 21) / 1.2)) * 1.2;
function profAt(t) { const d = loc(t), m = d.getUTCMonth(), md = (d.getUTCDate() - 15) / 30, m2 = (m + (md < 0 ? 11 : 1)) % 12, w = d.getUTCDay(), hol = holiday(d), k = hol ? 2 : w == 0 ? 2 : w == 6 ? 1 : 0, h = hod(t) * 2 - .5, i = floor(h), f = h - i, at = j => { const a = G.prof[m][k], b = G.prof[m2][k]; return lerp(a[(j + 48) % 48], b[(j + 48) % 48], abs(md) * .5); };
  const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2); let v = p1 + .5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0))); v *= 10;
  if (hol == 'Christmas Day') { const x = hod(t); v *= .86 + .13 * exp(-((x - 12.6) ** 2) / 3) - .09 * sstep(14, 17, x); } else if (hol == 'Boxing Day') v *= .9; return v; }
function tnat(o) { let T = 0; for (let z = 0; z < 14; z++) T += wx(o, M.zc[z][0], M.zc[z][1])[4] * M.zsh[z]; return T; }
const tnorm = (t) => { const d = doy(t), h = hod(t) - (bst(t) ? 1 : 0), se = season(t); return 11 - 6.4 * cos(2 * PI * (d - 20) / 365) - .0065 * -20 + lerp(4.6, 2, se) * .65 * cos((h - 14.5) * .2618); };
const otherEmb = t => (E ? E.yr < 2000 ? .3 : E.yr < 2021 ? .9 : 1 : 1) * otherEmb0(t), otherEmb0 = t => 2350 + 350 * sin((hod(t) - 9) * .2618) + 500 * season(t);  // embedded biomass, EfW, biogas, hydro, CHP already netted off metered demand
function pickups(t, actual) { let v = 0; for (const p of S.pk) { if (!actual && p.s) continue; const a = (t - p.t) / 60; if (a < -p.d0 || a > 45) continue; const mw = actual ? p.mw * p.f : p.mw; v += a < 0 ? (p.pre || 0) * mw * (1 + a / p.d0) : a < 2.5 ? mw * lerp(p.pre || 0, 1, a / 2.5) : mw * exp(-(a - 2.5) / (p.dk || 9)); } return v; }
const eDem = t => eAt(E.nd, t) + eAt(E.ew, t) + eAt(E.es, t);
function demand(t, T, actual) { // gross GB consumption excluding pumping/battery charging
  if (E) { let v = (eIn(t) ? eDem(t) : eDem(E.t1) * profAt(t) / profAt(E.t1)) + otherEmb(t) + pickups(t, actual); v -= (S.cv || 0) * v * .025; if (!actual) v += nz(31, t / 9000) * 420 * min(1, max(0, t - S.t) / 21600) * (S.cfg.ferr || 1); return v; } // the demand that was metered that day
  const lead = max(0, t - S.t), base = profAt(t) * (S.cfg.dm || 1) + otherEmb(t), w = max(0, heat(T) - heat(tnorm(t))) + min(0, heat(T) - heat(tnorm(t))) * .9;
  let v = base + w + pickups(t, actual) - (S.cv || 0) * base * .025; if (!actual) v += nz(31, t / 9000) * 520 * min(1, lead / 21600) * (S.cfg.ferr || 1); return v;
}

/* ---------- state ---------- */
const DESKS = ['energy', 'network', 'voltage', 'strategy', 'response', 'restore'];
function newGame(cfg) {
  const seed = (cfg.seed ?? (Date.now() & 0x7fffffff)) | 0; if (M.era !== (cfg.era || '')) build(cfg.era || ''); S = { rng: seed ^ 0x5bd1e995, seed }; /* the state below already draws random numbers */ S = Sim.S = { v: 1, seed, rng: seed ^ 0x5bd1e995, cfg, t: cfg.t, t0: cfg.t, tend: cfg.t + (cfg.hours || 12) * 3600, f: 50, te: 0, ft: 50, n1: 0, n2: 0, dem: 0, wx: { sys: cfg.sys ? cfg.sys.map(s => ({ ex: 0, ey: 0, ...s, t: cfg.t + s.t * 3600 })) : [], reg: [], end: cfg.t - 2 * 86400 },
    u: [], ic: [], hv: M.hv.map(h => ({ p: 0, sp: null, out: h.no ? FAR : 0 })), ck: {}, nd: {}, z: ZN.map(() => ({ sv: 1, re: 0, ca: 0, v: 400, bs: 2, off: 0, man: 0 })), sy: M.sync.map(() => 1), pk: (cfg.pk || []).map(p => ({ d0: 2, f: rr(.85, 1.18), ...p, t: cfg.t + p.t * 3600 })), pl: null, tr: {},
    rs: { DC: { lo: 1000, hi: 900, e: 1, p: 0, a: 1 }, DM: { lo: 450, hi: 450, e: 1, p: 0, a: 1 }, DR: { lo: 480, hi: 480, e: 1, p: 0, a: 1 }, SFFR: { lo: 250, hi: 0, e: 1, p: 0, a: 1, on: 0 }, MFR: { lo: 350, hi: 350, e: 1, p: 0, a: 1 } },
    auto: { energy: 1, network: 1, voltage: 1, strategy: 1, response: 1, restore: 1, ...cfg.auto }, cv: 0, ld: [0, 0, 0, 0, 0, 0, 0, 0, 0], msg: [], log: [], al: {}, nt: {}, ev: (cfg.ev || []).map(e => ({ ...e, t: cfg.t + e.t * 3600 })).sort((a, b) => a.t - b.t), rate: cfg.rate ?? 1, black: null, lock: {},
    cost: { energy: 0, constraint: 0, response: 0, reserve: 0, voltage: 0, trades: 0 }, st: { n: 0, boa: 0, mwh: 0, f50: 0, fop: 0, fst: 0, fmin: 50, fmax: 50, ens: 0, bv: 0, cv: 0, vv: 0, co2: 0, gen: 0, fuel: {}, lfdd: 0, trips: 0, dmin: 9e9, dmax: 0, act: 0, emn: 0 }, hist: [], uid: 1, storm: cfg.storm ?? 0, sname: '', price: 90, sip: 90, bp: [] };
  if (cfg.reg) S.wx.reg.push({ t: cfg.t - 3 * 86400, r: cfg.reg, ta: lerp(REG[cfg.reg][6], REG[cfg.reg][5], season(cfg.t)), g: REG[cfg.reg][0] }); extendWx();
  if (cfg.Tm != null) { let a = 0; cfg.ta = 0; for (let h = 0; h < 24; h += 3) a += tnat(wxAt(cfg.t + h * 3600 - 12 * 3600)) / 8; cfg.ta = cfg.Tm - a; } // match that day's mean temperature
  if (cfg.nolow) S.wx.sys = S.wx.sys.filter(s => s.p > 0 || s.t > cfg.t + (cfg.regH || 48) * 3600);
  const w = season(S.t), miss = cfg.miss ?? 1;
  S.u = M.u.map(m => { const u = { st: 0, p: 0, b: null, bt: 0, c: '', ts: 0, tb: 0, e: m.st ? m.em * rr(.35, .7) : 0, av: 1, ton: 0, tof: 0 }; if (m.stat) u.st = 3, u.tb = FAR; else if (m.t <= 3 && rnd() < (m.t == 0 ? lerp(.22, .08, w) : m.t == 1 ? lerp(.2, .07, w) : .07) * miss) u.st = 3, u.tb = S.t + rr(8, 400) * 3600, u.pl = 1; else if (m.t == 1) u.av = rr(.95, 1); if (u.st == 0 && (m.t == 6 || m.t == 7)) u.av = rr(.9, 1); return u; });
  if (E) S.u.forEach((u, i) => { const m = M.u[i]; if (!m.er) return; if (m.mx < 2 && m.t != T.BAT) u.st = 3, u.tb = FAR, u.pl = 1; else { u.st = 0; u.tb = 0; u.pl = 0; u.av = m.t >= 6 && m.t <= 8 ? 1 : clamp(m.mx / m.cap, .05, 1); } if (m.st) u.e = m.em * (.45 + .4 * hash(i, 4, 1)); });
  if (cfg.rs) for (const k in cfg.rs) Object.assign(S.rs[k], cfg.rs[k]);
  for (const k in cfg.units || {}) M.u.forEach((m, i) => { if (new RegExp(k).test(m.n)) { const v = cfg.units[k]; S.u[i].st = v ? 0 : 3; S.u[i].tb = v ? 0 : FAR; S.u[i].pl = v ? 0 : 1; if (v && v != 1) S.u[i].av = v; } });
  S.ic = M.ic.map(c => ({ p: 0, sp: 0, tr: [], out: 0, av: 1, x: 0 })); for (const k in cfg.ics || {}) { const i = M.ic.findIndex(c => c.n == k); if (i >= 0) { S.ic[i].av = cfg.ics[k]; if (!cfg.ics[k]) S.ic[i].out = FAR; } }
  // planned circuit outages: heavy in summer, light in winter
  initR(); const want = cfg.outages ?? round(lerp(26, 5, w)); const C = M.ohl.filter(i => G.nodes[G.ck[i][0]][2] >= 275); for (let k = 0, n = 0; k < 300 && n < want; k++) { const i = pick(C); if (S.ck[i]) continue; S.ck[i] = { w: 'P', tb: S.t + rr(10, 300) * 3600 }; if (!connected()) delete S.ck[i]; else n++; }
  for (const i of cfg.ckout || []) S.ck[i] = { w: 'P', tb: FAR };
  const warm = E ? 180 : 900; S.t -= warm; const ev = S.ev; S.ev = []; settle(); S.auto = { energy: 1, network: 1, voltage: 1, strategy: 1, response: 1, restore: 1 }; R.quiet = 1; const rt = S.rate; S.rate = 0; if (E) S.auto.network = S.auto.strategy = S.auto.response = 0; for (let i = 0; i < warm; i++) step(); if (E) { const bl = { ...cfg.blim }; M.bd.forEach((B, k) => { const o = abs(R.bf[k]) / R.bl[k] / .94; if (B.cap && o > 1) bl[B.n] = (bl[B.n] || 1) * o; }); const cr = {}; for (let i = 0; i < M.C; i++) if (R.ld[i] > .95) cr[i] = R.ld[i] / .95; S.cfg = { ...cfg, blim: bl, ckr: cr }; flows(); } /* the metered flows were secure on the day, so no limit may sit below them */ else { S.u.forEach((u, i) => { if (u.st == 2 && !(M.u[i].t >= 6 && M.u[i].t <= 8)) u.p = tgt(i, S.t); }); sums(); for (let k = 0; k < 3; k++) bulk(S.dem - R.mech, { snap: 1, any: 1 }), sums(); S.f = 50; S.int = 0; flows(); } /* hand over a balanced system */ S.rate = rt; R.quiet = 0; S.auto = { ...S.auto, network: 1, strategy: 1, response: 1, ...cfg.auto }; S.ev = ev; reset(); R.start = mixNow(); return S;
}
function initR() {
  for (const k in R) delete R[k]; // nothing may leak from the previous shift
  const n = M.u.length; R.av = new Float64Array(n); R.avT = new Float64Array(n); R.tg = new Float64Array(n); R.so = new Float32Array(M.s.length); R.emb = {}; R.embT = {}; R.ez = ZN.map(() => 0); R.th = new Float64Array(M.N); R.fl = new Float64Array(M.C); R.inj = new Float64Array(M.N); R.ld = new Float32Array(M.C); R.bf = M.bd.map(() => 0); R.bl = M.bd.map(() => 9e3); R.main = new Uint8Array(M.N).fill(1); R.en = new Float64Array(M.N); R.enT = new Float64Array(M.N); R.zT = ZN.map(() => 10); R.zW = ZN.map(() => 0); R.ff = []; R.kv = ZN.map(() => 400); R.topo = 1; R.mg = []; R.dz = ZN.map(() => 0); R.n1 = []; R.scar = 1; R.E = 2e5; R.fuel = {}; R.sched = {};
}
function settle() { // bring a fresh game to steady state before the player takes over
  R.quiet = 1; const t = S.t; weather(1); for (const k of [0, 1, 2]) plan(1);
  S.u.forEach((u, i) => { const m = M.u[i], l = S.pl.lv[i][0]; if (u.st == 3) return; if (m.t == 6 || m.t == 7 || m.t == 8) { u.st = 2; u.p = R.av[i]; } else if (l) { u.st = 2; u.p = l; u.ton = t - 12 * 3600; } else u.tof = t - 12 * 3600; });
  S.ic.forEach((c, i) => c.p = E ? planAt(S.pl.ic[i], t) : S.pl.ic[i][0]); flows(1); sums(); // close the opening gap with the cheapest actions
  if (E) { // start from what each unit was metered at, with instructions standing where that differs from its notification
    S.u.forEach((u, i) => { const m = M.u[i]; if (!m.er || u.st == 3) return; const w = m.t >= 6 && m.t <= 8, p0 = w ? R.av[i] : eAt(m.er, t), a = m.e0 != null && !w ? m.e0 : p0; u.p = a; u.st = a || w ? 2 : 0; if (u.st) u.ton = t - 9 * 3600; else u.tof = t - 9 * 3600; if (abs(a - p0) > 4 && m.bm && m.t != T.NUC) u.b = a, u.bt = t + 2400 + 2400 * hash(i, 5, 2), S.st.boa++; });
    S.dem = demand(t, R.T, 1); sums(); flows(1); const gap = S.dem - R.mech; if (abs(gap) > 400) bulk(gap - 200 * Math.sign(gap), { snap: 1, any: 1 }); sums(); S.f = 50; S.dres = R.mech - S.dem; S.price = eAt(E.px, t); if (!S.cfg.rs) respDesk(); for (let k = 0; k < 25; k++) voltage(); reset(); R.quiet = 0; return;
  }
  const a = S.auto; S.auto = { ...a, energy: 1, network: 1, voltage: 1, strategy: 1, response: 1 }; S.dem = demand(t, R.T, 1); for (let k = 0; k < 8; k++) { flows(1); netDesk(); const e = S.dem - R.mech; if (abs(e) > 20) bulk(e, { snap: 1 }); sums(); }
  respDesk(); for (let k = 0; k < 25; k++) voltage(); S.auto = a; S.f = 50; S.dres = R.mech - S.dem; S.price = S.pl.px[0]; reset(); R.quiet = 0;
}
function reset() { S.log = []; S.al = {}; S.msg = []; S.hist = []; S.te = 0; S.cost = { energy: 0, constraint: 0, response: 0, reserve: 0, voltage: 0, trades: 0 }; S.st = { n: 0, boa: 0, mwh: 0, f50: 0, fop: 0, fst: 0, fmin: 50, fmax: 50, ens: 0, bv: 0, cv: 0, vv: 0, co2: 0, gen: 0, fuel: {}, lfdd: 0, trips: 0, dmin: 9e9, dmax: 0, act: 0, emn: 0, ex: 0 }; }

/* ---------- log, alarms, messages ---------- */
function log(txt, lvl = 0, o = {}) { if (R.quiet) return; S.log.push({ t: S.t, txt, lvl, ...o }); if (S.log.length > 500) S.log.shift(); Sim.on && Sim.on('log', txt, lvl); }
function alarm(id, on, txt, lvl = 2, o) { const a = S.al[id]; if (!on) { if (a) { delete S.al[id]; } return; } if (a) { a.txt = txt; a.lvl = lvl; return; } S.al[id] = { txt, lvl, t: S.t, ack: 0, ...o }; if (R.quiet) return; if (S.t - ((S.alT ??= {})[id] || 0) < 900 && lvl < 3) { S.alT[id] = S.t; return; } S.alT[id] = S.t; log(txt, lvl, { al: id }); Sim.on && Sim.on('alarm', txt, lvl); }
function call(from, txt, ch, o = {}) { const m = { id: S.uid++, t: S.t, from, txt, ch, x: S.t + (o.mins || 30) * 60, def: o.def, ph: 1, ...o }; S.msg.push(m); if (S.msg.length > 80) S.msg.shift(); Sim.on && Sim.on('call', from, 1); return m; }
function choose(id, k) { const m = S.msg.find(m => m.id == id); if (!m || m.done != null) return; m.done = k; const c = m.ch[k]; if (c && c[1]) for (const a of [].concat(c[1])) { const [f, ...r] = Array.isArray(a) ? a : a.split('|'); act(f, ...r); } S.st.act++; }

/* ---------- weather update every 5 min: site outputs, temperatures, plant availability ---------- */
function weather(snap) {
  extendWx(); const o = wxAt(S.t); R.o = o; const pe = R.emb; R.embT = {}; R.enT.fill(0); let gmax = 0;
  M.u.forEach((m, i) => { const u = S.u[i]; let a = m.cap * u.av; if (m.t == 6 || m.t == 7) { wx(o, m.x, m.y); a = m.cap * windCF(P[6] * (1 + .07 * nz(100 + i, S.t / 1500)), m.t == 7) * u.av; } else if (m.t == 8) { wx(o, m.x, m.y); a = m.cap * solarCF(P[3], P[5], o.ec) * u.av; } else if (m.t == 1 && !m.er) { wx(o, m.x, m.y); a *= 1 - .006 * max(0, P[4] - 17) ** 1.25; } else if (m.t == T.HYD) a *= .95; if (m.er && eIn(S.t) && (m.t >= 6 && m.t <= 8)) a = max(0, eAt(m.er, S.t)) * u.av; if (u.st == 3) a = 0; R.avT[i] = a; if (snap) R.av[i] = a; });
  const oe = otherEmb(S.t); let oc = 0, od = 0;
  M.s.forEach((s, i) => { if (s.uc) return R.so[i] = 0; let cf; if (s.t == 6 || s.t == 7) { wx(o, s.x, s.y); cf = windCF(P[6], s.t == 7) * .78; } else if (s.t == 8) { wx(o, s.x, s.y); cf = solarCF(P[3], P[5], o.ec); } else if (s.t == T.PEAK || s.t == T.CCGT) cf = s.cap > 60 && s.nd < 0 ? .5 : .12 * (R.peaky || 0); else if (s.t == T.HYD) cf = .28 + .32 * o.se; else if (s.t == T.TID) cf = .34 * (1 + sin(S.t / 7114)); else if (s.t == T.BAT) cf = 0; else cf = .72; const p = s.cap * cf; R.so[i] = p; if (s.nd < 0) return; if (s.t < 6 || s.t > 8) od += p; });
  const k = od ? oe / od : 1; M.s.forEach((s, i) => { if (s.uc || s.nd < 0) return; let p = R.so[i]; if (s.t < 6 || s.t > 8) R.so[i] = p = min(s.cap, p * k); R.embT[s.t] = (R.embT[s.t] || 0) + p; R.enT[s.nd] += p; });
  const roof = ZN.map((_, z) => { wx(o, M.zc[z][0], M.zc[z][1]); const r = [solarCF(P[3], P[5], o.ec) * .88, P[4], P[6], P[3]]; R.zT[z] = P[4]; R.zW[z] = P[6]; gmax = max(gmax, P[6]); return r; }); R.zR = roof;
  let rs = 0; M.roof.forEach((c, n) => { const p = c * roof[M.nz[n]][0]; rs += p; R.enT[n] += p; }); R.embT[T.ROOF] = rs; R.roofCF = M.roofCap ? rs / M.roofCap : 0;
  if (eIn(S.t)) { // hold embedded wind and solar to the metered estimate for that half hour
    const kw = (eAt(E.ew, S.t) + .1) / ((R.embT[6] || 0) + (R.embT[7] || 0) + .1), ks = (eAt(E.es, S.t) + .1) / ((R.embT[8] || 0) + rs + .1); for (const [q, f] of [[6, kw], [7, kw], [8, ks], [16, ks]]) if (R.embT[q]) R.embT[q] *= f; R.roofCF *= ks; R.enT.fill(0); M.s.forEach((q, i) => { if (q.nd < 0) return; if (q.t == 6 || q.t == 7) R.so[i] *= kw; else if (q.t == 8) R.so[i] *= ks; R.enT[q.nd] += R.so[i]; }); M.roof.forEach((c, n) => R.enT[n] += c * roof[M.nz[n]][0] * ks);
  }
  R.T = tnat(o); if (snap) { R.emb = { ...R.embT }; R.en.set(R.enT); } for (const t in R.embT) if (R.emb[t] == null) R.emb[t] = 0;
  // storm naming when a deep low brings severe gradient wind to a region
  const g = gust(gmax); R.gmax = g; if (g > 33 && !S.sname && S.t - (S.stT || 0) > 86400) { S.sname = S.cfg.sname || STORMS[(S.storm + 1) % 21]; S.storm++; S.stT = S.t; log(`Storm ${S.sname}: gusts to ${round(g * 2.237)} mph. Expect line faults and offshore high-speed shutdown.`, 2); } if (S.sname && g < 24) S.sname = '';
}

/* ---------- market: forward schedules for 24 h in half-hour steps, gate closure one hour ahead ---------- */
const FP = { FR: [58, 70, 26], NL: [76, 60, 34], BE: [72, 62, 32], NO: [52, 12, 4], DK: [64, 55, 30], NI: [112, 60, 10], IE: [112, 60, 10] }; // mean, evening peak lift, solar dip
function fprice(c, t) { const p = FP[c], h = hod(t), w = season(t), day = (loc(t).getUTCDay() % 6) ? 1 : .75; return p[0] * lerp(.82, 1.28, w) * (S.cfg.gas || 1) * day + p[1] * .45 * (exp(-((h - 18.5) ** 2) / 5) + .6 * exp(-((h - 8) ** 2) / 4)) - p[2] * (1 - w) * 1.6 * exp(-((h - 13) ** 2) / 7) + 26 * nz(40 + c.charCodeAt(0) + c.charCodeAt(1) * 3, t / 50000) + (S.cfg.fx?.[c] || 0); }
const PC = [[-.3, -90], [-.08, -35], [0, 8], [.06, 42], [.12, 70], [.3, 86], [.5, 96], [.7, 112], [.82, 148], [.9, 260], [.97, 900], [1.05, 3000], [1.3, 6000]]; // price against residual demand as a share of dispatchable plant
function curve(x) { let i = 1; while (i < PC.length - 1 && PC[i][0] < x) i++; const a = PC[i - 1], b = PC[i]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]), 0, 1)); }
function plan(full) {
  const t0 = spStart(S.t), old = S.pl, sh = old ? round((t0 - old.t0) / SP) : 99, keep = full ? -1 : 2, n = M.u.length, lv = S.u.map(() => new Array(K + 1).fill(0)); const F = [], net = new Float64Array(K + 1), px = new Float64Array(K + 1), dem = new Float64Array(K + 1), wnd = new Float64Array(K + 1), sol = new Float64Array(K + 1), icp = M.ic.map(() => new Array(K + 1).fill(0)), icm = M.ic.map(() => new Array(K + 1).fill(0)), bias = new Float64Array(K + 1), wtx = new Float64Array(K + 1), stx = new Float64Array(K + 1);
  const avail = (i, t) => { const u = S.u[i]; return u.st != 3 || u.tb <= t; };
  for (let k = 0; k <= K; k++) { const t = t0 + k * SP, o = wxAt(t, S.t); F.push(o);
    const Tn = tnat(o); dem[k] = demand(t, Tn, 0); let es = 0; for (let z = 0; z < 14; z++) { wx(o, M.zc[z][0], M.zc[z][1]); es += M.zsh[z] * solarCF(P[3], P[5], o.ec); } sol[k] = M.esc * es * .93; let ew = 0; for (let z = 0; z < 14; z++) ew += windCF(wx(o, M.zc[z][0], M.zc[z][1])[6], 0) * M.zew[z]; ew *= .78;
    let w = 0; for (const i of M.wind) { const m = M.u[i]; if (!avail(i, t)) continue; wx(o, m.x, m.y); const p = m.er && eIn(t) ? max(0, eAt(m.er, t)) * S.u[i].av * (1 + .1 * nz(80, t / 7200) * min(1, (t - S.t) / 14400)) : m.cap * windCF(P[6], m.t == 7) * S.u[i].av; lv[i][k] = p; w += p; } wtx[k] = w; wnd[k] = w + ew; for (const i of M.solu) { const m = M.u[i]; wx(o, m.x, m.y); lv[i][k] = m.cap * solarCF(P[3], P[5], o.ec); sol[k] += lv[i][k]; stx[k] += lv[i][k]; }
    let nu = 0; for (const i of M.nuc) if (avail(i, t)) { lv[i][k] = round(M.u[i].cap * S.u[i].av); nu += lv[i][k]; }
    bias[k] = (nz(51, t / 7200) * 650 + nz(52, t / 30000) * 450) * (S.cfg.nerr ?? 1); net[k] = dem[k] - wnd[k] - sol[k] - otherEmb(t) - nu + bias[k]; px[k] = old && k + sh <= K ? old.px[k + sh] : 88;
    if (eIn(t)) { wnd[k] = wtx[k] + eAt(E.ew, t); sol[k] = eAt(E.es, t) + stx[k]; net[k] = dem[k] - wnd[k] - sol[k] - otherEmb(t) - M.nuc.reduce((a, i) => a + lv[i][k], 0); }
  }
  if (S.black) { S.pl = { t0, lv: lv.map(() => new Array(K + 1).fill(0)), px: [...px].map(round), ic: icp, icm, dem: [...dem].map(round), wnd: [...wnd].map(round), sol: [...sol].map(round), net: [...net].map(round), wtx: [...wtx].map(round), stx: [...stx].map(round) }; R.mg = []; return; }
  for (let pass = 0; pass < (full ? 14 : 2); pass++) {
    const need = Float64Array.from(net);
    M.ic.forEach((c, j) => { const st = S.ic[j]; let prev = 0; for (let k = 0; k <= K; k++) { const t = t0 + floor(k / 2) * 2 * SP, up = st.out <= t ? 1 : 0; let f = c.cap * st.av * up * clamp((px[k & ~1] - fprice(c.c, t)) / 28 + .1 * nz(60 + j, t / 9000), -1, 1); const ok = old && !full && k + sh <= K; f = pass ? lerp(icm[j][k], f, .3) : ok ? lerp(old.icm[j][k + sh], f, .12) : 0; if (ok && k <= keep && up) f = old.icm[j][k + sh]; icm[j][k] = round(f); need[k] -= f; for (const tr of st.tr) if (t0 + k * SP >= tr.a && t0 + k * SP < tr.b) f += tr.mw; icp[j][k] = round(clamp(f, -c.cap * st.av, c.cap * st.av) * up); } });
    // storage: rank periods by residual demand over the next day
    const ord = [...need.keys()].sort((a, b) => need[b] - need[a]), hi = new Set(ord.slice(0, 7)), vhi = new Set(ord.slice(0, 11)), lo = new Set(ord.slice(-9)), vlo = new Set(ord.slice(-12));
    for (const i of M.sto) { const m = M.u[i]; if (!avail(i, t0)) continue; let e = S.u[i].e; const ps = m.t == T.PS, part = ps ? 1 : .34 + .5 * hash(i, 3, 1); for (let k = 0; k <= K; k++) { let p = 0; if (!full && k <= keep && old && k + sh <= K) p = old.lv[i][k + sh]; else if ((ps ? vhi : hi).has(k) && e > m.em * .12) p = ps ? (hash(i, k, 5) < .75 ? m.cap * .9 : 0) : m.cap * part * .9; else if ((ps ? vlo : lo).has(k) && e < m.em * .92) p = ps ? -m.cap * .92 : -m.cap * part * .55; if (p > 0) p = min(p, e * 2); else p = max(p, -(m.em - e) * 2 / .87); if (ps && p > 0 && p < m.sel) p = 0; lv[i][k] = round(p); e -= p * .5 * (p < 0 ? .87 : 1); need[k] -= p; } }
    // thermal and hydro commitment in merit order
    const L = M.disp.length, on = M.disp.map(() => new Uint8Array(K + 1)), res = 900;
    for (let k = 0; k <= K; k++) { let cum = 0; const t = t0 + k * SP; for (let a = 0; a < L; a++) { const i = M.disp[a], m = M.u[i]; if (!avail(i, t)) continue; if (m.er && eIn(t)) { if (m.er[clamp(round((t - E.t0) / SP), 0, E.n - 1)] > 0) on[a][k] = 1; continue; } if (m.t == T.HYD && hash(i, floor(t / 10800), S.seed) > .34 + .3 * season(t)) continue; if (cum < need[k] + res * (SLOW.has(m.t) ? 1 : 0) || m.mc < 20 || (S.cfg.sched && m.n.startsWith(S.cfg.sched))) on[a][k] = 1, cum += m.cap * S.u[i].av; } }
    const mel = i => M.u[i].cap * S.u[i].av;
    M.disp.forEach((i, a) => { const m = M.u[i], u = S.u[i], gap = max(1, round(max(m.mzt, SLOW.has(m.t) ? 240 : 0) / 30)), run = max(1, round(max(m.mnzt, SLOW.has(m.t) ? 240 : 0) / 30)), o = on[a];
      if (!full && old) for (let k = 0; k <= keep; k++) o[k] = k + sh <= K && old.lv[i][k + sh] > 0 ? 1 : 0; if (u.st == 2 || u.st == 1) { if (u.b) o[0] = 1; } else if (!full) { const ld = floor((m.ndz * 60 + S.t - t0) / SP) + 1; for (let k = 0; k <= min(K, max(ld, keep)); k++) o[k] = 0; }
      let z = 0; for (let k = 0; k <= K; k++) { if (o[k]) { if (z && z < gap && k - z > 0) for (let q = k - z; q < k; q++) if (full || q > keep) o[q] = 1; z = 0; } else z++; }
      for (let k = 0; k <= K; k++) if (o[k] && (k == 0 || !o[k - 1])) { let e = k; while (e <= K && o[e]) e++; if (e <= K && e - k < run && k > 0) for (let q = e; q < min(K + 1, k + run); q++) if (full || q > keep) o[q] = 1; k = e - 1; } });
    for (let k = 0; k <= K; k++) { if (!full && k <= keep && old && k + sh <= K) { M.disp.forEach((i, a) => lv[i][k] = avail(i, t0 + k * SP) ? old.lv[i][k + sh] : 0); px[k] = old.px[k + sh]; continue; }
      let sum = 0; M.disp.forEach((i, a) => { if (on[a][k]) sum += M.u[i].sel; }); let rem = need[k] - sum;
      M.disp.forEach((i, a) => { if (!on[a][k]) return lv[i][k] = 0; const m = M.u[i], add = clamp(rem, 0, max(0, mel(i) - m.sel)); rem -= add; lv[i][k] = round(m.sel + add); });
      const sc = (need[k] - (bias[k] * .5)) / M.capT(avail, t0 + k * SP), pr = curve(sc) * (sc > .06 ? (S.cfg.gas || 1) : 1); px[k] = lerp(px[k], pr, .4); }
  }
  if (E) for (let k = 0; k <= K; k++) { const t = t0 + k * SP; if (!eIn(t)) continue; // the positions that were really notified that day
    M.u.forEach((m, i) => { if (m.t >= 6 && m.t <= 8) return; lv[i][k] = m.er && avail(i, t) ? min(eAt(m.er, t), m.cap * S.u[i].av) : 0; }); px[k] = eAt(E.px, t);
    M.ic.forEach((c, j) => { const st = S.ic[j]; let v = eAt(E.ic[c.n], t); for (const tr of st.tr) if (t >= tr.a && t < tr.b) v += tr.mw; icp[j][k] = st.out <= t ? round(clamp(v, -c.cap * st.av, c.cap * st.av)) : 0; }); }
  S.pl = { t0, lv: lv.map(a => a.map(round)), px: [...px].map(v => round(v * 10) / 10), ic: icp, icm, dem: [...dem].map(round), wnd: [...wnd].map(round), sol: [...sol].map(round), net: [...net].map(round), wtx: [...wtx].map(round), stx: [...stx].map(round) };
  margins(); bforecast();
}
function bforecast() { // expected transfer across each limited boundary for every half hour ahead, before constraint actions
  const p = S.pl; R.bfc = M.bd.map((B, b) => { if (!B.cap) return null; const a = new Array(K + 1).fill(0); for (let k = 0; k <= K; k++) { const w = M.bsh[b], t = p.t0 + k * SP; a[k] = -p.dem[k] * w[0] + (p.wnd[k] - p.wtx[k]) * w[1] + (p.sol[k] - p.stx[k]) * w[2] + otherEmb(t) * w[3]; } return a; });
  const add = (nd, lv) => M.bd.forEach((B, b) => { if (B.cap && B.side[nd] == 1) { const a = R.bfc[b]; for (let k = 0; k <= K; k++) a[k] += lv[k]; } });
  M.u.forEach((m, i) => { if (S.u[i].st != 3 || S.u[i].tb < p.t0 + K * SP) add(m.nd, p.lv[i]); }); p.ic.forEach((lv, j) => add(M.ic[j].nd, lv));
  R.bfw = M.bd.map((B, b) => { if (!B.cap) return 0; let x = 0; for (let k = 3; k <= 9; k++) if (abs(R.bfc[b][k]) > abs(x)) x = R.bfc[b][k]; return x; }); R.actF = []; M.bd.forEach((B, b) => { if (B.cap && abs(R.bfw[b]) > .94 * (R.bl[b] || B.cap)) R.actF.push(b); });
}
function margins() { // forecast operating margins over the next 24 h
  const p = S.pl, t0 = p.t0; R.mg = []; const wl = 900 + 500 * season(S.t);
  for (let k = 0; k <= K; k++) { const t = t0 + k * SP, lead = (t - S.t) / 60; let up = 0, dn = 0, on = 0, syn = 0, sto = 0; M.u.forEach((m, i) => { const u = S.u[i]; if (!m.bm || (u.st == 3 && u.tb > t)) return; const l = p.lv[i][k]; if (m.t == 6 || m.t == 7 || m.t == 8) { dn += l; return; } if (m.st) { up += min(m.cap, u.e * 1.2 + (k > 6 ? m.em * .3 : 0)) * .72 - 0; dn += l + m.cap * .3; sto += l; return; } const act = l > 0 || (u.b > 0); if (act || m.ndz <= lead) { up += m.cap * u.av * (m.t == T.HYD ? .6 : 1); } if (act) on += m.cap * u.av, syn += m.H, dn += l - m.sel; });
    let ic = 0; p.ic.forEach(a => ic += a[k]); const largest = 1400, req = largest * .7 + wl + min(900, lead * .9) + p.wnd[k] * .055, emb = otherEmb(t), tot = up + p.wnd[k] + p.sol[k] + emb + ic;
    R.mg.push({ t, dem: p.dem[k], avail: round(tot), req: round(req), m: round(tot - p.dem[k] - req), dn: round(dn), on: round(on), ic, syn, w: p.wnd[k], s: p.sol[k], px: p.px[k] }); }
}
function fpn(i, t) { const p = S.pl, x = (t - p.t0) / SP, k = clamp(floor(x), 0, K - 1), a = p.lv[i]; return lerp(a[k], a[k + 1], clamp(x - k, 0, 1)); }
const planAt = (a, t) => { const x = (t - S.pl.t0) / SP, k = clamp(floor(x), 0, K - 1); return lerp(a[k], a[k + 1], clamp(x - k, 0, 1)); };

/* ---------- second-by-second plant ---------- */
const alive = z => !S.black || S.z[z].bs == 2;
function plant() {
  const t = S.t, q = 1 / 300; for (const k in R.embT) R.emb[k] += (R.embT[k] - R.emb[k]) * .012;
  if (t % 10 == 0) for (let n = 0; n < M.N; n++) R.en[n] += (R.enT[n] - R.en[n]) * .12;
  for (let i = 0; i < M.u.length; i++) { const u = S.u[i], m = M.u[i]; R.av[i] += (R.avT[i] - R.av[i]) * .01;
    if (u.st == 3) { u.p = 0; if (t >= u.tb) { u.st = 0; u.tof = t - 7200; u.pl = 0; if (m.cap > 80) log(`${m.n} available again (${round(m.cap * u.av)} MW)`, 0, { u: i }); } continue; }
    if (!alive(m.z) || R.main[m.nd] == 0) { if (u.st) { u.st = 0; u.p = 0; u.b = null; u.tof = t; } continue; }
    if (u.b != null && t >= u.bt && !u.h) { u.b = null; u.c = ''; }
    const w = m.t == 6 || m.t == 7 || m.t == 8; let g;
    const ub = u.nt > t ? u.pb : u.b; if (w) { if (u.st != 2) u.st = 2; g = S.black && ub == null ? 0 : ub != null ? min(ub, R.av[i]) : R.av[i]; }
    else { g = ub != null ? ub : fpn(i, t); if (u.b == null && !m.st && g > 0 && g < m.sel) g = fpn(i, t + 600) > g && u.p > 0 ? max(g, u.p) : g; if (!m.st) g = min(g, R.av[i] || m.cap); }
    if (u.st == 1) { if (t >= u.ts) { u.st = 2; u.ton = t; if (m.cap > 60 && !m.st) log(`${m.n} synchronised`, 0, { u: i }); } else continue; }
    if (u.st == 0) { if (g > 0 || (m.st && g < 0)) { u.st = 2; u.ton = t; } else continue; }
    if (m.st) { if (g > 0 && u.e <= .01) g = 0; if (g < 0 && u.e >= m.em) g = 0; }
    const d = g - u.p, s = (d > 0 ? m.ru : m.rd) / 60 * (w && d > 0 ? 3 : 1); u.p = abs(d) <= s ? g : u.p + (d > 0 ? s : -s);
    if (m.st && u.p) u.e = clamp(u.e - u.p / 3600 * (u.p < 0 ? .87 : 1), 0, m.em);
    if (u.p == 0 && g == 0 && !w && !m.st) { u.st = 0; u.tof = t; if (m.cap > 60) log(`${m.n} desynchronised`, 0, { u: i }); } }
  for (let j = 0; j < S.ic.length; j++) { const c = S.ic[j], m = M.ic[j]; if (c.out > t) { c.p = 0; continue; } if (c.out) { c.out = 0; log(`${m.n} back in service`, 0); } let g = S.black ? 0 : planAt(S.pl.ic[j], t) + (c.ei && t < c.eiT ? c.ei : 0); if (c.ei && t >= c.eiT) c.ei = 0; g = clamp(g, -m.cap * c.av, m.cap * c.av); const r = (c.ei ? 4 : 100 / 60 * (m.cap / 1000)); c.p += clamp(g - c.p, -r, r); }
  sums();
}
function sums() { let th = 0, E = 0, mech = 0, hr = 0, fr = 0, syn = 0, lg = 0, lgN = ''; const f = {}; let pump = 0, sto = 0, fast = 0;
  for (let i = 0; i < M.u.length; i++) { const u = S.u[i], m = M.u[i]; if (u.st == 2) { mech += u.p; f[m.t] = (f[m.t] || 0) + u.p; if (m.H && !(m.t == T.PS && !u.p)) E += m.H; if (u.p < 0) pump -= u.p; if (u.p > lg) lg = u.p, lgN = m.n; if (!m.st && m.t != 6 && m.t != 7 && m.t != 8) { syn += u.p; if (m.t) { hr += max(0, R.av[i] - u.p); fr += max(0, u.p - m.sel); } } } if (m.st && m.bm && u.st != 3 && u.e > m.em * .1) fast += max(0, m.cap - max(0, u.p)); }
  M.sync.forEach((s, i) => { if (S.sy[i] && alive(s.z)) E += s.e; }); let ic = 0, icx = 0; S.ic.forEach((c, j) => { ic += c.p; if (c.p < 0) icx -= c.p; const one = abs(c.p) / (M.ic[j].n == 'IFA' ? 2 : 1); if (one > lg && c.p > 0) lg = one, lgN = M.ic[j].n; });
  const sb = M.sbi.reduce((a, i) => a + S.u[i].p, 0); if (sb > lg) lg = sb, lgN = 'Sizewell B (both sets)'; const h1 = M.h1i.reduce((a, i) => a + S.u[i].p, 0) * .7; if (h1 > lg) lg = h1, lgN = 'Hornsea 1 export';
  let emb = 0; for (const k in R.emb) emb += R.emb[k]; if (S.black) emb *= 1 - 1 + liveShare(); R.embS = emb; mech += ic + emb; E += S.dem * 1.15; R.E = max(E, 4e3); R.mech = mech; R.hr = hr; R.fr = fr; R.ic = ic; R.icx = icx; R.fuel = f; R.pump = pump; R.largest = lg; R.lgN = lgN; R.fast = fast; R.sync = syn; R.ndem = S.dem - emb; R.tsd = S.dem - emb + pump + icx + 600; }
const liveShare = () => S.z.reduce((a, z, i) => a + (z.bs == 2 ? z.sv * M.zsh[i] : 0), 0);

const mixNow = () => { const o = {}; for (const src of [R.fuel, R.emb]) for (const k in src) o[k] = (o[k] || 0) + src[k]; o.ic = R.ic; return o; };

/* ---------- where the power at a substation comes from: proportional sharing on the solved flows ---------- */
function inflow() { // per node: what arrives, split into local plant and each neighbour upstream
  const N = M.N, own = Array.from({ length: N }, () => []), inn = Array.from({ length: N }, () => []), tot = new Float64Array(N), put = (n, k, id, p) => { if (p > .05) own[n].push([k, id, p]), tot[n] += p; };
  M.u.forEach((m, i) => { if (S.u[i].st == 2) put(m.nd, m.t, 'u' + i, S.u[i].p); }); M.s.forEach((q, i) => { if (q.nd >= 0) put(q.nd, q.t, 's' + i, R.so[i]); }); M.roof.forEach((c, n) => put(n, T.ROOF, 'r', c * R.roofCF)); S.ic.forEach((c, j) => put(M.ic[j].nd, 'ic', 'i' + j, c.p));
  for (let i = 0; i < M.C; i++) { const f = R.fl[i]; if (abs(f) < .05) continue; const a = f > 0 ? M.a[i] : M.b[i], b = f > 0 ? M.b[i] : M.a[i]; inn[b].push([a, abs(f)]); tot[b] += abs(f); } S.hv.forEach((h, j) => { if (abs(h.p) < 1) return; const a = h.p > 0 ? M.hv[j].a : M.hv[j].b, b = h.p > 0 ? M.hv[j].b : M.hv[j].a; inn[b].push([a, abs(h.p)]); tot[b] += abs(h.p); });
  return { own, inn, tot };
}
function trace(w) { // w: [[node, weight]...]; returns the share of each source serving them
  const I = R.inf && R.infT == S.t ? R.inf : (R.infT = S.t, R.inf = inflow()), N = M.N, c = new Float64Array(N), src = {}; for (const [n, x] of w) c[n] += x; const tp = {};
  const ord = R.ordT == S.t ? R.ord : (R.ordT = S.t, R.ord = [...Array(N).keys()].sort((a, b) => R.th[a] - R.th[b])); // power runs from high angle to low
  for (let pass = 0; pass < 4; pass++) { let left = 0; for (const n of ord) { const x = c[n]; if (x < 1e-5) continue; c[n] = 0; if (!I.tot[n]) { src.none = (src.none || 0) + x; continue; } for (const [k, id, p] of I.own[n]) { const v = x * p / I.tot[n]; src[id] = (src[id] || 0) + v; tp[k] = (tp[k] || 0) + v; } for (const [a, p] of I.inn[n]) c[a] += x * p / I.tot[n], left += 1; } if (!left) break; }
  return { src, tp };
}
const sources = (w, n = 12) => { const q = trace(w), name = id => id == 'r' ? 'Rooftop solar' : id[0] == 'u' ? M.u[+id.slice(1)].n : id[0] == 's' ? M.s[+id.slice(1)].n : id[0] == 'i' ? M.ic[+id.slice(1)].n : 'Unsupplied'; return { tp: q.tp, top: Object.entries(q.src).sort((a, b) => b[1] - a[1]).slice(0, n).map(([id, v]) => ({ id, n: name(id), v })) }; };

/* ---------- frequency ---------- */
const CRV = { DC: x => x < .015 ? 0 : x < .2 ? .05 * (x - .015) / .185 : min(1, .05 + .95 * (x - .2) / .3), DM: x => x < .015 ? 0 : x < .1 ? .05 * (x - .015) / .085 : min(1, .05 + .95 * (x - .1) / .1), DR: x => x < .015 ? 0 : min(1, (x - .015) / .185), MFR: x => x < .015 ? 0 : min(1, x / .5) };
const TAU = { DC: .45, DM: .45, DR: 4, MFR: 7.5, SFFR: 1 }, DUR = { DC: 900, DM: 1800, DR: 3600, MFR: 1e9, SFFR: 1800 }, LF = [[48.8, 5], [48.75, 5], [48.7, 10], [48.6, 7.5], [48.5, 7.5], [48.4, 7.5], [48.2, 7.5], [48, 5], [47.8, 5]];
function swing() {
  const rs = S.rs, dt = .25; let rp = 0, rmx = 0; if (S.black && !S.black.main) { S.f = 0; return; } if (S.f < 40) S.f = 50;
  for (let s = 0; s < 4; s++) { const df = S.f - 50, x = abs(df); rp = 0;
    for (const k in rs) { const q = rs[k]; let g; if (k == 'SFFR') { if (S.f <= 49.7 && !q.on && q.e > .5) q.on = S.t; if (q.on && S.t - q.on > 1800) q.on = 0; g = q.on ? q.lo : 0; } else g = df < 0 ? q.lo * CRV[q.c || k](x) : -q.hi * CRV[q.c || k](x); g *= q.a * (q.c ? .89 : 1); /* the share that tendered response really delivered on 9 August 2019 */ if (df < 0 || k == 'SFFR') g *= min(1, q.e / .08); q.p += (g - q.p) * dt / (dt + TAU[q.c || k]); rp += q.p; }
    if (df > .4) rp -= min(.6, (df - .4) / 1.5) * max(0, R.mech) * .5; // limited frequency sensitive mode: everything backs off above 50.4
    const d = S.dem + .025 * df * max(R.ndem || 0, S.dem * .5), a = (R.mech + rp - d) * 50 / (2 * R.E); S.f += a * dt; R.rocof = a; if (!s) rmx = 0; if (abs(a) > abs(rmx)) rmx = a; if (R.quiet) S.f = clamp(S.f, 49.9, 50.1); /* the warm-up must hand over a healthy grid */
    if (S.f < 48.85) for (let q = 0; q < 9; q++) if (!S.ld[q] && S.f < LF[q][0]) { S.ld[q] = S.t; shed(LF[q][1] / 190, q); } }
  rocofTrip(rmx); R.resp = rp; if (S.black) { if (S.f < 48.7 && S.t - (S.black.sh || 0) > 15) { S.black.sh = S.t; let q = 0; S.z.forEach((z, k) => { if (z.bs == 2) { q += z.sv * .12 * M.zsh[k] * (R.dem0 || 3e4); z.sv *= .88; } }); S.dem = max(0, S.dem - q); log(`Frequency ${S.f.toFixed(3)} Hz on the skeleton: ${round(q)} MW of demand tripped off again`, 2); } if (S.f < 46.5 || S.f > 53.5) { const b = S.black; S.black = null; collapse('the restored island collapsed'); S.black.t = b.t; } return; } if (S.f < 47.2 || S.f > 52.5) collapse(S.f < 48 ? 'frequency fell below 47.2 Hz' : 'frequency rose above 52.5 Hz');
}
/* Small generators used to trip on 0.125 Hz/s. A national programme moved almost all of them to 1 Hz/s by 2023. */
function rocofTrip(a) { const y = E ? E.yr : 2027, lim = y < 2021 ? .125 : y < 2023 ? .25 : .6; if (S.f < 49 && y < 2021 && !(S.t - (S.uf || 0) < 1800) && !R.quiet && !S.black) { S.uf = S.t; const mw = y < 2000 ? 20 : 210; S.pk.push({ t: S.t, mw, d0: 0, pre: 1, dk: 25, f: 1, s: 1 }); S.dem += mw; log(`Another ${mw} MW of embedded generation dropped out below 49 Hz`, 3); }
  if (abs(a) < lim || R.quiet || S.black || S.t - (S.rcT || 0) < 600) return; S.rcT = S.t; const mw = round((y < 2000 ? 20 : y < 2021 ? 350 : y < 2023 ? 250 : 90) * clamp(R.embS / 7400, .4, 1.3)); S.pk.push({ t: S.t, mw, d0: 0, pre: 1, dk: 25, f: 1, s: 1 }); S.dem += mw; log(`Embedded generation tripped on rate-of-change protection: about ${mw} MW at ${a.toFixed(3)} Hz/s`, 3); }
function shed(fr, q) { // a 5% stage really took off 931 MW in 2019: feeders now carry their own generation, so relays shed about half their nominal share
  const d0 = S.dem; S.z.forEach(z => { if (alive(0) || z.bs == 2) z.sv = max(0, z.sv - fr); }); S.dem *= 1 - fr; S.st.lfdd++; log(`LFDD stage ${q + 1} operated at ${S.f.toFixed(3)} Hz: ${round(d0 * fr)} MW of demand disconnected, about ${(44 * fr).toFixed(1)}m customers`, 3); alarm('lfdd', 1, 'LOW FREQUENCY DEMAND DISCONNECTION', 3); }
function respEnergy() { // called each 10 s
  for (const k in S.rs) { const q = S.rs[k]; if (k == 'MFR') { q.a = clamp((R.hr * .8 + 50) / max(1, q.lo), 0, 1); continue; } const u = q.p > 0 ? q.p / max(1, q.lo) : q.p / max(1, q.hi) * .5; q.e = clamp(q.e - u * 10 / DUR[k] + (u < .1 ? 10 / 5400 : 0), 0, 1); } }
const oldResp = () => E && E.yr < 2020.75; // before Dynamic Containment: battery trials, tendered firm response, static relays and steam plant on governors
const RSN = k => ({ DC: 'Dynamic Containment', DM: 'Dynamic Moderation', DR: 'Dynamic Regulation', SFFR: 'Static FFR', MFR: 'Mandatory response', ...(oldResp() ? E.yr < 2000 ? { DC: 'Not yet invented', DM: 'Not yet invented', DR: 'Not yet invented', SFFR: 'Pumped storage on LF relay', MFR: 'Part-loaded steam plant' } : { DC: 'Enhanced Frequency Response', DM: 'Firm response, dynamic', DR: 'Not yet invented', SFFR: 'Firm response, static' } : {}) }[k]);
function respReq() { const L = max(R.largest, 900) + 60; if (oldResp()) { const D = R.dem0 || S.dem, o = E.yr < 2000 ? { DC: 0, DM: 0, SFFR: 300 } : { DC: E.yr < 2018 ? 0 : 227, DM: 260, SFFR: 250 }; return { ...o, DR: 0, MFR: clamp(round((L * 1.12 - D * .0125 - o.DC - o.DM - o.SFFR) / 50) * 50, 300, 1400), L: round(L) }; } return respReq1(L); }
function respReq1(L) { const D = R.dem0 || S.dem, DM = 450, DR = 480, damp = D * .025 * .75, dc = clamp((L * 1.06 - damp - (DM + DR) * .95 - S.rs.MFR.lo * .5) * (1 + 60e3 / R.E * .3) + 250, 500, 1500); return { DC: round(dc / 50) * 50, DM, DR, SFFR: 250, MFR: clamp(round((L - 900) / 2 / 50) * 50 + 200, 200, 600), L: round(L) }; }
function respDesk() { const q = respReq(); for (const k of ['DC', 'DM', 'DR', 'SFFR', 'MFR']) { S.rs[k].lo = q[k]; if (k != 'SFFR') S.rs[k].hi = k == 'DC' ? q[k] * .9 : q[k]; if (oldResp() && k == 'DM') S.rs[k].c = 'MFR'; } }

/* ---------- load flow ---------- */
function connected() { return islands().n <= 2; }
function islands() { const c = new Int16Array(M.N).fill(-1), sz = []; let n = 0; for (let s = 0; s < M.N; s++) { if (c[s] >= 0 || S.nd[s]) continue; const q = [s]; c[s] = n; let k = 0; while (q.length) { const a = q.pop(); k++; for (const [e, b] of M.adj[a]) if (!S.ck[e] && c[b] < 0 && !S.nd[b]) c[b] = n, q.push(b); } sz.push(k); n++; } return { c, sz, n }; }
function topo() { R.topo = 0; const { c, sz } = islands(); const m = sz.indexOf(max(...sz)); let lost = 0; const was = R.main.slice(); R.isl = c; R.mainI = m;
  for (let n = 0; n < M.N; n++) { let ok = c[n] == m; if (!ok && c[n] >= 0) ok = M.hv.some((h, j) => S.hv[j].out <= S.t && (c[h.a] == c[n] && c[h.b] == m || c[h.b] == c[n] && c[h.a] == m)); R.main[n] = ok ? 1 : 0; if (was[n] && !ok) lost += M.sh[n]; }
  if (lost > .0002 && !R.quiet) S.st.ens += lost * S.dem / 3, log(`Local supply lost: ${round(lost * S.dem)} MW disconnected by network faults`, 3); R.iso = 0; for (let n = 0; n < M.N; n++) if (!R.main[n]) R.iso += M.sh[n]; }
const _r = [], cg = { r: 0, z: 0, p: 0, q: 0, d: 0 };
function flows(force) {
  if (R.topo || force) topo(); if (S.black && !S.black.main) { R.fl.fill(0); R.ld.fill(0); R.bf.fill(0); return; } const N = M.N, b = R.inj; b.fill(0); let sum = 0; const lv = n => R.main[n] && alive(M.nz[n]) ? 1 : 0;
  const ds = S.dem / max(.01, shareServed()); for (let n = 0; n < N; n++) if (lv(n)) b[n] = R.en[n] * (S.black ? S.z[M.nz[n]].sv : 1) - M.sh[n] * ds * S.z[M.nz[n]].sv;
  for (let i = 0; i < M.u.length; i++) { const u = S.u[i]; if (u.p) b[M.u[i].nd] += u.p; } const rp = R.resp || 0; if (rp) for (const i of M.bat) b[M.u[i].nd] += rp * M.u[i].cap / M.batc; S.ic.forEach((c, j) => b[M.ic[j].nd] += c.p);
  // HVDC links: radial islands get exactly their balance, embedded links follow set-point or the automatic share
  const isl = R.isl, net = {}; for (let n = 0; n < N; n++) if (isl[n] != R.mainI && R.main[n]) net[isl[n]] = (net[isl[n]] || 0) + b[n];
  M.hv.forEach((h, j) => { const q = S.hv[j]; let p; if (q.out > S.t) p = 0; else if (isl[h.a] != isl[h.b]) { const s = isl[h.a] != R.mainI ? net[isl[h.a]] : -net[isl[h.b]]; p = s || 0; } else p = q.sp != null ? q.sp : autoHv(j); if (q.out > S.t) q.p = 0; else if (force) q.p = p; else q.p += clamp(p - q.p, -400, 400); if (isl[h.a] != isl[h.b]) q.p = p; b[h.a] -= q.p; b[h.b] += q.p; });
  for (let n = 0; n < N; n++) if (isl[n] == R.mainI) sum += b[n]; else b[n] = 0; let sd = 0; for (let n = 0; n < N; n++) if (isl[n] == R.mainI) sd += M.sh[n] * lv(n); for (let n = 0; n < N; n++) if (isl[n] == R.mainI) b[n] -= sum * M.sh[n] * lv(n) / (sd || 1);
  solve(b, R.th); for (let i = 0; i < M.C; i++) { const off = S.ck[i] || S.nd[M.a[i]] || S.nd[M.b[i]]; R.fl[i] = off || M.no[i] ? 0 : (R.th[M.a[i]] - R.th[M.b[i]]) * M.y[i]; R.ld[i] = abs(R.fl[i]) / rating(i); }
  M.bd.forEach((B, k) => { let f = 0; for (const [c, s] of B.cut) f += s * R.fl[c]; for (const [h, s] of B.hv) f += s * S.hv[h].p; R.bf[k] = f; R.bl[k] = blimit(k, f); });
}
const shareServed = () => { let a = 0; for (let n = 0; n < M.N; n++) if (R.main[n] && alive(M.nz[n])) a += M.sh[n] * S.z[M.nz[n]].sv; return a; };
function rating(i) { const c = G.ck[i], w = season(S.t), r = lerp(c[4] || c[3], c[3], sstep(.25, .75, w)); return max(r, 25) * M.fix[i] * (S.cfg.ckr?.[i] || 1) * (S.er2 && S.t - (S.er2[i] || -1e9) < 1200 ? 1.12 : 1); }
function autoHv(j) { const h = M.hv[j]; if (h.no) return 0; if (j == 0) { const f = R.bf[M.bi.B6] || 0; return clamp(f * .34, -2250, 2250); } if (j == 1) { const f = R.bf[M.bi.B0] || 0; return clamp(f * .6, -800, 800); } return 0; }
function blimit(k) { const B = M.bd[k], f = R.bf[k]; if (!B.cap) return 9e4; let a = 0, all = 0, big = 0, bo = 0; for (const [c] of B.cut) { const r = G.ck[c][3]; all += r; big = max(big, r); if (!S.ck[c]) { a += r; bo = max(bo, r); } } for (const [h] of B.hv) { all += M.hv[h].cap; if (!(S.hv[h].out > S.t)) a += M.hv[h].cap; else if (0) a += 0; } const cap = f < 0 ? B.rev : B.cap, s = lerp(.86, 1, season(S.t)); return round(cap * s * clamp((a - bo) / max(1, all - big), .15, 1) * (S.cfg.blim?.[B.n] || 1) * (E ? EB[B.n]?.(E.yr) ?? 1 : 1) * (1 + (S.tr[B.n] || 0))); }
// how much of today's transfer capability existed then: Scotland's links south grew in steps
const EB = { B6: y => y < 1994 ? .16 : y < 2013 ? .33 : y < 2018 ? .52 : y < 2019.8 ? .72 : y < 2024 ? .9 : 1, B4: y => y < 2015 ? .35 : y < 2019 ? .7 : y < 2023 ? .85 : 1, B2: y => y < 2015 ? .45 : y < 2022 ? .85 : 1, B7a: y => y < 2018 ? .7 : 1, B1a: y => y < 2015 ? .4 : 1, B0: y => y < 2019 ? .35 : 1 };
function matvec(x, o, ex) { if (ex) for (let n = 0; n < M.N; n++) o[n] = ex[n] * x[n]; else for (let n = 0; n < M.N; n++) o[n] = 0; for (let i = 0; i < M.C; i++) { if (R.offv[i]) continue; const a = M.a[i], b = M.b[i], f = (x[a] - x[b]) * M.y[i]; o[a] += f; o[b] -= f; } }
function solve(b, x, ex, tol = .8) { // Jacobi-preconditioned conjugate gradients, warm started
  const N = M.N, I = R.isl, m = R.mainI; if (!cg.r) for (const k in cg) cg[k] = new Float64Array(N); const { r, z, p, q, d } = cg; R.offv = R.offv || new Uint8Array(M.C); if (ex) d.set(ex); else d.fill(0);
  for (let i = 0; i < M.C; i++) { const o = M.no[i] || S.ck[i] || I[M.a[i]] != m || I[M.b[i]] != m ? 1 : 0; R.offv[i] = o; if (!o) d[M.a[i]] += M.y[i], d[M.b[i]] += M.y[i]; } for (let n = 0; n < N; n++) if (I[n] != m) x[n] = 0;
  matvec(x, q, ex); let rz = 0, nb = 0; for (let n = 0; n < N; n++) { r[n] = d[n] ? b[n] - q[n] : 0; z[n] = d[n] ? r[n] / d[n] : 0; p[n] = z[n]; rz += r[n] * z[n]; nb = max(nb, abs(r[n])); }
  let it = 0; for (; it < 700 && nb > tol; it++) { matvec(p, q, ex); let pq = 0; for (let n = 0; n < N; n++) pq += p[n] * q[n]; if (pq <= 0) break; const a = rz / pq; let r2 = 0; nb = 0; for (let n = 0; n < N; n++) { x[n] += a * p[n]; r[n] -= a * q[n]; z[n] = d[n] ? r[n] / d[n] : 0; r2 += r[n] * z[n]; const v = abs(r[n]); if (v > nb) nb = v; } const be = r2 / rz; rz = r2; for (let n = 0; n < N; n++) p[n] = z[n] + be * p[n]; } R.it = it;
}
function n1scan(top = 24) { // secure the system: what overloads if each heavily loaded circuit is lost?
  const x0 = R.th.slice(), b = Float64Array.from(R.inj), L = [...R.ld.keys()].filter(i => !M.no[i] && !S.ck[i] && G.nodes[M.a[i]][2] >= 275 && !G.ck[i][6]).sort((a, b) => abs(R.fl[b]) - abs(R.fl[a])).slice(0, top), out = [];
  for (const i of L) { S.ck[i] = { w: 'X' }; const k = islands(); if (k.sz[k.c[M.a[i]]] < 50 || k.c[M.a[i]] != k.c[M.b[i]]) { delete S.ck[i]; continue; } const x = x0.slice(); solve(b, x); let w = -1, wl = 0; for (let j = 0; j < M.C; j++) if (!S.ck[j] && !M.no[j]) { const l = abs((x[M.a[j]] - x[M.b[j]]) * M.y[j]) / rating(j); if (l > wl && l > R.ld[j] + .03) wl = l, w = j; } delete S.ck[i]; if (wl > .9) out.push({ c: i, w, l: wl }); } R.n1 = out.sort((a, b) => b.l - a.l).slice(0, 12); return R.n1;
}

/* ---------- voltage: decoupled reactive power solution at every substation. Regions drive the shunts; machines hold their own terminals ---------- */
function voltInit() { // spread reactors and capacitors over the substations that list them, with a little everywhere else
  const zp = M.zpk.map(v => v || 1); M.nre = Float64Array.from(G.nodes, (n, i) => n[7] * .85 + 250 * M.pk[i] / zp[M.nz[i]]); M.nca = Float64Array.from(G.nodes, (n, i) => n[6] * .7 + 350 * M.pk[i] / zp[M.nz[i]]); M.zn = ZN.map((_, z) => M.nz.filter(q => q == z).length);
}
/* reactive capability of one unit at its present output, MVAr: [most it can absorb, most it can give] */
function unitQ(i) { const m = M.u[i], u = S.u[i]; if (u.st == 3 || R.main[m.nd] == 0) return [0, 0]; if (m.H) return u.st == 2 && (u.p || m.t == T.PS) ? [-.33 * m.cap, .5 * m.cap] : [0, 0]; if (m.t == T.BAT) return [-.3 * m.cap, .3 * m.cap]; return u.p > m.cap * .05 ? [-.33 * m.cap * (m.t == 7 ? 1 : .6), .33 * m.cap * (m.t == 7 ? 1 : .6)] : [0, 0]; }
const VSC = /IFA2|Nemo|NSL|Viking|EWIC|Greenlink|ElecLink/;
function voltage() {
  const N = M.N, Z = ZN.length; if (!R.v) { R.v = new Float64Array(N).fill(1.005); R.qn = new Float64Array(N); R.qx = new Float64Array(N); R.vb = new Float64Array(N); } const q = R.qn, ex = R.qx, b = R.vb, V = R.v; q.fill(0); const live = n => R.isl && R.isl[n] == R.mainI && R.main[n] && alive(M.nz[n]);
  for (let i = 0; i < M.C; i++) { if (S.ck[i] || M.no[i]) continue; const x = G.ck[i][6] ? -R.fl[i] * R.fl[i] * G.ck[i][2] / 1e4 : M.qgen[i] - R.fl[i] * R.fl[i] * G.ck[i][2] / 1e4; q[M.a[i]] += x / 2; q[M.b[i]] += x / 2; }
  const nt = 1 - sstep(5, 9, hod(S.t)) + sstep(21, 24, hod(S.t)), ds = S.dem / max(.01, shareServed()), nat = new Float64Array(Z), up = new Float64Array(Z), dn = new Float64Array(Z), use = new Float64Array(Z), old = E && E.yr < 2000 ? .1 : 0; // cables and new appliances have turned night demand from inductive to nearly neutral
  for (let n = 0; n < N; n++) { const z = M.nz[n], d = M.sh[n] * ds * S.z[z].sv; q[n] -= d * (lerp(.2, .05, nt) + old) - M.pk[n] * .035 * (old ? .3 : 1) - (R.zR?.[z]?.[0] || 0) * M.roof[n] * .04; nat[z] += q[n]; const s = S.z[z]; q[n] += s.ca * M.nca[n] - s.re * M.nre[n] - (s.tap > S.t ? (60 / M.zn[z] + M.pk[n] * .03) : 0); }
  // automatic voltage regulators: output follows the gap between set point and measured voltage, within limits
  const D = R.avr = []; const add = (n, lo, hi, set, id, fix) => { if (hi - lo > 1 && live(n)) D.push({ n, lo, hi, set, id, fix, k: (hi - lo) / .05, q: 0 }); const z = M.nz[n]; up[z] += hi; dn[z] -= lo; };
  M.u.forEach((m, i) => { const [lo, hi] = unitQ(i), u = S.u[i]; if (hi) add(m.nd, lo, hi, u.vs || 1.01, i, u.qs); }); M.sync.forEach((c, i) => { if (S.sy[i] && alive(c.z)) add(c.nd, -110, 150, 1.005, 'y' + i); }); S.ic.forEach((c, j) => { if (VSC.test(M.ic[j].n) && c.out <= S.t) add(M.ic[j].nd, -.3 * M.ic[j].cap, .3 * M.ic[j].cap, 1.005, 'i' + j); });
  for (let pass = 0; pass < 4; pass++) { // clamp whichever machines hit a limit, then solve again
    for (let n = 0; n < N; n++) { b[n] = live(n) ? q[n] : 0; ex[n] = live(n) ? 60 + M.pk[n] * .25 : 0; b[n] += ex[n] * 1.0; } let ch = 0;
    for (const d of D) { if (d.fix != null) { d.q = clamp(d.fix, d.lo, d.hi); b[d.n] += d.q; } else if (d.cl) { b[d.n] += d.cl > 0 ? d.hi : d.lo; } else { ex[d.n] += d.k; b[d.n] += d.k * d.set; } } for (let n = 0; n < N; n++) if (!ex[n]) ex[n] = 1, b[n] = 1;
    solve(b, V, ex, .5); for (const d of D) { if (d.fix != null) continue; const y = d.k * (d.set - V[d.n]); if (!d.cl) { if (y > d.hi) d.cl = 1, ch++; else if (y < d.lo) d.cl = -1, ch++; } d.q = clamp(y, d.lo, d.hi); } if (!ch) break; }
  for (const d of D) use[M.nz[d.n]] += d.q; R.qu = {}; for (const d of D) R.qu[d.id] = round(d.q);
  // regional figure: the main 400 kV (or highest) busbars, weighted by demand
  const a = new Float64Array(Z), w = new Float64Array(Z); for (let n = 0; n < N; n++) if (live(n) && G.nodes[n][2] >= 275) { const x = M.pk[n] + 60, z = M.nz[n]; a[z] += V[n] * x; w[z] += x; } for (let z = 0; z < Z; z++) if (!w[z]) for (let n = 0; n < N; n++) if (M.nz[n] == z && live(n)) a[z] += V[n], w[z]++;
  R.vz = []; for (let z = 0; z < Z; z++) { const s = S.z[z], raw = w[z] ? 400 * a[z] / w[z] : 400; s.v += (raw - s.v) * (R.quiet ? 1 : .5); const A = M.nre.reduce((t, v, n) => t + (M.nz[n] == z ? v : 0), 0), C = M.nca.reduce((t, v, n) => t + (M.nz[n] == z ? v : 0), 0); R.vz[z] = { q: round(nat[z]), bal: round(nat[z] - s.re * A + s.ca * C), up: round(up[z]), dn: round(dn[z]), use: round(use[z]), A, C };
    if (S.auto.voltage && !s.man) { const e = raw - 402, g = e * .02; if (e > 1.5) { const d = min(s.ca, g); s.ca -= d; s.re = clamp(s.re + g - d, 0, 1); } else if (e < -1.5) { const d = min(s.re, -g); s.re -= d; s.ca = clamp(s.ca - g - d, 0, 1); } } }
  if (S.black) return; S.z.forEach((z, i) => { const hi = z.v > 418, lo = z.v < 382; alarm('v' + i, hi || lo, `${hi ? 'High' : 'Low'} voltage ${ZN[i][1]}: ${z.v.toFixed(0)} kV on the 400 kV system`, z.v > 424 || z.v < 375 ? 3 : 2, { z: i }); if (z.v > 420 || z.v < 380) S.st.vv++; });
  let wn = -1, wx = .055; for (let n = 0; n < N; n++) if (live(n) && G.nodes[n][2] == 400 && abs(V[n] - 1) > wx) wx = abs(V[n] - 1), wn = n; R.vw = wn; alarm('vn', wn >= 0, wn >= 0 ? `${G.nodes[wn][1]} 400 kV at ${(V[wn] * 400).toFixed(0)} kV, outside 378 to 422` : '', 2, { nd: wn });
}

/* ---------- instructions ---------- */
const NTX = { 1: 120, 2: 120, 3: 120, 6: 60, 7: 60, 9: 60, 10: 15, 11: 5, 17: 120, 18: 120 }; // seconds from instruction to movement (Notice to Deviate)
const tgt = (i, t = S.t + 300) => { const u = S.u[i], m = M.u[i]; if (u.st == 3) return 0; const w = m.t >= 6 && m.t <= 8; let g = u.b != null && (t < u.bt || u.h) ? u.b : w ? R.av[i] : fpn(i, t); if (w) return min(g, R.av[i]); if (m.st) { if (g > 0 && u.e < g / 12) g = 0; else if (g < 0 && u.e > m.em * .99) g = 0; } return g; };
function boa(i, mw, o = {}) { // bid-offer acceptance on one unit
  i = +i; mw = +mw; const u = S.u[i], m = M.u[i], t = S.t; if (!m.bm) return m.n + ' is not a Balancing Mechanism unit'; if (u.st == 3) return m.n + ' is unavailable'; if (!alive(m.z)) return m.n + ' has no grid supply: region still dead'; if (R.main[m.nd] == 0) return m.n + ' is cut off from the grid';
  if (S.lock.boa > t && !o.snap && !o.ph) return 'Electronic dispatch is down: message the station instead'; const w = m.t >= 6 && m.t <= 8; if (m.t == 0 && !S.black) return 'Nuclear is inflexible: no BOA accepted';
  if (w) { if (mw >= R.av[i] - 1) { rel(i); return ''; } mw = max(0, mw); } else if (m.st) { mw = clamp(mw, -m.cap, m.cap); if (mw > 0 && u.e < .5) return m.n + ' is empty'; if (mw < 0 && u.e > m.em * .99) return m.n + ' is full'; }
  else { mw = clamp(mw, 0, R.av[i] || m.cap); if (mw > 0 && mw < m.sel) mw = m.sel; if (mw == 0 && u.st == 2 && t - u.ton < m.mnzt * 60 && !o.snap) return `${m.n}: minimum run time ${m.mnzt} min not met`; if (mw > 0 && u.st == 0) { if (t - u.tof < m.mzt * 60 && !S.black && !o.snap) return `${m.n}: minimum off time ${m.mzt} min not met`; const nd = S.black ? (m.H && m.t != T.PS && m.t != T.HYD ? max(m.ndz, m.t == T.PEAK ? 20 : 240 + 300 * hash(i, 9, S.seed)) : 5) : m.ndz; if (nd > 0 && !o.snap) { u.st = 1; u.ts = t + nd * 60; if (!R.quiet) log(`${m.n} instructed to synchronise for ${hhmm(u.ts)}`, 0, { u: i }); } else u.st = 2, u.ton = t; } }
  if (w && u.st != 2) u.st = 2; const p0 = u.p; if (!o.snap && !S.black && u.st == 2 && !(u.nt > t)) u.nt = t + (NTX[m.t] || 0), u.pb = u.b ?? null; u.b = mw; u.bt = S.black ? FAR : max(spStart(t) + 3 * SP, u.st == 1 ? u.ts + m.mnzt * 60 : 0); if (o.hold) u.h = 1; u.c = o.c || u.c || ''; S.st.boa++; if (o.snap) u.p = mw; else if (!R.quiet && Sim.sent) Sim.sent('BOAI', i, p0, mw); return '';
}
function rel(i) { const u = S.u[+i]; u.b = null; delete u.nt; u.h = 0; u.c = ''; if (u.st == 1) u.st = 0; }
/* Boundary flow equals the net export of the exporting side, so only turn-up behind a full boundary is off limits. */
function blocked(i, up, set = R.act) { if (!up) return 0; const n = M.u[i].nd; for (const k of set || []) if (M.bd[k].side[n] == ((set === R.act ? R.bf[k] : R.bfw[k]) >= 0 ? 1 : 0)) return 1; return 0; }
function cands(up, o) {
  const L = [], t = S.t; for (let i = 0; i < M.u.length; i++) { const m = M.u[i], u = S.u[i]; if (!m.bm || u.st == 3 || u.h || m.t == 0 || R.main[m.nd] == 0 || !alive(m.z)) continue; if (o.side && M.bd[o.side[0]].side[m.nd] != o.side[1]) continue; if (!o.side && !o.any && blocked(i, up)) continue; if (u.st == 1 || o.ty && !o.ty.includes(m.t)) continue; const w = m.t >= 6 && m.t <= 8, c = tgt(i), mel = R.av[i], f = w ? mel : fpn(i, t + 300), rl = o.snap ? 1e9 : (up ? m.ru : m.rd) * 10;
    if (up) { if (w) { if (u.b != null && c < mel - 2 && u.c == '') L.push([i, m.bid, min(mel - c, rl), c]); continue; } if (m.st) { if (u.e > m.em * .15 && c < m.cap) L.push([i, c < f ? m.bid : m.off + (m.t == 11 ? 0 : 10), min(m.cap - c, m.t == 11 ? m.cap : 1e9), c]); continue; } if (u.st == 2 && c >= m.sel * .95) { if (mel - c > 1) L.push([i, c < f - 1 ? m.bid : m.off, min(mel - c, rl), c]); } else if (u.st == 0 && (m.ndz <= 12 || o.snap) && t - u.tof > m.mzt * 60) L.push([i, m.off + 25, mel, 0, m.sel]); }
    else { if (w) { if (c > 3 && (u.b == null || u.c == '' || o.side)) L.push([i, m.bid, c, c]); continue; } if (m.st) { if (u.e < m.em * .88 && c > -m.cap) L.push([i, c > f ? m.off : m.bid - 4, c + m.cap, c]); continue; } if (u.st == 2 && c > m.sel + 1) L.push([i, c > f + 1 ? m.off : m.bid, min(c - m.sel, rl), c]); else if (u.st == 2 && (o.desync || m.t == T.PEAK || m.t == T.HYD) && c > 0 && t - u.ton > m.mnzt * 60) L.push([i, m.bid - (m.t == 1 || m.t == 3 ? 45 : 5), c, c, c]); } }
  return L.sort((a, b) => up ? a[1] - b[1] : b[1] - a[1]);
}
function bulk(mw, o = {}) { // bulk dispatch: spread an increase or decrease over the cheapest plant
  mw = +mw; if (S.lock.bulk > S.t && !o.snap) return 0; const up = mw > 0; let left = abs(mw), n = 0; for (const [i, pr, room, c, blk] of cands(up, o)) { if (left < 4 || o.lim && n >= o.lim) break; let a = min(room, left); if (blk) { if (left < blk * .6) continue; a = max(a, blk); } if (a < 2) continue; const was = S.u[i].c; const e = boa(i, up ? c + a : c - a, { c: o.c ?? (S.u[i].b == null ? '' : was), snap: o.snap, ph: o.ph }); if (!e) { left -= a; n++; } } R.last = { mw: up ? abs(mw) - left : left - abs(mw), n, t: S.t }; return R.last.mw;
}
function constrain(k, mw) { // reduce the flow across boundary k by mw: bids on the exporting side, offers on the other
  k = +k; mw = +mw; const s = R.bf[k] >= 0 ? 1 : 0, sn = R.quiet ? 1 : 0; mw = min(mw, cands(0, { side: [k, s], desync: mw > 600, snap: sn }).reduce((q, x) => q + x[2], 0)); if (mw < 15) return [0, 0]; const b = bulk(mw, { side: [k, 1 - s], c: '', snap: sn }), a = bulk(-max(b, mw * .25), { side: [k, s], c: M.bd[k].n, desync: mw > 600, snap: sn }); return [a, b]; } // replacement energy first, so a shortage in front never becomes a national one
function ctrade(k, mw) { S.ct ??= {}; if (S.t - (S.ct[k] || 0) < 1800) return 0; const s = R.bf[k] >= 0 ? 1 : 0, a = spStart(S.t) + 3 * SP, L = S.ic.map((c, j) => [(M.bd[k].side[M.ic[j].nd] == s ? 1 : -1) * planAt(S.pl.ic[j], a), j]).filter(x => x[0] > 100 && S.ic[x[1]].out <= S.t && (M.bd[k].side[M.ic[x[1]].nd] == s || s)).sort((a, b) => b[0] - a[0])[0]; if (!L || M.bd[k].side[M.ic[L[1]].nd] != s) return 0; S.ct[k] = S.t; const q = round(min(L[0], max(200, mw))); return act('trade', L[1], -q, 2) ? 0 : q; } // sell back imports that land behind the boundary
function bexp(b) { const B = M.bd[b], t = S.t + 300; let f = R.bf[b]; for (let i = 0; i < M.u.length; i++) if (B.side[M.u[i].nd] == 1 && S.u[i].st != 3) f += (S.u[i].st == 1 && S.u[i].ts > t ? 0 : tgt(i, t)) - S.u[i].p; S.ic.forEach((c, j) => { if (c.out <= S.t && B.side[M.ic[j].nd] == 1) f += planAt(S.pl.ic[j], t) - c.p; }); return f; }
function netDesk() { // constraint management
  R.act = []; M.bd.forEach((B, k) => { if (B.cap && abs(R.bf[k]) > .9 * R.bl[k]) R.act.push(k); }); if (!S.auto.network || S.black) return;
  M.bd.map((B, k) => B.cap ? [k, max(abs(bexp(k)), 0) / R.bl[k]] : [k, 0]).filter(x => x[1] > .93).sort((a, b) => b[1] - a[1]).forEach(([k]) => { const f = bexp(k); if (f * R.bf[k] < 0) return; const o = abs(f) - .95 * R.bl[k]; if (o > 25) { if (!R.act.includes(k)) R.act.push(k); const [, a] = constrain(k, min(o + 20, 1800)); if (o + a > 100) ctrade(k, o + a); } });
  // release constraint actions when there is room again
  const by = {}; S.u.forEach((u, i) => { if (u.b != null && u.c) (by[u.c] ??= []).push(i); }); for (const c in by) { const k = M.bi[c]; if (k == null) continue; let room = min(.91 * R.bl[k] - max(abs(R.bf[k]), abs(bexp(k))), 600); for (const b in M.bi) if (b != c && M.bd[M.bi[b]].cap && by[c].some(i => M.bd[M.bi[b]].side[M.u[i].nd] == (R.bf[M.bi[b]] >= 0 ? 1 : 0))) room = min(room, .94 * R.bl[M.bi[b]] - abs(bexp(M.bi[b]))); for (const i of by[c].sort((a, b) => M.u[a].bid - M.u[b].bid)) { const u = S.u[i], m = M.u[i], d = (m.t >= 6 && m.t <= 8 ? R.av[i] : fpn(i, S.t + 300)) - u.b; if (room < 30) { if (u.bt < S.t + 900) u.bt = S.t + 1800; continue; } if (d <= room) { room -= d; rel(i); } else { u.b += room; room = 0; } } }
}
function need(min = 5) { // MW the energy desk must add so that supply meets demand in `min` minutes
  if (S.black) return S.dem - R.mech; const t = S.t + min * 60, T1 = R.T, o = demand(t, T1, 1); let g = 0; for (let i = 0; i < M.u.length; i++) { const u = S.u[i]; if (u.st != 3 && (u.st != 1 || u.ts < t)) g += tgt(i, t); } S.ic.forEach((c, j) => { if (c.out <= S.t) g += clamp(planAt(S.pl.ic[j], t) + (c.ei && t < c.eiT ? c.ei : 0), -M.ic[j].cap, M.ic[j].cap); }); let e = 0; const a = min / 6; for (const k in R.emb) e += R.emb[k] + (R.embT[k] - R.emb[k]) * Math.min(1, a); return o * shareServed() + (S.dres || 0) - g - e; }
function energyDesk() { if (!S.auto.energy || !S.black && onPick() && abs(S.f - S.ft) < .15) return; if (S.lock.boa > S.t) { const e = need(4) + (S.ft - S.f) * 1200; if (S.t % 120 == 0 && abs(e) > 100) bulk(e, { ph: 1, lim: 3, any: 1 }); return; } /* systems down: three telephone calls every two minutes */ if (abs(S.f - S.ft) > .16 && !S.black) { R.hit ??= S.t; if (S.t - R.hit < 50) return; } else R.hit = null; /* a colleague needs the best part of a minute to read the event and send instructions */ const now = S.dem - R.mech, e = S.black ? now + (S.ft - S.f) * 2600 : need(4) * .85 + (S.ft - S.f) * 1200 + (R.resp || 0) * .15 + (S.int = clamp((S.int || 0) * .995 + (S.ft - S.f) * 50, -900, 900)); /* proportional plus slow integral */ R.err = e; if (abs(e) > 60) { let g = bulk(clamp(e, -2500, 2500) * .8); if (g < e * .5 && (S.f < 49.86 || e > 1500)) g += bulk(min(e - g, 2500) * .8, { any: 1 }); /* security of supply outranks constraint limits */ if (e > 400 && g < e * .5 && S.t - (R.sT || 0) > 300) { R.sT = S.t; R.urgent = e - g; stratDesk(); R.urgent = 0; } if (e > 400 && g < e * .4 && S.f < 49.8) emergency(); if (S.f < 49.3 && !S.cv) act('volt', 1); else if (S.cv && S.f > 49.95 && e < 300 && S.z.every(z => z.sv > .99)) act('volt', S.cv); if (e < -400 && g > e * .4) bulk(e * .5, { desync: 1 }); } }
/* A forecast pickup is ridden on pumped storage, batteries and hydro, every ten seconds, while the slower plant is left alone. */
const RIDE = [T.PS, T.BAT, T.HYD], onPick = () => S.pk.some(p => !p.s && p.n && abs(p.mw) > 250 && S.t > p.t - 60 && S.t < p.t + 480);
function pickDesk() { if (S.lock.boa > S.t) return; const t = S.t; let q = 0; S.u.forEach((u, i) => { if (u.st != 3 && M.u[i].bm && RIDE.includes(M.u[i].t)) q += tgt(i, t + 40) - u.p; }); /* what is already on its way */ const e = S.dem - R.mech - q + pickups(t + 40, 0) - pickups(t, 0) + (S.ft - S.f) * 900; if (abs(e) > 60) bulk(e, { ty: RIDE, any: 1 }); }
function extend() { S.u.forEach(u => { if (u.b != null && u.st == 2 && u.bt - S.t < 600 && u.bt < FAR) u.bt += SP; }); } // roll acceptances forward so they do not all lapse at once
function tidy() { // undo energy offers and bids that cancel each other out
  const up = [], dn = []; S.u.forEach((u, i) => { if (u.b == null || u.c || u.h || u.st != 2) return; const m = M.u[i]; if (m.t >= 6 && m.t <= 8) { if (!blocked(i, 1)) dn.push([i, R.av[i] - u.b, m.bid]); return; } const d = u.b - fpn(i, S.t + 300); if (d > 5) up.push([i, d, m.off]); else if (d < -5 && !blocked(i, 1)) dn.push([i, -d, m.bid]); }); let x = min(150, up.reduce((a, b) => a + min(b[1], M.u[b[0]].rd * 1.5), 0), dn.reduce((a, b) => a + min(b[1], M.u[b[0]].ru * 1.5), 0)); if (x < 20) return; /* no faster than the slower side can follow: pumps move in seconds, gas takes minutes */
  const go = (L, dir) => { let q = x; for (const [i, d] of L) { if (q < 10) break; const a = min(d, q); const c = S.u[i].b + dir * a; if (a >= d - 1 && S.t - S.u[i].ton > M.u[i].mnzt * 60) rel(i); else if (dir > 0 || M.u[i].st || c >= M.u[i].sel) S.u[i].b = c; else continue; q -= a; } }; go(up.sort((a, b) => b[2] - a[2]), -1); go(dn.sort((a, b) => a[2] - b[2]), 1); }
function emergency() { if (S.black || S.t - (R.emT || 0) < 600) return; R.emT = S.t; const j = S.ic.findIndex(c => c.p < -50 && !c.ei && c.out <= S.t); if (j >= 0) act('icEmerg', j, min(1000, -S.ic[j].p)); else act('icAssist'); }
function stratDesk() { // look ahead: hold enough synchronised headroom, footroom and inertia
  if (!S.auto.strategy || S.black) return; const p = S.pl, t = S.t; let hr = R.hr + min(2600, R.fast * .5), req = R.largest + 700 + R.ic * .03; for (const i of M.u.keys()) if (S.u[i].st == 1) hr += R.av[i] || M.u[i].cap;
  const short = []; for (let k = 2; k <= 8; k++) { let h = 0; M.u.forEach((m, i) => { const u = S.u[i]; if (!m.bm || u.st == 3 || m.t == 0 || m.t >= 6 && m.t <= 8) return; if (m.st) { h += min(m.cap, u.e) * .55; return; } const l = u.b != null && u.st ? max(u.b, 1) : p.lv[i][k]; if (l > 0) h += m.cap * u.av - min(l, m.cap); }); short.push(h - max(0, p.dem[k] - sup(k))); } const worst = min(...short) - req; R.strat = round(worst);
  if (worst < 0) { const L = M.disp.filter(i => { const u = S.u[i], m = M.u[i]; return u.st == 0 && m.bm && p.lv[i][3] == 0 && m.ndz <= 240 && t - u.tof > m.mzt * 60 && !blocked(i, 1) && m.cap > 40; }).sort((a, b) => M.u[a].off * (M.u[a].t == 1 ? 1 : 1.3) - M.u[b].off * (M.u[b].t == 1 ? 1 : 1.3)); let d = -worst; for (const i of L) { if (d <= 0) break; if (!boa(i, M.u[i].sel, { c: '' })) { d -= M.u[i].cap; S.st.emn += 0; } } }
  let ex = 0; for (const b of R.actF || []) ex = max(ex, abs(R.bfw[b]) - .94 * R.bl[b]); R.exF = ex; if (ex > 100 || R.urgent) { // energy that will have to move from behind the constraint to in front of it
    let av = 0; M.u.forEach((m, i) => { const u = S.u[i]; if (!m.bm || u.st == 3 || m.t == 0 || m.t >= 6 && m.t <= 8 || blocked(i, 1, R.actF)) return; if (m.st) { av += min(m.cap - max(0, p.lv[i][4]), u.e * .5); return; } const l = u.b != null && u.st ? u.b : p.lv[i][4]; if (l > 0) av += max(0, m.cap * u.av - p.lv[i][4]); }); let d = ex + R.largest * .5 - av; R.exA = av; if (R.urgent) d = max(d, R.urgent);
    if (d > 300) { const L = S.ic.map((c, j) => [p.ic[j][4], j]).filter(([v, j]) => v < -200 && S.ic[j].out <= t && !M.bd.some((B, b) => R.actF.includes(b) && B.side[M.ic[j].nd] == (R.bfw[b] >= 0 ? 1 : 0))).sort((a, b) => a[0] - b[0]); for (const [v, j] of L.slice(0, 3)) { if (d < 300) break; const q = round(min(-v, 800, d)); if (!act('trade', j, q, 2)) d -= q; } }
    if (d > 200) for (const i of M.disp.filter(i => { const u = S.u[i], m = M.u[i]; return u.st == 0 && m.bm && p.lv[i][3] == 0 && m.ndz <= 240 && m.cap > 40 && t - u.tof > m.mzt * 60 && !blocked(i, 1, R.actF); }).sort((a, b) => M.u[a].off - M.u[b].off)) { if (d < 200) break; if (!boa(i, M.u[i].sel, { c: '' })) d -= M.u[i].cap; } }
  const fr = R.fr + min(3000, M.sto.reduce((a, i) => a + (M.u[i].bm && S.u[i].st != 3 && S.u[i].e < M.u[i].em * .85 ? M.u[i].cap + S.u[i].p : 0), 0)) * .5; R.foot = round(fr - 1100); if (R.foot < -300) bulk(R.foot, { desync: 1 });
  if (R.E < 118e3) { const i = M.disp.filter(i => SLOW.has(M.u[i].t) && S.u[i].st == 0 && !blocked(i, 1) && t - S.u[i].tof > M.u[i].mzt * 60).sort((a, b) => M.u[a].off - M.u[b].off)[0]; if (i != null) { boa(i, M.u[i].sel); log(`${M.u[i].n} synchronised for inertia`, 0); } }
}
const sup = k => { const p = S.pl; let s = p.wnd[k] + p.sol[k] + otherEmb(p.t0 + k * SP); p.ic.forEach(a => s += a[k]); M.u.forEach((m, i) => { if (m.t < 6 || m.t > 8) s += S.u[i].st == 3 ? 0 : p.lv[i][k]; }); return s; };

/* ---------- other control-room actions. All take plain strings/numbers so phone calls and saves can carry them ---------- */
const A = {
  none() {}, mvar(i, q) { i = +i; const [lo, hi] = unitQ(i), m = M.u[i]; if (!hi) return m.n + ' has no reactive range at present'; const u = S.u[i]; if (q === '' || q == null) { delete u.qs; delete u.vs; return ''; } q = +q; if (q < lo - 5 || q > hi + 5) return `${m.n} can only give ${round(lo)} to ${round(hi)} MVAr`; u.qs = q; delete u.vs; S.st.boa++; Sim.sent && Sim.sent('MVAR', i, 0, q); return ''; },
  vset(i, kv) { i = +i; const m = M.u[i], b = G.nodes[m.nd][2], u = S.u[i]; kv = +kv; if (kv < b * .9 || kv > b * 1.1) return `Target must be ${round(b * .9)} to ${round(b * 1.1)} kV`; if (!unitQ(i)[1]) return m.n + ' is not holding voltage at present'; u.vs = kv / b; delete u.qs; S.st.boa++; Sim.sent && Sim.sent('VOLT', i, 0, kv); return ''; },
  fsm(i, on) { i = +i; const m = M.u[i], u = S.u[i]; if (!m.H || m.t == T.NUC) return m.n + ' cannot provide frequency response'; if (on && u.st != 2) return m.n + ' is not running'; if (!!u.fs == !!+on) return ''; u.fs = +on ? 1 : 0; const v = round(m.cap * .1) * (u.fs ? 1 : -1); S.rs.MFR.lo = max(0, S.rs.MFR.lo + v); S.rs.MFR.hi = max(0, S.rs.MFR.hi + v); S.st.boa++; Sim.sent && Sim.sent('REAS', i, 0, u.fs ? 'PSH' : 'LFS'); return ''; },
  ei0(i) { i = +i; const m = M.u[i], u = S.u[i]; if (u.st != 2) return m.n + ' is not running'; if (m.t == T.NUC) return 'Nuclear can only be taken off by emergency instruction when nothing else is left'; const p = u.p; u.p = 0; u.b = m.t >= 6 && m.t <= 8 || m.st ? 0 : null; u.bt = S.t + 7200; if (u.b == null) { u.st = 0; u.tof = S.t; } S.cost.energy += max(0, p) * 60; S.st.ei = (S.st.ei || 0) + 1; log(`Emergency Instruction: ${m.n} off immediately, ${round(p)} MW`, 2, { u: i }); sums(); return ''; },
  srate(i) { i = +i; S.er2 ??= {}; if (S.t - (S.er2[i] || 0) < 7200) return 'The line has used its short-term allowance. It must cool first'; S.er2[i] = S.t; log(`Short-term rating on ${M.ckn(i)} for 20 minutes`, 0, { ck: i }); return ''; },
  zdisc(z, p) { const s = S.z[+z]; s.sv = max(0, s.sv - p / 100); S.st.disc = (S.st.disc || 0) + 1; log(`Demand disconnection instructed: ${p}% of ${ZN[+z][1]}`, 3); return ''; }, boa: (i, mw) => boa(i, mw), tel: (i, mw) => boa(i, mw, { ph: 1 }), hold: (i, mw) => boa(i, mw, { hold: 1 }), release: i => { rel(i); return ''; }, bulk: mw => { let g = bulk(+mw); if (+mw > 200 && g < mw * .4) { const x = bulk(Math.min(mw - g, 2500), { any: 1 }); if (x) g += x, log(`Cheap plant used up: ${round(x)} MW called on behind full boundaries`, 1); if (g < mw * .4) R.short = S.t; } if (+mw < -200 && g > mw * .4) { g += bulk(mw - g, { desync: 1 }); if (g > mw * .4) R.long = S.t; } return g ? '' : S.lock.bulk > S.t ? 'Bulk dispatch is down' : 'No plant could respond'; }, fuel: (ty, mw) => bulk(+mw, { ty, desync: 1 }) ? '' : S.lock.bulk > S.t ? 'Bulk dispatch is down' : 'Nothing left to move there right now', nudge: (i, d) => boa(i, tgt(+i) + d), constrain(k, mw) { const a = -constrain(+k, +mw)[1], c = mw - a > 80 ? ctrade(+k, mw - a) : 0; if (a > 1) log(`Constraint action ${M.bd[k].n}: ${round(a)} MW bid off behind the boundary, replaced in front`, 0); if (a <= 1 && !c) (R.nb ??= {})[k] = S.t; return a > 1 || c ? '' : S.t - (S.ct?.[k] || 0) < 5400 ? 'Nothing left to bid off. A countertrade starts at the next gate' : 'No units left to bid off'; },
  relAll(c) { S.u.forEach((u, i) => { if (u.b != null && (c == null || u.c == c)) rel(i); }); return ''; },
  auto(d, v) { S.auto[d] = v == null ? (S.auto[d] ? 0 : 1) : +v; return ''; },
  resp(k, v) { v = clamp(+v, 0, { DC: 2500, DM: 1200, DR: 1000, SFFR: 600, MFR: 900 }[k]); S.rs[k].lo = v; if (k != 'SFFR') S.rs[k].hi = v; return ''; },
  trade(j, mw, h = 2) { j = +j; mw = +mw; const c = S.ic[j], m = M.ic[j], a = spStart(S.t) + 3 * SP; if (c.out > S.t) return m.n + ' is out of service'; const av = mw > 0 ? m.cap * c.av - planAt(S.pl.ic[j], a) : planAt(S.pl.ic[j], a) + m.cap * c.av; const q = min(abs(mw), av); if (q < 25) return m.n + ' has no spare capacity in that direction'; const g = planAt(S.pl.px, a), f = fprice(m.c, a), pr = mw > 0 ? max(g, f) * 1.15 + 18 : min(g, f) * .8 - 10; c.tr.push({ a, b: a + h * 3600, mw: mw > 0 ? q : -q, pr }); S.cost.trades += (mw > 0 ? q * h * max(0, pr - g * .5) : q * h * max(5, g - pr) * .6); for (let k = 3; k <= K; k++) { const t = S.pl.t0 + k * SP; if (t >= a && t < a + h * 3600) S.pl.ic[j][k] = clamp(S.pl.ic[j][k] + (mw > 0 ? q : -q), -m.cap * c.av, m.cap * c.av); } log(`Traded ${round(mw > 0 ? q : -q)} MW on ${m.n} from ${hhmm(a)} for ${h} h at £${round(pr)}/MWh`, 0); return ''; },
  icEmerg(j, mw) { j = +j; mw = +mw; const c = S.ic[j], m = M.ic[j]; if (c.out > S.t) return m.n + ' is out of service'; if (c.ei) return 'Emergency instruction already active on ' + m.n; c.ei = clamp(mw, -m.cap * c.av - c.p, m.cap * c.av - c.p); c.eiT = S.t + 5400; S.cost.trades += abs(c.ei) * 1.5 * 420; log(`Emergency Instruction issued on ${m.n}: ${c.ei > 0 ? '+' : ''}${round(c.ei)} MW for 90 min`, 2); S.st.ei = (S.st.ei || 0) + 1; return ''; },
  icAssist(j) { if (S.t - (S.ea || 0) < 3600) return 'Emergency Assistance already requested this hour'; const L = S.ic.map((c, i) => [M.ic[i].cap * c.av - c.p, i]).filter(([r, i]) => S.ic[i].out <= S.t && !S.ic[i].ei && r > 250).sort((a, b) => b[0] - a[0]); if (j == null && !L.length) return 'No link has spare import capacity'; j = j != null ? +j : L[0][1]; S.ea = S.t; const ok = rnd() < .72; log(`Emergency Assistance requested from ${TSO[M.ic[j].c]}: ${ok ? '500 MW agreed' : 'declined, their system is tight too'}`, ok ? 1 : 2); if (ok) return A.icEmerg(j, 500); return TSO[M.ic[j].c] + ' declined'; },
  hvdc(j, mw) { const h = M.hv[+j]; S.hv[+j].sp = mw === '' || mw == null || mw === 'auto' ? null : clamp(+mw, -h.cap, h.cap); return ''; },
  ck(i) { i = +i; const s = S.ck[i]; if (s) { if (s.w == 'F') return 'Faulted: cannot be re-energised until the owner has inspected it'; if (s.w == 'P') return s.rc ? 'Already being returned' : (s.rc = 1, s.tb = min(s.tb, S.t + rr(1.5, 4) * 3600), log(`Early return requested for ${M.ckn(i)}, expected ${hhmm(s.tb)}`, 0), ''); delete S.ck[i]; } else { S.ck[i] = { w: 'S', tb: FAR }; } R.topo = 1; flows(1); log(`${M.ckn(i)} circuit ${M.par[i]} switched ${S.ck[i] ? 'out' : 'in'}`, 0, { ck: i }); return ''; },
  react(z, re, ca) { const s = S.z[+z]; s.man = 1; if (re != null && re !== '') s.re = clamp(+re, 0, 1); if (ca != null && ca !== '') s.ca = clamp(+ca, 0, 1); return ''; }, reactAuto(z) { S.z[+z].man = 0; return ''; },
  syncVolt(z) { z = +z; const i = M.disp.filter(i => M.u[i].z == z && S.u[i].st == 0 && M.u[i].H > 200 && M.u[i].bm && S.t - S.u[i].tof > M.u[i].mzt * 60).sort((a, b) => M.u[b].cap - M.u[a].cap)[0]; if (i == null) return 'No offline synchronous unit in ' + ZN[z][1]; const e = boa(i, M.u[i].sel, { c: '' }); if (!e) S.cost.voltage += 9000; return e; },
  notice(k) { const names = { EMN: 'Electricity Margin Notice', HRDR: 'High Risk of Demand Reduction', DCI: 'Demand Control Imminent', NRAPM: 'Negative Reserve Active Power Margin', CMN: 'Capacity Market Notice' }; if (S.nt[k]) { delete S.nt[k]; log(`${names[k]} cancelled`, 1); return ''; } S.nt[k] = S.t; S.st.emn++; log(`${names[k]} issued`, 2); if (k == 'EMN' || k == 'HRDR' || k == 'CMN') { const h = { EMN: .5, HRDR: .7, CMN: .4 }[k]; M.disp.forEach(i => { const u = S.u[i]; if (u.st == 3 && u.pl && u.tb < FAR && rnd() < h * .35) { u.tb = min(u.tb, S.t + rr(2, 5) * 3600); } else if (u.st != 3 && M.u[i].t == 1 && rnd() < h) u.av = min(1.03, u.av + rr(.005, .03)); }); M.ic.forEach((c, j) => { if (S.ic[j].out <= S.t && rnd() < h) S.ic[j].tr.push({ a: S.t + 5400, b: S.t + 6 * 3600, mw: c.cap * rr(.08, .3), pr: 0 }); }); } if (k == 'NRAPM') M.s.length && (S.nr = S.t); return ''; },
  dfs(mw = 250) { if (S.t - (S.dfsT || 0) < 4 * 3600) return 'Demand Flexibility Service already used in this window'; S.dfsT = S.t; S.pk.push({ t: S.t + 3600, mw: -mw, d0: 5, dk: 60, pre: .6, f: rr(.7, 1.1), n: 'Demand Flexibility Service' }); S.cost.reserve += mw * 1.5 * 350; log(`Demand Flexibility Service: ${mw} MW of household and business turn-down bought for ${hhmm(S.t + 3600)}`, 0); return ''; },
  maxgen() { if (S.lock.mg > S.t) return 'Maximum Generation already in force'; S.lock.mg = S.t + 7200; let g = 0; M.u.forEach((m, i) => { if (m.t == 1 && S.u[i].st == 2) { S.u[i].av += .025; g += m.cap * .025; } }); S.cost.reserve += 250e3; weather(0); log(`Maximum Generation service invoked: about ${round(g)} MW above normal output`, 2); return ''; },
  volt(k) { k = +k; const tot = S.cv == k ? 0 : k; S.cv = tot; log(tot ? `Voltage reduction stage ${tot} instructed to all distribution networks (about ${round(S.dem * .025 * tot)} MW)` : 'Voltage reduction withdrawn', 2); return ''; },
  disc(p) { p = +p; S.z.forEach(z => z.sv = max(0, z.sv - p / 100)); S.st.disc = (S.st.disc || 0) + 1; log(`Demand disconnection instructed: ${p}% of every region`, 3); return ''; },
  restore(z, p = 5) { const go = i => { const s = S.z[i]; if (S.black && s.bs != 2) return; s.sv = min(1, s.sv + p / 100); }; if (z == null || z === 'all') S.z.forEach((_, i) => go(i)); else go(+z); if (S.z.every(z => z.sv > .999) && !S.black) { S.ld.fill(0); alarm('lfdd', 0); log('All demand restored', 1); } return ''; },
  target(f) { S.ft = +f; log(`Target frequency set to ${(+f).toFixed(3)} Hz for time-error correction`, 0); return ''; },
  recall(i) { return A.ck(i); }, start(i) { i = +i; if (S.u[i].st == 1) return `${M.u[i].n} is already starting`; if (S.u[i].st == 2 && S.u[i].p > 1) return `${M.u[i].n} is already synchronised`; return boa(i, M.u[i].sel || M.u[i].cap * .5); }, log(...t) { log(t.join('|'), 1); }, cost(k, v) { S.cost[k] += +v; }, pk(mw, m, n) { S.pk.push({ t: S.t + m * 60, mw: +mw, d0: 2, f: rr(.8, 1.2), n }); },
  out(i, h) { trip(+i, h * 60, 1); }, derate(i, f, h) { S.u[+i].av = +f; weather(0); }, ckout(i, h) { S.ck[+i] = { w: 'S2', tb: S.t + h * 3600 }; R.topo = 1; log(`${M.ckn(+i)} switched out for safety`, 1, { ck: +i }); }, rep(v) { S.st.rep = (S.st.rep || 0) + +v; }, fault(i, h, why) { ckFault(+i, why || 'fault', +h); }, zbid(z, f, h) { M.u.forEach((m, i) => { if ((m.t == 6 || m.t == 7) && m.z == +z) boa(i, R.av[i] * f, { c: '' }); }); }, lock(k, m) { S.lock[k] = S.t + m * 60; }, bl(b, f, h) { S.tr[b] = +f; S.ev.push({ t: S.t + h * 3600, f: 'blEnd', a: [b] }); S.ev.sort((a, b) => a.t - b.t); }, gic(h) { S.gic = S.t + h * 3600; },
  maybe(p, m, f, ...a) { if (rnd() < +p) { S.ev.push({ t: S.t + m * 60 * rr(.5, 1.5), f, a }); S.ev.sort((a, b) => a.t - b.t); } }, trip(i, h) { i = +i; const p = trip(i, (h || rr(3, 24)) * 60); Sim.on && Sim.on('trip', M.u[i].n, p); }, icTrip(j, m, fr = 1) { icTrip(+j, +m, +fr); }, resLoss(k, v) { S.rs[k].lo = max(0, S.rs[k].lo - v); S.rs[k].hi = max(0, S.rs[k].hi - v); }, ei(j, mw, h) { const c = S.ic[+j]; if (c.out > S.t) return 'Link is out of service'; c.ei = +mw; c.eiT = S.t + h * 3600; log(`${M.ic[+j].n} schedule changed by ${mw > 0 ? '+' : ''}${mw} MW for ${h} h`, 0); return ''; },
  bsStart(i) { i = +i; const m = M.u[i], u = S.u[i], z = S.z[m.z]; if (!S.black) return 'Only in system restoration'; if (!m.ss) return m.n + ' cannot self-start'; if (u.st == 3 && u.tb > S.t + 86400) return m.n + ' is unavailable'; if (z.bs) return ZN[m.z][1] + ' is already live'; if (z.tb) return 'Already starting in ' + ZN[m.z][1]; z.tb = S.t + rr(8, 20) * 60; z.bu = i; log(`${m.n} asked to self-start and energise ${ZN[m.z][1]}, about ${round((z.tb - S.t) / 60)} min`, 1); return ''; },
  bsLink(z) { z = +z; const s = S.z[z], B = S.black; if (!B) return 'Only in system restoration'; if (!B.main) return 'Start a self-start station first'; if (s.bs == 2) return ZN[z][1] + ' already joined'; if (s.lk) return 'Already in progress'; const n = [...M.zadj[z]].some(k => S.z[k].bs == 2); if (!n) return ZN[z][1] + ' has no live neighbour yet'; if (R.mech < 80) return 'Skeleton too weak: at least 80 MW running needed'; s.lk = S.t + (s.bs ? 8 : 15) * 60; log(`${s.bs ? 'Synchronising' : 'Energising a corridor to'} ${ZN[z][1]}, ready ${hhmm(s.lk)}`, 1); return ''; },
  bsLoad(z, mw) { z = +z; mw = +mw; const s = S.z[z]; if (!S.black || s.bs != 2) return 'Region is not live'; const d = (R.dem0 || 3e4) * M.zsh[z]; s.sv = clamp(s.sv + mw / d, 0, 1); return ''; }
};
function act(f, ...a) { if (!A[f]) return 'Unknown action ' + f; const e = A[f](...a) || ''; if (e && !R.quiet) Sim.on && Sim.on('refuse', e, 1); return e; }

/* ---------- faults ---------- */
function trip(i, mins, quiet) { const u = S.u[i], m = M.u[i]; if (u.st == 3) return 0; const p = u.p; u.st = 3; u.p = 0; u.b = null; u.h = 0; u.c = ''; u.tb = S.t + (mins || rr(1.5, 30) * 60) * 60; R.avT[i] = R.av[i] = 0; S.st.trips++; if (!quiet || p > 5) log(`${m.n} (${m.g}) tripped: ${round(p)} MW lost`, p > 250 ? 3 : 2, { u: i }); Sim.tripped && Sim.tripped(i, p); sums(); return p; }
function icTrip(j, mins, frac = 1) { const c = S.ic[j], p = c.p * frac; if (frac >= 1) { c.out = S.t + mins * 60; c.p = 0; } else { c.av *= 1 - frac; c.p *= 1 - frac; } log(`${M.ic[j].n} interconnector tripped${frac < 1 ? ' one pole' : ''}: ${round(abs(p))} MW ${p > 0 ? 'import' : 'export'} lost`, 3); S.st.trips++; sums(); }
function ckFault(i, why, h) { if (S.ck[i]) return; const was = { w: 'F', tb: S.t + h * 3600, why, t: S.t }; S.ck[i] = was; R.topo = 1; flows(1); log(`${M.ckn(i)} circuit ${M.par[i]} tripped: ${why}`, 2, { ck: i }); Sim.faulted && Sim.faulted(i, why); }
function collapse(why) { if (S.black) return; S.black = { t: S.t, main: 0, why, t60: 0 }; S.f = 0; S.u.forEach((u, i) => { const m = M.u[i]; u.p = 0; u.b = null; u.h = 0; if (u.st != 3) u.st = 0, u.tof = S.t; if (u.st != 3 && (SLOW.has(m.t) || m.t == 3) && rnd() < .25) u.st = 3, u.tb = S.t + rr(8, 70) * 3600; if (m.t == 0 && u.tb < FAR) u.st = 3, u.tb = S.t + rr(44, 80) * 3600; }); S.z.forEach(z => { z.sv = 0; z.bs = 0; z.tb = 0; z.lk = 0; }); S.ic.forEach(c => { c.p = 0; c.out = max(c.out, S.t + rr(8, 16) * 3600); c.ei = 0; }); S.dem = 0; S.ld.fill(0); R.fl.fill(0); R.ld.fill(0); S.al = {}; plan(); log(`TOTAL SYSTEM SHUTDOWN: ${why}. Electricity System Restoration Standard: 60% of demand within 24 h, 100% within 5 days.`, 3); alarm('black', 1, 'TOTAL SYSTEM SHUTDOWN: restoration in progress', 3); }
function blackTick() { // every 10 s while restoring
  const B = S.black; S.z.forEach((z, k) => { if (z.tb && S.t >= z.tb) { z.tb = 0; const u = S.u[z.bu]; if (rnd() < .12) { log(`${M.u[z.bu].n} failed to self-start. Try another station.`, 2); return; } z.bs = B.main ? 1 : 2; if (!B.main) { B.main = 1; S.f = 50; } u.st = 2; u.ton = S.t; const m = M.u[z.bu]; u.b = m.st ? m.cap * .12 : max(m.sel, m.cap * .3); u.p = u.b; u.bt = FAR; u.e = max(u.e, m.em * .6); z.sv = min(.5, u.p / ((R.dem0 || 3e4) * M.zsh[k])); z.off = 0; log(`${ZN[k][1]} energised by ${m.n}${z.bs == 1 ? ' as a separate power island' : ''}`, 1); R.topo = 1; } if (z.lk && S.t >= z.lk) { const isl = z.bs; z.lk = 0; z.bs = 2; R.topo = 1; log(`${ZN[k][1]} ${isl ? 'synchronised to' : 'energised from'} the main island`, 1); } });
  const r = liveShare(); if (!B.t60 && r >= .6) { B.t60 = S.t; log(`60% of demand restored after ${((S.t - B.t) / 3600).toFixed(1)} h (standard: 24 h)`, 1); } if (r > .985) { log(`System fully restored after ${((S.t - B.t) / 3600).toFixed(1)} h`, 1); S.st.rest = (S.t - B.t) / 3600; S.st.rest60 = (B.t60 - B.t) / 3600; S.black = null; S.z.forEach(z => { z.sv = 1; z.bs = 2; }); alarm('black', 0); S.u.forEach((u, i) => { u.h = 0; u.bt = min(u.bt, S.t + 7200); }); S.ld.fill(0); alarm('lfdd', 0); plan(1); M.disp.forEach(i => { const u = S.u[i]; if (u.st == 0) S.pl.lv[i].fill(0, 0, min(K, ceilSP(M.u[i].ndz))); }); return; }
  if (!S.auto.restore || S.t % 60) return;
  if (!B.main) { if (!S.z.some(z => z.tb)) { const L = M.u.filter(m => m.ss && !S.z[m.z].bs && !S.z[m.z].tb && !(S.u[m.i].st == 3 && S.u[m.i].tb > S.t + 86400)).sort((a, b) => b.cap * (b.t == 10 ? 3 : 1) - a.cap * (a.t == 10 ? 3 : 1)); const seen = {}; let n = 0; for (const m of L) if (!seen[m.z] && n < 3) { seen[m.z] = 1; n++; A.bsStart(m.i); } } return; }
  S.z.forEach((z, k) => { if (z.bs != 2 && !z.lk && !z.tb && [...M.zadj[k]].some(q => S.z[q].bs == 2) && R.mech > 80) A.bsLink(k); });
  const hr = headroom(), starting = S.u.filter(u => u.st == 1).length; if (starting < 7) { const L = M.disp.filter(i => S.u[i].st == 0 && M.u[i].bm && alive(M.u[i].z) && R.main[M.u[i].nd]).sort((a, b) => M.u[a].ndz - M.u[b].ndz || M.u[b].cap - M.u[a].cap); for (const i of L.slice(0, 3)) boa(i, M.u[i].sel); }
  if (hr > 60 && S.f > 49.8) { const blk = min(hr * .2, max(30, R.sync * .025)); const L = S.z.map((z, k) => k).filter(k => S.z[k].bs == 2 && S.z[k].sv < 1).sort((a, b) => S.z[a].sv - S.z[b].sv); if (L.length) A.bsLoad(L[0], blk); } else if (S.f > 50.12) { const L = S.z.map((z, k) => k).filter(k => S.z[k].bs == 2 && S.z[k].sv < 1); if (L.length) A.bsLoad(L[0], 60); }
  if (R.sync > 2500) M.wind.forEach(i => { const u = S.u[i]; if (alive(M.u[i].z) && u.b == null && R.av[i] > 20 && rnd() < .006) boa(i, R.av[i] * .4, { hold: 1 }); });
}
const ceilSP = m => Math.ceil(m / 30) + 1; const headroom = () => { let h = 0; M.u.forEach((m, i) => { const u = S.u[i]; if (u.st != 2 || !alive(m.z)) return; if (m.st) h += m.bm && u.e > m.em * .15 ? max(0, m.cap * .8 - u.p) : 0; else if (m.t < 6 || m.t > 8) h += max(0, R.av[i] - u.p); }); if (S.black) M.u.forEach((m, i) => { if (m.st && m.bm && S.u[i].st == 0 && alive(m.z) && S.u[i].e > m.em * .2) h += m.cap * .5; }); return h; };

/* ---------- main tick ---------- */
function step() {
  S.t++; const t = S.t; if (t % SP == 0) { plan(); flush(); }
  if (t % 300 == 0) { weather(); if (!S.black) { netDesk(); if (S.auto.energy) extend(); if (S.auto.response) respDesk(); } }
  while (S.ev.length && S.ev[0].t <= t) { const e = S.ev.shift(); try { (Sim.EV[e.f] || A[e.f] || (() => {}))(...(e.a || [])); } catch (x) { log('Event error: ' + e.f + ' ' + x.message, 1); } }
  // demand: forecast shape + fast and slow random walks, less anything disconnected
  if (t % 5 == 0 || !R.dem0) { S.n1 += -S.n1 / 18 + gauss() * 13; S.n2 += -S.n2 / 180 + gauss() * 14; R.dem0 = demand(t, R.T, 1); S.dres = (S.dres || 0) * .9995; }
  const tgtD = S.black ? (R.dem0 * liveShare()) : (R.dem0 + S.n1 + S.n2 + S.dres) * shareServed(); S.dem += clamp(tgtD - S.dem, -400, 400);
  plant(); swing(); if (S.cq && S.cq.length) Sim.cq();
  // energy, cost and statistics
  let c1 = 0, c2 = 0, mwh = 0, cv = 0, upv = 0; const st0 = S.st; for (let i = 0; i < M.u.length; i++) { const u = S.u[i]; if (u.b == null || u.st == 0 || u.st == 3) continue; const m = M.u[i], w = m.t >= 6 && m.t <= 8, d = u.p - (w ? R.av[i] : fpn(i, t)); if (abs(d) < 1 || S.black) continue; const c = d * (d > 0 ? min(m.off * R.scar, 6000) : max(-400, m.bid)) / 3600; if (u.c) { c1 += c; if (d < 0) cv -= d; } else { c2 += c; if (d > 0) upv += d; } mwh += abs(d) / 3600; if (t % 60 == 0) S.bp.push([d, d > 0 ? m.off * R.scar : m.bid]); }
  const cs = c2 > 0 && upv > 1 ? min(1, cv / upv) : 0; S.cost.constraint += c1 + c2 * cs; S.cost.energy += c2 * (1 - cs); st0.ex += cv / 3600; S.st.mwh += mwh; const r = S.rs; S.cost.response += (r.DC.lo * 3.2 + r.DC.hi * 1.8 + r.DM.lo * 4 + r.DM.hi * 2 + r.DR.lo * 9 + r.DR.hi * 4 + r.SFFR.lo * 4 + r.MFR.lo * 6) / 3600; S.cost.reserve += (R.largest * 1.5) / 3600;
  const x = abs(S.f - 50), st = S.st; st.n++; if (!S.black) { if (x <= .2) st.f50++; if (x <= .15) st.fop++; if (x > .5) st.fst++; st.fmin = min(st.fmin, S.f); st.fmax = max(st.fmax, S.f); S.te += (S.f - 50) / 50; } if (t % 10 == 0) { const q = S.black ? liveShare() : S.z.reduce((a, z, i) => a + z.sv * M.zsh[i], 0); if (q < .9995) st.ens += R.dem0 * (1 - q) / 360; }
  if (t % 10 == 0) { respEnergy(); R.ff.push(round(S.f * 1e3) / 1e3); if (R.ff.length > 1080) R.ff.shift(); if (S.black) blackTick(); else checks(); } R.f1 ??= []; R.f1.push(S.f); (R.d1 ??= []).push(R.tsd || S.dem); if (R.f1.length > 300) R.f1.shift(), R.d1.shift();
  if (t % 30 == 0) energyDesk(); if (t % 10 == 5 && S.pk.length && S.auto.energy && !S.black && onPick()) pickDesk(); if (t % 60 == 15 && S.auto.energy && !S.black) tidy(); if (t % 60 == 0 || R.topo) { flows(); if (t % 60 == 0) { minute(); if (!S.black) { if (S.auto.restore) autoRestore(); Sim.events && Sim.events(); Sim.chat && Sim.chat(); } } } if (t % 120 == 0) voltage(); if (t % 900 == 420) stratDesk();
}
function autoRestore() { if (S.f > 49.9 && S.z.some(z => z.sv < 1) && headroom() + R.fast * .5 > 700 && !S.cv) A.restore('all', 1.2); }
function flush() { // settlement period end
  if (S.bp.length) { const a = S.bp.filter(b => abs(b[0]) > 5), s = a.reduce((q, b) => q + abs(b[0]), 0); const net = a.reduce((q, b) => q + b[0], 0), side = a.filter(b => b[0] * net > 0).sort((x, y) => net > 0 ? y[1] - x[1] : x[1] - y[1]); let q = 0, v = 0; for (const b of side) { if (b[1] > 5000) continue; const m = min(abs(b[0]), 1500 - q); if (m <= 0) break; q += m; v += m * b[1]; } if (q) S.sip = round(v / q * 100) / 100; S.bp = []; } S.price = S.pl.px[0]; R.scar = clamp(S.price / 125 / max(.5, M.pf), 1, 25); S.ic.forEach(c => c.tr = c.tr.filter(x => x.b > S.t)); }
function minute() {
  const st = S.st, f = R.fuel, d = R.ndem; st.dmin = min(st.dmin, d); st.dmax = max(st.dmax, d); let co = 0, g = 0; const all = { ...R.emb }; for (const k in f) all[k] = (all[k] || 0) + f[k]; for (const k in all) { const p = max(0, all[k]); g += p; co += p * TD[k][1]; st.fuel[k] = (st.fuel[k] || 0) + p / 60; } const im = max(0, R.ic); g += im; co += im * 180; R.co2 = g ? co / g : 0; R.all = all; R.gen = g; st.co2 += co / 60; st.gen += g / 60;
  // protection: sustained overloads trip
  for (let i = 0; i < M.C; i++) { const l = R.ld[i]; if (l > 1) { R.ov ??= {}; R.ov[i] = (R.ov[i] || 0) + (l > 1.5 ? 5 : l > 1.25 ? 2 : l > 1.12 ? 1 : 0); if (l > 1.05) st.cv++; if (R.ov[i] > 16 && !Sim.noTrip) { R.ov[i] = 0; ckFault(i, `overload protection at ${round(l * 100)}%`, rr(.5, 2)); } } else if (R.ov?.[i]) R.ov[i] = max(0, R.ov[i] - 2); }
  M.bd.forEach((B, k) => { if (B.cap && abs(R.bf[k]) > R.bl[k] * 1.02) st.bv += 1; }); for (const i in S.ck) if (S.t >= S.ck[i].tb) { delete S.ck[i]; R.topo = 1; log(`${M.ckn(i)} circuit ${M.par[i]} returned to service`, 0, { ck: +i }); } for (const n in S.nd) if (S.t >= S.nd[n]) { delete S.nd[n]; R.topo = 1; log(`${G.nodes[n][1]} substation re-energised`, 1); } S.hv.forEach((h, j) => { if (h.out && h.out <= S.t) { h.out = 0; log(`${M.hv[j].n} HVDC link back in service`, 1); } });
  for (const m of S.msg) if (m.ph && m.done == null && S.t > m.x) choose(m.id, m.def ?? m.ch.length - 1);
  if (S.t % 300 == 0) { const w = (f[6] || 0) + (f[7] || 0) + (R.emb[6] || 0) + (R.emb[7] || 0); S.hist.push([S.t, +S.f.toFixed(3), round(S.dem), round(d), ...[0, 1, 2, 3].map(k => round(f[k] || 0)), round(w), round((f[8] || 0) + (R.emb[8] || 0) + (R.emb[16] || 0)), round(f[9] || 0), round(f[10] || 0), round(f[11] || 0), round(R.ic), round(R.embS - (R.emb[6] || 0) - (R.emb[7] || 0) - (R.emb[8] || 0) - (R.emb[16] || 0)), round(S.price), round(R.E / 1e3), round(R.co2), round(S.pl ? planAt(S.pl.dem, S.t) : 0), round(f[T.COAL] || 0), round(f[T.OIL] || 0)]); if (S.hist.length > 2016) S.hist.shift(); }
}
function checks() { // alarms, every 10 s
  const f = S.f; alarm('f', abs(f - 50) > .2, `Frequency ${f.toFixed(3)} Hz: outside operational limits`, abs(f - 50) > .5 ? 3 : 2); alarm('inertia', R.E < 102e3, `Inertia ${round(R.E / 1e3)} GVA.s below the 102 GVA.s minimum`, 2); const rq = S.rs.DC.lo + S.rs.DM.lo + S.rs.DR.lo + S.rs.SFFR.lo + S.dem * .02 + S.rs.MFR.lo * .6; alarm('resp', rq < R.largest * .97, `Response holding ${round(rq)} MW does not cover the largest loss (${R.lgN}, ${round(R.largest)} MW)`, 2); alarm('respE', ['DC', 'DM', 'DR'].some(k => S.rs[k].e < .25), 'Response batteries running low: restore frequency soon', 2);
  M.bd.forEach((B, k) => { if (B.cap) { const o = abs(R.bf[k]) / R.bl[k]; alarm('b' + k, o > (S.al['b' + k] ? .99 : 1.04), `${B.n} ${B.label}: ${round(abs(R.bf[k]))} MW against a ${R.bl[k]} MW limit`, o > 1.15 ? 3 : 2, { b: k }); } }); let w = -1, wl = 1.04; for (let i = 0; i < M.C; i++) if (R.ld[i] > wl) wl = R.ld[i], w = i; alarm('ol', w >= 0, w >= 0 ? `${M.ckn(w)} overloaded at ${round(wl * 100)}%` : '', wl > 1.25 ? 3 : 2, { ck: w });
  const mm = R.mg.slice(2, 12).reduce((a, b) => b.m < a.m ? b : a, { m: 9e9 }); alarm('margin', mm.m < 0, `Margin short by ${-mm.m} MW at ${mm.t ? hhmm(mm.t) : ''}`, mm.m < -1500 ? 3 : 2); alarm('reserve', R.hr + R.fast < R.largest, `Operating reserve ${round(R.hr + R.fast)} MW is below the largest loss`, 2);
  if (S.auto.strategy && mm.m < -500 && !S.nt.EMN && mm.t - S.t < 6 * 3600) A.notice('EMN'); if (S.auto.strategy && S.nt.EMN && R.mg.slice(1, 12).every(m => m.m > 600) && S.t - S.nt.EMN > 5400) A.notice('EMN');
}

/* ---------- plain-English advice used by every layout ---------- */
const vu = z => M.disp.some(i => M.u[i].z == z && S.u[i].st == 0 && M.u[i].H > 200 && M.u[i].bm && S.t - S.u[i].tof > M.u[i].mzt * 60);
const vl = z => { let b = -1, q = 20; for (const i of M.ohl) if (M.nz[M.a[i]] == z && !S.ck[i] && R.ld[i] < .3 && M.qgen[i] > q && G.ck.some((c, j) => j != i && !S.ck[j] && c[0] == M.a[i] && c[1] == M.b[i])) b = i, q = M.qgen[i]; return b; }; // a line with a live twin that is only adding reactive power
function advice() {
  const L = [], add = (lvl, txt, btn, ...a) => L.push({ lvl, txt, btn, a }), f = S.f; if (S.black) {
    const B = S.black; if (!B.main) { const m = M.u.filter(m => m.ss && !S.z[m.z].bs && !S.z[m.z].tb && !(S.u[m.i].st == 3 && S.u[m.i].tb > S.t + 86400)).sort((a, b) => b.cap - a.cap)[0]; add(3, 'The whole grid is off. Start a station that needs no outside power.', m ? 'Start ' + m.n : '', 'bsStart', m?.i); return L; }
    const z = S.z.findIndex((z, k) => z.bs != 2 && !z.lk && [...M.zadj[k]].some(q => S.z[q].bs == 2)); if (z >= 0) add(2, `Extend the live grid into ${ZN[z][1]}.`, 'Energise', 'bsLink', z); const off = M.disp.filter(i => S.u[i].st == 0 && M.u[i].bm && alive(M.u[i].z)).sort((a, b) => M.u[a].ndz - M.u[b].ndz)[0]; if (off != null) add(2, `${M.u[off].n} has grid supply and can start.`, 'Start it', 'start', off); const h = headroom(), k = S.z.map((_, k) => k).filter(k => S.z[k].bs == 2 && S.z[k].sv < 1).sort((a, b) => S.z[a].sv - S.z[b].sv)[0]; const e = round((S.dem - R.mech) + (50 - f) * max(80, S.dem * .06)), blk = round(min(h * .2, max(30, R.sync * .025))); if (!S.auto.energy && abs(e) > max(15, S.dem * .015)) add(abs(f - 50) > .4 ? 3 : 2, `Running plant is ${abs(e)} MW ${e > 0 ? 'below' : 'above'} the demand you have connected.`, e > 0 ? `Raise ${e} MW` : `Lower ${-e} MW`, 'bulk', e); if (k != null && h > 60 && f > 49.85) add(1, `${round(h)} MW spare. Reconnect homes in ${ZN[k][1]} in small blocks.`, `+${blk} MW`, 'bsLoad', k, blk); else if (k != null && f <= 49.85) add(1, 'Let frequency recover before reconnecting more homes.', ''); return L.sort((a, b) => b.lvl - a.lvl); }
  const n = R.needv ?? 0, want = round((n + (50 - f) * 2200) / 50) * 50; const last = want > 250 && S.t - (R.short ?? -1e9) < 420 && [['Ask a neighbour for 500 MW', ['icAssist'], S.t - (S.ea || 0) > 3600], ['Maximum generation', ['maxgen'], !(S.lock.mg > S.t)], ['Voltage reduction', ['volt', 1], !S.cv && f < 49.8], ['Deeper voltage reduction', ['volt', 2], S.cv == 1 && f < 49.7], ['Disconnect 5%', ['disc', 5], f < 49.3]].find(x => x[2]); const lng = want < -250 && S.t - (R.long ?? -1e9) < 420 && [['Issue a negative margin notice', ['notice', 'NRAPM'], !S.nt.NRAPM], ['Sell 500 MW abroad at once', ['icEmerg', S.ic.findIndex((c, j) => c.out <= S.t && !c.ei && c.p > 600 - M.ic[j].cap), -500], S.ic.some((c, j) => c.out <= S.t && !c.ei && c.p > 600 - M.ic[j].cap) && f > 50.15]].find(x => x[2]); if (lng && !S.auto.energy) add(3, `Nothing cheap is left to turn off and you are ${-want} MW long.`, lng[0], ...lng[1]); if (last && !S.auto.energy) add(3, `Power stations have nothing left and you are ${want} MW short. Use an emergency tool.`, last[0], ...last[1]); if (abs(want) >= 150 && !S.auto.energy) add(abs(f - 50) > .2 ? 3 : abs(f - 50) > .1 ? 2 : 1, want > 0 ? `Not enough power: supply is heading ${abs(want)} MW short.` : `Too much power: supply is heading ${abs(want)} MW long.`, (want > 0 ? 'Add ' : 'Cut ') + abs(want) + ' MW', 'bulk', want);
  if (S.z.some(z => z.sv < .999)) add(3, `Homes are disconnected (${round((1 - shareServed()) * 100)}% of demand).`, f > 49.88 && R.hr + R.fast * .5 - max(0, n) > S.dem * .05 ? 'Reconnect 2%' : '', 'restore', 'all', 2);
  if (!S.auto.network) M.bd.forEach((B, k) => { const o = abs(R.bf[k]) - R.bl[k] * .97; if (B.cap && o > 0) S.t - (S.ct?.[k] || 0) < 5400 ? add(1, `${B.label || B.n} is over its limit. Your countertrade starts at the next gate.`, '') : S.t - (R.nb?.[k] ?? -1e9) < 900 ? add(1, `${B.label || B.n} is over its limit and everything behind it is already turned down. Watch it and keep the lines in service.`, '') : add(o > R.bl[k] * .1 ? 3 : 2, `Power lines across ${B.label || B.n} are ${round(abs(R.bf[k]) / R.bl[k] * 100)}% full.`, `Shift ${round(o + 50)} MW`, 'constrain', k, round(o + 50)); });
  const mm = R.mg.slice(2, 14).reduce((a, b) => b.m < a.m ? b : a, { m: 9e9 }); if (mm.m < 500) { const L = S.ic.map((c, j) => [M.ic[j].cap * c.av - planAt(S.pl.ic[j], spStart(S.t) + 3 * SP), j]).filter(x => S.ic[x[1]].out <= S.t && x[0] > 100).sort((a, b) => b[0] - a[0])[0], dfs = S.t - (S.dfsT || 0) > 4 * 3600; const o = !S.nt.EMN ? ['Issue a margin notice', 'notice', 'EMN'] : L ? ['Buy 500 MW import', 'trade', L[1], 500] : dfs ? ['Pay homes to use less', 'dfs', 250] : ['']; add(mm.m < 0 ? 3 : 2, `Tight at ${hhmm(mm.t)}: margin ${mm.m} MW.${o[0] ? '' : ' Everything available has been called.'}`, ...o); }
  else if (S.nt.EMN && !S.auto.strategy) add(1, 'Margins have recovered.', 'Cancel margin notice', 'notice', 'EMN');
  if (!S.auto.voltage) S.z.forEach((z, i) => { if (z.v > 415) add(z.v > 420 ? 3 : 2, `Voltage high in ${ZN[i][1]} (${round(z.v)} kV).`, z.re < .99 ? 'Switch reactors in' : vu(i) ? 'Run a power station for voltage' : vl(i) >= 0 ? 'Switch out a lightly loaded line' : '', ...(z.re < .99 ? ['react', i, min(1, z.re + .35), 0] : vu(i) ? ['syncVolt', i] : ['ck', vl(i)])); else if (z.v < 385) add(2, `Voltage low in ${ZN[i][1]} (${round(z.v)} kV).`, 'Switch capacitors in', 'react', i, 0, min(1, z.ca + .35)); });
  if (!S.auto.response) { const q = respReq(); if (S.rs.DC.lo < q.DC * .85) add(2, `Fast batteries on standby do not cover losing ${R.lgN} (${round(R.largest)} MW).`, `Hold ${q.DC} MW`, 'resp', 'DC', q.DC); else if (S.rs.DC.lo > q.DC * 1.5) add(1, 'You are paying for more standby response than you need.', `Cut to ${q.DC} MW`, 'resp', 'DC', q.DC); }
  if (!S.auto.strategy) { let Es = R.E, hs = R.hr; M.u.forEach((m, i) => { if (S.u[i].st == 1) Es += m.H, hs += m.cap; }); if (Es < 110e3) add(2, `Inertia is low (${round(R.E / 1e3)} GVA.s).`, 'Synchronise a gas unit', 'start', M.disp.filter(i => SLOW.has(M.u[i].t) && S.u[i].st == 0 && S.t - S.u[i].tof > M.u[i].mzt * 60).sort((a, b) => M.u[a].off - M.u[b].off)[0] ?? 0); if (hs + R.fast * .5 < R.largest + 500) { const i = M.disp.filter(i => S.u[i].st == 0 && M.u[i].bm && M.u[i].cap > 100 && S.t - S.u[i].tof > M.u[i].mzt * 60).sort((a, b) => M.u[a].off - M.u[b].off)[0]; if (i != null) add(2, 'Spare capacity is thin.', `Warm up ${M.u[i].n} (${M.u[i].ndz} min)`, 'start', i); } }
  if (S.cv && f > 49.9 && mm.m > 300) add(1, 'Voltage reduction is still on.', 'Withdraw it', 'volt', S.cv); return L.sort((a, b) => b.lvl - a.lvl).slice(0, 6);
}

/* ---------- shift report ---------- */
function report() {
  const s = S.st, h = max(s.n, 1) / 3600, c = Object.values(S.cost).reduce((a, b) => a + b, 0), par = h * 150e3 + (s.ex || 0) * 150, fq = s.n ? s.f50 / s.n : 1; const P = [['Frequency', 30, clamp(1 - (1 - fq) * 12 - s.fst / max(1, s.n) * 60 - s.lfdd * .25, 0, 1), `${(fq * 100).toFixed(2)}% of the shift within 49.8–50.2 Hz. Range ${s.fmin.toFixed(3)}–${s.fmax.toFixed(3)}`], ['Keeping the lights on', 25, clamp(1 - s.ens / 60 ** .5 / 40, 0, 1), `${round(s.ens)} MWh not supplied, ${s.lfdd} LFDD stages`], ['Network security', 20, clamp(1 - s.bv / h / 45 - s.cv / h / 40, 0, 1), `${round(s.bv)} boundary-minutes over limit, ${round(s.cv)} circuit-minutes overloaded`], ['Voltage', 8, clamp(1 - s.vv / h / 40, 0, 1), `${s.vv * 2} region-minutes outside 380–420 kV`], ['Cost', 12, clamp(1.5 - c / par * .5, 0, 1), `£${(c / 1e6).toFixed(2)}m balancing cost`], ['Phone desk', 5, clamp(.8 + (s.rep || 0) * .1, 0, 1), `${s.act} calls handled`]];
  const pts = P.reduce((a, p) => a + p[1] * p[2], 0), score = round(S.black ? 10 + 35 * liveShare() : s.rest ? clamp(97 - s.rest60 * .8 - s.rest * .4, 20, 97) : pts); return { P, score, grade: score >= 93 ? 'A*' : score >= 85 ? 'A' : score >= 74 ? 'B' : score >= 62 ? 'C' : score >= 48 ? 'D' : 'F', cost: c, co2: s.gen ? s.co2 / s.gen : 0, h };
}

/* ---------- public ---------- */
const Sim = globalThis.Sim = { M, R, get S() { return S; }, set S(v) { S = v; }, T, ZN, CTRY, TSO, TD, DESKS, K, SP, G, A, EV: {}, newGame, step, act, advice, report, choose, log, alarm, call, trip, icTrip, ckFault, collapse, flows, n1scan, need, fpn, planAt, tgt, weather, wxAt, wx, P, windCF, solarCF, gust, demand, season, rating, respReq, headroom, shareServed, liveShare, hod, loc, hhmm, spNo, spStart, bst, utc, holiday, fprice, rnd, rr, pick, clamp, lerp, round, alive, bulk, topo: () => { R.topo = 1; }, plan, cands, boa, rel, build, otherEmb, voltage, trace, sources, mixNow, unitQ, SLOW, RSN, oldResp, eIn, eAt,
  run(n) { for (let i = 0; i < n && S.t < S.tend; i++) step(); if (S.pl) R.needv = need(5); },
  save: () => JSON.stringify(S), load(j) { const s = JSON.parse(j); if (M.era !== (s.cfg.era || '')) build(s.cfg.era || ''); S = Sim.S = s; initR(); R.quiet = 1; weather(1); topo(); sums(); margins(); flows(1); voltage(); R.quiet = 0; bforecast(); netActive(); } };
const netActive = () => { R.act = []; M.bd.forEach((B, k) => { if (B.cap && abs(R.bf[k]) > .9 * R.bl[k]) R.act.push(k); }); };
function derive() {
  M.zew = ZN.map((_, z) => M.s.reduce((a, s) => a + (s.z == z && !s.uc && (s.t == 6 || s.t == 7) ? s.cap : 0), 0)); M.bsh = M.bd.map(B => { const h = [0, 0, 0, 0], tt = [0, 0, 0, 0]; M.sh.forEach((v, n) => { tt[0] += v; if (B.side[n] == 1) h[0] += v; tt[2] += M.roof[n]; if (B.side[n] == 1) h[2] += M.roof[n]; }); M.s.forEach(q => { if (q.nd < 0 || q.uc) return; const c = q.t == 6 || q.t == 7 ? 1 : q.t == 8 ? 2 : 3; tt[c] += q.cap; if (B.side[q.nd] == 1) h[c] += q.cap; }); return h.map((v, i) => tt[i] ? v / tt[i] : 0); }); M.solu = M.u.filter(u => u.t == 8 && u.stat == 0).map(u => u.i); M.sbi = M.u.filter(u => /Sizewell B/.test(u.n)).map(u => u.i); M.h1i = M.u.filter(u => /^Hornsea 1/.test(u.n)).map(u => u.i);
M.capT = (avail, t) => { let c = 0; for (const i of M.disp) if (avail(i, t)) c += M.u[i].cap * S.u[i].av; return c + 4200; };
  M.zkm = ZN.map((_, z) => M.ohl.reduce((a, i) => a + (M.nz[M.a[i]] == z ? G.ck[i][5] : 0), 0));
  voltInit();
}
build();
})();
if (typeof module !== 'undefined') module.exports = globalThis.Sim;
