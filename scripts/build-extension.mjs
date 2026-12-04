import { build } from 'vite'
import { build as bundle } from 'esbuild'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs/promises'
import path from 'node:path'
const root=process.cwd(),outDir=path.join(root,'dist-extension 4')
await build({configFile:false,root:path.join(root,'extension'),base:'./',plugins:[vue()],worker:{format:'es'},build:{target:'chrome116',outDir,emptyOutDir:true,minify:false,rollupOptions:{input:{sidepanel:path.join(root,'extension/sidepanel.html'),background:path.join(root,'extension/src/background.ts')},output:{entryFileNames:'[name].js',chunkFileNames:'chunks/[name].js',assetFileNames:'assets/[name][extname]'}}}})
await bundle({entryPoints:[path.join(root,'extension/src/collector-watch.ts')],outfile:path.join(outDir,'collector-watch.js'),bundle:true,format:'iife',target:'chrome116'})
await bundle({entryPoints:[path.join(root,'extension/src/site-search-capture.ts')],outfile:path.join(outDir,'site-search-reader.js'),bundle:true,format:'iife',target:'chrome116'})
await bundle({entryPoints:[path.join(root,'extension/src/cache-page.ts')],outfile:path.join(outDir,'cache-page.js'),bundle:true,format:'iife',target:'chrome116'})
await fs.copyFile(path.join(root,'extension/manifest.json'),path.join(outDir,'manifest.json'))
await fs.copyFile(path.join(root,'extension/README.md'),path.join(outDir,'README.md'))
console.log('Load unpacked extension from '+outDir)
