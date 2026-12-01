// 카메라 봇 v9 — model catalogs that refresh themselves.
// • Civitai checkpoints: ./models.json (curated by tools/refresh_models.py) → optional in-browser refresh (Civitai public API is CORS *),
//   every candidate priced with the orchestrator whatif call (0 Buzz) before it is offered to the director.
// • Director/critic LLMs: newest Grok (≥4.7, owner rule) from xAI /v1/models, free vision/text models from OpenRouter /models.
// Keys are passed in; nothing here stores or logs them.
import { registerCivModels } from './providers.js';
import { registerCatalog, setLLMs, grokOk, LLMS } from './auteur.js';

const LS_CAT = 'cb.civCatalog', LS_LLM = 'cb.llms';
const get = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } };
export let catalogInfo = { source: 'built-in', generated: null, count: 0 };

export function applyCatalog(cat, source) {
  registerCivModels(cat); const n = registerCatalog(cat);
  catalogInfo = { source, generated: cat.generated || null, count: n, skipped: cat.skipped || [] };
  return n;
}
// Boot: the newer of (browser-refreshed copy in localStorage, shipped models.json).
export async function loadCatalog() {
  let shipped = null;
  try { const r = await fetch('./models.json', { cache: 'no-cache' }); if (r.ok) shipped = await r.json(); } catch { /* offline: SW cache */ }
  const local = get(LS_CAT);
  const pick = local && (!shipped || String(local.generated) > String(shipped.generated)) ? [local, '브라우저 갱신본'] : shipped ? [shipped, 'models.json'] : null;
  if (pick) applyCatalog(pick[0], pick[1]);
  const l = get(LS_LLM); if (l) setLLMs(l);
  return catalogInfo;
}

const CIV = 'https://civitai.com/api/v1';
const ORCH = 'https://orchestration.civitai.com/v2/consumer/workflows?whatif=true';
const ECO = { 'SDXL 1.0': 'sdxl', Pony: 'sdxl', Illustrious: 'sdxl', NoobAI: 'sdxl', ZImageTurbo: 'zimageturbo', 'Krea 2': 'krea2', Anima: 'anima' };
const DIALECT = { 'SDXL 1.0': 'natural', Pony: 'pony', Illustrious: 'illustrious', NoobAI: 'illustrious', ZImageTurbo: 'natural', 'Krea 2': 'natural', Anima: 'illustrious' };
const SIT = { Illustrious: ['anime_adult', 'anime_sfw'], Pony: ['photo_adult', 'semireal'], 'SDXL 1.0': ['photo_adult', 'photo_sfw'], ZImageTurbo: ['photo_sfw', 'photo_adult'], 'Krea 2': ['photo_sfw', 'photo_adult'], Anima: ['anime_sfw'] };
const MEDIA = { Illustrious: 'anime', NoobAI: 'anime', Anima: 'anime', Pony: 'semireal' };

function withVersion(e, base, mid, v, label) {
  const air = `urn:air:${ECO[base]}:checkpoint:civitai:${mid}@${v.id}`;
  const o = { ...e, base, modelId: mid, versionId: v.id, version: v.name, updated: v.publishedAt || v.createdAt, dialect: e.dialect || DIALECT[base] };
  if (label) o.label = label;
  if (o.kind === 'civitai' || (!o.kind && ECO[base] === 'sdxl')) Object.assign(o, { kind: 'civitai', air, ops: ['txt2img', 'img2img'] });
  else {
    const gen = o.gen || (base === 'ZImageTurbo' ? { engine: 'comfy', ecosystem: 'zImage', model: 'turbo' } : base === 'Krea 2' ? { engine: 'comfy', ecosystem: 'krea2', model: /turbo/i.test(v.name + label) ? 'turbo' : 'raw' } : { engine: 'comfy', ecosystem: 'anima' });
    Object.assign(o, { kind: 'civgen', gen, diffusionAir: air, ops: o.ops || (base === 'Anima' ? ['txt2img', 'variant'] : ['txt2img']) });
  }
  return o;
}
async function whatif(e, key, signal) {
  const step = e.kind === 'civitai'
    ? { $type: 'textToImage', input: { model: e.air, prompt: 'portrait photo', negativePrompt: 'lowres', scheduler: 'eulerA', steps: 28, cfgScale: 5, width: 832, height: 1216, seed: 1, clipSkip: 2 } }
    : { $type: 'imageGen', input: { ...e.gen, prompt: 'portrait photo', width: 832, height: 1216, ...(e.diffusionAir ? { diffusionModel: e.diffusionAir } : {}),
      ...((e.ops || []).includes('txt2img') ? { operation: 'createImage' } : { operation: 'editImage', images: [TINY_JPEG] }) } };
  const r = await fetch(ORCH, { method: 'POST', signal, headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ allowMatureContent: true, nsfwLevel: 'xxx', currencies: ['yellow'], steps: [step] }) });
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.cost) return d.cost.total;
  throw new Error(String(d.errors ? JSON.stringify(d.errors) : d.detail || d.title || 'HTTP ' + r.status).slice(0, 120));
}
const TINY_JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCAEAAQADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwCOiiioKCiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/Z'; // 256px grey, only for edit-model price checks
const civJson = async (u, signal) => { const r = await fetch(u, { signal }); if (!r.ok) throw new Error('Civitai API HTTP ' + r.status); return r.json(); };

// '🔄 Civitai 모델 갱신': newest same-base version of every catalog model + up to 2 trending checkpoints per ecosystem, all whatif-verified.
export async function refreshCivCatalog(keys, { onProgress, signal, discover = 2 } = {}) {
  if (!keys.civitai) throw new Error('Civitai 키가 있어야 가격 확인(whatif)을 할 수 있어요');
  const cur = get(LS_CAT) || await (await fetch('./models.json', { cache: 'no-cache' })).json();
  const models = [], skipped = [], seen = new Set();
  const all = cur.models.filter((m) => !m.discovered);
  let i = 0;
  for (const e of all) {
    onProgress?.(`${++i}/${all.length} ${e.label}`);
    try {
      let next = e;
      if (e.modelId && ECO[e.base]) {
        const d = await civJson(`${CIV}/models/${e.modelId}`, signal);
        const v = (d.modelVersions || []).find((x) => x.baseModel === e.base && (x.status || 'Published') === 'Published');
        if (v && v.id !== e.versionId) next = withVersion(e, e.base, e.modelId, v, `${(d.name || '').slice(0, 40)} · ${v.name.slice(0, 24)}`);
      }
      next = { ...next, buzz: await whatif(next, keys.civitai, signal) };
      models.push(next); seen.add(next.modelId);
    } catch (err) {
      if (signal?.aborted) throw err;
      skipped.push(`${e.k}: ${err.message}`);
      if (e.buzz != null) { models.push(e); seen.add(e.modelId); } // keep the last known-good entry
    }
  }
  for (const base of discover ? Object.keys(SIT) : []) {
    onProgress?.('인기 모델 찾는 중: ' + base);
    try {
      const q = new URLSearchParams({ types: 'Checkpoint', sort: 'Most Downloaded', period: 'Month', baseModels: base, nsfw: 'true', limit: '8' });
      let found = 0;
      for (const m of (await civJson(`${CIV}/models?${q}`, signal)).items || []) {
        if (found >= discover || seen.has(m.id)) continue;
        const v = (m.modelVersions || []).find((x) => x.baseModel === base); if (!v) continue;
        const e = withVersion({ k: 'disc_' + m.id, situations: SIT[base], media: MEDIA[base] || 'photo', censor: m.nsfw ? 'none' : 'low', discovered: true,
          note: `이번 달 인기 ${base} 체크포인트 (다운로드 ${m.stats?.downloadCount ?? '?'})` }, base, m.id, v, `${m.name.slice(0, 40)} · ${v.name.slice(0, 24)}`);
        try { e.buzz = await whatif(e, keys.civitai, signal); models.push(e); seen.add(m.id); found++; } catch (err) { skipped.push(`disc ${m.id}: ${err.message}`); }
      }
    } catch (err) { if (signal?.aborted) throw err; skipped.push(base + ': ' + err.message); }
  }
  const cat = { generated: new Date().toISOString(), source: 'browser refresh', models, loras: cur.loras || [], skipped };
  put(LS_CAT, cat); applyCatalog(cat, '브라우저 갱신본');
  return catalogInfo;
}
export function resetCatalog() { localStorage.removeItem(LS_CAT); return loadCatalog(); }

// ---------- LLMs (director / critic) ----------
const verNum = (id) => { const m = /grok-(\d+)(?:\.(\d+))?/.exec(id); return m ? +m[1] * 1000 + +(m[2] || 0) : 0; };
export function pickLLMs(orModels = [], xaiIds = []) {
  const out = {};
  // Grok: newest plain chat model (no multi-agent, batch, dated snapshot, imagine), 4.7+.
  const groks = xaiIds.filter((id) => /^grok-\d+(\.\d+)?$/.test(id) && grokOk(id)).sort((a, b) => verNum(b) - verNum(a));
  if (groks[0]) out.grok = groks[0];
  const free = orModels.filter((m) => /:free$/.test(m.id) && !/^openai\//.test(m.id) && (m.architecture?.output_modalities || ['text']).includes('text'))
    .sort((a, b) => (b.created || 0) - (a.created || 0));
  const vis = free.filter((m) => (m.architecture?.input_modalities || []).includes('image')).map((m) => m.id);
  const small = (id) => { const m = /(\d+(?:\.\d+)?)b\b/i.exec(id.replace(/-a\d+b/i, '')); return m && +m[1] < 20; };
  const txt = free.filter((m) => !(m.architecture?.input_modalities || []).includes('image') && (m.context_length || 0) >= 32000 && !small(m.id)).map((m) => m.id)
    .sort((a, b) => (/ultra|405b|550b|ernie|deepseek|qwen/i.test(b) ? 1 : 0) - (/ultra|405b|550b|ernie|deepseek|qwen/i.test(a) ? 1 : 0));
  // prefer bigger, well-known families first, newest within them
  const rank = (id) => (/gemma-4-31b|nemotron.*vl|qwen.*vl|llama.*vision|mistral.*small/i.test(id) ? 0 : 1);
  if (vis.length) out.freeVision = [...vis].sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  if (txt.length) out.freeText = txt.slice(0, 3);
  const ids = new Set(orModels.map((m) => m.id));
  const unc = LLMS.uncensored.filter((m) => ids.has(m));
  for (const re of [/^nousresearch\/hermes-\d+(\.\d+)?-405b$/, /venice/, /^thedrummer\//]) {
    const best = orModels.filter((m) => re.test(m.id)).sort((a, b) => (b.created || 0) - (a.created || 0))[0];
    if (best && !unc.includes(best.id)) unc.unshift(best.id);
  }
  if (unc.length) out.uncensored = [...new Set(unc)].slice(0, 5);
  out.at = Date.now();
  return out;
}
export async function refreshLLMs(keys, { force = false, signal } = {}) {
  const prev = get(LS_LLM);
  if (!force && prev && Date.now() - prev.at < 20 * 3600e3) return setLLMs(prev);
  let orModels = [], xaiIds = [];
  try { orModels = (await (await fetch('https://openrouter.ai/api/v1/models', { signal })).json()).data || []; } catch { /* keep defaults */ }
  if (keys.xai) try { xaiIds = ((await (await fetch('https://api.x.ai/v1/models', { signal, headers: { Authorization: 'Bearer ' + keys.xai } })).json()).data || []).map((m) => m.id); } catch { /* keep */ }
  const o = pickLLMs(orModels, xaiIds); put(LS_LLM, { ...prev, ...o }); return setLLMs(o);
}

// What is free, honestly (shown in ⚙️ and the README).
export const FREE_INFO = [
  ['🆓 Pollinations (그림)', '키 없음 · SFW 전용 · sana 모델 ~1MP · 로고 · 원본 무시(txt2img) · 공개 서버라 성인 모드 제외'],
  ['🆓 구독 앱 넘기기 (그림)', 'Gemini(Nano Banana)·Grok Imagine 구독 앱에 감독 프롬프트를 붙여넣기 — 추가 비용 0, 수동'],
  ['🆓 OpenRouter :free (감독·논평 LLM)', '무료 비전/텍스트 모델 — 하루 50회(크레딧 10$↑ 1000회), 분당 20회 · 그림 생성 무료 모델은 없음'],
  ['🆓 Civitai 무료 LLM (감독 성인 프롬프트)', 'civitai/qwen3.8 · 0 Buzz · 하루 약 200회 · 텍스트 전용 · Civitai 무료 그림 생성은 없음'],
  ['ℹ️ Grok Bot 내장 그림/영상', 'GenerateImage/GenerateVideo는 봇 대화 안에서만 동작 — 정적 PWA에서 호출 불가'],
];
