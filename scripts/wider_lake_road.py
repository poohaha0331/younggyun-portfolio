"""Wider road around the lake: paved from 28.2 to 34.6 m around the lake centre (was 28.5 to 33.5).
Run once after flower_road.py:  python3 scripts/wider_lake_road.py
The street lamps and the flowers beside the road move outwards; walkers use the new width (ParkPeople.js)."""
import math, os, sys
import numpy as np
from PIL import Image, ImageFilter
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); sys.path.insert(0, os.path.join(ROOT, 'scripts'))
from glbtool import load, save
P = lambda rel: f'{ROOT}/static/{rel}'
CX, CZ, INNER, OUTER, LAMPS = 0.0, -15.0, 28.2, 34.6, 35.9
def smooth(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def radius(size):
    c = (np.arange(size) + 0.5) / size * 240 - 120; x, z = np.meshgrid(c, c); return np.hypot(x - CX, z - CZ)

im = Image.open(P('terrain/terrain.png')); a = np.array(im).astype(float) / 255; r = radius(a.shape[0])
road = smooth(INNER - 0.55, INNER + 0.55, r) * (1 - smooth(OUTER - 0.55, OUTER + 0.55, r))
lawn = 1 - smooth(INNER - 1.1, INNER + 0.2, r) * (1 - smooth(OUTER - 0.2, OUTER + 1.1, r))
a[..., 0] = np.maximum(a[..., 0], road); a[..., 1] = np.minimum(a[..., 1], lawn)
Image.fromarray((a * 255).round().astype(np.uint8), im.mode).save(P('terrain/terrain.png'))
paved = a[..., 0]
def is_paved(x, z): return paved[int(((z / 240) + .5) * 640), int(((x / 240) + .5) * 640)] > 0.1

for rel in ('poleLights/poleLights.glb', 'flowers/flowersReferences.glb'):
    j, b = load(P(rel))
    for i in j['scenes'][0]['nodes']:
        t = j['nodes'][i]['translation']; d = math.hypot(t[0] - CX, t[2] - CZ); lamp = rel.startswith('pole')
        if 33 < d < 36:
            angle = math.atan2(t[2] - CZ, t[0] - CX); d = LAMPS if lamp else max(d, 36.6)
            for turn in (0, .03, -.03, .06, -.06, .1, -.1):           # off the side paths
                x, z = CX + d * math.cos(angle + turn), CZ + d * math.sin(angle + turn)
                if not is_paved(x, z): break
            t[0], t[2] = x, z; print(rel.split('/')[0], round(math.degrees(angle)), turn, is_paved(x, z))
    save(P(rel), j, b)

for name in ('map-day', 'map-night'):
    im = Image.open(P(f'ui/map/{name}.webp')).convert('RGB'); a = np.array(im).astype(float); n = a.shape[0]; r = radius(n)
    tone = np.median(a[(r > 30) & (r < 32)], axis=0); k = (smooth(INNER - .3, INNER + .3, r) * (1 - smooth(OUTER - .3, OUTER + .3, r)))[..., None]
    k = k * ((r > 32.5) | (r < 29.5))[..., None]; Image.fromarray((a * (1 - k) + tone * k).round().astype(np.uint8)).save(P(f'ui/map/{name}.webp'), quality=90)
