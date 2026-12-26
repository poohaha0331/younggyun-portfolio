import 'dotenv/config'
import restart from 'vite-plugin-restart'
import wasm from 'vite-plugin-wasm'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { nodePolyfills } from 'vite-plugin-node-polyfills'
import fs from 'node:fs'
import path from 'node:path'

// Files of static/ that the site never loads are left out of dist/ (the originals in static/ are kept)
const dropUnusedFiles = () =>
{
    let outDir = null
    let compressed = false
    return {
        name: 'drop-unused-files',
        apply: 'build',
        configResolved(config)
        {
            outDir = path.resolve(config.root, config.build.outDir)
            compressed = !!config.env.VITE_COMPRESSED
        },
        closeBundle()
        {
            const patterns = [ /-backup\.glb$/, /\.wav$/, /ui[\\/](previews|map)[\\/].*\.png$/ ]
            if(!compressed)
                patterns.push(/-compressed\.glb$/)
            let bytes = 0
            for(const file of fs.readdirSync(outDir, { recursive: true }))
            {
                if(!patterns.some((pattern) => pattern.test(String(file))))
                    continue
                const full = path.join(outDir, String(file))
                bytes += fs.statSync(full).size
                fs.rmSync(full)
            }
            console.log(`unused files left out of dist: ${(bytes / 1e6).toFixed(1)} MB`)
        }
    }
}

// Facts shared by the site and the PDF live in content/portfolio.json; [[key]] in index.html is replaced with them
const fillContent = () => ({
    name: 'fill-content',
    transformIndexHtml:
    {
        order: 'pre',
        handler(html)
        {
            const data = JSON.parse(fs.readFileSync(new URL('./content/portfolio.json', import.meta.url), 'utf-8'))
            const read = (keys) => keys.reduce((value, key) => value?.[key], data)
            return html.replace(/\[\[([\w.]+)\]\]/g, (token, name) =>
            {
                const keys = name.split('.')
                let value = read(keys)
                if(keys.at(-1) === 'months')
                {
                    const [ start, end ] = read([ ...keys.slice(0, -1), 'period' ]).split('–')
                    const endMonth = end.split('.').at(-2)
                    value = start.slice(5, 7) === endMonth ? start.slice(0, 7) : `${start.slice(0, 7)} – ${endMonth}`
                }
                if(value === undefined)
                    throw new Error(`content/portfolio.json has no value for ${token}`)
                return value
            })
        }
    }
})

export default {
    root: 'sources/', // Sources files (typically where index.html is)
    envDir: '../',  // Directory where the env file is located
    publicDir: '../static/', // Path from "root" to static assets (files that are served as they are)
    base: './', // Public path (what's after the domain)
    server:
    {
        // https: true,
        host: true, // Open to local network and display URL
        open: true // Open in browser
    },
    build:
    {
        outDir: '../dist', // Output in the dist/ folder
        emptyOutDir: true, // Empty the folder first
        sourcemap: false // Add sourcemap
    },
    plugins:
    [
        fillContent(),
        wasm(),
        restart({ restart: [ '../static/**', '../content/**' ] }), // Restart server on static file change
        nodePolyfills(),
        // basicSsl()
        dropUnusedFiles()
    ]
}