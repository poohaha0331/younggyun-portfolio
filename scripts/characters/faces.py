"""Makes scripts/characters/faces.png (1024 x 1024) from the user's drawings (scripts/characters/drawing/boy.png, girl.png):
the lower face (cheeks, nose, mouth) and one eye of each person, laid on the 3D heads by build.js.
Row 1-2: faces, 4 a row, 256 x 256, flat skin colour around. Row 3-4: eyes, 256 x 208, transparent around."""
import os
import cv2, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
# name: drawing, skin, iris tint (None = as drawn), eyebrow
PEOPLE = [
    ('rider', 'boy', '#ffe9dc', None, '#5b4a46'), ('walkerA', 'girl', '#ffe9dd', None, '#59617f'),
    ('walkerB', 'boy', '#ffe5d3', '#7a4f36', '#3a302f'), ('walkerC', 'girl', '#c98d66', '#6b4028', '#3c2a24'),
    ('sitterA', 'girl', '#ffe3cf', '#6d4a34', '#3f3230'), ('sitterB', 'girl', '#ffe9dc', '#5f8a55', '#b08a4e'), ('sitterC', 'boy', '#fcdcc6', '#55708a', '#8f8a86'),
]
rgb = lambda h: np.array([int(h[i:i + 2], 16) for i in (1, 3, 5)], float)
def read(name):
    im = cv2.imread(f'{HERE}/drawing/{name}.png', cv2.IMREAD_COLOR)
    return cv2.cvtColor(im, cv2.COLOR_BGR2RGB).astype(float)
ART = {'boy': (read('boy'), 498.0, 409.0, 0, 0), 'girl': (read('girl'), 513.0, 430.0, 15, 21)}     # picture, middle of the face, height of the eyes, shift of the eye outline
OUT = np.zeros((1024, 1024, 4), float)
# The eye on the right of the picture, outline in pixels of the boy
EYE = np.array([(546, 392), (554, 380), (568, 367), (591, 360), (618, 359), (641, 365), (656, 379), (669, 397), (662, 404), (655, 418), (642, 436), (622, 450), (596, 455), (574, 448), (560, 434), (553, 416), (545, 404)], float)
PX = 0.225 / 167                                                    # metres of a pixel on the 3D head
for i, (name, art, skin, tint, brow) in enumerate(PEOPLE):
    im, cx, ey, dx, dy = ART[art]
    base = rgb('#feead9')
    # Lower face: how it differs from plain skin, faded out at the edges
    size, half = 256, 0.25                                         # the square covers -0.25..0.25 sideways, -0.30..0.20 up (eyes at -0.076)
    ys, xs = np.mgrid[0:size, 0:size].astype(np.float32)
    z = (xs + 0.5) / size * 2 * half - half; up = 0.20 - (ys + 0.5) / size * 0.5
    px = (cx + z / PX).astype(np.float32); py = (ey - (up + 0.076) / PX).astype(np.float32)
    face = cv2.remap(cv2.GaussianBlur(im, (0, 0), 0.6), px, py, cv2.INTER_LINEAR)
    # Nose and mouth as drawn, cheeks as soft round patches of the drawn pink
    near = lambda x, y, rx, ry: np.clip((1 - np.hypot((px - cx - x) / rx, (py - ey - y) / ry)) * 3.2, 0, 1)
    mask = np.maximum(near(0, 40, 16, 20), near(0, 78, 48, 17))
    ratio = np.clip(face / np.median(face[mask > 0.5].reshape(-1, 3), axis=0), 0, 1.06)
    cell = rgb(skin) * (1 + (ratio - 1) * mask[..., None])
    pink = sum(np.exp(-(((px - cx - s * 116) / 33) ** 2 + ((py - ey - 60) / 17) ** 2)) for s in (-1, 1))[..., None]
    cell = cell * (1 - pink * (1 - np.array([1.0, 0.80, 0.77])))
    r, c = i // 4 * 256, i % 4 * 256
    OUT[r:r + 256, c:c + 256, :3] = cell; OUT[r:r + 256, c:c + 256, 3] = 255
    # Eye
    W, H = 256, 208; x0, y0, w = 538 + dx, 346 + dy, 142.0; k = w / W
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    ex, eyy = (x0 + (xs + 0.5) * k).astype(np.float32), (y0 + (ys + 0.5) * k).astype(np.float32)
    eye = cv2.remap(im, ex, eyy, cv2.INTER_CUBIC).clip(0, 255)
    poly = ((EYE + [dx, dy] - [x0, y0]) / k * 8).astype(np.int32)
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [poly], 255, cv2.LINE_AA, 3)
    plain = (eye[..., 0] > 236) & (eye[..., 2] < 236) & (eye[..., 0] - eye[..., 2] > 12)      # bare skin
    solid = ((m > 127) & ~plain).astype(np.uint8)
    cs, _ = cv2.findContours(solid, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); solid[:] = 0
    cv2.drawContours(solid, [max(cs, key=cv2.contourArea)], -1, 255, -1)
    solid = cv2.morphologyEx(solid, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    solid = cv2.GaussianBlur(solid, (0, 0), 1.6)
    if tint:
        ix, iy = (586 + dx - x0) / k, (405 + dy - y0) / k
        iris = np.clip((1 - np.hypot((xs - ix) / (36 / k), (ys - iy) / (45 / k))) * 7, 0, 1)[..., None]
        g = eye.mean(2, keepdims=True) / 255; light = np.clip((g - 0.72) / 0.12, 0, 1)
        eye = eye * (1 - iris) + iris * (light * eye + (1 - light) * np.clip(rgb(tint) * (0.25 + g * 1.75), 0, 255))
    r, c = 512 + i // 4 * 208, i % 4 * 256
    OUT[r:r + H, c:c + W, :3] = eye; OUT[r:r + H, c:c + W, 3] = solid
cv2.imwrite(f'{HERE}/faces.png', cv2.cvtColor(OUT.clip(0, 255).astype(np.uint8), cv2.COLOR_RGBA2BGRA))
print('faces.png', os.path.getsize(f'{HERE}/faces.png') // 1024, 'KB')
