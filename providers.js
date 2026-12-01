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
};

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
];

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
  const key = keys[prov];
  if (!key) throw new Error(PROVIDERS[prov]?.label + ' 키가 없습니다 (설정에서 입력)');
  const signal = opt.signal;
  const ar = aspect(img.width, img.height);
  if (prov === 'wavespeed') {
    const single = opt.single ?? /flux-kontext/.test(model);
    const body = { prompt, ...(single ? { image: img.dataUrl } : { images: [img.dataUrl] }) };
    if (/seedream|nano-banana|qwen/.test(model)) { body.aspect_ratio = ar; }
    if (/seedream|nano-banana/.test(model)) { body.output_format = 'jpeg'; }
    let d = await jpost('https://api.wavespeed.ai/api/v3/' + model, body, { Authorization: 'Bearer ' + key }, signal);
    d = d.data || d;
    const r = await poll(async () => { const x = await jget(`https://api.wavespeed.ai/api/v3/predictions/${d.id}/result`, { Authorization: 'Bearer ' + key }, signal); return x.data || x; },
      (x) => x.status === 'completed', (x) => ['failed', 'cancelled', 'timeout'].includes(x.status) && (x.error || x.status), signal, 2000, 240);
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
    const neg = 'lowres, bad anatomy, bad hands, text, watermark, signature, blurry, worst quality';
    const tags = opt.naiPrompt || prompt;
    const params = {
      params_version: 4, width: w, height: h, scale: 5.5, sampler: 'k_euler_ancestral', steps: 28,
      seed: Math.floor(Math.random() * 2 ** 32), n_samples: 1, ucPreset: 0, qualityToggle: true, noise_schedule: 'karras', cfg_rescale: 0,
      image: src.b64, strength: opt.strength ?? 0.7, noise: 0, extra_noise_seed: Math.floor(Math.random() * 2 ** 32),
      prompt: tags, negative_prompt: neg,
      v4_prompt: { caption: { base_caption: tags, char_captions: [] }, use_coords: false, use_order: true },
      v4_negative_prompt: { caption: { base_caption: neg, char_captions: [] }, use_coords: false, use_order: true },
    };
    const r = await fetch('https://image.novelai.net/ai/generate-image', {
      method: 'POST', signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/zip' },
      body: JSON.stringify({ input: tags, model: 'nai-diffusion-5-full', action: 'img2img', parameters: params }),
    });
    if (!r.ok) throw new Error('NovelAI HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
    const png = await unzipFirst(new Uint8Array(await r.arrayBuffer()));
    return { blob: new Blob([png], { type: 'image/png' }), model: modelId };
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
  throw new Error('알 수 없는 모델: ' + modelId);
}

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
export function aspect(w, h) {
  const r = w / h, C = [['1:1', 1], ['3:4', 0.75], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 1.5], ['9:16', 9 / 16], ['16:9', 16 / 9]];
  return C.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0];
}
async function jget(url, headers, signal) {
  const r = await fetch(url, { headers, signal });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
  return r.json();
}
async function jpost(url, body, headers, signal) {
  const r = await fetch(url, { method: 'POST', signal, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });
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
