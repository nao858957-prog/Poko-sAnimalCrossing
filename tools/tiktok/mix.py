# 撮影した コマ + こえ + BGM + こうかおん → たて動画 (1080x1920 / 30fps)
#   使い方: python3 mix.py <コマの フォルダ> <こえの フォルダ> <出力.mp4>
import json, os, subprocess, sys

frames, voice, out = sys.argv[1:4]
here = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(f'{here}/script.json', encoding='utf-8'))
D = json.load(open(f'{voice}/durations.json'))
BGM = f'{here}/../../assets/tonari.mp3'
FPS, LEAD, GAP, TAIL = 30, 0.25, 0.3, 0.4   # capture.mjs と おなじ
work = os.path.dirname(os.path.abspath(out))

def ff(*a):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *a], check=True)

T, start, clips, voices = 0.0, {}, [], []
for sc in S['scenes']:
    sid = sc['id']
    n = len([f for f in os.listdir(f'{frames}/{sid}') if f.endswith('.jpg')])
    at = LEAD
    for k in range(len(sc['lines'])):
        lid = f'{sid}_{k}'
        voices.append((f'{voice}/{lid}.wav', T + at))
        start[lid] = T + at
        at += D[lid] + GAP
    start[sid] = T
    vf = 'scale=1080:1920,format=yuv420p'
    if sid == 'count':   # よるの 場面は すこし あかるく
        vf = 'eq=gamma=1.18,' + vf
    ff('-framerate', str(FPS), '-i', f'{frames}/{sid}/f%04d.jpg', '-vf', vf, '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', f'{work}/{sid}.mp4')
    clips.append(f"file '{work}/{sid}.mp4'")
    T += n / FPS
open(f'{work}/clips.txt', 'w').write('\n'.join(clips))
ff('-f', 'concat', '-safe', '0', '-i', f'{work}/clips.txt', '-c', 'copy', f'{work}/silent.mp4')

# こうかおん (すべて ここで 合成)
def synth(name, expr, dur):
    ff('-f', 'lavfi', '-i', f"aevalsrc='{expr}':s=48000:d={dur}", f'{work}/{name}.wav')
    return f'{work}/{name}.wav'
bell = synth('bell', '0.5*sin(2*PI*98*t)*exp(-t*0.9)+0.25*sin(2*PI*196.5*t)*exp(-t*1.2)+0.12*sin(2*PI*262*t)*exp(-t*1.7)+0.08*sin(2*PI*431*t)*exp(-t*3)', 3.2)
chime = synth('chime', 'if(lt(t,0.09),sin(2*PI*784*t),if(lt(t,0.18),sin(2*PI*1047*t),sin(2*PI*1319*t)*exp(-(t-0.18)*7)))*0.25', 0.7)
boom = synth('boom', '(random(0)*2-1)*exp(-t*7)*0.35+sin(2*PI*70*t)*exp(-t*5)*0.4+(random(1)*2-1)*between(t,0.25,0.9)*exp(-(t-0.25)*5)*0.12*gt(random(2),0.93)*6', 1.1)

b0, c3, k = start['bell'], start['count_2'], start['kuji']
sfx = [(bell, b0 + i / FPS, 1.0) for i in (20, 68, 116)]
sfx += [(boom, c3 + d, 0.8) for d in (0.05, 0.6, 1.25, 2.0)]
kuji_n = len(os.listdir(f'{frames}/kuji'))
sfx += [(chime, k + round(kuji_n * 0.45) / FPS, 1.0), (chime, start['chat'] + 46 / FPS, 0.8), (chime, start['winter'], 0.8), (chime, start['cta'], 0.8), (chime, start['life'] + 20 / FPS, 0.8)]

inputs, filt, vl, sl = [], [], [], []
def add(path):
    inputs.extend(['-i', path])
    return len(inputs) // 2 - 1
for path, t in voices:
    i = add(path); ms = round(t * 1000)
    filt.append(f'[{i}:a]aresample=48000,loudnorm=I=-15:TP=-2,aresample=48000,adelay={ms}|{ms}[v{i}]'); vl.append(f'[v{i}]')
for path, t, vol in sfx:
    i = add(path); ms = round(t * 1000)
    filt.append(f'[{i}:a]volume={vol * 0.6:.2f},adelay={ms}|{ms}[s{i}]'); sl.append(f'[s{i}]')
i = add(BGM)
filt.append(f'[{i}:a]aresample=48000,atrim=0:{T:.2f},volume=0.55,afade=t=in:d=0.6,afade=t=out:st={T - 2.2:.2f}:d=2.2[bgm]')
filt.append(f"{''.join(vl)}amix=inputs={len(vl)}:normalize=0:duration=longest,apad,atrim=0:{T:.2f},asplit=2[vo][key]")
filt.append('[bgm][key]sidechaincompress=threshold=0.04:ratio=2.5:attack=30:release=350[duck]')
filt.append(f"[vo][duck]{''.join(sl)}amix=inputs={2 + len(sl)}:normalize=0:duration=longest,atrim=0:{T:.2f},loudnorm=I=-14:TP=-1.5,aresample=48000[a]")
ff(*inputs, '-filter_complex', ';'.join(filt), '-map', '[a]', '-ac', '2', '-c:a', 'aac', '-b:a', '192k', f'{work}/audio.m4a')
ff('-i', f'{work}/silent.mp4', '-i', f'{work}/audio.m4a', '-c', 'copy', '-shortest', '-movflags', '+faststart', out)
print('done', out, round(T, 1), 's')
