import {build} from 'esbuild'
import fs from 'node:fs'
for(const name of ['barlow','barlow-condensed']){
 for(const weight of (name==='barlow'?[500,700]:[600,800])) {
   const file=name+'-latin-'+weight+'-normal.woff2'
   fs.copyFileSync('node_modules/@fontsource/'+name+'/files/'+file,'assets/'+file)
 }
}
fs.writeFileSync('assets/licenses.txt',['three','lucide','@fontsource/barlow','@fontsource/barlow-condensed'].map(n=>n+'\n'+fs.readFileSync('node_modules/'+n+'/LICENSE','utf8')).join('\n\n'))
await build({entryPoints:['main.mjs'],bundle:true,minify:true,target:'es2022',format:'esm',outfile:'game.js',legalComments:'inline'})
