import * as T from 'three'
import { dripNormals } from './surfaces.js'
import { roadHistory } from './road-history.js'

// Real off-screen reflections, including surfaces outside the main frustum.
// The near plane of the reflected camera coincides with the wet pavement.
export function buildRoad(scene,ctx) {
  const {road}=ctx.surfaces
  const p=[],uv=[],indices=[]
  for(let step=0;step<=344;step++){
    const s=step*.25-22, j=step*2
    for(const x of [-2.084,2.084]){
      p.push(ctx.center(s)+x,0,-s)
      uv.push(x,s)
    }
    if(step)indices.push(j-2,j-1,j+1,j-2,j+1,j)
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  road.userData.noVoxel=true
  const asphalt=new T.Mesh(geometry,road)
  asphalt.name='生活道路'
  scene.add(asphalt)

  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,
    minFilter:T.LinearMipmapLinearFilter,generateMipmaps:true})
  const camera=new T.PerspectiveCamera()
  const projection=new T.Matrix4()
  const column=new T.Vector4(),clip=new T.Vector4()
  const n=new T.Vector3(0,1,0),f=new T.Vector3(),plane=new T.Plane()
  const lights=ctx.lights.filter(l=>l.kind==='street'||l.kind==='headlight')
  const seconds={value:0}, pavement={value:roadHistory()}
  const lampPoints=lights.map(l=>new T.Vector4(l.x,l.y,l.z,l.kind==='headlight'?1:0))

  road.onBeforeCompile=shader=>{
    shader.uniforms.seconds=seconds
    shader.uniforms.pavement=pavement
    shader.uniforms.roadLayers={value:new URLSearchParams(location.search).get('roadview')==='layers'?1:0}
    shader.uniforms.mirror={value:target.texture}
    shader.uniforms.reproject={value:projection}
    shader.uniforms.lampPoints={value:lampPoints}
    shader.fragmentShader=`
      ${dripNormals}
      uniform float seconds;
      uniform sampler2D pavement;
      uniform float roadLayers;
      uniform sampler2D mirror;
      uniform mat4 reproject;
      uniform vec4 lampPoints[${lights.length}];
    `+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float wet=texelRoughness.b;
        float pool=texelRoughness.r;
        vec2 roadMetres=vMapUv*vec2(2.,4.);
        vec3 history=texture2D(pavement,(roadMetres+vec2(2.084,22.))/vec2(4.168,86.)).rgb;
        float aggregate=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
        // Asphalt's wet albedo attenuation belongs to the binder underneath
        // the stripe. Applying it to chalk/thermoplastic made it disappear.
        float paint=history.r*(.76+.24*smoothstep(.012,.095,aggregate));
        diffuseColor.rgb*=mix(vec3(1.),vec3(.71,.74,.77),history.g)*(1.-.56*history.b);
        diffuseColor.rgb*=(.10+1.80*texelRoughness.a)*(1.-.44*wet);
        vec3 pigment=vec3(.67,.65,.58)*(.82+.18*smoothstep(.012,.13,aggregate))*(1.-.17*wet);
        diffuseColor.rgb=mix(diffuseColor.rgb,pigment,paint);
        roughnessFactor=clamp(mix(roughnessFactor-.075*history.g-.09*history.b,.56-.23*wet,paint*.87),.035,1.);
      `)
      .replace('#include <normal_fragment_maps>',`
        vec3 mapN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
        mapN.xy *= normalScale * (1.-.976*pool);
        // Eaves drip near either gutter; the lower crossing utility span also
        // leaves one short band of water. Most puddles remain unperturbed.
        float eave=smoothstep(1.35,1.91,abs(roadMetres.x))*(.55+.45*sin(roadMetres.y*.83));
        float spanDrip=1.-smoothstep(.13,.5,abs(roadMetres.y-(6.7+roadMetres.x*.86)));
        mapN.xy+=.67*pool*max(eave,spanDrip)*drops(roadMetres,seconds);
        normal = normalize(tbn*mapN);
      `)
      .replace('#include <opaque_fragment>',`
        vec4 pos=reproject*vec4(wp,1.);
        vec2 st=.5+.5*pos.xy/pos.w;
        float grit=length(mapN.xy);
        
        float NdV = clamp(eye.y,0.,1.);
        vec2 offset=vec2(dot(wn,vec3(viewMatrix[0].x,0.,viewMatrix[2].x))*.105,
                        (wn.z*eye.z+wn.x*eye.x)*.29);
        float blur=clamp(roughnessFactor*8.+.1,0.,6.);
        vec3 refl=textureLod(mirror,st+offset,blur).rgb;
        // Thin water over aggregate breaks up the reflected street lights.
        float reflectance=.064+.94*pow(1.-NdV,3.51);
        float gloss=clamp(.075+.57*wet+.64*pool-.43*roughnessFactor,0.,1.);
        vec3 reflection=refl*reflectance*gloss;
        vec3 streaks=vec3(0.);
        int roadLightCount=${lights.length};
        #ifdef STREET_SHADOW_READY
        roadLightCount=streetLightCount;
        #endif
        for(int j=0;j<roadLightCount;++j) {
          vec4 lamp=lampPoints[j];
          vec3 d=lamp.xyz-wp;
          vec3 halfV=normalize(normalize(d)+eye);
          float heading=halfV.x*eye.z-halfV.z*eye.x;
          float slope=dot(halfV.xz,eye.xz);
          float falloff=1./(1.+.36*dot(d,d));
          float spread=.024+roughnessFactor*.11+.6*grit;
          float a=heading+offset.x*.91;
          float b=slope+offset.y;
          float glow=1./(1.+a*a/(spread*spread)+b*b/(.04+spread));
          float visibility=lamp.w>.5 ? smoothstep(.0,1.2,-d.z) : 1.;
          #ifdef STREET_COARSE
          if(j==dominantIndex) visibility*=dominantVis;
          #elif defined(STREET_SHADOW_READY)
          visibility*=streetShadow(j,wp,vec3(0.,1.,0.));
          #endif
          streaks+=mix(vec3(1.,.346,.069),vec3(1.,.815,.546),lamp.w)
              *glow*glow*falloff*visibility*(lamp.w>.5?11.:10.);
        }
        float contact=1.-.68*smoothstep(1.78,2.1,abs(vMapUv.x*2.));
        outgoingLight=contact*(totalDiffuse*(.82-pool*.48+.27*paint)
          + min(totalSpecular,vec3(.24))*.28 + reflection*(1.-.32*paint)
          + streaks*(.04+wet*.69)*(1.-pool*.74)*(1.-.35*paint));
        if(roadLayers>.5)outgoingLight=vec3(.004)+history;
        #include <opaque_fragment>
      `)
  }
  return {
    resize(w,h,factor=.66){target.setSize(Math.max(1,Math.ceil(w*factor)),Math.max(1,Math.ceil(h*factor)))},
    draw(renderer,eye,time){
      seconds.value=time
      eye.updateMatrixWorld()
      camera.position.copy(eye.position).reflect(n)
      eye.getWorldDirection(f)
      camera.up.set(0,1,0).applyQuaternion(eye.quaternion).reflect(n)
      camera.lookAt(f.reflect(n).add(camera.position))
      camera.updateMatrixWorld()
      const m=camera.projectionMatrix.copy(eye.projectionMatrix),e=m.elements
      plane.set(n,0).applyMatrix4(camera.matrixWorldInverse)
      clip.set(...plane.normal,plane.constant)
      column.set((Math.sign(clip.x)+e[8])/e[0],(Math.sign(clip.y)+e[9])/e[5],-1,(1+e[10])/e[14])
      clip.multiplyScalar(2/clip.dot(column))
      e[2]=clip.x; e[6]=clip.y; e[10]=clip.z+1; e[14]=clip.w
      camera.projectionMatrixInverse.copy(m).invert()
      projection.multiplyMatrices(m,camera.matrixWorldInverse)
      asphalt.visible=false
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      asphalt.visible=true
    }
  }
}
