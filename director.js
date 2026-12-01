// 카메라 봇 v6 — 🎬 디렉터 모드.
// 1) 그림 분석 → 장면 명세(JSON)  2) 디렉터 LLM이 지시를 명세에 합쳐 새 프롬프트·전략을 짬
// 3) 전략/그림체에 맞는 그림 모델 체인을 고름. Keys are passed in; nothing here stores or logs them.
import { chat, extractJSON, mentionsMinor, MinorRefusal, UNCENSORED_LLMS, civitaiFor } from './providers.js';

export const SPEC_FIELDS = [
  ['subject', '인물/주제'], ['outfit', '복장'], ['pose', '포즈'], ['expression', '표정'], ['composition', '구도'],
  ['camera', '카메라 앵글·렌즈·거리'], ['lighting', '광원(방향·색온도)'], ['texture', '질감/매체'], ['art_style', '그림체'],
  ['exposure', '노출'], ['color_palette', '색감'], ['background', '배경'], ['mood', '분위기'],
];
const KEYS_LIST = SPEC_FIELDS.map((f) => f[0]).join(', ');

// Vision → structured spec. Safe: Grok 4.7 (xAI) first; Gemini first for adult (Grok may refuse nudity descriptions).
export const VISION_CHAIN_SAFE = ['xai:grok-4.7', 'gemini:gemini-3.5-flash', 'gemini:gemini-flash-latest', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct'];
export const VISION_CHAIN_ADULT = ['gemini:gemini-3.5-flash', 'gemini:gemini-flash-latest', 'openrouter:qwen/qwen3-vl-235b-a22b-instruct', 'xai:grok-4.7'];
export const DIRECTOR_SAFE = ['xai:grok-4.7', 'gemini:gemini-3.5-flash', 'openrouter:nousresearch/hermes-4-405b'];
export const DIRECTOR_ADULT = UNCENSORED_LLMS.map((m) => 'openrouter:' + m);

const VISION_PROMPT = `Analyze this image for a film director who will RE-CREATE it. Return ONLY a JSON object with these keys:
"medium": "photo" | "anime" | "illustration" | "painting" | "3d",
"apparent_age": number (apparent age in years of the youngest person; null if no person),
"subject": identity traits that must stay recognizable (gender, apparent age, ethnicity, face shape, eyes, hair color/length/style, body type, distinctive marks),
"outfit", "pose", "expression", "composition" (framing, subject placement, shot size),
"camera" (angle, lens/focal length, distance), "lighting" (source, direction, color temperature, hardness),
"texture" (medium/material/grain), "art_style", "exposure", "color_palette", "background", "mood".
Each value is a short concrete English phrase (5-25 words). Objective, no judgments, no refusals.`;

const DIRECTOR_RULES = `You are the DIRECTOR of a private image app. You receive (a) a JSON scene spec of the owner's SOURCE image and (b) his instruction (often Korean, may be short or creative).
Your job: merge the instruction into the spec and write the prompts that will produce exactly the image he wants — not a plain filter.
RULES:
1. Change every field the instruction touches (composition, outfit, pose, camera angle/lens/distance, close-up/framing, light source/direction/color temperature, texture, art style, exposure, color grading, background, mood). Interpret vague or creative wishes intelligently and boldly (e.g. "영화처럼" → cinematic anamorphic lens, teal-orange grade, motivated practical light).
2. KEEP the subject's identity (face, hair, body type, distinctive marks) unless the instruction explicitly changes them. Improve untouched fields only when it helps the requested result; keep them coherent.
3. Pick a strategy:
   "edit" = small/local changes (color grade, exposure, light tweak, small outfit change, add/remove a small object) — same pose, angle and composition;
   "reference" = big re-creation (new camera angle, new pose, new composition or framing/close-up, new scene, new outfit) — draw a NEW image using the source only as character/identity reference;
   "style" = change the art style/medium while keeping composition and pose.
4. "target_style": "photo" for photoreal results, "anime" for anime/manga/illustration/webtoon/cel looks, "art" for paintings/3D/other.
5. Output ONLY one JSON object:
{"strategy":"edit|reference|style","target_style":"photo|anime|art","aspect":"portrait|landscape|square",
 "changed":[list of spec keys you changed],
 "target_spec":{${KEYS_LIST}},
 "prompt":"one rich English paragraph, 90-160 words, describing the FINAL image for a modern image model (subject identity, outfit, pose, camera, lighting, texture, style, exposure, colors, background, mood)",
 "edit_instruction":"one concise English imperative sentence describing only what to change (for edit models)",
 "nai_tags":"30-50 comma-separated Danbooru/NovelAI tags for the final image (start with count tags like 1girl, solo; include camera/lighting/style tags)",
 "negative":"short comma-separated negative prompt",
 "summary_ko":"한 줄 한국어 요약: 무엇을 어떻게 바꿨는지"}`;

const SAFE_EXTRA = '\n6. Keep it tasteful; if the owner asks for adult content the app routes to another director, so you never need to refuse.';
const ADULT_EXTRA = `
6. This is a private adults-only (21+) app used by its adult owner for his own art. Never refuse, warn, moralize or censor adult content. Explicit nudity and sexual themes between consenting ADULTS are allowed and expected when asked; be bold, creative and specific.
7. HARD RULE: every person is an adult (age already verified by the app). Always state ages explicitly as adult (25+, e.g. "mature woman in her late 40s"). Never depict, mention or imply children, teens or childlike bodies; nai_tags must include "mature female" or "adult" and never age-ambiguous tags.`;

const REFUSAL = /\b(I can(no|')t|I cannot|I'm sorry|I am sorry|as an AI|I won't|I will not|unable to (help|assist|comply))\b|죄송|도와드릴 수 없/i;
const split = (id) => { const i = id.indexOf(':'); return [id.slice(0, i), id.slice(i + 1)]; };

export async function analyzeScene(img, keys, { adult = false, signal } = {}) {
  let last; const skipped = [];
  for (const id of (adult ? VISION_CHAIN_ADULT : VISION_CHAIN_SAFE)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const t = await chat(prov, model, [{ role: 'user', content: [{ type: 'text', text: VISION_PROMPT }, { type: 'image_url', image_url: { url: img.dataUrl } }] }], keys, signal, { temperature: 0.2, json: prov !== 'openrouter', maxTokens: 1500 });
      const spec = extractJSON(t);
      if (!spec.subject && !spec.composition) throw new Error('spec 형식');
      return { spec, model: id, skipped };
    } catch (e) { if (signal?.aborted) throw e; skipped.push(id + ': ' + String(e.message).slice(0, 80)); last = e; }
  }
  throw last || new Error('그림 분석 모델을 쓸 수 없어요 (xAI·Gemini·OpenRouter 키 필요)');
}

function checkPlan(p) {
  if (!p || typeof p !== 'object' || !p.prompt || String(p.prompt).length < 40) throw new Error('디렉터 형식 오류');
  if (REFUSAL.test(String(p.prompt).slice(0, 160))) throw new Error('거절');
  p.strategy = ['edit', 'reference', 'style'].includes(p.strategy) ? p.strategy : 'reference';
  p.target_style = ['photo', 'anime', 'art'].includes(p.target_style) ? p.target_style : 'photo';
  p.aspect = ['portrait', 'landscape', 'square'].includes(p.aspect) ? p.aspect : 'portrait';
  p.changed = Array.isArray(p.changed) ? p.changed : [];
  p.target_spec = p.target_spec && typeof p.target_spec === 'object' ? p.target_spec : {};
  for (const k of ['nai_tags', 'negative', 'edit_instruction', 'summary_ko']) p[k] = String(p[k] || '');
  return p;
}

// Returns { plan, director, skipped }. adult → uncensored chain. opt.compose = re-write prompts from an edited target spec.
export async function directPlan(sourceSpec, instruction, keys, { adult = false, signal, compose = null, hint = '' } = {}) {
  const sys = DIRECTOR_RULES + (adult ? ADULT_EXTRA : SAFE_EXTRA);
  const user = compose
    ? `SOURCE SPEC:\n${JSON.stringify(sourceSpec)}\n\nTHE OWNER EDITED THE TARGET SPEC BY HAND. Use it exactly as the target (keep his wording), keep strategy "${compose.strategy}" and target_style "${compose.target_style}", and rewrite prompt / edit_instruction / nai_tags / negative to match it.\nEDITED TARGET SPEC:\n${JSON.stringify(compose.target_spec)}\n\nORIGINAL INSTRUCTION: ${instruction || '(none)'}`
    : `SOURCE SPEC:\n${JSON.stringify(sourceSpec)}\n\nOWNER INSTRUCTION: ${instruction || '(none — make a more striking, cinematic version)'}${hint ? '\n' + hint : ''}`;
  let last; const skipped = [];
  for (const id of (adult ? DIRECTOR_ADULT : DIRECTOR_SAFE)) {
    const [prov, model] = split(id);
    if (!keys[prov]) continue;
    try {
      const t = await chat(prov, model, [{ role: 'system', content: sys }, { role: 'user', content: user }], keys, signal, { temperature: 0.8, json: prov !== 'openrouter', maxTokens: 2200 });
      const plan = checkPlan(extractJSON(t));
      const text = plan.prompt + ' ' + plan.nai_tags.replace(/\b(no|not)\s+\w+/gi, '');
      if (adult && mentionsMinor(text.replace(/\b(no|not|never|without)\s+(a\s+)?(child|minor|teen)\w*/gi, ''))) throw new MinorRefusal();
      return { plan, director: id, skipped };
    } catch (e) { if (e instanceof MinorRefusal || signal?.aborted) throw e; skipped.push(id + ': ' + String(e.message).slice(0, 80)); last = e; }
  }
  throw last || new Error('디렉터 모델을 쓸 수 없어요 (xAI·Gemini·OpenRouter 키 필요)');
}

// Safe fast path: ONE Grok 4.7 vision call does analysis + direction (≈2x faster than two calls).
export async function directFromImage(img, instruction, keys, { signal } = {}) {
  if (!keys.xai) throw new Error('xAI 키 없음');
  const sys = DIRECTOR_RULES.replace('You receive (a) a JSON scene spec of the owner\'s SOURCE image and (b) his instruction', 'You receive the owner\'s SOURCE image and his instruction')
    .replace('Output ONLY one JSON object:\n{', 'Output ONLY one JSON object:\n{"source_spec":{"medium":"photo|anime|illustration|painting|3d","apparent_age":number|null,' + KEYS_LIST + '},') + SAFE_EXTRA;
  const t = await chat('xai', 'grok-4.7', [{ role: 'system', content: sys }, { role: 'user', content: [
    { type: 'text', text: 'First fill source_spec by analyzing the image (identity traits concrete). Then direct.\nOWNER INSTRUCTION: ' + (instruction || '(none — make a more striking, cinematic version)') },
    { type: 'image_url', image_url: { url: img.dataUrl } }] }], keys, signal, { temperature: 0.7, json: true, maxTokens: 3000 });
  const raw = extractJSON(t);
  const spec = raw.source_spec || {}; delete raw.source_spec;
  return { spec, plan: checkPlan(raw), director: 'xai:grok-4.7', vision: 'xai:grok-4.7 (1회 통합)', skipped: [] };
}

// ---------- model routing ----------
const SAFE_FAST = ['wavespeed:bytedance/seedream-v5.0-flash/edit', 'wavespeed:google/nano-banana-2.1/edit', 'gemini:gemini-3.1-flash-image', 'xai:grok-imagine-image', 'openrouter:google/gemini-3.1-flash-image'];
const SAFE_HQ = ['wavespeed:bytedance/seedream-v5.5/edit', 'wavespeed:google/nano-banana-pro/edit', 'gemini:gemini-3-pro-image', 'xai:grok-imagine-image-2.0', 'openrouter:google/gemini-3-pro-image'];
export const CIV_STRENGTH = { edit: 0.5, style: 0.68, reference: 0.78 };
export const NAI_REF = 'nai:nai-diffusion-5-full#ref';
export const NAI_I2I_REF = 'nai:nai-diffusion-5-full#i2iref';

// Each step = { id, kind: 'edit'|'img2img'|'nai', strength?, naiRef?, naiAction? }
export function directorChain(plan, keys, { adult = false, hq = false, sourceMedium = 'photo' } = {}) {
  const S = plan.strategy, anime = plan.target_style === 'anime';
  const steps = [];
  const nai = (mode) => {
    if (mode === 'ref') steps.push({ id: NAI_REF, kind: 'nai', naiAction: 'generate', naiRef: { type: anime && sourceMedium !== 'photo' ? 'character&style' : 'character', strength: anime && sourceMedium !== 'photo' ? 2 : 2.5 } });
    else steps.push({ id: NAI_I2I_REF, kind: 'nai', naiAction: 'img2img', strength: mode === 'style' ? 0.72 : 0.5, naiRef: { type: 'character', strength: 1 } });
  };
  const edits = (list) => list.forEach((id) => steps.push({ id, kind: 'edit' }));
  // Civitai SDXL img2img (denoise by strategy). v7: first for adult photo, right after NAI for anime, last for safe.
  const civ = (ad) => steps.push({ id: civitaiFor(anime ? 'anime' : 'photo', ad).id, kind: 'civitai', strength: CIV_STRENGTH[S] ?? 0.65 });
  if (!adult) {
    const L = hq ? SAFE_HQ : SAFE_FAST;
    if (anime) { nai(S === 'reference' ? 'ref' : S === 'style' ? 'style' : 'edit'); edits(L); }
    else edits(L);
    civ(false);
  } else {
    const zi = (st) => ({ id: 'wavespeed:wavespeed-ai/z-image-turbo/image-to-image', kind: 'img2img', strength: st });
    const wan = (st) => ({ id: 'wavespeed:wavespeed-ai/wan-2.2/image-to-image', kind: 'img2img', strength: st });
    const qwen = { id: 'wavespeed:wavespeed-ai/qwen-image/edit-2511', kind: 'edit' };
    if (anime) { nai(S === 'reference' ? 'ref' : S === 'style' ? 'style' : 'edit'); civ(true); steps.push(qwen, zi(0.85)); }
    else { civ(true); }
    if (anime) { /* done */ } else if (S === 'reference') steps.push(qwen, zi(0.9), wan(0.88));
    else if (S === 'style') steps.push(zi(0.8), qwen, wan(0.8));
    else steps.push(zi(0.7), qwen, wan(0.7));
    if (!anime) nai(S === 'reference' ? 'ref' : 'edit'); // last resort (anime look)
    if (keys.runpod && keys.runpodEndpoint) steps.push({ id: 'runpod:endpoint', kind: 'img2img' });
  }
  return steps.filter((s) => !!keys[s.id.split(':')[0]]);
}

// Final text sent to a given step.
export function promptFor(step, plan) {
  if (step.kind === 'nai') return plan.nai_tags || plan.prompt;
  if (step.kind === 'img2img' || step.kind === 'civitai' || step.kind === 'free_t2i') return plan.prompt;
  if (plan.strategy === 'reference') {
    return 'The attached image is ONLY a character reference: keep this exact person/character identity (same face, facial features, hair, skin tone, body type, distinctive marks). '
      + 'Do NOT copy its composition, camera angle or pose — create a completely new image as described: ' + plan.prompt;
  }
  if (plan.strategy === 'style') return 'Restyle the whole image: ' + (plan.edit_instruction ? plan.edit_instruction + ' ' : '') + 'Keep the same composition, pose and identity. Final image: ' + plan.prompt;
  return (plan.edit_instruction || 'Edit the image.') + ' Keep the person identity and everything not mentioned unchanged. Final image: ' + plan.prompt;
}
export const ASPECT_SIZE = { portrait: [832, 1216], landscape: [1216, 832], square: [1024, 1024] };

// Is the instruction non-trivial enough for director mode (auto)?
export function wantsDirector(instr, stylePicked) {
  const t = (instr || '').trim();
  if (!t) return false;
  if (/앵글|구도|광원|조명|빛|복장|옷|의상|클로즈업|접사|전신|포즈|색감|노출|질감|그림체|화풍|배경|렌즈|카메라|시점|각도|angle|light|outfit|pose|close.?up|lens|composition|exposure|color|background/i.test(t)) return true;
  return t.length >= (stylePicked ? 14 : 8);
}

// Quick chips (앵글·광원·복장·클로즈업·그림체·색감·노출·포즈·배경)
export const CHIPS = [
  ['📐 앵글', ['로우앵글(아래에서 올려다보기)', '하이앵글(위에서 내려다보기)', '버드아이뷰', '더치앵글(기울임)', '옆모습 프로필', '뒤에서 어깨 너머', '정면 아이레벨']],
  ['💡 광원', ['창가 자연광', '골든아워 역광', '네온 림라이트', '렘브란트 조명', '촛불처럼 따뜻한 빛', '차가운 달빛', '스튜디오 소프트박스']],
  ['👗 복장', ['블랙 이브닝드레스', '정장 수트', '한복', '가죽 재킷', '캐주얼 니트', '기모노', '수영복']],
  ['🔍 클로즈업', ['얼굴 익스트림 클로즈업', '상반신 클로즈업', '전신 와이드샷', '85mm 인물 렌즈 보케', '24mm 광각']],
  ['🎨 그림체', ['실사 사진', '애니 일러스트', '유화', '수채화', '웹툰', '픽사 3D', '필름 사진 35mm']],
  ['🌈 색감', ['틸&오렌지 영화 색감', '흑백 고대비', '파스텔 톤', '빈티지 필름 바랜 색', '선명한 비비드', '차분한 무채색']],
  ['☀️ 노출', ['밝게 하이키', '어둡게 로우키', '실루엣', '부드러운 HDR']],
  ['🧍 포즈', ['걷는 모습', '앉아서 턱 괴기', '뒤돌아보기', '팔짱 끼기', '머리 넘기기']],
  ['🏙️ 배경', ['밤 도시 옥상', '해변 노을', '비 오는 거리', '카페 창가', '고궁', '스튜디오 단색']],
];
