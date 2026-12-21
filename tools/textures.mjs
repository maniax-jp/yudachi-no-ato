// Original tileable material atlas. Rebuild all maps with node tools/textures.mjs
// or pass one or more surface names. Measurements in the wetness field are metres.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

const out = fileURLToPath(new URL('../public/textures/', import.meta.url))
fs.mkdirSync(out, { recursive: true })
const tau = 2 * Math.PI
const { min, max, abs, floor, round, sin, cos, hypot, exp, sqrt } = Math
const saturate = x => max(0, min(x, 1))
const lerp = (a, b, t) => a + t * (b - a)
const ease = t => t * t * (3 - t - t)
const smooth = (a, b, x) => ease(saturate((x - a) / (b - a)))
const wrap = (x, size) => (x % size + size) % size
const sq = a => a * a
const bell = a => exp(-a * a)
let seed
function rand() {
  seed = Math.imul(1664525, seed) + 1013904223 | 0
  return (seed >>> 0) / 4294967296
}
const signed = () => 2 * rand() - 1
const gauss = () => signed() + signed() + signed()

// Shared random lattice, periodic along both axes at any frequency.
const table = new Float32Array(65536)
seed = 4102
for (let i = 0; i < table.length; i++) table[i] = signed()
function field(nx, ny, octaves = 1, persistence = 0.5) {
  const salt = rand() * 65536 | 0
  return function sample(u, v) {
    let x = (u - floor(u)) * nx, y = (v - floor(v)) * ny
    let xi = nx, yi = ny, amplitude = 1, value = 0
    for (let o = 0; o < octaves; o++) {
      const i = floor(x), j = floor(y), a = ease(x - i), b = ease(y - j)
      const k = (i + 1) % xi, l = (j + 1) % yi
      const offset = salt + o * 2387
      const xx = i * 4741 + offset, yy = j * 27673
      const x2 = k * 4741 + offset, y2 = l * 27673
      value += amplitude * lerp(
        lerp(table[(xx + yy) & 65535], table[(x2 + yy) & 65535], a),
        lerp(table[(xx + y2) & 65535], table[(x2 + y2) & 65535], a), b)
      amplitude *= persistence
      x *= 2; y *= 2; xi *= 2; yi *= 2
    }
    return value
  }
}
function makeImage(width, height = width) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) }
}
function rgb(image, i, r, g, b, a = 255) {
  const data = image.data
  i *= 4
  data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a
}
function jpg(name, image, quality = 91) {
  fs.writeFileSync(out + name + '.jpg', jpeg.encode(image, quality).data)
}
function png(name, image) {
  fs.writeFileSync(out + name + '.png', PNG.sync.write({ ...image, data: Buffer.from(image.data.buffer) }))
}
function deriveNormals(image, heights, scale = 1, loop = true) {
  const { width: w, height: h } = image
  const normals = makeImage(w, h)
  const count = w * h
  for (let i = 0; i < count; i++) {
    const x = i % w
    // Image rows run downwards but the Three UV +v tangent runs upwards.
    const dx = (heights[x ? i - 1 : (loop ? i + w - 1 : i)]
             - heights[x < w - 1 ? i + 1 : (loop ? i + 1 - w : i)]) * scale
    const dy = (heights[i < count - w ? i + w : (loop ? i + w - count : i)]
             - heights[i >= w ? i - w : (loop ? i - w + count : i)]) * scale
    const iz = 127.5 / sqrt(1 + dx * dx + dy * dy)
    rgb(normals, i, 127.5 + dx * iz, 127.5 + dy * iz, 127.5 + iz)
  }
  return normals
}

// Multiple sizes of angular aggregate. Each stone has its own mineral colour,
// orientation, facet gradient, bevel and occasional chip at the edge.
function asphalt() {
  seed = 37543
  const w = 1024, h = 2048, count = w * h
  const map = makeImage(w, h), heights = new Float32Array(count)
  const oxidation = field(9, 18, 6, .7), grit = field(186, 372, 3, .67)
  const pits = field(115, 230, 4, .72)
  for (let i = 0; i < count; i++) {
    const u = (i % w) / w, v = floor(i / w) / h
    const wear = oxidation(u, v), g = grit(u, v), hole = smooth(.7, 1.28, pits(u, v))
    const l = 60 + 11 * wear + 16 * g + 13 * gauss() - 24 * hole
    heights[i] = .07 * wear + .17 * g + .14 * gauss() - .42 * hole
    rgb(map, i, l * .98 + 3 * g, l, l * 1.03 - 5 * g)
  }
  for (const [density, size] of [[.055, 4.9], [.10, 2.3], [.18, 1.03]]) {
    for (let n = 0; n < count * density; n++) {
      const cx = w * rand(), cy = h * rand(), angle = tau * rand()
      const sx = sin(angle), sy = cos(angle), r = size * (.47 + .72 * rand())
      const aspect = 1 + rand() * 1.23
      const variation = rand(), chip = signed() * .28
      const d0 = .54 + .3 * rand(), d1 = .47 + .42 * rand(), d2 = .57 + .30 * rand()
      const value = 78 + 21 * gauss() + 42 * variation ** 6
      const warmth = signed() * 9 + 15 * variation ** 4
      const high = .17 + rand() * .38, slope = signed() * .38
      for (let y = floor(cy - r); y <= cy + r; y++) for (let x = floor(cx - r); x <= cx + r; x++) {
        const a = (sx * (x - cx) + sy * (y - cy)) / r
        const b = (sy * (x - cx) - sx * (y - cy)) * aspect / r
        const distance = max(abs(a) - d0, abs(b) - d1,
          (abs(a + b) * .71 - d2), abs((a - b) * .69 + chip) - .82) + signed() * .10
        if (distance > .1) continue
        const coverage = smooth(.12, -.23, distance)
        const i = wrap(x, w) + w * wrap(y, h)
        const l = value + 8 * gauss() + (a + b) * slope * 18
        const old = map.data[4 * i + 1]
        const grey = lerp(old * (.8 + .2 * coverage), l, coverage)
        rgb(map, i, grey + warmth * coverage, grey, grey - warmth * coverage)
        heights[i] = lerp(heights[i], high + slope * a + .06 * gauss(), coverage)
      }
    }
  }
  jpg('asphalt', map, 94)
  jpg('asphalt-n', deriveNormals(map, heights, .96), 95)
}

// Midpoint subdivision gives fractures of different widths and lengths.
// Rasterise a soft shoulder around a dark core, wrapping across tile edges.
function fracture(field, w, h, x, y, X, Y, r, branch = 2, strength = 1) {
  const dx = X - x, dy = Y - y, length = hypot(dx, dy)
  if (length > 3.8) {
    const b = .5 + .18 * signed()
    const q = .18 * signed() + .075 * signed()
    const mx = x + dx * b - dy * q, my = y + dy * b + dx * q
    const radius = r * (.89 + .18 * rand())
    fracture(field, w, h, x, y, mx, my, r, branch, strength)
    fracture(field, w, h, mx, my, X, Y, radius, branch, strength)
    if (branch && length > 19 && rand() < .28) {
      const q = .22 + rand() * .34, shift = (rand() < .5 ? 1 : -1) * (.28 + .35 * rand())
      fracture(field, w, h, mx, my, mx + dx * q - dy * shift, my + dy * q + dx * shift,
        r * .57, branch - 1, strength * .86)
    }
    return
  }
  const radius = r * (.76 + .6 * rand()), extent = radius * 2.8 + 1
  for (let k = floor(min(y, Y) - extent); k <= max(y, Y) + extent; k++) {
    for (let l = floor(min(x, X) - extent); l <= max(x, X) + extent; l++) {
      const t = saturate(((l - x) * dx + (k - y) * dy) / (length * length))
      const d = hypot(l - x - dx * t, k - y - dy * t)
      const c = smooth(radius + .65, max(0, radius - .45), d)
      const shoulder = smooth(extent, .0, d)
      const i = wrap(l, w) + w * wrap(k, h)
      field[i] = max(field[i], strength * (.76 * c + .24 * shoulder))
    }
  }
}

function wetness() {
  seed = 90583
  const w = 768, h = 3840, ppm = w / 4.16, length = h / ppm
  const map = makeImage(w, h), cracks = new Float32Array(w * h)
  const crack = (x, y, X, Y, r) => fracture(cracks, w, h, (x + 2.08) * ppm, h - y * ppm,
    (X + 2.08) * ppm, h - Y * ppm, r)
  // A pair of worn longitudinal joints and a family of offset transverse splits.
  crack(-1.35, -1.1, -1.46, 2.6, 1.25)
  crack(-1.46, 2.6, -.57, 3.25, .94)
  crack(-1.46, 2.6, -1.2, 6.8, .89)
  crack(.88, -.75, 1.34, 2.43, .84)
  crack(1.34, 2.43, -.24, 1.45, 1.02)
  crack(1.34, 2.43, 1.14, 7.22, .72)
  crack(1.14, 7.22, -.77, 8.25, 1.44)
  crack(-1.2, 6.8, -.77, 8.25, 1.16)
  crack(-.77, 8.25, -.17, 10.1, .88)
  for (let i = 0; i < 27; i++) {
    const x = signed() * 1.7, y = rand() * length
    crack(x, y, x + signed() * 1.12, y + signed() * 2.4, .35 + rand() * .8)
  }
  const low = field(3, 14, 7, .58), mid = field(6, 30, 7, .59)
  const fractureEdge = field(48, 240, 4, .65), mottling = field(17, 85, 5, .58)
  const warp = field(2, 12, 5, .57), track = field(25, 5, 4, .6)
  const oil = field(8, 42, 6, .7), aggregate = field(42, 210, 3, .69)
  // Deepest depressions in the otherwise noisy water table. Camera-facing
  // pools keep the entire gamut of grazing-angle reflections in view.
  const hollows = [
    [-1.27, 2.22, .67, 1.42, .65], [.48, 3.9, 1, .97, .96],
    [-.12, 4.85, .91, 1.11, .73], [1.37, 3.47, .48, 1.34, .59],
    [-.63, 7, .86, 1.19, .77], [.87, 8.2, .62, 1.65, .55],
    [-1.33, 10.45, .6, 1.91, .74], [.26, 11.98, .95, 1.34, .84],
    [1.19, 14.92, .62, 1.03, .74], [-.6, 16.36, .83, .88, .86],
    [-1.25, 18.24, .61, 1.41, .87], [.7, 19.22, .94, .8, .9],
  ]
  let coverage = 0, wetArea = 0
  for (let y = 0; y < h; y++) {
    const v = 1 - (y + .5) / h, s = v * length
    // Consider the nearest periodic copy to avoid cutting off a pool at the
    // end of the tile. Only a few depressions affect a given scanline.
    const nearby = hollows
      .map(([x, y, a, b, r]) => [x, y + round((s - y) / length) * length, a, b, r])
      .filter(c => abs(c[1] - s) < 3.2 * c[3])
    for (let x = 0; x < w; x++) {
      const u = (x + .5) / w, i = x + y * w, lateral = (u - .5) * 4.16
      const dx = warp(u, v), a = u + .046 * dx, b = v + .006 * dx
      const grit = aggregate(u, v), grain = gauss(), p = mottling(a, b), q = oil(a, b)
      const X = lateral + .23 * dx + .05 * p
      let pool = 0
      for (const c of nearby) pool = max(pool, c[4] * exp(-sq((X - c[0]) / c[2]) - sq((s - c[1]) / c[3])))
      const edge = smooth(1.87, 2.085, abs(lateral) + .04 * dx)
      const tire = bell((abs(lateral + .07 * dx) - .8) / .31)
      const stain = track(u, v)
      const wear = tire * (.93 + .37 * stain)
      // Slightly sunken patched utility trench, one cross-cut and tarred edges.
      const jitter = .011 * fractureEdge(u, v) + .002 * grain
      const trench = abs(lateral + 1.418 + .043 * dx + jitter) - .248
      const cross = abs(s - 9.32 + lateral * .153 + jitter) - .358
      const edgeCut = min(trench, cross)
      const seam = smooth(.024, .002, abs(edgeCut))
      const patch = smooth(.01, -.02, edgeCut)
      const joint = cracks[i] * (1 - .65 * patch)
      const depth = .57 * low(a, b) + .29 * mid(a, b) + .144 * p + .023 * grain + .04 * grit
        + pool + .116 * wear + .101 * edge - .09 * patch + .13 * joint
      const puddle = smooth(.418, .557, depth)
      const wet = smooth(-.66, .48, depth + .09 * q)
      const dry = 1 - wet
      const rough = lerp(.165 + dry * .555 + .064 * grit + .045 * grain + .027 * stain
        - .032 * wear + .052 * patch + .08 * joint, .035 + .004 * p, puddle)
      const albedo = (1 + .094 * p + .097 * q + .072 * grit + .054 * grain + .062 * wear
        - .207 * patch - seam * .29 - .29 * edge) * (1 - joint * .83)
      // Non-colour packed mask. Alpha encodes (linear albedo multiplier - .1) / 1.8.
      rgb(map, i, puddle * 255, 255 * max(.025, rough), 255 * wet, 255 * (albedo - .1) / 1.8)
      coverage += puddle; wetArea += wet
    }
  }
  png('wetness', map)
  console.log('puddle fraction', (coverage / w / h).toFixed(3), 'mean wetness', (wetArea / w / h).toFixed(3))
}
// Streaks originate at the eave, old sills and weep holes. Several vertical
// scales keep runoff separate from capillary wetting at the foot of the wall.
function masonry(name) {
  const stucco = name === 'stucco', block = name === 'block'
  seed = stucco ? 6824 : block ? 34092 : 2495
  const w = stucco ? 896 : block ? 896 : 768
  const h = stucco ? 1280 : block ? 640 : 768
  const metres = stucco ? 6.4 : block ? 2.25 : 3.2
  const map = makeImage(w, h), gloss = makeImage(w, h)
  const heights = new Float32Array(w * h), cracks = new Float32Array(w * h)
  const irregular = field(8, 9, 5), clouds = field(4, 4, 6, .64)
  const runoff = field(32, 2, 4, .55), mineral = field(68, 3, 4, .63)
  const trickle = field(182, 4, 4, .63), stain = field(6, 3, 3, .63)
  const splash = field(14, 12, 5, .75), grit = field(94, 83, 3, .74)
  const pits = field(279, 241, 2, .69), age = field(7, 11, 6, .71)
  const base = stucco ? [219,211,197] : block ? [158,155,147] : [162,159,151]
  for (let j = 0; j < (block ? 13 : 6); j++) {
    const a = rand(), b = rand()
    fracture(cracks, w, h, w * a, h * b, (a + signed() * .28) * w,
      (b + signed() * .29) * h, .3 + .43 * rand(), 2, .7 + rand() * .3)
  }
  for (let y = 0; y < h; y++) {
    const v = 1 - y / h, height = v * metres
    for (let x = 0; x < w; x++) {
      const i = x + w * y, u = x / w
      const fine = grit(u, v), chip = pits(u, v), grain = gauss()
      const warp = irregular(u, v)
      const a = u + .007 * warp + .0008 * chip
      const mild = clouds(a, v), mottled = splash(a, v)
      const flow = runoff(a, v), sediment = mineral(a, v), drops = trickle(a, v)
      const humidity = stain(a, v), texture = age(u + .014 * warp, v)
      const decay = .73 * mottled + .53 * fine + .29 * grain
      // Roof runoff, metal oxides and small streaks in channels of old paint
      const streak = smooth(.13, .93, flow + .26 * sediment + .22 * humidity) *
        (.48 + .31 * drops + .24 * flow + .27 * sediment + .22 * decay)
      const rust = smooth(.75, 1.25, humidity + .27 * texture) *
        smooth(.18, .83, sediment + .28 * drops + .12 * chip)
      const bleed = smooth(.14, 1.1, drops + .45 * humidity + .31 * flow + .22 * fine)
      const chalk = smooth(.9, 1.4, texture + .34 * fine + .26 * chip) *
        smooth(-.6, .4, humidity - .42 * flow)
      const cavity = smooth(.75, 1.45, chip + .36 * fine + .24 * grain + .29 * texture)
      const pitting = saturate(cavity + .32 * smooth(-1.32, -2, grain))
      // Wind-driven rain darkens the porous base. Moss breaks through in islands.
      const baseHeight = height - (block ? .17 : .09) * mild - .064 * warp
      const damp = smooth(block ? .69 : .42, .03, baseHeight - .067 * decay)
      const growth = damp + .22 * texture + .16 * decay + .09 * chip
      const moss = smooth(.52, .98, growth) * (block ? 1 : stucco ? .29 : .13)
      const lichen = smooth(.48, .9, .6 * mottled - .5 * chip + .28 * grain)
      const crack = (1 - .18 * damp) * cracks[i]
      const weather = (stucco ? .7 : 1) * (
        mild * 13 + mottled * 9 + fine * 10 + chip * 7 + grain * 11 +
        14 * chalk - pitting * 55 - streak * 48 - bleed * 17 - crack * 99)
      const tone = weather - damp * (block ? 46 : stucco ? 26 : 15)
      const hue = 5.1 * mild + 4.1 * humidity - 3.7 * decay
      const green = 34 * lichen + 14 * decay + 9 * chip + 9 * grain
      const r = lerp(base[0] + tone + hue - rust * 31, 71 + green * .9, moss)
      const g = lerp(base[1] + tone - rust * 66, 78 + green, moss)
      const b = lerp(base[2] + tone - hue - rust * 92, 46 + green * .82, moss)
      const relief = .24 * (stucco ? .95 : .72) * chip + .081 * grain +
        .16 * fine + .20 * texture - .57 * pitting - .77 * crack +
        .26 * moss - .19 * streak + .10 * chalk
      heights[i] = relief
      rgb(map, i, r, g, b)
      const rough = 222 - 73 * damp - 48 * streak - 22 * flow + 24 * pitting +
        17 * moss + 7.5 * grain - 19 * rust - 5 * weather / 50
      rgb(gloss, i, rough, rough, rough)
    }
  }
  jpg(name, map)
  jpg(name + '-n', deriveNormals(map, heights, .71), 89)
  jpg(name + '-r', gloss, 75)
}

function timber() {
  seed = 29527
  const w = 896, h = 1536, map = makeImage(w, h), gloss = makeImage(w, h)
  const heights = new Float32Array(w * h)
  const twist = field(5, 5, 4, .55), saw = field(42, 7, 4, .52)
  const oxidation = field(31, 4, 4, .67), pores = field(361, 29, 3)
  const stria = field(241, 9, 4, .62), drying = field(11, 4, 5, .65)
  const warp = field(16, 10, 3), scratches = field(4, 160, 3)
  const knots = Array.from({length: 17}, () =>
    [rand(), rand(), 6 + rand() * 13, .82 + rand() * 1.1, signed() * .44])
  for (let y = 0; y < h; y++) {
    const v = y / h
    const close = knots.filter(k => min(abs(v - k[1]), 1 - abs(v - k[1])) < .14)
    for (let x = 0; x < w; x++) {
      const i = x + y * w, u = x / w
      const shift = twist(u, v), meander = warp(u, v)
      const surface = saw(u, v), grain = gauss()
      let turn = .012 * shift + .0036 * meander + .0012 * surface
      let core = 0, ridge = 0
      for (const [a,b,r,stretch,skew] of close) {
        const dx = (u - a - round(u - a)) * w / r
        if (abs(dx) > 5) continue
        const dy = (v - b - round(v - b)) * h / (r * stretch)
        const d = hypot(dx, dy + dx * skew) + .07 * meander + .04 * grain
        turn -= r / w * dx * 1.2 * bell(d * .58)
        core = max(core, smooth(1.13, .67, d) * (.88 + .12 * sin(d * 19)))
        ridge = max(ridge, smooth(2.9, .9, d) * (.5 + .5 * sin(14 * d)))
      }
      const a = u + turn
      const rings = a * 88 + surface * .8 + shift * 2 + meander
      const narrow = sin((rings + .03 * grain) * tau)
      const late = smooth(.05, 1, narrow) ** 2
      const fibers = stria(a, v), cut = pores(a, v), weather = oxidation(u, v)
      const age = drying(u, v), sawMark = scratches(u, v)
      const split = smooth(.74, 1.26, fibers - .26 * surface + .27 * weather)
      const feature = .6 * fibers + .4 * cut - .17 * grain
      const poresOpen = smooth(-.5, -1, feature)
      const stain = 1 - smooth(-1, -.09, weather + .47 * shift + .16 * grain)
      const patina = smooth(.15, .87, age + .35 * shift + .43 * feature)
      const value = 18 * shift + 13 * surface + 21 * feature - 18 * late +
        24 * weather - 63 * split - 31 * poresOpen + 7 * grain - 47 * core -
        22 * ridge - 20 * stain + 6 * sawMark
      const warmth = 9 * surface - 8 * fibers + 4 * late
      rgb(map, i, 176 + value + warmth - 15 * patina,
        144 + value + 8 * patina, 112 + value - warmth + 31 * patina)
      heights[i] = .28 * feature - .24 * late + .21 * weather + .16 * surface -
        .68 * split - .28 * poresOpen - .27 * core - .20 * ridge + .10 * sawMark
      const rough = 182 + 18 * shift + 26 * weather + 21 * grain + 15 * feature -
        48 * stain - 39 * late + 19 * patina + 52 * poresOpen
      rgb(gloss, i, rough, rough, rough)
    }
  }
  jpg('wood', map, 92)
  jpg('wood-n', deriveNormals(map, heights, .75), 91)
  jpg('wood-r', gloss, 78)
}

// The clear glaze on the ceramic tiles and the sheet metal both have a thin,
// faceted weathering layer. Re-use one set of maps with distinct PBR constants.
function glaze() {
  seed = 4321
  const w = 512, h = 512, map = makeImage(w), gloss = makeImage(w)
  const heights = new Float32Array(w * h)
  const bloom = field(7, 7, 6, .64), flake = field(99, 94, 3)
  const dust = field(36, 13, 4), erosion = field(24, 40, 4)
  for (let y = 0; y < h; y++) {
    const v = y / h
    for (let x = 0; x < w; x++) {
      const i = x + y * w, u = x / w
      const cloud = bloom(u, v), a = dust(u, v), b = flake(u, v)
      const grain = gauss(), patina = erosion(u, v)
      const oxide = smooth(.82, 1.34, cloud - .4 * patina + .23 * b)
      const pitted = smooth(.81, 1.23, b + .29 * grain + .30 * a)
      const value = 178 + 22 * cloud + 12 * a + 10 * b + 7 * grain - 48 * pitted
      rgb(map, i, value + 11 * oxide, value + 4 - 12 * oxide, value + 8 - 33 * oxide)
      heights[i] = .15 * patina + .09 * b + .15 * cloud - .41 * pitted + .038 * grain
      const rough = 164 + 48 * cloud + 27 * a - 19 * patina + 54 * pitted + 15 * grain
      rgb(gloss, i, rough, rough, rough)
    }
  }
  jpg('glaze', map)
  jpg('glaze-n', deriveNormals(map, heights, .75), 89)
  jpg('glaze-r', gloss, 77)
}

// Relief for the neighbourhood drain cover. Cherry blossom crest, lifting slots,
// rows of slip-resistant studs and the cast-in text 「おすい」.
function manhole() {
  seed = 20891
  const w = 512, h = 512, map = makeImage(w), gloss = makeImage(w)
  const cast = new Float32Array(w * h), heights = new Float32Array(w * h)
  const scale = field(34, 34, 4, .67), age = field(8, 9, 5, .71)
  const iron = field(132, 132, 3, .56), stain = field(3, 5, 4, .62)
  function path(points) {
    let [x, y] = points[0]
    for (const [a, b] of points.slice(1)) {
      const dx = a - x, dy = b - y
      for (let j = min(y,b) - 3; j <= max(y,b) + 3; j++) {
        for (let i = min(x,a) - 3; i <= max(x,a) + 3; i++) {
          const t = saturate(((i - x) * dx + (j - y) * dy) / (dx * dx + dy * dy))
          const coverage = smooth(2.2, .8, hypot(x + dx * t - i, y + dy * t - j))
          const index = i + 256 + w * (j + 413)
          cast[index] = max(cast[index], coverage)
        }
      }
      x = a; y = b
    }
  }
  path([[-44,-6],[-37,-6],[-30,-8]])
  path([[-37,-13],[-37,11],[-39,12],[-44,9],[-44,6],[-40,2],[-33,-1],[-25,-2],[-21,1],[-20,6],[-22,10],[-26,11],[-30,10]])
  path([[-26,-11],[-21,-8],[-19,-6]])
  path([[-13,-6],[13,-8]])
  path([[2,-14],[2,3],[0,5],[-3,5],[-5,3],[-5,0],[-3,-2],[0,-2],[2,0],[3,4],[2,8],[0,11],[-4,13]])
  path([[19,-11],[20,-1],[22,7],[25,10],[28,10],[31,4]])
  path([[37,-10],[41,-6],[43,-1],[45,6]])
  const chamfer = t => smooth(1.13, -.93, t)
  const strip = (r, center, width) => chamfer(abs(r - center) - width)
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const index = i + w * j, x = i + .5 - w / 2, y = j + .5 - h / 2
      const u = i / w, v = j / h, r = hypot(x, y), angle = Math.atan2(x,-y)
      const a = age(u, v), b = scale(u, v), c = iron(u, v), d = stain(u, v), grain = gauss()
      let raised = 0
      if (r < 70) {
        // Five petals, notched tips, circular centre and stamens.
        const theta = angle - round(angle * 5 / tau) * (tau / 5)
        const dx = abs(r * sin(theta)), dy = r * cos(theta)
        const petal = hypot(dx / 15.4, (dy - 35) / 27)
        const notch = smooth(2, -1, dy - 54 - dx * 1.5)
        const divider = chamfer(dx - 1.7) * smooth(42, 25, dy)
        raised = smooth(1.06, .91, petal) * notch * (1 - divider)
        raised = max(raised, strip(r, 5, 3), strip(r, 65, 2))
      } else if (r < 208) {
        // Staggered tread, tilted in alternate courses to shed water.
        const row = floor((r - 70) / 23), center = row * 23 + 81.5
        const repeat = round(tau * center / 26), period = tau / repeat
        const turn = angle + (row % 2) * period * .5
        const offset = (turn - round(turn / period) * period) * center
        const along = r - center, across = offset * (row % 2 ? 1 : -1)
        const lug = hypot(max(0, abs(.72 * across + .7 * along) - 5.5), abs(.7 * across - .72 * along))
        raised = chamfer(lug - 4.5)
        const slot = max(abs(abs(x) - 184) - 9, abs(y) - 21)
        if (slot < 8) raised = .88 * strip(slot, 4, 2.2)
        const sign = max(abs(x) - 54, abs(y - 157) - 19)
        if (sign < 7) raised = max(strip(sign, 1, 2.1), cast[index])
      } else {
        const bolts = abs(angle - round(angle * 56 / tau) * tau / 56) * r
        raised = max(strip(r, 208, 2.6), strip(r, 228, 2.5),
          chamfer(hypot(r - 218, bolts) - 5.3), strip(r, 244, 7.2))
      }
      const hole = chamfer(max(abs(abs(x) - 184) - 7, abs(y) - 19))
      const seam = strip(r, 234, 2.7) + smooth(249, 256, r)
      const rust = smooth(.35, 1.1, a + .31 * b + .4 * d - .68 * raised)
      const pit = smooth(.58, 1.4, c + .27 * b + .19 * grain)
      const level = raised - .77 * hole - .84 * seam
      const value = 39 + level * 64 + 11 * a + 7 * b + 9 * c + 9 * grain - 24 * pit
      rgb(map, index, value + 46 * rust, value + 2 + 14 * rust, value + 2 - 9 * rust)
      heights[index] = level * 2.1 + .12 * b + .083 * c + .047 * grain - .32 * pit
      const rough = 104 + 58 * rust + 28 * d + 24 * a + 16 * grain + 14 * c - 26 * raised
      rgb(gloss, index, rough, rough, rough)
    }
  }
  jpg('iron', map, 94)
  jpg('iron-n', deriveNormals(map, heights, .73, false), 94)
  jpg('iron-r', gloss, 83)
}

const builds = { asphalt, wetness, wood: timber, glaze, iron: manhole,
  stucco: () => masonry('stucco'), block: () => masonry('block'), concrete: () => masonry('concrete') }
const selected = process.argv.slice(2)
for (const name of selected.length ? selected : Object.keys(builds)) {
  console.time(name)
  builds[name]()
  console.timeEnd(name)
}
