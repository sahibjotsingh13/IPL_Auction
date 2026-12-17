from pathlib import Path
from PIL import Image, ImageDraw

public = Path(__file__).resolve().parents[1] / 'public'
for size in (192, 512):
    large = Image.new('RGB', (600, 600), '#070b14')
    pen = ImageDraw.Draw(large)
    pen.polygon([(300,92),(467,148),(467,317),(439,374),(381,429),(300,479),(219,429),(161,374),(133,317),(133,148)],
                fill='#142035', outline='#f5c542', width=9)
    pen.polygon([(183,213),(219,213),(268,279),(314,213),(350,213),(286,304),(350,395),(314,395),(267,328),(220,395),(183,395),(248,303)],fill='#f5c542')
    pen.rectangle((370,213,405,395),fill='#f5c542')
    large.resize((size,size),Image.Resampling.LANCZOS).save(public/f'app-{size}.png')
