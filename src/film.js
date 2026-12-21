import * as T from 'three'

const vertexShader=`
varying vec2 st;
void main(){
  st=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`

// Centre-weighted log-average metering in scene-referred space. Two GPU texels
// hold exposure history so walking never forces a CPU readback.
const adaptation=/* glsl */`
uniform sampler2D hdr, history;
uniform vec2 rates;
void main(){
  float light=0.,total=0.;
  for(int i=0;i<8;i++)for(int j=0;j<6;j++){
    vec2 uv=(vec2(float(i),float(j))+.5)/vec2(8.,6.);
    vec3 c=textureLod(hdr,uv,5.).rgb;
    float w=1.2-length(uv-.5)*1.45;
    float l=dot(c,vec3(.2126,.7152,.0722));
    light+=log(clamp(l,.007,1.6))*w;
    total+=w;
  }
  float target=clamp(pow(.066/exp(light/total),1.08),.36,2.35);
  float previous=texture2D(history,vec2(.5)).x;
  gl_FragColor=vec4(mix(previous,target,target<previous ? rates.x : rates.y),0.,0.,1.);
}`

// Reproject subpixel samples with motion-compensated history. The alpha plane
// holds previous eye-space depth divided by far. Neighbourhood clipping stops
// bright lamps and leaves dragging across a newly uncovered surface.
const resolve=/* glsl */`
uniform sampler2D hdr,zMap,past;
uniform vec2 invSize,clipZ,rasterShift;
uniform mat4 invVP,prevVP;
uniform float valid,farPlane;
varying vec2 st;
float Y(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
void main(){
  // Reconstruct the *unjittered* output grid. Keeping history in output
  // pixels prevents the Halton sequence from visibly shifting the world.
  vec2 uv=clamp(st+rasterShift,invSize*.5,1.-invSize*.5);
  vec4 cur=texture2D(hdr,uv);
  float z=texture2D(zMap,uv).r;
  vec4 world=invVP*vec4(uv*2.-1.,z*2.-1.,1.);
  vec4 old=prevVP * (world/max(world.w,1e-8));
  vec2 xy=old.xy/max(old.w,.00001)*.5+.5;
  vec4 hist=texture2D(past,clamp(xy,vec2(0.),vec2(1.)));
  float eye=clipZ.x/max(1.-z*clipZ.y,1e-7);
  float diff=abs(hist.a*farPlane-old.w);
  float usable=valid*step(.00001,old.w)*step(diff,.055+.022*max(0.,old.w));
  if(any(lessThan(xy,invSize*.5))||any(greaterThan(xy,1.-invSize*.5)))usable=0.;
  vec3 a=texture2D(hdr,uv+vec2(invSize.x,0.)).rgb;
  vec3 b=texture2D(hdr,uv-vec2(invSize.x,0.)).rgb;
  vec3 c=texture2D(hdr,uv+vec2(0.,invSize.y)).rgb;
  vec3 d=texture2D(hdr,uv-vec2(0.,invSize.y)).rgb;
  vec3 diagA=texture2D(hdr,uv+invSize).rgb, diagB=texture2D(hdr,uv-invSize).rgb;
  vec3 diagC=texture2D(hdr,uv+vec2(invSize.x,-invSize.y)).rgb, diagD=texture2D(hdr,uv+vec2(-invSize.x,invSize.y)).rgb;
  vec3 lo=min(min(cur.rgb,min(min(a,b),min(c,d))),min(min(diagA,diagB),min(diagC,diagD)));
  vec3 hi=max(max(cur.rgb,max(max(a,b),max(c,d))),max(max(diagA,diagB),max(diagC,diagD)));
  // A narrow wire or needle projected on sky readily alternates solid and
  // uncovered samples. Reconstruct its pixel footprint, not its centre hit.
  float z0=texture2D(zMap,uv+vec2(invSize.x,0.)).r, z1=texture2D(zMap,uv-vec2(invSize.x,0.)).r;
  float z2=texture2D(zMap,uv+vec2(0.,invSize.y)).r,z3=texture2D(zMap,uv-vec2(0.,invSize.y)).r;
  float zMax=max(z,max(max(z0,z1),max(z2,z3))),zMin=min(z,min(min(z0,z1),min(z2,z3)));
  float silhouette=smoothstep(.9993,.9999,zMax)*smoothstep(.00008,.0005,zMax-zMin);
  vec3 average=(a+b+c+d)*.1875+(diagA+diagB+diagC+diagD)*.0625;
  cur.rgb=mix(cur.rgb,average,.44*silhouette);
  vec3 pad=(hi-lo)*.08+vec3(.002);
  vec3 history=clamp(hist.rgb,lo-pad,hi+pad);
  float pixels=length((xy-st)/invSize);
  // A subpixel wire covers sky on some Halton phases and not others. Hard
  // depth rejection would repeatedly erase that coverage. Relax only for a
  // high-contrast spatial edge moving less than one pixel; never across cuts.
  float edge=(Y(hi)-Y(lo))/(.09+Y(hi));
  if(old.w>.00001 && all(greaterThanEqual(xy,invSize*.5)) && all(lessThanEqual(xy,1.-invSize*.5)))
    usable=max(usable,valid*.96*(1.-smoothstep(.65,1.65,pixels))*smoothstep(.25,.8,edge));
  float contrast=abs(Y(history)-Y(cur.rgb))/(.04+max(Y(cur.rgb),Y(history)));
  float retain=mix(.89,.65,smoothstep(.3,7.,pixels))*mix(1.,.90,contrast);
  retain=mix(retain,.91,silhouette*(1.-smoothstep(.5,2.,pixels)));
  // Never mix an invalid sample (including cleared zero / context reset).
  gl_FragColor=vec4(mix(cur.rgb,history,usable*retain),eye/farPlane);
}`

const develop=/* glsl */`
uniform sampler2D hdr, source, zMap, meter;
uniform float clock;
uniform vec2 invSize, frustum, clipZ, rasterShift;
varying vec2 st;

float noise(vec2 xy) {
  return fract(52.982*fract(dot(xy,vec2(.06711056,.00583715))));
}
float depth(vec2 p) {
  return clipZ.x/(1.-texture2D(zMap,p).r*clipZ.y);
}
vec3 viewPoint(vec2 p) { return vec3((p*2.-1.)*frustum,-1.)*depth(p); }

// Depth-aware contact shading under eaves, pots, tyre contact and drain slots.
float contact(vec2 uv,float seed){
  uv=(floor(uv/invSize)+.5)*invSize;
  vec3 P=viewPoint(uv);
  if(P.z< -30.)return 1.;
  vec3 right=viewPoint(uv+vec2(invSize.x,0.))-P;
  vec3 left=P-viewPoint(uv-vec2(invSize.x,0.));
  vec3 up=viewPoint(uv+vec2(0.,invSize.y))-P;
  vec3 down=P-viewPoint(uv-vec2(0.,invSize.y));
  vec3 N=normalize(cross(abs(right.z)<abs(left.z)?right:left,abs(up.z)<abs(down.z)?up:down));
  float occlusion=0.;
  float radius=clamp(.104/(-P.z),.008,.075);
  vec2 ray=vec2(cos(seed),sin(seed));
  for(int i=0;i<12;i++){
    ray=mat2(-.737,.676,-.676,-.737)*ray;
    float t=(float(i)+.8)/12.;
    vec3 delta=viewPoint(uv+ray*(radius*t*t+invSize.y*1.5)/frustum)-P;
    float d=dot(delta,delta);
    occlusion+=max(0.,dot(N,delta)*inversesqrt(.00004+d)-.096)/(1.+d*12.);
  }
  return 1.-min(.71,occlusion*.142);
}

vec3 bloom(vec2 uv,float level,float radius){
  vec2 d=invSize*radius;
  vec3 sum=vec3(0.);
  sum+=textureLod(hdr,uv+d,level).rgb;
  sum+=textureLod(hdr,uv-d,level).rgb;
  sum+=textureLod(hdr,uv+vec2(d.x,-d.y),level).rgb;
  sum+=textureLod(hdr,uv-vec2(d.x,-d.y),level).rgb;
  return max(vec3(0.),.25*sum-.19);
}

vec3 film(vec3 c){
  c=max(c,vec3(0.));
  vec3 fit=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);
  return clamp(fit,0.,1.);
}
void main(){
  vec2 p=st*2.-1.;
  float r2=dot(p,p);
  vec2 uv=.5+p*.5*(.965+.0175*r2);
  float grain=.64*noise(gl_FragCoord.xy+fract(clock*.973)*124.)+.36*noise(gl_FragCoord.xy*.53+fract(clock*.733)*73.);
  vec3 color=texture2D(source,uv).rgb;
  vec2 shift=p*r2*.00031;
  color.r=texture2D(source,uv+shift).r;
  color.b=texture2D(source,uv-shift).b;
  color*=contact(uv+rasterShift,noise(gl_FragCoord.xy)*6.283);
  vec3 halo=.137*bloom(uv,2.,1.7)+.156*bloom(uv,3.5,5.)+.116*bloom(uv,5.,14.)+.082*bloom(uv,6.,33.);
  color+=halo;
  color*=vec3(.982,.995,1.012);
  float exposure=texture2D(meter,vec2(.5)).r;
  color*=exposure*(1.-.152*r2);
  float luminance=dot(color,vec3(.23,.68,.09));
  color=mix(color,vec3(luminance),.115);
  // Preserve colour relationships near clip rather than hard-clipping each
  // channel independently. Retain the shoulder of bright lamps and sunset.
  vec3 perChannel=film(color*.80);
  float l=max(dot(color,vec3(.2126,.7152,.0722)),1.e-5);
  vec3 ratioTone=color*(film(vec3(l*.80)).r/l);
  float peak=max(ratioTone.r,max(ratioTone.g,ratioTone.b));
  color=mix(perChannel,ratioTone/max(1.,peak),.15);
  color=pow(color,vec3(.454545));
  color+=vec3(.016,.026,.039)*(1.-color);
  gl_FragColor=vec4(color+(grain-.5)*mix(.026,.006,smoothstep(.10,.78,color.g)),1.);
}`

export function createFilm(renderer,samples){
  const hdr=new T.WebGLRenderTarget(1,1,{
    type:T.HalfFloatType,minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true,samples,
    depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
  })
  const taa=new URLSearchParams(location.search).get('taa')!=='0'
  const makeHistory=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter})
  const buffers=taa?[makeHistory(),makeHistory()]:null
  const halton=[[0,-1/6],[-.25,1/6],[.25,-7/18],[-.375,-1/18],[.125,5/18],[-.125,-5/18],[.375,1/18],[-.4375,7/18]]
  const vp=new T.Matrix4(),savedProjection=new T.Matrix4()
  let ready=false,idx=0,count=0
  const makeMeter=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false})
  let previous=makeMeter(),current=makeMeter(),first=true
  const uniforms={
    hdr:{value:hdr.texture},zMap:{value:hdr.depthTexture},history:{value:null},meter:{value:null},
    rasterShift:{value:new T.Vector2()},rates:{value:new T.Vector2(1,1)},source:{value:hdr.texture},past:{value:null},valid:{value:0},
    invVP:{value:new T.Matrix4()},prevVP:{value:new T.Matrix4()},farPlane:{value:1},invSize:{value:new T.Vector2()},frustum:{value:new T.Vector2()},
    clipZ:{value:new T.Vector2()},clock:{value:0}
  }
  function pass(fragmentShader){
    return new T.ShaderMaterial({vertexShader,fragmentShader,uniforms,depthTest:false,depthWrite:false})
  }
  const lightMeter=pass(adaptation),temporal=pass(resolve),final=pass(develop)
  const camera2D=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),final)
  quad.frustumCulled=false
  return {
    async prepare(){
      for(const m of taa?[lightMeter,temporal,final]:[lightMeter,final]){
        quad.material=m
        if(renderer.compileAsync)await renderer.compileAsync(quad,camera2D)
        else renderer.compile(quad,camera2D)
      }
      quad.material=final
    },
    resetHistory(){ready=false;first=true;count=0},
    resize(w,h){
      buffers?.forEach(b=>b.setSize(w,h));ready=false;count=0
      hdr.setSize(w,h)
      uniforms.invSize.value.set(1/w,1/h)
    },
    draw(scene,camera,dt,clock){
      camera.updateMatrixWorld(true)
      savedProjection.copy(camera.projectionMatrix)
      uniforms.rasterShift.value.set(0,0)
      if(taa && ready){
        const sample=halton[count%halton.length],j=[.75*sample[0],.75*sample[1]]
        uniforms.rasterShift.value.set(-j[0]*uniforms.invSize.value.x,-j[1]*uniforms.invSize.value.y)
        camera.projectionMatrix.elements[8]+=2*j[0]*uniforms.invSize.value.x
        camera.projectionMatrix.elements[9]+=2*j[1]*uniforms.invSize.value.y
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      }
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      uniforms.invVP.value.copy(vp).invert()
      uniforms.clipZ.value.set(camera.near,1-camera.near/camera.far)
      uniforms.farPlane.value=camera.far
      renderer.setRenderTarget(hdr)
      renderer.render(scene,camera)
      camera.projectionMatrix.copy(savedProjection);camera.projectionMatrixInverse.copy(savedProjection).invert()
      if(taa){
        uniforms.past.value=buffers[1-idx].texture;uniforms.valid.value=ready?1:0
        quad.material=temporal;renderer.setRenderTarget(buffers[idx]);renderer.render(quad,camera2D)
        uniforms.source.value=buffers[idx].texture;idx=1-idx;ready=true;count++
        uniforms.prevVP.value.multiplyMatrices(savedProjection,camera.matrixWorldInverse)
      }
      uniforms.history.value=previous.texture
      uniforms.rates.value.set(first?1:1-Math.exp(-2.8*dt),first?1:1-Math.exp(-1.05*dt))
      first=false
      quad.material=lightMeter
      renderer.setRenderTarget(current)
      renderer.render(quad,camera2D)
      uniforms.meter.value=current.texture
      uniforms.clock.value=clock
      uniforms.frustum.value.set(1/camera.projectionMatrix.elements[0],1/camera.projectionMatrix.elements[5])
      uniforms.clipZ.value.set(camera.near,1-camera.near/camera.far)
      quad.material=final
      renderer.setRenderTarget(null)
      renderer.render(quad,camera2D)
      ;[current,previous]=[previous,current]
    }
  }
}
