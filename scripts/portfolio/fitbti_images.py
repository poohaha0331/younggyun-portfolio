"""FIT-BTI pictures of the site, drawn from the same art as page 4 of the PDF.
Run from the project root: python3 scripts/portfolio/fitbti_images.py"""
import asyncio, io, os, re, sys
from PIL import Image
from playwright.async_api import async_playwright
ROOT = os.getcwd(); sys.path.insert(0, 'pdf')
from art_fitbti import H2
full = H2(); plain = re.sub(r'<circle cx="[24]08" cy="215" r="14".*?/><path [^>]*/>', '', full); assert full.count('cy="215"') - plain.count('cy="215"') == 2
box = lambda s, v: re.sub(r'viewBox="[^"]*"', f'viewBox="{v}"', s, count=1)
JOBS = [('fitbti-app', box(full, '0 -12.33 616 410.67'), 1200, 800)] + [(f'fitbti-{i+1}', box(plain, f'{x} 16 184 354'), 552, 1062) for i, x in enumerate((16, 216, 416))]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chromium'); g = await b.new_page()
        open('pdf/_art.html', 'w').write('')
        for name, svg, w, h in JOBS:
            open('pdf/_art.html', 'w').write(f'<meta charset=utf-8><style>@font-face{{font-family:Pre;src:url(fonts/PretendardVariable.ttf);font-weight:100 900}}body{{margin:0;width:{w}px;height:{h}px;background:#fbfaf5}}</style>{svg}')
            await g.set_viewport_size({'width': w, 'height': h}); await g.goto(f'file://{ROOT}/pdf/_art.html'); await g.evaluate('document.fonts.ready'); await g.wait_for_timeout(300)
            Image.open(io.BytesIO(await g.screenshot())).convert('RGB').save(f'static/portfolio/{name}.webp', quality=88)
        os.remove('pdf/_art.html'); await b.close()
asyncio.run(main())
