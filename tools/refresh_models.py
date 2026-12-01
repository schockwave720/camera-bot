#!/usr/bin/env python3
"""Regenerate camera-bot models.json (Civitai catalog for the 🎬 AI 감독).

For every curated seed: pick the NEWEST published version whose baseModel matches, price it with the orchestrator
whatif endpoint (no Buzz spent), keep it only if generation is enabled. Then discover the month's most-downloaded
checkpoints per ecosystem and add the top few that also pass whatif.
Usage: CIVITAI_KEY=... python3 tools/refresh_models.py [--out models.json]   (key read from env; never written to the file)
"""
import json, os, sys, time, subprocess, datetime, urllib.parse
from pathlib import Path

KEY = os.environ.get('CIVITAI_KEY', '').strip()
OUT = Path(sys.argv[sys.argv.index('--out') + 1]) if '--out' in sys.argv else Path(__file__).resolve().parent.parent / 'models.json'
API = 'https://civitai.com/api/v1'
ORCH = 'https://orchestration.civitai.com/v2/consumer/workflows?whatif=true'

# kind: civitai = textToImage (SDXL family, img2img + LoRA); civgen = imageGen comfy ecosystems.
ECO = {
    'SDXL 1.0': {'kind': 'civitai', 'air': 'sdxl'}, 'Pony': {'kind': 'civitai', 'air': 'sdxl'}, 'Illustrious': {'kind': 'civitai', 'air': 'sdxl'}, 'NoobAI': {'kind': 'civitai', 'air': 'sdxl'},
    'ZImageTurbo': {'kind': 'civgen', 'air': 'zimageturbo', 'gen': {'engine': 'comfy', 'ecosystem': 'zImage', 'model': 'turbo'}, 'ops': ['txt2img']},
    'Krea 2': {'kind': 'civgen', 'air': 'krea2', 'gen': {'engine': 'comfy', 'ecosystem': 'krea2', 'model': 'turbo'}, 'ops': ['txt2img']},
    'Anima': {'kind': 'civgen', 'air': 'anima', 'gen': {'engine': 'comfy', 'ecosystem': 'anima'}, 'ops': ['txt2img', 'variant']},
}
DIALECT = {'SDXL 1.0': 'natural', 'Pony': 'pony', 'Illustrious': 'illustrious', 'NoobAI': 'illustrious', 'ZImageTurbo': 'natural', 'Krea 2': 'natural', 'Anima': 'illustrious'}
# k, model id, base, situations, media, censor, note, extra
SEEDS = [
    ('civ_lustify', 573152, 'SDXL 1.0', ['photo_adult', 'mature'], 'photo', 'none', 'LUSTIFY SDXL — explicit adult photo realism, bodies/skin; img2img'),
    ('civ_biglove', 897413, 'SDXL 1.0', ['photo_adult', 'asian', 'mature'], 'photo', 'none', 'Big Love SDXL — very popular NSFW photoreal, glamorous skin, good Asian faces; img2img'),
    ('civ_realfreedom', 138977, 'SDXL 1.0', ['photo_adult'], 'photo', 'none', '0x7 Realistic Freedom SDXL — raw amateur-style explicit realism'),
    ('civ_cyberpony', 443821, 'Pony', ['photo_adult'], 'photo', 'none', 'CyberRealistic Pony — explicit poses/acts via booru tags, realistic'),
    ('civ_catpony', 594973, 'Pony', ['semireal', 'photo_adult'], 'semireal', 'none', 'CatPony Real — 2.5D semi-real Pony, explicit tags'),
    ('civ_juggernaut', 133005, 'SDXL 1.0', ['photo_sfw', 'fashion'], 'photo', 'low', 'Juggernaut XL — cinematic SFW photoreal, cheap; img2img'),
    ('civ_artuniverse', 123313, 'SDXL 1.0', ['painterly'], 'art', 'low', 'Art Universe SDXL — painterly / fine-art / illustration looks'),
    ('civ_eventhorizon', 1645577, 'SDXL 1.0', ['fantasy', 'painterly'], 'art', 'none', 'Event Horizon XL — fantasy, sci-fi, dramatic concept art'),
    ('civ_oneobsession', 1318945, 'Illustrious', ['anime_adult'], 'anime', 'none', 'One obsession (Illustrious) — top monthly anime checkpoint, NSFW strong'),
    ('civ_wai', 827184, 'Illustrious', ['anime_adult', 'anime_sfw'], 'anime', 'none', 'WAI-illustrious — clean modern anime, NSFW capable'),
    ('civ_illustrij', 1025051, 'Illustrious', ['anime_sfw', 'semireal'], 'anime', 'none', 'Illustrij — polished anime / light 2.5D'),
    ('civ_matureritual', 994401, 'Illustrious', ['mature', 'anime_adult'], 'anime', 'none', 'MatureRitual — mature / middle-aged women in anime style'),
    ('civ_beretreal', 1360673, 'Illustrious', ['semireal', 'asian'], 'semireal', 'none', 'beret mix Real — semi-real 2.5D, East-Asian faces; img2img'),
    ('civ_miaomiao', 2026594, 'NoobAI', ['semireal'], 'semireal', 'none', 'MiaoMiao RealSkin (NoobAI) — realistic skin on anime base'),
    ('zit_zenith', 2237711, 'ZImageTurbo', ['photo_sfw', 'fashion'], 'photo', 'low', 'Zenith Z-Image Turbo — latest-gen photoreal txt2img, editorial'),
    ('zit_cyberrealistic', 2218365, 'ZImageTurbo', ['photo_sfw', 'mature'], 'photo', 'low', 'CyberRealistic Z-Image Turbo — natural realism incl. middle-aged faces, txt2img'),
    ('zit_asianutopian', 2247533, 'ZImageTurbo', ['asian', 'fashion'], 'photo', 'low', 'Asian Utopian Z-Image Turbo — Korean/Asian beauty realism, txt2img'),
    ('zit_darkbeast', 2242173, 'ZImageTurbo', ['photo_adult'], 'photo', 'none', 'DarkBeast Z-Image Turbo — explicit photoreal txt2img'),
    ('krea2_fineporn', 2762538, 'Krea 2', ['photo_adult'], 'photo', 'none', 'FinePorn Krea 2 Turbo — explicit high-detail photoreal txt2img'),
    ('anima_nova', 2604424, 'Anima', ['anime_sfw'], 'anime', 'low', 'Nova Anime (Anima) — newest anime architecture, img2img variant'),
]
# Base-model engines without a custom checkpoint.
BASES = [
    {'k': 'klein9b', 'label': 'Civitai FLUX.2 Klein 9B (편집·변형)', 'kind': 'civgen', 'base': 'Flux.2 Klein 9B', 'gen': {'engine': 'comfy', 'ecosystem': 'flux2Klein', 'modelVersion': '9b'},
     'editGen': {'modelVersion': '4b'}, 'ops': ['txt2img', 'variant', 'edit'], 'situations': ['photo_sfw', 'fashion', 'edit'], 'media': 'any', 'censor': 'low', 'dialect': 'natural',
     'note': 'FLUX.2 Klein 9B — newest open Flux; strong instruction edits (editImage) and img2img variants; not trained for nudity'},
    {'k': 'krea2_edit', 'label': 'Civitai Krea 2 Edit', 'kind': 'civgen', 'base': 'Krea 2', 'gen': {'engine': 'comfy', 'ecosystem': 'krea2', 'model': 'edit'},
     'ops': ['edit'], 'situations': ['edit', 'fashion'], 'media': 'any', 'censor': 'low', 'dialect': 'natural', 'note': 'Krea 2 Edit — open-weight instruction edit, keeps identity'},
]
LORAS = [
    ('lora_detail_xl', 122359, 'SDXL 1.0', 'Detail Tweaker XL', 0.6, ''),
    ('lora_micro_il', 1377820, 'Illustrious', 'Add Micro Details (Illustrious)', 0.5, 'addmicrodetails'),
    ('lora_micro_pony', 1377820, 'Pony', 'Add Micro Details (Pony)', 0.5, 'addmicrodetails'),
]
DISCOVER = ['Illustrious', 'ZImageTurbo', 'Krea 2', 'Anima', 'SDXL 1.0', 'Pony']
SIT_BY_BASE = {'Illustrious': ['anime_adult', 'anime_sfw'], 'NoobAI': ['anime_adult'], 'Pony': ['photo_adult', 'semireal'], 'SDXL 1.0': ['photo_adult', 'photo_sfw'],
               'ZImageTurbo': ['photo_sfw', 'photo_adult'], 'Krea 2': ['photo_sfw', 'photo_adult'], 'Anima': ['anime_sfw']}
MEDIA_BY_BASE = {'Illustrious': 'anime', 'NoobAI': 'anime', 'Anima': 'anime', 'Pony': 'semireal'}

def curl(url, method='GET', body=None):
    cmd = ['curl', '-s', '-m', '40', '-X', method, url, '-H', 'Content-Type: application/json']
    if KEY: cmd += ['-H', 'Authorization: Bearer ' + KEY]
    if body is not None: cmd += ['--data-binary', '@-']
    p = subprocess.run(cmd, input=json.dumps(body) if body is not None else None, capture_output=True, text=True)
    try: return json.loads(p.stdout)
    except Exception: return {'_raw': p.stdout[:300]}

def latest_version(mid, base):
    d = curl(f'{API}/models/{mid}')
    for v in d.get('modelVersions', []):
        if v.get('baseModel') == base and v.get('status', 'Published') == 'Published':
            return d, v
    return d, None

def tiny_jpeg():
    import base64, io
    try:
        from PIL import Image
        b = io.BytesIO(); Image.new('RGB', (512, 512), (128, 120, 110)).save(b, 'JPEG'); return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()
    except Exception:
        return 'https://picsum.photos/512'

def whatif(entry):
    if entry['kind'] == 'civitai':
        inp = {'model': entry['air'], 'prompt': 'portrait photo', 'negativePrompt': 'lowres', 'scheduler': 'eulerA', 'steps': 28, 'cfgScale': 5, 'width': 832, 'height': 1216, 'seed': 1, 'clipSkip': 2}
        step = {'$type': 'textToImage', 'input': inp}
    else:
        inp = {**entry['gen'], 'operation': 'createImage' if 'txt2img' in entry['ops'] else 'editImage', 'prompt': 'portrait photo', 'width': 832, 'height': 1216}
        if 'diffusionAir' in entry: inp['diffusionModel'] = entry['diffusionAir']
        if inp['operation'] == 'editImage': inp['images'] = [tiny_jpeg()]
        step = {'$type': 'imageGen', 'input': inp}
    d = curl(ORCH, 'POST', {'allowMatureContent': True, 'nsfwLevel': 'xxx', 'currencies': ['yellow'], 'steps': [step]})
    if 'cost' in d: return d['cost'].get('total'), None
    return None, json.dumps(d.get('errors') or d)[:160]

def build(mid, v, base, k, label, situations, media, censor, note):
    e = ECO[base]
    air = f"urn:air:{e['air']}:checkpoint:civitai:{mid}@{v['id']}"
    ent = {'k': k, 'label': label, 'kind': e['kind'], 'base': base, 'modelId': mid, 'versionId': v['id'], 'version': v['name'], 'situations': situations,
           'media': media, 'censor': censor, 'dialect': DIALECT[base], 'note': note, 'updated': v.get('publishedAt') or v.get('createdAt')}
    if e['kind'] == 'civitai':
        ent.update({'air': air, 'ops': ['txt2img', 'img2img']})
    else:
        gen = dict(e['gen'])
        if base == 'Krea 2' and not ('turbo' in v['name'].lower() or 'turbo' in label.lower()): gen['model'] = 'raw'
        ent.update({'gen': gen, 'diffusionAir': air, 'ops': list(e['ops'])})
    return ent

def main():
    models, skipped = [], []
    for k, mid, base, sits, media, censor, note in SEEDS:
        d, v = latest_version(mid, base)
        if not v: skipped.append(f'{k}: no {base} version'); continue
        ent = build(mid, v, base, k, f"{d.get('name', k)[:40]} · {v['name'][:24]}", sits, media, censor, note)
        buzz, err = whatif(ent)
        if buzz is None: skipped.append(f'{k} @{v["id"]}: {err}'); continue
        ent['buzz'] = buzz; models.append(ent); print('OK', k, v['id'], buzz, flush=True); time.sleep(0.3)
    for b in BASES:
        ent = dict(b); buzz, err = whatif(ent)
        if buzz is None: skipped.append(f"{b['k']}: {err}"); continue
        ent['buzz'] = buzz; models.append(ent); print('OK', b['k'], buzz, flush=True)
    seen = {m.get('modelId') for m in models}
    for base in DISCOVER:
        q = urllib.parse.urlencode({'types': 'Checkpoint', 'sort': 'Most Downloaded', 'period': 'Month', 'baseModels': base, 'nsfw': 'true', 'limit': 8})
        found = 0
        for m in curl(f'{API}/models?{q}').get('items', []):
            if found >= 2 or m['id'] in seen: continue
            v = next((x for x in m.get('modelVersions', []) if x.get('baseModel') == base), None)
            if not v: continue
            ent = build(m['id'], v, base, f"disc_{m['id']}", f"{m['name'][:40]} · {v['name'][:24]}", SIT_BY_BASE.get(base, []), MEDIA_BY_BASE.get(base, 'photo'),
                        'none' if m.get('nsfw') else 'low', f"이번 달 인기 {base} 체크포인트 (다운로드 {m['stats'].get('downloadCount')})")
            ent['discovered'] = True
            buzz, err = whatif(ent)
            if buzz is None: skipped.append(f"disc {m['id']}: {err}"); continue
            ent['buzz'] = buzz; models.append(ent); seen.add(m['id']); found += 1; print('DISC', base, m['name'][:40], buzz, flush=True)
    loras = []
    for k, mid, base, label, strength, trig in LORAS:
        d, v = latest_version(mid, base)
        if not v: skipped.append(f'{k}: no version'); continue
        loras.append({'k': k, 'label': label, 'air': f'urn:air:sdxl:lora:civitai:{mid}@{v["id"]}', 'base': base, 'strength': strength, 'trigger': trig})
    out = {'generated': datetime.datetime.now(datetime.timezone.utc).isoformat(timespec='seconds'), 'source': 'tools/refresh_models.py', 'models': models, 'loras': loras, 'skipped': skipped}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print(f'wrote {OUT}: {len(models)} models, {len(loras)} loras, skipped {len(skipped)}'); [print('  skip', s) for s in skipped]

if __name__ == '__main__':
    if not KEY: print('CIVITAI_KEY env var needed for whatif pricing'); sys.exit(1)
    main()
