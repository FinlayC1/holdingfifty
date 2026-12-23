/* The player counter: one Cloudflare Worker and one D1 database.
   POST /e   the game sends what happened, in small batches
   POST /t   somebody puts today's score on the table, by pressing a button. GET /t?d=2027-01-31 is the table
   GET  /    a private page for whoever runs the game: who is playing, how many, and what they did. Asks for a password (ADMIN_KEY)
   What is kept: the day, the country, phone or computer, and what was played. What is not: names, addresses, or anything that follows a person from one day to the next.
   A visitor is counted once a day by a hash of their address and browser with a secret and the date. The address itself is never written down, and tomorrow the hash is different. */

const NAMES = new Set(['open', 'start', 'step', 'lesson', 'end', 'leave', 'dec', 'feel', 'err', 'beat']), MAX = 6000, DAY = 864e5;
const day = (t = Date.now()) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Europe/London' }), str = (v, n) => v == null ? null : String(v).replace(/[\u0000-\u001f<>]/g, ' ').slice(0, n), num = v => Number.isFinite(+v) && v !== null && v !== '' ? Math.round(+v * 100) / 100 : null;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''), sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
/* the same time whatever is typed, so the password cannot be guessed a letter at a time */
const same = async (a, b) => { const [x, y] = await Promise.all([sha(a), sha(b)]); let d = 0; for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i); return d === 0; };

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS sess (id TEXT PRIMARY KEY, day TEXT, vis TEXT, t0 INTEGER, t1 INTEGER, dev TEXT, cc TEXT, ref TEXT, back INTEGER, mins REAL DEFAULT 0, n INTEGER DEFAULT 0)',
  'CREATE INDEX IF NOT EXISTS sess_day ON sess(day, vis)',
  'CREATE TABLE IF NOT EXISTS ev (day TEXT, t INTEGER, s TEXT, k TEXT, a TEXT, b TEXT, n REAL, m REAL)',
  'CREATE INDEX IF NOT EXISTS ev_day ON ev(day)',
  'CREATE TABLE IF NOT EXISTS best (day TEXT, vis TEXT, w INTEGER, n INTEGER, score INTEGER, f INTEGER, t INTEGER, PRIMARY KEY (day, vis, w, n))',
  'CREATE INDEX IF NOT EXISTS best_day ON best(day, score)'
];
let ready = false; const init = async db => { if (!ready) { for (const q of SCHEMA) await db.prepare(q).run(); ready = true; } };

async function take(req, env) {
  const cors = { 'access-control-allow-origin': env.ORIGIN || '*', vary: 'origin' }, no = c => new Response(null, { status: c, headers: cors });
  if (env.ORIGIN && req.headers.get('origin') !== env.ORIGIN) return no(403);
  const body = await req.text(); if (body.length > MAX) return no(413); let j; try { j = JSON.parse(body); } catch { return no(400); }
  const id = str(j?.s, 24); if (!id || !/^[a-z0-9]{8,24}$/.test(id) || !Array.isArray(j.e)) return no(400);
  const L = j.e.slice(0, 36).filter(e => Array.isArray(e) && NAMES.has(e[0])); if (!L.length) return no(204);
  const now = Date.now(), d = day(now), ua = req.headers.get('user-agent') || ''; if (/bot|crawl|spider|headless/i.test(ua)) return no(204);
  await init(env.DB); const vis = (await sha([env.SALT || env.ADMIN_KEY, d, req.headers.get('cf-connecting-ip') || '', ua].join('|'))).slice(0, 16), db = env.DB;
  /* nobody plays this much in a day: past here it is somebody filling the database */
  const had = await db.prepare('SELECT SUM(n) AS n, COUNT(*) AS c FROM sess WHERE day = ? AND vis = ?').bind(d, vis).first(); if ((had?.n || 0) > 3000 || (had?.c || 0) > 60) return no(429);
  const open = L.find(e => e[0] == 'open'), mins = L.reduce((a, e) => a + (e[0] == 'beat' ? Math.min(3, Math.max(0, num(e[1]) || 0)) : 0), 0), keep = L.filter(e => e[0] != 'beat' && e[0] != 'open');
  await db.batch([
    db.prepare('INSERT INTO sess (id, day, vis, t0, t1, dev, cc, ref, back, mins, n) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET t1 = excluded.t1, mins = mins + excluded.mins, n = n + excluded.n').bind(id, d, vis, now, now, str(open?.[1], 10), str(req.cf?.country, 2), str(open?.[2], 60), open?.[3] ? 1 : 0, mins, L.length),
    ...keep.map(e => db.prepare('INSERT INTO ev (day, t, s, k, a, b, n, m) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(d, now, id, e[0], str(e[1], 40), str(e[2], e[0] == 'feel' || e[0] == 'err' ? 300 : 40), num(e[3]), num(e[4])))
  ]);
  return no(204);
}

/* The table for the shift of the day. Players have a call sign, a word and a number the game picks, sent as two numbers: there is nothing anybody can type, so nothing to look over.
   ponytail: it takes the browser's word for the score. Anybody determined can cheat; checking would mean playing the shift again here */
const dayOk = d => /^\d{4}-\d{1,2}-\d{1,2}$/.test(d || '') && Math.abs(Date.parse(d.replace(/-(\d)(?=-|$)/g, '-0$1')) + 432e5 - Date.now()) < 1.6 * DAY, whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
async function table(req, env, u) {
  const head = { 'access-control-allow-origin': env.ORIGIN || '*', vary: 'origin', 'cache-control': 'no-store' }, no = c => new Response(null, { status: c, headers: head }), post = req.method == 'POST'; if (post && env.ORIGIN && req.headers.get('origin') !== env.ORIGIN) return no(403);
  let j = { d: u.searchParams.get('d') }; if (post) { const b = await req.text(); if (b.length > 300) return no(413); try { j = JSON.parse(b); } catch { return no(400); } } if (!dayOk(j?.d) || post && !(whole(j.w, 0, 63) && whole(j.n, 1, 999) && whole(j.score, 0, 100) && whole(j.f, 0, 100))) return no(400);
  await init(env.DB); const db = env.DB, d = j.d; let rank = null;
  if (post) { const vis = (await sha([env.SALT || env.ADMIN_KEY, d, req.headers.get('cf-connecting-ip') || '', req.headers.get('user-agent') || ''].join('|'))).slice(0, 16); if (((await db.prepare('SELECT COUNT(*) AS c FROM best WHERE day = ? AND vis = ?').bind(d, vis).first())?.c || 0) > 40) return no(429); /* a classroom shares one address, a script does not stop at forty */
    await db.prepare('INSERT INTO best (day, vis, w, n, score, f, t) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(day, vis, w, n) DO UPDATE SET score = max(score, excluded.score), f = CASE WHEN excluded.score > score THEN excluded.f ELSE f END').bind(d, vis, j.w, j.n, j.score, j.f, Date.now()).run(); rank = (await db.prepare('SELECT COUNT(*) AS c FROM best WHERE day = ? AND score > (SELECT score FROM best WHERE day = ? AND vis = ? AND w = ? AND n = ?)').bind(d, d, vis, j.w, j.n).first()).c + 1; }
  const L = (await db.prepare('SELECT w, n, score, f FROM best WHERE day = ? ORDER BY score DESC, f DESC, t LIMIT 20').bind(d).all()).results, c = (await db.prepare('SELECT COUNT(*) AS c, AVG(score) AS a FROM best WHERE day = ?').bind(d).first()); return Response.json({ top: L.map(q => [q.w, q.n, q.score, q.f]), n: c.c, avg: c.a == null ? null : Math.round(c.a), rank }, { headers: head });
}

/* everything the page shows, from the last 30 days of sessions and the last 7 of events */
async function facts(env) {
  await init(env.DB); const db = env.DB, now = Date.now(), d = day(now), d30 = day(now - 29 * DAY), d7 = day(now - 6 * DAY), all = async (q, ...a) => (await db.prepare(q).bind(...a).all()).results;
  const [days, live, dev, cc, ref, scn, steps, les, feel, err, last] = await Promise.all([
    all('SELECT day, COUNT(DISTINCT vis) AS p, COUNT(*) AS s, SUM(mins) AS m, SUM(back) AS b FROM sess WHERE day >= ? GROUP BY day ORDER BY day', d30),
    all('SELECT COUNT(DISTINCT vis) AS p FROM sess WHERE day >= ? AND t1 > ?', day(now - DAY), now - 26e4),
    all('SELECT dev AS k, COUNT(DISTINCT vis || day) AS n FROM sess WHERE day >= ? GROUP BY dev ORDER BY n DESC', d7),
    all('SELECT cc AS k, COUNT(DISTINCT vis || day) AS n FROM sess WHERE day >= ? GROUP BY cc ORDER BY n DESC LIMIT 8', d7),
    all("SELECT ref AS k, COUNT(DISTINCT vis || day) AS n FROM sess WHERE day >= ? AND ref IS NOT NULL AND ref != '' GROUP BY ref ORDER BY n DESC LIMIT 8", d7),
    all("SELECT a AS k, SUM(k = 'start') AS st, SUM(k = 'end' AND m >= 90) AS en, AVG(CASE WHEN k = 'end' THEN n END) AS sc FROM ev WHERE day >= ? AND k IN ('start', 'end') GROUP BY a ORDER BY st DESC LIMIT 30", d7),
    all("SELECT CAST(a AS INTEGER) AS k, COUNT(DISTINCT s) AS n FROM ev WHERE day >= ? AND k = 'step' GROUP BY 1 ORDER BY 1", d7),
    all("SELECT a AS k, COUNT(*) AS n FROM ev WHERE day >= ? AND k = 'lesson' GROUP BY a ORDER BY n DESC", d7),
    all("SELECT t, a, b, n FROM ev WHERE day >= ? AND k = 'feel' ORDER BY t DESC LIMIT 40", d30),
    all("SELECT a, b, COUNT(*) AS n, MAX(t) AS t FROM ev WHERE day >= ? AND k = 'err' GROUP BY a, b ORDER BY t DESC LIMIT 20", d7),
    all('SELECT id, t0, t1, dev, cc, ref, back, mins FROM sess WHERE day >= ? ORDER BY t1 DESC LIMIT 40', day(now - DAY))
  ]);
  const did = last.length ? await all(`SELECT s, t, k, a, b, n, m FROM ev WHERE day >= ? AND s IN (${last.map(() => '?').join(',')}) ORDER BY t`, day(now - DAY), ...last.map(q => q.id)) : [];
  return { now, day: d, days, live: live[0]?.p || 0, dev, cc, ref, scn, steps, les, feel, err, last: last.map(q => ({ ...q, id: undefined, did: did.filter(e => e.s == q.id).map(({ s, ...e }) => e) })) };
}

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (req.method == 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': env.ORIGIN || '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' } });
    if (req.method == 'POST' && u.pathname == '/e') { try { return await take(req, env); } catch (e) { console.log('take', e.message); return new Response(null, { status: 500 }); } }
    if (u.pathname == '/t' && (req.method == 'POST' || req.method == 'GET')) { try { return await table(req, env, u); } catch (e) { console.log('table', e.message); return new Response(null, { status: 500, headers: { 'access-control-allow-origin': env.ORIGIN || '*' } }); } }
    if (req.method != 'GET' || !['/', '/data'].includes(u.pathname)) return new Response('Nothing here', { status: 404 });
    if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 12) return new Response('Set a secret called ADMIN_KEY, at least 12 characters long, first.', { status: 503 });
    let pw = ''; try { pw = atob((req.headers.get('authorization') || '').replace(/^Basic /, '')).replace(/^[^:]*:/, ''); } catch { /* not a password at all */ }
    if (!await same(pw, env.ADMIN_KEY)) return new Response('Who are you?', { status: 401, headers: { 'www-authenticate': 'Basic realm="Holding Fifty counter", charset="UTF-8"', 'cache-control': 'no-store' } });
    const head = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer' }, F = await facts(env);
    return u.pathname == '/data' ? Response.json(F, { headers: head }) : new Response(page(F), { headers: { ...head, 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'" } });
  },
  /* once a day: forget anything older than thirteen months */
  async scheduled(_, env) { await init(env.DB); const d = day(Date.now() - 395 * DAY); await env.DB.batch(['sess', 'ev', 'best'].map(t => env.DB.prepare(`DELETE FROM ${t} WHERE day < ?`).bind(d))); }
};

const page = F => `<!doctype html><html lang="en-GB"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Holding Fifty: who is playing</title>
<style>
:root { color-scheme: light dark; --bg: light-dark(#f4f6f6, #0b1115); --pn: light-dark(#fff, #131a20); --ink: light-dark(#131b20, #eef3f5); --i2: light-dark(#4d5b63, #a3b1b9); --ru: light-dark(#d5dcdf, #27323a); --bar: light-dark(#257de0, #338ced); --ok: light-dark(#16794c, #41b883); --bad: light-dark(#cc1f1f, #ff5252); }
* { box-sizing: border-box; margin: 0; } body { background: var(--bg); color: var(--ink); font: 15px/1.45 "Segoe UI", system-ui, sans-serif; padding: 20px; max-width: 1240px; margin: auto; } h1 { font-size: 22px; } h2 { font-size: 15px; margin-bottom: 10px; } .d { color: var(--i2); } .hd { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.g { display: grid; grid-template-columns: repeat(12, 1fr); gap: 12px; } section { background: var(--pn); border: 1px solid var(--ru); border-radius: 8px; padding: 14px 16px; grid-column: span 12; min-width: 0; } .k { grid-column: span 3; } .k b { display: block; font-size: 34px; line-height: 1.15; font-variant-numeric: tabular-nums; } .h { grid-column: span 6; } .t { grid-column: span 4; }
table { width: 100%; border-collapse: collapse; font-size: 14px; } td, th { text-align: left; padding: 5px 8px 5px 0; border-top: 1px solid var(--ru); vertical-align: top; } th { color: var(--i2); font-weight: 500; border: 0; } .n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; } .r { height: 8px; background: var(--bar); border-radius: 0 4px 4px 0; min-width: 2px; }
.ch { display: flex; align-items: flex-end; gap: 2px; height: 150px; border-bottom: 1px solid var(--ru); } .ch div { flex: 1; height: 100%; display: flex; align-items: flex-end; position: relative; } .ch i { width: 100%; background: var(--bar); border-radius: 4px 4px 0 0; } .ch div:hover i, .ch div:focus i { opacity: .7; } .ch span { display: none; position: absolute; bottom: 100%; left: 50%; transform: translateX(-50%); background: var(--ink); color: var(--pn); padding: 4px 8px; border-radius: 4px; font-size: 13px; white-space: nowrap; z-index: 2; } .ch div:hover span, .ch div:focus span { display: block; } .ch div:nth-last-child(-n+5) span { left: auto; right: 0; transform: none; } .ch div:nth-child(-n+4) span { left: 0; transform: none; } .ax { display: flex; justify-content: space-between; color: var(--i2); font-size: 13px; padding-top: 4px; }
details { border-top: 1px solid var(--ru); padding: 7px 0; } summary { cursor: pointer; } ol { padding: 6px 0 4px 20px; color: var(--i2); } .ok { color: var(--ok); } .bad { color: var(--bad); } @media (max-width: 800px) { .k { grid-column: span 6; } .h, .t { grid-column: span 12; } body { padding: 12px; } }
</style><div id="a"></div><script>
const E = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), hm = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), dm = d => new Date(d + 'T12:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), pc = (a, b) => b ? Math.round(a / b * 100) + '%' : '', mn = m => m < 1 ? 'under a minute' : m < 90 ? Math.round(m) + ' min' : (m / 60).toFixed(1) + ' h';
const SN = ${JSON.stringify({ learn: 'First shift', first: 'Morning ramp', winter: 'Winter peak', lowsun: 'Sunny Sunday', thin: 'Spinning on empty', volts: 'Too many volts', gale: 'Lights out in the lanes', trouble: 'Everybody’s problem', nov6: 'The dearest cables', final: 'World Cup final', wc90: 'Penalties, 1990', aug19: '9 August 2019', heat: 'Heat', nov26: 'Margin notices', eclipse: 'Solar eclipse', eowyn: 'Storm Éowyn', dunkel: 'Dunkelflaute', jan25: 'Knife edge', beast: 'Beast from the East', covid: 'Locked-down bank holiday', northhyde: 'North Hyde fire', london22: 'London, £9,724', xmas: 'Christmas Day', solar: 'Geomagnetic storm', chaos: 'The shift from hell', black: 'Black start', daily: 'Today’s shift', career: 'Career shift', yest: 'Play yesterday', live: 'Live conditions', sand: 'Their own shift' })}, nm = k => SN[k] || k;
const ST = ['the needle', 'it sags', 'make more or less?', 'watch it rise', 'the first win', 'the list', 'they answer', 'the map', 'the first call', 'ready for the trip?', 'the trip', 'caught it', 'putting it back', 'the decision', 'take the desk'];
const FEEL = ['', 'Hated it', 'Not for me', 'All right', 'Good', 'Loved it'], say = e => ({ start: 'started ' + nm(e.a) + (e.b ? ' (' + e.b + ' screen)' : ''), step: 'reached step ' + (+e.a + 1) + ' of the first shift, ' + (ST[e.a] || ''), lesson: 'finished the lesson “' + e.a + '”', end: (e.m >= 90 ? 'finished ' : 'handed over early, ' + Math.round(e.m || 0) + '% through ') + nm(e.a) + ': grade ' + e.b + ', ' + Math.round(e.n) + ' out of 100', leave: 'left ' + nm(e.a) + ' part way, ' + Math.round(e.n || 0) + '% through', dec: 'decided: ' + e.a + (e.n != null ? ' (' + Math.round(e.n * 100) + '% of the best choice)' : ''), feel: 'said: ' + (FEEL[e.n] || '') + (e.b ? ', “' + e.b + '”' : ''), err: 'hit an error: ' + e.b })[e.k] || e.k;
const tab = (L, f = k => k || 'unknown') => { const m = Math.max(1, ...L.map(q => q.n)); return L.length ? '<table>' + L.map(q => '<tr><td>' + E(f(q.k)) + '</td><td style="width:45%"><div class="r" style="width:' + q.n / m * 100 + '%"></div></td><td class="n">' + q.n + '</td></tr>').join('') + '</table>' : '<p class="d">Nothing yet.</p>'; };
const draw = F => { const by = Object.fromEntries(F.days.map(q => [q.day, q])), D = Array.from({ length: 30 }, (_, i) => new Date(Date.parse(F.day) - (29 - i) * 864e5).toISOString().slice(0, 10)), t = by[F.day] || { p: 0, s: 0, m: 0, b: 0 }, y = by[D[28]] || { p: 0 }, m = Math.max(1, ...D.map(d => by[d]?.p || 0)), st = F.scn.reduce((a, q) => a + q.st, 0), en = F.scn.reduce((a, q) => a + q.en, 0), s0 = F.steps[0]?.n || 0;
document.getElementById('a').innerHTML = '<div class="hd"><h1>Holding Fifty: who is playing</h1><span class="d">As of ' + hm(F.now) + '. Refreshes every five minutes.</span></div><div class="g">'
+ [['Playing now', F.live, 'in the last four minutes'], ['Players today', t.p, y.p + ' yesterday'], ['Time played today', mn(t.m || 0), t.p ? mn((t.m || 0) / t.p) + ' each' : ''], ['Came back today', t.p ? pc(t.b, t.s) : '0%', 'of visits had played before']].map(q => '<section class="k"><h2>' + q[0] + '</h2><b>' + q[1] + '</b><span class="d">' + q[2] + '</span></section>').join('')
+ '<section><h2>Players each day, last 30 days</h2><div class="ch">' + D.map(d => { const q = by[d] || { p: 0, s: 0, m: 0 }; return '<div tabindex="0"><i style="height:' + q.p / m * 100 + '%"></i><span>' + dm(d) + ': ' + q.p + (q.p == 1 ? ' player' : ' players') + ', ' + q.s + ' visits, ' + mn(q.m || 0) + '</span></div>'; }).join('') + '</div><div class="ax"><span>' + dm(D[0]) + '</span><span>most in a day: ' + m + '</span><span>today</span></div></section>'
+ '<section class="h"><h2>What they played, last 7 days</h2><p class="d">' + st + ' started, ' + en + ' finished (' + (pc(en, st) || '0%') + ')</p>' + (F.scn.length ? '<table><tr><th>Shift</th><th class="n">Started</th><th class="n">Finished</th><th class="n">Average score</th></tr>' + F.scn.map(q => '<tr><td>' + E(nm(q.k)) + '</td><td class="n">' + q.st + '</td><td class="n">' + q.en + '</td><td class="n">' + (q.sc == null ? '' : Math.round(q.sc)) + '</td></tr>').join('') + '</table>' : '') + '</section>'
+ '<section class="h"><h2>How far people get in the first shift, last 7 days</h2>' + (F.steps.length ? '<table>' + F.steps.map(q => '<tr><td>' + (q.k + 1) + '. ' + (ST[q.k] || '') + '</td><td style="width:55%"><div class="r" style="width:' + q.n / Math.max(1, s0) * 100 + '%"></div></td><td class="n">' + q.n + '</td><td class="n d">' + pc(q.n, s0) + '</td></tr>').join('') + '</table>' : '<p class="d">Nobody has tried it yet.</p>') + '</section>'
+ '<section class="t"><h2>Playing on</h2>' + tab(F.dev) + '</section><section class="t"><h2>From</h2>' + tab(F.cc, k => { try { return k ? new Intl.DisplayNames('en-GB', { type: 'region' }).of(k) : 'unknown'; } catch { return k; } }) + '</section><section class="t"><h2>Sent by</h2>' + tab(F.ref) + '</section>'
+ '<section class="h"><h2>What people did, newest first</h2>' + (F.last.length ? F.last.map(q => '<details><summary>' + (new Date(q.t0).toDateString() == new Date(F.now).toDateString() ? '' : 'yesterday ') + hm(q.t0) + ', ' + E([q.dev || 'computer', q.cc, q.back ? 'been before' : 'first time', mn(q.mins || 0)].filter(Boolean).join(', ')) + '</summary><ol>' + (q.did.map(e => '<li>' + hm(e.t) + ' ' + E(say(e)) + '</li>').join('') || '<li>looked at the start page</li>') + '</ol></details>').join('') : '<p class="d">Nobody since yesterday.</p>') + '</section>'
+ '<section class="h"><h2>What they said, last 30 days</h2>' + (F.feel.length ? '<table>' + F.feel.map(q => '<tr><td>' + new Date(q.t).toLocaleDateString('en-GB') + '</td><td>' + E(FEEL[q.n] || '') + '<br><span class="d">' + E(nm(q.a)) + '</span></td><td>' + E(q.b) + '</td></tr>').join('') + '</table>' : '<p class="d">Nothing yet.</p>') + '<h2 style="margin-top:18px">Errors, last 7 days</h2>' + (F.err.length ? '<table>' + F.err.map(q => '<tr><td>' + E(q.b) + '<br><span class="d">' + E(q.a) + '</span></td><td class="n bad">' + q.n + ' times</td></tr>').join('') + '</table>' : '<p class="ok">None.</p>') + '</section></div>'; };
draw(${JSON.stringify(F).replace(/</g, '\\u003c')}); setInterval(async () => { if (document.hidden) return; try { draw(await (await fetch('/data')).json()); } catch { /* try again next time */ } }, 3e5);
</script></html>`;
