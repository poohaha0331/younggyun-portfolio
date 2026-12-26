"""Natural lawn: repaints only the grass (green channel) of static/terrain/terrain.png with the rules of build_map.py
and adds flower clusters on the new lawn. Roads, water, heights and buildings are not touched.

Usage (once):  python3 scripts/natural_lawn.py <project folder>
"""
import math, os, sys
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = sys.argv[1] if len(sys.argv) > 1 else '.'
sys.path.insert(0, HERE)
from glbtool import load, save

source = open(f'{HERE}/build_map.py', encoding='utf8').read().split("Image.fromarray((rgba * 255)")[0]
g = {'__name__': 'build_map_fields'}
sys.argv = ['build_map.py', ROOT]
exec(source, g)

png = f'{ROOT}/static/terrain/terrain.png'
old = np.array(Image.open(png).convert('RGBA'))
new = old.copy(); new[..., 1] = np.clip(g['Gc'] * 255, 0, 255).round().astype(np.uint8)
Image.fromarray(new, 'RGBA').save(png)

# flowers on the lawn that was bare ground before
rng = np.random.default_rng(23); SIZE, WORLD = g['SIZE'], g['WORLD']
fresh = (new[..., 1] > 200) & (old[..., 1] < 60) & (new[..., 0] < 5) & (new[..., 2] < 3) & (np.hypot(g['X'], g['Z']) < 95)
spots = np.argwhere(fresh); rng.shuffle(spots)
f = f'{ROOT}/static/flowers/flowersReferences.glb'
j, binary = load(f); N = j['nodes']; roots = j['scenes'][0]['nodes']
taken = [(N[r]['translation'][0], N[r]['translation'][2]) for r in roots]; template = N[roots[0]]; added = 0
for v, u in spots:
    x, z = (u + .5) / SIZE * WORLD - WORLD / 2, (v + .5) / SIZE * WORLD - WORLD / 2
    if any(math.hypot(x - a, z - b) < 5 for a, b in taken): continue
    N.append({**{k: w for k, w in template.items() if k != 'translation'}, 'name': f'flowersLawn.{added:03d}',
              'translation': [float(x), template['translation'][1], float(z)]})
    roots.append(len(N) - 1); taken.append((x, z)); added += 1
    if added == 90: break
save(f, j, binary)
print('lawn cover', round((old[..., 1] > 128).mean(), 3), '->', round((new[..., 1] > 128).mean(), 3), '| flower clusters added:', added)
