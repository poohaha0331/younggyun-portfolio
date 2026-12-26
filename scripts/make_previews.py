from PIL import Image, ImageDraw, ImageFont, ImageFilter
import math, random
KR = lambda s, w='Bold': ImageFont.truetype(f'/usr/share/fonts/opentype/noto/NotoSansCJK-{w}.ttc', s, index=1)
ANTON = lambda s: ImageFont.truetype('/usr/share/fonts/truetype/google-fonts/ofl/anton/Anton-Regular.ttf', s)
OUT = '/home/claude/folio/young-gyun-folio/static/ui/previews/'
random.seed(3)
def center(d, y, text, font, fill):
    w = d.textlength(text, font=font); d.text((300 - w / 2, y), text, font=font, fill=fill)
def leader(d, y, left, right, fl, fr, col, x0=70, x1=530):
    d.text((x0, y), left, font=fl, fill=col)
    wl = d.textlength(left, font=fl); wr = d.textlength(right, font=fr)
    d.text((x1 - wr, y + 4), right, font=fr, fill=col)
    x = x0 + wl + 10
    while x < x1 - wr - 12:
        d.ellipse([x, y + 24, x + 3, y + 27], fill=col); x += 11

# ---------------- cafe chalkboard menu (About / skills)
im = Image.new('RGB', (600, 600), (150, 98, 60)); d = ImageDraw.Draw(im)
for k in range(0, 600, 14): d.line([(0, k), (600, k + 6)], fill=(140, 90, 55), width=2)
d.rounded_rectangle([28, 28, 572, 572], 10, fill=(38, 52, 46))
board = Image.new('RGBA', (600, 600), (0, 0, 0, 0)); bd = ImageDraw.Draw(board)
for _ in range(900):
    x, y = random.randint(30, 570), random.randint(30, 570); bd.point((x, y), fill=(255, 255, 255, random.randint(8, 30)))
im.paste(board, (0, 0), board); d = ImageDraw.Draw(im)
chalk = (240, 236, 222); yellow = (245, 205, 90); pink = (240, 150, 160)
center(d, 44, 'MENU', ANTON(78), chalk)
center(d, 148, '— CAFE · SKILLS —', KR(22, 'Medium'), yellow)
items = [('JavaScript', '화면 동작'), ('HTML · CSS', '레이아웃'), ('Git · GitHub', '협업'), ('UI/UX 프로토타입', '화면 설계'), ('Notion · Figma · Slack', '도구')]
y = 200
for a, b in items:
    leader(d, y, a, b, KR(25, 'Bold'), KR(19, 'Regular'), chalk); y += 50
d.line([(70, y + 6), (530, y + 6)], fill=(200, 200, 190), width=2)
center(d, y + 18, "TODAY'S SPECIAL", ANTON(30), pink)
center(d, y + 62, 'Azure AI Fundamentals (AI-901)', KR(21, 'Bold'), chalk)
# cup doodle
cx, cy = 505, 85
d.rounded_rectangle([cx - 28, cy - 18, cx + 22, cy + 26], 8, outline=chalk, width=4)
d.arc([cx + 10, cy - 8, cx + 38, cy + 18], -90, 90, fill=chalk, width=4)
for dx in (-14, 0):
    d.arc([cx + dx - 6, cy - 46, cx + dx + 6, cy - 24], 200, 340, fill=chalk, width=3)
im.save(OUT + 'about.webp', quality=90); im.save(OUT + 'about.png')

# ---------------- store shelf (Projects)
im = Image.new('RGB', (600, 600), (244, 240, 230)); d = ImageDraw.Draw(im)
d.rectangle([0, 0, 600, 120], fill=(84, 106, 74))
d.rectangle([0, 120, 600, 132], fill=(228, 98, 2)); d.rectangle([0, 132, 600, 140], fill=(195, 102, 239))
center(d, 18, 'STORE 24', ANTON(62), (255, 250, 240))
center(d, 168, '오늘의 추천 프로젝트', KR(28, 'Bold'), (60, 50, 45))
shelves = [300, 470]
for sy in shelves:
    d.rectangle([40, sy, 560, sy + 16], fill=(170, 150, 120)); d.rectangle([40, sy + 16, 560, sy + 24], fill=(120, 100, 80))
prods = [('오운홈', (240, 160, 60), '홈트레이닝'), ('HALO', (61, 150, 200), '안전 모니터링'), ('PARK', (145, 173, 120), '3D 포트폴리오')]
for k, (name, col, sub) in enumerate(prods):
    x0 = 70 + k * 160; x1 = x0 + 130
    d.rounded_rectangle([x0, 215, x1, 300], 8, fill=col)
    d.rectangle([x0, 235, x1, 262], fill=(255, 250, 240))
    w = d.textlength(name, font=KR(20, 'Black')); d.text(((x0 + x1) / 2 - w / 2, 233), name, font=KR(20, 'Black'), fill=(50, 40, 35))
    w = d.textlength(sub, font=KR(14, 'Medium')); d.text(((x0 + x1) / 2 - w / 2, 272), sub, font=KR(14, 'Medium'), fill=(255, 255, 255))
for k in range(5):
    x0 = 70 + k * 96; col = [(237, 63, 28), (253, 214, 30), (61, 187, 231), (237, 113, 159), (145, 173, 120)][k]
    d.rounded_rectangle([x0, 390, x0 + 70, 470], 6, fill=col)
    d.rectangle([x0 + 8, 410, x0 + 62, 430], fill=(255, 250, 240))
d.rounded_rectangle([150, 520, 450, 576], 28, fill=(60, 50, 45))
center(d, 530, '프로젝트를 골라 보세요', KR(22, 'Bold'), (255, 250, 240))
im.save(OUT + 'projects.webp', quality=90); im.save(OUT + 'projects.png')

# ---------------- bike rental board (Contact)
im = Image.new('RGB', (600, 600), (205, 220, 190)); d = ImageDraw.Draw(im)
d.rectangle([0, 430, 600, 600], fill=(222, 205, 170))
d.rounded_rectangle([50, 50, 550, 430], 12, fill=(80, 84, 90))
d.rectangle([70, 70, 530, 140], fill=(60, 63, 68))
center(d, 74, 'BIKE RENTAL', ANTON(50), (255, 255, 255))
center(d, 152, '자전거 대여점 · 연락처', KR(24, 'Bold'), (220, 225, 230))
d.rounded_rectangle([80, 200, 520, 400], 8, fill=(250, 250, 246))
rows = [('대여 안내', '연락 방법'), ('GitHub', 'github.com/poohaha0331'), ('E-mail', 'poohaha0331@gmail.com')]
y = 212
for k, (a, b) in enumerate(rows):
    f = KR(20, 'Black' if k == 0 else 'Bold'); g = KR(18, 'Black' if k == 0 else 'Medium')
    d.text((100, y), a, font=f, fill=(40, 45, 50)); d.text((235, y + 2), b, font=g, fill=(40, 45, 50) if k else (40, 45, 50))
    y += 60
    if k < 2: d.line([(95, y - 10), (505, y - 10)], fill=(200, 200, 195), width=2)
d.line([(220, 210), (220, 390)], fill=(200, 200, 195), width=2)
# bikes in front
def bike(x, y, col):
    for wx in (x, x + 70): d.ellipse([wx - 24, y - 24, wx + 24, y + 24], outline=(30, 30, 30), width=6)
    pts = [(x, y), (x + 28, y - 40), (x + 58, y - 40), (x + 70, y), (x + 34, y), (x + 28, y - 40)]
    d.line(pts, fill=col, width=6, joint='curve'); d.line([(x + 34, y), (x + 58, y - 40)], fill=col, width=6)
    d.line([(x + 22, y - 50), (x + 38, y - 50)], fill=(30, 30, 30), width=6)
    d.rectangle([x + 62, y - 62, x + 92, y - 40], fill=(255, 250, 245), outline=(237, 113, 159), width=3)
for k in range(4): bike(85 + k * 128, 520, [(237, 63, 28), (250, 250, 250)][k % 2])
im.save(OUT + 'contact.webp', quality=90); im.save(OUT + 'contact.png')

# ---------------- per project previews (square crops)
def sq(src, out, box=None):
    im = Image.open(src).convert('RGB')
    if box: im = im.crop(box)
    w, h = im.size; s = min(w, h); im = im.crop(((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)).resize((600, 600), Image.LANCZOS)
    im.save(OUT + out + '.webp', quality=90)
sq('/home/claude/folio/young-gyun-folio/static/portfolio/ownhome-mockup.webp', 'project-ownhome', (150, 0, 1050, 675))
sq('/home/claude/folio/young-gyun-folio/static/portfolio/halo-factory.webp', 'project-halo', (150, 0, 1050, 669))
sq('/tmp/new_map_preview.png', 'project-park', (80, 80, 944, 944))
