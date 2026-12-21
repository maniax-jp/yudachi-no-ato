import * as T from 'three'
import { coverLocations } from './road-history.js'

// Linear averages of the original albedo images for the voxel radiosity solver.
// Tint, vertex colour and light transport are evaluated separately.
const albedo = {
  asphalt: [.079, .075, .071],
  stucco: [.659, .594, .498],
  block: [.248, .239, .209],
  concrete: [.319, .299, .262],
  wood: [.393, .276, .190],
  glaze: [.456, .467, .490],
  iron: [.054, .052, .049]
}

// Each cell has a fixed drip point and its own period. Keeping the centre
// away from the cell edge lets a ripple die away before crossing that edge.
// The pixel footprint suppresses subpixel wavefronts towards the horizon.
export const dripNormals = /* glsl */`
vec2 drops(vec2 positionInMetres, float seconds) {
  vec2 p = positionInMetres * .92;
  vec2 footprint = fwidth(positionInMetres);
  vec3 h = fract(floor(p).xyx * vec3(.1031,.1030,.0973) + vec3(.2,.5,.8));
  h += dot(h, h.yzx + 33.33);
  vec3 randoms = fract((h.xxy + h.yzz) * h.zyx);
  float rate = mix(.12,.25,randoms.x);
  float age = fract(seconds * rate + randoms.z) / rate;
  if (age > 1. || footprint.x > .036) return vec2(0.);
  vec2 delta = (fract(p) - .34 - .32 * randoms.xy) / .92;
  float radius = max(length(delta),.002);
  float wake = age * .286 - radius;
  float fade = smoothstep(0.,.06,age) * (1. - smoothstep(.38,1.,age));
  fade *= 1. - smoothstep(.011,.036,dot(footprint,abs(delta)/radius));
  float wave = sin(169. * wake + .8) * exp(-16. * abs(wake));
  return .022 * delta / radius * wave * fade * smoothstep(-.016,.0,wake);
}
`

// UV units are metres except for cast utility covers. Colour maps are sRGB,
// all heights, tangent-space normals and roughness/wetness masks are linear.
export async function createSurfaces(renderer) {
  const loader = new T.TextureLoader()
  const aniso = renderer.capabilities.getMaxAnisotropy()

  async function texture(file, width, height, srgb, samples, offset = 0) {
    const t = await loader.loadAsync('./public/textures/' + file)
    t.name = file
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(1 / width, 1 / height)
    t.offset.x = offset
    t.anisotropy = Math.min(aniso, samples)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    return t
  }

  async function material(name, width, height, normalStrength, roughness = 1, metalness = 0) {
    const road = name === 'asphalt'
    const samples = road ? 4 : 2
    const [map, normalMap, roughnessMap] = await Promise.all([
      texture(name + '.jpg', width, height, true, samples),
      texture(name + '-n.jpg', width, height, false, samples),
      road
        ? texture('wetness.png', 4.16, 20.8, false, samples, .5)
        : texture(name + '-r.jpg', width, height, false, samples)
    ])
    const normalScale = new T.Vector2(normalStrength, normalStrength)
    return new T.MeshStandardMaterial({
      name, map, normalMap, normalScale, roughnessMap, roughness, metalness,
      userData: { albedo: albedo[name] }
    })
  }

  const [road, stucco, block, concrete, wood, glaze, iron] = await Promise.all([
    material('asphalt', 2, 4, .52),
    material('stucco', 4.48, 6.4, .49),
    material('block', 3.15, 2.25, .74),
    material('concrete', 3.2, 3.2, .62),
    material('wood', 1.75, 3, .62),
    material('glaze', 1.64, 1.64, .52),
    material('iron', 1, 1, .85, .89, .56)
  ])

  const cedar = wood.clone(), tile = glaze.clone(), zinc = glaze
  cedar.name = 'cedar'
  cedar.color.set(0xd2a096)
  tile.name = 'tile'
  tile.color.set(0x767b7e)
  tile.roughness = .47
  zinc.name = 'zinc'
  zinc.color.set(0xbac6d0)
  zinc.roughness = .73
  zinc.metalness = .52
  return { road, stucco, concrete, block, wood, cedar, tile, zinc, iron }
}

// Cast iron sits just above the plane. The raised collar and cover occupy one
// textured disk. Rotation is about its normal, so the crest follows the street.
export function addManholes(scene, ctx) {
  const disk = new T.CircleGeometry(.345, 64)
  for (const [s, x, angle] of coverLocations) {
    const mesh = new T.Mesh(disk, ctx.surfaces.iron)
    mesh.name = '桜町 / マンホール'
    mesh.rotation.set(-Math.PI / 2, 0, angle)
    mesh.position.set(ctx.center(s) + x, .003, -s)
    mesh.receiveShadow = true
    scene.add(mesh)
  }
}
