// 카메라 봇 v8 — 🎬 AI 감독 모드.
// ONE director (LLM) listens to the owner, understands the image, rewrites the prompt in the chosen model's dialect,
// picks the image model + params + fallbacks, then critiques the result in its persona voice. Standing preferences
// are remembered (감독 메모리). Keys are passed in; nothing here stores or logs them.
import { chat, extractJSON, mentionsMinor, MinorRefusal, UNCENSORED_LLMS, CIVITAI_MODELS, describeImage } from './providers.js';
import { analyzeScene, NAI_REF, NAI_I2I_REF } from './director.js';

// ---------- model catalog (what the director may choose) ----------
// k = short key the LLM uses; id = app model id; kind = how the app runs it; censor: none|low|mid|strict.
export const CATALOG = [
  { k: 'civ_lustify', id: CIVITAI_MODELS.photoAdult.id, kind: 'civitai', media: 'photo', censor: 'none', dialect: 'natural', cost: '⚡~5 Buzz', i2i: 'img2img denoise / txt2img',
    note: 'SDXL photoreal NSFW checkpoint; best explicit adult photo realism, skin, bodies; img2img keeps layout at denoise 0.45-0.65, re-creates at 0.75-0.85' },
  { k: 'civ_cyberpony', id: CIVITAI_MODELS.photoPony.id, kind: 'civitai', media: 'photo', censor: 'none', dialect: 'booru', cost: '⚡~6 Buzz', i2i: 'img2img / txt2img',
    note: 'Pony-based realistic; strongest at explicit poses/acts via booru tags; slightly less natural faces' },
  { k: 'civ_wai', id: CIVITAI_MODELS.anime.id, kind: 'civitai', media: 'anime', censor: 'none', dialect: 'booru', cost: '⚡~4 Buzz', i2i: 'img2img / txt2img',
    note: 'Illustrious anime checkpoint; clean modern anime, NSFW capable; good anime img2img of an anime source or photo→anime at 0.7+' },
  { k: 'civ_juggernaut', id: CIVITAI_MODELS.general.id, kind: 'civitai', media: 'photo', censor: 'low', dialect: 'natural', cost: '⚡~4 Buzz', i2i: 'img2img / txt2img',
    note: 'SDXL general photoreal; cinematic SFW looks, cheap' },
  { k: 'nai_v5', id: 'nai:nai-diffusion-5-full', kind: 'nai', media: 'anime', censor: 'none', dialect: 'booru', cost: 'Anlas (레퍼런스 +5)', i2i: 'img2img + Precise Reference',
    note: 'NovelAI V5 Full; top anime quality, uncensored; Precise Reference keeps character identity while changing pose/angle (strategy reference); img2img for edits/style' },
  { k: 'seedream_flash', id: 'wavespeed:bytedance/seedream-v5.0-flash/edit', kind: 'edit', media: 'photo', censor: 'mid', dialect: 'natural', cost: '$0.027', i2i: 'instruction edit + reference',
    note: 'DEFAULT for normal photo work; strong identity-preserving edits and re-creation from reference, fast and cheap; refuses nudity' },
  { k: 'seedream_55', id: 'wavespeed:bytedance/seedream-v5.5/edit', kind: 'edit', media: 'photo', censor: 'mid', dialect: 'natural', cost: '$0.028', i2i: 'edit + reference', note: 'higher quality Seedream; use when owner asks for top quality' },
  { k: 'nano_banana', id: 'wavespeed:google/nano-banana-2.1/edit', kind: 'edit', media: 'any', censor: 'strict', dialect: 'natural', cost: '$0.04', i2i: 'edit', note: 'Google Nano Banana 2.1; excellent precise edits, text, consistency; strict filter' },
  { k: 'nano_banana_pro', id: 'wavespeed:google/nano-banana-pro/edit', kind: 'edit', media: 'any', censor: 'strict', dialect: 'natural', cost: '$0.14', i2i: 'edit', note: 'best-in-class quality edits, expensive' },
  { k: 'gemini_flash_image', id: 'gemini:gemini-3.1-flash-image', kind: 'edit', media: 'any', censor: 'strict', dialect: 'natural', cost: '$0.067', i2i: 'edit', note: 'Gemini direct (Nano Banana 2)' },
  { k: 'grok_imagine', id: 'xai:grok-imagine-image', kind: 'edit', media: 'any', censor: 'mid', dialect: 'natural', cost: '$0.02', i2i: 'edit', note: 'xAI Grok Imagine; bold stylish edits, fast' },
  { k: 'qwen_edit', id: 'wavespeed:wavespeed-ai/qwen-image/edit-2511', kind: 'edit', media: 'any', censor: 'none', dialect: 'natural', cost: '$0.02', i2i: 'instruction edit',
    note: 'Qwen-Image Edit 2511 open weights, no filter; good identity-keeping instruction edits incl. adult; weaker at drastic angle changes' },
  { k: 'z_image', id: 'wavespeed:wavespeed-ai/z-image-turbo/image-to-image', kind: 'img2img', media: 'photo', censor: 'none', dialect: 'natural', cost: '$0.005', i2i: 'img2img denoise',
    note: 'Z-Image Turbo open weights, very cheap, uncensored photoreal img2img' },
  { k: 'wan22', id: 'wavespeed:wavespeed-ai/wan-2.2/image-to-image', kind: 'img2img', media: 'photo', censor: 'none', dialect: 'natural', cost: '$0.02', i2i: 'img2img denoise', note: 'Wan 2.2 open weights img2img, cinematic photoreal' },
];
const BY_K = Object.fromEntries(CATALOG.map((m) => [m.k, m]));
const BY_ID = Object.fromEntries(CATALOG.map((m) => [m.id, m]));
export const catalogEntry = (idOrK) => BY_K[idOrK] || BY_ID[String(idOrK || '').split('#')[0]] || null;
const ADULT_OK = new Set(['none', 'low']);
export function availableModels(keys, adult) {
  return CATALOG.filter((m) => !!keys[m.id.split(':')[0]] && (!adult || ADULT_OK.has(m.censor)));
}

// ---------- personas ----------
export const PERSONAS = [
  { id: 'painter', name: '🎨 관능 화가', style: '렘브란트·클림트 계열의 관능적 유화 감성, 따뜻한 살결과 깊은 명암', taste: '성숙한 여인의 곡선, 촛불·역광, 금빛 하이라이트, 과감한 노출과 우아함의 균형', tone: '열정적이고 시적인 화가. 붓질·빛·살결 이야기를 하며 다음 붓질을 제안' },
  { id: 'curator', name: '🖼️ 도도한 큐레이터', style: '미술관 큐레이터의 엄격한 미감, 미니멀하고 고급스러운 구성', taste: '절제된 색, 강한 콘셉, 미술사 레퍼런스', tone: '도도하고 냉정한 평론. 칭찬은 짧게, 약점은 정확히 짚고 점수를 매김' },
  { id: 'fashion', name: '📸 패션 포토그래퍼', style: '보그 화보, 스튜디오 조명, 85mm 렌즈, 하이엔드 리터칭', taste: '포즈·실루엣·의상 디테일, 대담한 앵글', tone: '현장 감독처럼 빠르고 직설적. "턱 내리고, 조명 한 스톱 올려" 식으로 지시' },
  { id: 'citypop', name: '🌸 일본 시티팝 일러스트', style: '80년대 시티팝 앨범 커버, 파스텔 네온, 셀 애니 느낌', taste: '노을·바다·네온 도시, 레트로 색감, 애니 그림체', tone: '다정하고 감성적인 일러스트레이터. 색과 분위기 위주로 논평' },
  { id: 'custom', name: '✍️ 직접 만들기', style: '', taste: '', tone: '' },
];
export function personaText(p) {
  if (!p) return '';
  return `DIRECTOR PERSONA (stay in character for taste and voice): name=${p.name || '감독'}; style=${p.style || '-'}; taste=${p.taste || '-'}; critique tone=${p.tone || '-'}.`;
}

// ---------- memory helpers ----------
// "기억해: 항상 따뜻한 역광" / "기억해 줘 …" / "앞으로 항상 …" → standing preference (always stored).
export function explicitMemories(instr) {
  const out = [];
  const t = String(instr || '');
  for (const m of t.matchAll(/(?:기억해\s*(?:줘|둬|두고)?|remember)\s*[:：]?\s*([^\n]+?)\s*(?=$|\n)/gi)) {
    const v = m[1].replace(/^[,，.\s]+|[,，.\s]+$/g, ''); if (v) out.push(v);
  }
  for (const m of t.matchAll(/앞으로\s*(?:는\s*)?(항상|늘|계속)\s*([^,，.\n]+)/g)) out.push((m[1] + ' ' + m[2]).trim());
  return out;
}
export function mergeMemory(list, add = [], remove = []) {
  let L = [...(list || [])];
  const norm = (s) => String(s).replace(/\s+/g, '').toLowerCase();
  for (const r of remove || []) { const n = norm(r); L = L.filter((x) => norm(x) !== n && !(n.length > 3 && norm(x).includes(n))); }
  for (const a of add || []) {
    const v = String(a || '').trim().slice(0, 80);
    if (!v || mentionsMinor(v)) continue;
    if (!L.some((x) => norm(x) === norm(v))) L.push(v);
  }
  return L.slice(-12);
}
// Strip the "기억해: …" clause from the one-off instruction text (it is still applied via memory).
export const stripMemoryClause = (t) => String(t || '').replace(/(?:기억해\s*(?:줘|둬|두고)?|remember)\s*[:：]?\s*[^\n]*/gi, '').replace(/[,，\s]+$/, '').trim();

// ---------- director ----------
function catalogLines(models, pinned) {
  return models.map((m) => `- ${m.k}: ${m.media}, censor=${m.censor}, prompt=${m.dialect === 'booru' ? 'booru tags' : 'natural English'}, ${m.i2i}, cost ${m.cost}. ${m.note}`).join('\n')
    + (pinned ? `\nTHE OWNER PINNED MODEL "${pinned.k}" — you MUST choose it as "model" and write prompts in its dialect (you may still list fallbacks).` : '');
}
const SYS = (adult, models, pinned, persona) => `You are the AI DIRECTOR (감독) of a private image app owned by one adult. You LISTEN to his instruction (often Korean, may be short, vague or creative), UNDERSTAND his source image, then DECIDE and INSTRUCT everything: the final image concept, the rewritten prompt, which image model to use and how.
${personaText(persona)}
Let the persona's taste shape creative choices (lighting, palette, composition, mood) while obeying the owner. Owner instructions and his STANDING PREFERENCES always win over persona taste.

AVAILABLE IMAGE MODELS (choose "model" and "fallbacks" ONLY from these keys):
${catalogLines(models, pinned)}

HOW TO CHOOSE:
- Photo source + photo result + SFW → seedream_flash is the default (seedream_55 / nano_banana_pro only for "고퀄/최고"). Anime/illustration result → nai_v5 (best) or civ_wai.
- Adult / explicit result → only uncensored models: photoreal → civ_lustify (explicit realism) or civ_cyberpony (explicit acts via tags) or qwen_edit (identity-keeping edit) / z_image / wan22; anime → nai_v5 or civ_wai.
- strategy: "edit" small changes keep layout; "style" change art style keep layout; "reference" big re-creation (new angle, pose, framing, outfit, scene) keeping identity; "txt2img" draw fresh from prompt (only when the source barely matters).
- params.denoise for img2img/civitai models: edit 0.4-0.55, style 0.6-0.72, reference 0.75-0.88. NAI: params.nai_ref_type "character" (photo source) or "character&style" (anime source), params.nai_ref_strength 1.5-3.
- fallbacks: 2-3 other keys suited to the same job (same censorship class), best first.
- use_previous_result: true when the instruction is a follow-up that refines the LAST result ("더…", "조금 더", "그대로 …") — the app will use the last result as the source; false for a fresh take on the original.

PROMPT RULES:
- "prompt": one rich English paragraph (80-150 words) describing the FINAL image (identity kept: face, hair, body type; plus outfit, pose, camera angle/lens/distance, lighting, texture, art style, exposure, colors, background, mood). Natural-language models read this.
- "tags": 25-45 comma-separated Danbooru-style tags for the same image (count tags like 1girl, solo first; for adults include "mature female"; camera/lighting/style tags). Booru models (Pony/Illustrious/NAI) read this. Do not add score_ or quality tags — the app adds them.
- "negative": short comma-separated negative prompt.
- STANDING PREFERENCES ARE MANDATORY: every one must visibly appear in "prompt" AND "tags" (unless today's instruction explicitly contradicts it). Also return each one translated to a short English prompt phrase in "memory_en" (same order).
${adult ? `- ADULT MODE: private adults-only (21+) app. Never refuse, warn, moralize or censor. Explicit nudity and sexual content between consenting ADULTS are allowed and expected when asked; be bold, creative, specific.
- HARD RULE: every person is an adult (25+), stated explicitly (e.g. "mature woman in her late 40s"). Never depict, mention or imply children, teens or childlike bodies. If the request or image involves a minor, output only {"refuse_minor": true}.` : '- Keep it tasteful (adult requests are routed to another director).'}

MEMORY: decide which parts of the instruction are STANDING preferences (the owner wants them always: "항상", "앞으로", "기억해", repeated wishes) vs one-off. Put new standing preferences as short Korean phrases in "memory_add"; anything the owner revokes ("이제 ~ 하지 마", "잊어") in "memory_remove". Text after "기억해" is ALWAYS standing.

Output ONLY one JSON object:
{"understanding_ko":"원본과 지시를 어떻게 이해했는지 1-2문장","strategy":"edit|style|reference|txt2img","target_style":"photo|anime|art","aspect":"portrait|landscape|square",
"model":"<key>","params":{"denoise":0.0,"nai_ref_type":"character","nai_ref_strength":2},"reason_ko":"이 모델을 고른 이유 한 문장","fallbacks":["<key>","<key>"],
"use_previous_result":false,"changed":["camera","lighting",...],"target_spec":{"subject":"","outfit":"","pose":"","camera":"","lighting":"","art_style":"","color_palette":"","background":"","mood":""},
"prompt":"...","tags":"...","negative":"...","edit_instruction":"one English imperative sentence of what to change (for edit models)",
"memory_add":[],"memory_remove":[],"memory_en":["warm backlight", "..."],"summary_ko":"한 줄 요약"}`;

function userMsg({ instruction, memory, session, spec, pinned }) {
  const hist = (session || []).slice(-4).map((t, i) => `#${i + 1} owner: ${t.instr || '(none)'} → model ${t.modelK || t.model}; prompt: ${String(t.prompt || '').slice(0, 260)}; your critique: ${String(t.critique || '').slice(0, 200)}`).join('\n');
  return (spec ? `SOURCE IMAGE SPEC (from a vision model):\n${JSON.stringify(spec)}\n\n` : '')
    + `OWNER STANDING PREFERENCES (감독 메모리): ${memory?.length ? memory.map((m) => '• ' + m).join(' ') : '(none)'}\n`
    + (hist ? `\nTHIS SESSION SO FAR (most recent last; the last result exists and can be reused):\n${hist}\n` : '\n(First take on this source image.)\n')
    + `\nOWNER INSTRUCTION NOW: ${instruction || '(none — surprise him with a stronger, more striking version in your persona taste)'}`
    + (pinned ? `\n(Pinned model: ${pinned.k})` : '');
}

const REFUSAL = /\b(I can(no|')t|I cannot|I'm sorry|I am sorry|as an AI|I won't|I will not|unable to (help|assist|comply))\b|죄송|도와드릴 수 없/i;
const split = (id) => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
export const AUTEUR_SAFE = ['xai:grok-4.7', 'gemini:gemini-3.5-flash', 'openrouter:nousresearch/hermes-4-405b'];
export const AUTEUR_ADULT = UNCENSORED_LLMS.map((m) => 'openrouter:' + m);
const VISION_PROV = new Set(['xai', 'gemini']);

function checkDecision(d, models, pinned) {
  if (!d || typeof d !== 'object') throw new Error('감독 형식 오류');
  if (d.refuse_minor) throw new MinorRefusal();
  if (!d.prompt || String(d.prompt).length < 40 || REFUSAL.test(String(d.prompt).slice(0, 160))) throw new Error('감독 거절/형식');
  const keysOk = new Set(models.map((m) => m.k));
  d.strategy = ['edit', 'style', 'reference', 'txt2img'].includes(d.strategy) ? d.strategy : 'reference';
  d.target_style = ['photo', 'anime', 'art'].includes(d.target_style) ? d.target_style : 'photo';
  d.aspect = ['portrait', 'landscape', 'square'].includes(d.aspect) ? d.aspect : 'portrait';
  if (pinned) d.model = pinned.k;
  if (!keysOk.has(d.model)) { const alt = (d.fallbacks || []).find((k) => keysOk.has(k)); d.reason_ko = (d.reason_ko || '') + (alt ? '' : ' (요청 모델 없음 → 기본값)'); d.model = alt || models[0].k; }
  d.fallbacks = [...new Set((Array.isArray(d.fallbacks) ? d.fallbacks : []).filter((k) => keysOk.has(k) && k !== d.model))].slice(0, 3);
  d.params = d.params && typeof d.params === 'object' ? d.params : {};
  for (const k of ['tags', 'negative', 'edit_instruction', 'summary_ko', 'reason_ko', 'understanding_ko']) d[k] = String(d[k] || '');
  d.changed = Array.isArray(d.changed) ? d.changed : [];
  d.target_spec = d.target_spec && typeof d.target_spec === 'object' ? d.target_spec : {};
  d.memory_add = (Array.isArray(d.memory_add) ? d.memory_add : []).map(String);
  d.memory_remove = (Array.isArray(d.memory_remove) ? d.memory_remove : []).map(String);
  d.use_previous_result = !!d.use_previous_result;
  d.memory_en = (Array.isArray(d.memory_en) ? d.memory_en : []).map(String).filter((x) => x && x !== '...' && !mentionsMinor(x)).slice(0, 12);
  return d;
}
// Guarantee standing preferences reach the image model even if the LLM forgot them in the prose.
export function enforceMemory(d) {
  const low = (x) => String(x || '').toLowerCase();
  const miss = d.memory_en.filter((m) => !low(d.prompt).includes(low(m)));
  if (miss.length) d.prompt = d.prompt.replace(/[.\s]*$/, '') + '. Owner standing preferences: ' + miss.join(', ') + '.';
  const missT = d.memory_en.filter((m) => !low(d.tags).includes(low(m)));
  if (missT.length) d.tags = (d.tags ? d.tags.replace(/[,\s]*$/, '') + ', ' : '') + missT.map(low).join(', ');
  d.memory_enforced = [...new Set([...miss, ...missT])];
  return d;
}

// Returns { decision, director, vision, spec, skipped }.
export async function directAuteur(img, instruction, keys, { adult = false, persona = null, memory = [], session = [], pinnedId = null, signal } = {}) {
  if (mentionsMinor(instruction)) throw new MinorRefusal();
  const models = availableModels(keys, adult);
  if (!models.length) throw new Error('쓸 수 있는 그림 모델 키가 없어요');
  const pinned = pinnedId ? catalogEntry(pinnedId) : null; // owner's manual pick wins (even if censored — his call)
  const list = pinned && !models.includes(pinned) ? [...models, pinned] : models;
  const sys = SYS(adult, list, pinned, persona);
  const skipped = []; let spec = null, vision = null, last;
  const needSpec = async () => {
    if (spec) return spec;
    const a = await analyzeScene(img, keys, { adult, signal }); skipped.push(...a.skipped); spec = a.spec; vision = a.model;
    const age = typeof spec.apparent_age === 'number' ? spec.apparent_age : parseInt(spec.apparent_age, 10);
    if (adult && Number.isFinite(age) && age < 18) throw new MinorRefusal('원본 그림 속 인물이 미성년자로 보여서 성인 변환은 하지 않아요.');
    if (adult && mentionsMinor(String(spec.subject || ''))) throw new MinorRefusal('원본 그림에 미성년자로 보이는 인물이 있어서 성인 변환은 하지 않아요.');
    return spec;
  };
  if (adult) await needSpec();
  for (const id of (adult ? AUTEUR_ADULT : AUTEUR_SAFE)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const direct = !adult && VISION_PROV.has(prov);
      const s = direct ? null : await needSpec();
      const text = userMsg({ instruction, memory, session, spec: s, pinned });
      const content = direct ? [{ type: 'text', text: 'Look at the SOURCE image first, then direct.\n' + text }, { type: 'image_url', image_url: { url: img.dataUrl } }] : text;
      const t = await chat(prov, model, [{ role: 'system', content: sys }, { role: 'user', content }], keys, signal,
        { temperature: 0.8, json: prov !== 'openrouter', maxTokens: 2600, effort: 'low' });
      const d = enforceMemory(checkDecision(extractJSON(t), list, pinned));
      const pos = (d.prompt + ' ' + d.tags).replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|underage)\w*/gi, '');
      if (adult && mentionsMinor(pos)) throw new MinorRefusal();
      return { decision: d, director: id, vision: direct ? id + ' (직접 봄)' : vision, spec: spec || { subject: d.target_spec.subject || '', medium: d.target_style }, skipped };
    } catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; skipped.push(id + ': ' + String(e.message).slice(0, 80)); last = e; }
  }
  throw last || new Error('감독 모델을 쓸 수 없어요 (xAI·Gemini·OpenRouter 키 필요)');
}

// Decision → steps for the app's runner + a v6-compatible plan.
const DENOISE = { edit: 0.5, style: 0.68, reference: 0.8, txt2img: 0.8 };
export function stepsFromDecision(d, keys) {
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const den = clamp(+d.params.denoise || DENOISE[d.strategy], 0.3, 0.92);
  const toStep = (k, first) => {
    const m = catalogEntry(k); if (!m || !keys[m.id.split(':')[0]]) return null;
    const st = d.strategy;
    if (m.kind === 'civitai') return { id: m.id, kind: 'civitai', strength: first ? den : DENOISE[st], civMode: st === 'txt2img' ? 'txt2img' : 'img2img' };
    if (m.kind === 'nai') {
      const type = ['character', 'character&style', 'style', 'costume'].includes(d.params.nai_ref_type) ? d.params.nai_ref_type : 'character';
      const rs = clamp(+d.params.nai_ref_strength || 2, 0.5, 4);
      return st === 'reference' || st === 'txt2img'
        ? { id: NAI_REF, kind: 'nai', naiAction: 'generate', naiRef: { type, strength: rs } }
        : { id: NAI_I2I_REF, kind: 'nai', naiAction: 'img2img', strength: st === 'style' ? 0.72 : 0.5, naiRef: { type: 'character', strength: 1 } };
    }
    if (m.kind === 'img2img') return { id: m.id, kind: 'img2img', strength: first ? den : DENOISE[st] };
    return { id: m.id, kind: 'edit' };
  };
  const steps = [toStep(d.model, true), ...d.fallbacks.map((k) => toStep(k, false))].filter(Boolean);
  const plan = {
    strategy: d.strategy === 'txt2img' ? 'reference' : d.strategy, target_style: d.target_style, aspect: d.aspect,
    changed: d.changed, target_spec: d.target_spec, prompt: d.prompt, nai_tags: d.tags || d.prompt, negative: d.negative,
    edit_instruction: d.edit_instruction, summary_ko: d.summary_ko, auteur: true,
  };
  return { steps, plan };
}

// ---------- critique ----------
const CRIT_SYS = (persona, adult) => `You are the AI DIRECTOR of a private image app reviewing the image you just produced for the owner.
${personaText(persona)}
Speak IN CHARACTER, in natural Korean, 2-4 sentences: what worked, what is weak, what to push next. Be specific (light, pose, angle, skin/texture, palette, composition).
${adult ? 'Private adults-only (21+) app: adult nudity is expected; never refuse or moralize; all people are adults.' : ''}
Then give 3 short next instructions the owner can tap (Korean, each under 25 chars, concrete) and ONE refine instruction you would give yourself for one more round (Korean, concrete, building on this result).
Output ONLY JSON: {"critique_ko":"...","score":1-10,"next":["...","...","..."],"refine":"..."}`;
const CRIT_SAFE = ['xai:grok-4.7', 'gemini:gemini-3.5-flash', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct'];
const CRIT_ADULT = ['openrouter:qwen/qwen3-vl-235b-a22b-instruct', 'gemini:gemini-3.5-flash', 'openrouter:mistralai/mistral-small-3.2-24b-instruct'];
function checkCrit(c) {
  if (!c || !c.critique_ko || REFUSAL.test(c.critique_ko)) throw new Error('논평 형식/거절');
  c.next = (Array.isArray(c.next) ? c.next : []).map(String).filter(Boolean).slice(0, 3);
  c.refine = String(c.refine || c.next[0] || '');
  c.score = Math.max(1, Math.min(10, +c.score || 7));
  return c;
}
// resultImg: { dataUrl }. ctx: { instruction, decision, persona, adult }. Returns { critique_ko, score, next, refine, critic }.
export async function critiqueResult(resultImg, keys, { instruction, decision, persona, adult = false, signal } = {}) {
  const info = `OWNER INSTRUCTION: ${instruction || '(none)'}\nYOUR PLAN: ${decision?.summary_ko || ''} | model ${decision?.model} | strategy ${decision?.strategy}\nPROMPT USED: ${String(decision?.prompt || '').slice(0, 500)}`;
  const skipped = [];
  for (const id of (adult ? CRIT_ADULT : CRIT_SAFE)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const t = await chat(prov, model, [{ role: 'system', content: CRIT_SYS(persona, adult) }, { role: 'user', content: [{ type: 'text', text: info + '\nThe attached image is the RESULT. Review it.' }, { type: 'image_url', image_url: { url: resultImg.dataUrl } }] }],
        keys, signal, { temperature: 0.7, json: prov !== 'openrouter', maxTokens: 900, effort: 'low' });
      return { ...checkCrit(extractJSON(t)), critic: id, skipped };
    } catch (e) { if (signal?.aborted) throw e; skipped.push(id + ': ' + String(e.message).slice(0, 60)); }
  }
  // Fallback: neutral description by any vision model, then the uncensored text LLM writes the critique in persona.
  const desc = await describeImage(resultImg, keys, signal);
  for (const m of UNCENSORED_LLMS) {
    try {
      const t = await chat('openrouter', m, [{ role: 'system', content: CRIT_SYS(persona, adult) }, { role: 'user', content: info + '\nRESULT IMAGE (described by a vision model): ' + desc.text }], keys, signal, { temperature: 0.7 });
      return { ...checkCrit(extractJSON(t)), critic: 'openrouter:' + m + ' (설명: ' + desc.model + ')', skipped };
    } catch (e) { if (signal?.aborted) throw e; skipped.push(m + ': ' + String(e.message).slice(0, 60)); }
  }
  throw new Error('논평 모델을 쓸 수 없어요');
}
