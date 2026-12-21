import * as T from 'three'
import { heavens } from './sky.js'

// Bake the exact sky seen by the camera into linear HDR directional radiance
// and cosine-weighted irradiance. Static time of day: no per-frame convolutions.
const inverseRay=`
const float PI_S=3.14159265359;
vec3 unprojectSky(vec2 uv){
  float a=(uv.x-.5)*2.*PI_S, h=(uv.y-.5)*PI_S;
  return vec3(sin(a)*cos(h),sin(h),-cos(a)*cos(h));
}
vec2 directionUV(vec3 v){
  return vec2(atan(v.x,-v.z)*.159154943+.5,asin(clamp(v.y,-.999999,.999999))*.318309886+.5);
}
`
const vertex=`varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}`
export function panorama(renderer,atmosphere){
  const rt=(w,h,mips)=>new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false,
    minFilter:mips?T.LinearMipmapLinearFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:mips,
    wrapS:T.RepeatWrapping,wrapT:T.ClampToEdgeWrapping})
  const env=rt(512,256,true),irr=rt(48,24,false)
  const s=new T.Scene(),quad=new T.Mesh(new T.PlaneGeometry(2,2))
  s.add(quad)
  const cam=new T.Camera(),prior=renderer.getRenderTarget(),ac=renderer.autoClear
  const material=(code,uniforms)=>new T.ShaderMaterial({vertexShader:vertex,fragmentShader:code,
    uniforms,depthTest:false,depthWrite:false,toneMapped:false})
  const background=material(heavens+inverseRay+`varying vec2 st;
  void main(){vec3 v=unprojectSky(st); vec3 l=skyRadiance(v,0.);
    vec3 ground=vec3(.027,.028,.035);
    gl_FragColor=vec4(mix(ground,l,smoothstep(-.15,.026,v.y)),1.);}`,{atmosphere:{value:atmosphere}})
  const conv=material(inverseRay+`varying vec2 st;uniform sampler2D skyEnv;
  void main(){
    vec3 N=unprojectSky(st),Tn=normalize(cross(abs(N.y)>.98?vec3(1,0,0):vec3(0,1,0),N)),Bn=cross(N,Tn),sum=vec3(0.);
    for(int k=0;k<64;k++){float u=(float(k)+.5)/64.,a=float(k)*2.39996323;
      vec3 d=Tn*(sqrt(u)*cos(a))+Bn*(sqrt(u)*sin(a))+N*sqrt(1.-u);
      sum+=textureLod(skyEnv,directionUV(d),3.).rgb;
    }
    gl_FragColor=vec4(sum/64.,1.);
  }`,{skyEnv:{value:env.texture}})
  const diffuseSky=new T.Color(.14,.13,.15),fog=new T.Color(.20,.175,.185)
  try{
    renderer.autoClear=true
    quad.material=background;renderer.setRenderTarget(env);renderer.render(s,cam)
    quad.material=conv;renderer.setRenderTarget(irr);renderer.render(s,cam)
    // Also feed the CPU bounce solver and far haze with the same snapshot.
    const px=new Uint16Array(4)
    const sample=(target,x,y,c)=>{
      renderer.readRenderTargetPixels(target,x,y,1,1,px)
      const a=[0,1,2].map(i=>T.DataUtils.fromHalfFloat(px[i]))
      if(a.every(Number.isFinite)&&Math.max(...a)>.002)c.setRGB(...a)
    }
    sample(irr,24,23,diffuseSky);sample(irr,24,12,fog)
    fog.multiplyScalar(.84)
  }finally{
    renderer.setRenderTarget(prior);renderer.autoClear=ac
    quad.geometry.dispose();background.dispose();conv.dispose()
  }
  return {env,irr,diffuseSky,fog}
}
export const skyLightingGLSL=inverseRay+`
uniform sampler2D bakedSkyEnv,bakedSkyIrr;
vec3 skyIrr(vec3 n){return texture2D(bakedSkyIrr,directionUV(n)).rgb;}
vec3 skyEnv(vec3 d,float rough){return textureLod(bakedSkyEnv,directionUV(d),clamp(rough*rough*7.5,0.,7.)).rgb;}
`
