// Bake the far LOD directly from the new models. Run after plants-pack.mjs.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import sharp from 'sharp'
import path from 'node:path'
const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true,args:['--enable-unsafe-swiftshader']})
try{
 const page=await browser.newPage()
 await page.route('https://bake.local/**',route=>{
   const name=new URL(route.request().url()).pathname.slice(1)
   return name?route.fulfill({path:path.resolve(name)}):route.fulfill({body:'<!doctype html><body></body>',contentType:'text/html'})
 })
 await page.goto('https://bake.local/')
 const js=await build({stdin:{contents:'import * as T from "three";import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js"; Object.assign(window,{T,GLTFLoader})',resolveDir:process.cwd()},bundle:true,write:false})
 await page.addScriptTag({content:js.outputFiles[0].text})
 const data=await page.evaluate(async()=>{
   const stream=(await fetch('assets/grove.bin')).body.pipeThrough(new DecompressionStream('gzip'))
   const pack=await new GLTFLoader().parseAsync(await new Response(stream).arrayBuffer(),'assets/')
   const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true})
   const tile=256
   renderer.setSize(tile*8,tile*4)
   renderer.setClearColor(0,0)
   renderer.setScissorTest(true)
   const scene=new T.Scene()
   const sun=new T.DirectionalLight(0xfff5cc,1.45)
   sun.position.set(3,4,3)
   scene.add(sun,new T.HemisphereLight(0xffffff,0x899674,2.2))
   for(const [i,n] of [...pack.scene.children].entries()){
     const size=Math.max(...n.userData.size)*1.09
     const cam=new T.OrthographicCamera(-size/2,size/2,size*.98,-size*.02,.01,100)
     cam.position.z=35
     scene.add(n)
     const x=i%8*tile,y=(3-Math.floor(i/8))*tile
     renderer.setViewport(x,y,tile,tile)
     renderer.setScissor(x,y,tile,tile)
     renderer.render(scene,cam)
     scene.remove(n)
   }
   return renderer.domElement.toDataURL().split(',')[1]
 })
 await sharp(Buffer.from(data,'base64')).webp({quality:92,alphaQuality:95}).toFile('assets/canopy.webp')
}finally{await browser.close()}
