"""Export crops of an approved four-by-three player avatar atlas."""
import argparse
from pathlib import Path
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('atlas', type=Path)
args = parser.parse_args()
output = Path(__file__).resolve().parents[1] / 'public' / 'faces' / 'illustrated'
output.mkdir(parents=True, exist_ok=True)
with Image.open(args.atlas) as image:
    width, height = image.size
    for row in range(3):
        for col in range(4):
            tile = image.crop((round(col * width/4) + 2, round(row * height/3) + 2,
                               round((col + 1) * width/4) - 2, round((row + 1) * height/3) - 2))
            tile.thumbnail((280, 280), Image.Resampling.LANCZOS)
            tile.save(output / f'player-{row * 4 + col + 1:02d}.webp', quality=86)
