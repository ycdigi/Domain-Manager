// Explicit release packaging only. Does not rebuild, duplicate the extension directory or create ZIPs.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import {execFileSync} from 'node:child_process'
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'domain-manager-install-'))
const manifest=JSON.parse(fs.readFileSync('dist-extension 4/manifest.json','utf8'))
const source=JSON.parse(fs.readFileSync('extension/manifest.json','utf8'))
if(manifest.version!==source.version)throw Error('请先构建插件')
execFileSync('tar',['-czf',path.join(directory,'extension.tar.gz'),'-C','dist-extension 4','.'],{env:{...process.env,COPYFILE_DISABLE:'1'}})
execFileSync('tar',['-czf',path.join(directory,'native-macos.tar.gz'),'-C','native','local_cache.py','business_replica.py','install-macos.command'],{env:{...process.env,COPYFILE_DISABLE:'1'}})
const files=Object.fromEntries(['extension.tar.gz','native-macos.tar.gz'].map(file=>[file,{sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(directory,file))).digest('hex'),bytes:fs.statSync(path.join(directory,file)).size}]))
fs.writeFileSync(path.join(directory,'release.json'),JSON.stringify({status:200,data:{version:manifest.version,nativeVersion:3,platform:'macOS (Python 3)',files}},null,2))
console.log(directory)
