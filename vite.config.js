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
        wasm(),
        restart({ restart: [ '../static/**', ] }), // Restart server on static file change
        nodePolyfills(),
        // basicSsl()
        dropUnusedFiles()
    ]
}