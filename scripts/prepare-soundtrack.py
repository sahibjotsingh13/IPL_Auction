"""Prepare the user-supplied Yello MP3 as eight contiguous in-game clips."""
import argparse
import json
from pathlib import Path
import numpy as np
import soundfile as sf

parser = argparse.ArgumentParser()
parser.add_argument('source', type=Path)
args = parser.parse_args()
audio, rate = sf.read(args.source, always_2d=True, dtype='float32')
duration = len(audio) / rate
if not 208 < duration < 211:
    raise ValueError('Expected the supplied 3:29 Yello recording')
# Cue points at repeated section changes. Clip ranges cover the full recording.
cues = [0, 21.35, 50.80, 74.67, 106.81, 130.69, 161.15, 184.01, duration]
folder = Path(__file__).resolve().parents[1] / 'public' / 'music'
folder.mkdir(parents=True, exist_ok=True)
clips = []
for i, (start, end) in enumerate(zip(cues, cues[1:]), 1):
    sound = audio[round(start * rate):round(end * rate)].copy()
    edge = int(rate * .18)
    curve = np.linspace(0, 1, edge, dtype=np.float32)[:, None]
    sound[:edge] *= curve
    sound[-edge:] *= curve[::-1]
    sound *= .68
    file = f'yello-{i:02d}.mp3'
    sf.write(folder / file, sound, rate, format='MP3', bitrate_mode='VARIABLE', compression_level=.55)
    clips.append({'src': '/music/' + file, 'start': round(start, 3), 'end': round(end, 3)})
(folder / 'clips.json').write_text(json.dumps(clips, indent=2) + '\n', encoding='utf8')
print(f'Prepared {len(clips)} clips covering {duration:.3f} seconds')
