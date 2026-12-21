import { qualityPolicy,prewarm } from './performance.js'
import { createWalk } from './walk.js'
import { createGuide } from './guide.js'
import { buildGardens } from "./gardens.js"
import * as T from 'three'
import { createSurfaces,addManholes } from './surfaces.js'
import { buildHouses } from './houses.js'
import { buildProps } from './props.js'
import { addSky } from './sky.js'
import { illuminate } from './radiosity.js'
import { buildRoad } from './road.js'
import { createFilm } from './film.js'

const view=document.querySelector('#view')
const progress=document.querySelector('#loading')
const query=new URLSearchParams(location.search)
const center=s=>1.18*(Math.cos((s-32)*.133)-Math.cos(32*.133))+.145*(s-37+Math.hypot(2,s-37))

async function init(){
  const options={canvas:view,preserveDrawingBuffer:query.has('test'),antialias:false,powerPreference:'high-performance'}
  const context=view.getContext('webgl2',options)
  if(!context)throw Error('WebGL 2 に対応したブラウザと GPU が必要です。')
  const renderer=new T.WebGLRenderer({...options,context})
  const quality=qualityPolicy(query)
  if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('HDR 描画に対応した WebGL 2 が必要です。')
  renderer.info.autoReset=false
  const scene=new T.Scene()
  const camera=new T.PerspectiveCamera(64,1,.047,126)
  camera.rotation.order='YXZ'
  camera.position.set(.21,1.52,.72)
  camera.rotation.set(.084,.036,0)
  const [surfaces]=await Promise.all([createSurfaces(renderer),addSky(scene)])
  const ctx={surfaces,center,lots:[],lights:[],
    light(x,y,z,color,power,range,kind){this.lights.push({x,y,z,color,power,range,kind})}}
  buildHouses(scene,ctx)
  buildProps(scene,ctx)
  buildGardens(scene,ctx)
  addManholes(scene,ctx)
  const walk=createWalk(scene,camera,center,view)
  createGuide(walk,view,{quiet:query.has('test')})
  const road=buildRoad(scene,ctx)
  console.time('Radiosity')
  illuminate(scene,ctx,renderer)
  console.timeEnd('Radiosity')
  if(quality.name!=='low')ctx.captureCarGlass?.(renderer,scene)
  const film=createFilm(renderer,quality.msaa)
  function resize(){
    const scale=quality.scale(innerWidth,innerHeight,devicePixelRatio)
    const w=Math.round(innerWidth*scale),h=Math.round(innerHeight*scale)
    renderer.setSize(w,h,false)
    film.resize(w,h)
    road.resize(w,h,.66*quality.mirror)
    camera.aspect=w/h
    camera.fov=67
    camera.updateProjectionMatrix()
  }
  window.addEventListener('resize',resize)
  resize()
  const warmupMs=await prewarm(renderer,scene,camera,film)
  let time=0
  function frame(dt){
    time+=dt
    renderer.info.reset()
    road.draw(renderer,camera,time)
    film.draw(scene,camera,dt,time)
  }
  if(query.has('test')){
    window.street={frame,camera,scene,ctx,renderer,walk,quality,warmupMs,
      stats:()=>({...renderer.info.render,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,programs:renderer.info.programs.length}),
      pose(kind,v){
        film.resetHistory?.()
        if(kind==='default')return
        const [x,y,s,yaw=0,pitch=0,fov]=v
        if(kind==='street')camera.position.set(center(s)+x,y,-s)
        else camera.position.set(x,y,s)
        camera.rotation.set(pitch,yaw,0)
        if(fov){camera.fov=fov;camera.updateProjectionMatrix()}
      }}
    frame(0)
    progress.remove()
    window.ready=true
  }else{
    let now=null
    document.addEventListener('visibilitychange',()=>{now=null;walk.cancel()})
    renderer.setAnimationLoop(t=>{
      const dt=now===null||document.hidden?0:Math.max(0,Math.min(.10,(t-now)/1000))
      now=t
      if(document.hidden)return
      if(quality.observe(dt))resize()
      walk.step(dt)
      frame(dt)
      if(progress.isConnected)progress.style.opacity=0
    })
  }
}
init().catch(error=>{
  window.failed=error.stack||String(error)
  console.error(error)
  progress.querySelector('span').textContent=error.message||(error.type?'画像を読み込めませんでした（'+error.type+'）。':'')+'シーンを読み込めませんでした。ページを再読み込みしてください。'
})
