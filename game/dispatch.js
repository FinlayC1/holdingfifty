/* Which order goes by which road. From Balancing Code 2 of the Grid Code:
     bids, offers, reactive and response orders go electronically (BC2.6.1). The station has two minutes to confirm (BC2.7.3).
     It may refuse only for safety, or because the order breaks its declared limits, and it gives the reason by telephone (BC2.7.3).
     If nobody confirms, the control room rings. After fifteen minutes the order must be withdrawn or logged.
     Everything else is normally spoken: emergencies (BC2.6.2), network operators (BC2.6.3), other countries (BC2.6.4), switching.
   Bulk dispatch, one click for many small units, came with the Open Balancing Platform in December 2023. Electronic dispatch itself came in the 1990s. No DOM. */
(function () {
'use strict';
const { M, R, T, hhmm, round } = Sim, { max, min, abs } = Math, S = () => Sim.S, X = Sim.Phone, D = X.kit, yr = () => M.E ? M.E.yr : 2026, n0 = v => round(v).toLocaleString('en-GB');
Sim.edlOn = () => yr() >= 1995 && !(S().lock.boa > S().t) && !S().black; Sim.obpOn = () => yr() >= 2023.95 && Sim.edlOn() && !(S().lock.bulk > S().t);
/* how to reach somebody, in three words */
Sim.road = id => { const k = Sim.contact(id)?.k; return k == 'gen' ? Sim.edlOn() ? 'screen' : 'phone' : k == 'dno' || k == 'to' ? 'phone' : k == 'tso' ? 'phone or message' : 'message or phone'; };

/* ---------- what the optimiser would do, before anything is sent ---------- */
/* cheapest first, but not in crumbs: if a screenful of small orders does not cover it, look again for bigger ones */
Sim.quote = (mw, o = {}) => { let b = null; for (const th of [.012, .04, .09]) { const q = quote1(mw, o, abs(mw) * th); if (!b || abs(q.left) < abs(b.left) - 4) b = q; if (abs(q.left) < 8) break; } return b; };
const quote1 = (mw, o, crumb) => { const up = mw > 0, L = []; let left = abs(mw); for (const [i, px, room, c, blk] of Sim.cands(up, { any: 0, ...o })) { if (left < 4 || L.length >= (o.lim || 14)) break; if (o.skip?.includes(i)) continue; let a = min(room, left); if (a < crumb && a < left - 1) continue; if (blk) { if (left < blk * .6) continue; a = max(a, blk); } if (a < 2) continue; const m = M.u[i], u = S().u[i]; L.push({ i, n: m.n, t: m.t, px, mw: up ? a : -a, to: round(up ? c + a : c - a), min: u.st == 0 ? m.ndz : max(.2, a / max(.1, up ? m.ru : m.rd)) }); left -= a; } return { L, left: up ? left : -left, got: mw - (up ? left : -left) }; };
/* MW a station moves when asked from the screen */
const send = (id, mw) => { const c = Sim.contact(id); if (!c?.us) return 0; let g = 0; for (const q of Sim.quote(mw, { only: c.us, any: 1, lim: 12 }).L) if (!Sim.act('boa', q.i, q.to)) g += q.mw; return g; };
Object.assign(Sim.A, {
  send(id, mw) { mw = +mw; if (!Sim.contact(id)?.us) return 'Nobody by that name'; if (!Sim.edlOn()) return yr() < 1995 ? 'There is no electronic dispatch yet. Pick up the telephone' : S().black ? 'The dispatch system needs a grid to run on. Use the telephone' : 'The dispatch system is down. Use the telephone'; const g = send(id, mw); return abs(g) < 2 ? `${Sim.contact(id).s} has nothing to give that way` : ''; },
  sendAll(L) { if (!Array.isArray(L)) return 'Nothing to send'; if (!Sim.obpOn()) return yr() < 2023.95 ? 'Bulk dispatch was not invented until December 2023. Send them one at a time' : 'Bulk dispatch is down. Send them one at a time'; let n = 0; for (const [i, to] of L) if (!Sim.act('boa', i, to)) n++; return n ? '' : 'Nobody could take that'; },
  extend(i) { i = +i; const u = S().u[i]; if (!u || u.b == null) return 'Nothing to extend'; u.bt = max(u.bt, S().t) + 1800; return ''; }
});

/* ---------- every instruction sent from the screen waits for a yes ---------- */
/* what each kind of plant might say. [facts, kind: 1 half is possible, 2 nothing is, 0 all of it but slower, the words] */
const WHY0 = { [T.CCGT]: [['hum', 2, 'The combustion’s unstable. If I move it now I’ll trip it.'], ['man', 2, 'We’ve two people working inside the plant. I can’t move it till they’re out.'], ['ramp', 0, 'It’s faster than our limits allow. They changed this morning.'], ['short', 1, 'A cooling fan’s off, so I can only do half of it.']], [T.PS]: [['vane', 1, 'That machine’s got a stuck guide vane. I can give you half.'], ['tunnel', 2, 'We’re draining the tunnel for an inspection, so not that one.']], [T.BAT]: [['flat', 1, 'It’s nearly empty. I can do half.'], ['hot', 1, 'Half the racks are too hot. I can do half.']], [T.BIO]: [['fuel', 1, 'The fuel feed’s blocked. I can do half of it.']], x: [['alarm', 2, 'We’ve an alarm on the transformer, so I can’t move it.'], ['short', 1, 'I can’t reach that figure. I can do half.']] };
const fate = i => { const s = S(), e = s.cfg.ease, r = D.rn(); if (!s.hand || s.auto.energy || e && s.t - s.t0 < 2400) return ''; const k = (M.u[i].t == T.BAT ? .5 : 1) * (e ? .5 : 1); return r < .035 * k ? 'no' : r < .06 * k ? 'mute' : ''; };
const sent0 = Sim.sent; Sim.sent = (k, i, from, to, ph) => { const e = sent0(k, i, from, to), s = S(), me = R.actor == 'you' && !ph; if (R.actor) e.by = R.actor; e.n = M.u[i].n; e.from = from; if (ph) { e.ph = 1; return e; } if (!me || k != 'BOAI') return e;
  const p = X.st(); p.st.sent = (p.st.sent || 0) + 1; p.st.mw += min(M.u[i].cap * 2, abs(to - from)); e.ok = s.t + D.rr(8, 70); const rf = e.ln.slice(10, 20); s.cq = (s.cq || []).filter(q => !(q.f == 'edl' && q.a[0] == rf || q.f == 'edl' && Number(q.a[0]) == Number(rf))); e.f = fate(i); const u = s.u[i]; if (e.f == 'mute') { u.nt = s.t + 960; u.pb ??= null; Sim.later(125, 'mute', e.t, i); } else if (e.f == 'no') { u.nt = max(u.nt || 0, s.t + 60); Sim.later(D.rr(15, 50), 'nay', e.t, i, to); } else Sim.later(e.ok - s.t, 'aye', e.t, i); return e; };
const find = (t, i) => (S().ed || []).find(e => e.t == t && e.i == i && e.k == 'BOAI');
const who = i => { const id = Sim.forUnit(i); return { id, n: Sim.contact(id)?.s || M.u[i].n }; };
Object.assign(Sim.LATER, {
  aye(t, i) { const e = find(t, i); if (e && e.st == 'RW') e.st = 'RU'; },
  nay(t, i, to) { const e = find(t, i), s = S(), u = s.u[i]; if (!e || u.b == null) return; const L = WHY0[M.u[i].t] || WHY0.x, [fid, k, txt] = L[Math.floor(D.rn() * L.length)], mid = round((e.from + to) / 2), nm = M.u[i].n; e.st = 'RJ'; Sim.rel(i); u.nt = 0; const { id, n } = who(i); if (k == 1 && M.u[i].st == null && to > e.from) u.av = min(u.av, max(.3, mid / M.u[i].cap));
    const m = Sim.call(Sim.contact(id)?.n || n, `I’ve had to refuse your instruction for ${nm}. ${txt}`, k == 1 ? [[`Take the half: ${n0(mid)} MW`, [['tel', i, mid], ['rep', .2]], `${nm} to ${n0(mid)}. Going there now.`], ['Leave it, I’ll find it elsewhere', [['rep', .1]], 'Understood. It stays where it is.']] : k == 2 ? [['Understood. Stay where you are', [['rep', .3]], 'Thank you. It stays where it is.'], ['I really need it', [['rep', -.4]], 'I can’t. I’m sorry. Safety comes first, and it’s my name on it.']] : [['Go as fast as you can, then', [['tel', i, to], ['rep', .1]], 'Moving at our own rate. It’ll be a few minutes longer.'], ['Leave it, I’ll find it elsewhere', [], 'Understood.']], { mins: 8, def: 1 }); m.cid = id; m.fx = { id: fid, kind: k, i, from: round(e.from), to, mid, name: nm, ask: k == 1 ? `Do you want the half, ${n0(mid)}?` : k == 2 ? 'So it stays put. All right?' : 'Shall I go at my own rate?' }; },
  mute(t, i) { const e = find(t, i), u = S().u[i]; if (!e || e.st != 'RW' || u.b == null) return; e.st = 'NC'; const { id, n } = who(i); X.shout(D.rn() < .5 ? 'an' : 'as', `${n} haven’t confirmed ${M.u[i].n}. Two minutes gone and it isn’t moving. ${X.rec(id)?.num ? `Ring them, ${X.rec(id).num}.` : 'Ring them.'}`); Sim.later(780, 'gone', t, i); },
  gone(t, i) { const e = find(t, i); if (!e || e.st != 'NC') return; e.st = 'WD'; Sim.rel(i); X.shout('an', `Fifteen minutes and still nothing from ${who(i).n}. I’ve withdrawn that instruction.`); }
});
/* ringing a station that never confirmed wakes it up */
X.kit.late = c => { const q = Sim.contact(c.id), e = q?.us && (S().ed || []).find(e => e.st == 'NC' && q.us.includes(e.i)); if (!e) return; e.st = 'RU'; const u = S().u[e.i]; u.nt = S().t + 20; D.push(c, D.rp([`Oh no. I can see it now. ${M.u[e.i].n} to ${n0(e.to)}. The terminal had gone to sleep. It’s moving.`, `${M.u[e.i].n} to ${n0(e.to)}? It’s sat there flashing at me. Sorry. Going now.`, `I was just about to ring you. The screen froze. I’ve accepted ${n0(e.to)} on ${M.u[e.i].n}.`]), { d: .8 }); };

/* ---------- messages: fine for most things, not for these ---------- */
const hear0 = Sim.hear; Sim.hear = (id, txt, i) => { const c = Sim.contact(id), x = txt.toLowerCase(); if (c && !S().black && (c.k == 'dno' && /\b(disconnect|cut (off|\d)|shed|demand control|switch .*off)\b/.test(x) || /\bemergency\b/.test(x) && ['gen', 'tso', 'dno'].includes(c.k))) { Sim.put(id, 1, txt); Sim.later(D.rr(6, 18), 'msg', id, `${Sim.person(id).n}: I can’t take that in writing. Emergencies and disconnections have to be spoken, name to name. Ring me on ${X.rec(id)?.num || 'the control line'}.`); return ''; } return hear0(id, txt, i); };
})();
