import * as T from 'three'

// Scale the render buffer, not the CSS viewport. Mirror factors are relative to
// the road renderer's own resolution coefficient. No user-agent assumptions.
export function qualityPolicy(query=new URLSearchParams(location.search)){
  const requested=(query.get('quality') || 'auto').toLowerCase()
  const presets={low:{pixels:1024*640,mirror:.62}, balanced:{pixels:1600*900,mirror:.82}, high:{pixels:2304000,mirror:1}}
  const automatic=requested==='auto' && !query.has('test')
  const name=Object.hasOwn(presets,requested) ? requested : (query.has('fast')?'balanced':'high')
  const preset=presets[name]
  const raw=Number(query.get('msaa')||0)
  const msaa=query.has('fast')?0:([0,2,4].includes(raw)?raw:0)
  let ratio=1, sum=0,n=0,grace=2,slow=0,fast=0
  return {name:automatic?'auto':name,msaa,mirror:preset.mirror,get ratio(){return ratio},
    scale(w,h,dpr=1){return Math.max(.25, Math.min(dpr || 1,Math.sqrt(preset.pixels/Math.max(1,w*h))) * ratio)},
    observe(dt){
      if(!automatic || !Number.isFinite(dt) || dt<=0 || dt>.15){return false}
      if(grace>0){grace-=dt;return false}
      sum+=dt;n++
      if(sum<1.25)return false
      const ms=1000*sum/n; sum=0;n=0
      slow=ms>25 ? slow+1 : 0;fast=ms<17.3 ? fast+1 : 0
      const next=slow>=2?Math.max(.55,ratio-.12):fast>=7?Math.min(1,ratio+.05):ratio
      if(next===ratio)return false
      ratio=next; slow=fast=0;grace=2;return true
    }
  }
}

// Warm real draw variants on a small HDR target. compileAsync alone prepares
// program objects, not necessarily the driver's first draw of those programs.
// Preserve camera/renderer state; never synchronously read full-resolution pixels.
export async function prewarm(renderer,scene,camera,film){
  const target=new T.WebGLRenderTarget(64,36,{type:T.HalfFloatType})
  const oldTarget=renderer.getRenderTarget(), rotation=camera.quaternion.clone()
  const gl=renderer.getContext(), started=performance.now()
  try{
    renderer.setRenderTarget(target)
    if(renderer.compileAsync)await renderer.compileAsync(scene,camera)
    else renderer.compile(scene,camera)
    await film.prepare?.()
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    camera.rotateY(Math.PI);camera.updateMatrixWorld(true)
    renderer.render(scene,camera)
    // Keep the loading screen up until both warmup views have actually run.
    const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    if(fence){
      try{gl.flush();const deadline=performance.now()+7000
        while(!gl.isContextLost()&&performance.now()<deadline){
          const s=gl.clientWaitSync(fence,0,0)
          if(s!==gl.TIMEOUT_EXPIRED)break
          await new Promise(done=>setTimeout(done,8))
        }
      }finally{gl.deleteSync(fence)}
    }
  }finally{
    camera.quaternion.copy(rotation);camera.updateMatrixWorld(true)
    renderer.setRenderTarget(oldTarget); target.dispose(); film.resetHistory?.()
  }
  return performance.now()-started
}
