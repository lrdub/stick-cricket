"""Render jobs.json with Kokoro (voice bm_george) into voice/george/<id>.mp3.
Only missing clips are rendered, so re-running after commentary edits is quick.
Setup: python3 -m venv ~/.venvs/tts && ~/.venvs/tts/bin/pip install kokoro-onnx soundfile
       model files from https://github.com/thewh1teagle/kokoro-onnx/releases (model-files-v1.0) in ~/.cache/kokoro
Run:   node build.mjs && ~/.venvs/tts/bin/python gen.py"""
import json, os, subprocess, sys, numpy as np
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', '..', 'voice', 'george')
MODEL = os.path.expanduser('~/.cache/kokoro')
VOICE = 'bm_george'
jobs = json.load(open(os.path.join(HERE, 'jobs.json')))
k = Kokoro(os.path.join(MODEL, 'kokoro-v1.0.onnx'), os.path.join(MODEL, 'voices-v1.0.bin'))
os.makedirs(OUT, exist_ok=True)

def trim(a, sr, thr=0.012, pad=0.015):
    idx = np.where(np.abs(a) > thr)[0]
    if not len(idx): return a
    p = int(pad * sr)
    return a[max(0, idx[0] - p): min(len(a), idx[-1] + p)]

todo = [j for j in jobs if not os.path.exists(os.path.join(OUT, j['id'] + '.mp3'))]
for n, j in enumerate(todo, 1):
    a, sr = k.create(j['text'], voice=VOICE, speed=1.16 if j['excited'] else 1.08, lang='en-gb')
    a = trim(np.asarray(a, dtype=np.float32), sr)
    a = a / max(1e-6, np.abs(a).max()) * (0.95 if j['excited'] else 0.85)  # even loudness across clips
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-',
                    '-codec:a', 'libmp3lame', '-b:a', '40k', os.path.join(OUT, j['id'] + '.mp3')],
                   input=a.tobytes(), check=True)
    if n % 50 == 0: print(f'{n}/{len(todo)}', file=sys.stderr, flush=True)
keep = {j['id'] + '.mp3' for j in jobs}
for f in os.listdir(OUT):
    if f.endswith('.mp3') and f not in keep: os.remove(os.path.join(OUT, f))
print(f'rendered {len(todo)}, total {len(jobs)}', file=sys.stderr)
