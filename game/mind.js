/* Free conversation on the telephone. A language model answers whatever the written dialogue does not cover.
   Everything runs on the player's own computer. Four ways in, tried in this order when set to automatic:
     1. the model built into the browser (Chrome, and Edge where it is switched on)
     2. an AI program already running on this computer (Ollama, LM Studio, llama.cpp: anything with the usual chat address)
     3. a small open model on the graphics card through WebGPU, after the player agrees to the download
   Without any of them the written dialogue carries on alone. Orders to power stations never go near the model. */
(function () {
'use strict';
const { set, keep, toast, P, U, html, ub, esc } = UI, X = Sim.Phone, round = Math.round, LIB = 'https://esm.run/@mlc-ai/web-llm@0.2.89';
const GPU = { l1: ['Llama-3.2-1B-Instruct-q4f16_1-MLC', 'Llama 3.2, 1B', '0.7 GB', 'Quick on most graphics cards. Chatty, sometimes daft.'], l3: ['Llama-3.2-3B-Instruct-q4f16_1-MLC', 'Llama 3.2, 3B', '1.8 GB', 'Better company. Wants about 3 GB of graphics memory.'] };
const PORTS = [[11434, 'Ollama'], [1234, 'LM Studio'], [8080, 'llama.cpp']], OPT = { expectedInputs: [{ type: 'text', languages: ['en'] }], expectedOutputs: [{ type: 'text', languages: ['en'] }] };
const A = globalThis.Mind = { st: 'off', how: '', pct: 0, note: '', gen: null, load: u => import(u), log: [] };
const say = (st, how = '', note = '', pct = 0) => { Object.assign(A, { st, how, note, pct }); X.free = st == 'on' ? free : null; draw && draw(); };
let draw = null, run = 0;

/* ---------- the ways in: each returns a function from messages to text, or throws a sentence the player can act on ---------- */
async function builtin() {
  if (!('LanguageModel' in globalThis)) throw 'This browser has no language model of its own';
  const a = await LanguageModel.availability(OPT).catch(() => 'unavailable'); if (a == 'unavailable') throw 'This browser has the feature, but no model that will run on this computer';
  if (a != 'available') say('load', 'The browser’s own model', 'The browser is fetching its model');
  const mk = sys => LanguageModel.create({ ...OPT, ...(sys ? { initialPrompts: [{ role: 'system', content: sys }] } : {}), monitor(m) { m.addEventListener('downloadprogress', e => A.st == 'load' && say('load', A.how, A.note, e.loaded)); } }); (await mk()).destroy?.();
  return ['The browser’s own model', async (msgs, sig) => { const q = await LanguageModel.create({ ...OPT, initialPrompts: msgs.slice(0, -1) }); try { return await q.prompt(msgs.at(-1).content, { signal: sig }); } finally { q.destroy?.(); } }]; }
async function server() {
  for (const [p, n] of PORTS) { try { const r = await fetch(`http://localhost:${p}/v1/models`, { signal: AbortSignal.timeout(1500) }); if (!r.ok) continue; const L = ((await r.json()).data || []).map(m => m.id).filter(m => !/embed|rerank|whisper/i.test(m)); if (!L.length) throw n + ' is running, but has no model loaded'; const id = L.find(m => /instruct|chat|it\b|llama|qwen|gemma|mistral|phi/i.test(m)) || L[0];
    return [`${n}: ${id}`, async (msgs, sig) => { const q = await fetch(`http://localhost:${p}/v1/chat/completions`, { method: 'POST', signal: sig, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ model: id, messages: msgs, max_tokens: 90, temperature: .85, stream: false }) }); if (!q.ok) throw n + ' answered ' + q.status; return (await q.json()).choices?.[0]?.message?.content; }]; } catch (e) { if (typeof e == 'string') throw e; } }
  throw 'No AI program is answering on this computer. Ollama needs OLLAMA_ORIGINS=* if you opened the game as a file'; }
async function gpu(k, fetchOk) {
  const [id, n, size] = GPU[k]; if (!navigator.gpu || !await navigator.gpu.requestAdapter().catch(() => null)) throw 'This browser cannot reach the graphics card (WebGPU)';
  say('load', n, 'Opening the model runner'); let W; try { W = await A.load(LIB); } catch { throw 'Could not fetch the model runner. Check the internet connection'; }
  const app = { ...W.prebuiltAppConfig, cacheBackend: location.protocol == 'file:' ? 'indexeddb' : 'cache' }; if (!fetchOk && !await W.hasModelInCache(id, app).catch(() => false)) throw `${n} has not been downloaded yet (${size})`;
  const e = await W.CreateMLCEngine(id, { appConfig: app, initProgressCallback: p => say('load', n, /cache/i.test(p.text || '') ? 'Loading from this computer' : 'Downloading, once only', p.progress || 0) });
  return [n + ', on your graphics card', async (msgs, sig) => { sig.addEventListener('abort', () => e.interruptGenerate?.()); return (await e.chat.completions.create({ messages: msgs, max_tokens: 90, temperature: .85 })).choices[0].message.content; }]; }

A.start = async (kind, fetchOk) => { const me = ++run, why = []; A.gen = null; say('load', '', 'Looking for a model'); for (const k of kind == 'auto' ? ['builtin', 'server', 'l3', 'l1'] : [kind]) { try { const [how, gen] = await (k == 'builtin' ? builtin() : k == 'server' ? server() : gpu(k, fetchOk)); if (me != run) return; A.gen = gen; set.ai = kind; keep(); say('on', how, ''); return true; } catch (e) { if (me != run) return; why.push(typeof e == 'string' ? e : 'It stopped: ' + (e?.message || e)); } } say('bad', '', [...new Set(why)].join('. ') + '.'); return false; };
A.stop = () => { run++; A.gen = null; set.ai = 0; keep(); say('off'); };

/* ---------- one answer ---------- */
const RULES = ' You are a person at work, not an assistant. Answer what was just said, as that person would on the phone: one or two short spoken sentences, natural British English (or your own country’s English), no stage directions, no lists, no emoji. Have opinions, small troubles and a sense of humour. Ask something back now and then. You cannot change any power output in this chat: if asked to, say which unit and how many megawatts you would need to hear. Never invent megawatt figures.';
const tidy = t => String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/\*[^*]*\*|\([^)]*\)|\[[^\]]*\]/g, '').replace(/^\s*[\w .'’-]{2,24}:\s+/, '').replace(/^["“”\s]+|["“”\s]+$/g, '').replace(/\s+/g, ' ').replace(/\p{Extended_Pictographic}/gu, '').trim();
A.ask = async (msgs, ms = 12000) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); try { const a = await Promise.race([A.gen(msgs, c.signal), new Promise((_, n) => c.signal.addEventListener('abort', () => n('slow')))]); return tidy(a); } finally { clearTimeout(t); } };
let bad = 0;
async function free(c, text, brief) {
  const h = c.tr.filter(q => q[0] < 2).slice(-10), M0 = [{ role: 'system', content: brief + RULES }]; for (const [w, t] of h) { const r = w == 1 ? 'user' : 'assistant', l = M0.at(-1); if (l.role == r) l.content += ' ' + t; else if (M0.length > 1 || r == 'user') M0.push({ role: r, content: t }); else M0.push({ role: 'user', content: 'Hello, National Control.' }, { role: r, content: t }); } if (M0.at(-1).role != 'user') M0.push({ role: 'user', content: text });
  try { const t0 = Date.now(); let a = await A.ask(M0); A.ms = Date.now() - t0; bad = 0; const s = a.match(/[^.!?…]+[.!?…]+["”’]?/g); a = (s ? s.slice(0, 3).join('') : a).trim(); for (const m of a.matchAll(/(\d[\d,]*)\s*(mw|megawatt)/gi)) if (!brief.includes(m[1]) && !h.some(q => q[1].includes(m[1]))) return null; return a.length > 1 && !/language model|as an ai|i'm an ai|assistant/i.test(a) ? a.slice(0, 320) : null; }
  catch (e) { if (++bad > 2) { bad = 0; say('bad', '', e == 'slow' ? 'The model is too slow on this computer, so the written dialogue has taken over.' : 'The model stopped answering, so the written dialogue has taken over.'); toast(A.note); } return null; } }

/* ---------- the panel ---------- */
P.ai = ['Conversation AI', el => { el.innerHTML = `<div class="aip"><p>People on the phone already understand orders, questions and a good deal of small talk. A language model lets them talk about anything else. It runs on this computer, so nothing you type or say is sent anywhere.</p><div class="ast" role="status" aria-live="polite"></div><div class="aop"></div><form class="sn" hidden><input type="text" aria-label="Say something to test it" placeholder="Try it: what did you have for tea?"><button class="pri">Ask</button></form><p class="aans"></p></div>`; const q = s => el.querySelector(s), f = q('.sn');
  f.onsubmit = async e => { e.preventDefault(); const t = f.firstChild.value.trim(); if (!t) return; q('.aans').textContent = '…'; try { q('.aans').textContent = await A.ask([{ role: 'system', content: 'You are Gwen Pritchard, duty engineer at Dinorwig, a pumped storage power station inside a Welsh mountain. Manner: dry.' + RULES }, { role: 'user', content: t }], 20000) || 'It said nothing.'; } catch (x) { q('.aans').textContent = x == 'slow' ? 'No answer within twenty seconds.' : 'That failed: ' + (x?.message || x); } };
  const up = () => { const on = A.st == 'on', ld = A.st == 'load'; html(q('.ast'), on ? `<p><b class="okc">On.</b> ${esc(A.how)}${A.ms ? `, last answer in ${(A.ms / 1e3).toFixed(1)} s` : ''}</p>` : ld ? `<p><b>Starting.</b> ${esc(A.how)} ${esc(A.note)}${A.pct ? `, ${round(A.pct * 100)}%` : ''}</p><progress max="1" ${A.pct ? `value="${A.pct}"` : ''}></progress>` : A.st == 'bad' ? `<p><b class="wrn">Not running.</b> ${esc(A.note)}</p>` : '<p><b>Off.</b> The written dialogue is doing all the talking.</p>'); f.hidden = !on;
    html(q('.aop'), on || ld ? `<div class="row">${ub(ld ? 'Cancel' : 'Turn it off', ['aiOff'])}</div>` : `<div class="row">${ub('Find one already here', ['aiGo', 'auto'], { c: 'pri' })}<span class="dim">Uses the browser’s own model, or Ollama or LM Studio if one is running.</span></div>${Object.entries(GPU).map(([k, [, n, s, d]]) => `<div class="row">${ub(`Download ${n} (${s})`, ['aiGet', k])}<span class="dim">${d}</span></div>`).join('')}<p class="dim">The download comes from Hugging Face and the runner (WebLLM) from jsDelivr. It is kept by the browser and only fetched once. Built with Llama.</p>`); }; draw = up; up.fast = null; return up; }];
Object.assign(U, { aiOpen() { UI.modal(el => P.ai[1](el), 'Conversation AI'); }, aiOff() { A.stop(); }, aiGo(k) { A.start(k); }, aiGet(k) { A.start(k, 1); } });
A.resume = () => { if (set.ai && A.st == 'off') A.start(set.ai === 1 ? 'auto' : set.ai); }; // a model chosen before comes back by itself, and never downloads without being asked
})();
