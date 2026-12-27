import {build} from 'esbuild'
import fs from 'node:fs'
// One HTTP request instead of a burst of small WebP requests at startup.
const images=[],index=[]
for(const name of fs.readdirSync('assets/textures').sort()){
 if(!name.endsWith('.webp'))continue
 const data=fs.readFileSync('assets/textures/'+name)
 index.push(['textures/'+name,data.length])
 images.push(data)
}
const atlas=fs.readFileSync('assets/canopy.webp')
index.push(['canopy.webp',atlas.length])
images.push(atlas)
const manifest=Buffer.from(JSON.stringify(index)),prefix=Buffer.alloc(4)
prefix.writeUInt32LE(manifest.length)
fs.writeFileSync('assets/materials.bin',Buffer.concat([prefix,manifest,...images]))
for(const name of ['barlow','barlow-condensed']){
 for(const weight of (name==='barlow'?[500,700]:[600,800])) {
   const file=name+'-latin-'+weight+'-normal.woff2'
   fs.copyFileSync('node_modules/@fontsource/'+name+'/files/'+file,'assets/'+file)
 }
}
fs.writeFileSync('assets/licenses.txt',['three','lucide','@fontsource/barlow','@fontsource/barlow-condensed'].map(n=>n+'\n'+fs.readFileSync('node_modules/'+n+'/LICENSE','utf8')).join('\n\n'))
await build({entryPoints:['main.mjs'],bundle:true,minify:true,target:'es2022',format:'esm',outfile:'game.js',legalComments:'inline'})
