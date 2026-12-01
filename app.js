// 카메라 봇 — UI. Keys live in memory after PIN unlock; localStorage holds only AES-GCM ciphertext.
import { chat, DEFAULT_MODELS, PROVIDERS, RUNPOD_TEMPLATES, autoPick, listModels, transform, isAdultRequest, mentionsMinor, rewriteAdultPrompt, adultChain, MinorRefusal, FILTER_RE, civitaiMeta, CIV_REGISTRY, hasKey } from './providers.js';
import { loadCatalog, refreshCivCatalog, refreshLLMs, catalogInfo, FREE_INFO } from './catalog.js';
import { EMBEDDED_VAULT } from './keys.enc.js';
import { analyzeScene, directPlan, directFromImage, directorChain, promptFor, wantsDirector, CHIPS, SPEC_FIELDS, ASPECT_SIZE, CIV_STRENGTH } from './director.js';
import { directAuteur, fastAuteur, writeHandoff, handoffTemplate, FAST, stepsFromDecision, critiqueResult, explicitMemories, mergeMemory, PERSONAS, catalogEntry, SITUATIONS, LLMS, wantsNAI } from './auteur.js';

const $ = (id) => document.getElementById(id);
const LS = { vault: 'cb.vault', keys: 'cb.keys', models: 'cb.models', modelsAt: 'cb.modelsAt', usage: 'cb.usage', pick: 'cb.pick', cap: 'cb.cap', adult: 'cb.adult', adultOk: 'cb.adultOk', director: 'cb.director2', civMode: 'cb.civMode', persona: 'cb.persona', personaCustom: 'cb.personaCustom', mem: 'cb.dirMem', freeFirst: 'cb.freeFirst', advOpen: 'cb.advOpen', moreOpen: 'cb.moreOpen', deep: 'cb.deep', crit: 'cb.crit', hq: 'cb.hq' };
const KEYP = ['wavespeed', 'xai', 'gemini', 'openrouter', 'nai', 'runpod', 'civitai'];
const DEFAULT_PIN = '9508';
const PIN_RE = /^\d{4,}$/;
const PIN_NEED = 'PIN은 숫자 4자리 이상으로 정해 주세요';
const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const lsSet = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- toast / clipboard ----------
function toast(t) {
  const e = $('toast'); e.textContent = t; e.classList.add('show');
  clearTimeout(e._t); e._t = setTimeout(() => e.classList.remove('show'), 2600);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return 'clipboard'; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    ta.setSelectionRange(0, ta.value.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    if (ok) return 'fallback';
    throw new Error('copy failed');
  }
}

// ---------- PIN crypto: PBKDF2-SHA256 31만 회 → AES-GCM 256 ----------
// Same format as the #ek= setup link. PIN is never written to storage or the URL.
const PBKDF2_ITERS = 310000;
const b64u = {
  enc(u8) {
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  },
  dec(s) {
    const pad = s.length % 4 === 2 ? '==' : s.length % 4 === 3 ? '=' : '';
    return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad), (c) => c.charCodeAt(0));
  },
};
async function pinKey(pin, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: PBKDF2_ITERS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function sealKeys(obj, pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await pinKey(pin, salt), new TextEncoder().encode(JSON.stringify(obj))));
  const out = new Uint8Array(1 + 16 + 12 + ct.length); out[0] = 1; out.set(salt, 1); out.set(iv, 17); out.set(ct, 29);
  return b64u.enc(out);
}
async function openKeys(tok, pin) {
  const u = b64u.dec(tok); if (u[0] !== 1) throw new Error('형식 오류');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(17, 29) }, await pinKey(pin, u.slice(1, 17)), u.slice(29));
  return JSON.parse(new TextDecoder().decode(pt));
}

const INAPP_RE = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i;
const isInApp = () => INAPP_RE.test(navigator.userAgent);
function chromeIntent(url) {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}
function showInAppBanner() {
  if (!isInApp()) return;
  const b = $('inAppBanner'); b.hidden = false;
  const url = location.href;
  const android = /Android/i.test(navigator.userAgent);
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (android) { const a = $('btnOpenChrome'); a.hidden = false; a.href = chromeIntent(url); }
  if (ios || !android) $('btnCopyPage').hidden = false;
}

// ---------- in-memory session (never sessionStorage / never plaintext localStorage) ----------
let keys = {};
let sessionPin = null;
let unlocked = false;
let pinFails = 0;
let autoLockMs = 30 * 60 * 1000;
let hideTimer = null;
let testHidden = null;
let pinWait = null;

function hasVault() { return !!localStorage.getItem(LS.vault); }
function ekTok() {
  const m = location.hash.match(/[#&]ek=([^&]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
function plaintextKeys() {
  const k = ls(LS.keys, null);
  if (!k || typeof k !== 'object') return null;
  if (KEYP.some((p) => typeof k[p] === 'string' && k[p]) || k.runpodEndpoint) return k;
  localStorage.removeItem(LS.keys);
  return null;
}
async function persistVault(pin, nextKeys) {
  const tok = await sealKeys(nextKeys, pin);
  localStorage.setItem(LS.vault, tok);
  localStorage.removeItem(LS.keys);
  sessionPin = pin;
  keys = nextKeys;
  unlocked = true;
}
function pinDelayMs(fails) {
  if (fails < 5) return 0;
  return Math.min(30000, 1000 * (2 ** (fails - 5)));
}
function pageHidden() { return testHidden == null ? document.hidden : testHidden; }
function onVis() {
  clearTimeout(hideTimer);
  hideTimer = null;
  if (!unlocked || !(hasVault() || EMBEDDED_VAULT)) return;
  if (pageHidden()) {
    hideTimer = setTimeout(() => {
      if (pageHidden() && unlocked) lockSession('오래 자리를 비워 자동으로 잠겼어요. PIN을 입력해 주세요.');
    }, autoLockMs);
  }
}
document.addEventListener('visibilitychange', onVis);

function promptPin({ title, hint, prefill = '', showInApp = false, allowCancel = true, kind = 'decrypt', validate }) {
  return new Promise((resolve) => {
    if (pinWait) { const prev = pinWait; pinWait = null; prev.resolve(null); }
    let settled = false;
    const finish = (v) => { if (settled) return; settled = true; pinWait = null; resolve(v); };
    $('pinTitle').textContent = title;
    $('pinHint').textContent = hint;
    $('pinInAppHint').hidden = !showInApp;
    $('pinCancel').hidden = !allowCancel;
    $('pinIn').disabled = false;
    $('pinIn').value = prefill;
    $('pinOk').disabled = false;
    $('pinMsg').textContent = '';
    const go = async () => {
      const pin = $('pinIn').value.trim();
      if (!pin) return;
      if (kind === 'decrypt' && pinFails >= 5) {
        const wait = pinDelayMs(pinFails);
        $('pinOk').disabled = true;
        $('pinIn').disabled = true;
        const end = Date.now() + wait;
        while (Date.now() < end) {
          $('pinMsg').textContent = `잠시만 기다려 주세요 (${Math.ceil((end - Date.now()) / 1000)}초)`;
          await sleep(Math.min(250, end - Date.now()));
        }
        $('pinIn').disabled = false;
      }
      $('pinOk').disabled = true;
      $('pinMsg').textContent = kind === 'create' ? '저장하는 중…' : '🔓 여는 중…';
      try {
        const data = await validate(pin);
        pinFails = 0;
        $('pinIn').value = '';
        finish({ pin, data });
        if ($('dlgPin').open) $('dlgPin').close();
      } catch (e) {
        if (kind === 'decrypt') {
          pinFails++;
          const wait = pinDelayMs(pinFails);
          $('pinMsg').textContent = pinFails >= 5
            ? `❌ PIN이 맞지 않아요 (${pinFails}회). 다음 시도는 ${Math.ceil(wait / 1000)}초 후에 할 수 있어요.`
            : `❌ PIN이 맞지 않아요 (${pinFails}회)`;
        } else {
          $('pinMsg').textContent = '❌ ' + (e.message || '다시 입력해 주세요');
        }
        $('pinOk').disabled = false;
      }
    };
    pinWait = { resolve: finish, go, kind };
    if (!$('dlgPin').open) $('dlgPin').showModal();
    setTimeout(() => $('pinIn').focus(), 50);
  });
}

function lockSession(msg) {
  if (ctrl) { try { ctrl.abort(); } catch { /* ignore */ } ctrl = null; }
  keys = {};
  sessionPin = null;
  unlocked = false;
  closeCam();
  for (const id of ['dlgSettings', 'dlgChangePin', 'dlgHistory']) {
    try { if ($(id).open) $(id).close(); } catch { /* ignore */ }
  }
  $('btnLock').hidden = true;
  renderModels();
  setStatus(msg || '잠겼어요. PIN을 입력해 주세요.');
  if (!$('dlgPin').open) unlockSession();
}

async function unlockWith(tok, { title, hint, prefill = '' }) {
  if (!tok) return false;
  const r = await promptPin({
    title,
    hint,
    prefill,
    kind: 'decrypt',
    validate: (pin) => openKeys(tok, pin),
  });
  if (!r) { setStatus('잠겨 있어요. 키를 쓰려면 PIN을 입력해 주세요.'); return false; }
  keys = r.data;
  sessionPin = r.pin;
  unlocked = true;
  $('btnLock').hidden = false;
  renderModels(); refreshModels(false); renderCost();
  setStatus('잠금이 해제됐어요. 사진을 찍거나 골라 주세요.');
  return true;
}
async function unlockSession() {
  if (hasVault()) {
    return unlockWith(localStorage.getItem(LS.vault), {
      title: '🔒 잠금 해제',
      hint: '이 기기에 저장해 둔 키를 쓰려면 PIN을 입력해 주세요.',
    });
  }
  if (EMBEDDED_VAULT) {
    return unlockWith(EMBEDDED_VAULT, {
      title: '🔒 잠금 해제',
      hint: 'PIN을 입력하면 바로 그림을 만들 수 있어요.',
      prefill: DEFAULT_PIN,
    });
  }
  return false;
}
async function unlockVault() { return unlockSession(); }

async function migratePlain(plain) {
  const r = await promptPin({
    title: '🔒 키 암호화',
    hint: '예전에 저장된 키를 PIN으로 암호화합니다. 다음부터는 이 PIN으로 잠금을 해제해 주세요. 숫자 4자리 이상.',
    prefill: DEFAULT_PIN,
    kind: 'create',
    validate: async (p) => { if (!PIN_RE.test(p)) throw new Error(PIN_NEED); return true; },
  });
  if (!r) { setStatus('키를 쓰려면 PIN을 정해서 암호화해 주세요.', true); return false; }
  await persistVault(r.pin, plain);
  $('btnLock').hidden = false;
  renderModels(); refreshModels(false); renderCost();
  setStatus('키가 암호화되어 저장됐어요. 이제 사진을 찍거나 고를 수 있어요.');
  toast('기존 키를 암호화해서 저장했어요');
  return true;
}

function collectSetup() {
  const k = { ...keys };
  document.querySelectorAll('#keyFields input').forEach((i) => { const v = i.value.trim(); if (v) k[i.dataset.p] = v; });
  const ep = $('runpodEndpoint')?.value.trim(); if (ep) k.runpodEndpoint = ep;
  const tpl = $('runpodTemplate')?.value.trim(); if (tpl) k.runpodTemplate = tpl;
  return { keys: k, pick: $('model')?.value || ls(LS.pick, 'auto'), cap: +($('dailyCap')?.value) || ls(LS.cap, 3) };
}
async function applySetup(j, pin) {
  let next = {};
  if (j.keys && typeof j.keys === 'object') next = { ...j.keys };
  else {
    for (const p of KEYP) if (typeof j[p] === 'string' && j[p].trim()) next[p] = j[p].trim();
    if (j.runpodEndpoint) next.runpodEndpoint = j.runpodEndpoint;
    if (j.runpodTemplate) next.runpodTemplate = j.runpodTemplate;
  }
  if (j.pick) lsSet(LS.pick, j.pick);
  if (j.cap != null && j.cap !== '') lsSet(LS.cap, +j.cap);
  lsSet(LS.modelsAt, 0);
  await persistVault(pin, next);
  $('btnLock').hidden = false;
  renderModels(); refreshModels(false); renderCost();
  return KEYP.filter((p) => keys[p]).length;
}
async function makeSetupUrl() {
  if (!$('setLinkOn').checked) { toast('먼저 설정 링크 만들기를 켜 주세요'); return null; }
  if (!unlocked) { toast('먼저 PIN으로 잠금을 풀어 주세요'); return null; }
  const pin = $('setPin').value.trim();
  if (!PIN_RE.test(pin)) { toast(PIN_NEED); $('setPin').focus(); return null; }
  const payload = collectSetup();
  const n = KEYP.filter((p) => payload.keys[p]).length;
  if (!n) { toast('키를 먼저 입력하거나 저장해 주세요'); return null; }
  return { url: location.origin + location.pathname + '#ek=' + await sealKeys(payload, pin), n };
}
async function onCopySetup() {
  const r = await makeSetupUrl(); if (!r) return;
  try { await copyText(r.url); toast(`🔒 PIN 잠금 링크 복사됨 (키 ${r.n}개) — PIN은 따로 알려 주세요`); }
  catch { toast('복사에 실패했어요. 📤 공유를 이용해 주세요.'); }
}
async function onShareSetup() {
  const r = await makeSetupUrl(); if (!r) return;
  if (navigator.share) {
    try {
      await navigator.share({ title: '카메라 봇 설정', text: 'PIN은 따로 알려 주세요. 단톡·SNS에는 올리지 마세요.', url: r.url });
      toast('📤 설정 링크를 공유 창으로 보냈어요 — PIN은 따로 알려 주세요');
      return;
    } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await copyText(r.url); toast(`🔒 PIN 잠금 링크 복사됨 (키 ${r.n}개) — PIN은 따로 알려 주세요`); }
  catch { toast('공유에 실패했어요'); }
}
async function handleSetupLink() {
  const tok = ekTok();
  if (!tok) return false;
  window.__pinPending = true;
  const r = await promptPin({
    title: '🔒 설정 링크 열기',
    hint: '따로 알려 준 PIN을 입력하면 이 기기에 API 키가 암호화되어 저장돼요.',
    showInApp: isInApp(),
    kind: 'decrypt',
    validate: (pin) => openKeys(tok, pin),
  });
  window.__pinPending = false;
  if (!r) return false;
  try {
    const n = await applySetup(r.data, r.pin);
    history.replaceState(null, '', location.pathname + location.search);
    toast(`✅ 키 ${n}개가 이 기기에 암호화되어 저장됐어요`);
    setStatus('설정 링크에서 키가 저장됐어요');
    return true;
  } catch (e) {
    setStatus('설정 링크를 적용하지 못했어요: ' + e.message, true);
    return false;
  }
}
window.addEventListener('hashchange', () => { if (/[#&]ek=/.test(location.hash)) handleSetupLink(); });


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

let civRefreshing = null;
let models = ls(LS.models, DEFAULT_MODELS);
let sessionTurns = []; let prevResultImg = null; let lastCritique = null;
try { sessionTurns = JSON.parse(sessionStorage.getItem('cb.dirSession') || '[]'); } catch { sessionTurns = []; }
let src = null;      // { blob, b64, mime, dataUrl, width, height, resize }
let result = null;   // { blob, url, objectUrl, model, prompt }
let style = null;    // index into STYLES
let ctrl = null;
let stream = null, facing = 'environment';
let rec = null;

// ---------- boot ----------
async function bootKeys() {
  if (ekTok()) {
    const imported = await handleSetupLink();
    if (imported) return true;
  }
  if (hasVault()) return unlockSession();
  const plain = plaintextKeys();
  if (plain) return migratePlain(plain);
  if (EMBEDDED_VAULT) return unlockSession();
  unlocked = true;
  return true;
}
function boot() {
  renderStyles(); renderModels(); renderCost(); bindUI();
  loadCatalog().then(() => { renderModels(); renderCatInfo(); }).catch(() => {});
  showInAppBanner();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  setInterval(() => { if (unlocked) refreshModels(false); }, 3 * 3600e3);
  bootKeys().then((ready) => {
    const qs = new URLSearchParams(location.search);
    if (ready && qs.get('shared')) loadShared();
    if (ready && qs.get('mode') === 'camera' && !window.__pinPending) openCam();
    if (ready && unlocked && !KEYP.some((p) => keys[p]) && !hasVault()) {
      setStatus('⚙️ 설정에서 API 키를 하나 이상 넣어 주세요 (WaveSpeed 추천: 장당 약 $0.03).');
    }
  });
}
boot();

// Test hooks expose no key material.
window.__cbTest = {
  setAutoLockMs: (ms) => { autoLockMs = +ms; },
  getAutoLockMs: () => autoLockMs,
  setHidden: (v) => { testHidden = v; onVis(); },
  isUnlocked: () => unlocked,
  hasVault: () => hasVault(),
  memoryProviders: () => KEYP.filter((p) => !!keys[p]),
  last4: (p) => (keys[p] ? keys[p].slice(-4) : ''),
  lock: () => lockSession(),
  hasSource: () => !!src,
  sourceSize: () => (src ? [src.width, src.height] : null),
  lastRun: () => lastRun,
  subPrompt: () => subPrompt(),
  subLinks: () => ({ chatgpt: $('subChatGPT').href, gemini: $('subGemini').href, grok: $('subGrok').href }),
};

function bindUI() {
  $('btnPaste').onclick = pasteFromClipboard;
  document.addEventListener('paste', onPaste);
  bindDrop();
  $('adultMode').value = ls(LS.adult, 'auto');
  $('adultMode').onchange = () => lsSet(LS.adult, $('adultMode').value);
  $('pasteZone').addEventListener('input', () => { $('pasteZone').textContent = PASTE_HINT; });
  $('fileGallery').onchange = (e) => e.target.files[0] && setSource(e.target.files[0]);
  // v11: ONE photo input (no capture attr → phones offer camera + gallery in one chooser). Advanced controls live under ⚙️ 고급.
  $('advanced').open = !!ls(LS.advOpen, false);
  $('advanced').addEventListener('toggle', () => lsSet(LS.advOpen, $('advanced').open));
  // v12: calm screen — the result shows image + one line + 3 buttons; sheet/prompts/compare/handoff live under 자세히 (state remembered).
  $('more').open = !!ls(LS.moreOpen, false);
  $('more').addEventListener('toggle', () => { lsSet(LS.moreOpen, $('more').open); if ($('more').open) prefetchHandoffs(); });
  for (const [id, k] of [['deepThink', LS.deep], ['critOn', LS.crit], ['hqOn', LS.hq]]) { $(id).checked = !!ls(k, false); $(id).onchange = () => lsSet(k, $(id).checked); }
  $('btnRetry').onclick = retry; $('btnTweak').onclick = tweak;
  $('btnUncensor').onclick = () => goAuteur({}, { uncensor: true });
  $('btnSubUncensor').onclick = () => goAuteur({}, { uncensor: true });
  $('camClose').onclick = closeCam; $('camShutter').onclick = snap; $('camFlip').onclick = () => { facing = facing === 'environment' ? 'user' : 'environment'; openCam(); };
  $('btnMic').onclick = mic;
  $('btnGo').onclick = go;
  $('btnPlanOnly').onclick = () => go({ planOnly: true });
  $('btnRegen').onclick = regen;
  $('civMode').value = ls(LS.civMode, 'auto');
  $('civMode').onchange = () => lsSet(LS.civMode, $('civMode').value);
  $('directorMode').value = ls(LS.director, 'ai');
  bindAuteur();
  $('directorMode').onchange = () => lsSet(LS.director, $('directorMode').value);
  $('btnSubShare').onclick = subShare;
  $('btnSubCopy').onclick = async () => { try { await ensureHandoff('gpt'); await copyText(subPrompt()); toast('📋 프롬프트를 복사했어요'); } catch { toast('복사 실패'); } };
  for (const [id, t] of [['subChatGPT', 'gpt'], ['subGemini', 'gemini'], ['subGrok', 'grok']]) $(id).addEventListener('click', () => { copyText(subPrompt(t)).then(() => toast('📋 ' + ({ gpt: 'ChatGPT', gemini: 'Gemini(Nano Banana)', grok: 'Grok Imagine' })[t] + '용 프롬프트 복사됨 → 앱에서 붙여넣고 사진을 📎 첨부하세요')).catch(() => {}); });
  renderChips();
  $('btnRefresh').onclick = () => refreshModels(true);
  $('model').onchange = () => lsSet(LS.pick, $('model').value);
  $('btnSettings').onclick = async () => {
    if (!unlocked && (hasVault() || EMBEDDED_VAULT)) { if (!await unlockSession()) return; }
    openSettings();
  };
  $('btnLock').onclick = () => lockSession();
  $('btnHistory').onclick = openHistory;
  $('btnShare').onclick = share; $('btnSave').onclick = save; $('btnAgain').onclick = again;
  $('slider').oninput = (e) => { $('beforeWrap').style.clipPath = `inset(0 ${100 - e.target.value}% 0 0)`; };
  $('tplGeneric').onclick = () => { $('runpodTemplate').value = RUNPOD_TEMPLATES.generic; };
  $('tplComfy').onclick = () => { $('runpodTemplate').value = RUNPOD_TEMPLATES.comfyui; };
  $('saveSettings').onclick = saveSettings;
  $('btnChangePin').onclick = openChangePin;
  $('pinChangeOk').onclick = confirmChangePin;
  $('pinChangeCancel').onclick = () => $('dlgChangePin').close();
  $('wipeKeys').onclick = wipeKeys;
  $('histClear').onclick = async () => { if (confirm('기록을 모두 지울까요?')) { await dbClear(); openHistory(); } };
  $('instr').oninput = updateGo;
  $('setLinkOn').onchange = () => {
    $('linkBox').hidden = !$('setLinkOn').checked;
    if ($('setLinkOn').checked && navigator.share) $('btnShareLink').hidden = false;
  };
  $('btnSetupLink').onclick = onCopySetup;
  $('btnShareLink').onclick = onShareSetup;
  $('btnCopyPage').onclick = async () => {
    try { await copyText(location.href); toast('📋 링크를 복사했어요. 크롬/사파리 주소창에 붙여 넣으세요'); }
    catch { toast('복사에 실패했어요. 주소창의 링크를 길게 눌러 복사해 주세요'); }
  };
  $('pinOk').onclick = () => pinWait?.go();
  $('pinIn').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); pinWait?.go(); } };
  $('pinCancel').onclick = () => {
    $('pinIn').value = '';
    if ($('dlgPin').open) $('dlgPin').close();
  };
  $('dlgPin').addEventListener('close', () => {
    if (pinWait) {
      const w = pinWait; pinWait = null;
      w.resolve(null);
    }
  });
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
  add('auto', '🎬 AI 감독이 고름 (기본) · 직접 고르면 그 모델 고정');
  const seen = new Set();
  for (const m of allModels()) {
    const p = m.id.split(':')[0];
    if (seen.has(m.id) || !hasKey(p, keys) || (p === 'runpod' && !keys.runpodEndpoint)) continue;
    seen.add(m.id); add(m.id, (m.label || m.id) + (m.price ? ` · ~$${(+m.price).toFixed(3)}` : '') + (m.buzz ? ` · ⚡~${m.buzz} Buzz` : ''));
  }
  sel.value = [...sel.options].some((o) => o.value === prev) ? prev : 'auto';
}
function allModels() { return [...DEFAULT_MODELS, ...CIV_REGISTRY.values(), { id: 'pollinations:sana', label: '🆓 Pollinations sana (무료·키 없음·SFW·저화질·원본 안 씀)', price: 0, free: true }, ...models]; }
async function refreshModels(force) {
  if (!unlocked) return;
  refreshLLMs(keys, { force }).then(renderCatInfo).catch(() => {});
  const last = ls(LS.modelsAt, 0); const today = new Date().toDateString();
  if (!force && last && new Date(last).toDateString() === today && Date.now() - last < 20 * 3600e3) return;
  const out = []; const errs = [];
  await Promise.all(['wavespeed', 'xai', 'gemini', 'openrouter'].map(async (p) => {
    if (!keys[p]) return;
    try { out.push(...await listModels(p, keys[p], keys)); } catch (e) { errs.push(p + ': ' + e.message.slice(0, 80)); }
  }));
  if (out.length) { models = out; lsSet(LS.models, out); lsSet(LS.modelsAt, Date.now()); }
  renderModels();
  if (force) setStatus(errs.length ? '모델 목록 일부 실패\n' + errs.join('\n') : `모델 목록 갱신: ${out.length}개`, !!errs.length);
}

// ---------- source image ----------
// Image object used by every provider: { blob, b64, mime, dataUrl, width, height, resize(W,H,type) }.
async function makeImg(blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const s = Math.min(1, 1536 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = new OffscreenCanvas(w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const jb = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  const dataUrl = await blobToDataUrl(jb);
  // v12: small copy for LLM vision (fewer image tokens, faster upload); generation still uses the 1536px copy.
  const ls_ = Math.min(1, 768 / Math.max(w, h)); const c3 = new OffscreenCanvas(Math.round(w * ls_), Math.round(h * ls_)); c3.getContext('2d').drawImage(bmp, 0, 0, c3.width, c3.height);
  const llmUrl = await blobToDataUrl(await c3.convertToBlob({ type: 'image/jpeg', quality: 0.82 }));
  return { blob: jb, mime: 'image/jpeg', dataUrl, llmUrl, b64: dataUrl.split(',')[1], width: w, height: h,
    resize: async (W, H, type = 'image/png') => { const c2 = new OffscreenCanvas(W, H); const g = c2.getContext('2d'); coverDraw(g, bmp, W, H); const b = await c2.convertToBlob({ type, quality: 0.92 }); const d = await blobToDataUrl(b); return { b64: d.split(',')[1], mime: type, dataUrl: d }; } };
}
async function setSource(blob, opt = {}) {
  try {
    src = await makeImg(blob);
    $('srcPreview').src = src.dataUrl; $('srcPreview').hidden = false;
    if (!opt.keepDirector) { dir = null; $('dirBox').hidden = true; resetSession(); }
    updateGo(); setStatus((opt.via ? opt.via + ' ' : '') + '그림 준비됨. 스타일을 고르거나 말해 주세요.');
  } catch (e) { setStatus('사진을 읽지 못했어요: ' + e.message, true); }
}
function coverDraw(g, bmp, W, H) { const s = Math.max(W / bmp.width, H / bmp.height); const w = bmp.width * s, h = bmp.height * s; g.drawImage(bmp, (W - w) / 2, (H - h) / 2, w, h); }
function blobToDataUrl(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
async function loadShared() {
  try {
    const c = await caches.open('cb-share'); const r = await c.match('shared-image');
    if (r) { await setSource(await r.blob(), { via: '📤 공유받은' }); await c.delete('shared-image'); }
    if (!window.__pinPending) history.replaceState(null, '', location.pathname);
  } catch { /* ignore */ }
}

// ---------- live camera ----------

async function openCam() {
  closeStream();
  if (!navigator.mediaDevices?.getUserMedia) { $('fileGallery').click(); return; }
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
    $('video').srcObject = stream; $('cam').hidden = false;
  } catch (e) { $('cam').hidden = true; setStatus('카메라 권한이 필요해요. "📱 폰 카메라 앱"을 눌러도 됩니다. (' + e.name + ')', true); }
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
function updateGo() { $('btnGo').disabled = !src || (style == null && !$('instr').value.trim()); $('btnPlanOnly').disabled = !src; }
let lastRun = null;
function wantAdult() {
  const m = $('adultMode').value;
  if (m === 'on') return true;
  if (m === 'off') return false;
  return isAdultRequest($('instr').value);
}
function adultConsent() {
  if (ls(LS.adultOk, false)) return true;
  const ok = confirm('🔞 무검열(성인) 모드\n• 21세 이상 본인 사용 전용이에요.\n• 모든 인물은 성인이어야 해요. 미성년자로 보이면 자동으로 거절돼요.\n• 실존 인물 사진은 본인이거나 동의한 성인일 때만 쓰세요.\n계속할까요? (한 번만 물어봐요)');
  if (ok) lsSet(LS.adultOk, true);
  return ok;
}
async function looksBlank(blob) {
  try {
    const b = await createImageBitmap(blob); const c = new OffscreenCanvas(32, 32); const g = c.getContext('2d'); g.drawImage(b, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data; let sum = 0, sq = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += y; sq += y * y; }
    const mean = sum / n; const sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
    return mean < 10 && sd < 6; // all-black = provider safety filter
  } catch { return false; }
}
// Civitai 변형 강도: auto = 전략별 기본값, 숫자 = img2img denoise, txt2img = 원본 없이 새로 그리기.
function civOpts(id, strength, onLabel, stepMode) {
  if (!/^civ(itai|gen):/.test(id)) return {};
  const m = $('civMode')?.value || 'auto';
  const o = { civMode: m === 'txt2img' ? 'txt2img' : stepMode || 'img2img', onProgress: (p) => { civLive = p; onLabel?.(p); } };
  if (/^0\.\d+$/.test(m)) o.strength = +m; else o.strength = strength ?? 0.6;
  return o;
}
let civLive = null;
const civStatusKo = (p) => p ? ` (Civitai ${({ preparing: '모델 준비', scheduled: '대기열', processing: '생성 중', unassigned: '대기' })[p.status] || p.status || ''}${p.buzz != null ? ' · ⚡' + p.buzz + ' Buzz' : ''})` : '';
async function runOne(id, prompt, naiPrompt, strength, adult) {
  const meta = allModels().find((m) => m.id === id) || {};
  const r = await transform(id, prompt, src, keys, { signal: ctrl.signal, single: meta.single, naiPrompt, strength, adult, ...civOpts(id, strength) });
  let blob = r.blob;
  if (!blob && r.url) { try { blob = await (await fetch(r.url, { signal: ctrl.signal })).blob(); } catch (e) { if (ctrl.signal.aborted) throw e; } }
  if (blob && await looksBlank(blob)) throw new Error('safety filter: 검은 화면(검열됨)');
  return { ...r, blob, meta };
}
async function runOneL(id, prompt, naiPrompt, strength, adult, onLabel) {
  if (!/^civ(itai|gen):/.test(id)) return runOne(id, prompt, naiPrompt, strength, adult);
  const meta = allModels().find((m) => m.id === id) || {};
  const r = await transform(id, prompt, src, keys, { signal: ctrl.signal, naiPrompt, adult, ...civOpts(id, strength, onLabel) });
  return { ...r, meta };
}
function useDirector(instr, adult) {
  const m = $('directorMode').value;
  if (m === 'on') return true;
  if (/^civitai:/.test($('model').value) && !adult) return true; // SDXL needs an English prompt → director writes it
  if (m === 'off') return false;
  return wantsDirector(instr, style != null) || (adult && !!instr);
}
async function go(opt = {}) {
  if (ctrl) { ctrl.abort(); return; }
  if ($('directorMode').value === 'ai') return goAuteur(opt);
  if (opt.planOnly || useDirector($('instr').value.trim(), wantAdult())) return goDirector(opt);
  if (!unlocked || !KEYP.some((p) => keys[p])) { setStatus('먼저 PIN으로 잠금을 풀어 주세요. 키가 없으면 ⚙️ 설정에서 넣어 주세요.', true); return; }
  const instr = $('instr').value.trim();
  const adult = wantAdult();
  if (adult && mentionsMinor(instr)) { setStatus('❌ 미성년자로 보이는 요청은 성인 변환을 하지 않아요. 모든 인물은 성인이어야 해요.', true); lastRun = { adult, refused: 'minor' }; return; }
  if (adult && !adultConsent()) { setStatus('무검열 모드를 취소했어요.'); return; }
  const picked = $('model').value;
  const u = usageToday(); const cap = +ls(LS.cap, 3);
  ctrl = new AbortController(); const t0 = Date.now();
  $('btnGo').textContent = '⏹ 취소';
  const secs = () => Math.round((Date.now() - t0) / 1000);
  let label = ''; const tick = setInterval(() => setStatus(`⏳ ${label} ${secs()}초`), 1000);
  const tried = [];
  hideFallback();
  try {
    let prompt = buildPrompt(), nai = naiTags(), chain, rw = null, strength;
    if (adult) {
      label = '🔞 프롬프트 재작성 중 (그림 분석 → 무검열 LLM)…'; setStatus('⏳ ' + label);
      rw = await rewriteAdultPrompt(src, instr, keys, { signal: ctrl.signal, stylePreset: style != null ? STYLES[style][0] : '', wantAnime: /애니|만화|웹툰|일러|지브리|anime|manga|hentai|2d/i.test(instr + ' ' + (style != null ? STYLES[style][0] : '')) });
      prompt = rw.prompt; nai = rw.tags || rw.prompt; strength = rw.style === 'anime' ? 0.72 : 0.75;
      if (/^civitai:/.test(picked) && civitaiMeta(picked)?.media === 'anime') rw.style = 'anime';
      chain = adultChain(rw.style, keys);
      if (picked !== 'auto') chain = opt.allowFallback ? chain.filter((x) => x !== picked) : [picked]; // pinned: no silent switch (v10)
    } else {
      const id = picked === 'auto' ? autoPick(instr, keys) : picked;
      chain = id ? [id] : [];
    }
    if (!chain.length) throw new Error('사용할 수 있는 키가 없어요. ⚙️ 설정에서 키를 넣어 주세요.');
    let r = null, lastErr = null;
    for (const id of chain) {
      const meta = [...DEFAULT_MODELS, ...models].find((m) => m.id === id) || {};
      if (cap > 0 && u.usd + (+meta.price || 0) > cap) { lastErr = new Error(`오늘 비용 한도 $${cap} 도달. 설정에서 한도를 바꿀 수 있어요.`); break; }
      label = `${adult ? '🔞 ' : ''}${meta.label || id} 로 변환 중…`; setStatus('⏳ ' + label); civLive = null;
      const base = label;
      try { r = await runOneL(id, prompt, nai, id.startsWith('civitai:') ? (rw?.style === 'anime' ? 0.6 : 0.62) : strength, adult, (p) => { label = base + civStatusKo(p); }); break; }
      catch (e) {
        if (ctrl.signal.aborted) throw e;
        tried.push(`${meta.label || id}: ${oneLine(e)}`); lastErr = e;
        if (/^nai:/.test(id) && !opt.allowFallback) break; // NAI: report the V5 error, never switch silently
        if (!adult) break; // normal mode: report error, keep old behaviour
      }
    }
    if (!r) throw lastErr || new Error('변환 실패');
    if (result?.objectUrl) URL.revokeObjectURL(result.objectUrl);
    result = { blob: r.blob, url: r.url, objectUrl: r.blob ? URL.createObjectURL(r.blob) : r.url, model: r.model, prompt, adult, llm: rw?.llm, vision: rw?.vision, tags: rw?.tags, tried };
    lastRun = { adult, model: r.model, buzz: r.buzz ?? null, civMode: r.mode || null, workflowId: r.workflowId || null, llm: rw?.llm || null, llmSkipped: rw?.skipped || [], vision: rw?.vision || null, style: rw?.style || null, promptLen: prompt.length, prompt: adult ? prompt : null, tags: rw?.tags || null, tried, secs: secs() };
    showResult(); addUsage(+r.meta.price || 0, r.buzz);
    showActualModel(r.model, tried.length ? { chosen: tried[0].split(': ')[0], reason: tried[0].split(': ').slice(1).join(': ') } : opt.allowFallback ? { chosen: '고정 모델', reason: '직접 눌러서 대체' } : null);
    setStatus(`✅ 완료 (${secs()}초)${r.buzz != null ? ` · ⚡${r.buzz} Buzz (${r.mode})` : ''}${tried.length ? ' · 예비 모델로 전환: ' + tried.join(', ') : ''}`);
    if (r.blob) dbAdd({ ts: Date.now(), model: r.model, instr, style: style != null ? STYLES[style][0] : '', before: await thumb(src.blob), after: r.blob });
  } catch (e) {
    lastRun = { adult, error: e.message, refused: e instanceof MinorRefusal ? 'minor' : null, tried };
    const m = e.message || String(e);
    if (adult && !opt.allowFallback && ($('model').value !== 'auto' || /^NovelAI/.test(m))) {
      const b = $('btnFallback'); b.textContent = '🔁 다른 모델로 대신 그리기'; b.hidden = false; b.onclick = () => { b.hidden = true; go({ allowFallback: true }); };
    }
    setStatus('❌ ' + m + (tried.length ? '\n시도: ' + tried.join(' → ') : '') + (/HTTP 4(01|03)/.test(m) ? '\n→ 키를 확인해 주세요.' : !adult && FILTER_RE.test(m) ? '\n→ 🔞 무검열 모드를 켜고 다시 해 보세요.' : /HTTP 4(00|22)/.test(m) ? '\n→ 다른 모델을 골라 다시 시도해 보세요.' : ''), true);
  } finally { clearInterval(tick); ctrl = null; $('btnGo').textContent = '✨ 그리기'; }
}

// ---------- paste / drop (FastStone 식: 복사한 그림을 바로 재료로) ----------
const PASTE_HINT = '여기를 길게 눌러 붙여넣기 · PC는 Ctrl+V · 그림 끌어다 놓기';
function imageFromItems(items) {
  for (const it of items || []) if (it.kind === 'file' && /^image\//.test(it.type)) { const f = it.getAsFile(); if (f) return f; }
  return null;
}
async function imageFromHtmlOrUrl(text) {
  const m = /<img[^>]+src=["']([^"']+)["']/i.exec(text || '') || /^(https?:\/\/\S+|data:image\/[^\s]+)$/i.exec((text || '').trim());
  if (!m) return null;
  try { const r = await fetch(m[1]); const b = await r.blob(); return /^image\//.test(b.type) ? b : null; } catch { return null; }
}
async function onPaste(e) {
  const cd = e.clipboardData; if (!cd) return;
  const f = imageFromItems(cd.items) || [...(cd.files || [])].find((x) => /^image\//.test(x.type));
  if (f) { e.preventDefault(); await setSource(f, { via: '📋 붙여넣은' }); toast('📋 붙여넣은 그림을 재료로 쓸게요'); return; }
  const inText = e.target && (e.target.id === 'instr' || e.target.tagName === 'INPUT');
  if (inText) return; // normal text paste into the instruction box
  const html = cd.getData('text/html') || cd.getData('text/plain');
  const b = await imageFromHtmlOrUrl(html);
  if (b) { e.preventDefault(); await setSource(b, { via: '📋 붙여넣은' }); toast('📋 붙여넣은 그림을 재료로 쓸게요'); }
  else if (e.target?.id === 'pasteZone') { e.preventDefault(); toast('클립보드에 그림이 없어요. 그림을 복사한 뒤 다시 붙여넣어 주세요'); }
}
async function pasteFromClipboard() {
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        const t = it.types.find((x) => /^image\//.test(x));
        if (t) { await setSource(await it.getType(t), { via: '📋 붙여넣은' }); toast('📋 붙여넣은 그림을 재료로 쓸게요'); return; }
      }
      for (const it of items) if (it.types.includes('text/html')) { const b = await imageFromHtmlOrUrl(await (await it.getType('text/html')).text()); if (b) { await setSource(b, { via: '📋 붙여넣은' }); return; } }
      toast('클립보드에 그림이 없어요. 캡처나 그림을 먼저 복사해 주세요');
      return;
    } catch (e) { /* permission denied / unsupported → hint */ }
  }
  $('pasteZone').focus();
  toast('아래 점선 칸을 길게 눌러 "붙여넣기"를 누르세요 (PC는 Ctrl+V)');
}
function bindDrop() {
  let depth = 0;
  const hint = $('dropHint');
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  window.addEventListener('dragenter', (e) => { if (!hasFiles(e)) return; e.preventDefault(); depth++; hint.hidden = false; });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('dragleave', () => { depth = Math.max(0, depth - 1); if (!depth) hint.hidden = true; });
  window.addEventListener('drop', async (e) => {
    depth = 0; hint.hidden = true;
    const f = [...(e.dataTransfer?.files || [])].find((x) => /^image\//.test(x.type));
    if (f) { e.preventDefault(); await setSource(f, { via: '🖱️ 끌어다 놓은' }); return; }
    const b = await imageFromHtmlOrUrl(e.dataTransfer?.getData('text/html') || e.dataTransfer?.getData('text/uri-list'));
    if (b) { e.preventDefault(); await setSource(b, { via: '🖱️ 끌어다 놓은' }); }
  });
}
function showResult() {
  $('imgBefore').src = (dir?.genSrc || src).dataUrl; $('imgAfter').src = result.objectUrl; $('imgCmp').src = result.objectUrl;
  $('slider').value = 0; $('beforeWrap').style.clipPath = 'inset(0 100% 0 0)';
  $('result').hidden = false; $('more').hidden = false;
  $('resLine').textContent = '';
  $('btnTweak').textContent = result.adult ? '🔥 더 야하게' : '✏️ 수정 지시';
  $('resMeta').textContent = (result.adult ? '🔞 무검열 · ' : '') + '그림 모델: ' + result.model + (result.llm ? ' · 프롬프트: ' + result.llm : '') + (result.tried?.length ? ' · 예비 전환: ' + result.tried.join(', ') : '') + ' · 슬라이더로 전/후 비교';
  $('resPromptBox').hidden = !result.adult; $('resPrompt').textContent = result.adult ? result.prompt + (result.tags ? '\n\n[NAI 태그] ' + result.tags : '') : '';
  $('result').scrollIntoView({ behavior: 'smooth' });
}
function fileOf() { const ext = (result.blob?.type || 'image/jpeg').split('/')[1].replace('jpeg', 'jpg'); return new File([result.blob], `camera-bot-${Date.now()}.${ext}`, { type: result.blob.type }); }
async function share() {
  if (!result?.blob) { if (result?.url) window.open(result.url, '_blank', 'noopener'); return; }
  const f = fileOf();
  if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: '카메라 봇' }); } catch { /* cancelled */ } } else { save(); toast('💾 저장했어요'); }
}
function save() {
  if (!result) return; const a = document.createElement('a');
  a.href = result.objectUrl; a.download = result.blob ? fileOf().name : 'camera-bot.jpg'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
}
// v12 result buttons: 🔁 다시 (same instruction, new take) · 🔥 더 야하게 (adult: push the result further) / ✏️ 수정 지시 (result becomes the source)
function retry() { if (ctrl) return; if (dir?.ai) goAuteur({}, { instr: dir.instr, retry: true }); else go(); }
async function tweak() {
  if (ctrl || !result?.blob) return;
  if (result.adult) { await setSource(result.blob, { keepDirector: true }); return goAuteur({}, { instr: '같은 사람·같은 구도로 더 야하게, 더 관능적이고 노골적으로', hotter: true }); }
  await setSource(result.blob, { keepDirector: true }); $('instr').value = ''; $('instr').placeholder = '이 결과에서 무엇을 고칠까요? (예: 배경을 바다로, 웃는 얼굴로)'; updateGo();
  window.scrollTo({ top: 0, behavior: 'smooth' }); $('instr').focus(); setStatus('✏️ 이 결과를 원본으로 삼았어요. 고칠 점을 적고 ✨ 그리기.');
}
function resLine(model, secs, extra = '') { $('resLine').textContent = `${model} · ${secs}초${extra}`; }
async function again() { if (result?.blob) { await setSource(result.blob); window.scrollTo({ top: 0, behavior: 'smooth' }); } }

// ---------- usage ----------
function usageToday() { const u = ls(LS.usage, {}); const d = new Date().toDateString(); return u.day === d ? u : { day: d, usd: 0, n: 0 }; }
function addUsage(usd, buzz) { const u = usageToday(); u.usd += usd; u.n++; if (buzz) u.buzz = (u.buzz || 0) + buzz; lsSet(LS.usage, u); renderCost(); }
function renderCost() { const u = usageToday(); $('cost').textContent = `오늘 ${u.n}장 · ~$${u.usd.toFixed(2)}` + (u.buzz ? ` · ⚡${u.buzz}` : ''); $('cost').title = '오늘 예상 비용' + (u.buzz ? ` · Civitai Buzz ${u.buzz} 사용 (잔액은 civitai.red에서 확인)` : ''); }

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
  $('setLinkOn').checked = false;
  $('linkBox').hidden = true;
  $('setPin').value = DEFAULT_PIN;
  $('btnShareLink').hidden = !navigator.share;
  $('btnChangePin').hidden = !(unlocked && hasVault());
  $('dlgSettings').showModal();
}
async function saveSettings() {
  if (hasVault() && !unlocked) { toast('먼저 PIN으로 잠금을 풀어 주세요'); return; }
  const next = { ...keys };
  document.querySelectorAll('#keyFields input').forEach((i) => { const v = i.value.trim(); if (v) next[i.dataset.p] = v; i.value = ''; });
  next.runpodEndpoint = $('runpodEndpoint').value.trim();
  const tpl = $('runpodTemplate').value.trim();
  if (tpl) { try { JSON.parse(tpl.replace(/\{\{\w+\}\}/g, '0')); next.runpodTemplate = tpl; } catch { alert('RunPod 템플릿 JSON 형식이 올바르지 않아요'); return; } }
  const capVal = +$('dailyCap').value || 0;
  let pin = sessionPin;
  if (!pin) {
    $('dlgSettings').close();
    const r = await promptPin({
      title: '🔒 PIN 설정',
      hint: '키를 암호화해서 이 기기에 저장할 PIN을 정해 주세요. 숫자 4자리 이상. 기본값 9508을 쓰셔도 됩니다.',
      prefill: DEFAULT_PIN,
      kind: 'create',
      validate: async (p) => { if (!PIN_RE.test(p)) throw new Error(PIN_NEED); return true; },
    });
    if (!r) return;
    pin = r.pin;
  }
  await persistVault(pin, next);
  lsSet(LS.cap, capVal);
  lsSet(LS.modelsAt, 0);
  $('btnLock').hidden = false;
  if ($('dlgSettings').open) $('dlgSettings').close();
  refreshModels(false); renderModels(); setStatus('설정 저장됨');
  toast('키가 암호화되어 저장됐어요');
}
function openChangePin() {
  if (!unlocked || !hasVault()) { toast('먼저 PIN으로 잠금을 풀어 주세요'); return; }
  $('pinOld').value = ''; $('pinNew').value = ''; $('pinNew2').value = '';
  $('pinChangeMsg').textContent = '';
  if ($('dlgSettings').open) $('dlgSettings').close();
  $('dlgChangePin').showModal();
}
async function confirmChangePin() {
  const old = $('pinOld').value.trim();
  const n1 = $('pinNew').value.trim();
  const n2 = $('pinNew2').value.trim();
  try { await openKeys(localStorage.getItem(LS.vault), old); }
  catch { $('pinChangeMsg').textContent = '❌ 현재 PIN이 맞지 않아요'; return; }
  if (!PIN_RE.test(n1)) { $('pinChangeMsg').textContent = '❌ 새 PIN은 숫자 4자리 이상으로 정해 주세요'; return; }
  if (n1 !== n2) { $('pinChangeMsg').textContent = '❌ 새 PIN이 서로 달라요'; return; }
  await persistVault(n1, keys);
  $('pinOld').value = ''; $('pinNew').value = ''; $('pinNew2').value = '';
  $('dlgChangePin').close();
  toast('PIN이 변경됐어요');
}
function wipeKeys() {
  if (!confirm('이 기기에 저장한 키를 지울까요? 다음에 열면 기본 내장 키를 PIN으로 다시 열 수 있어요.')) return;
  keys = {};
  sessionPin = null;
  unlocked = true;
  localStorage.removeItem(LS.vault);
  localStorage.removeItem(LS.keys);
  $('btnLock').hidden = true;
  if ($('dlgSettings').open) $('dlgSettings').close();
  renderModels();
  setStatus('이 기기에 저장한 키를 삭제했어요. 다시 열면 기본 키를 PIN으로 열 수 있어요.');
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

// ---------- 🎬 director mode (v6) ----------
const HQ_RE2 = /고퀄|고품질|최고|디테일|정교|극사실|hq|high quality|best|ultra|프로|pro\b/i;
const ANIME_RE = /애니|만화|웹툰|일러|지브리|anime|manga|hentai|2d|셀\s*화/i;
let dir = null; // { spec, plan, director, vision, instr, adult }
function renderChips() {
  const box = $('chips'), opts = $('chipOpts'); box.textContent = '';
  CHIPS.forEach(([name, list], i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name;
    b.onclick = () => {
      const open = !opts.hidden && opts.dataset.i === String(i);
      [...box.children].forEach((c) => c.classList.remove('on'));
      if (open) { opts.hidden = true; return; }
      b.classList.add('on'); opts.dataset.i = String(i); opts.textContent = '';
      for (const o of list) {
        const ob = document.createElement('button'); ob.type = 'button'; ob.textContent = o;
        ob.onclick = () => { const label = name.replace(/^\S+\s/, '').replace('노출', '밝기'); const cur = $('instr').value.trim(); $('instr').value = (cur ? cur + ', ' : '') + label + ': ' + o; updateGo(); toast('➕ ' + o); };
        opts.appendChild(ob);
      }
      opts.hidden = false;
    };
    box.appendChild(b);
  });
}
// v11: engine-specific prompt from the director (Grok Imagine concise, Nano Banana edit-style); others use promptFor().
function targetPrompt(id, step, plan) {
  if (plan.auteur && /^xai:grok-imagine/.test(id) && plan.prompt_grok) return plan.prompt_grok;
  if (plan.auteur && /nano-banana|^gemini:|google\//.test(id) && plan.prompt_gemini) return plan.prompt_gemini;
  return promptFor(step, plan);
}
function stepMeta(id) { return allModels().find((m) => m.id === id) || {}; }
async function runStep(step, plan, onLabel) {
  const id = step.id.split('#')[0];
  const meta = stepMeta(id);
  const civ = step.kind === 'civitai' || /^civ(itai|gen):/.test(id);
  const r = await transform(id, targetPrompt(id, step, plan), dir?.genSrc || src, keys, {
    loras: step.loras, civOp: step.civOp, editInstruction: plan.edit_instruction,
    signal: ctrl.signal, single: meta.single, naiPrompt: plan.nai_tags || plan.prompt, strength: step.strength,
    naiRef: step.naiRef, naiAction: step.naiAction, size: ASPECT_SIZE[plan.aspect], negative: step.kind === 'nai' || civ ? plan.negative : undefined,
    adult: !!dir?.adult, draft: !$('hqOn')?.checked && !HQ_RE2.test(dir?.instr || ''), ...(civ ? civOpts(id, step.strength, onLabel, step.civMode) : {}),
  });
  let blob = r.blob;
  if (!blob && r.url) { try { blob = await (await fetch(r.url, { signal: ctrl.signal })).blob(); } catch (e) { if (ctrl.signal.aborted) throw e; } }
  if (blob && await looksBlank(blob)) throw new Error('safety filter: 검은 화면(검열됨)');
  return { ...r, blob, meta, model: step.id.includes('#ref') ? 'nai:nai-diffusion-5-full (Precise Reference ' + step.naiRef.type + ')' : step.id.includes('#i2iref') ? 'nai:nai-diffusion-5-full (img2img+캐릭터 레퍼런스)' : r.model };
}
function stepLabel(step) {
  if (step.id.includes('#ref')) return 'NAI V5 캐릭터 레퍼런스 재창조';
  if (step.id.includes('#i2iref')) return 'NAI V5 img2img + 캐릭터 레퍼런스';
  const m = stepMeta(step.id); return (m.label || step.id) + (m.civitai ? ` (${($('civMode')?.value === 'txt2img') ? 'txt2img' : 'img2img'})` : '');
}
async function goDirector(opt = {}) {
  if (!unlocked || !KEYP.some((p) => keys[p])) { setStatus('먼저 PIN으로 잠금을 풀어 주세요.', true); return; }
  let instr = $('instr').value.trim();
  if (style != null) instr = (instr ? instr + ' / ' : '') + '그림체 프리셋: ' + STYLES[style][0];
  const adult = wantAdult();
  if (adult && mentionsMinor(instr)) { setStatus('❌ 미성년자로 보이는 요청은 성인 변환을 하지 않아요. 모든 인물은 성인이어야 해요.', true); lastRun = { adult, director: true, refused: 'minor' }; return; }
  if (adult && !adultConsent()) { setStatus('무검열 모드를 취소했어요.'); return; }
  ctrl = new AbortController(); const t0 = Date.now(); const secs = () => Math.round((Date.now() - t0) / 1000);
  $('btnGo').textContent = '⏹ 취소';
  let label = ''; const tick = setInterval(() => setStatus(`⏳ ${label} ${secs()}초`), 1000);
  try {
    label = '🎬 그림 분석 + 디렉팅 중…'; setStatus('⏳ ' + label);
    let d = null; const skipped = [];
    if (!adult && keys.xai) { try { d = await directFromImage(src, instr, keys, { signal: ctrl.signal }); } catch (e) { if (ctrl.signal.aborted) throw e; skipped.push('grok-4.7 통합: ' + String(e.message).slice(0, 60)); } }
    if (!d) {
      label = '🎬 그림 분석 중 (장면 명세)…';
      const a = await analyzeScene(src, keys, { adult, signal: ctrl.signal }); skipped.push(...a.skipped);
      if (adult) checkAdultSpec(a.spec);
      label = adult ? '🔞🎬 무검열 디렉터가 프롬프트 짜는 중…' : '🎬 디렉터가 프롬프트 짜는 중…';
      const p = await directPlan(a.spec, instr, keys, { adult, signal: ctrl.signal, hint: ANIME_RE.test(instr) ? 'The owner wants an anime/illustration result (target_style "anime").' : '' });
      skipped.push(...p.skipped);
      d = { spec: a.spec, plan: p.plan, director: p.director, vision: a.model, skipped };
    } else d.skipped = skipped;
    if (adult) checkAdultSpec(d.spec);
    if (ANIME_RE.test(instr) && !/실사|photo/i.test(instr)) d.plan.target_style = 'anime';
    dir = { ...d, instr, adult };
    renderDirector();
    if (opt.planOnly) { lastRun = { director: true, planOnly: true, adult, plan: d.plan, vision: d.vision, directorModel: d.director, secs: secs() }; setStatus(`📝 프롬프트 완성 (${secs()}초) · 아래 🎬 디렉터 시트에서 구독 앱으로 보내거나 고쳐서 생성하세요.`); return; }
    await generateFromPlan(t0, (l) => { label = l; }, opt.fallbackChain ? { chain: opt.fallbackChain, allowFallback: true } : {});
  } catch (e) {
    if (e.strictStop) { lastRun = { adult: dir?.adult, director: true, error: e.message, strictStop: true, tried: e.tried }; showStrictStop(e, () => goDirector({ fallbackChain: pendingFallback.rest, reuse: true })); return; }
    lastRun = { adult, director: true, error: e.message, refused: e instanceof MinorRefusal ? 'minor' : null };
    setStatus('❌ ' + (e.message || e), true);
  } finally { clearInterval(tick); ctrl = null; $('btnGo').textContent = '✨ 그리기'; }
}
function checkAdultSpec(spec) {
  const age = typeof spec.apparent_age === 'number' ? spec.apparent_age : parseInt(spec.apparent_age, 10);
  if (Number.isFinite(age) && age < 18) throw new MinorRefusal('원본 그림 속 인물이 미성년자로 보여서 성인 변환은 하지 않아요.');
  if (mentionsMinor(String(spec.subject || ''))) throw new MinorRefusal('원본 그림에 미성년자로 보이는 인물이 있어서 성인 변환은 하지 않아요.');
}
async function generateFromPlan(t0, setLabel, ov = {}) {
  const secs = () => Math.round((Date.now() - t0) / 1000);
  const { plan, adult } = dir;
  const hq = HQ_RE2.test(dir.instr || '');
  let chain = dir.ai && dir.steps?.length ? [...dir.steps] : directorChain(plan, keys, { adult, hq, sourceMedium: dir.spec.medium || 'photo' });
  const picked = $('model').value;
  // AI 감독 mode: the director already honoured the pin (v10). Before v10 a non-catalog dropdown pick was forced in front here — the MAI bug.
  if (!dir.ai && picked !== 'auto') chain = [/^civ(itai|gen):/.test(picked) ? { id: picked, kind: 'civitai', strength: CIV_STRENGTH[plan.strategy] ?? 0.65 } : { id: picked, kind: /image-to-image$|^runpod/.test(picked) ? 'img2img' : /^nai:/.test(picked) ? 'nai' : 'edit', strength: 0.8 }, ...chain.filter((x) => x.id !== picked)];
  if (!chain.length) throw new Error('사용할 수 있는 키가 없어요.');
  const strict = !ov.allowFallback && (dir.ai ? !!dir.strict : picked !== 'auto' || /^nai:/.test(chain[0].id));
  const chosen = chain[0];
  if (ov.chain) chain = ov.chain;
  const u = usageToday(); const cap = +ls(LS.cap, 3);
  const tried = []; let r = null, lastErr = null;
  for (const step of (strict ? chain.slice(0, 1) : chain)) {
    const meta = stepMeta(step.id.split('#')[0]);
    if (cap > 0 && u.usd + (+meta.price || 0) > cap) { lastErr = new Error(`오늘 비용 한도 $${cap} 도달.`); break; }
    const base = `${adult ? '🔞' : ''}🎬 ${stepLabel(step)} 로 생성 중…`; setLabel(base); setStatus('⏳ ' + stepLabel(step));
    try { r = await runStep(step, plan, (p) => setLabel(base + civStatusKo(p))); break; }
    catch (e) {
      if (ctrl.signal.aborted) throw e;
      tried.push(`${stepLabel(step)}: ${oneLine(e)}`); lastErr = e;
      if (strict) { const err = new Error(`${stepLabel(step)} 실패 — ${oneLine(e)}`); err.strictStop = true; err.tried = tried; err.rest = chain.slice(1); err.failedLabel = stepLabel(step); throw err; }
    }
  }
  if (!r) throw lastErr || new Error('생성 실패');
  const switched = r && (ov.chain || tried.length) ? { chosen: ov.chain ? (dir.lastFailed || stepLabel(chosen)) : stepLabel(chosen), reason: ov.chain ? '직접 눌러서 대체' : tried[0] } : null;
  if (result?.objectUrl) URL.revokeObjectURL(result.objectUrl);
  result = { blob: r.blob, url: r.url, objectUrl: r.blob ? URL.createObjectURL(r.blob) : r.url, model: r.model, prompt: plan.prompt, adult, llm: dir.director, tried, director: true };
  lastRun = { adult, director: true, model: r.model, naiSource: r.naiSource || null, switched, buzz: r.buzz ?? null, civMode: r.mode || null, workflowId: r.workflowId || null, directorModel: dir.director, vision: dir.vision, strategy: plan.strategy, targetStyle: plan.target_style, changed: plan.changed, plan, spec: dir.spec, tried, skipped: dir.skipped, secs: secs() };
  showResult(); addUsage(+r.meta.price || 0, r.buzz);
  showActualModel(r.model, switched);
  $('dirMeta').textContent = `그림 모델: ${r.model}${r.naiSource ? ' · ' + r.naiSource : ''}${r.buzz != null ? ` · ⚡${r.buzz} Buzz · ${r.mode}` : ''} · 디렉터: ${dir.director} · 분석: ${dir.vision}` + (tried.length ? ' · 예비 전환: ' + tried.join(', ') : '');
  if (dir.ai) setStatus('⏳ 마무리 중…'); else setStatus(`✅ 완료 (${secs()}초) · 🎬 ${STRAT_KO[plan.strategy]}${r.buzz != null ? ` · ⚡${r.buzz} Buzz` : ''}${tried.length ? ' · 예비 모델로 전환: ' + tried.join(', ') : ''}`);
  if (r.blob) dbAdd({ ts: Date.now(), model: r.model, instr: dir.instr, style: '🎬', before: await thumb(src.blob), after: r.blob });
}
const STRAT_KO = { reference: '레퍼런스 재창조', edit: '편집', style: '스타일 변환' };
// ---------- v10: no silent fallback ----------
let pendingFallback = null;
function oneLine(e) { return String(e?.message || e).replace(/\s+/g, ' ').slice(0, 180); }
function hideFallback() { pendingFallback = null; for (const id of ['btnFallback', 'btnUncensor', 'actualModel']) if ($(id)) $(id).hidden = true; }
// A refusal/filter on a censored engine → offer the same reasoning on uncensored engines (one tap, owner decides).
function offerUncensor(msg) { if (dir?.ai && !dir.adult && FILTER_RE.test(String(msg || ''))) $('btnUncensor').hidden = false; }
function showStrictStop(e, run) {
  setStatus('❌ ' + e.message, true);
  if (dir) dir.lastFailed = e.failedLabel;
  const b = $('btnFallback');
  if (!e.rest?.length) { b.hidden = true; return; }
  pendingFallback = { rest: e.rest, run };
  b.textContent = `🔁 다른 모델로 대신 그리기 (${stepLabel(e.rest[0])}${e.rest.length > 1 ? ' 외 ' + (e.rest.length - 1) : ''})`;
  b.hidden = false;
  b.onclick = () => { const f = pendingFallback; if (!f) return; b.hidden = true; f.run(); };
}
function showActualModel(model, switched) {
  const el = $('actualModel'); if (!el) return;
  const label = stepMeta(String(model).split(' ')[0]).label || model;
  // v12: normal case → the actual model is the result's one line (모델 · 소요시간); the big ⚠️ header only when a switch happened.
  el.hidden = !switched; el.classList.toggle('warn', !!switched);
  el.textContent = switched ? `⚠️ 실제 사용 모델: ${label} (선택한 ${switched.chosen} 실패: ${switched.reason})` : `🖼️ 실제 사용 모델: ${label}`;
  $('resLine').textContent = `${switched ? '⚠️ ' : ''}${String(label).replace(/\s*\(.*$/, '')}`;
}
function renderDirector() {
  const { plan, spec } = dir;
  $('dirBox').hidden = false; $('more').hidden = false;
  const idea = plan.idea; const ch = idea?.ideas?.[idea.chosen];
  $('dirIdea').hidden = !plan.idea_ko;
  $('dirIdea').textContent = plan.idea_ko ? `💡 아이디어: ${plan.idea_ko}` + (idea?.why_ko ? ` — ${idea.why_ko}` : '') + (idea?.ideas?.length > 1 ? `\n(다른 후보: ${idea.ideas.filter((x) => x !== ch).map((x) => x.title_ko).join(' · ')})` : '') : '';
  $('dirSummary').textContent = `🎬 ${STRAT_KO[plan.strategy]} · ${({ photo: '실사', anime: '애니', art: '회화·3D' })[plan.target_style]} — ${plan.summary_ko || ''}`;
  $('dirStrategy').value = plan.strategy; $('dirTarget').value = plan.target_style;
  $('dirPrompt').value = plan.prompt; $('dirTags').value = plan.nai_tags; $('dirNeg').value = plan.negative;
  const box = $('dirFields'); box.textContent = '';
  for (const [k, ko] of SPEC_FIELDS) {
    const l = document.createElement('label'); const chg = plan.changed.includes(k) || (plan.target_spec[k] && spec[k] && plan.target_spec[k] !== spec[k]);
    l.className = chg ? 'chg' : ''; l.textContent = (chg ? '★ ' : '') + ko;
    const i = document.createElement('input'); i.dataset.k = k; i.value = valStr(plan.target_spec[k] ?? spec[k] ?? '');
    i.title = '원본: ' + valStr(spec[k] ?? ''); l.appendChild(i); box.appendChild(l);
  }
  updateSubLinks();
}
const valStr = (v) => (v && typeof v === 'object' ? Object.values(v).join(', ') : String(v ?? ''));
async function regen() {
  if (!dir || !src) { setStatus('먼저 🎬 디렉터로 한 번 만들어 주세요.', true); return; }
  if (ctrl) { ctrl.abort(); return; }
  const plan = dir.plan;
  const edited = {}; let specChanged = false;
  for (const i of $('dirFields').querySelectorAll('input')) { edited[i.dataset.k] = i.value; if (i.value !== valStr(plan.target_spec[i.dataset.k] ?? dir.spec[i.dataset.k] ?? '')) specChanged = true; }
  const promptChanged = $('dirPrompt').value.trim() !== plan.prompt;
  plan.strategy = $('dirStrategy').value; plan.target_style = $('dirTarget').value;
  plan.nai_tags = $('dirTags').value.trim(); plan.negative = $('dirNeg').value.trim();
  ctrl = new AbortController(); const t0 = Date.now(); $('btnRegen').textContent = '⏹ 취소';
  let label = '🎬 다시 생성 준비…'; setStatus('⏳ ' + label); const tick = setInterval(() => setStatus(`⏳ ${label} ${Math.round((Date.now() - t0) / 1000)}초`), 1000);
  try {
    if (specChanged && !promptChanged) {
      label = '🎬 고친 명세로 프롬프트 다시 짜는 중…';
      const p = await directPlan(dir.spec, dir.instr, keys, { adult: dir.adult, signal: ctrl.signal, compose: { ...plan, target_spec: edited } });
      p.plan.strategy = plan.strategy; p.plan.target_style = plan.target_style; p.plan.target_spec = edited;
      p.plan.changed = [...new Set([...plan.changed, ...SPEC_FIELDS.map((f) => f[0]).filter((k) => edited[k] !== valStr(dir.spec[k] ?? ''))])];
      dir.plan = p.plan; dir.director = p.director;
    } else {
      plan.prompt = $('dirPrompt').value.trim(); plan.target_spec = edited;
    }
    renderDirector();
    await generateFromPlan(t0, (l) => { label = l; });
    lastRun.regen = specChanged && !promptChanged ? 'spec' : promptChanged ? 'prompt' : 'same';
  } catch (e) { setStatus('❌ ' + (e.message || e), true); lastRun = { ...(lastRun || {}), error: e.message }; }
  finally { clearInterval(tick); ctrl = null; $('btnRegen').textContent = '🔁 고친 설정으로 다시 생성'; }
}
// ---------- 📲 subscribed apps (ChatGPT / Gemini / Grok web or app; no API) ----------
// v11: the director writes one prompt per subscribed app; adult plans hand over the toned-down same-composition variant.
function subPrompt(target = 'gpt') {
  const pl = dir?.plan;
  const edited = pl && $('dirPrompt').value.trim() && $('dirPrompt').value.trim() !== pl.prompt;
  if (pl?.auteur && !edited) {
    const v = dir.adult ? pl.handoff_safe?.[target] : pl['prompt_' + target];
    if (v) return v;
    if (pl.handoff_lazy && !dir.adult) return handoffTemplate(pl, target);
    if (pl.handoff_lazy && dir.adult) return '(순화된 앱용 프롬프트를 만드는 중… 잠시 후 다시 눌러 주세요)';
  }
  const p = dir ? ($('dirPrompt').value.trim() || dir.plan.prompt) : buildPrompt();
  const strat = dir?.plan.strategy || 'edit';
  const lead = strat === 'reference'
    ? 'Create a new image. Use the attached photo only as a reference for the person (keep the same face, hair and identity), but change everything else as described: '
    : strat === 'style' ? 'Restyle the attached image, keeping its composition and the person\'s identity: ' : 'Edit the attached image: ';
  return lead + p;
}
// v12: the fast director writes only the chosen engine's prompt; per-app prompts are written on demand (자세히 opened / handoff tapped).
const handoffJobs = {};
function ensureHandoff(target) {
  const pl = dir?.plan; if (!pl?.auteur || !pl.handoff_lazy) return Promise.resolve();
  const key = dir.adult ? 'safe_' + target : 'prompt_' + target;
  if (dir.adult ? pl.handoff_safe?.[target] : pl['prompt_' + target]) return Promise.resolve();
  const job = handoffJobs[key + '@' + pl.prompt.length];
  if (job) return job;
  const d = dir.decision || pl;
  return (handoffJobs[key + '@' + pl.prompt.length] = writeHandoff({ prompt: pl.prompt, edit_instruction: pl.edit_instruction, idea_ko: pl.idea_ko }, target, keys, { adult: dir.adult })
    .then((r) => { if (dir?.plan !== pl) return; if (dir.adult) { pl.handoff_safe = { ...(pl.handoff_safe || {}), [target]: r.text }; } else pl['prompt_' + target] = r.text; if (d) d['handoff_by_' + target] = r.by; updateSubLinks(); })
    .catch(() => {}));
}
function prefetchHandoffs() { if (dir?.plan?.handoff_lazy && unlocked) return Promise.all(['gpt', 'gemini', 'grok'].map(ensureHandoff)); return Promise.resolve(); }
function updateSubLinks() {
  $('subChatGPT').href = 'https://chatgpt.com/?q=' + encodeURIComponent(subPrompt('gpt').slice(0, 1800));
  $('subGemini').href = 'https://gemini.google.com/app';
  $('subGrok').href = 'https://grok.com/?q=' + encodeURIComponent(subPrompt('grok').slice(0, 1800));
  $('btnSubUncensor').hidden = !(dir?.ai && !dir.adult);
}
async function subShare() {
  const text = subPrompt();
  try { await copyText(text); } catch { /* ignore */ }
  const f = src ? new File([src.blob], 'camera-bot-source.jpg', { type: 'image/jpeg' }) : null;
  const data = f && navigator.canShare?.({ files: [f], text }) ? { files: [f], text } : { text };
  if (navigator.share) { try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; } }
  toast('📋 프롬프트를 복사했어요. ChatGPT·Gemini·Grok 앱에 붙여넣고 사진을 첨부하세요.');
}

// ---------- 🎬 AI 감독 모드 (v8) ----------
// One director listens, decides the model, instructs, critiques, and remembers standing preferences.
function saveSession() { try { sessionStorage.setItem('cb.dirSession', JSON.stringify(sessionTurns.slice(-6))); } catch {} renderSessInfo(); }
function resetSession() { sessionTurns = []; prevResultImg = null; lastCritique = null; saveSession(); if ($('critBox')) $('critBox').hidden = true; }
function renderSessInfo() { const e = $('sessInfo'); if (e) e.textContent = sessionTurns.length ? `이번 대화: ${sessionTurns.length}번째 결과까지 기억 중 (후속 지시는 이어서 반영)` : '이번 대화: 새로 시작'; }
function memory() { return ls(LS.mem, []); }
function setMemory(L) { lsSet(LS.mem, L); renderMemory(); }
function renderMemory() {
  const box = $('memChips'); if (!box) return; box.textContent = '';
  const L = memory();
  if (!L.length) { const sp = document.createElement('span'); sp.className = 'meta'; sp.textContent = '(아직 없음)'; box.appendChild(sp); }
  L.forEach((m, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.i = i; b.textContent = '🧠 ' + m;
    const x = document.createElement('span'); x.className = 'x'; x.textContent = '×'; x.dataset.del = i; b.appendChild(x);
    b.onclick = (e) => {
      const L2 = memory();
      if (e.target.dataset.del != null) { L2.splice(+e.target.dataset.del, 1); setMemory(L2); return; }
      const v = prompt('감독 메모리 고치기 (비우면 삭제)', L2[i]); if (v == null) return;
      if (v.trim()) L2[i] = v.trim(); else L2.splice(i, 1); setMemory(mergeMemory([], L2));
    };
    box.appendChild(b);
  });
}
function currentPersona() {
  const id = ls(LS.persona, 'painter');
  if (id === 'custom') { const c = ls(LS.personaCustom, {}); return { id, name: c.name || '✍️ 내 감독', style: c.style || '', taste: c.taste || '', tone: c.tone || '' }; }
  return PERSONAS.find((p) => p.id === id) || PERSONAS[0];
}
function renderPersona() {
  const sel = $('personaSel'); const id = ls(LS.persona, 'painter');
  if (!sel.options.length) for (const p of PERSONAS) { const o = document.createElement('option'); o.value = p.id; o.textContent = p.name; sel.appendChild(o); }
  sel.value = id; $('personaCustom').hidden = id !== 'custom';
  const c = ls(LS.personaCustom, {}); $('pcName').value = c.name || ''; $('pcStyle').value = c.style || ''; $('pcTaste').value = c.taste || ''; $('pcTone').value = c.tone || '';
  const p = currentPersona(); $('personaDesc').textContent = p.id === 'custom' && !p.style ? '이름·스타일·취향·말투를 적어 주세요.' : `${p.name} — 스타일: ${p.style} · 취향: ${p.taste} · 말투: ${p.tone}`;
}
function bindAuteur() {
  renderPersona(); renderMemory(); renderSessInfo();
  $('personaSel').onchange = () => { lsSet(LS.persona, $('personaSel').value); renderPersona(); };
  for (const id of ['pcName', 'pcStyle', 'pcTaste', 'pcTone']) $(id).oninput = () => { lsSet(LS.personaCustom, { name: $('pcName').value, style: $('pcStyle').value, taste: $('pcTaste').value, tone: $('pcTone').value }); const p = currentPersona(); $('personaDesc').textContent = `${p.name} — 스타일: ${p.style} · 취향: ${p.taste} · 말투: ${p.tone}`; };
  $('btnMemAdd').onclick = () => { const v = $('memAdd').value.trim(); if (!v) return; if (mentionsMinor(v)) { toast('미성년 관련 내용은 기억하지 않아요'); return; } setMemory(mergeMemory(memory(), [v])); $('memAdd').value = ''; };
  $('btnSessReset').onclick = () => { resetSession(); toast('대화 맥락을 지웠어요 (메모리는 그대로)'); };
  $('btnRefine').onclick = () => { if (lastCritique?.refine) goAuteur({}, { instr: lastCritique.refine, refine: true }); };
  $('freeFirst').checked = freeFirst();
  $('freeFirst').onchange = () => { lsSet(LS.freeFirst, $('freeFirst').checked); toast($('freeFirst').checked ? '💸 무료 우선 켬' : '💸 무료 우선 끔'); };
  $('btnCivRefresh').onclick = civRefresh;
  const ul = $('freeInfo'); ul.textContent = '';
  for (const [k, v] of FREE_INFO) { const li = document.createElement('li'); li.textContent = `${k} — ${v}`; ul.appendChild(li); }
  renderCatInfo();
}
function freeFirst() { return !!ls(LS.freeFirst, false); }
function renderCatInfo() {
  const g = catalogInfo.generated ? new Date(catalogInfo.generated).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' }) : '-';
  if ($('catInfo')) $('catInfo').textContent = `Civitai 모델 ${catalogInfo.count}개 (${catalogInfo.source} · ${g}) · 감독 LLM: Grok ${LLMS.grok} · 무료 비전 ${LLMS.freeVision[0] || '-'}`;
}
async function civRefresh() {
  if (civRefreshing) { civRefreshing.abort(); return; }
  if (!unlocked) { if (!await unlockSession()) return; }
  civRefreshing = new AbortController(); const b = $('btnCivRefresh'); const old = b.textContent; b.textContent = '⏹ 갱신 중… (눌러서 취소)';
  try {
    await refreshLLMs(keys, { force: true, signal: civRefreshing.signal });
    const info = await refreshCivCatalog(keys, { signal: civRefreshing.signal, onProgress: (t) => { $('catInfo').textContent = '🔄 ' + t; } });
    renderModels(); renderCatInfo();
    toast(`모델 목록 갱신: Civitai ${info.count}개 (0 Buzz 가격확인)${info.skipped?.length ? ` · 제외 ${info.skipped.length}` : ''}`);
  } catch (e) { renderCatInfo(); setStatus('모델 목록 갱신 실패: ' + (e.message || e), true); }
  finally { civRefreshing = null; b.textContent = old; }
}
function costLine(r, step) {
  if (/^pollinations:/.test(r.model || '')) return '🆓 무료';
  if (r.buzz != null) return `⚡${r.buzz} Buzz`;
  if (/^nai:/.test(r.model || '')) return step?.naiRef && step.naiAction === 'generate' ? 'NAI Anlas: 레퍼런스 +5' : 'NAI Anlas: 레퍼런스 +5 (img2img)';
  const p = +(stepMeta(String(r.model || '').split(' ')[0]).price || 0); return p ? `~$${p.toFixed(3)}` : '';
}
function renderAuteur(d, r, crit) {
  const m = catalogEntry(r.model) || catalogEntry(d.decision.model);
  const used = r.model;
  const chosen = catalogEntry(d.decision.model);
  const switched = chosen && !String(used).startsWith(chosen.id.split('#')[0]);
  $('critBox').hidden = false;
  $('critChoice').textContent = (d.decision.idea_ko ? `💡 아이디어: ${d.decision.idea_ko}\n` : '') + `🎬 ${currentPersona().name} 감독의 선택: ${stepMeta(chosen?.id || used).label || chosen?.k || used}`
    + (switched ? `\n→ 예비로 전환해서 씀: ${stepMeta(String(used).split(' ')[0]).label || used}` : '')
    + `\n이유: ${d.decision.reason_ko || '-'}\n전략: ${({ edit: '✂️ 편집', style: '🖌️ 스타일', reference: '🎭 재창조', txt2img: '🆕 새로 그리기' })[d.decision.strategy]}`
    + `${d.genSrc !== src ? ' · 직전 결과를 원본으로 사용' : ''} · 비용 ${costLine(r, dir.steps?.[0]) || '-'}`
    + `\n상황: ${SITUATIONS[d.decision.situation] || d.decision.situation || '-'} · ${(m || chosen)?.free || /^pollinations:/.test(used) ? '🆓 무료' : '💳 유료'}`
    + `${d.decision.params?.loras?.length ? ' · LoRA ' + d.decision.params.loras.join(', ') : ''}${(m || chosen)?.base ? ' · ' + (m || chosen).base : ''}`
    + ` · 감독 LLM ${d.director || '-'}${/:free$|^civitai:/.test(d.director || '') ? ' (🆓)' : ''}`;
  $('critText').textContent = crit ? `💬 ${crit.critique_ko}  (자평 ${crit.score}/10)` : crit === false ? '💬 (논평을 못 받았어요)' : $('critOn')?.checked ? '💬 감독이 결과를 보는 중… (그림은 이미 완성)' : '💬 논평은 꺼져 있어요 (⚙️ 고급 → 💬 감독 논평 받기)';
  const box = $('critChips'); box.textContent = '';
  for (const n of crit?.next || []) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '👉 ' + n; b.onclick = () => { $('instr').value = n; updateGo(); goAuteur(); }; box.appendChild(b); }
  $('btnRefine').hidden = !crit?.refine; $('btnRefine').title = crit?.refine || '';
}
async function goAuteur(opt = {}, ov = {}) {
  if (ctrl) { ctrl.abort(); return; }
  if (!unlocked || !KEYP.some((p) => keys[p])) { setStatus('먼저 PIN으로 잠금을 풀어 주세요.', true); return; }
  if (!src) { setStatus('먼저 그림을 넣어 주세요.', true); return; }
  const fb = ov.fallback && dir?.ai ? pendingFallback : null; // owner pressed '다른 모델로 대신 그리기': reuse the plan, run the next models
  const unc = ov.uncensor && dir?.ai ? { idea: dir.idea || dir.decision?.idea || null, instr: dir.instr } : null; // 🔓 무검열 모델로 다시
  let instr = unc ? unc.instr : fb ? dir.instr : ov.refine ? '(감독 자체 보완 — 직전 결과를 이어서) ' + ov.instr : ov.instr ?? $('instr').value.trim();
  if (style != null && !ov.refine && !ov.retry && !ov.hotter && !fb && !unc) instr = (instr ? instr + ' / ' : '') + '그림체 프리셋: ' + STYLES[style][0];
  const mode = $('adultMode').value;
  const lastAdult = !!sessionTurns[sessionTurns.length - 1]?.adult;
  let adult = !!unc || mode === 'on' || (mode === 'auto' && (isAdultRequest(instr) || lastAdult || memory().some((m) => isAdultRequest(m))));
  if (mentionsMinor(instr)) { setStatus('❌ 미성년자로 보이는 요청은 하지 않아요. 모든 인물은 성인이어야 해요.', true); lastRun = { adult, auteur: true, refused: 'minor' }; return; }
  if (adult && !adultConsent()) { setStatus('무검열 모드를 취소했어요.'); return; }
  // "기억해: …" is always a standing preference — store before directing so it applies now.
  const explicit = ov.refine || fb || unc ? [] : explicitMemories(instr);
  if (explicit.length) setMemory(mergeMemory(memory(), explicit));
  const persona = currentPersona();
  ctrl = new AbortController(); const t0 = Date.now(); const secs = () => Math.round((Date.now() - t0) / 1000);
  $('btnGo').textContent = '⏹ 취소';
  let label = ''; const tick = setInterval(() => setStatus(`⏳ ${label} ${secs()}초`), 1000);
  hideFallback();
  try {
    const deep = !!$('deepThink')?.checked;
    label = deep ? `🧠 ${persona.name} 감독이 깊게 생각하는 중…` : '🧠 구상 중…'; setStatus('⏳ ' + label);
    const picked = $('model').value;
    // v10: "NAI로 …" in the instruction pins NAI V5 (beats a stale dropdown pick); otherwise the dropdown pick is the pin.
    const pinId = unc ? null : wantsNAI(instr) && !ov.refine ? 'nai:nai-diffusion-5-full' : picked !== 'auto' ? picked : null;
    const onPhase = (ph) => { label = ph === 'reason' ? `🧠 ${persona.name} 감독이 그림과 지시를 연상·사유 중…` : `✍️ ${persona.name} 감독이 프롬프트·모델을 정하는 중…`; setStatus('⏳ ' + label); };
    const T = { start: Date.now() };
    // v12 default: ONE fast call (Grok 4.7 ∥ Gemini Flash race; adult: uncensored vision models race). 🧠 깊게 생각하기 = v11 reasoning path.
    const direct = (isAdult, hint) => deep
      ? directAuteur(src, instr, keys, { persona, memory: memory(), session: sessionTurns, pinnedId: pinId, freeFirst: freeFirst(), onPhase, signal: ctrl.signal, adult: isAdult, idea: hint?.full || null })
      : fastAuteur(src, instr, keys, { persona, memory: memory(), session: sessionTurns, pinnedId: pinId, signal: ctrl.signal, adult: isAdult, ideaHint: hint?.ko || '' });
    const uncHint = unc?.idea ? { ko: unc.idea.idea_ko || '', full: unc.idea.ideas ? unc.idea : null } : null;
    let a = fb ? dir.a : await direct(adult, uncHint);
    // The director saw explicit intent the keyword check missed → same concept on the uncensored director (after consent).
    if (!fb && !adult && mode === 'auto' && a.idea?.adult_level === 'explicit' && adultConsent()) { adult = true; label = '🔞 무검열 감독으로 다시 구상 중…'; a = await direct(true, { ko: a.idea.idea_ko, full: a.idea.ideas ? a.idea : null }); }
    T.plan = Date.now() - T.start;
    const d = a.decision;
    const memBefore = memory();
    // Director proposes standing prefs; accept them only when the OWNER signalled permanence (never from self-refine rounds).
    const standing = !ov.refine && /항상|앞으로|늘\s|매번|계속|기억|언제나|always|remember|from now on/i.test(instr);
    const revoke = !ov.refine && /잊어|그만|하지\s*마|빼\s*줘|없애|forget|stop/i.test(instr);
    d.memory_add = standing ? d.memory_add : []; d.memory_remove = revoke ? d.memory_remove : [];
    setMemory(mergeMemory(memBefore, [...d.memory_add, ...explicit], d.memory_remove));
    const { steps, plan } = fb ? dir : stepsFromDecision(d, keys);
    if (!fb) plan.handoff_lazy = !!d.handoff_lazy;
    const genSrc = fb ? dir.genSrc : d.use_previous_result && prevResultImg ? prevResultImg : src;
    // Strict = no silent model switch: owner pinned a model, or the director chose NAI (owner rule: NAI V5 only, never a silent fallback).
    const strict = !!pinId || /^nai:/.test(steps[0]?.id || '');
    if (!fb) { dir = { spec: a.spec || {}, plan, director: a.director, vision: a.vision, skipped: a.skipped, instr, adult, ai: true, decision: d, steps, genSrc, a, strict, pinned: pinId, idea: a.idea || null, ideaBy: a.ideaBy || null, uncensored: !!unc, fast: !!a.fast }; renderDirector(); }
    if (opt.planOnly || d.model === 'sub_handoff' || !steps.length) {
      const handoff = !opt.planOnly;
      label = '📲 앱별 프롬프트 쓰는 중…'; await prefetchHandoffs();
      $('more').open = true;
      lastRun = { auteur: true, director: true, planOnly: true, handoff, adult, decision: d, idea: a.idea || null, ideaBy: a.ideaBy || null, uncensored: !!unc, directorModel: a.director, fast: !!a.fast, timings: { plan: T.plan, total: Date.now() - T.start }, secs: secs(), prompts: { gpt: subPrompt('gpt'), gemini: subPrompt('gemini'), grok: subPrompt('grok') } };
      setStatus((handoff ? `🆓 감독 선택: 구독 앱으로 넘기기 (${secs()}초) · 아래 자세히 → 📲 ChatGPT·Gemini·Grok 버튼으로 앱별 프롬프트 복사 · ` : `📝 감독 구상 완료 (${secs()}초) · `) + (d.idea_ko ? '💡 ' + d.idea_ko + ' · ' : '') + d.summary_ko);
      return;
    }
    T.genStart = Date.now();
    await generateFromPlan(t0, (l) => { label = l; }, fb ? { chain: fb.rest, allowFallback: true } : {});
    T.gen = Date.now() - T.genStart;
    const gen = lastRun;
    prevResultImg = await makeImg(result.blob);
    sessionTurns.push({ instr, adult, modelK: d.model, model: gen.model, prompt: d.prompt, critique: '' }); saveSession();
    renderAuteur(dir, { model: gen.model, buzz: gen.buzz }, null);
    const usedLabel = /^nai:/.test(gen.model) ? 'NovelAI V5 Full' + (/Reference|레퍼런스/.test(gen.model) ? ' · 캐릭터 레퍼런스' : ' · img2img') : stepMeta(String(gen.model).split(' ')[0]).label || catalogEntry(gen.model)?.k || catalogEntry(d.model)?.k || gen.model;
    const total = secs();
    resLine((gen.switched ? '⚠️ ' : '') + String(usedLabel).replace(/\s*\(.*$/, ''), total, gen.buzz != null ? ` · ⚡${gen.buzz}` : '');
    lastRun = { ...gen, auteur: true, persona: persona.id, freeFirst: freeFirst(), idea: a.idea || null, ideaBy: a.ideaBy || null, uncensored: !!unc, adult, fast: !!a.fast, deep, directorFree: !!a.directorFree, raced: a.raced || null,
      decision: { model: d.model, situation: d.situation, loras: d.params.loras, reason_ko: d.reason_ko, strategy: d.strategy, target_style: d.target_style, params: d.params, fallbacks: d.fallbacks, use_previous_result: d.use_previous_result, memory_add: d.memory_add, memory_remove: d.memory_remove, summary_ko: d.summary_ko, understanding_ko: d.understanding_ko, prompt: d.prompt, tags: d.tags },
      usedPrevious: genSrc !== src, critique: null, memory: memory(), memoryBefore: memBefore, explicitMemory: explicit, sessionLen: sessionTurns.length, refine: !!ov.refine, retry: !!ov.retry, hotter: !!ov.hotter,
      timings: { plan: T.plan, gen: T.gen, total: Date.now() - T.start }, secs: total };
    setStatus(`✅ 완료 (${total}초) · ${gen.switched ? '⚠️ 실제 사용 모델 ' + (stepMeta(String(gen.model).split(' ')[0]).label || gen.model) + ' (선택 ' + (catalogEntry(d.model)?.k || d.model) + ' 대신)' : usedLabel}${gen.buzz != null ? ' · ⚡' + gen.buzz + ' Buzz' : ''}${gen.tried?.length ? ' · 예비 전환: ' + gen.tried.join(', ') : ''}`);
    // 💬 critique is optional (⚙️ 고급) and never blocks: the image is already on screen.
    if ($('critOn')?.checked) runCritique(instr, d, persona, adult);
  } catch (e) {
    lastRun = { adult, auteur: true, director: true, error: e.message, refused: e instanceof MinorRefusal ? 'minor' : null, strictStop: !!e.strictStop, tried: e.tried || [] };
    if (e.strictStop) showStrictStop(e, () => goAuteur({}, { fallback: true }));
    else setStatus('❌ ' + (e.message || e), true);
    offerUncensor(e.message + ' ' + (e.tried || []).join(' '));
  } finally { clearInterval(tick); ctrl = null; $('btnGo').textContent = '✨ 그리기'; }
}
// Local test server only: time one LLM call (returns text + ms, never keys).
if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) window.__cbTest.bench = async (id, sys, user, withImg, opt = {}) => {
  const i = id.indexOf(':'); const t = performance.now();
  const content = withImg ? [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: src.llmUrl || src.dataUrl } }] : user;
  try { const out = await chat(id.slice(0, i), id.slice(i + 1), [{ role: 'system', content: sys }, { role: 'user', content }], keys, null, { json: opt.json ?? !/^openrouter/.test(id), maxTokens: opt.maxTokens || 900, effort: 'low', temperature: 0.8 }); return { ms: Math.round(performance.now() - t), text: out }; }
  catch (e) { return { ms: Math.round(performance.now() - t), err: String(e.message || e).slice(0, 200) }; }
};
if (window.__cbTest.bench) window.__cbTest.fastBench = async (chain, adult, instr) => {
  const t = performance.now();
  try { const a = await fastAuteur(src, instr, keys, { adult, chain, persona: currentPersona() }); const d = a.decision; return { ms: Math.round(performance.now() - t), by: a.ideaBy, model: d.model, idea: d.idea_ko, age: a.idea.apparent_age, level: a.idea.adult_level, prompt: d.prompt.slice(0, 300), tags: d.tags.slice(0, 200), skipped: a.skipped }; }
  catch (e) { return { ms: Math.round(performance.now() - t), err: String(e.message || e).slice(0, 200) }; }
};
function runCritique(instr, d, persona, adult) {
  const blob = result?.blob; if (!blob) return;
  const runId = lastRun; lastRun.critiquePending = true;
  (async () => {
    let crit = null;
    try { crit = await critiqueResult({ dataUrl: await blobToDataUrl(blob) }, keys, { instruction: instr, decision: d, persona, adult, freeFirst: freeFirst() }); } catch { crit = false; }
    if (result?.blob !== blob) return;
    lastCritique = crit; const t = sessionTurns[sessionTurns.length - 1]; if (t) t.critique = crit?.critique_ko || '';
    renderAuteur(dir, { model: runId.model, buzz: runId.buzz }, crit);
    runId.critique = crit; runId.critiquePending = false;
  })();
}
Object.assign(window.__cbTest, { memory: () => memory(), session: () => sessionTurns.map((t) => ({ instr: t.instr, modelK: t.modelK, adult: t.adult })), critique: () => lastCritique });
