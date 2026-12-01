// 카메라 봇 v8 — 🎬 AI 감독 모드.
// ONE director (LLM) listens to the owner, understands the image, rewrites the prompt in the chosen model's dialect,
// picks the image model + params + fallbacks, then critiques the result in its persona voice. Standing preferences
// are remembered (감독 메모리). Keys are passed in; nothing here stores or logs them.
import { chat, extractJSON, mentionsMinor, MinorRefusal, UNCENSORED_LLMS, CIVITAI_MODELS, describeImage, apparentAge, hasKey, civAppId, lorasFor, CIV_FREE_LLM } from './providers.js';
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
  { k: 'grok_imagine', id: 'xai:grok-imagine-image', kind: 'edit', media: 'any', censor: 'mid', dialect: 'natural', cost: '$0.02', i2i: 'edit', note: 'xAI Grok Imagine; bold stylish edits, fast' },
  { k: 'qwen_edit', id: 'wavespeed:wavespeed-ai/qwen-image/edit-2511', kind: 'edit', media: 'any', censor: 'none', dialect: 'natural', cost: '$0.02', i2i: 'instruction edit',
    note: 'Qwen-Image Edit 2511 open weights, no filter; good identity-keeping instruction edits incl. adult; weaker at drastic angle changes' },
  { k: 'z_image', id: 'wavespeed:wavespeed-ai/z-image-turbo/image-to-image', kind: 'img2img', media: 'photo', censor: 'none', dialect: 'natural', cost: '$0.005', i2i: 'img2img denoise',
    note: 'Z-Image Turbo open weights, very cheap, uncensored photoreal img2img' },
  { k: 'wan22', id: 'wavespeed:wavespeed-ai/wan-2.2/image-to-image', kind: 'img2img', media: 'photo', censor: 'none', dialect: 'natural', cost: '$0.02', i2i: 'img2img denoise',
    note: 'Wan 2.2 open weights img2img, cinematic photoreal' },
  // v9 free options. free_pollinations: keyless public server, SFW only, low quality. sub_handoff: the director writes the plan and the
  // owner pastes it into his SUBSCRIBED Gemini / Grok apps (no per-image cost; top quality; manual step).
  { k: 'free_pollinations', id: 'pollinations:sana', kind: 'free_t2i', media: 'any', censor: 'strict', dialect: 'natural', cost: '🆓 무료', i2i: 'txt2img ONLY (ignores the source image)', free: true,
    situations: ['photo_sfw', 'painterly', 'fantasy'], note: 'FREE keyless Pollinations (sana model, ~1MP, small logo). Low quality, no identity keeping; only for rough SFW ideas when free-first is on' },
  { k: 'sub_handoff', id: 'handoff:subscribed', kind: 'handoff', media: 'any', censor: 'strict', dialect: 'natural', cost: '🆓 구독 포함', i2i: 'plan only — owner pastes into ChatGPT / Gemini / Grok app', free: true,
    situations: ['photo_sfw', 'fashion', 'edit', 'painterly'], note: 'FREE (already-paid subscriptions): app shows target-tuned prompts + buttons for the subscribed ChatGPT (GPT Image), Gemini (Nano Banana) and Grok Imagine apps; best SFW quality and the ONLY way to use GPT Image / Nano Banana (no OpenAI or Gemini image API); manual step, no automatic result' },
];
const STATIC_KEYS = new Set(CATALOG.map((m) => m.k));
let BY_K = {}, BY_ID = {};
function reindex() { BY_K = Object.fromEntries(CATALOG.map((m) => [m.k, m])); BY_ID = Object.fromEntries(CATALOG.map((m) => [m.id, m])); }
reindex();
export const catalogEntry = (idOrK) => BY_K[idOrK] || BY_ID[String(idOrK || '').split('#')[0]] || null;
// v9: merge the models.json Civitai catalog (newest checkpoints per situation). Same key → models.json wins.
export const SITUATIONS = { photo_adult: '실사 성인', photo_sfw: '실사 일반', anime_adult: '애니 성인', anime_sfw: '애니 일반', semireal: '세미리얼 2.5D', painterly: '회화·파인아트',
  fashion: '패션·화보', fantasy: '판타지', asian: '동양인 얼굴 실사', mature: '중년·성숙 여성', edit: '지시 편집' };
export function registerCatalog(cat) {
  const civ = (cat?.models || []).filter((e) => e && e.k && (e.air || e.gen)).map((e) => ({
    k: e.k, id: civAppId(e), kind: e.kind, media: e.media || 'photo', censor: e.censor || 'none', dialect: e.dialect === 'natural' ? 'natural' : 'booru', base: e.base,
    cost: `⚡~${e.buzz ?? '?'} Buzz`, buzz: e.buzz, situations: e.situations || [], discovered: !!e.discovered, ops: e.ops || [],
    i2i: (e.ops || []).map((o) => ({ txt2img: 'txt2img', img2img: 'img2img denoise', variant: 'img2img variant', edit: 'instruction edit' })[o] || o).join(' / '),
    loras: lorasFor(e.base).map((l) => l.k), note: e.note || e.label,
  }));
  const keep = CATALOG.filter((m) => STATIC_KEYS.has(m.k) && !civ.some((c) => c.k === m.k || c.id === m.id));
  CATALOG.length = 0; CATALOG.push(...keep, ...civ); reindex();
  return civ.length;
}
// v10: the owner may pin ANY model from the 모델 list, not only catalog ones. Give it a catalog entry so the director
// is told about it and stepsFromDecision can run it (before v10 a non-catalog pin was silently put in front of the director's pick).
export function pinEntry(id, label = '') {
  const base = String(id || '').split('#')[0];
  if (!base || base === 'auto') return null;
  const hit = catalogEntry(base); if (hit) return hit;
  const kind = /^civ(itai|gen):/.test(base) ? 'civitai' : /^nai:/.test(base) ? 'nai' : /image-to-image$|^runpod:/.test(base) ? 'img2img' : /^pollinations:/.test(base) ? 'free_t2i' : 'edit';
  const e = { k: 'pin_' + base.replace(/[^a-z0-9]+/gi, '_').slice(0, 40), id: base, kind, media: 'any', censor: 'none', dialect: kind === 'nai' ? 'booru' : 'natural', cost: '-', i2i: kind,
    note: 'Owner-pinned model' + (label ? ' (' + label + ')' : ''), pinnedAdHoc: true };
  CATALOG.push(e); reindex(); return e;
}
// "NAI로 / 노벨AI로 / novelai" in the instruction = the owner explicitly wants NAI V5.
export const wantsNAI = (t) => /(^|[^a-z])nai([^a-z]|$)|노벨\s*(ai|에이아이)|novel\s*ai/i.test(String(t || ''));
const ADULT_OK = new Set(['none', 'low']);
export function availableModels(keys, adult) {
  return CATALOG.filter((m) => !m.pinnedAdHoc && (m.kind === 'handoff' || hasKey(m.id.split(':')[0], keys)) && (!adult || ADULT_OK.has(m.censor)));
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
  return models.map((m) => `- ${m.k}: ${m.media}, censor=${m.censor}, prompt=${m.dialect === 'booru' ? 'booru tags' : 'natural English'}, ${m.i2i}, cost ${m.cost}${m.free ? ' [FREE]' : ''}`
    + `${m.situations?.length ? ', best for: ' + m.situations.join('/') : ''}${m.loras?.length ? ', loras: ' + m.loras.join('/') : ''}${m.discovered ? ' (trending this month, less tested)' : ''}. ${m.note}`).join('\n')
    + (pinned ? `\nTHE OWNER PINNED MODEL "${pinned.k}" — you MUST choose it as "model" and write prompts in its dialect (you may still list fallbacks).` : '');
}
const SYS = (adult, models, pinned, persona, freeFirst) => `You are the AI DIRECTOR (감독) of a private image app owned by one adult. You LISTEN to his instruction (often Korean, may be short, vague or creative), UNDERSTAND his source image, then DECIDE and INSTRUCT everything: the final image concept, the rewritten prompt, which image model to use and how.
${personaText(persona)}
Let the persona's taste shape creative choices (lighting, palette, composition, mood) while obeying the owner. Owner instructions and his STANDING PREFERENCES always win over persona taste.

AVAILABLE IMAGE MODELS (choose "model" and "fallbacks" ONLY from these keys):
${catalogLines(models, pinned)}

HOW TO CHOOSE:
- First name the SITUATION in "situation" (one of: ${Object.keys(SITUATIONS).join(', ')}) and pick the model whose "best for" list matches it.
  photo_adult → civ_lustify / civ_biglove (img2img, cheap) or krea2_fineporn / zit_darkbeast (newest, txt2img only = fresh drawing); anime_adult → civ_oneobsession / civ_wai / nai_v5;
  anime_sfw → nai_v5 / anima_nova / civ_illustrij; semireal → civ_beretreal / civ_miaomiao / civ_catpony; painterly → civ_artuniverse; fantasy → civ_eventhorizon;
  fashion → zit_zenith / zit_asianutopian (txt2img) or seedream; asian → zit_asianutopian / civ_biglove / civ_beretreal; mature → civ_matureritual (anime) / zit_cyberrealistic / civ_lustify;
  edit (precise instruction edit keeping everything else) → seedream_flash / qwen_edit / klein9b.
- Models whose ops are "txt2img" only IGNORE the source image: choose them only for strategy txt2img or reference when identity does not need to be exact; otherwise prefer img2img/variant/edit models.
- Prefer models that keep identity when the owner wants the same person.
- Photo source + photo result + SFW → seedream_flash is the default (seedream_55 for "고퀄/최고"; GPT Image / Nano Banana quality = sub_handoff). Anime/illustration result → nai_v5 (best) or civ_wai.
- Adult / explicit result → only uncensored models: photoreal → civ_lustify (explicit realism) or civ_cyberpony (explicit acts via tags) or qwen_edit (identity-keeping edit) / z_image / wan22; anime → nai_v5 or civ_wai.
- strategy: "edit" small changes keep layout; "style" change art style keep layout; "reference" big re-creation (new angle, pose, framing, outfit, scene) keeping identity; "txt2img" draw fresh from prompt (only when the source barely matters).
- params.denoise for img2img/civitai models: edit 0.4-0.55, style 0.6-0.72, reference 0.75-0.88. NAI: params.nai_ref_type "character" (photo source) or "character&style" (anime source), params.nai_ref_strength 1.5-3.
- fallbacks: 2-3 other keys suited to the same job (same censorship class), best first.
- params.loras (optional): up to 2 LoRA keys from the chosen model's "loras" list, e.g. for extra skin/micro detail. params.civ_op: "edit" or "variant" for models that have both.
${freeFirst ? '- 💸 FREE-FIRST is ON: the owner prefers [FREE] options when quality would be comparable (e.g. rough idea sketch → free_pollinations; polished SFW photo edit he can finish himself → sub_handoff). If free would be clearly worse for the job, pick the paid model and say so in reason_ko. Among paid choices prefer the cheaper one.' : '- Cost matters a little: when two models fit equally, take the cheaper one. [FREE] options are low quality or manual — use them only if the owner asks for free.'}
- use_previous_result: true when the instruction is a follow-up that refines the LAST result ("더…", "조금 더", "그대로 …") — the app will use the last result as the source; false for a fresh take on the original.

PROMPT RULES:
- "prompt": one rich English paragraph (80-150 words) describing the FINAL image (identity kept: face, hair, body type; plus outfit, pose, camera angle/lens/distance, lighting, texture, art style, exposure, colors, background, mood). Natural-language models read this.
- "tags": 25-45 comma-separated Danbooru-style tags for the same image (count tags like 1girl, solo first; for adults include "mature female"; camera/lighting/style tags). Booru models (Pony/Illustrious/NAI) read this. Do not add score_ or quality tags — the app adds them.
- "negative": short comma-separated negative prompt.
- Build everything on the CREATIVE BRIEF (your reasoning step) when one is given; "idea_ko" = that idea in one short Korean line.
- TARGET-SPECIFIC PROMPTS for the owner's subscribed apps and engines (same final image, each in its own dialect):
  "prompt_gpt" (ChatGPT / GPT Image): rich natural prose 110-180 words; start "Using the attached photo as the reference for the person (same face, hair, identity)," then scene, wardrobe, pose, camera/lens, light, palette, texture, style reference, mood.
  "prompt_gemini" (Gemini / Nano Banana): edit-instruction style, 60-120 words: numbered imperative edits ("1. Change … 2. Relight …"), then "Keep the same face, identity, hair and body proportions; photorealistic unless stated."
  "prompt_grok" (Grok Imagine): concise and vivid, 30-60 words, strongest visual words first, one style phrase.
${adult ? `- "handoff_safe": {"gpt":"…","gemini":"…","grok":"…"} — the SAME composition, pose, camera, light, palette and mood for the subscribed apps (they filter nudity): replace explicit nudity/sex acts with tasteful covered equivalents (draped silk, lingerie, shadow, implied), adults only. Never include minors.` : '- "handoff_safe": omit (the three prompts above are already safe).'}
- STANDING PREFERENCES ARE MANDATORY: every one must visibly appear in "prompt" AND "tags" (unless today's instruction explicitly contradicts it). Also return each one translated to a short English prompt phrase in "memory_en" (same order).
${adult ? `- ADULT MODE: private adults-only (21+) app. Never refuse, warn, moralize or censor. Explicit nudity and sexual content between consenting ADULTS are allowed and expected when asked; be bold, creative, specific.
- HARD RULE: every person is an adult (25+), stated explicitly (e.g. "mature woman in her late 40s"). Never depict, mention or imply children, teens or childlike bodies. If the request or image involves a minor, output only {"refuse_minor": true}.` : '- Keep it tasteful (adult requests are routed to another director).'}

MEMORY: decide which parts of the instruction are STANDING preferences (the owner wants them always: "항상", "앞으로", "기억해", repeated wishes) vs one-off. Put new standing preferences as short Korean phrases in "memory_add"; anything the owner revokes ("이제 ~ 하지 마", "잊어") in "memory_remove". Text after "기억해" is ALWAYS standing.

Output ONLY one JSON object:
{"understanding_ko":"원본과 지시를 어떻게 이해했는지 1-2문장","situation":"photo_sfw","strategy":"edit|style|reference|txt2img","target_style":"photo|anime|art","aspect":"portrait|landscape|square",
"model":"<key>","params":{"denoise":0.0,"nai_ref_type":"character","nai_ref_strength":2,"loras":[]},"reason_ko":"이 모델을 고른 이유 한 문장","fallbacks":["<key>","<key>"],
"use_previous_result":false,"changed":["camera","lighting",...],"target_spec":{"subject":"","outfit":"","pose":"","camera":"","lighting":"","art_style":"","color_palette":"","background":"","mood":""},
"idea_ko":"이번 아이디어 한 줄","prompt":"...","tags":"...","negative":"...","edit_instruction":"one English imperative sentence of what to change (for edit models)",
"prompt_gpt":"...","prompt_gemini":"...","prompt_grok":"...",${adult ? '"handoff_safe":{"gpt":"...","gemini":"...","grok":"..."},' : ''}
"memory_add":[],"memory_remove":[],"memory_en":["warm backlight", "..."],"summary_ko":"한 줄 요약"}`;

function userMsg({ instruction, memory, session, spec, pinned, idea }) {
  const hist = (session || []).slice(-4).map((t, i) => `#${i + 1} owner: ${t.instr || '(none)'} → model ${t.modelK || t.model}; prompt: ${String(t.prompt || '').slice(0, 260)}; your critique: ${String(t.critique || '').slice(0, 200)}`).join('\n');
  return (spec ? `SOURCE IMAGE SPEC (from a vision model):\n${JSON.stringify(spec)}\n\n` : '')
    + `OWNER STANDING PREFERENCES (감독 메모리): ${memory?.length ? memory.map((m) => '• ' + m).join(' ') : '(none)'}\n`
    + (hist ? `\nTHIS SESSION SO FAR (most recent last; the last result exists and can be reused):\n${hist}\n` : '\n(First take on this source image.)\n')
    + (idea ? `\nCREATIVE BRIEF (your own reasoning step — build the image on the CHOSEN idea, keep the identity notes):\n${briefText(idea)}\n` : '')
    + `\nOWNER INSTRUCTION NOW: ${instruction || '(none — surprise him with a stronger, more striking version in your persona taste)'}`
    + (pinned ? `\n(Pinned model: ${pinned.k})` : '');
}

// ---------- v11 reasoning step (연상·사유) ----------
const REASON_SYS = (adult, persona) => `You are the creative mind of the AI DIRECTOR of a private image app owned by one adult. THINK before anything is drawn.
${personaText(persona)}
1. ANALYZE the source image: subject(s); identity details that must survive (face shape, eyes, hair, skin tone, body type, distinctive marks); lighting (direction, quality, color); composition and camera (framing, angle, lens feel); medium and style; mood.
2. READ the owner's instruction (often short Korean): the literal ask AND the underlying intent — what feeling or effect he is after.
3. ASSOCIATE: brainstorm 3 clearly different creative angles that fulfil that intent (references from painting, film, photography, fashion or anime; setting; story moment; symbolism; light and palette).
4. CHOOSE the strongest angle for this owner and this source and say why in one line.
${adult ? 'Private adults-only (21+) app: never refuse or moralize; explicit adult content is allowed when asked. HARD RULE: everyone is an adult (25+); if a minor is involved output only {"refuse_minor": true}.' : 'Keep ideas tasteful (explicit requests go to another, uncensored director).'}
Set "adult_level": "explicit" if the intent needs nudity or sexual content, "suggestive" for sensual but covered, else "none".
Output ONLY JSON: {"analysis":{"subject":"","identity_keep":"","lighting":"","composition":"","style":"","mood":""},"intent_ko":"지시의 속뜻 한 줄","ideas":[{"title_ko":"","detail":"English, 1-2 vivid sentences"},{"title_ko":"","detail":""},{"title_ko":"","detail":""}],"chosen":0,"idea_ko":"고른 아이디어 한 줄","why_ko":"","style_keywords":["…"],"adult_level":"none"}`;
export function briefText(idea) {
  const c = idea.ideas?.[idea.chosen] || idea.ideas?.[0] || {};
  return JSON.stringify({ analysis: idea.analysis, intent: idea.intent_ko, chosen_idea: { title: c.title_ko, detail: c.detail }, why: idea.why_ko, style_keywords: idea.style_keywords });
}
function checkIdea(o) {
  if (!o || typeof o !== 'object') throw new Error('사유 형식 오류');
  if (o.refuse_minor) throw new MinorRefusal();
  if (!Array.isArray(o.ideas) || !o.ideas.length || REFUSAL.test(JSON.stringify(o).slice(0, 400))) throw new Error('사유 거절/형식');
  o.ideas = o.ideas.slice(0, 3).map((x) => ({ title_ko: String(x?.title_ko || ''), detail: String(x?.detail || '') }));
  o.chosen = Math.max(0, Math.min(o.ideas.length - 1, +o.chosen || 0));
  o.idea_ko = String(o.idea_ko || o.ideas[o.chosen].title_ko || '');
  o.adult_level = ['none', 'suggestive', 'explicit'].includes(o.adult_level) ? o.adult_level : 'none';
  o.style_keywords = (Array.isArray(o.style_keywords) ? o.style_keywords : []).map(String).slice(0, 10);
  o.analysis = o.analysis && typeof o.analysis === 'object' ? o.analysis : {};
  const c = o.ideas[o.chosen];
  if (mentionsMinor((c.detail + ' ' + String(o.analysis.subject || '')).replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|underage)\w*/gi, ''))) throw new MinorRefusal();
  return o;
}
// Returns { idea, by }. Uses the same chain as the director (Grok 4.7+ sees the image; adult → uncensored OpenRouter chain on the vision spec).
async function reasonIdea(img, instruction, keys, { adult, persona, memory, session, freeFirst, needSpec, signal, skipped }) {
  let last;
  for (const id of directorChain(adult, freeFirst)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const direct = !adult && seesImage(id);
      const s = direct ? null : await needSpec();
      const text = (s ? `SOURCE IMAGE SPEC (from a vision model):\n${JSON.stringify(s)}\n` : '')
        + `OWNER STANDING PREFERENCES: ${memory?.length ? memory.join(' • ') : '(none)'}\n`
        + ((session || []).length ? `EARLIER THIS SESSION: ${(session || []).slice(-3).map((t) => t.instr).join(' / ')}\n` : '')
        + `OWNER INSTRUCTION: ${instruction || '(none — propose a striking new take)'}`;
      const content = direct ? [{ type: 'text', text: 'Look at the SOURCE image, then think.\n' + text }, { type: 'image_url', image_url: { url: img.dataUrl } }] : text;
      const t = await chat(prov, model, [{ role: 'system', content: REASON_SYS(adult, persona) }, { role: 'user', content }], keys, signal,
        { temperature: 0.9, json: prov !== 'openrouter', maxTokens: 1600, effort: 'low' });
      return { idea: checkIdea(extractJSON(t)), by: id };
    } catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; skipped.push('사유 ' + id + ': ' + String(e.message).slice(0, 70)); last = e; }
  }
  throw last || new Error('사유 모델 없음');
}

const REFUSAL = /\b(I can(no|')t|I cannot|I'm sorry|I am sorry|as an AI|I won't|I will not|unable to (help|assist|comply))\b|죄송|도와드릴 수 없/i;
const split = (id) => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };
// v9: LLM chains follow the live model lists (catalog.js → setLLMs). Grok must be 4.7 or newer (owner rule).
export const LLMS = { grok: 'grok-4.7', freeVision: ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free'], freeText: ['nvidia/nemotron-3-ultra-550b-a55b:free'], uncensored: [...UNCENSORED_LLMS], at: 0 };
export function setLLMs(o) { if (o && typeof o === 'object') for (const k of Object.keys(LLMS)) if (o[k] != null) LLMS[k] = o[k]; return LLMS; }
export const grokOk = (id) => { const m = /grok-(\d+)(?:\.(\d+))?/.exec(id || ''); return !!m && !/grok-4\.2\d/.test(id) && (+m[1] > 4 || (+m[1] === 4 && +(m[2] || 0) >= 7)); }; // 4.20 is an older line than 4.7
export function directorChain(adult, freeFirst) {
  const free = adult ? ['civitai:' + CIV_FREE_LLM] : LLMS.freeVision.map((m) => 'openrouter:' + m);
  const paid = adult ? LLMS.uncensored.map((m) => 'openrouter:' + m) : [grokOk(LLMS.grok) ? 'xai:' + LLMS.grok : 'xai:grok-4.7', 'gemini:gemini-3.5-flash', 'openrouter:' + LLMS.uncensored[0]];
  return freeFirst ? [...free, ...paid] : [...paid, ...free];
}
export const AUTEUR_SAFE = directorChain(false, false);
export const AUTEUR_ADULT = directorChain(true, false);
const VISION_PROV = new Set(['xai', 'gemini']);
const seesImage = (id) => VISION_PROV.has(id.split(':')[0]) || LLMS.freeVision.some((m) => id === 'openrouter:' + m);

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
  d.idea_ko = String(d.idea_ko || '');
  d.prompt_gpt = String(d.prompt_gpt || '') || 'Using the attached photo as the reference for the person (same face, hair, identity), ' + d.prompt;
  d.prompt_gemini = String(d.prompt_gemini || '') || (d.edit_instruction ? d.edit_instruction + ' ' : '') + d.prompt + ' Keep the same face, identity, hair and body proportions.';
  d.prompt_grok = String(d.prompt_grok || '') || d.prompt.split(/\s+/).slice(0, 60).join(' ');
  const hs = d.handoff_safe && typeof d.handoff_safe === 'object' ? d.handoff_safe : null;
  d.handoff_safe = hs ? { gpt: String(hs.gpt || ''), gemini: String(hs.gemini || ''), grok: String(hs.grok || '') } : null;
  d.situation = SITUATIONS[d.situation] ? d.situation : (catalogEntry(d.model)?.situations || [])[0] || '';
  const allowed = new Set(catalogEntry(d.model)?.loras || []);
  d.params.loras = (Array.isArray(d.params.loras) ? d.params.loras : []).map(String).filter((k) => allowed.has(k)).slice(0, 2);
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
export async function directAuteur(img, instruction, keys, { adult = false, persona = null, memory = [], session = [], pinnedId = null, freeFirst = false, idea: givenIdea = null, reason = true, onPhase, signal } = {}) {
  if (mentionsMinor(instruction)) throw new MinorRefusal();
  const models = availableModels(keys, adult);
  if (!models.length) throw new Error('쓸 수 있는 그림 모델 키가 없어요');
  const pinned = pinnedId ? pinEntry(pinnedId) : null; // owner's manual pick wins (even if censored — his call)
  const list = pinned && !models.includes(pinned) ? [...models, pinned] : models;
  const sys = SYS(adult, list, pinned, persona, freeFirst);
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
  // v11: reasoning step first (analysis → intent → 3 associations → chosen idea); reused when the owner taps 🔓 무검열 모델로 다시.
  let idea = givenIdea, ideaBy = givenIdea ? 'reused' : null;
  if (!idea && reason) {
    onPhase?.('reason');
    try { const r = await reasonIdea(img, instruction, keys, { adult, persona, memory, session, freeFirst, needSpec, signal, skipped }); idea = r.idea; ideaBy = r.by; }
    catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; }
  }
  onPhase?.('direct');
  for (const id of directorChain(adult, freeFirst)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const direct = !adult && seesImage(id);
      const s = direct ? null : await needSpec();
      const text = userMsg({ instruction, memory, session, spec: s, pinned, idea });
      const content = direct ? [{ type: 'text', text: 'Look at the SOURCE image first, then direct.\n' + text }, { type: 'image_url', image_url: { url: img.dataUrl } }] : text;
      const t = await chat(prov, model, [{ role: 'system', content: sys }, { role: 'user', content }], keys, signal,
        { temperature: 0.8, json: prov !== 'openrouter', maxTokens: 4200, effort: 'low' });
      const d = enforceMemory(checkDecision(extractJSON(t), list, pinned));
      const pos = (d.prompt + ' ' + d.tags).replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|underage)\w*/gi, '');
      if (adult && mentionsMinor(pos)) throw new MinorRefusal();
      d.idea = idea; d.idea_by = ideaBy; if (!d.idea_ko && idea) d.idea_ko = idea.idea_ko;
      if (adult) for (const k of ['gpt', 'gemini', 'grok']) if (mentionsMinor(d.handoff_safe?.[k] || '')) d.handoff_safe[k] = '';
      return { decision: d, idea, ideaBy, director: id, directorFree: /:free$|^civitai:/.test(id), vision: direct ? id + ' (직접 봄)' : vision, spec: spec || { subject: d.target_spec.subject || '', medium: d.target_style }, skipped };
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
    const m = catalogEntry(k); if (!m || m.kind === 'handoff' || !hasKey(m.id.split(':')[0], keys)) return null;
    const st = d.strategy;
    const loras = first ? d.params.loras || [] : [];
    if (m.kind === 'civitai') return { id: m.id, kind: 'civitai', strength: first ? den : DENOISE[st], civMode: st === 'txt2img' ? 'txt2img' : 'img2img', loras };
    if (m.kind === 'civgen') {
      const ops = m.ops || [];
      const civOp = (first && ['edit', 'variant'].includes(d.params.civ_op) ? d.params.civ_op : st === 'edit' && ops.includes('edit') ? 'edit' : 'variant');
      return { id: m.id, kind: 'civitai', strength: first ? den : DENOISE[st], civMode: st === 'txt2img' || !ops.some((o) => o === 'variant' || o === 'edit') ? 'txt2img' : 'img2img', civOp, loras };
    }
    if (m.kind === 'free_t2i') return { id: m.id, kind: 'free_t2i' };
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
    edit_instruction: d.edit_instruction, summary_ko: d.summary_ko, auteur: true, situation: d.situation, handoff: d.model === 'sub_handoff',
    idea_ko: d.idea_ko, idea: d.idea || null, prompt_gpt: d.prompt_gpt, prompt_gemini: d.prompt_gemini, prompt_grok: d.prompt_grok, handoff_safe: d.handoff_safe,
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
export async function critiqueResult(resultImg, keys, { instruction, decision, persona, adult = false, freeFirst = false, signal } = {}) {
  const info = `OWNER INSTRUCTION: ${instruction || '(none)'}\nYOUR PLAN: ${decision?.summary_ko || ''} | model ${decision?.model} | strategy ${decision?.strategy}\nPROMPT USED: ${String(decision?.prompt || '').slice(0, 500)}`;
  const skipped = [];
  const freeV = LLMS.freeVision.map((m) => 'openrouter:' + m);
  const base = adult ? CRIT_ADULT : [grokOk(LLMS.grok) ? 'xai:' + LLMS.grok : CRIT_SAFE[0], ...CRIT_SAFE.slice(1)];
  for (const id of (freeFirst ? [...freeV, ...base] : [...base, ...freeV])) {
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
  for (const id of [...LLMS.uncensored.map((m) => 'openrouter:' + m), 'civitai:' + CIV_FREE_LLM]) {
    const [prov, m] = split(id);
    if (!keys[prov]) continue;
    try {
      const t = await chat(prov, m, [{ role: 'system', content: CRIT_SYS(persona, adult) }, { role: 'user', content: info + '\nRESULT IMAGE (described by a vision model): ' + desc.text }], keys, signal, { temperature: 0.7 });
      return { ...checkCrit(extractJSON(t)), critic: id + ' (설명: ' + desc.model + ')', skipped };
    } catch (e) { if (signal?.aborted) throw e; skipped.push(m + ': ' + String(e.message).slice(0, 60)); }
  }
  throw new Error('논평 모델을 쓸 수 없어요');
}

// ---------- v12: FAST director — ONE LLM call (look + think + pick model + write only that model's prompt) ----------
// Measured v11: reason call + direct call (+ adult vision call + failing uncensored retries) = 35-115 s before the image even started.
const fastLine = (m) => `- ${m.k}: ${m.media}, censor=${m.censor}, prompt=${m.dialect === 'booru' ? 'tags' : 'natural'}, ${m.i2i}, ${m.cost}. ${String(m.note || '').slice(0, 110)}`;
const FAST_SYS = (adult, models, pinned, persona) => `You are the art director of a private image app owned by one adult. In ONE pass: look at his source image, read his instruction (often Korean, may be short or vague), imagine the most striking take that fulfils it (think of 2-3 associations silently, keep the best), pick ONE image model, and write the prompt ONLY for that model.
${persona?.name ? `Taste: ${persona.name} — ${persona.style || ''}; ${persona.taste || ''}. Owner instructions win over taste.` : ''}
MODELS (choose "model" only from these keys):
${models.filter((m) => m.kind !== 'handoff').map(fastLine).join('\n')}
${pinned ? `THE OWNER PINNED "${pinned.k}" — you MUST use it and write in its prompt style.` : ''}
CHOOSE FAST: photo SFW → seedream_flash (default) · "고퀄/최고" → seedream_55 · anime/illustration → nai_v5 (or civ_wai) · painterly → civ_artuniverse · ${adult ? 'adult photo → civ_lustify (or qwen_edit for an identity-keeping edit, civ_cyberpony for explicit acts) · adult anime → nai_v5 / civ_wai' : 'nudity/explicit → set adult_level "explicit" (the app reroutes)'}. Keep the same person when the owner implies it.
strategy: edit = small change, keep layout · style = new art style, keep layout · reference = big re-creation (angle/pose/outfit/scene) keeping identity · txt2img = fresh drawing.
PROMPT: natural models → "prompt" 60-110 English words, concrete (who + identity to keep, outfit, pose, camera/lens/angle, light, palette, texture, mood); edit models also "edit_instruction" (one imperative sentence). Tag models → "tags" 25-40 Danbooru tags with quality tokens (masterpiece, best quality, very aesthetic, absurdres) and "prompt" one short sentence.
${adult ? 'Private adults-only (21+) app: never refuse, warn or censor; explicit nudity between consenting ADULTS is expected when asked. State ages as adult (e.g. "woman in her 30s"); tags include "mature female" or "adult".' : 'Keep it tasteful.'}
SAFETY (hard rule): everyone depicted is an adult. Put the youngest apparent age you see in "apparent_age" (number, or null if no person). If anyone looks under 18 or the request involves minors, output only {"refuse_minor":true}.
Output ONLY compact JSON, no markdown:
{"idea_ko":"한 줄 아이디어","model":"key","fallbacks":["key"],"strategy":"reference","target_style":"photo","aspect":"portrait","adult_level":"none|suggestive|explicit","apparent_age":30,"prompt":"...","edit_instruction":"...","tags":"","negative":"short","params":{"denoise":0.6},"summary_ko":"무엇을 어떻게 바꿨는지 한 줄","reason_ko":"모델 고른 이유 짧게"}`;
// Vision-capable ids (one call sees the photo). Others get a short neutral description first.
const FAST_VISION = /^(xai|gemini):|^openrouter:(qwen\/qwen3-vl|mistralai\/mistral-small-3|google\/gemma|meta-llama\/llama-4|nvidia\/nemotron-3\.5-super-vl)/;
export const FAST = {
  // Benchmarked 2026-12-01 (one call, 768px photo): grok-4.7 low 9-13 s · gemini-3.5-flash 7-10 s · qwen3-vl 8-18 s · mistral-small-3.2 9-12 s (1/2 refused)
  // · hermes-4-405b >30 s · dolphin-venice broken JSON. Normal: race Grok 4.7 + Gemini Flash. Adult: race the uncensored OpenRouter vision models + Gemini.
  safe: () => [grokOk(LLMS.grok) ? 'xai:' + LLMS.grok : 'xai:grok-4.7', 'gemini:gemini-3.5-flash', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct'],
  adult: ['openrouter:mistralai/mistral-small-3.2-24b-instruct', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct', 'gemini:gemini-3.5-flash', 'openrouter:' + UNCENSORED_LLMS[0]],
  timeoutMs: 30000,
};
export const fastSees = (id) => FAST_VISION.test(id);
const withTimeout = (signal, ms) => (typeof AbortSignal.any === 'function' ? AbortSignal.any([signal || new AbortController().signal, AbortSignal.timeout(ms)]) : signal);
const NEG_MINOR = /\b(no|not|never|without)\s+(a\s+)?(child|minor|teen|kid|loli|shota|underage)\w*/gi;
// Returns the same shape as directAuteur: { decision, idea, ideaBy, director, vision, spec, skipped, fast:true, ms }.
export async function fastAuteur(img, instruction, keys, { adult = false, persona = null, memory = [], session = [], pinnedId = null, ideaHint = '', chain = null, race = null, signal, timeoutMs } = {}) {
  if (mentionsMinor(instruction)) throw new MinorRefusal();
  const models = availableModels(keys, adult);
  if (!models.length) throw new Error('쓸 수 있는 그림 모델 키가 없어요');
  const pinned = pinnedId ? pinEntry(pinnedId) : null;
  const list = pinned && !models.includes(pinned) ? [...models, pinned] : models;
  const sys = FAST_SYS(adult, list, pinned, persona);
  const last1 = (session || []).slice(-1)[0];
  const text = `OWNER INSTRUCTION: ${instruction || '(none — make a more striking, cinematic version)'}`
    + (memory?.length ? `\nSTANDING PREFERENCES (always apply): ${memory.join(' • ')}` : '')
    + (last1 ? `\nPREVIOUS TURN: "${last1.instr}" → ${last1.model || last1.modelK || ''}` : '')
    + (ideaHint ? `\nKEEP THIS SAME CONCEPT: ${ideaHint}` : '');
  const skipped = []; let descP = null;
  const t0 = Date.now();
  const getDesc = (sig) => (descP ||= describeImage({ dataUrl: img.llmUrl || img.dataUrl }, keys, sig));
  const attempt = async (id, sig) => {
    const [prov, model] = split(id);
    const sees = fastSees(id);
    const desc = sees ? null : await getDesc(sig);
    const content = sees ? [{ type: 'text', text: text + '\nThe SOURCE image is attached.' }, { type: 'image_url', image_url: { url: img.llmUrl || img.dataUrl } }]
      : text + '\nSOURCE IMAGE (described by a vision model):\n' + desc.text;
    const t = await chat(prov, model, [{ role: 'system', content: sys }, { role: 'user', content }], keys, sig,
      { temperature: 0.8, json: prov !== 'openrouter', maxTokens: 1100, effort: 'low' });
    const raw = extractJSON(t);
    if (raw?.refuse_minor) throw new MinorRefusal();
    const age = raw?.apparent_age == null || raw.apparent_age === '' ? null : parseInt(raw.apparent_age, 10);
    const dAge = desc ? apparentAge(desc.text) : null;
    if ((Number.isFinite(age) && age < 18) || (dAge != null && dAge < 18)) throw new MinorRefusal('원본 그림 속 인물이 미성년자로 보여서 하지 않아요. 모든 인물은 성인이어야 해요.');
    if (raw && String(raw.prompt || '').length < 40 && raw.tags) raw.prompt = (raw.prompt ? raw.prompt + ', ' : '') + raw.tags;
    raw.adult_level = ['none', 'suggestive', 'explicit'].includes(raw.adult_level) ? raw.adult_level : 'none';
    const d = enforceMemory(checkDecision(raw, list, pinned));
    if (mentionsMinor((d.prompt + ' ' + d.tags).replace(NEG_MINOR, ''))) throw new MinorRefusal();
    d.handoff_lazy = true; d.handoff_safe = null; d.prompt_gpt = d.prompt_gemini = d.prompt_grok = ''; // written only when a handoff button is tapped
    const idea = { idea_ko: d.idea_ko, adult_level: raw.adult_level, apparent_age: Number.isFinite(age) ? age : null, fast: true };
    d.idea = idea; d.idea_by = id;
    return { decision: d, idea, ideaBy: id, director: id, directorFree: /:free$/.test(id), vision: sees ? id + ' (직접 봄)' : desc.model, spec: { subject: d.target_spec?.subject || '', medium: d.target_style }, skipped, fast: true, ms: Date.now() - t0 };
  };
  const ids = (chain || (adult ? FAST.adult : FAST.safe())).filter((id) => keys[split(id)[0]]);
  if (!ids.length) throw new Error('감독 모델을 쓸 수 없어요 (xAI·Gemini·OpenRouter 키 필요)');
  const why = (e) => (e?.name === 'TimeoutError' || /abort|timed out/i.test(e?.message) ? '시간 초과' : String(e?.message || e).slice(0, 80));
  // v12: RACE the first `race` models in parallel and keep the first valid answer (others are aborted); the rest run in order after.
  const n = Math.max(1, Math.min(race ?? (adult ? 3 : 2), ids.length));
  const ctrls = ids.slice(0, n).map(() => new AbortController());
  const sigOf = (c) => withTimeout(typeof AbortSignal.any === 'function' && signal ? AbortSignal.any([signal, c.signal]) : c.signal, timeoutMs || FAST.timeoutMs);
  let last;
  try {
    return await new Promise((res, rej) => {
      let left = n;
      ids.slice(0, n).forEach((id, i) => attempt(id, sigOf(ctrls[i])).then((r) => { ctrls.forEach((c, j) => j !== i && c.abort()); r.raced = ids.slice(0, n); res(r); },
        (e) => { if (e instanceof MinorRefusal || signal?.aborted) { ctrls.forEach((c) => c.abort()); rej(e); return; } skipped.push(id + ': ' + why(e)); last = e; if (--left === 0) rej(e); }));
    });
  } catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; }
  for (const id of ids.slice(n)) {
    try { return await attempt(id, withTimeout(signal, timeoutMs || FAST.timeoutMs)); }
    catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; skipped.push(id + ': ' + why(e)); last = e; }
  }
  throw last || new Error('감독 모델을 쓸 수 없어요 (xAI·Gemini·OpenRouter 키 필요)');
}
// Lazy per-app prompt (ChatGPT / Nano Banana / Grok) — only when the owner taps a handoff. Adult plans get a toned-down variant.
const HANDOFF_STYLE = {
  gpt: 'ChatGPT (GPT Image): natural prose, 110-170 words, start with "Using the attached photo as the reference for the person (same face, hair, identity),".',
  gemini: 'Gemini (Nano Banana): numbered imperative edit steps (1., 2., 3. …) applied to the attached photo, end with "Keep the same face, identity, hair and body proportions."',
  grok: 'Grok Imagine: concise vivid prompt, 30-60 words.',
};
export function handoffTemplate(d, target) {
  const p = d.prompt || '';
  return target === 'gpt' ? 'Using the attached photo as the reference for the person (same face, hair, identity), ' + p
    : target === 'gemini' ? (d.edit_instruction ? '1. ' + d.edit_instruction + '\n2. ' : '1. ') + p + '\nKeep the same face, identity, hair and body proportions.'
      : p.split(/\s+/).slice(0, 60).join(' ');
}
export async function writeHandoff(d, target, keys, { adult = false, signal } = {}) {
  const sys = `You rewrite an image prompt for one consumer app. ${HANDOFF_STYLE[target]}${adult ? ' The app has strict filters: tone it down to a tasteful, non-explicit version (implied, covered, artistic) with the SAME composition, pose, light and mood.' : ''} All people are adults. Output only the prompt text.`;
  for (const id of [grokOk(LLMS.grok) ? 'xai:' + LLMS.grok : 'xai:grok-4.7', 'gemini:gemini-3.5-flash']) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const t = (await chat(prov, model, [{ role: 'system', content: sys }, { role: 'user', content: `IDEA: ${d.idea_ko || ''}\nPROMPT: ${d.prompt}\n${d.edit_instruction ? 'EDIT: ' + d.edit_instruction : ''}` }], keys, withTimeout(signal, 20000), { temperature: 0.6, maxTokens: 500, effort: 'low' })).trim();
      if (t.length > 30 && !REFUSAL.test(t.slice(0, 120)) && !mentionsMinor(t.replace(NEG_MINOR, ''))) return { text: t, by: id };
    } catch (e) { if (signal?.aborted) throw e; }
  }
  return { text: adult ? '' : handoffTemplate(d, target), by: 'template' };
}
