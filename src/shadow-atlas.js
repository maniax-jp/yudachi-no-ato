import * as T from 'three'

// Each luminaire owns a static projected depth map. The lamps are hooded and
// the headlights point along the lane, so they need one perspective view each,
// not a point light cubemap. No depth passes while walking or in the reflection.
export function bakeStreetShadows(renderer,scene,ctx){
  const records=ctx.lights.filter(l=>l.kind==='street'||l.kind==='headlight')
  if(!records.length)throw Error('No street lights were registered')
  const n=records.length, cols=4, rows=Math.ceil(n/cols)
  const search=new URLSearchParams(location.search)
  const budget=search.get('shadow'),quality=search.get('quality')
  const gl=renderer.getContext(),info=gl.getExtension('WEBGL_debug_renderer_info')
  const gpu=info?String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)):''
  const requested=search.get('lighting')
  const coarse=requested==='coarse'||(requested!=='full'&&(quality==='low'||/llvmpipe|swiftshader|software rasterizer/i.test(gpu)))
  const disabled=budget==='0',low=budget==='low'||quality==='low'||coarse
  const tile=disabled?4:(low?320:640)
  const W=cols*tile,H=rows*tile
  const rt=new T.WebGLRenderTarget(W,H,{minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false,
    depthTexture:new T.DepthTexture(W,H,T.UnsignedIntType),depthBuffer:true})
  rt.texture.name='Static practical light atlas';rt.depthTexture.name='Street and headlamp depth'
  rt.depthTexture.minFilter=rt.depthTexture.magFilter=T.NearestFilter
  const poses=[],colors=[],axes=[],matrices=[],tiles=[]
  const slope=ctx.center(26.5)-ctx.center(25.5)
  const changes=[],depthCache=new Map(),prev=renderer.getRenderTarget(),ac=renderer.autoClear
  const depthFor=(orig)=>{
    const cut=orig.alphaTest>0&&orig.map
    const key=cut?orig:0
    if(!depthCache.has(key))depthCache.set(key,new T.MeshDepthMaterial({side:T.DoubleSide,colorWrite:false,
      map:cut?orig.map:null,alphaTest:cut?orig.alphaTest:0,depthWrite:true,depthTest:true}))
    return depthCache.get(key)
  }
  try{
    if(!disabled){
      scene.traverse(o=>{
        if(!o.isMesh)return
        const m=o.material,v=o.visible
        changes.push([o,m,v])
        if(!m?.isMeshStandardMaterial||m.transparent||m.emissiveIntensity>2){o.visible=false;return}
        o.material=depthFor(m)
      })
    }
    renderer.autoClear=false
    scene.updateMatrixWorld(true)
    for(let i=0;i<n;i++){
      const l=records[i],head=l.kind==='headlight',range=l.range
      const lightPos=new T.Vector3(l.x,l.y,l.z)
      const fwd=head?new T.Vector3(-slope,-.077,1).normalize():new T.Vector3(0,-1,0)
      const camera=new T.PerspectiveCamera(head?91:145,1,head?.12:.19,range+.5)
      camera.up.set(0,head?1:0,head?0:-1)
      camera.position.copy(lightPos).addScaledVector(fwd,head?.035:.036)
      camera.lookAt(camera.position.clone().add(fwd));camera.updateMatrixWorld()
      poses.push(new T.Vector4(l.x,l.y,l.z,range));axes.push(new T.Vector4(fwd.x,fwd.y,fwd.z,head?1:0))
      const c=new T.Color(l.color);colors.push(new T.Vector4(c.r,c.g,c.b,l.power))
      matrices.push(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      const x=(i%cols)*tile,y=Math.floor(i/cols)*tile
      tiles.push(new T.Vector4(x/W,y/H,tile/W,tile/H))
      rt.viewport.set(x,y,tile,tile);rt.scissor.set(x,y,tile,tile);rt.scissorTest=true
      renderer.setRenderTarget(rt);renderer.clear(true,true,false)
      if(!disabled)renderer.render(scene,camera)
    }
  }finally{
    for(const [o,m,v] of changes){o.material=m;o.visible=v}
    for(const mat of depthCache.values())mat.dispose()
    renderer.setRenderTarget(prev);renderer.autoClear=ac
  }
  const uniforms={streetLightCount:{value:n},shadowAtlas:{value:rt.depthTexture},shadowPose:{value:poses},shadowTint:{value:colors},
    shadowAxis:{value:axes},shadowMatrix:{value:matrices},shadowTile:{value:tiles},
    atlasTexel:{value:new T.Vector2(1/W,1/H)},staticShadows:{value:disabled?0:1}}
  return {rt,uniforms,n,tile,disabled,coarse}
}

export function shadowGLSL(n,coarse){return (coarse?'#define STREET_COARSE 1\n':'')+`
#define STREET_SHADOW_READY 1
#define STREET_LIGHT_COUNT `+n+`
uniform sampler2D shadowAtlas;
uniform int streetLightCount;
uniform vec4 shadowPose[STREET_LIGHT_COUNT],shadowTint[STREET_LIGHT_COUNT],shadowAxis[STREET_LIGHT_COUNT],shadowTile[STREET_LIGHT_COUNT];
uniform mat4 shadowMatrix[STREET_LIGHT_COUNT];
uniform vec2 atlasTexel;
uniform float staticShadows;
float streetShadow(int j,vec3 pos,vec3 N){
  if(staticShadows<.5)return 1.;
  vec4 cp=shadowMatrix[j]*vec4(pos+N*.018,1.);
  if(cp.w<=0.)return 1.;
  vec3 q=.5+.5*cp.xyz/cp.w;
  if(any(lessThan(q,vec3(.0)))||any(greaterThan(q,vec3(1.))))return 1.;
  vec4 rect=shadowTile[j];
  vec2 p=rect.xy+q.xy*rect.zw;
  vec2 lo=rect.xy+atlasTexel*.5,hi=rect.xy+rect.zw-atlasTexel*.5;
  float d=q.z-.00014;
  #ifdef STREET_COARSE
  return step(d,texture2D(shadowAtlas,clamp(p,lo,hi)).r);
  #else
  // Tented, world-stable PCF, deliberately not randomized per frame.
  vec2 grid=p/atlasTexel-.5, f=fract(grid), c=(floor(grid)+.5)*atlasTexel;
  float a=step(d,texture2D(shadowAtlas,clamp(c,lo,hi)).r);
  float b=step(d,texture2D(shadowAtlas,clamp(c+vec2(atlasTexel.x,0.),lo,hi)).r);
  float g=step(d,texture2D(shadowAtlas,clamp(c+vec2(0.,atlasTexel.y),lo,hi)).r);
  float h=step(d,texture2D(shadowAtlas,clamp(c+atlasTexel,lo,hi)).r);
  return mix(mix(a,b,f.x),mix(g,h,f.x),f.y);
  #endif
}
`}
