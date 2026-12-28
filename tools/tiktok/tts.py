# VOICEVOX CORE で script.json の セリフを よみあげる
#   使い方: python tts.py <VOICEVOXの おきば> <出力フォルダ>
#   おきば: voicevox_onnxruntime-*/ , open_jtalk_dic_utf_8-1.11/ , vvm/<番号>.vvm
import glob, json, os, sys, wave
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

base, out = sys.argv[1], sys.argv[2]
here = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(os.path.join(here, 'script.json'), encoding='utf-8'))
ort = Onnxruntime.load_once(filename=glob.glob(f'{base}/voicevox_onnxruntime-*/lib/libvoicevox_onnxruntime.so.*')[0])
syn = Synthesizer(ort, OpenJtalk(f'{base}/open_jtalk_dic_utf_8-1.11'))
for n in sorted({v['vvm'] for v in S['voices'].values()}):
    with VoiceModelFile.open(f'{base}/vvm/{n}.vvm') as m:
        syn.load_voice_model(m)
os.makedirs(out, exist_ok=True)
info = {}
for sc in S['scenes']:
    for k, (who, text, _sub) in enumerate(sc["lines"]):
        v = S['voices'][who]
        q = syn.create_audio_query(text, v['style'])
        q.speed_scale, q.pitch_scale, q.intonation_scale = v['speed'], v['pitch'], v['intonation']
        q.pre_phoneme_length, q.post_phoneme_length = 0.05, 0.1
        lid = f"{sc['id']}_{k}"
        with open(f'{out}/{lid}.wav', 'wb') as f:
            f.write(syn.synthesis(q, v['style']))
        with wave.open(f'{out}/{lid}.wav') as w:
            info[lid] = round(w.getnframes() / w.getframerate(), 3)
        yomi = ' '.join(''.join(m.text for m in p.moras) for p in q.accent_phrases)
        print(lid, who, info[lid], yomi)
json.dump(info, open(f'{out}/durations.json', 'w'))
print('total voice', round(sum(info.values()), 1))
