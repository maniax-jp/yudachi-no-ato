// Opt-in real-browser benchmark. Start at ?test&quality=high, then in DevTools:
// await (await import('./src/benchmark.js')).measureStreet(window.street)
// No upload, no readback in the timed loop, fixed camera path, no settings changes.
export async function measureStreet(street,{frames=90,warm=14}={}){
  if(!street?.renderer || !street?.camera)throw Error('Open the project with ?test first')
  const {camera,renderer}=street, gl=renderer.getContext()
  const debug=gl.getExtension('WEBGL_debug_renderer_info'), ext=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const gpuName=debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)
  const pos=camera.position.clone(), rot=camera.quaternion.clone(), width=gl.drawingBufferWidth,height=gl.drawingBufferHeight
  const intervals=[], cpu=[], gpu=[], counts=[], tris=[], queries=[]
  const raf=()=>new Promise(r=>requestAnimationFrame(r))
  function summary(a){if(!a.length)return null;const b=a.toSorted((x,y)=>x-y);const at=p=>b[Math.min(b.length-1,Math.floor((b.length-1)*p))];return {mean:+(a.reduce((v,w)=>v+w,0)/a.length).toFixed(2),p50:+at(.5).toFixed(2),p95:+at(.95).toFixed(2),samples:a.length}}
  function sample(i){
    const travel=i/60*1.38,turn=i/Math.max(1,frames-1)
    camera.position.set(.21+.16*Math.sin(travel*.6),1.52+.012*Math.sin(travel*5),.72-travel)
    camera.rotation.set(.084+.008*Math.sin(travel*4),.036+Math.PI*(1-Math.cos(turn*Math.PI))*.5,0,'YXZ')
    street.frame(1/60)
  }
  let prev=null,disjoint=false
  try{
    for(let i=0;i<warm;i++){await raf();sample(0)}
    for(let i=0;i<frames;i++){
      const t=await raf();if(prev!=null)intervals.push(t-prev);prev=t
      const query=ext && i%3===0?gl.createQuery():null
      if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query)
      const start=performance.now();try{sample(i)}finally{if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push(query)}}
      cpu.push(performance.now()-start);const s=street.stats();counts.push(s.calls);tris.push(s.triangles)
    }
    const end=await raf();intervals.push(end-prev)
    // Resolve timer queries *outside* the measured loop, bounded for unsupported drivers.
    if(queries.length){gl.flush();const stop=performance.now()+3000;while(performance.now()<stop && !gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE))await raf()
      disjoint=gl.getParameter(ext.GPU_DISJOINT_EXT)
      if(!disjoint)for(const q of queries)if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6)
    }
    return {renderer:gpuName,software:/swiftshader|llvmpipe|software rasterizer|softpipe/i.test(gpuName),width,height,devicePixelRatio,
      quality:street.quality?.name??null,msaa:street.quality?.msaa??null,qualityRatio:street.quality?.ratio??null,
      frameMs:summary(intervals),cpuSubmitMs:summary(cpu),gpuMs:summary(gpu),gpuDisjoint:disjoint,
      drawCalls:summary(counts),triangles:summary(tris),stats:street.stats(),frames,warm}
  }finally{for(const q of queries)gl.deleteQuery(q);camera.position.copy(pos);camera.quaternion.copy(rot);camera.updateMatrixWorld(true)}
}
