/* The neighbours. You never see these grids, but every cable price and every “we can spare you two hundred” comes out of them.
   Eight areas, each with its own demand, weather, wind, sun, nuclear fleet and stack of plant, joined by the lines that really join them. Power flows from cheap to dear until a line is full.
   Sizes: RTE Bilan électrique 2025 (France: 451 TWh, 30.4 GW solar, 25.7 GW hydro, nuclear 72.5% available), WindEurope 2025 (wind fleets), national registers; shapes are estimates.
   Solar is the effective size after losses. Tuned so a year averages close to the published 2025 day-ahead prices: Germany €89, Netherlands €87, Denmark €81, France €61, Ireland €114. Prices here are in pounds. No DOM. */
(function () {
'use strict';
const { M, wx, wxAt, P, windCF, solarCF, season, hod, loc, clamp, lerp, hash } = Sim, { max, min, abs, floor, exp, round } = Math, S = () => Sim.S;
/* d: demand without heating, GW. heat, cool: GW per degree. w: wind [GW, offshore?, x, y]. sol: [GW, x, y]. must: GW that runs whatever the price. st: the stack [GW, £ from, £ to], cheapest first. Places are on the British grid, stretched over the sea */
const A = {
  FR: { d: 41.5, heat: 2.15, cool: .55, T: [718, -102, 1], w: [[16, 0, 760, -20], [5, 0, 560, -380], [1.6, 1, 420, -150], [4, 0, 1010, -420]], sol: [[26, 720, -430]], nuc: 63, must: 4.4, st: [[9.5, 46, 80], [1.8, 60, 66], [12.8, 74, 98], [3.2, 120, 190], [3, 250, 600]], sell: [8, 4, 38], es: 1 },
  DE: { d: 50, heat: .75, cool: .3, T: [1200, 180, .5], w: [[42, 0, 1130, 400], [24, 0, 1240, 120], [9.6, 1, 980, 500]], sol: [[84, 1290, -20]], must: 9.5, st: [[12, 40, 68], [9, 84, 112], [8, 70, 88], [18, 77, 100], [12, 100, 150], [4, 180, 320]], sell: [17, 3, 40] },
  NL: { d: 12.4, heat: .22, cool: .06, T: [891, 270, .5], w: [[7.1, 0, 930, 330], [4.7, 1, 850, 290]], sol: [[20, 900, 250]], nuc0: .48, must: 2, st: [[9, 75, 96], [3.9, 78, 90], [4, 100, 155], [1, 300, 600]], sell: [2.4, 2, 34] },
  BE: { d: 8.7, heat: .16, cool: .05, T: [850, 115, .5], w: [[3.6, 0, 840, 110], [2.3, 1, 790, 170]], sol: [[8.5, 860, 100]], nuc0: 2.0, must: 1.4, st: [[4.2, 74, 93], [1.2, 92, 120], [2, 112, 170], [.8, 300, 600]], sell: [1.3, 2, 34] },
  DK: { d: 2.5, heat: .05, cool: 0, T: [1084, 693, 0], w: [[3.5, 0, 1060, 690], [2.1, 1, 1010, 660]], sol: [[3.6, 1070, 650]], must: .35, st: [[1.4, 76, 105], [.7, 130, 210]], sell: [.9, 4, 30] },
  NO: { d: 7.4, heat: .24, cool: 0, T: [887, 1026, -1.5], w: [[1.7, 0, 880, 990]], sol: [[.3, 900, 1000]], must: 2.6, water: 1, st: [[13.5, 0, 0], [1, 180, 400]], sell: [1.2, 12, 34] },
  IE: { d: 4.75, heat: .07, cool: 0, T: [1, 392, .5], w: [[4.9, 0, -60, 400], [1.5, 0, 100, 540]], sol: [[2.4, 20, 330]], must: 1.5, st: [[3.5, 93, 114], [.3, 112, 135], [2.2, 120, 200], [.5, 300, 700]], sell: [.2, 10, 30] }
};
/* what joins them, GW each way */
const LN = [['FR', 'DE', 3.6], ['FR', 'BE', 3.2], ['BE', 'NL', 2.9], ['NL', 'DE', 4.6], ['BE', 'DE', 1], ['DK', 'DE', 3.5], ['DK', 'NL', .7], ['DK', 'NO', 1.6], ['NL', 'NO', .7], ['DE', 'NO', 1.4]], ID = Object.keys(A);
const bump = (h, c, w) => { const d = min(abs(h - c), 24 - abs(h - c)); return exp(-d * d / (2 * w * w)); }, yr = () => M.E ? M.E.yr : 2026.5, grow = (a, y = yr()) => clamp((y - a) / (2026 - a), .02, 1.1);
/* one hour of one country */
function look(c, t, o) {
  const a = A[c], s = S(), off = c == 'IE' ? 0 : 1, l = loc(t), h = (hod(t) + off) % 24, w = l.getUTCDay(), we = w % 6 == 0 || Sim.holiday(l) ? 1 : 0, se = season(t); wx(o, a.T[0], a.T[1]); const T = P[4] + a.T[2] + (c == 'FR' ? 1.5 * se : 0) + (c == 'DE' ? 2 * se - 1 : 0), shape = .84 + .2 * bump(h, 9, 2.6) + .2 * bump(h, 13, 3.4) + .24 * bump(h, 19, 2.4) + (c == 'FR' ? .06 * bump(h, 23, 1.2) : 0);
  const D = a.d * shape * (we ? .88 : 1.02) + a.heat * max(0, 15 - T) * (.8 + .25 * bump(h, 8, 2) + .25 * bump(h, 19, 3)) + a.cool * max(0, T - 22) * bump(h, 15, 4), gw = grow(2003) ** 1.2, gs = grow(2011) ** 2; let W = 0; for (const [g, f, x, y] of a.w) { wx(o, x, y); W += g * windCF(P[6], f) * (f ? grow(2012) : gw); } let Q = 0; for (const [g, x, y] of a.sol) { wx(o, x, y); Q += g * solarCF(P[3], P[5], 0) * gs; }
  const nd = floor(t / 604800), N = a.nuc ? a.nuc * lerp(.865, .64, se) * (1 + .05 * (hash(nd, 5, s.seed) - .5)) : yr() < 2025.1 && c == 'BE' ? 4 : yr() < 2023.3 && c == 'DE' ? yr() < 2011 ? 20 : yr() < 2022 ? 8.5 : 4 : a.nuc0 || 0, ror = a.must * (a.nuc ? lerp(1.15, .85, se) : c == 'DE' || c == 'NL' || c == 'DK' ? lerp(1.2, .75, se) : 1), es = a.es ? 1.9 * bump(h, 14, 3.2) * (.5 + .5 * se) - .6 - 2.4 - .9 : 0; // Spain’s sun comes in, Italy and Switzerland always buy
  const gas = (s.cfg.gas || 1) * (yr() < 2021 ? .62 : 1), st = []; if (a.nuc) st.push([N * .36, 14, 30]); for (const [g, x, y] of a.st) st.push(a.water && !x ? [g, water(t) * .9, water(t) * 1.3] : [g, x > 60 && x < 260 ? x * lerp(1, gas, .85) : x, y > 60 && y < 260 ? y * lerp(1, gas, .85) : y]); const run0 = (a.nuc ? N * .64 : N) + ror;
  return { c, t, D, W, S: Q, N, T, must: run0, r: D - W - Q - run0 - es, st, cap: st.reduce((q, x) => q + x[0], 0), x: 0, sell: a.sell }; }
/* Norwegian water: dear in a dry winter, cheap when the snow melts */
const water = t => { const l = loc(t), m = l.getUTCMonth() + l.getUTCDate() / 31, dry = hash(l.getUTCFullYear(), 11, 4); return (39 + 20 * dry) * (1 + .16 * Math.cos((m - .8) / 12 * 6.283) - .2 * bump(m * 2, 11, 1.6)) * lerp(1, S().cfg.gas || 1, .5); };
/* the price at which the stack covers r gigawatts */
const cost = (z, r) => { if (r < 0) { const [g, a, b] = z.sell; if (-r < g) return b - (b - a) * -r / g; return max(-70, a + (r + g) / max(2, z.D) * 190); } for (const [g, a, b] of z.st) { if (r <= g) return a + (b - a) * (g ? r / g : 1); r -= g; } return min(3000, z.st.at(-1)[2] + r / z.D * 9000); };
let C = new Map(), cs = null; const at = t => { const k = floor(t / 3600), s = S(); if (cs !== s.seed + ':' + M.era + s.cfg.t) cs = s.seed + ':' + M.era + s.cfg.t, C = new Map(); let z = C.get(k); if (z) return z; if (C.size > 260) C = new Map(); const T = k * 3600 + 1800, o = wxAt(T, s.t); z = {}; for (const c of ID) z[c] = look(c, T, o); const f = LN.map(() => 0); // share power along the lines until prices meet or the line is full
  relax(z, f, 60); for (const c of ID) z[c].p = cost(z[c], z[c].r + z[c].x); z.f = f; C.set(k, z); return z; };
/* power moves along the lines until prices meet or a line is full */
const relax = (z, f, N) => { for (let n = 0; n < N; n++) { let m = 0; LN.forEach(([a, b, g], i) => { const A1 = z[a], B1 = z[b], d = cost(B1, B1.r + B1.x) - cost(A1, A1.r + A1.x); if (abs(d) < .8) return; const q = clamp(f[i] + clamp(d * .02, -.5, .5) * min(1, g) * (n < 25 ? 1 : .4), -g, g) - f[i]; f[i] += q; A1.x += q; B1.x -= q; m += abs(q); }); if (m < .02) break; } };
const key = c => c == 'NI' ? 'IE' : c;
const AB = Sim.abroad = { A, LN, at,
  price: (c, t) => at(t)[key(c)].p,
  /* what they have left after their own needs, MW, and what it does to their price if you take it */
  spare: (c, t) => { const Z = at(t), k = key(c), own = z => z.cap - z.r - z.x - z.D * .035; let v = own(Z[k]); LN.forEach(([a, b, g], i) => { if (a == k) v += min(g + Z.f[i], max(0, own(Z[b])) * .5); else if (b == k) v += min(g - Z.f[i], max(0, own(Z[a])) * .5); }); return round(v * 1e3); } /* their own plant, and half of what each neighbour could pass on */, room: (c, t) => { const Z = at(t), k = key(c), own = z => z.r + z.x + z.sell[0] * .8 + z.D * .04; let v = own(Z[k]); LN.forEach(([a, b, g], i) => { if (a == k) v += min(g - Z.f[i], max(0, own(Z[b])) * .5); else if (b == k) v += min(g + Z.f[i], max(0, own(Z[a])) * .5); }); return round(v * 1e3); }, // room: how much more they could take from you before they are throwing power away
  quote: (c, t, mw) => { const Z = at(t), k = key(c), z = {}, f = Z.f.slice(); for (const q of ID) z[q] = { ...Z[q] }; z[k].r += mw / 1e3; relax(z, f, 40); return cost(z[k], z[k].r + z[k].x); },
  /* one honest reason for the price, in words */
  why: (c, t) => { const z = at(t)[key(c)], n = { FR: 'France', NL: 'the Netherlands', BE: 'Belgium', NO: 'Norway', DK: 'Denmark', IE: 'Ireland', NI: 'Ireland' }[c], g = v => `${v.toFixed(v < 9.95 ? 1 : 0)} GW`, w = z.W / z.D, q = z.S / z.D; if (z.p < 12) return `${n} has more power than it can use: ${z.S > z.W ? `${g(z.S)} of sun` : `${g(z.W)} of wind`}`; if (z.p > 170) return `${n} is nearly out of plant, with ${g(z.D)} of demand`; if (q > .35) return `${n} has ${g(z.S)} of solar`; if (w > .45) return `${n} has ${g(z.W)} of wind`; if (c == 'FR') return z.T < 3 ? `it is ${round(z.T)} degrees in Paris and everybody heats with electricity` : `France has ${g(z.N)} of nuclear running`; if (c == 'NO') return 'Norway is running on stored water'; return `${n} is burning gas${w < .12 ? ', with no wind to speak of' : ''}`; },
  state: (c, t) => { const z = at(t)[key(c)], sp = AB.spare(c, t); return { ...z, spare: sp, tight: sp < z.D * 45, flush: z.p < 25 }; } };
})();
