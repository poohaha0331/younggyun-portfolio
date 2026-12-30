"""Makes static/people/people.glb with scripts/characters/build.js, then compresses it.
Needs a dev server on port 8318 (npx vite --mode development --port 8318 --host 127.0.0.1) and playwright.
Run from the project root: python3 scripts/characters/build.py"""
import asyncio, base64, os, shutil, subprocess
from playwright.async_api import async_playwright
PAGE = '''<!doctype html><script type="module">
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { buildCharacters } from './build.js'
window.log = []
window.run = async () => {
    const people = await buildCharacters((m) => log.push(m))
    const bytes = new Uint8Array(await new GLTFExporter().parseAsync(people, { binary: true }))
    let text = ''
    for(let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768))
    return btoa(text)
}
window.ready = true
</script>'''
async def main():
    os.makedirs('sources/_characters', exist_ok=True)
    try:
        open('sources/_characters/index.html', 'w').write(PAGE)
        shutil.copy('scripts/characters/build.js', 'sources/_characters/build.js')
        for file in ('drawing.png', 'drawing.json'): shutil.copy(f'scripts/characters/{file}', f'sources/_characters/{file}')
        async with async_playwright() as p:
            b = await p.chromium.launch(channel='chromium', args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            g = await b.new_page(); g.on('pageerror', lambda e: print(e))
            await g.goto('http://127.0.0.1:8318/_characters/index.html'); await g.wait_for_function('window.ready')
            data = await g.evaluate('run()'); print('\n'.join(await g.evaluate('log'))); await b.close()
        open('/tmp/people-raw.glb', 'wb').write(base64.b64decode(data))
    finally:
        shutil.rmtree('sources/_characters', ignore_errors=True)
    subprocess.run(['npx', 'gltf-transform', 'webp', '/tmp/people-raw.glb', '/tmp/people-webp.glb', '--quality', '88'], check=True)
    subprocess.run(['npx', 'gltf-transform', 'draco', '/tmp/people-webp.glb', 'static/people/people.glb', '--method', 'edgebreaker', '--quantize-position', '13', '--quantize-normal', '8', '--quantize-texcoord', '12', '--quantize-generic', '12'], check=True)
asyncio.run(main())
