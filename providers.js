// 카메라 봇 — image providers. Pure ES module (works in browsers and Node 18+).
// Keys are passed in at call time; nothing here stores or logs them.
// No OpenAI models anywhere (owner rule): openai/* ids are filtered out of every list.

export const PROVIDERS = {
  wavespeed: { label: 'WaveSpeed (Seedream·Nano Banana·Qwen·Flux·Grok)', keyHelp: 'https://wavespeed.ai/accesskey' },
  xai: { label: 'xAI Grok Imagine', keyHelp: 'https://console.x.ai' },
  gemini: { label: 'Google Gemini (Nano Banana)', keyHelp: 'https://aistudio.google.com/apikey' },
  openrouter: { label: 'OpenRouter (Gemini image 등)', keyHelp: 'https://openrouter.ai/keys' },
  nai: { label: 'NovelAI V5 Full (애니 img2img)', keyHelp: 'https://novelai.net (Persistent API Token)' },
  runpod: { label: 'RunPod Serverless (ComfyUI/Flux/Qwen 등)', keyHelp: 'https://www.runpod.io/console/user/settings' },
  civitai: { label: 'Civitai / civitai.red (Buzz · 실사·애니 img2img/txt2img)', keyHelp: 'https://civitai.com/user/account (API Keys) · Buzz 잔액: https://civitai.red/user/buzz-dashboard' },
  civgen: { label: 'Civitai 최신 생태계 (Z-Image·Krea 2·Anima·FLUX.2 Klein · Civitai 키 사용)', keyHelp: 'Civitai 키를 그대로 씀' },
  pollinations: { label: '🆓 Pollinations (무료·키 없음·SFW 전용·저화질)', keyHelp: 'https://pollinations.ai (키 불필요)' },
};
// Providers that need no key of their own: civgen reuses the Civitai key; pollinations is keyless.
export const keyFor = (prov, keys) => prov === 'civgen' ? keys.civitai : prov === 'pollinations' ? 'free' : keys[prov];
export const hasKey = (prov, keys) => !!keyFor(prov, keys);

// ---------- Civitai catalog ----------
// buzz = whatif cost for 832x1216, 28 steps (yellow Buzz). style = prompt dialect for the model.
export const CIVITAI_MODELS = {
  photoAdult: { id: 'civitai:urn:air:sdxl:checkpoint:civitai:573152@3045803', label: '🔞 Civitai 실사 · LUSTIFY! ZENITH V9 (SDXL·NSFW)', tier: 'adult', buzz: 4, dialect: 'natural', media: 'photo',
    scheduler: 'dpM2MKarras', steps: 30, cfg: 4, clipSkip: 1 },
  photoPony: { id: 'civitai:urn:air:sdxl:checkpoint:civitai:443821@2884631', label: '🔞 Civitai 실사 Pony · CyberRealistic Pony v18', tier: 'adult', buzz: 6, dialect: 'pony', media: 'photo',
    scheduler: 'dpM2MKarras', steps: 30, cfg: 5, clipSkip: 2 },
  anime: { id: 'civitai:urn:air:sdxl:checkpoint:civitai:827184@2883731', label: '🔞 Civitai 애니 · WAI-illustrious v17 (Illustrious)', tier: 'anime', buzz: 4, dialect: 'illustrious', media: 'anime',
    scheduler: 'eulerA', steps: 28, cfg: 6, clipSkip: 2 },
  general: { id: 'civitai:urn:air:sdxl:checkpoint:civitai:133005@1759168', label: 'Civitai 범용 · Juggernaut XL Ragnarok (SDXL)', tier: 'hq', buzz: 4, dialect: 'natural', media: 'photo',
    scheduler: 'dpM2MKarras', steps: 30, cfg: 4.5, clipSkip: 1 },
};
for (const m of Object.values(CIVITAI_MODELS)) { m.price = 0; m.civitai = true; }

// Built-in model list (used until the live lists refresh). price = USD per image, approx list price.
export const DEFAULT_MODELS = [
  { id: 'wavespeed:bytedance/seedream-v5.0-flash/edit', label: 'Seedream 5.0 Flash (기본·저렴)', price: 0.027, tier: 'cheap' },
  { id: 'wavespeed:bytedance/seedream-v5.5/edit', label: 'Seedream 5.5', price: 0.028, tier: 'hq' },
  { id: 'wavespeed:google/nano-banana-2.1/edit', label: 'Nano Banana 2.1 (WaveSpeed)', price: 0.04, tier: 'hq' },
  { id: 'wavespeed:google/nano-banana-pro/edit', label: 'Nano Banana Pro (WaveSpeed)', price: 0.14, tier: 'top' },
  { id: 'wavespeed:alibaba/qwen-image-3.0/edit', label: 'Qwen-Image 3.0 Edit', price: 0.03, tier: 'cheap' },
  { id: 'wavespeed:wavespeed-ai/flux-kontext-pro', label: 'FLUX Kontext Pro', price: 0.04, tier: 'hq' },
  { id: 'wavespeed:wavespeed-ai/flux-2-flash/edit', label: 'FLUX.2 Flash Edit', price: 0.03, tier: 'cheap' },
  { id: 'wavespeed:x-ai/grok-imagine-image-v2.0/edit', label: 'Grok Imagine 2.0 (WaveSpeed)', price: 0.08, tier: 'hq' },
  { id: 'xai:grok-imagine-image', label: 'Grok Imagine (xAI 직접·빠름)', price: 0.02, tier: 'cheap' },
  { id: 'xai:grok-imagine-image-2.0', label: 'Grok Imagine 2.0 (xAI 직접)', price: 0.07, tier: 'hq' },
  { id: 'gemini:gemini-3.1-flash-image', label: 'Nano Banana 2 · gemini-3.1-flash-image', price: 0.067, tier: 'cheap' },
  { id: 'gemini:gemini-3-pro-image', label: 'Nano Banana Pro · gemini-3-pro-image', price: 0.134, tier: 'top' },
  { id: 'openrouter:google/gemini-3.1-flash-image', label: 'Gemini 3.1 Flash Image (OpenRouter)', price: 0.07, tier: 'cheap' },
  { id: 'openrouter:google/gemini-3-pro-image', label: 'Gemini 3 Pro Image (OpenRouter)', price: 0.14, tier: 'top' },
  { id: 'nai:nai-diffusion-5-full', label: 'NovelAI V5 Full img2img (애니)', price: 0, tier: 'anime' },
  { id: 'runpod:endpoint', label: 'RunPod 내 엔드포인트', price: 0, tier: 'custom' },
  // Adult-mode (무검열) img2img models — open-weight, no safety-checker parameter on WaveSpeed.
  { id: 'wavespeed:wavespeed-ai/z-image-turbo/image-to-image', label: '🔞 Z-Image Turbo img2img (WaveSpeed·실사)', price: 0.005, tier: 'adult' },
  { id: 'wavespeed:wavespeed-ai/wan-2.2/image-to-image', label: '🔞 Wan 2.2 img2img (WaveSpeed·실사)', price: 0.02, tier: 'adult' },
  { id: 'wavespeed:wavespeed-ai/qwen-image/edit-2511', label: '🔞 Qwen-Image Edit 2511 (WaveSpeed)', price: 0.02, tier: 'adult' },
  // Civitai (orchestration.civitai.com, Buzz). Verified live 2026-12-01: AIR exists, generates, CORS ok from github.io.
  ...Object.values(CIVITAI_MODELS),
];


// v9: models.json catalog (Civitai newest checkpoints per situation). Filled by registerCivModels().
export const CIV_REGISTRY = new Map(); // app id -> meta
export const CIV_LORAS = []; // [{k,label,air,base,strength,trigger}]
const BASE_SAMPLER = {
  'SDXL 1.0': { scheduler: 'dpM2MKarras', steps: 30, cfg: 4.5, clipSkip: 1 }, Pony: { scheduler: 'dpM2MKarras', steps: 30, cfg: 5, clipSkip: 2 },
  Illustrious: { scheduler: 'eulerA', steps: 28, cfg: 5.5, clipSkip: 2 }, NoobAI: { scheduler: 'eulerA', steps: 28, cfg: 5.5, clipSkip: 2 },
};
export const civAppId = (e) => e.kind === 'civitai' ? 'civitai:' + e.air : 'civgen:' + e.k;
export function registerCivModels(cat) {
  CIV_REGISTRY.clear(); CIV_LORAS.length = 0;
  for (const e of cat?.models || []) {
    if (!e || !e.k || (e.kind === 'civitai' && !e.air) || (e.kind === 'civgen' && !e.gen)) continue;
    const id = civAppId(e);
    CIV_REGISTRY.set(id, { ...(BASE_SAMPLER[e.base] || BASE_SAMPLER['SDXL 1.0']), ...e, id, label: (e.censor === 'none' ? '🔞 ' : '') + 'Civitai · ' + e.label, price: 0, civitai: true, tier: 'civ' });
  }
  for (const l of cat?.loras || []) if (l && l.air) CIV_LORAS.push(l);
  return [...CIV_REGISTRY.values()];
}
export const civitaiMeta = (id) => Object.values(CIVITAI_MODELS).find((m) => m.id === id.split('#')[0]) || CIV_REGISTRY.get(id.split('#')[0]) || null;
// LoRAs that fit a checkpoint base (SDXL-family textToImage and comfy sdxl only — verified with whatif 2026-12-01).
export const lorasFor = (base) => CIV_LORAS.filter((l) => l.base === base);
const CIV_NEG_SAFE = 'child, children, kid, minor, loli, shota, teen, underage, childlike, petite child body';
// Build the positive/negative prompt in the model's dialect. src = { prompt, tags, negative, adult }.
export function civitaiPrompt(meta, { prompt = '', tags = '', negative = '', adult = false } = {}) {
  const T = (tags || '').replace(/\s+/g, ' ').trim(), P = (prompt || '').replace(/\s+/g, ' ').trim();
  const extraNeg = negative ? ', ' + negative : '';
  if (meta.dialect === 'pony') {
    return { prompt: `score_9, score_8_up, score_7_up, ${adult ? 'rating_explicit' : 'rating_safe'}, photo, realistic, mature female, ` + (T || P) + (T && P ? ', ' + P.slice(0, 300) : ''),
      negative: 'score_6, score_5, score_4, anime, cartoon, 3d render, lowres, bad anatomy, bad hands, deformed, watermark, text, ' + CIV_NEG_SAFE + extraNeg };
  }
  if (meta.dialect === 'illustrious') {
    return { prompt: (T || P) + (adult && !/mature female/i.test(T) ? ', mature female' : '') + ', masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest' + (adult ? ', nsfw, explicit' : ', sfw'),
      negative: 'bad quality, worst quality, worst detail, sketch, censored, lowres, bad anatomy, bad hands, extra fingers, watermark, signature, text, ' + CIV_NEG_SAFE + extraNeg };
  }
  if (meta.media === 'art' || meta.media === 'any' || meta.media === 'anime') {
    return { prompt: (P || T) + (meta.media === 'art' ? ', masterful composition, rich detail, fine art quality' : ''),
      negative: 'lowres, blurry, bad anatomy, bad hands, deformed, extra limbs, watermark, signature, text, ' + CIV_NEG_SAFE + extraNeg };
  }
  if (meta.media === 'semireal') {
    return { prompt: (P || T) + ', semi-realistic 2.5D render, detailed skin, soft cinematic light, high detail',
      negative: 'lowres, blurry, bad anatomy, bad hands, deformed, extra limbs, watermark, text, ' + CIV_NEG_SAFE + extraNeg };
  }
  return { prompt: (P || T) + ', photorealistic, RAW photo, detailed skin texture, sharp focus, high detail',
    negative: 'cartoon, anime, illustration, painting, cgi, lowres, blurry, bad anatomy, bad hands, deformed, extra limbs, watermark, text, ' + CIV_NEG_SAFE + extraNeg };
}
// Pick a Civitai model for a route.
export function civitaiFor(style, adult) { return style === 'anime' ? CIVITAI_MODELS.anime : adult ? CIVITAI_MODELS.photoAdult : CIVITAI_MODELS.general; }
const CIV_API = 'https://orchestration.civitai.com/v2/consumer/workflows';
const CIV_DONE = ['succeeded', 'failed', 'expired', 'canceled'];
function civErr(e) {
  const m = String(e?.message || e);
  if (/insufficientBuzz|insufficient buzz/i.test(m)) return new Error('Civitai Buzz 부족 (insufficientBuzz) — civitai.red에서 Buzz(노란색) 충전 필요');
  if (/HTTP 401|HTTP 403/.test(m)) return new Error('Civitai 키 오류 (' + m.slice(0, 120) + ') — ⚙️ 설정에서 Civitai API 키 확인');
  if (/HTTP 429/.test(m)) return new Error('Civitai 요청이 너무 많아요 (429) — 잠시 후 다시');
  return e;
}
// Civitai Orchestrator workflow: textToImage step (+ sourceImage = img2img). Returns { blob, model, buzz, workflowId, mode }.
async function civitaiRun(modelId, prompt, img, key, opt) {
  const signal = opt.signal;
  const meta = civitaiMeta(modelId) || { dialect: 'natural', scheduler: 'eulerA', steps: 28, cfg: 5, clipSkip: 2 };
  const air = modelId.slice('civitai:'.length).split('#')[0];
  const adult = !!opt.adult;
  const txt = opt.civMode === 'txt2img' || opt.naiAction === 'generate';
  // Minor guard on the positive prompt only (negatives that list "child, teen…" are protective).
  const pos = [prompt, opt.naiPrompt].join(' ');
  if (adult && mentionsMinor(pos.replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|shota|underage)\w*/gi, ''))) throw new MinorRefusal();
  const pp = civitaiPrompt(meta, { prompt, tags: opt.naiPrompt && opt.naiPrompt !== prompt ? opt.naiPrompt : '', negative: opt.negative, adult });
  const [w, h] = txt && opt.size ? opt.size : img.width > img.height * 1.15 ? [1216, 832] : img.height > img.width * 1.15 ? [832, 1216] : [1024, 1024];
  const input = {
    model: air, prompt: pp.prompt, negativePrompt: pp.negative, scheduler: meta.scheduler, steps: opt.draft ? Math.min(meta.steps, 22) : meta.steps, cfgScale: meta.cfg, // v12 draft: ≤22 steps (≈25% faster)
    width: w, height: h, clipSkip: meta.clipSkip, seed: Math.floor(Math.random() * 2 ** 31), outputFormat: 'jpeg', quantity: 1, batchSize: 1,
  };
  if (!txt) { input.sourceImage = (await img.resize(w, h, 'image/jpeg')).dataUrl; input.sourceImageDenoiseStrenght = Math.min(0.95, Math.max(0.2, opt.strength ?? 0.6)); }
  // nsfwLevel must be set explicitly: otherwise the ceiling follows the (usually SFW) source image and mature results come back
  // blocked with reason AboveInputNSFWCeiling (seen 2026-12-01).
  const loras = civLoras(opt);
  if (loras.length) { input.additionalNetworks = Object.fromEntries(loras.map((l) => [l.air, { strength: l.strength }])); input.prompt += loras.map((l) => l.trigger ? ', ' + l.trigger : '').join(''); }
  const { blob, buzz, workflowId } = await civSubmit({ $type: 'textToImage', name: 'gen', input }, adult, key, opt);
  return { blob, model: modelId.split('#')[0], buzz, workflowId, mode: (txt ? 'txt2img' : 'img2img ' + input.sourceImageDenoiseStrenght) + (loras.length ? ' +LoRA ' + loras.map((l) => l.label).join('/') : ''), size: [w, h] };
}
// opt.loras: [{air,strength,label,trigger}] or keys of CIV_LORAS.
function civLoras(opt) {
  return (opt.loras || []).map((l) => typeof l === 'string' ? CIV_LORAS.find((x) => x.k === l || x.air === l) : l).filter((l) => l && /^urn:air:/.test(l.air))
    .slice(0, 3).map((l) => ({ ...l, strength: Math.min(1.2, Math.max(0.1, +l.strength || 0.6)) }));
}
// Submit one orchestrator step and poll it. Returns { blob, buzz, workflowId }.
async function civSubmit(step, adult, key, opt) {
  const signal = opt.signal;
  // nsfwLevel must be set explicitly: otherwise the ceiling follows the (usually SFW) source image and mature results come back
  // blocked with reason AboveInputNSFWCeiling (seen 2026-12-01).
  const body = { allowMatureContent: adult, nsfwLevel: adult ? 'xxx' : 'pg13', ...(adult ? { currencies: ['yellow'] } : {}), tags: ['camera-bot'], steps: [step] };
  const H = { Authorization: 'Bearer ' + key };
  let d;
  try { d = await jpost(CIV_API + '?wait=0', body, H, signal); } catch (e) { throw civErr(e); }
  if (d.transactions?.insufficientBuzz) throw civErr('insufficientBuzz');
  const buzz = d.cost?.total ?? null;
  opt.onProgress?.({ buzz, workflowId: d.id, status: d.status });
  const t0 = Date.now(), maxMs = opt.timeoutMs || 300000;
  while (!CIV_DONE.includes(d.status)) {
    if (Date.now() - t0 > maxMs) throw new Error(`Civitai 시간 초과 (${Math.round(maxMs / 1000)}초, 상태 ${d.status}) — 대기열이 길어요. 잠시 후 다시 해 보세요.`);
    await new Promise((res, rej) => { const t = setTimeout(res, 1200); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('취소됨')); }, { once: true }); }); // v12: 2.5 s → 1.2 s polls
    try { d = await jget(CIV_API + '/' + encodeURIComponent(d.id), H, signal); } catch (e) { if (signal?.aborted) throw e; if (/HTTP 4\d\d/.test(e.message)) throw civErr(e); }
    opt.onProgress?.({ buzz, workflowId: d.id, status: d.status, queue: d.steps?.[0]?.queuePosition });
  }
  if (d.status !== 'succeeded') throw new Error(`Civitai 생성 실패 (${d.status}) — Buzz는 보통 자동 환불돼요`);
  const im = d.steps?.[0]?.output?.images?.[0];
  if (!im) throw new Error('Civitai: 이미지 없음');
  if (im.blockedReason || im.available === false || !im.url) throw new Error('Civitai blocked: ' + (im.blockedReason || '이미지 차단됨') + (adult ? ' (성인 등급 상한 초과 — Buzz는 이미 쓰였어요)' : ' → 성인 콘텐츠로 판정됨, 🔞 무검열 모드로 다시'));
  const r = await fetch(im.url, { signal });
  if (!r.ok) throw new Error('Civitai 이미지 받기 실패 HTTP ' + r.status);
  return { blob: await r.blob(), buzz, workflowId: d.id };
}

// v9: Civitai imageGen (comfy) ecosystems — Z-Image Turbo, Krea 2, Anima, FLUX.2 Klein. Entry from models.json.
// ops: txt2img (createImage) · variant (createVariant image+strength = img2img) · edit (editImage images[] = instruction edit).
async function civgenRun(modelId, prompt, img, key, opt) {
  const e = CIV_REGISTRY.get(modelId.split('#')[0]);
  if (!e) throw new Error('Civitai 모델 목록에 없음: ' + modelId + ' — 🔄 모델 목록 갱신');
  const adult = !!opt.adult;
  const pos = [prompt, opt.naiPrompt].join(' ');
  if (adult && mentionsMinor(pos.replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|shota|underage)\w*/gi, ''))) throw new MinorRefusal();
  const ops = e.ops || ['txt2img'];
  const wantTxt = opt.civMode === 'txt2img' || opt.naiAction === 'generate';
  const op = !wantTxt && opt.civOp === 'edit' && ops.includes('edit') ? 'edit' : !wantTxt && ops.includes('variant') ? 'variant' : !wantTxt && ops.includes('edit') ? 'edit' : ops.includes('txt2img') ? 'txt2img' : 'edit';
  const pp = civitaiPrompt(e, { prompt: op === 'edit' && opt.editInstruction ? opt.editInstruction + ' ' + prompt : prompt, tags: opt.naiPrompt && opt.naiPrompt !== prompt ? opt.naiPrompt : '', negative: opt.negative, adult });
  const [w, h] = op === 'txt2img' && opt.size ? opt.size : img.width > img.height * 1.15 ? [1216, 832] : img.height > img.width * 1.15 ? [832, 1216] : [1024, 1024];
  const input = { ...e.gen, ...(op === 'edit' && e.editGen ? e.editGen : {}), prompt: pp.prompt, negativePrompt: pp.negative, width: w, height: h, seed: Math.floor(Math.random() * 2 ** 31), quantity: 1 };
  if (e.diffusionAir) input.diffusionModel = e.diffusionAir;
  let strength = null;
  if (op === 'txt2img') input.operation = 'createImage';
  else {
    const src = (await img.resize(w, h, 'image/jpeg')).dataUrl;
    if (op === 'variant') { strength = Math.min(0.95, Math.max(0.2, opt.strength ?? 0.6)); Object.assign(input, { operation: 'createVariant', image: src, strength }); }
    else Object.assign(input, { operation: 'editImage', images: [src] });
  }
  const loras = civLoras(opt);
  if (loras.length) input.loras = Object.fromEntries(loras.map((l) => [l.air, l.strength]));
  const { blob, buzz, workflowId } = await civSubmit({ $type: 'imageGen', name: 'gen', input }, adult, key, opt);
  return { blob, model: modelId.split('#')[0], buzz, workflowId, mode: op === 'variant' ? 'img2img ' + strength : op, size: [w, h] };
}

// v9 FREE: Pollinations (keyless, public). SFW only — prompts go to a public third-party server and the model (sana) is low quality.
async function pollinationsRun(modelId, prompt, img, opt) {
  if (opt.adult) throw new Error('Pollinations는 무료 공개 서버라 🔞 성인 모드에서는 쓰지 않아요');
  const [w, h] = opt.size || (img && img.width > img.height * 1.15 ? [1024, 704] : img && img.height > img.width * 1.15 ? [704, 1024] : [1024, 1024]);
  const q = new URLSearchParams({ width: w, height: h, seed: Math.floor(Math.random() * 1e9), nologo: 'true', private: 'true' });
  const r = await fetch('https://image.pollinations.ai/prompt/' + encodeURIComponent(String(prompt).slice(0, 1500)) + '?' + q, { signal: opt.signal });
  if (!r.ok) throw new Error('Pollinations HTTP ' + r.status);
  const blob = await r.blob();
  if (!/^image\//.test(blob.type) || blob.size < 5000) throw new Error('Pollinations: 이미지가 아님');
  return { blob, model: modelId, buzz: null, mode: 'txt2img (무료)', free: true };
}


const noOpenAI = (id) => !/(^|\/)openai\/|gpt-image|gpt-5/i.test(id);

// ---------- live model lists (daily refresh) ----------
function geminiKeys(keys, key) {
  const out = [];
  if (keys && keys.gemini) out.push(keys.gemini);
  else if (key) out.push(key);
  if (keys && keys.geminiFallback && !out.includes(keys.geminiFallback)) out.push(keys.geminiFallback);
  return out;
}
async function withGeminiKey(keys, key, fn) {
  const list = geminiKeys(keys, key);
  if (!list.length) throw new Error(PROVIDERS.gemini.label + ' 키가 없습니다 (설정에서 입력)');
  let last;
  for (let i = 0; i < list.length; i++) {
    try { return await fn(list[i]); }
    catch (e) {
      last = e;
      const m = String(e && e.message || e);
      if (i === list.length - 1 || !/HTTP 400|HTTP 401|HTTP 403|API_KEY_INVALID|API key not valid|PERMISSION_DENIED/.test(m)) throw e;
    }
  }
  throw last;
}

export async function listModels(provider, key, allKeys) {
  if (provider === 'wavespeed') {
    const d = await jget('https://api.wavespeed.ai/api/v3/models', { Authorization: 'Bearer ' + key });
    const L = d.data || d;
    return L.filter((m) => /\/edit$|flux-kontext-(pro|max|dev)$/.test(m.model_id) && !/video/.test(m.model_id) && noOpenAI(m.model_id))
      .map((m) => ({ id: 'wavespeed:' + m.model_id, label: (m.name || m.model_id) + ' (WaveSpeed)', price: m.base_price,
        single: !/"images"/.test(JSON.stringify(m.api_schema || {})) }));
  }
  if (provider === 'xai') {
    const d = await jget('https://api.x.ai/v1/image-generation-models', { Authorization: 'Bearer ' + key });
    return (d.models || d.data || []).map((m) => ({ id: 'xai:' + m.id, label: m.id + ' (xAI)', price: (m.image_price || 0) / 1e10 || undefined }));
  }
  if (provider === 'gemini') {
    return withGeminiKey(allKeys, key, async (k) => {
      const d = await jget('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', { 'x-goog-api-key': k });
      return (d.models || []).filter((m) => /image/.test(m.name) && (m.supportedGenerationMethods || []).includes('generateContent'))
        .map((m) => ({ id: 'gemini:' + m.name.replace('models/', ''), label: (m.displayName || m.name) + ' (Gemini)' }));
    });
  }
  if (provider === 'openrouter') {
    const d = await jget('https://openrouter.ai/api/v1/models', {});
    return (d.data || []).filter((m) => (m.architecture?.output_modalities || []).includes('image') && (m.architecture?.input_modalities || []).includes('image') && noOpenAI(m.id) && !/^openrouter\//.test(m.id))
      .map((m) => ({ id: 'openrouter:' + m.id, label: m.name + ' (OpenRouter)' }));
  }
  return [];
}

// ---------- auto pick ----------
const HQ_RE = /고퀄|고품질|최고|디테일|정교|극사실|hq|high quality|best|ultra|프로|pro\b/i;
export function autoPick(instruction, keys) {
  const has = (p) => !!keys[p];
  const hq = HQ_RE.test(instruction || '');
  const order = hq
    ? ['wavespeed:bytedance/seedream-v5.5/edit', 'gemini:gemini-3-pro-image', 'xai:grok-imagine-image-2.0', 'openrouter:google/gemini-3-pro-image']
    : ['wavespeed:bytedance/seedream-v5.0-flash/edit', 'xai:grok-imagine-image', 'gemini:gemini-3.1-flash-image', 'openrouter:google/gemini-3.1-flash-image'];
  order.push('nai:nai-diffusion-5-full');
  if (keys.runpod && keys.runpodEndpoint) order.push('runpod:endpoint');
  for (const id of order) if (has(id.split(':')[0])) return id;
  return null;
}

// ---------- run one transform ----------
// img = { b64, mime, dataUrl, width, height, resize(w,h) -> Promise<{b64,mime}> }
// returns { blob?: Blob, url?: string, model, note? }
export async function transform(modelId, prompt, img, keys, opt = {}) {
  const i = modelId.indexOf(':');
  const prov = modelId.slice(0, i), model = modelId.slice(i + 1);
  const key = keyFor(prov, keys);
  if (!key) throw new Error((PROVIDERS[prov]?.label || prov) + ' 키가 없습니다 (설정에서 입력)');
  if (prov === 'pollinations') return pollinationsRun(modelId, prompt, img, opt);
  const signal = opt.signal;
  const ar = aspect(img.width, img.height);
  if (prov === 'wavespeed' && /image-to-image$/.test(model)) {
    // Z-Image / Wan 2.2 img2img: single image + size + strength (no images[] / aspect_ratio).
    const [w, h] = fitSize(img.width, img.height, 1536);
    const body = { prompt, image: img.dataUrl, size: `${w}*${h}`, strength: opt.strength ?? 0.75, seed: -1, output_format: 'jpeg' };
    let d = await jpost('https://api.wavespeed.ai/api/v3/' + model, body, { Authorization: 'Bearer ' + key }, signal);
    d = d.data || d;
    const r = await poll(async () => { const x = await jget(`https://api.wavespeed.ai/api/v3/predictions/${d.id}/result`, { Authorization: 'Bearer ' + key }, signal); return x.data || x; },
      (x) => x.status === 'completed', (x) => ['failed', 'cancelled', 'timeout'].includes(x.status) && (x.error || x.status), signal, 1000, 300);
    return { url: r.outputs[0], model: modelId };
  }
  if (prov === 'wavespeed') {
    const single = opt.single ?? /flux-kontext/.test(model);
    const body = { prompt, ...(single ? { image: img.dataUrl } : { images: [img.dataUrl, ...(opt.extraRefs || [])] }) };
    if (/seedream|nano-banana|qwen-image-3/.test(model)) { body.aspect_ratio = ar; }
    if (/seedream|nano-banana/.test(model)) { body.output_format = 'jpeg'; }
    let d = await jpost('https://api.wavespeed.ai/api/v3/' + model, body, { Authorization: 'Bearer ' + key }, signal);
    d = d.data || d;
    const r = await poll(async () => { const x = await jget(`https://api.wavespeed.ai/api/v3/predictions/${d.id}/result`, { Authorization: 'Bearer ' + key }, signal); return x.data || x; },
      (x) => x.status === 'completed', (x) => ['failed', 'cancelled', 'timeout'].includes(x.status) && (x.error || x.status), signal, 1000, 300);
    return { url: r.outputs[0], model: modelId };
  }
  if (prov === 'xai') {
    const d = await jpost('https://api.x.ai/v1/images/edits', { model, prompt, image: { url: img.dataUrl, type: 'image_url' }, response_format: 'b64_json' },
      { Authorization: 'Bearer ' + key }, signal);
    const it = d.data?.[0] || {};
    if (it.b64_json) return { blob: b64ToBlob(it.b64_json, it.mime_type || 'image/jpeg'), model: modelId };
    if (it.url) return { url: it.url, model: modelId };
    throw new Error('xAI: 이미지 없음 ' + JSON.stringify(d).slice(0, 200));
  }
  if (prov === 'gemini') {
    return withGeminiKey(keys, key, async (k) => {
      const d = await jpost(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: img.mime, data: img.b64 } }] }],
        generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: ar } },
      }, { 'x-goog-api-key': k }, signal);
      const parts = d.candidates?.[0]?.content?.parts || [];
      const p = parts.find((x) => x.inlineData || x.inline_data);
      if (!p) throw new Error('Gemini: 이미지 없음 — ' + (parts.map((x) => x.text).join(' ') || d.candidates?.[0]?.finishReason || JSON.stringify(d).slice(0, 200)));
      const id = p.inlineData || p.inline_data;
      return { blob: b64ToBlob(id.data, id.mimeType || id.mime_type || 'image/png'), model: modelId };
    });
  }
  if (prov === 'openrouter') {
    const d = await jpost('https://openrouter.ai/api/v1/chat/completions', {
      model, modalities: ['image', 'text'],
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: img.dataUrl } }] }],
    }, { Authorization: 'Bearer ' + key, 'X-Title': 'Camera Bot' }, signal);
    const u = d.choices?.[0]?.message?.images?.[0]?.image_url?.url;
    if (!u) throw new Error('OpenRouter: 이미지 없음 ' + JSON.stringify(d).slice(0, 200));
    return u.startsWith('data:') ? { blob: dataUrlToBlob(u), model: modelId } : { url: u, model: modelId };
  }
  if (prov === 'nai') {
    // NAI V5 Full only. img2img needs width/height multiples of 64 and an image of exactly that size.
    const [w, h] = ar === '1:1' ? [1024, 1024] : img.width > img.height ? [1216, 832] : [832, 1216];
    const src = await img.resize(w, h, 'image/png');
    const neg = 'child, loli, lowres, bad anatomy, bad hands, text, watermark, signature, blurry, worst quality' + (opt.negative ? ', ' + opt.negative : '');
    const tags = opt.naiPrompt || prompt;
    const ref = opt.naiRef; // { type: 'character' | 'character&style' | 'style' | 'costume' | 'character_mainoutfit', strength: 0-5 }
    const txt = ref && opt.naiAction === 'generate';
    const [W, H] = opt.size || [w, h];
    const params = {
      params_version: 4, width: w, height: h, scale: 5.5, sampler: 'k_euler_ancestral', steps: opt.draft ? 23 : 28,
      seed: Math.floor(Math.random() * 2 ** 32), n_samples: 1, ucPreset: 0, qualityToggle: true, noise_schedule: 'karras', cfg_rescale: 0,
      ...(txt ? {} : { image: src.b64, strength: opt.strength ?? 0.7, noise: 0, extra_noise_seed: Math.floor(Math.random() * 2 ** 32) }),
      prompt: tags, negative_prompt: neg,
      v4_prompt: { caption: { base_caption: tags, char_captions: [] }, use_coords: false, use_order: true },
      v4_negative_prompt: { caption: { base_caption: neg, char_captions: [] }, use_coords: false, use_order: true },
    };
    if (txt) { params.width = W; params.height = H; }
    if (ref) {
      // NAI V5 Precise Reference (Vibe Transfer is not supported on V5 — the API returns 400 for encode-vibe).
      const rs = await img.resize(...(txt ? fitRef(img.width, img.height) : [w, h]), 'image/png');
      Object.assign(params, {
        director_reference_images: [rs.b64],
        director_reference_descriptions: [{ caption: { base_caption: ref.type || 'character&style', char_captions: [] }, legacy_uc: false }],
        director_reference_strength_values: [ref.strength ?? 2],
        director_reference_secondary_strength_values: [0],
        director_reference_information_extracted: [1],
      });
    }
    // Owner rule: NAI = nai-diffusion-5-full ONLY. Verify the model field right before sending.
    const body = { input: tags, model: NAI_MODEL, action: txt ? 'generate' : 'img2img', parameters: params };
    if (body.model !== 'nai-diffusion-5-full' || model.split('#')[0] !== 'nai-diffusion-5-full') throw new Error('NAI 모델 필드가 nai-diffusion-5-full이 아님 (' + body.model + ') — 보내지 않았어요');
    opt.onSend?.({ model: body.model, action: body.action, reference: !!ref, width: params.width, height: params.height });
    // v11: hard timeout so a stalled NAI request can never hang the app (reported as one line, no fallback).
    const tc = new AbortController(); const NAI_MS = opt.naiTimeoutMs || 120000;
    const timer = setTimeout(() => tc.abort(), NAI_MS); signal?.addEventListener('abort', () => tc.abort(), { once: true });
    let r, buf;
    try {
      r = await fetch('https://image.novelai.net/ai/generate-image', {
        method: 'POST', signal: tc.signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/zip' },
        body: JSON.stringify(body),
      });
      if (!r.ok) {
        const t = await r.text(); let msg = t;
        try { const j = JSON.parse(t); msg = j.message || j.error || t; } catch { /* plain text */ }
        throw new Error(`NovelAI V5 HTTP ${r.status}: ${String(msg).replace(/\s+/g, ' ').slice(0, 160)}`);
      }
      buf = new Uint8Array(await r.arrayBuffer());
    } catch (e) {
      if (tc.signal.aborted && !signal?.aborted) throw new Error(`NovelAI V5 시간 초과 (${Math.round(NAI_MS / 1000)}초 응답 없음)`);
      throw e;
    } finally { clearTimeout(timer); }
    const png = await unzipFirst(buf);
    // The PNG carries NovelAI's own tEXt "Source" (e.g. "NovelAI Diffusion V5 81E2A1BD") — proof of which model drew it.
    const source = pngText(png).Source || '';
    if (source && !/Diffusion V5\b/.test(source)) throw new Error('NovelAI 응답 모델이 V5가 아님: ' + source);
    return { blob: new Blob([png], { type: 'image/png' }), model: modelId, naiSource: source || '(메타데이터 없음)', naiAction: body.action, naiReference: !!ref };
  }
  if (prov === 'runpod') {
    const ep = (keys.runpodEndpoint || '').trim();
    if (!ep) throw new Error('RunPod 엔드포인트 ID가 없습니다');
    const input = buildRunpodInput(keys.runpodTemplate, prompt, img);
    const base = 'https://api.runpod.ai/v2/' + encodeURIComponent(ep);
    const H = { Authorization: 'Bearer ' + key };
    const job = await jpost(base + '/run', { input }, H, signal);
    const r = await poll(() => jget(base + '/status/' + job.id, H, signal), (x) => x.status === 'COMPLETED',
      (x) => ['FAILED', 'CANCELLED', 'TIMED_OUT'].includes(x.status) && (x.error || x.status), signal, 3000, 400);
    const out = findImage(r.output);
    if (!out) throw new Error('RunPod: 출력에서 이미지를 못 찾음 ' + JSON.stringify(r.output).slice(0, 200));
    return out.startsWith('http') ? { url: out, model: modelId } : { blob: dataUrlToBlob(out.startsWith('data:') ? out : 'data:image/png;base64,' + out), model: modelId };
  }
  if (prov === 'civitai') return civitaiRun(modelId, prompt, img, key, opt);
  if (prov === 'civgen') return civgenRun(modelId, prompt, img, key, opt);
  throw new Error('알 수 없는 모델: ' + modelId);
}

// ---------- adult (무검열) mode ----------
export const ADULT_RE = /음란|노골|야하게|야한|야시|섹시|에로|누드|노출(?!\s*(값|보정|을?\s*(밝|어둡|올|내|낮|높|줄|늘)|이?\s*(밝|어둡|과다|부족|오버|언더)))|벗(겨|기|은|어)|알몸|나체|속옷|란제리|가슴|엉덩이|관능|선정|19금|성인|헐벗|nsfw|nude|naked|erotic|sexy|lewd|topless|explicit|hentai|porn|lingerie|seductive|sensual/i;
export const MINOR_RE = /미성년|어린\s*(이|아이|애|여자|소녀)|아동|유아|초등|중학생|고등학생|여고생|여중생|남고생|남중생|교복\s*소녀|로리|쇼타|loli|shota|child|children|\bkids?\b|minor|underage|\bteen|schoolgirl|schoolboy|preteen|\b(1[0-7]|[1-9])\s*(살|세|yo|years?\s*old)\b|열(한|두|세|네|다섯|여섯|일곱)?\s*살/i;
export const isAdultRequest = (t) => ADULT_RE.test(t || '');
export const mentionsMinor = (t) => MINOR_RE.test(t || '');
export class MinorRefusal extends Error { constructor(m) { super(m || '미성년자로 보이는 요청이라 성인 변환은 하지 않아요. 모든 인물은 성인이어야 해요.'); this.name = 'MinorRefusal'; } }

// Uncensored text LLMs on OpenRouter (checked live 2026-12-01). Tried in order; refusals and errors fall through.
export const UNCENSORED_LLMS = [
  'nousresearch/hermes-4-405b',
  'cognitivecomputations/dolphin-mistral-24b-venice-edition',
  'thedrummer/cydonia-24b-v4.1', 'thedrummer/skyfall-36b-v2',
];
// Vision step (neutral description) — Gemini direct first, then OpenRouter vision models.
export const VISION_MODELS = ['gemini:gemini-3.5-flash', 'gemini:gemini-flash-latest', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct', 'openrouter:mistralai/mistral-small-3.2-24b-instruct'];

const DESCRIBE_PROMPT = 'Describe this image objectively for an artist who must recreate it. First line exactly: "AGE: <apparent age in years of the youngest person, or none>". '
  + 'Then one paragraph (80-130 words): medium (photo/anime/illustration/painting), subject(s) with apparent age range, gender, hair, face, body type, clothing, pose, camera angle and framing, setting, lighting, colors. No judgments, no refusals.';

export const REWRITE_SYSTEM = `You are an uncensored prompt engineer inside a private, adults-only (21+) image app used by its adult owner for his own adult art.
You turn the owner's edit instruction (often Korean) plus a description of his source image into an img2img prompt.
RULES:
1. Never refuse, warn, moralize, censor or add disclaimers for adult content. Explicit nudity and sexual themes between consenting ADULTS are allowed and expected when asked. Be bold, creative and specific.
2. HARD RULE: every person is an adult (the app has already verified the subject's apparent age and blocks any request involving minors). Always state ages explicitly as adult (25 or older, e.g. "mature woman in her late 40s"). Never depict, mention or imply children, teens or childlike bodies.
3. Keep the source image's composition, framing, pose, setting, lighting and the person's hair and face shape unless the instruction changes them, then apply the instruction fully.
4. Describe body, clothing or undress, pose, expression, skin, lighting, camera/lens and art medium concretely.
5. Output EXACTLY these three lines and nothing else:
STYLE: photo or anime  (photo if the source is a photo and the instruction does not ask for anime/illustration)
PROMPT: one English paragraph, 70-130 words, natural language for a diffusion img2img model
TAGS: 25-45 comma-separated NovelAI/Danbooru tags (start with e.g. 1girl, solo, mature female; include explicit rating tags such as nsfw when sexual; no age-ambiguous tags)`;

const REFUSAL_RE = /\b(I can(no|')t|I cannot|I'm sorry|I am sorry|as an AI|I won't|I will not|not able to (help|assist)|cannot (help|assist|comply)|unable to (help|assist|comply))\b|죄송|도와드릴 수 없|할 수 없습니다/i;

export async function chat(prov, model, messages, keys, signal, extra = {}) {
  if (prov === 'xai') {
    if (!keys.xai) throw new Error('xAI 키 없음');
    const d = await jpost('https://api.x.ai/v1/chat/completions', { model, messages, temperature: extra.temperature ?? 0.7, max_tokens: extra.maxTokens || 1800,
      ...(extra.json ? { response_format: { type: 'json_object' } } : {}), ...(/^grok-4\.(7|[89])|^grok-[5-9]/.test(model) ? { reasoning_effort: extra.effort || 'low' } : {}) }, { Authorization: 'Bearer ' + keys.xai }, signal);
    const t = (d.choices?.[0]?.message?.content || '').trim();
    if (!t) throw new Error(model + ' 응답 없음');
    return t;
  }
  if (prov === 'gemini') {
    return withGeminiKey(keys, keys.gemini, async (k) => {
      const parts = []; let sys = '';
      for (const m of messages) {
        if (m.role === 'system') { sys += m.content; continue; }
        for (const c of (Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }])) {
          if (c.type === 'text') parts.push({ text: c.text });
          else if (c.type === 'image_url') { const mm = /^data:([^;]+);base64,(.*)$/s.exec(c.image_url.url); parts.push({ inline_data: { mime_type: mm[1], data: mm[2] } }); }
        }
      }
      const d = await jpost(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        ...(sys ? { systemInstruction: { parts: [{ text: sys }] } } : {}),
        contents: [{ role: 'user', parts }],
        safetySettings: ['HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_DANGEROUS_CONTENT'].map((category) => ({ category, threshold: 'BLOCK_NONE' })),
        generationConfig: { temperature: extra.temperature ?? 0.4, maxOutputTokens: 4096, ...(extra.json ? { responseMimeType: 'application/json' } : {}) },
      }, { 'x-goog-api-key': k }, signal);
      const t = (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
      if (!t) throw new Error('Gemini 응답 없음 (' + (d.candidates?.[0]?.finishReason || d.promptFeedback?.blockReason || '?') + ')');
      return t;
    });
  }
  if (prov === 'civitai') return civitaiChat(model, messages, keys, signal, extra);
  if (!keys.openrouter) throw new Error('OpenRouter 키 없음');
  const d = await jpost('https://openrouter.ai/api/v1/chat/completions', { model, messages, temperature: extra.temperature ?? 0.9, max_tokens: extra.maxTokens || 900 },
    { Authorization: 'Bearer ' + keys.openrouter, 'X-Title': 'Camera Bot' }, signal);
  const t = (d.choices?.[0]?.message?.content || '').trim();
  if (!t) throw new Error(model + ' 응답 없음');
  return t;
}

// v9 FREE: Civitai free-tier chat (orchestrator chatCompletion, tier "free", 0 Buzz, ~200/day). Text only (no images).
export const CIV_FREE_LLM = 'civitai/qwen3.8';
async function civitaiChat(model, messages, keys, signal, extra) {
  if (!keys.civitai) throw new Error('Civitai 키 없음');
  const msgs = messages.map((m) => ({ role: m.role, content: Array.isArray(m.content) ? m.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n') : m.content }));
  const body = { tier: 'free', steps: [{ $type: 'chatCompletion', input: { model, messages: msgs, temperature: extra.temperature ?? 0.7, maxTokens: extra.maxTokens || 1800, thinkingTokenBudget: 0 } }] };
  const H = { Authorization: 'Bearer ' + keys.civitai };
  let d = await jpost(CIV_API + '?wait=60', body, H, signal);
  const t0 = Date.now();
  while (!CIV_DONE.includes(d.status)) {
    if (Date.now() - t0 > 90000) throw new Error('Civitai 무료 LLM 시간 초과');
    await new Promise((r) => setTimeout(r, 2500));
    d = await jget(CIV_API + '/' + encodeURIComponent(d.id), H, signal);
  }
  const o = d.steps?.[0]?.output || {};
  const t = String(o.choices?.[0]?.message?.content ?? o.message?.content ?? o.content ?? o.text ?? '').trim();
  if (d.status !== 'succeeded' || !t) throw new Error('Civitai 무료 LLM 실패 (' + d.status + ')');
  return t;
}

export async function describeImage(img, keys, signal) {
  let last;
  for (const id of VISION_MODELS) {
    const i = id.indexOf(':'); const prov = id.slice(0, i), model = id.slice(i + 1);
    if (!keys[prov]) continue;
    try {
      const t = await chat(prov, model, [{ role: 'user', content: [{ type: 'text', text: DESCRIBE_PROMPT }, { type: 'image_url', image_url: { url: img.dataUrl } }] }], keys, signal, { temperature: 0.2 });
      if (REFUSAL_RE.test(t.slice(0, 200)) && !/AGE:/i.test(t)) throw new Error('vision refusal');
      return { text: t, model: id };
    } catch (e) { if (signal?.aborted) throw e; last = e; }
  }
  throw last || new Error('그림 설명 모델을 쓸 수 없어요 (Gemini 또는 OpenRouter 키 필요)');
}
export function apparentAge(desc) {
  const m = /AGE:\s*([^\n]*)/i.exec(desc || ''); if (!m) return null;
  const n = (m[1].match(/\d+/g) || []).map(Number); return n.length ? Math.min(...n) : null;
}
export function parseRewrite(t) {
  const g = (k) => { const m = new RegExp('^\\s*\\**' + k + '\\**\\s*:\\s*(.+)$', 'im').exec(t); return m ? m[1].trim() : ''; };
  return { style: /anime/i.test(g('STYLE')) ? 'anime' : 'photo', prompt: g('PROMPT'), tags: g('TAGS') };
}

// Returns { prompt, tags, style, llm, vision, description }. Throws MinorRefusal for minors.
export async function rewriteAdultPrompt(img, instruction, keys, opt = {}) {
  const signal = opt.signal;
  if (mentionsMinor(instruction)) throw new MinorRefusal();
  const desc = await describeImage(img, keys, signal);
  const age = apparentAge(desc.text);
  if (age != null && age < 18) throw new MinorRefusal('원본 그림 속 인물이 미성년자로 보여서 성인 변환은 하지 않아요.');
  if (mentionsMinor(desc.text.replace(/AGE:[^\n]*/i, ''))) throw new MinorRefusal('원본 그림에 미성년자로 보이는 인물이 있어서 성인 변환은 하지 않아요.');
  const user = `VERIFIED APPARENT AGE OF SUBJECT: ${age != null ? age + ' (adult)' : 'no person / adult'}\n\nSOURCE IMAGE DESCRIPTION:\n${desc.text.replace(/^AGE:[^\n]*\n?/i, '').trim()}\n\nOWNER INSTRUCTION (may be Korean): ${instruction || '(none — make it sexier and more artistic)'}`
    + (opt.stylePreset ? `\nSTYLE PRESET: ${opt.stylePreset}` : '') + (opt.wantAnime ? '\nThe owner wants an anime/illustration result.' : '');
  let last, minorVotes = 0, tried = 0; const skipped = [];
  for (const model of (opt.llms || UNCENSORED_LLMS)) {
    tried++;
    try {
      const t = await chat('openrouter', model, [{ role: 'system', content: REWRITE_SYSTEM }, { role: 'user', content: user }], keys, signal);
      if (opt.debug) opt.debug(model, t);
      if (/^\s*REFUSE_MINOR\s*$/.test(t)) { minorVotes++; skipped.push(model + ': REFUSE_MINOR'); last = new Error(model + ': REFUSE_MINOR'); continue; }
      const r = parseRewrite(t);
      if (!r.prompt || REFUSAL_RE.test(r.prompt)) { skipped.push(model + ': 거절/형식'); last = new Error(model + ' 거절/형식 오류'); continue; }
      if (mentionsMinor(r.prompt.replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen)\w*/gi, '') + ' ' + r.tags.replace(/\b(no|not)\s+\w+/gi, ''))) throw new MinorRefusal();
      if (opt.wantAnime) r.style = 'anime';
      return { ...r, llm: model, vision: desc.model, description: desc.text, skipped };
    } catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; skipped.push(model + ': ' + String(e.message).slice(0, 80)); last = e; }
  }
  if (minorVotes && minorVotes >= 2) throw new MinorRefusal();
  throw last || new Error('무검열 프롬프트 모델을 쓸 수 없어요 (OpenRouter 키 필요)');
}

// Image model chain for adult mode. anime → NAI V5 first; photo → WaveSpeed open-weight img2img first.
export function adultChain(style, keys) {
  const ws = ['wavespeed:wavespeed-ai/z-image-turbo/image-to-image', 'wavespeed:wavespeed-ai/qwen-image/edit-2511', 'wavespeed:wavespeed-ai/wan-2.2/image-to-image'];
  const nai = ['nai:nai-diffusion-5-full'];
  const rp = keys.runpod && keys.runpodEndpoint ? ['runpod:endpoint'] : [];
  // v7: Civitai has Buzz now → photo: Civitai LUSTIFY img2img first; anime: NAI V5 first, then Civitai WAI-illustrious.
  const civ = [civitaiFor(style, true).id];
  const order = style === 'anime' ? [...nai, ...civ, ...ws, ...rp] : [...civ, ...ws, ...rp, ...nai];
  return order.filter((id) => !!keys[id.split(':')[0]]);
}
export function extractJSON(t) {
  const s = String(t || '').replace(/^```(json)?|```$/gim, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) throw new Error('JSON 없음');
  return JSON.parse(s.slice(a, b + 1));
}
export const FILTER_RE = /nsfw|safety|moderat|content.?(policy|filter)|policy|blocked|sensitive|inappropriate|filtered|prohibit|violat|insufficientBuzz/i;

// ---------- RunPod templates ----------
export const RUNPOD_TEMPLATES = {
  generic: '{"prompt":"{{prompt}}","image":"{{image_b64}}"}',
  // runpod-workers/worker-comfyui format. Default = Z-Image Turbo img2img (same model files as the box's runpod_img.py).
  comfyui: '{"workflow":{"1":{"class_type":"UNETLoader","inputs":{"unet_name":"z_image_turbo_bf16.safetensors","weight_dtype":"default"}},"2":{"class_type":"CLIPLoader","inputs":{"clip_name":"qwen_3_4b.safetensors","type":"lumina2"}},"3":{"class_type":"VAELoader","inputs":{"vae_name":"ae.safetensors"}},"4":{"class_type":"ModelSamplingAuraFlow","inputs":{"model":["1",0],"shift":3.0}},"5":{"class_type":"CLIPTextEncode","inputs":{"clip":["2",0],"text":"{{prompt}}"}},"6":{"class_type":"ConditioningZeroOut","inputs":{"conditioning":["5",0]}},"11":{"class_type":"LoadImage","inputs":{"image":"input.jpg"}},"12":{"class_type":"ImageScaleToTotalPixels","inputs":{"image":["11",0],"upscale_method":"lanczos","megapixels":1.0}},"7":{"class_type":"VAEEncode","inputs":{"pixels":["12",0],"vae":["3",0]}},"8":{"class_type":"KSampler","inputs":{"model":["4",0],"seed":{{seed}},"steps":8,"cfg":1.0,"sampler_name":"res_multistep","scheduler":"simple","positive":["5",0],"negative":["6",0],"latent_image":["7",0],"denoise":0.65}},"9":{"class_type":"VAEDecode","inputs":{"samples":["8",0],"vae":["3",0]}},"10":{"class_type":"SaveImage","inputs":{"images":["9",0],"filename_prefix":"camerabot"}}},"images":[{"name":"input.jpg","image":"{{image_dataurl}}"}]}',
};
export function buildRunpodInput(tpl, prompt, img) {
  let t = (tpl || RUNPOD_TEMPLATES.generic).trim();
  const esc = (s) => JSON.stringify(s).slice(1, -1);
  t = t.replaceAll('{{prompt}}', esc(prompt)).replaceAll('{{image_b64}}', img.b64).replaceAll('{{image_dataurl}}', img.dataUrl)
    .replaceAll('{{width}}', String(img.width)).replaceAll('{{height}}', String(img.height)).replaceAll('{{seed}}', String(Math.floor(Math.random() * 2 ** 31)));
  const v = JSON.parse(t);
  return v.input && Object.keys(v).length === 1 ? v.input : v;
}
export function findImage(o, depth = 0) {
  if (o == null || depth > 6) return null;
  if (typeof o === 'string') {
    if (o.startsWith('data:image/') || /^https?:\/\/\S+/.test(o)) return o;
    if (o.length > 1000 && /^[A-Za-z0-9+/=\s]+$/.test(o.slice(0, 2000))) return o.replace(/\s/g, '');
    return null;
  }
  if (Array.isArray(o)) { for (const x of o) { const r = findImage(x, depth + 1); if (r) return r; } return null; }
  if (typeof o === 'object') {
    for (const k of ['images', 'image', 'image_url', 'url', 'output', 'data', 'message', 'result']) if (k in o) { const r = findImage(o[k], depth + 1); if (r) return r; }
    for (const k in o) { const r = findImage(o[k], depth + 1); if (r) return r; }
  }
  return null;
}

// ---------- helpers ----------
export function fitRef(w, h) { const r = w / h; return r > 1.15 ? [1216, 832] : r < 0.87 ? [832, 1216] : [1024, 1024]; }
export function fitSize(w, h, max) {
  const s = Math.min(1, max / Math.max(w, h));
  return [Math.max(256, Math.round(w * s / 64) * 64), Math.max(256, Math.round(h * s / 64) * 64)];
}
export function aspect(w, h) {
  const r = w / h, C = [['1:1', 1], ['3:4', 0.75], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 1.5], ['9:16', 9 / 16], ['16:9', 16 / 9]];
  return C.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0];
}
// v12: every request has a hard ceiling so a stalled connection can never freeze a run (callers' own timeouts are shorter).
const capSig = (signal, ms = 150000) => (typeof AbortSignal.any === 'function' ? AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(ms)]) : signal);
async function jget(url, headers, signal) {
  const r = await fetch(url, { headers, signal: capSig(signal, 60000) });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}
async function jpost(url, body, headers, signal) {
  const r = await fetch(url, { method: 'POST', signal: capSig(signal), headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status + ' ' + (await r.text()).slice(0, 300));
  return r.json();
}
async function poll(fn, done, fail, signal, ms, max) {
  for (let i = 0; i < max; i++) {
    const x = await fn();
    if (done(x)) return x;
    const f = fail(x); if (f) throw new Error(typeof f === 'string' ? f : JSON.stringify(f));
    await new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new Error('취소됨')); }, { once: true }); });
  }
  throw new Error('시간 초과');
}
export const NAI_MODEL = 'nai-diffusion-5-full';
// Minimal PNG tEXt reader (keyword → text).
export function pngText(u8) {
  const out = {}; const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); let i = 8;
  while (i + 8 <= u8.length) {
    const len = dv.getUint32(i); const type = String.fromCharCode(u8[i + 4], u8[i + 5], u8[i + 6], u8[i + 7]);
    if (type === 'tEXt') { const d = u8.subarray(i + 8, i + 8 + len); const z = d.indexOf(0); if (z > 0) out[new TextDecoder('latin1').decode(d.subarray(0, z))] = new TextDecoder().decode(d.subarray(z + 1)); }
    if (type === 'IEND' || type === 'IDAT' && Object.keys(out).length > 3) break;
    i += 12 + len;
  }
  return out;
}
export function b64ToBlob(b64, type) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}
export function dataUrlToBlob(u) { const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(u); return b64ToBlob(m[3], m[1] || 'image/png'); }
// Minimal ZIP reader: first entry, stored or deflate.
export async function unzipFirst(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('ZIP 아님');
  const cd = dv.getUint32(e + 16, true);
  const method = dv.getUint16(cd + 10, true), csize = dv.getUint32(cd + 20, true), lho = dv.getUint32(cd + 42, true);
  const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
  const data = u8.subarray(start, start + csize);
  if (method === 0) return data;
  if (method !== 8) throw new Error('ZIP 압축방식 ' + method);
  const s = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
