import * as THREE from 'three'

// The three fields were integrated through the same 3D cloud volumes. This keeps
// the sun, skylight and optical thickness independent until the HDR sky pass.
export const heavens = /* glsl */`
uniform sampler2D atmosphere;
// Scene-linear radiance, late civil twilight. The integrated optical depth is
// preserved independently of exposure, sun direction and material roughness.
const vec3 sunset = vec3(.315,.055,-.947);
vec3 skyRadiance(vec3 direction,float lod) {
  vec3 dir=normalize(direction);
  float h=max(dir.y,0.);
  float az=dot(normalize(dir.xz+vec2(.00001)),normalize(sunset.xz));
  float west=smoothstep(-.28,1.,az);
  float mu=max(dot(dir,normalize(sunset)),0.);
  vec2 uv=vec2(atan(dir.x,-dir.z)*.159154943+.5,asin(clamp(h,0.,.999999))*.63661977);
  vec3 field=textureLod(atmosphere,uv,lod).rgb;
  float cov=field.r;
  float direct=clamp(field.g*field.g/max(.015,cov),0.,1.);
  float fill=clamp(field.b/max(.015,cov),0.,1.);
  // Earth's shadow lifts gently into the pink anti-twilight belt, then indigo.
  vec3 zenith=vec3(.030,.052,.133);
  vec3 eastHorizon=vec3(.130,.145,.205);
  vec3 east=mix(eastHorizon,zenith,1.-exp(-4.1*h));
  east+=vec3(.050,.018,.018)*exp(-95.*(h-.12)*(h-.12));
  vec3 westernHorizon=vec3(.82,.445,.221);
  vec3 westSky=mix(westernHorizon,vec3(.26,.150,.165),smoothstep(.0,.22,h));
  westSky=mix(westSky,zenith,smoothstep(.15,.89,h));
  vec3 air=mix(east,westSky,west*mix(1.,.42,h));
  air+=vec3(.66,.364,.128)*pow(mu,47.)*exp(-h*3.3);
  // Optical depth and single scattering were raymarched through the same 3D
  // density. Dark undersides, lit bulges and thin silver rims remain distinct.
  vec3 shadow=mix(vec3(.027,.043,.083),vec3(.072,.053,.073),west);
  vec3 cloudFill=mix(vec3(.046,.068,.121),vec3(.120,.107,.123),west);
  // Integrated direct scatter locates the sun-facing surfaces even when
  // the camera looks east; hue follows illumination, not viewing azimuth.
  vec3 edge=mix(vec3(.52,.224,.174),vec3(.94,.454,.236),west*west);
  edge=mix(edge,vec3(.425,.187,.168),smoothstep(.35,.90,h)*.38);
  float lit=smoothstep(.16,.88,direct);
  vec3 cloud=shadow + cloudFill*pow(fill,1.35)
        + edge*(.11*direct+.81*lit)
        + vec3(.175,.073,.023)*pow(lit,3.)*(1.-.70*cov);
  vec3 L=mix(air,cloud,cov);
  vec3 haze=mix(eastHorizon,westernHorizon*.77,west);
  return mix(haze,L,smoothstep(-.065,.036,dir.y));
}
`

export async function addSky(scene) {
  const map = await new THREE.TextureLoader().loadAsync('./public/scattering.png')
  map.wrapS = THREE.RepeatWrapping
  const sky = new THREE.Mesh(new THREE.BoxGeometry(2,2,2),new THREE.ShaderMaterial({
    uniforms:{atmosphere:{value:map}},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position,1.);
        gl_Position = p.xyww;
      }`,
    fragmentShader:heavens+`
      varying vec3 ray;
      void main(){
        gl_FragColor = vec4(skyRadiance(normalize(ray),0.),1.);
      }`,
    side:THREE.BackSide, depthWrite:false
  }))
  sky.name='夕雲'
  sky.renderOrder=10000
  sky.frustumCulled=false
  scene.add(sky)
  scene.userData.atmosphere=map
  return map
}
