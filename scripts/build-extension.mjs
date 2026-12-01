import { build } from 'vite'
import vue from '@vitejs/plugin-vue'
import fs from 'node:fs/promises'
import path from 'node:path'
const root=process.cwd(),outDir=path.join(root,'dist-extension')
await build({configFile:false,root:path.join(root,'extension'),base:'./',plugins:[vue()],worker:{format:'es'},build:{target:'chrome116',outDir,emptyOutDir:true,minify:false,rollupOptions:{input:{sidepanel:path.join(root,'extension/sidepanel.html'),background:path.join(root,'extension/src/background.ts')},output:{entryFileNames:'[name].js',chunkFileNames:'chunks/[name].js',assetFileNames:'assets/[name][extname]'}}}})
await fs.copyFile(path.join(root,'extension/manifest.json'),path.join(outDir,'manifest.json'))
await fs.copyFile(path.join(root,'extension/README.md'),path.join(outDir,'README.md'))
console.log('Load unpacked extension from '+outDir)
