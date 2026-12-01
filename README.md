# 📷 카메라 봇 — AI 사진 변환 PWA

사진을 찍고(또는 갤러리/공유로 보내고) 말하거나 적으면, 명화·수채화·지브리풍·카툰·픽사 3D·사이버펑크·연필스케치 등 원하는 스타일로 바꿔 줍니다.
서버 없는 정적 웹앱(GitHub Pages). 앱을 열고 PIN(기본 9508, 숫자 4자리 이상)을 입력하면 내장된 암호화 키 금고가 메모리에서만 열립니다. 직접 넣은 키는 이 기기 브라우저에만 암호화되어 저장되고, 내장 키보다 우선합니다. 각 AI 회사 API로 직접 전송됩니다. 저장소·주소창·저장소 파일에는 원문 키가 없습니다.

- 앱: https://schockwave720.github.io/camera-bot/
- 바로 촬영: https://schockwave720.github.io/camera-bot/?mode=camera  (`qr.png`를 폰 카메라로 스캔)

## 사용법
1. 링크를 Chrome(안드로이드)/Safari(아이폰)에서 열기 → PIN(기본 9508)을 입력하면 바로 그림을 만들 수 있습니다. 다시 열면 PIN이 필요합니다. ⚙️에서 키를 직접 넣으면 그 값이 이 기기에 저장되고 내장 키보다 우선합니다.
2. 홈 화면에 추가: 안드로이드 Chrome ⋮ → "앱 설치/홈 화면에 추가", 아이폰 Safari 공유 → "홈 화면에 추가".
3. 📸 카메라(앱 안 실시간 카메라) / 🖼️ 갤러리 / 📷 기본카메라 중 하나로 사진.
4. 스타일 버튼을 누르거나 🎤 로 말하기(한국어) 또는 직접 입력 → ✨ 변환하기.
5. 슬라이더로 전/후 비교, 📤 공유(Web Share), 💾 저장, 🔁 결과로 한 번 더. 🕘 기록은 IndexedDB(최근 60장).

카메라에서 바로 열기: QR 스캔(`?mode=camera` → 실시간 카메라가 바로 뜸), 홈 화면 아이콘 길게 누르기 → "바로 촬영" 바로가기(안드로이드),
갤러리/카메라 앱의 **공유 → 카메라 봇** (안드로이드, 앱 설치 후 Web Share Target).

## 모델 · 공급자 (브라우저 직접 호출, CORS 모두 허용 확인 2026-12-01)
| 공급자 | 엔드포인트 | 모델 |
|---|---|---|
| WaveSpeed | `api.wavespeed.ai/api/v3/<model>` → `/predictions/<id>/result` | **기본: bytedance/seedream-v5.0-flash/edit (~$0.027)**, Seedream 5.5/5.0 Pro, Nano Banana 2.1/Pro, Qwen-Image 3.0, FLUX Kontext/FLUX.2, Grok Imagine 2.0 등 `/models`의 모든 edit 모델(매일 자동 갱신) |
| xAI | `api.x.ai/v1/images/edits` | grok-imagine-image, grok-imagine-image-2.0 (`/v1/image-generation-models`로 갱신) |
| Google Gemini | `generativelanguage.googleapis.com/v1beta/models/<m>:generateContent` | gemini-3.1-flash-image(Nano Banana 2), gemini-3-pro-image(Pro) 등 image 모델 자동 |
| OpenRouter | `openrouter.ai/api/v1/chat/completions` (modalities image) | google/gemini-*-image 등 |
| NovelAI | `image.novelai.net/ai/generate-image` (action img2img) | **nai-diffusion-5-full 만** |
| RunPod Serverless | `api.runpod.ai/v2/<endpoint>/run` + `/status/<job>` | 내 엔드포인트(ComfyUI/Flux/Qwen-Image-Edit 등) |

OpenAI 모델(gpt-image 등)은 모든 목록에서 제외됩니다. 자동 선택: 저렴한 기본(Seedream 5.0 Flash → Grok Imagine → Gemini Flash Image → OpenRouter → NAI → RunPod 순, 키가 있는 첫 번째).
지시에 "고퀄/고품질/최고/디테일"이 있으면 상위 모델(Seedream 5.5 → Gemini 3 Pro Image → Grok Imagine 2.0)로 올립니다. 드롭다운으로 직접 고를 수도 있습니다.
모든 공급자가 브라우저 CORS를 허용하므로 프록시는 필요 없습니다.

## RunPod Serverless
설정 → RunPod 키 + 엔드포인트 ID + 입력 템플릿. 앱이 `POST /v2/<id>/run {"input": <템플릿>}` 후 3초마다 `/status/<jobId>`를 COMPLETED까지 확인하고,
출력에서 첫 이미지(데이터 URL, http URL, base64 — worker-comfyui의 `output.images[].data` 포함)를 찾아 보여 줍니다.
템플릿 치환자: `{{prompt}} {{image_b64}} {{image_dataurl}} {{width}} {{height}} {{seed}}`.
- **기본 템플릿**: `{"prompt":"{{prompt}}","image":"{{image_b64}}"}` (직접 만든 핸들러용)
- **ComfyUI 템플릿** (`runpod/zimage-img2img-template.json`): [runpod-workers/worker-comfyui](https://github.com/runpod-workers/worker-comfyui) 형식
  `{"workflow":{...},"images":[{"name":"input.jpg","image":"data:..."}]}`. Z-Image Turbo img2img (denoise 0.65) — 박스의 `runpod_img.py`와 같은 모델 파일
  (z_image_turbo_bf16 / qwen_3_4b / ae). 다른 모델(Flux Kontext, Qwen-Image-Edit)은 ComfyUI에서 "Export (API)"한 워크플로를 붙여 넣고 텍스트에 `{{prompt}}`, LoadImage에 `input.jpg`.
RunPod 이용약관상 성인 콘텐츠는 금지입니다.


## 키 금고 (PIN 잠금)
앱에는 PIN으로만 열리는 **암호화된 내장 금고**(`keys.enc.js`, 암호문만)가 들어 있습니다. 암호화는 설정 링크와 같습니다(**PBKDF2-SHA256 31만 회 + AES-GCM 256**, 무작위 salt·IV). 원문 키는 저장소 파일·localStorage·sessionStorage·URL에 두지 않습니다.
- 처음 열면(이 기기에 따로 저장한 금고가 없으면) PIN 화면이 뜨고, **9508**(숫자 4자리 이상이면 변경 가능)을 입력하면 내장 키가 메모리에만 올라와 바로 변환할 수 있습니다. 설정 링크는 필요 없습니다. 새로고침하면 다시 PIN이 필요합니다.
- ⚙️에서 키를 직접 저장하면 그 내용이 이 기기 localStorage(`cb.vault`)에만 암호문으로 저장되고, **내장 키보다 우선**합니다. **PIN 변경**은 이 기기 금고만 다시 암호화하며, 내장 금고는 바꾸지 않습니다.
- PIN을 틀리면 다시 시도할 수 있고, 5번 실패한 뒤부터는 대기 시간이 늘어납니다.
- 헤더의 **🔒 잠금**으로 바로 잠글 수 있고, 화면을 30분 숨기면(다른 앱으로 이동 등) 자동으로 잠깁니다.
- ⚙️ 설정에는 잠금이 풀린 뒤에만 끝 4자리(`저장됨 ••••last4`)가 보입니다.
- 예전에 평문으로 저장된 키가 있으면, 다음에 열 때 PIN을 물어 금고로 옮긴 뒤 평문을 지웁니다.

## 설정 링크 (다른 기기에 키 넘기기)
⚙️ 설정의 **설정 링크 만들기**는 기본 꺼짐입니다. 켤 때만, 저장된 키·RunPod 엔드포인트/템플릿·선택한 모델·하루 한도를 **PIN으로 잠가** `https://schockwave720.github.io/camera-bot/#ek=…` 링크를 만듭니다.
- 암호화: **PBKDF2-SHA256 31만 회 + AES-GCM 256**, 링크마다 무작위 salt·IV. PIN은 링크에 들어가지 않습니다. PIN 칸 기본값은 **9508**(숫자 4자리 이상이면 바꿀 수 있음). PIN은 링크와 **다른 방법**(전화·직접 말하기)으로 알려 주세요.
- 복사: 클립보드 복사, 실패 시 텍스트 영역 폴백, 그리고 폰에서 잘 되는 **📤 공유**(Web Share).
- 상대 기기에서 열면 PIN 입력창이 뜹니다. **PIN이 맞고 키가 금고에 암호화되어 저장된 뒤에야** 주소창의 `#ek=`를 지웁니다. 그 PIN으로 금고가 열리므로 바로 변환할 수 있습니다. 그래서 카톡의 "다른 브라우저로 열기"가 빈 링크로 넘어가지 않습니다. PIN을 틀리면 다시 시도할 수 있고, 해시가 그대로 남습니다.
- 카톡·네이버·인스타·페이스북·라인 인앱 브라우저에서는 배너가 뜹니다: "카톡 안에서는 홈화면 설치가 안 돼요. 오른쪽 위 ⋮ → 다른 브라우저로 열기". 안드로이드는 Chrome으로 여는 `intent://` 버튼(해시 포함), iOS는 링크 복사 버튼.

단톡방·SNS·스크린샷·공용 PC에 설정 링크를 올리지 마세요.

## 보안
- 엄격한 CSP(`script-src 'self'`, 인라인 스크립트 없음), `referrer: strict-origin`.
- 내장 금고와(있을 경우) 이 기기 금고는 암호문만 저장합니다. 잠금이 풀린 화면에 끝 4자리만 표시(`저장됨 ••••last4`). 서비스워커는 API 요청을 캐시하지 않음. "모든 키 삭제"는 이 기기 금고만 지우고, 다음에 열면 내장 키를 다시 PIN으로 열 수 있습니다.
- 설정 링크는 위와 같이 PIN 암호화(`#ek=`). PIN·원문 키는 저장소와 링크에 없습니다(PIN 입력칸 기본값만 예외).
- Gemini 키는 Google Cloud 콘솔에서 HTTP 리퍼러를 `https://schockwave720.github.io/*` 로 제한 권장. 각 공급자에 월 한도 설정 권장. 앱 안에도 하루 비용 한도(기본 $3).

## 파일
`index.html` · `app.js`(UI) · `providers.js`(공급자 호출, 브라우저/Node 공용) · `director.js` · `auteur.js`(AI 감독) · `catalog.js`(v9 모델 목록 갱신) · `models.json`(Civitai 카탈로그) · `tools/refresh_models.py`(박스용 카탈로그 재생성) · `keys.enc.js`(내장 금고 암호문) · `sw.js`(오프라인 + 공유 수신) · `manifest.json`(설치, 바로가기, share_target) · `icons/` · `qr.png` · `runpod/`

## v5 — 붙여넣기 입력 + 🔞 무검열 모드

- **메뉴 이름 정리**: `📸 앱 안 카메라`(앱 화면 안에서 바로 찍기, 앞/뒤 전환) · `📱 폰 카메라 앱`(폰 기본 카메라 앱을 열어 찍기) · `🖼️ 갤러리` · `📋 붙여넣기`.
- **FastStone 식 그림 입력**: 어디서든 Ctrl+V(paste 이벤트), `📋 붙여넣기` 버튼(navigator.clipboard.read, 안 되면 점선 칸 길게 눌러 붙여넣기 안내), 끌어다 놓기, 갤러리, 공유받기(share_target), 카메라. 붙여넣은 그림도 사진과 똑같이 변환 재료가 됩니다.
- **무검열 모드** (자동 감지 / 항상 켜기 / 끄기): 음란·야하게·섹시·누드 등 지시어를 감지하면
  1. 그림 설명(비전): Gemini 3.5 Flash → OpenRouter Qwen3-VL 235B → Mistral Small 3.2 (나이 추정 포함)
  2. 프롬프트 재작성(무검열 LLM, OpenRouter): Hermes 4 405B → Dolphin Mistral 24B Venice → TheDrummer Cydonia 24B → Skyfall 36B. 거절/오류면 다음 모델. 자연어 프롬프트 + NAI 태그 둘 다 출력.
  3. 그림 모델: 실사 = WaveSpeed Z-Image Turbo img2img → Qwen-Image Edit 2511 → Wan 2.2 img2img → RunPod(엔드포인트 있을 때) → NovelAI → Civitai. 애니 = NovelAI nai-diffusion-5-full → WaveSpeed … 검열/오류/검은 화면이면 자동으로 다음 모델, 결과에 쓴 모델 표시.
  - 절대 규칙: 모든 인물은 성인. 지시어·그림 나이 추정·출력에서 미성년자 신호가 보이면 거절.
- 일반 요청은 그대로 Seedream 5.0 Flash 기본.
- Civitai 키가 금고에 추가됨(CORS OK). 계정 Buzz가 0이면 `insufficientBuzz`로 건너뜀.

## v6 — 🎬 디렉터 모드 (단순 img2img를 넘어서)
- **흐름**: 그림 분석 → 장면 명세 JSON(인물 정체성·복장·포즈·구도·카메라 앵글/렌즈/거리·광원 방향/색온도·질감·그림체·노출·색감·배경·분위기) → 디렉터 LLM이 지시를 명세에 합쳐 **프롬프트 자체를 새로 작성** → 전략 선택 → 그림체별 모델 체인.
- **디렉터 LLM**: 일반 = Grok 4.7 (xAI, 그림 분석+디렉팅 1회 통합 호출, reasoning low) → Gemini 3.5 Flash → Hermes 4 405B. 성인 = Gemini 분석 → OpenRouter 무검열 체인(Hermes 4 405B → Dolphin → Cydonia → Skyfall).
- **전략**: ✂️ 편집(작은 변경) · 🎭 레퍼런스 재창조(앵글·구도·포즈·복장 크게 변경, 원본은 인물 레퍼런스로만) · 🖌️ 스타일 변환(구도 유지).
- **모델 라우팅**
  - 실사: Seedream 5.0 Flash → Nano Banana 2.1 → Gemini 3.1 Flash Image → Grok Imagine → OpenRouter Gemini ("고퀄"이면 Seedream 5.5 → Nano Banana Pro → Gemini 3 Pro → Grok Imagine 2.0)
  - 애니: **NAI V5 Full Precise Reference** (character / character&style, txt2img 재창조, strength 2~2.5) 또는 img2img+캐릭터 레퍼런스 → 실사 체인 예비
  - 성인 실사: Qwen-Image Edit 2511 → Z-Image Turbo img2img(0.9) → Wan 2.2 → NAI → RunPod / 성인 애니: NAI V5 Precise Reference → Qwen → Z-Image
- **NAI Vibe Transfer**: V5에서는 API가 거부함(`encode-vibe` → 400 "This model does not support vibe transfer"). V5는 Precise Reference(캐릭터·스타일·의상)로 대체. V4.5는 규칙상 사용 안 함.
- **디렉터 시트**: 바뀐 항목 ★ 표시, 항목·프롬프트·NAI 태그·전략·그림체를 고쳐서 🔁 다시 생성(명세를 고치면 디렉터가 프롬프트를 다시 씀).
- **빠른 칩**: 앵글·광원·복장·클로즈업·그림체·색감·노출(밝기)·포즈·배경.
- **📲 구독 앱으로 보내기**: 📝 프롬프트만 짜기(그림 비용 0) → ChatGPT(`chatgpt.com/?q=`)·Grok(`grok.com/?q=`)·Gemini 앱 열기 + 프롬프트 자동 복사, 📤 사진+프롬프트 공유(Web Share로 앱 선택). OpenAI API는 쓰지 않음. Claude는 그림 생성 기능이 없어 제외.
- 디렉터 모드: 자동(기본, 의미 있는 지시면 켜짐) / 항상 / 끄기(⚡ v5 빠른 편집).

## v7 — ⚡ Civitai (civitai.red) 정식 경로

- **Civitai Orchestrator** (`orchestration.civitai.com/v2/consumer/workflows`, `textToImage` 스텝)로 **img2img(원본 + 변형 강도)** 와 **txt2img(새로 그리기)** 둘 다 지원. 브라우저 CORS 허용 확인 (github.io 오리진 그대로 반사).
- 비용: 노란 Buzz(구매분) 사용. 성인 모드는 `currencies: ["yellow"]` + `allowMatureContent: true`. 1장 ≈ 4–6 Buzz (SDXL 832×1216, 30스텝). 결과·상태줄·비용칩(⚡)에 실제 쓴 Buzz 표시.
- 잔액은 브라우저에서 못 읽음(civitai.com 잔액 API에 CORS 없음) → **civitai.red/user/buzz-dashboard** 에서 확인. Buzz 부족이면 `insufficientBuzz` 한국어 안내 후 다음 모델로.
- 모델 (2026-12-01 실제 생성 확인):
  | 용도 | 모델 | AIR |
  |---|---|---|
  | 🔞 실사 성인 (기본) | LUSTIFY! ZENITH V9 (SDXL) | `urn:air:sdxl:checkpoint:civitai:573152@3045803` |
  | 🔞 실사 Pony | CyberRealistic Pony v18 | `urn:air:sdxl:checkpoint:civitai:443821@2884631` |
  | 애니 (성인/일반) | WAI-illustrious-SDXL v17 | `urn:air:sdxl:checkpoint:civitai:827184@2883731` |
  | 일반 실사 | Juggernaut XL Ragnarok | `urn:air:sdxl:checkpoint:civitai:133005@1759168` |
- 프롬프트는 디렉터/무검열 LLM(Hermes 4 405B 등)이 쓴 것을 모델 말투로 바꿔 보냄: Pony = `score_9, score_8_up, …, rating_*` + 태그, Illustrious = 태그 + `masterpiece, best quality, …`, 실사 SDXL = 영어 문장. 네거티브에 미성년 관련 단어 항상 포함.
- 모델 선택에 Civitai 4종(⚡~Buzz 표시) + **⚡ Civitai 변형** 선택: 자동(전략별 편집 0.5 / 스타일 0.68 / 재창조 0.78) · 0.4 · 0.55 · 0.7 · 0.85 · txt2img.
- 순서: 🔞 실사 = **Civitai LUSTIFY img2img → Qwen Edit 2511 → Z-Image → Wan 2.2 → (RunPod) → NAI**. 🔞 애니 = NAI V5 → Civitai WAI-illustrious → … 일반 모드는 Seedream 5.0 Flash 기본 그대로, Civitai는 맨 끝 예비. Civitai를 직접 고르면 일반 모드도 디렉터가 영어 프롬프트를 짠 뒤 보냄.
- 작업 폴링 2.5초 간격, 5분 제한, 실패/차단/키 오류는 한국어 메시지. 미성년 차단은 그대로(지시·원본 분석·최종 프롬프트 모두 검사).

## v8 — 🎬 AI 감독 모드 (기본)

한 명의 AI 감독이 듣고 → 그림을 이해하고 → 프롬프트를 다시 쓰고 → **그림 모델까지 직접 고르고** → 만든 뒤 → 자기 페르소나 말투로 **논평**해요.

- **한 번의 감독 호출(JSON)**에 다 들어가요: 이해 요약, 전략(edit / style / reference / txt2img), 결과 그림체, 비율, 모델, 파라미터(Civitai denoise, NAI 레퍼런스 종류·강도), 고른 이유, 예비 모델 2–3개, 자연어 프롬프트 + booru 태그 + 네거티브, 메모리 추가/삭제 제안. 앱은 고른 모델의 프롬프트 방식(booru 또는 자연어)에 맞춰 보내요.
- 감독은 모델 카탈로그(`auteur.js` `CATALOG`)를 보고 골라요. 카탈로그에는 Civitai 4종, NAI V5 Full(Precise Reference 포함), Seedream 5.0 Flash(일반 기본)/5.5, Nano Banana 2.1/Pro, Gemini 이미지, Grok Imagine, Qwen Edit 2511, Z-Image Turbo, Wan 2.2가 들어 있어요. 성인 모드에서는 검열 없는 모델만 고를 수 있어요.
- **감독 LLM**
  - 일반: Grok 4.7이 그림을 직접 봐요 → Gemini 3.5 Flash → Hermes 4 405B
  - 성인: 그림 분석(Gemini 3.5 Flash → Qwen3-VL) 뒤 OpenRouter 무검열 모델(Hermes 4 405B → Dolphin Venice → Cydonia → Skyfall)
- **논평**: 감독이 결과 그림을 보고 한국어로 2–4문장 논평하고 자평 점수를 매겨요. 다음 지시 3개는 눌러서 바로 쓸 수 있는 칩으로 나와요. **🔁 감독이 스스로 한 번 더**를 누르면 자기 보완 지시로 직전 결과를 한 번 더 다듬어요.
  - 일반: Grok 4.7 → Gemini
  - 성인: Qwen3-VL → Gemini → Mistral Small. 다 안 되면 그림 설명을 받은 뒤 무검열 LLM이 논평을 써요.
- **🧠 감독 메모리** (localStorage `cb.dirMem`, 최대 12개)
  - "기억해: …", "앞으로 항상 …"은 무조건 저장돼요.
  - 감독이 제안한 메모리는 주인이 '항상/기억/계속' 같은 말을 했을 때만 받아들여요. 자기 보완 라운드에서는 메모리가 절대 늘지 않아요.
  - 칩을 눌러 고치고 ×로 지워요.
  - 매 감독 호출에 넣고, 프롬프트에서 빠지면 앱이 영어로 덧붙여 꼭 반영돼요.
- **대화 맥락** (sessionStorage): 같은 원본으로 한 최근 4번의 지시·모델·프롬프트·논평을 기억해요. "더 …" 같은 후속 지시는 감독이 직전 결과를 원본으로 다시 써요. 새 그림을 넣거나 🧹를 누르면 초기화돼요.
- **🎭 페르소나**: 🎨 관능 화가 · 🖼️ 도도한 큐레이터 · 📸 패션 포토그래퍼 · 🌸 일본 시티팝 일러스트 · ✍️ 직접 만들기(이름·스타일·취향·말투). 페르소나는 취향과 논평 말투에 영향을 줘요.
- **모델 직접 고르기**: 모델 목록 기본값은 "🎬 AI 감독이 고름"이에요. 다른 모델을 고르면 감독이 그 모델에 맞춰 프롬프트를 써요. 결과 카드에 감독이 고른 모델, 이유, 비용(⚡Buzz / NAI Anlas / $)이 나와요.
- 예전 모드도 남아 있어요: v6 디렉터(자동/켜기)와 ⚡ 빠른 편집.
- **v8 수정**: Civitai 성인 결과가 `AboveInputNSFWCeiling`으로 막히던 문제를 고쳤어요. 이제 workflow `nsfwLevel`을 명시해서 보내요(성인 `xxx`, 일반 `pg13`).

## v9 — 🧩 Civitai 최신 모델 전부 + 🆓 무료 옵션
- **모델 카탈로그 `models.json`** (34개, 2026-12-01 whatif 가격 확인): 상황별 최신 체크포인트 — 실사 성인(LUSTIFY·Big Love·Realistic Freedom·CyberRealistic Pony·Krea 2 FinePorn·Z-Image DarkBeast), 실사 일반/패션(Juggernaut·Z-Image Zenith·CyberRealistic ZIT), 동양인 얼굴(Z-Image Asian Utopian·Big Love·beret mix Real), 중년 여성(MatureRitual·CyberRealistic ZIT·LUSTIFY), 애니 성인/일반(One obsession·WAI·Illustrij·Anima Nova), 세미리얼(beret mix·MiaoMiao RealSkin·CatPony), 회화(Art Universe), 판타지(Event Horizon), 편집(FLUX.2 Klein 9B·Krea 2 Edit) + 이번 달 인기 체크포인트 자동 발견.
- **새 생태계 엔진 `civgen:`** — Civitai Orchestrator imageGen(comfy): Z-Image Turbo·Krea 2(txt2img), Anima(txt2img·img2img variant), FLUX.2 Klein(txt2img·variant·지시 편집). Civitai 키 그대로 사용.
- **LoRA**: SDXL/Pony/Illustrious 체크포인트에 Detail Tweaker XL·Add Micro Details를 감독이 붙일 수 있음 (`params.loras`).
- **🔄 모델 목록 갱신** (🎭 감독 패널): 브라우저에서 Civitai 공개 API(CORS 허용)로 각 모델의 최신 버전 + 생태계별 인기 2개를 찾아 whatif(0 Buzz)로 생성 가능·가격을 확인한 뒤 저장. 최신 Grok(4.7 이상만)·OpenRouter 무료 모델 목록도 함께 갱신. 박스 쪽은 `CIVITAI_KEY=… python3 tools/refresh_models.py`로 `models.json` 재생성.
- **💸 무료 우선** (체크박스): 켜면 감독 LLM을 무료 모델 먼저(일반: OpenRouter `:free` 비전 모델 / 성인: Civitai 무료 `civitai/qwen3.8`), 그림도 품질이 비슷하면 무료(🆓 구독 앱 넘기기 · 🆓 Pollinations)를 고름.
- **결과 카드**: 상황 · 🆓/💳 · Buzz · LoRA · 생태계 · 감독 LLM 표시.
- **무료의 한계(정직하게)**: Grok Bot 내장 GenerateImage/Video는 정적 PWA에서 호출 불가. OpenRouter·Civitai 무료 **그림** 모델은 없음(텍스트만). Pollinations는 SFW 전용·저화질(sana)·로고·원본 무시라 🔞 모드에서 제외. 구독 앱 넘기기는 수동 붙여넣기.

## v10 — NAI V5 확실히 쓰기 · 몰래 다른 모델로 바꾸지 않기
- **원인(v9 버그)**: 🎬 AI 감독 모드에서 모델 목록에 남아 있던 고정 모델(예: WaveSpeed MAI)이 감독 카탈로그에 없으면, 감독의 선택(NAI)보다 **앞에 몰래 끼워져 먼저 실행**됐어요. MAI가 성공하니 NAI는 아예 호출되지 않았고 카드엔 "예비로 전환"이라고 나왔어요. NAI V5 호출 자체는 정상이었어요.
- 이제 고정 모델은 감독에게 정식으로 전달되고(카탈로그 밖 모델도), 지시에 "NAI로/노벨AI"가 있으면 NAI V5로 고정돼요.
- **고정 모델이거나 감독이 NAI를 고르면 실패해도 다른 모델로 넘어가지 않아요.** 한 줄 오류(HTTP 코드 + 메시지)와 **🔁 다른 모델로 대신 그리기** 버튼이 뜨고, 눌러야만 다른 모델로 그려요.
- 고정하지 않은 일반 선택은 예비 전환을 유지하되, 결과 위에 크게 **⚠️ 실제 사용 모델: X (선택한 Y 실패: 이유)** 를 보여 줘요. 성공하면 늘 **🖼️ 실제 사용 모델** 표시.
- NAI는 보내기 직전에 model 필드가 `nai-diffusion-5-full`인지 확인하고, 받은 PNG의 NovelAI 메타데이터(`Source: NovelAI Diffusion V5 …`)로 V5가 그렸는지 확인해요.

## v11 — 버튼 하나 · 연상·사유하는 감독 · 무검열 자동 경로
- **화면 단순화**: 📷 사진 올리기(카메라/앨범 겸용) 1개 + 📋 붙여넣기 + 지시문 + ✨ 그리기. 모델 고정·무검열·페르소나·그림체·강도는 접힌 **⚙️ 고급** 안으로 (열림 상태 기억).
- **사유 단계**: 그리기 전에 감독 AI(일반: Grok 4.7+, 성인: OpenRouter 무검열 체인)가 사진(인물·유지할 정체성·조명·구도·스타일)과 의도를 분석하고 아이디어 3개를 떠올린 뒤 하나를 골라 "💡 아이디어"로 보여줌.
- **앱별 프롬프트**: ChatGPT(자연스러운 문장, 사진 참조), Nano Banana/Gemini(번호 매긴 편집 지시 + 얼굴 유지), Grok Imagine(짧고 생생하게), NAI V5(태그), Civitai(태그+품질 토큰)를 각각 따로 작성.
- **무검열**: 성인 의도는 자동으로 NAI V5 / Civitai(nsfwLevel xxx) / 무검열 LLM으로. 구독 앱으로 보낼 땐 같은 구도의 순화 버전. 거절되면 **🔓 무검열 모델로 다시** 한 번 탭 → 같은 아이디어 재사용.
- 한계: 각 회사 서버 쪽 필터는 앱이 없앨 수 없음. GPT·Gemini 이미지는 구독 앱 넘겨주기로만 (API 미사용). 미성년 관련은 항상 거절.
- NAI 응답 120초 시간 초과 시 한 줄 오류 (몰래 다른 모델로 바꾸지 않음은 v10 그대로).

## v12 — 빠르게 · 단순하게
- **측정 결과 (v11 → v12, 첫 그림이 화면에 뜰 때까지)**: 일반 57~91초 → **약 26초**, 성인 158초 → **약 24~29초**. v11은 감독 LLM을 2~5번(분석·사유·디렉팅·실패 재시도) 부르고, 그림 뒤에도 논평을 기다렸어요.
- **감독 호출 1번**: 사진(768px로 줄여서) + 지시 → 아이디어 · 모델 · 그 모델용 프롬프트만 한 번에. 일반은 Grok 4.7과 Gemini Flash를 **동시에** 불러 먼저 온 답을 써요. 성인은 OpenRouter 무검열 비전 모델(Mistral Small 3.2 · Qwen3-VL)과 Gemini를 동시에 불러요. 호출마다 30초 시간 제한이 있어요.
- **앱별 프롬프트(ChatGPT·Nano Banana·Grok)는 필요할 때만**: "자세히"를 열거나 넘기기 버튼을 누르면 그때 써요 (성인 그림은 순화한 버전).
- **논평은 기본으로 꺼짐**: 고급 → 💬를 켜면 그림이 먼저 뜨고 논평은 나중에 따로 와요. 🧠 깊게 생각하기(v11 방식)도 고급에 있어요.
- **초안은 빠르게**: Civitai는 22스텝, NAI는 23스텝. 상태 확인 간격을 줄였어요 (Civitai 1.2초, WaveSpeed 1초). 💎 고퀄을 켜거나 지시에 "고퀄"이라고 쓰면 스텝을 다 써요.
- **화면**: 처음 화면은 사진 · 붙여넣기 · 지시 · ✨ 그리기뿐이에요. 결과는 그림, `모델 · 소요시간` 한 줄, 버튼 3개(🔁 다시 · 🔥 더 야하게 / ✏️ 수정 지시 · 💾 저장·공유)예요. 감독 시트, 프롬프트, 전후 비교, 구독 앱으로 넘기기, 논평은 접힌 **자세히** 안에 있어요. 🔓 버튼은 거절이나 오류가 났을 때만 보여요.
- 규칙은 그대로예요: 몰래 다른 모델로 바꾸지 않음 (바뀌면 ⚠️ 헤더 표시), NAI는 nai-diffusion-5-full만, OpenAI API 안 씀, Grok은 4.7 이상만, 미성년자 관련 요청은 거절 (같은 호출에서 apparent_age도 확인), 키는 암호화된 상태로만 저장.
