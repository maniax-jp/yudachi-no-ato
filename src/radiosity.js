import * as T from 'three'
import { panorama,skyLightingGLSL } from './sky-light.js'
import { bakeStreetShadows,shadowGLSL } from './shadow-atlas.js'

// A static, world-space diffuse light transport solver. All arrays are indexed
// x-fastest, then height, then distance along the street (-Z).
const W=64,H=32,D=260, plane=W*H, cells=plane*D
const scale=3, x0=27, y0=1, s0=66
const idx=(x,y,s)=> x + W*y + plane*s
const xyz=()=>new Float32Array(cells*3)

// Conservative samples on architectural triangles. Thin wires, leaf cutouts
// and small trim remain in the depth buffer for contact shadows.
function voxelize(scene) {
  const paint = xyz()
  const A=new T.Vector3(),B=new T.Vector3(),C=new T.Vector3(),N=new T.Vector3()
  function point(mesh,attr,i,v){
    v.fromBufferAttribute(attr,i).applyMatrix4(mesh.matrixWorld)
    v.set(v.x*scale+x0,v.y*scale+y0,-v.z*scale+s0)
  }
  scene.updateMatrixWorld()
  scene.traverseVisible(mesh=>{
    const mat=mesh.material
    if (!mesh.isMesh || !mat?.isMeshStandardMaterial || mat.alphaTest || mesh.isInstancedMesh || mat.transparent || mat.userData.noVoxel) return
    const {position:p,color:c}=mesh.geometry.attributes, index=mesh.geometry.index
    const end=index ? index.count : p.count
    for(let i=0;i<end;i+=3) {
      const j=index ? index.getX(i) : i
      point(mesh,p,j,A)
      point(mesh,p,index?index.getX(i+1):i+1,B)
      point(mesh,p,index?index.getX(i+2):i+2,C)
      B.sub(A); C.sub(A)
      if(N.crossVectors(B,C).lengthSq()<.22)continue
      const albedo=mat.userData.albedo
      const r=mat.color.r*(c?c.getX(j):1)*(albedo?.[0]??1), g=mat.color.g*(c?c.getY(j):1)*(albedo?.[1]??1), b=mat.color.b*(c?c.getZ(j):1)*(albedo?.[2]??1)
      const nb=Math.ceil(B.length()*1.6),nc=Math.ceil(C.length()*1.6)
      for(let a=0;a<=nb;a++){
        const u=a/nb
        for(let b0=0;b0<=nc*(1-u);b0++){
          const v=b0/nc, x=Math.floor(A.x+B.x*u+C.x*v), y=Math.floor(A.y+B.y*u+C.y*v), s=Math.floor(A.z+B.z*u+C.z*v)
          if(x<0||x>=W||y<1||y>=H||s<0||s>=D)continue
          let k=idx(x,y,s)*3
          paint[k]=Math.min(.73,.01+.76*r)
          paint[k+1]=Math.min(.73,.01+.76*g)
          paint[k+2]=Math.min(.73,.01+.76*b)
        }
      }
    }
  })
  for(let s=0;s<D;s++)for(let x=0;x<W;x++) {
    let k=3*idx(x,0,s)
    paint[k]=.048;paint[k+1]=.053;paint[k+2]=.065
  }
  return paint
}

// Integrate the extended luminaires into a fixed grid once, testing visibility
// against the same scene voxels. Retain the first angular moment for shading.
function emit(lights,paint,coarse) {
  const incident=xyz(),moment=xyz(),all=xyz()
  const dominant=new Uint8Array(cells),peak=new Float32Array(cells)
  let serial=0
  for(const l of lights) {
    const head=l.kind==='headlight',lamp=l.kind==='street'
    const lightId=(head||lamp)?++serial:0
    const px=l.x*scale+x0-.5, py=l.y*scale+y0-.5, ps=-l.z*scale+s0-.5
    const range=l.range*scale, R=Math.ceil(range), color=new T.Color(l.color)
    for(let s=Math.max(0,Math.floor(ps-R));s<=Math.min(D-1,ps+R);s++)
      for(let y=Math.max(0,Math.floor(py-R));y<=Math.min(H-1,py+R);y++)
        for(let x=Math.max(0,Math.floor(px-R));x<=Math.min(W-1,px+R);x++){
          let dx=px-x,dy=py-y,ds=ps-s
          const d2=dx*dx+dy*dy+ds*ds
          if(d2>range*range)continue
          const d=Math.sqrt(d2)+.001, cutoff=1-d2*d2/(range*range*range*range)
          let power=l.power*cutoff*cutoff/(d2/(scale*scale)+(lamp?.34:.23))
          dx/=d;dy/=d;ds/=d
          if(head)power*=.004+Math.pow(Math.max(0,ds),12)*2.3
          if(lamp)power*=.064+.936*Math.min(1,Math.max(0,dy*1.17+.26))
          for(let t=1.36; t<d-1.52 && power>.02; t+=.91) {
            const hit=3*idx(Math.round(x+dx*t),Math.round(y+dy*t),Math.round(s+ds*t))
            if(paint[hit]>0)power*=.21
          }
          const k=3*idx(x,y,s)
          all[k]+=power*color.r;all[k+1]+=power*color.g;all[k+2]+=power*color.b
          if(lightId){
            if(!coarse)continue // high: individual BRDF evaluation with a depth map per fixture
            const cell=k/3, strength=power*(.2126*color.r+.7152*color.g+.0722*color.b)
            if(strength>peak[cell]){peak[cell]=strength;dominant[cell]=lightId}
          }
          incident[k]+=power*color.r;incident[k+1]+=power*color.g;incident[k+2]+=power*color.b
          moment[k]+=dx*power;moment[k+1]+=dy*power;moment[k+2]-=ds*power
        }
  }
  return {incident,moment,all,dominant,peak}
}

// Sweep from the boundary towards the interior. The first pass measures
// unoccluded sky. The next passes propagate reflected radiance until it meets
// the next surface. Use a discrete set of 26 angular bins plus a vertical bias.
function transport(paint,direct,skyEnergy) {
  const sky=new Float32Array(cells), pass=xyz()
  const bounce=xyz(), exitance=xyz()
  for(let order=0;order<=2;order++) {
    if(order){
      for(let i=0;i<cells;i++) {
        const k=3*i
        if(!paint[k])continue
        for(let c=0;c<3;c++){
          const ambient=(.10+.90*sky[i])*skyEnergy[c]
          exitance[k+c]=paint[k+c]*(ambient+.21*direct[k+c]+bounce[k+c])
        }
      }
      bounce.fill(0)
    }
    for(let z=-1;z<=1;z++)for(let y=-1;y<=(order?1:-1);y++)for(let x=-1;x<=1;x++){
      const step=idx(x,y,z)
      if(!step)continue
      const sign=step>0?1:-1, weight=order ? .95/26 : (x||z ? .095 : .24)
      let i=sign>0?0:cells-1
      for(let n=0;n<cells;n++,i+=sign) {
        const k=i*3, prev=k-step*3
        const edge=(x===1 && (i&63)===0)||(x===-1 && (i&63)===63)||
          (y===1 && ((i>>6)&31)===0)||(y===-1 && ((i>>6)&31)===31)||
          prev<0 || prev>=pass.length
        if(!order) {
          const open=edge?1:pass[prev]
          sky[i]+=weight*open
          pass[k]=paint[k] ? 0 : open
        } else {
          for(let c=0;c<3;c++) {
            const flux=edge?0:pass[prev+c]*.975
            bounce[k+c]+=weight*flux
            pass[k+c]=paint[k] ? exitance[k+c] : flux
          }
        }
      }
    }
  }
  return {sky,bounce}
}

function texture(data){
  const tex=new T.Data3DTexture(data,W,H,D)
  tex.format=T.RGBAFormat
  tex.minFilter=tex.magFilter=T.LinearFilter
  tex.needsUpdate=true
  return {value:tex}
}

function bake(scene,lights,skyEnergy,coarse) {
  const paint=voxelize(scene)
  const {incident,moment,all,dominant,peak}=emit(lights,paint,coarse)
  const {sky,bounce}=transport(paint,all,skyEnergy)
  const source=new Uint8Array(cells*4),indirect=new Uint8Array(cells*4),dir=new Uint8Array(cells*4)
  for(let i=0;i<cells;i++){
    const k=i*3,j=i*4
    const length=Math.sqrt(moment[k]**2+moment[k+1]**2+moment[k+2]**2+.00001)
    for(let c=0;c<3;c++) {
      source[j+c]=Math.min(255,Math.sqrt(incident[k+c])*42.5)
      indirect[j+c]=Math.min(255,Math.sqrt(bounce[k+c])*255)
      dir[j+c]=127.5+127.5*moment[k+c]/length
    }
    // IDs must be fetched at nearest cell centers; the lighting textures stay linear.
    source[j+3]=dominant[i]
    dir[j+3]=Math.min(255,255*peak[i]/Math.max(.0001,.2126*all[k]+.7152*all[k+1]+.0722*all[k+2]))
    indirect[j+3]=Math.min(255,sky[i]*255)
  }
  return {practicals:texture(source), lightDirection:texture(dir), indirectLight:texture(indirect),
    fieldBounds:{value:new T.Vector3(W,H,D)},fieldOffset:{value:new T.Vector3(x0,y0,s0)},fieldScale:{value:scale}}
}

const uniforms = /* glsl */`
uniform highp sampler3D practicals,lightDirection,indirectLight;
uniform vec3 fieldBounds,fieldOffset;
uniform float fieldScale,indirectGain,leafTransmission,skyDiffuseGain;
`
const lighting = /* glsl */`
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  vec3 faceN = inverseTransformDirection(nonPerturbedNormal,viewMatrix);
  vec3 eye = inverseTransformDirection(geometryViewDir,viewMatrix);
  vec3 wp = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
  vec3 field = ((wp + faceN*.175)*vec3(1.,1.,-1.)*fieldScale + fieldOffset) / fieldBounds;
  vec4 gi = texture(indirectLight,field);
  vec3 lamps = texture(practicals, field).rgb;
  vec3 L = texture(lightDirection, field).rgb*2.-1.;
  lamps *= lamps * 36.;
  float occ=.24+.76*gi.a;
  vec3 ambient=skyIrr(wn)*occ*skyDiffuseGain*vec3(.64,.90,1.55);
  vec3 indirect=gi.rgb*gi.rgb*1.75*indirectGain;
  irradiance+=PI*(ambient+indirect);
  IncidentLight localLight;
  localLight.direction = mat3(viewMatrix) * normalize(L+vec3(0.,.001,0.));
  #ifdef STREET_COARSE
  ivec3 where=ivec3(clamp(floor(field*fieldBounds),vec3(0.),fieldBounds-vec3(1.)));
  int dominantIndex=int(texelFetch(practicals,where,0).a*255.+.5)-1;
  float dominantVis=1.;
  if(dominantIndex>=0){
    dominantVis=streetShadow(dominantIndex,wp,faceN);
    lamps*=mix(1.,dominantVis,.69*texelFetch(lightDirection,where,0).a);
  }
  #endif
  localLight.color = lamps;
  localLight.visible=true;
  RE_Direct(localLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  // Resolve only lights in range with their actual directions & depth visibility.
  #ifndef STREET_COARSE
  for(int j=0;j<streetLightCount;j++){
    vec3 toLamp=shadowPose[j].xyz-wp;
    float d2=dot(toLamp,toLamp),range=shadowPose[j].w;
    if(d2>=range*range)continue;
    vec3 lv=toLamp*inversesqrt(max(.0001,d2));
    vec4 axis=shadowAxis[j];
    float cosBeam=dot(-lv,axis.xyz);
    float shape=axis.w>.5?pow(max(0.,cosBeam),13.)*(1.-smoothstep(.018,.16,-lv.y))*2.25
                          :(.045+.955*smoothstep(-.19,.76,cosBeam));
    if(shape<.0006)continue;
    float attenuation=clamp(1.-pow(d2/(range*range),2.),0.,1.);
    float vis=streetShadow(j,wp,faceN);
    vec3 incidentRGB=shadowTint[j].rgb*(shadowTint[j].a*shape*attenuation*attenuation/(d2+.37))*vis;
    localLight.direction=mat3(viewMatrix)*lv;
    localLight.color=incidentRGB;
    RE_Direct(localLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    // Sparse foliage transmits a fraction of direct light through the lamina.
    if(leafTransmission>0.)
      reflectedLight.indirectDiffuse+=diffuseColor.rgb*incidentRGB*max(0.,-dot(wn,lv))*leafTransmission*.31831;
  }
  #else
  if(leafTransmission>0.)
    reflectedLight.indirectDiffuse+=diffuseColor.rgb*lamps*max(0.,-dot(wn,L))*leafTransmission*.31831;
  #endif
  // The actual directional sky is shared by diffuse, glossy surfaces, and the visible dome.
  vec3 ref = reflect(-eye,wn);
  float fres = pow(1.-clamp(dot(eye,wn),0.,1.),5.);
  vec3 env=skyEnv(ref,material.roughness);
  reflectedLight.indirectSpecular+=env*occ*(material.specularColor+fres*.39)*(1.-material.roughness*.78);
`

export function illuminate(scene,ctx,renderer) {
  if(!renderer)throw Error('照明の初期化に WebGLRenderer が必要です。')
  const t0=performance.now(),sky=panorama(renderer,scene.userData.atmosphere)
  const atlas=bakeStreetShadows(renderer,scene,ctx)
  const query=new URLSearchParams(location.search)
  const skyGain=query.has('skyGain')?Math.min(4,Math.max(.25,Number(query.get('skyGain'))||2.90)):2.90
  const field=bake(scene,ctx.lights,sky.diffuseSky.toArray().map((value,i)=>value*[.64,.90,1.55][i]*skyGain),atlas.coarse)
  const modes={'gi':1,'occlusion':2,'normal':3,'shadow':4},mode=modes[query.get('light')]||0
  Object.assign(field,atlas.uniforms,{bakedSkyEnv:{value:sky.env.texture},bakedSkyIrr:{value:sky.irr.texture},
    skyDiffuseGain:{value:skyGain},indirectGain:{value:query.get('gi')==='0'?0:1}})
  ctx.lighting={mode:atlas.coarse?'coarse':'full',lamps:atlas.n,shadowTile:atlas.tile,shadows:!atlas.disabled,
    skyIrradiance:sky.diffuseSky.toArray(),bakeMs:Math.round(performance.now()-t0),
    setIndirect(enabled){field.indirectGain.value=enabled?1:0},
    setShadows(enabled){if(!atlas.disabled)atlas.uniforms.staticShadows.value=enabled?1:0}}
  const materials=new Set()
  scene.traverse(o=>{
    const m=o.material
    if(!m?.isMeshStandardMaterial||materials.has(m))return
    materials.add(m)
    const compile=m.onBeforeCompile, key=m.customProgramCacheKey()
    m.customProgramCacheKey=()=>key+':streetGI'
    m.onBeforeCompile=function(shader,renderer) {
      Object.assign(shader.uniforms,field)
      shader.uniforms.leafTransmission={value:this.userData.leafTransmission||0}
      shader.fragmentShader=uniforms+skyLightingGLSL+shadowGLSL(atlas.n,atlas.coarse)+shader.fragmentShader.replace('#include <lights_fragment_maps>',lighting)
      compile.call(this,shader,renderer)
      const display=['','gi.rgb*gi.rgb*2.','vec3(gi.a)','wn*.5+.5','vec3(streetShadow(0,wp,faceN))'][mode]
      if(display)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight='+display+';\n#include <opaque_fragment>')
    }
  })
  scene.fog=new T.FogExp2(sky.fog,.0115)
}
