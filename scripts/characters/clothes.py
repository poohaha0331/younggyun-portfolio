"""Makes scripts/characters/drawing.png (2048 x 2048) and drawing.json: everything taken from the user's drawings for the 3D characters.
Top left 1024: faces.png (eyes, mouth). Top right: clothes, laid flat (top, sleeve, trouser leg). Bottom: hair seen from the front,
last square: hair strands and shoes. The outlines of the pieces are given in pixels of the drawings; build.js uses the same numbers for the shapes."""
import json, os
import cv2, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
def read(name):
    im = cv2.imread(f'{HERE}/drawing/{name}.png', cv2.IMREAD_UNCHANGED)
    if im.shape[2] == 3: im = np.dstack([im, np.full(im.shape[:2], 255, np.uint8)])
    return cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA)
def filled(im, inset):
    """Spread the colours past the edge (and over the black outline), so that no background gets on the 3D shape"""
    a = (im[..., 3] > 200).astype(np.uint8)
    if a.all():                                                     # white background: from the corners
        m = np.zeros((a.shape[0] + 2, a.shape[1] + 2), np.uint8); t = im[..., :3].copy()
        for c in ((2, 2), (a.shape[1] - 3, 2), (2, a.shape[0] - 3), (a.shape[1] - 3, a.shape[0] - 3)): cv2.floodFill(t, m, c, 0, (6,) * 3, (6,) * 3, 4 | cv2.FLOODFILL_MASK_ONLY)
        a = 1 - m[1:-1, 1:-1]
    a = cv2.erode(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (inset * 2 + 1,) * 2))
    _, lab = cv2.distanceTransformWithLabels(1 - a, cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(a); near = np.zeros((lab.max() + 1, 2), int); near[lab[ys, xs]] = np.stack([ys, xs], 1)
    q = near[lab]; return im[q[..., 0], q[..., 1], :3].astype(np.float32)
RAW = {n: read(n) for n in ('boy', 'boy-outfit', 'girl-outfit', 'boy-beanie')}
ART = {n: filled(RAW[n], 6) for n in ('boy', 'boy-outfit', 'girl-outfit')}

# Pieces: rows of [ outer x, y, inner x, y ] from top to bottom, on the left half of the picture (whole width for tops)
PIECES = {
    'sweater': ('boy-outfit', [[408, 610, 592, 610, 40], [384, 622, 616, 622, 32], [360, 644, 640, 644, 14], [348, 680, 652, 680], [350, 740, 650, 740], [350, 800, 650, 800], [346, 850, 654, 850], [338, 900, 662, 900], [329, 938, 671, 938, -4], [334, 958, 666, 958, -13], [336, 985, 664, 985, -20], [338, 1009, 662, 1009, -28]]),
    'sweater sleeve': ('boy-outfit', [[352, 625, 420, 650], [320, 668, 380, 690], [302, 712, 364, 735], [273, 755, 360, 765], [246, 800, 354, 805], [221, 848, 346, 850], [232, 886, 337, 886], [219, 920, 332, 920], [236, 952, 330, 956], [250, 978, 332, 980], [262, 1016, 330, 1002]]),
    'tee': ('boy', [[406, 608, 594, 608, 40], [380, 620, 620, 620, 32], [358, 645, 642, 645, 14], [352, 700, 648, 700], [354, 760, 646, 760], [350, 830, 650, 830], [343, 880, 657, 880], [326, 930, 674, 930], [322, 948, 678, 948, -20], [332, 966, 668, 966, -28], [336, 992, 664, 992, -42]]),
    'tee sleeve': ('boy', [[350, 625, 410, 650], [318, 665, 372, 690], [297, 702, 360, 735], [270, 748, 356, 775], [244, 790, 350, 825], [230, 815, 343, 860]]),
    'jogger': ('boy-outfit', [[338, 1000, 497, 1000], [330, 1030, 497, 1030], [318, 1052, 497, 1052], [304, 1080, 496, 1080], [297, 1120, 494, 1120], [294, 1160, 491, 1160], [308, 1182, 489, 1182], [319, 1210, 487, 1210], [318, 1250, 486, 1250], [331, 1280, 478, 1280], [351, 1296, 467, 1296], [353, 1310, 464, 1310], [356, 1326, 461, 1326]]),
    'cargo': ('girl-outfit', [[346, 985, 507, 975], [335, 1010, 507, 1010], [325, 1050, 506, 1050], [321, 1092, 504, 1092], [330, 1120, 504, 1118], [338, 1136, 503, 1136]]),
    'shorts': ('boy', [[336, 1004, 497, 1000], [320, 1045, 497, 1045], [304, 1090, 495, 1090], [297, 1122, 493, 1120], [312, 1142, 490, 1146]]),
    'shoe': ('boy-outfit', [[374, 1326, 440, 1326], [352, 1352, 462, 1352], [328, 1385, 474, 1385], [312, 1412, 478, 1410], [298, 1440, 472, 1440], [290, 1462, 458, 1466], [288, 1476, 450, 1482]]),
    'grey shoe': ('girl-outfit', [[372, 1314, 436, 1314], [354, 1342, 458, 1342], [334, 1376, 474, 1376], [320, 1402, 476, 1402], [312, 1428, 468, 1430], [308, 1448, 456, 1452], [306, 1460, 448, 1466]]),
    'strand': ('boy-outfit', [[452, 34, 474, 92], [395, 40, 420, 110], [318, 92, 368, 150], [268, 165, 330, 200], [240, 240, 305, 262], [226, 310, 290, 335], [218, 372, 268, 398]]),
    'girl strand': ('girl-outfit', [[470, 60, 490, 110], [400, 85, 432, 140], [330, 150, 385, 205], [285, 240, 345, 280], [255, 330, 305, 345], [232, 430, 270, 438], [215, 520, 252, 520], [220, 575, 248, 580]]),
}
def flat(piece, W, H, trim=0.03, smooth=None):
    art, rows = PIECES[piece]; rows = np.array([r + [0] * (5 - len(r)) for r in rows], float)          # fifth number: how far the row sags in the middle
    mid = (rows[:, :2] + rows[:, 2:4]) / 2; at = np.r_[0, np.cumsum(np.hypot(*np.diff(mid, axis=0).T))]; at /= at[-1]
    t = (np.arange(H) + 0.5) / H; c = np.stack([np.interp(t, at, rows[:, k]) for k in range(5)], 1)
    x = trim + (np.arange(W) + 0.5) / W * (1 - 2 * trim)
    px = c[:, :1] * (1 - x) + c[:, 2:3] * x; py = c[:, 1:2] * (1 - x) + c[:, 3:4] * x + c[:, 4:] * (1 - (2 * x - 1) ** 2)
    return cv2.remap(ART[art], px.astype(np.float32), py.astype(np.float32), cv2.INTER_CUBIC).clip(0, 255).astype(float)
lum = lambda im: im @ np.array([0.3, 0.59, 0.11]) / 255
def dyed(im, color, base):
    """The same folds in another colour"""
    if color is None: return im
    k = (lum(im) / base)[..., None]
    return (rgb(color) * np.where(k > 1, 1 + (k - 1) * 0.6, k ** (0.8 if base > 0.4 else 0.55))).clip(0, 255)
def haired(im, tones):
    if tones is None: return im
    l = lum(im); r = [np.interp(l, [0.12, 0.30, 0.50, 0.78], [rgb(tones[0])[k] * 0.72, rgb(tones[0])[k], rgb(tones[1])[k], rgb(tones[2])[k]]) for k in range(3)]
    return np.stack(r, -1)

# name: hair drawing, hair colours, top, its colour, stripe, bottom, its colour, shoe, its panel colour
PEOPLE = [
    ('rider', 'boy-outfit', None, 'sweater', None, None, 'jogger', None, 'shoe', None),
    ('walkerA', 'girl-outfit', None, 'sweater', None, None, 'cargo', None, 'grey shoe', None),
    ('walkerB', 'boy-beanie', None, 'tee', None, None, 'shorts', None, 'grey shoe', None),
    ('walkerC', 'girl-outfit', ('#33231f', '#5a3d32', '#a87862'), 'sweater', '#f08c78', None, 'jogger', '#dcc9a8', 'shoe', '#7fc4b8'),
    ('sitterA', 'girl-outfit', ('#33282b', '#5c4a4e', '#a08b90'), 'sweater', '#ffcf6b', '#fff4d8', 'cargo', '#a19e70', 'grey shoe', None),
    ('sitterB', 'girl-outfit', ('#b98440', '#f0c77a', '#fff0c4'), 'sweater', '#c8abe6', None, 'cargo', '#8582a4', 'shoe', '#f19aa5'),
    ('sitterC', 'boy-outfit', ('#8f8b90', '#cbc7ca', '#fbf9f9'), 'sweater', '#67a698', None, 'jogger', '#9a8d83', 'shoe', '#b08a68'),
]
OUT = np.zeros((2048, 2048, 4)); OUT[:1024, :1024] = cv2.cvtColor(cv2.imread(f'{HERE}/faces.png', cv2.IMREAD_UNCHANGED), cv2.COLOR_BGRA2RGBA)
def put(im, x, y, a=255): OUT[y:y + im.shape[0], x:x + im.shape[1], :3] = im; OUT[y:y + im.shape[0], x:x + im.shape[1], 3] = a
CLOTH = {'sweater': 0.78, 'tee': 0.95, 'jogger': 0.21, 'cargo': 0.56, 'shorts': 0.2}
OUTLINES = {}
def collar(art):
    """The knitted band round the neck, laid flat: 128 x 16"""
    s = np.linspace(-0.82, 0.82, 128)[None]; k = np.linspace(0.24, 0.76, 16)[:, None]; bow = 1 - s ** 2
    px = 500 + s * (74 + 14 * k); py = (590 + 26 * bow) * (1 - k) + (606 + 38 * bow) * k
    return cv2.remap(ART[art], px.astype(np.float32), py.astype(np.float32), cv2.INTER_CUBIC).clip(0, 255).astype(float)
HAIR = {'boy-outfit': (500, 425), 'girl-outfit': (510, 412), 'boy-beanie': (498, 409)}       # middle of the face, height of the eyes
for i, (name, hair, tones, top, dye, stripe, bottom, dye2, shoe, panel) in enumerate(PEOPLE):
    x, y = 1024 + i % 2 * 512, i // 2 * 256
    body, sleeve, leg = flat(top, 256, 256, 0.0), flat(top + ' sleeve', 128, 256), flat(bottom, 128, 256, 0.02)
    cool = np.array([0.98, 0.995, 1.04])
    body, sleeve = (dyed(body, dye, CLOTH[top]) if dye else body * cool), (dyed(sleeve, dye, CLOTH[top]) if dye else sleeve * cool)
    if stripe:
        for im, n in ((body, 9), (sleeve, 9)):
            t = (np.arange(256) + 0.5) / 256; on = ((t * n).astype(int) % 2 == 1) & (t > 0.12) & (t < 0.86)
            im[on] = im[on] / rgb(dye) * rgb(stripe)
    leg = dyed(leg, dye2, CLOTH[bottom]) if dye2 else leg * cool
    put(body.clip(0, 255), x, y); put(sleeve.clip(0, 255), x + 256, y); put(leg.clip(0, 255), x + 384, y)

    # Hair from the front: all that is neither skin, eyes nor ears
    im = RAW[hair]; cx, ey = HAIR[hair]; f = im[..., :3].astype(float); size = 512; half = 0.46; unit = 0.001375
    r, g, bl = f[..., 0], f[..., 1], f[..., 2]; Y, X = np.mgrid[0:im.shape[0], 0:im.shape[1]]
    dx, dy = np.abs(X - cx), Y - ey
    solid = im[..., 3] > 128 if hair != 'boy' else np.ones_like(r, bool)
    if (im[..., 3] > 200).all(): solid = filled is not None and ~((r > 246) & (g > 246) & (bl > 246))
    skin = (r > 218) & (r - bl > 14) & (g > 150) if hair != 'girl-outfit' else (r > 200) & (r > bl + 4)
    girl = hair == 'girl-outfit'
    # the light shine on the hair looks like skin: only the middle of the forehead can be skin
    forehead = (dy > (-205 if girl else -95)) & (dx < 175)
    if not girl: forehead |= (X - cx > 10) & (X - cx < 118) & (dy > -190)
    keep = solid & ~(skin & forehead)
    # Below the fringe only what is outside the face and the ears
    lower = np.where(dx < 150, -52 if girl else -46, -40)
    if not girl: lower = np.where((dx > 42) & (dx < 165), -59, lower)         # the lashes stay with the eyes: they must not hang there when the eyes shut
    face = (dy > lower) & (dx < 178) & (dy < 175)
    ear = (np.hypot((dx - 207) / 56, (dy - 45) / 66) < 1) if not girl else (np.hypot((dx - 196) / 52, (dy - 40) / 64) < 1) | (np.hypot(dx - 168, dy - 88) < 30)
    keep &= ~face & ~ear & (dy < (205 if girl else 60)) & ~((dy > 125) & (dx < 178 if girl else False))
    keep = cv2.morphologyEx(keep.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, lab, st, _ = cv2.connectedComponentsWithStats(keep, connectivity=8)
    for k in range(1, n):
        if st[k, 4] < 500: keep[lab == k] = 0
    n, lab, st, _ = cv2.connectedComponentsWithStats(1 - keep, connectivity=4)
    for k in range(1, n):
        if st[k, 4] < 260: keep[lab == k] = 1                       # pin holes
    # Holes in the hair that are not the face
    col = filled(np.dstack([im[..., :3], keep * 255]), 0)
    if name == 'walkerC': keep = keep * ((np.hypot(dx / 186, (dy + 30) / 245) < 1)).astype(np.uint8)
    # Half the width of the hair by height, without the loose strands: 0.52 at the top .. -0.4
    thick = cv2.morphologyEx(keep, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (31, 31)))
    line = []
    for k in range(47):
        yy = int(round(ey - (0.52 - k * 0.02 + 0.074) / unit)); on = np.flatnonzero(thick[yy]) if 0 <= yy < thick.shape[0] else []
        line.append(round(float(min(cx - on[0], on[-1] - cx)) * unit, 4) if len(on) else 0)
    OUTLINES[name] = line
    v, u = np.mgrid[0:size, 0:size]
    z = (u + 0.5) / size * 2 * half - half; h = 0.52 - (v + 0.5) / size * 2 * half
    mx, my = (cx + z / unit).astype(np.float32), (ey - (h + 0.074) / unit).astype(np.float32)
    c = cv2.remap(col, mx, my, cv2.INTER_CUBIC).clip(0, 255).astype(float)
    a = cv2.remap(cv2.GaussianBlur(keep.astype(np.float32) * 255, (0, 0), 0.8), mx, my, cv2.INTER_LINEAR)
    put(haired(c, tones), i % 4 * 512, 1024 + i // 4 * 512, a)
    # Strand and shoe
    s = haired(flat('girl strand' if girl else 'strand', 72, 256, 0.02), tones)
    put(s, 1536 + i * 72, 1536)
    q = flat(shoe, 128, 128, 0.0)
    if panel:
        sat = np.clip((q[..., 0] - q[..., 2] - 45) / 60, 0, 1)[..., None]; q = q * (1 - sat) + sat * (rgb(panel) * (lum(q) / 0.80)[..., None]).clip(0, 255)
    put(q, 1536 + i % 4 * 128, 1792 + i // 4 * 128)
    q = collar('boy-outfit'); q = dyed(q, '#f1eff6' if top == 'tee' else dye, float(lum(q).mean())) if dye or top == 'tee' else q * cool
    put(q.clip(0, 255), 1920, 1920 + i * 16)
cv2.imwrite(f'{HERE}/drawing.png', cv2.cvtColor(OUT.clip(0, 255).astype(np.uint8), cv2.COLOR_RGBA2BGRA))
json.dump({**{k: v[1] for k, v in PIECES.items()}, **{k + ' hair': v for k, v in OUTLINES.items()}}, open(f'{HERE}/drawing.json', 'w'))
print('drawing.png', os.path.getsize(f'{HERE}/drawing.png') // 1024, 'KB')
