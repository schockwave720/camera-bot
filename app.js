// 카메라 봇 — UI. Keys live only in this browser's localStorage.
import { DEFAULT_MODELS, PROVIDERS, RUNPOD_TEMPLATES, autoPick, listModels, transform } from './providers.js';

const $ = (id) => document.getElementById(id);
const LS = { keys: 'cb.keys', models: 'cb.models', modelsAt: 'cb.modelsAt', usage: 'cb.usage', pick: 'cb.pick', cap: 'cb.cap' };
const KEYP = ['wavespeed', 'xai', 'gemini', 'openrouter', 'nai', 'runpod'];
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));

const KEEP = ' Keep the same subject, identity, pose and composition, but fully apply the new style to the whole image.';
const STYLES = [
  ['🎨 명화/유화', 'Repaint this photo as a classical oil painting masterpiece in the style of Van Gogh, thick visible impasto brushstrokes, rich colors, canvas texture.'],
  ['💧 수채화', 'Turn this photo into a delicate watercolor painting, soft washes, paper texture, gentle bleeding edges.'],
  ['🌿 지브리풍', 'Transform this photo into a Studio Ghibli style hand-painted anime film still, soft cel shading, lush painted background.'],
  ['✨ 애니', 'Turn this photo into a modern Japanese anime illustration, clean line art, vibrant cel shading.'],
  ['🗯️ 카툰', 'Turn this photo into a bold western cartoon illustration, thick outlines, flat bright colors.'],
  ['🧸 픽사 3D', 'Turn this photo into a Pixar-style 3D animated movie still, soft global illumination, expressive stylized features.'],
  ['🌃 사이버펑크', 'Restyle this photo as a cyberpunk scene, neon magenta and cyan lighting, rain reflections, futuristic city details.'],
  ['✏️ 연필스케치', 'Turn this photo into a detailed graphite pencil sketch on white paper, cross-hatching, no color.'],
  ['📰 웹툰', 'Turn this photo into a Korean webtoon style digital illustration, clean lines, soft gradients.'],
  ['🖼️ 모네', 'Repaint this photo as a Claude Monet impressionist painting, dappled light, short broken brushstrokes.'],
  ['🏯 수묵화', 'Turn this photo into a traditional East Asian ink wash painting (sumi-e), expressive black ink on rice paper, subtle color accents.'],
  ['🧱 레고', 'Rebuild this photo as a LEGO brick diorama, plastic bricks and minifigure style, toy photography.'],
  ['📼 레트로', 'Restyle this photo as a 1980s retro synthwave poster, grainy film, sunset gradient.'],
  ['🏺 클레이', 'Turn this photo into a claymation stop-motion scene, handmade plasticine texture, fingerprints visible.'],
];
const NAI_TAGS = { '지브리풍': 'studio ghibli style, anime screencap, painted background', '애니': 'anime style, cel shading, clean lineart', '웹툰': 'webtoon, korean manhwa style', '카툰': 'cartoon, thick outlines, flat color' };

let keys = ls(LS.keys, {});
let models = ls(LS.models, DEFAULT_MODELS);
let src = null;      // { blob, b64, mime, dataUrl, width, height, resize }
let result = null;   // { blob, url, objectUrl, model, prompt }
let style = null;    // index into STYLES
let ctrl = null;
let stream = null, facing = 'environment';
let rec = null;

// ---------- boot ----------
renderStyles(); renderModels(); renderCost(); bindUI();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
refreshModels(false);
setInterval(() => refreshModels(false), 3 * 3600e3);
const qs = new URLSearchParams(location.search);
if (qs.get('shared')) loadShared();
if (qs.get('mode') === 'camera') openCam();
if (!KEYP.some((p) => keys[p])) setStatus('⚙️ 설정에서 API 키를 하나 이상 넣어 주세요 (WaveSpeed 추천: 장당 약 $0.03).');

function bindUI() {
  $('btnLive').onclick = openCam;
  $('fileGallery').onchange = (e) => e.target.files[0] && setSource(e.target.files[0]);
  $('fileCamera').onchange = (e) => e.target.files[0] && setSource(e.target.files[0]);
  $('camClose').onclick = closeCam; $('camShutter').onclick = snap; $('camFlip').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; openCam(); };
  $('btnMic').onclick = mic;
  $('btnGo').onclick = go;
  $('btnRefresh').onclick = () => refreshModels(true);
  $('model').onchange = () => lsSet(LS.pick, $('model').value);
  $('btnSettings').onclick = openSettings;
  $('btnHistory').onclick = openHistory;
  $('btnShare').onclick = share; $('btnSave').onclick = save; $('btnAgain').onclick = again;
  $('slider').oninput = (e) => { $('beforeWrap').style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`; };
  $('tplGeneric').onclick = () => { $('runpodTemplate').value = RUNPOD_TEMPLATES.generic; };
  $('tplComfy').onclick = () => { $('runpodTemplate').value = RUNPOD_TEMPLATES.comfyui; };
  $('saveSettings').onclick = saveSettings;
  $('wipeKeys').onclick = () => { if (confirm('이 기기에 저장된 모든 키를 지울까요?')) { keys = {}; lsSet(LS.keys, keys); $('dlgSettings').close(); renderModels(); } };
  $('histClear').onclick = async () => { if (confirm('기록을 모두 지울까요?')) { await dbClear(); openHistory(); } };
  $('instr').oninput = updateGo;
}

// ---------- styles / models ----------
function renderStyles() {
  const box = $('styles'); box.textContent = '';
  STYLES.forEach(([name], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
    b.onclick = () => { style = style === i ? null : i; [...box.children].forEach((c, j) => c.classList.toggle('on', j === style)); updateGo(); };
    box.appendChild(b);
  });
}
function renderModels() {
  const sel = $('model'); const prev = ls(LS.pick, 'auto'); sel.textContent = '';
  const add = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; sel.appendChild(o); };
  add('auto', '🤖 자동 선택 (저렴한 기본 · "고퀄"이라 쓰면 상위 모델)');
  const seen = new Set();
  for (const m of [...DEFAULT_MODELS, ...models]) {
    const p = m.id.split(':')[0];
    if (seen.has(m.id) || !keys[p] || (p === 'runpod' && !keys.runpodEndpoint)) continue;
    seen.add(m.id); add(m.id, (m.label || m.id) + (m.price ? ` · ~$${(+m.price).toFixed(3)}` : ''));
  }
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : 'auto';
}
async function refreshModels(force) {
  const last = ls(LS.modelsAt, 0); const today = new Date().toDateString();
  if (!force && last && new Date(last).toDateString() === today && Date.now() - last < 20 * 3600e3) return;
  const out = []; const errs = [];
  await Promise.all(['wavespeed', 'xai', 'gemini', 'openrouter'].map(async (p) => {
    if (!keys[p]) return;
    try { out.push(...await listModels(p, keys[p])); } catch (e) { errs.push(p + ': ' + e.message.slice(0, 80)); }
  }));
  if (out.length) { models = out; lsSet(LS.models, out); lsSet(LS.modelsAt, Date.now()); }
  renderModels();
  if (force) setStatus(errs.length ? '모델 목록 일부 실패\n' + errs.join('\n') : `모델 목록 갱신: ${out.length}개`, !!errs.length);
}

// ---------- source image ----------
async function setSource(blob) {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1536 / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
    const c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const jb = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const dataUrl = await blobToDataUrl(jb);
    src = { blob: jb, mime: 'image/jpeg', dataUrl, b64: dataUrl.split(',')[1], width: w, height: h,
      resize: async (W, H, type = 'image/png') => { const c2 = new OffscreenCanvas(W, H); const g = c2.getContext('2d'); coverDraw(g, bmp, W, H); const b = await c2.convertToBlob({ type }); const d = await blobToDataUrl(b); return { b64: d.split(',')[1], mime: type }; } };
    $('srcPreview').src = dataUrl; $('srcPreview').hidden = false;
    updateGo(); setStatus('사진 준비됨. 스타일을 고르거나 말해 주세요.');
  } catch (e) { setStatus('사진을 읽지 못했어요: ' + e.message, true); }
}
function coverDraw(g, bmp, W, H) { const s = Math.max(W / bmp.width, H / bmp.height); const w = bmp.width * s, h = bmp.height * s; g.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h); }
function blobToDataUrl(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
async function loadShared() {
  try {
    const c = await caches.open('cb-share'); const r = await c.match('shared-image');
    if (r) { await setSource(await r.blob()); await c.delete('shared-image'); }
    history.replaceState(null, '', location.pathname);
  } catch { /* ignore */ }
}

// ---------- live camera ----------

async function openCam() {
  closeStream();
  if (!navigator.mediaDevices?.getUserMedia) { $('fileCamera').click(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
    $('video').srcObject = stream; $('cam').hidden = false;
  } catch (e) { $('cam').hidden = true; setStatus('카메라 권한이 필요해요. 아래 "📷 기본카메라"를 눌러도 됩니다. (' + e.name + ')', true); }
}
function closeStream() { stream?.getTracks().forEach((t) => t.stop()); stream = null; }
function closeCam() { closeStream(); $('cam').hidden = true; }
async function snap() {
  const v = $('video'); const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0);
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); closeCam(); setSource(b);
}

// ---------- voice ----------

function mic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { setStatus('이 브라우저는 음성 입력을 지원하지 않아요. 키보드의 🎤 받아쓰기를 써 주세요.', true); return; }
  if (rec) { rec.stop(); return; }
  rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false;
  const base = $('instr').value ? $('instr').value + ' ' : '';
  rec.onresult = (e) => { $('instr').value = base + [...e.results].map((r) => r[0].transcript).join(''); updateGo(); };
  rec.onend = () => { $('btnMic').classList.remove('rec'); rec = null; };
  rec.onerror = (e) => setStatus('음성 인식 오류: ' + e.error, true);
  $('btnMic').classList.add('rec'); rec.start();
}

// ---------- run ----------
function buildPrompt() {
  const t = $('instr').value.trim();
  const st = style != null ? STYLES[style][1] : '';
  if (st && t) return st + ' Additional instruction from the user (may be Korean): ' + t + '.' + KEEP;
  if (st) return st + KEEP;
  return 'Edit this photo according to this instruction (may be Korean): "' + t + '". If it names an art style, fully restyle the whole image in that style while keeping the subject recognizable.';
}
function naiTags() {
  const n = style != null ? STYLES[style][0].replace(/^\S+\s/, '') : '';
  return [NAI_TAGS[n] || 'anime style, illustration', $('instr').value.trim(), 'masterpiece, best quality, very aesthetic'].filter(Boolean).join(', ');
}
function updateGo() { $('btnGo').disabled = !src || (style == null && !$('instr').value.trim()); }
async function go() {
  if (ctrl) { ctrl.abort(); return; }
  const prompt = buildPrompt();
  let id = $('model').value;
  if (id === 'auto') id = autoPick($('instr').value, keys);
  if (!id) { setStatus('사용할 수 있는 키가 없어요. ⚙️ 설정에서 키를 넣어 주세요.', true); return; }
  const meta = [...DEFAULT_MODELS, ...models].find((m) => m.id === id) || {};
  const u = usageToday(); const cap = +ls(LS.cap, 3);
  if (cap > 0 && u.usd + (+meta.price || 0) > cap) { setStatus(`오늘 비용 한도 $${cap} 도달. 설정에서 한도를 바꿀 수 있어요.`, true); return; }
  ctrl = new AbortController(); const t0 = Date.now();
  $('btnGo').textContent = '⏹ 취소'; setStatus(`⏳ ${meta.label || id} 로 변환 중…`);
  const tick = setInterval(() => setStatus(`⏳ ${meta.label || id} 로 변환 중… ${Math.round((Date.now() - t0) / 1000)}초`), 1000);
  try {
    const r = await transform(id, prompt, src, keys, { signal: ctrl.signal, single: meta.single, naiPrompt: naiTags() });
    let blob = r.blob;
    if (!blob && r.url) { try { blob = await (await fetch(r.url)).blob(); } catch { /* keep URL only */ } }
    if (result?.objectUrl) URL.revokeObjectURL(result.objectUrl);
    result = { blob, url: r.url, objectUrl: blob ? URL.createObjectURL(blob) : r.url, model: id, prompt };
    showResult(); addUsage(+meta.price || 0);
    setStatus(`✅ 완료 (${Math.round((Date.now() - t0) / 1000)}초)`);
    if (blob) dbAdd({ ts: Date.now(), model: id, instr: $('instr').value.trim(), style: style != null ? STYLES[style][0] : '', before: await thumb(src.blob), after: blob });
  } catch (e) {
    setStatus('❌ ' + e.message + (/HTTP 4(01|03)/.test(e.message) ? '\n→ 키를 확인해 주세요.' : /HTTP 4(00|22)|moderat|safety|blocked/i.test(e.message) ? '\n→ 다른 모델을 골라 다시 시도해 보세요.' : ''), true);
  } finally { clearInterval(tick); ctrl = null; $('btnGo').textContent = '✨ 변환하기'; }
}
function showResult() {
  $('imgBefore').src = src.dataUrl; $('imgAfter').src = result.objectUrl;
  $('slider').value = 0; $('beforeWrap').style.clipPath = 'inset(0 100% 0 0)';
  $('result').hidden = false; $('resMeta').textContent = '모델: ' + result.model + ' · 슬라이더로 전/후 비교';
  $('result').scrollIntoView({ behavior: 'smooth' });
}
function fileOf() { const ext = (result.blob?.type || 'image/jpeg').split('/')[1].replace('jpeg', 'jpg'); return new File([result.blob], `camera-bot-${Date.now()}.${ext}`, { type: result.blob.type }); }
async function share() {
  if (!result?.blob) { if (result?.url) window.open(result.url, '_blank', 'noopener'); return; }
  const f = fileOf();
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: '카메라 봇' }); } catch { /* cancelled */ } } else save();
}
function save() {
  if (!result) return; const a = document.createElement('a');
  a.href = result.objectUrl; a.download = result.blob ? fileOf().name : 'camera-bot.jpg'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}
async function again() { if (result?.blob) { await setSource(result.blob); window.scrollTo({ top: 0, behavior: 'smooth' }); } }

// ---------- usage ----------
function usageToday() { const u = ls(LS.usage, {}); const d = new Date().toDateString(); return u.day === d ? u : { day: d, usd: 0, n: 0 }; }
function addUsage(usd) { const u = usageToday(); u.usd += usd; u.n++; lsSet(LS.usage, u); renderCost(); }
function renderCost() { const u = usageToday(); $('cost').textContent = `오늘 ${u.n}장 · ~$${u.usd.toFixed(2)}`; }

// ---------- settings ----------
function openSettings() {
  const box = $('keyFields'); box.textContent = '';
  for (const p of KEYP) {
    const lab = document.createElement('label'); lab.textContent = PROVIDERS[p].label;
    const row = document.createElement('div'); row.className = 'keyrow';
    const inp = document.createElement('input'); inp.type = 'password'; inp.autocomplete = 'off'; inp.dataset.p = p;
    inp.placeholder = keys[p] ? '저장됨 ••••' + keys[p].slice(-4) + ' (바꾸려면 새로 입력)' : '키 붙여넣기';
    const sm = document.createElement('small'); sm.textContent = PROVIDERS[p].keyHelp;
    row.append(inp); lab.append(row, sm); box.append(lab);
  }
  $('runpodEndpoint').value = keys.runpodEndpoint || '';
  $('runpodTemplate').value = keys.runpodTemplate || RUNPOD_TEMPLATES.generic;
  $('dailyCap').value = ls(LS.cap, 3);
  $('dlgSettings').showModal();
}
function saveSettings() {
  document.querySelectorAll('#keyFields input').forEach((i) => { const v = i.value.trim(); if (v) keys[i.dataset.p] = v; i.value = ''; });
  keys.runpodEndpoint = $('runpodEndpoint').value.trim();
  const tpl = $('runpodTemplate').value.trim();
  if (tpl) { try { JSON.parse(tpl.replace(/\{\{\w+\}\}/g, '0')); keys.runpodTemplate = tpl; } catch { alert('RunPod 템플릿 JSON 형식이 올바르지 않아요'); } }
  lsSet(LS.keys, keys); lsSet(LS.cap, +$('dailyCap').value || 0);
  lsSet(LS.modelsAt, 0); refreshModels(false); renderModels(); setStatus('설정 저장됨');
}

// ---------- history (IndexedDB) ----------
function db() { return new Promise((res, rej) => { const r = indexedDB.open('camera-bot', 1); r.onupgradeneeded = () => r.result.createObjectStore('h', { keyPath: 'ts' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function tx(mode, fn) { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('h', mode); const out = fn(t.objectStore('h')); t.oncomplete = () => res(out.result ?? out); t.onerror = () => rej(t.error); }); }
async function dbAdd(item) {
  await tx('readwrite', (s) => s.put(item));
  const all = await tx('readonly', (s) => s.getAllKeys());
  if (all.length > 60) await tx('readwrite', (s) => all.slice(0, all.length - 60).forEach((k) => s.delete(k)));
}
const dbClear = () => tx('readwrite', (s) => s.clear());
async function openHistory() {
  const box = $('histList'); box.textContent = '';
  const items = (await tx('readonly', (s) => s.getAll())).reverse();
  if (!items.length) box.textContent = '아직 기록이 없어요.';
  for (const it of items) {
    const f = document.createElement('figure'); const im = document.createElement('img'); im.src = URL.createObjectURL(it.after); im.loading = 'lazy';
    const cap = document.createElement('figcaption'); cap.textContent = [it.style, it.instr].filter(Boolean).join(' ') || it.model;
    im.onclick = async () => { $('dlgHistory').close(); const before = it.before; src = src || null; await setSource(before); result = { blob: it.after, objectUrl: im.src, model: it.model }; showResult(); };
    f.append(im, cap); box.append(f);
  }
  if (!$('dlgHistory').open) $('dlgHistory').showModal();
}
async function thumb(blob) {
  const b = await createImageBitmap(blob); const s = Math.min(1, 768 / Math.max(b.width, b.height));
  const c = new OffscreenCanvas(Math.round(b.width * s), Math.round(b.height * s)); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}

// ---------- status ----------
function setStatus(t, err) { const s = $('status'); s.textContent = t; s.classList.toggle('err', !!err); }
