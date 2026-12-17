/* "That made no sense": one press notes what was said, what was really true at that moment and what the game thought was meant, as plain text to paste to whoever is fixing it.
   Nothing is sent anywhere, and your own name is taken out. No DOM. */
(function () {
'use strict';
const { M, R, G, hhmm, round } = Sim, X = Sim.Phone, S = () => Sim.S, n0 = v => round(v).toLocaleString('en-GB'), day = t => Sim.loc(t).toISOString().slice(0, 10);
const unit = i => { const u = S().u[i], m = M.u[i], q = Sim.why?.('u', i), l = Sim.lim(i), by = S().by?.[i]; return `${m.n}: ${['off', 'starting', 'running', 'out'][u.st]}, ${n0(u.p)} of ${n0(m.cap)} MW${m.st ? `, ${round(u.e / m.em * 100)}% full` : ''}${u.b != null ? `, ordered to ${n0(u.b)}${by ? ` by ${by[0]} at ${hhmm(by[1])}` : ''}` : ''}${l ? `, ${Sim.limTxt(i)}: ${l.why}` : ''}${q ? `, ${q.short}, back ${q.back ? `${day(q.back)} ${hhmm(q.back)}` : 'no date'}` : ''}`; };
/* id: who. tr: what was said, as [who, words, when] with 1 for you. o: what the page knows: view, hands, ai, build, me */
Sim.oddText = (id, tr, o = {}) => {
  const s = S(), c = Sim.contact(id), clean = t => o.me ? String(t).split(o.me).join('Control') : String(t), said = tr.slice(-24), mine = said.filter(q => q[0] == 1).map(q => q[1]), last = mine.at(-1) || '', L = [];
  L.push('HOLDING FIFTY: THIS MADE NO SENSE', `${s.cfg.name || 'Shift'}, ${day(s.t)} ${hhmm(s.t)}, seed ${s.seed}, screen ${o.view || '?'}, orders ${s.hand ? 'by hand' : 'one click'}, ${o.ai || 'no model'}${o.build ? `, page of ${o.build}` : ''}`, `With: ${c?.n || id} (${c?.k || 'caller'})${o.w ? ', in writing' : ', on the telephone'}`, '', 'What was said');
  for (const [w, t] of said) L.push(`${w == 1 ? '> ' : w == 2 ? '* ' : '< '}${clean(t)}`);
  L.push('', 'What was true'); L.push(s.black ? `Blackout, ${round(Sim.liveShare() * 100)}% back` : `Frequency ${s.f.toFixed(3)}, demand ${n0(s.dem)}, need in 5 min ${n0(Sim.need(5))}, in 15 ${n0(Sim.need(15))}, wind ${n0((R.fuel[6] || 0) + (R.fuel[7] || 0))}, cables ${n0(R.ic)}, inertia ${n0(R.E / 1e3)}`);
  if (c?.us) c.us.slice(0, 12).forEach(i => L.push(unit(i))); if (c?.ic) c.ic.forEach(j => { const q = s.ic[j]; L.push(`${M.ic[j].n}: ${q.out > s.t ? `out until ${hhmm(q.out)}` : `${n0(q.p)} MW`}, planned ${[1, 3].map(h => n0(Sim.planAt(s.pl.ic[j], s.t + h * 3600))).join(' then ')}`); });
  for (const i of (globalThis.Grasp?.circuits?.(Grasp.parse(mine.join(' ')).x0) || []).slice(0, 4)) L.push(`${M.ckn(i)} ${M.par[i]}: ${s.ck[i] ? `out, ${s.ck[i].why || s.ck[i].w}` : `${n0(R.fl[i])} MW, ${round(R.ld[i] * 100)}%`}`);
  const m = s.msg?.filter(q => q.cid == id && q.done == null).at(-1); if (m) L.push(`Waiting on you: ${clean(m.txt || m.x || m.k || '').slice(0, 300)}`);
  if (last) { const p = Grasp.parse(last, c?.s || ''); L.push('', 'How the last thing you said was read', JSON.stringify({ x0: p.x0, mw: p.mw, un: p.un, at: p.at && hhmm(p.at), yes: p.yes, no: p.no, ask: X.isAsk(p) })); const K = Sim.know?.find(last, '', 4) || []; if (K.length) { L.push('Nearest true things'); for (const k of K) L.push(`${k.v.toFixed(1)} ${k.t}`); } }
  if (X.errs?.length) { L.push('', 'Faults inside the game'); for (const e of X.errs.slice(-5)) L.push(`${clean(e[0])} -> ${e[1]}`); }
  L.push('', 'Last in the log'); for (const l of s.log.slice(0, 8)) L.push(`${hhmm(l.t)} ${l.txt}`); return L.join('\n'); };
})();
