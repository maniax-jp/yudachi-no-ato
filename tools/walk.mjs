// Walk test (npm test): checks the first-person walk against the geometry that is actually drawn.
//
//   node tools/walk.mjs [--gl mesa|swiftshader|native] [--out docs/shots/walk/w] [--shots 12] [--query "lighting=full"]
//                       [--limit 420] [--json file]
//
// The test does not trust the game's own collision data. It rasterises every solid triangle of the
// scene between ankle and head height into a 4 cm grid and measures how close the walker gets to it
// (leaves, grass and flowers count as soft: brushing through them is not a failure):
//   - a long walk from the start past the car to the far end and back to the near end
//   - pushing into the walls, gates, poles and props from many places and directions
//   - speed, eye height, head bob, frame-rate independence
//   - real keyboard, mouse and touch input
// --out saves a frame every few metres of the long walk (with head bob), for a visual check.
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { chooseBackend, underDisplay, openStreet } from './stage.mjs'

const args = process.argv.slice(2)
const opt = { gl: null, out: null, shots: 12, limit: 420, json: null, query: '' }
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i]
  if (a === '--gl') opt.gl = v()
  else if (a === '--out') opt.out = v()
  else if (a === '--shots') opt.shots = +v()
  else if (a === '--limit') opt.limit = +v()
  else if (a === '--json') opt.json = v()
  else if (a === '--query') opt.query = v()
  else throw Error('Unknown option ' + a)
}
Object.assign(opt, chooseBackend(opt.gl, 'fast'))
underDisplay(opt.gl)

const results = []
const check = (name, pass, detail) => {
  results.push({ name, pass: !!pass, detail })
  console.log((pass ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  —  ' + detail : ''))
}
const note = text => console.log('      ' + text)

// ---- runs in the page -------------------------------------------------------------------------
// Builds occupancy grids from the drawn geometry. Layers: 0 solid below eye level (0.12-1.30 m),
// 1 solid around eye level (1.30-1.75 m), 2 foliage and other see-through cut-outs (0.12-1.75 m).
function buildGrid() {
  const cell = .04, center = street.ctx.center
  const x0 = -5, x1 = 14, z0 = -67, z1 = 25
  const w = Math.ceil((x1 - x0) / cell), h = Math.ceil((z1 - z0) / cell)
  const layers = [new Uint8Array(w * h), new Uint8Array(w * h), new Uint8Array(w * h)]
  const owner = new Uint16Array(w * h), softOwner = new Uint16Array(w * h)
  const names = ['']
  const bands = [[.12, 1.3], [1.3, 1.75]]
  const scene = street.scene
  scene.updateMatrixWorld(true)
  const e = new Float64Array(16)
  const mark = (layer, id, ix, iz) => {
    if (ix < 0 || iz < 0 || ix >= w || iz >= h) return
    const k = iz * w + ix
    layers[layer][k] = 1
    if (layer < 2 ? !owner[k] : !softOwner[k]) (layer < 2 ? owner : softOwner)[k] = id
  }
  // Convex polygon (flat x,z pairs) → every cell it touches.
  const fill = (layer, id, poly) => {
    const n = poly.length / 2
    for (let i = 0; i < n; i++) {
      const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[(i + 1) % n * 2], bz = poly[(i + 1) % n * 2 + 1]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * .5)))
      for (let s = 0; s <= steps; s++) {
        const t = s / steps
        mark(layer, id, Math.floor((ax + (bx - ax) * t - x0) / cell), Math.floor((az + (bz - az) * t - z0) / cell))
      }
    }
    let minZ = Infinity, maxZ = -Infinity
    for (let i = 0; i < n; i++) { minZ = Math.min(minZ, poly[i * 2 + 1]); maxZ = Math.max(maxZ, poly[i * 2 + 1]) }
    for (let iz = Math.max(0, Math.floor((minZ - z0) / cell)); iz <= Math.min(h - 1, Math.floor((maxZ - z0) / cell)); iz++) {
      const zc = z0 + (iz + .5) * cell
      let lo = Infinity, hi = -Infinity
      for (let i = 0; i < n; i++) {
        const ax = poly[i * 2], az = poly[i * 2 + 1], bx = poly[(i + 1) % n * 2], bz = poly[(i + 1) % n * 2 + 1]
        if ((az > zc) === (bz > zc)) continue
        const x = ax + (zc - az) / (bz - az) * (bx - ax)
        lo = Math.min(lo, x); hi = Math.max(hi, x)
      }
      if (lo > hi) continue
      for (let ix = Math.floor((lo - x0) / cell); ix <= Math.floor((hi - x0) / cell); ix++) mark(layer, id, ix, iz)
    }
  }
  // Triangle clipped to a height band → polygon in plan.
  const clip = (points, y, keepAbove) => {
    const out = []
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length]
      const ina = keepAbove ? a[1] >= y : a[1] <= y, inb = keepAbove ? b[1] >= y : b[1] <= y
      if (ina) out.push(a)
      if (ina !== inb) { const t = (y - a[1]) / (b[1] - a[1]); out.push([a[0] + t * (b[0] - a[0]), y, a[2] + t * (b[2] - a[2])]) }
    }
    return out
  }
  let triangles = 0, used = 0, meshes = 0, instanced = 0
  const ghosts = [], plants = new Set()
  const p = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
  const visible = o => { for (; o; o = o.parent) if (!o.visible) return false; return true }
  scene.traverse(mesh => {
    if (!mesh.isMesh || !visible(mesh)) return
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    const position = mesh.geometry?.attributes?.position
    if (!position || !material) return
    // Light cards, glows, water films and the sky are not obstacles.
    if (material.isShaderMaterial || material.depthWrite === false || (material.transparent && material.opacity < .6)
      || material.blending === 2 || mesh.renderOrder >= 10000) { ghosts.push(mesh.name || material.name || material.type); return }
    const label = (mesh.name || material.name || material.map?.name || material.type) + (mesh.isInstancedMesh ? ' (instanced)' : '')
    // Cut-outs are foliage cards. Modelled leaves are recognised by the name of the mesh or material.
    const leafy = /foliage|leaf|leaves|grass|weed|flower|petal|moss|葉|草|花|苔|植え込み|生垣/i.test(mesh.name + ' ' + material.name)
    const soft = material.alphaTest > 0 || material.transparent || leafy
    if (leafy) plants.add(label)
    const id = names.length
    names.push(label)
    meshes++
    const index = mesh.geometry.index, count = index ? index.count : position.count
    const array = position.array, stride = position.isInterleavedBufferAttribute ? position.data.stride : 3
    const offset = position.isInterleavedBufferAttribute ? position.offset : 0
    const source = position.isInterleavedBufferAttribute ? position.data.array : array
    const copies = mesh.isInstancedMesh ? mesh.count : 1
    if (mesh.isInstancedMesh) instanced++
    const local = new mesh.matrixWorld.constructor()
    for (let c = 0; c < copies; c++) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(c, local); local.premultiply(mesh.matrixWorld) } else local.copy(mesh.matrixWorld)
      e.set(local.elements)
      for (let i = 0; i < count; i += 3) {
        triangles++
        let lo = Infinity, hi = -Infinity, minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
        for (let a = 0; a < 3; a++) {
          const v = (index ? index.array[i + a] : i + a) * stride + offset
          const x = source[v], y = source[v + 1], z = source[v + 2], q = p[a]
          q[0] = e[0] * x + e[4] * y + e[8] * z + e[12]
          q[1] = e[1] * x + e[5] * y + e[9] * z + e[13]
          q[2] = e[2] * x + e[6] * y + e[10] * z + e[14]
          lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1])
          minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minZ = Math.min(minZ, q[2]); maxZ = Math.max(maxZ, q[2])
        }
        if (hi < .12 || lo > 1.75 || maxX < x0 || minX > x1 || maxZ < z0 || minZ > z1) continue
        const mid = center(-(minZ + maxZ) / 2)
        if (minX > mid + 4 + (maxZ - minZ) || maxX < mid - 4 - (maxZ - minZ)) continue
        used++
        for (let b = 0; b < 2; b++) {
          if (hi < bands[b][0] || lo > bands[b][1]) continue
          const poly = clip(clip(p, bands[b][0], true), bands[b][1], false)
          if (poly.length < 2) continue
          const flat = []
          for (const q of poly) flat.push(q[0], q[2])
          fill(soft ? 2 : b, id, flat)
        }
      }
    }
  })
  const reach = Math.ceil(.6 / cell)
  // Distance from (x,z) to the nearest marked cell of a layer, up to 0.6 m, and what it belongs to.
  const near = (layer, x, z) => {
    const cx = Math.floor((x - x0) / cell), cz = Math.floor((z - z0) / cell), grid = layers[layer]
    let best = Infinity, who = 0
    for (let iz = Math.max(0, cz - reach); iz <= Math.min(h - 1, cz + reach); iz++) {
      for (let ix = Math.max(0, cx - reach); ix <= Math.min(w - 1, cx + reach); ix++) {
        if (!grid[iz * w + ix]) continue
        // distance to the cell's square, not its centre
        const dx = Math.max(0, Math.abs(x - (x0 + (ix + .5) * cell)) - cell / 2), dz = Math.max(0, Math.abs(z - (z0 + (iz + .5) * cell)) - cell / 2)
        const d = dx * dx + dz * dz
        if (d < best) { best = d; who = (layer < 2 ? owner : softOwner)[iz * w + ix] }
      }
    }
    return [Math.sqrt(best), names[who]]
  }
  window.grid = { near, cell, names, layers, w, h, x0, z0 }
  return { cells: w + 'x' + h, meshes, instanced, triangles, used, ghosts: [...new Set(ghosts)].slice(0, 12), plants: [...plants].slice(0, 12),
    solid: layers[0].reduce((a, b) => a + b, 0) + layers[1].reduce((a, b) => a + b, 0), soft: layers[2].reduce((a, b) => a + b, 0) }
}

// Pushes the walker into its surroundings from many places and directions, measuring clearances.
function probe() {
  const walk = street.walk, center = street.ctx.center, near = grid.near
  walk.setBob(false)
  const limits = walk.limits ?? { near: -18.6, far: 60.8 }
  const worst = { body: [Infinity], eye: [Infinity], soft: [Infinity] }
  const offenders = new Map()
  let samples = 0, stuck = 0, diagonal = 0, outside = 0, maxOff = 0, starts = 0, skipped = 0
  const stuckAt = []
  const sample = () => {
    const st = walk.state()
    samples++
    const low = near(0, st.x, st.z), eye = near(1, st.x, st.z), soft = near(2, st.x, st.z)
    const body = low[0] < eye[0] ? low : eye
    if (body[0] < worst.body[0]) worst.body = [body[0], body[1], st.x - center(st.s), st.s]
    if (eye[0] < worst.eye[0]) worst.eye = [eye[0], eye[1], st.x - center(st.s), st.s]
    if (soft[0] < worst.soft[0]) worst.soft = [soft[0], soft[1], st.x - center(st.s), st.s]
    if (body[0] < .1) {
      const key = body[1] + ' @ s=' + Math.round(st.s)
      const seen = offenders.get(key)
      if (!seen || body[0] < seen[0]) offenders.set(key, [body[0], st.x - center(st.s), st.s])
    }
    const off = Math.abs(st.x - center(st.s))
    maxOff = Math.max(maxOff, off)
    if (st.s < limits.near - .01 || st.s > limits.far + .01) outside++
    return st
  }
  for (let s = limits.near + .4; s <= limits.far - .4; s += 1.3) {
    for (const lateral of [-1.2, 0, 1.2]) {
      // Start only where the drawn geometry leaves room to stand (not inside the car, for example).
      const sx = center(s) + lateral
      if (Math.min(near(0, sx, -s)[0], near(1, sx, -s)[0]) < .3) { skipped++; continue }
      starts++
      for (let heading = 0; heading < 8; heading++) {
        const yaw = heading * Math.PI / 4 + .11
        walk.reset({ x: sx, s, yaw, pitch: 0 })
        const from = walk.state()
        for (let t = 0; t < 60; t++) { walk.advance(.05, { forward: 1, side: 0, run: true }); sample() }
        const to = walk.state()
        if (heading % 2) {
          diagonal++
          const moved = Math.hypot(to.x - from.x, to.z - from.z)
          if (moved < .9) { stuck++; if (stuckAt.length < 12) stuckAt.push([+s.toFixed(1), lateral, heading * 45, +moved.toFixed(2)]) }
        }
      }
    }
  }
  walk.reset()
  return { samples, starts, skipped, worst, outside, maxOff, diagonal, stuck, stuckAt, limits,
    offenders: [...offenders].sort((a, b) => a[1][0] - b[1][0]).slice(0, 14).map(([k, v]) => [k, +v[0].toFixed(3), +v[1].toFixed(2), +v[2].toFixed(1)]) }
}

// Walks along the street steering towards a lookahead point, like a person would.
// Returns the track; `lane` is the lateral offset (m from the centre line) to hold at station s.
function longWalk({ shots }) {
  const walk = street.walk, center = street.ctx.center, near = grid.near
  const limits = walk.limits ?? { near: -18.6, far: 60.8 }
  walk.setBob(true)
  walk.reset()
  // Choose the side of the car with more room, from the measured geometry.
  const free = lateral => { let d = Infinity; for (let s = 20; s <= 33; s += .25) d = Math.min(d, near(0, center(s) + lateral, -s)[0], near(1, center(s) + lateral, -s)[0]); return d }
  let pass = 0, room = -1
  for (let lateral = -1.9; lateral <= 1.9; lateral += .1) { const d = free(lateral); if (d > room) { room = d; pass = lateral } }
  const lane = s => (s > 16 && s < 36 ? pass * Math.min(1, (s - 16) / 4, (36 - s) / 4) : 0)
  const track = [], frames = []
  let time = 0, minBody = Infinity, minEye = Infinity, where = null
  const leg = (target, direction) => {
    const start = time
    for (;;) {
      const st = walk.state()
      if (direction > 0 ? st.s >= target : st.s <= target) return true
      if (time - start > 200) return false
      const ahead = st.s + direction * 2.2
      const tx = center(ahead) + lane(ahead), tz = -ahead
      walk.look(Math.atan2(-(tx - st.x), -(tz - st.z)), 0)
      const now = walk.advance(.1, { forward: 1, side: 0, run: false })
      time += .1
      const low = near(0, now.x, now.z), eye = near(1, now.x, now.z)
      const body = Math.min(low[0], eye[0])
      if (body < minBody) { minBody = body; where = [low[0] < eye[0] ? low[1] : eye[1], +now.s.toFixed(1)] }
      minEye = Math.min(minEye, eye[0])
      track.push([+time.toFixed(1), +now.s.toFixed(2), +(now.x - center(now.s)).toFixed(2), +now.speed.toFixed(2)])
    }
  }
  const out = leg(limits.far - .3, 1), outTime = time, farthest = walk.state().s
  const back = leg(limits.near + .3, -1), nearest = walk.state().s
  return { out, back, outTime, backTime: time - outTime, farthest, nearest, pass, room, minBody, minEye, where, limits,
    samples: track.length, track: track.filter((_, i) => i % 20 === 0) }
}

// Speed, eye height, bob and frame-rate independence. No rendering.
function gait() {
  const walk = street.walk, camera = street.camera, center = street.ctx.center
  const free = { x: center(6), s: 6, yaw: Math.atan2(-(center(9) - center(6)), 3), pitch: 0 }
  const run = (seconds, inputs, hz) => { walk.reset(free); const a = walk.state(); for (let i = 0; i < Math.round(seconds * hz); i++) walk.advance(1 / hz, inputs); const b = walk.state(); return Math.hypot(b.x - a.x, b.z - a.z) }
  walk.setBob(false)
  const steady = (inputs) => { walk.reset(free); walk.advance(1, inputs); const a = walk.state(); walk.advance(2, inputs); const b = walk.state(); return Math.hypot(b.x - a.x, b.z - a.z) / 2 }
  const walkSpeed = steady({ forward: 1, side: 0, run: false }), runSpeed = steady({ forward: 1, side: 0, run: true })
  const strafe = steady({ forward: 0, side: 1, run: false }), diagonalSpeed = steady({ forward: 1, side: 1, run: false })
  const backwards = steady({ forward: -1, side: 0, run: false })
  const d30 = run(3, { forward: 1 }, 30), d60 = run(3, { forward: 1 }, 60), d144 = run(3, { forward: 1 }, 144), d17 = run(3, { forward: 1 }, 17)
  walk.reset(free)
  const stillY = camera.position.y
  // stopping distance
  walk.reset(free); walk.advance(2, { forward: 1 }); const a = walk.state(); walk.advance(1.5, { forward: 0, side: 0 }); const b = walk.state()
  const stop = Math.hypot(b.x - a.x, b.z - a.z), restSpeed = b.speed
  // head bob while walking
  walk.setBob(true); walk.reset(free); walk.advance(1, { forward: 1 })
  const ys = [], rolls = [], xs = []
  for (let i = 0; i < 240; i++) { const st = walk.advance(1 / 60, { forward: 1 }); ys.push(camera.position.y); rolls.push(camera.rotation.z); xs.push(Math.hypot(camera.position.x - st.x, camera.position.z - st.z)) }
  const mean = ys.reduce((p, q) => p + q, 0) / ys.length
  let crossings = 0
  for (let i = 1; i < ys.length; i++) if ((ys[i - 1] < mean) !== (ys[i] < mean)) crossings++
  const bob = { vertical: (Math.max(...ys) - Math.min(...ys)) / 2, stepsPerSecond: crossings / 2 / 4, roll: Math.max(...rolls.map(Math.abs)), sway: Math.max(...xs), mean }
  // idle motion
  walk.reset(free)
  const idle = []
  for (let i = 0; i < 360; i++) { walk.advance(1 / 60, { forward: 0, side: 0 }); idle.push(camera.position.y) }
  const idleRange = Math.max(...idle) - Math.min(...idle)
  // bob off
  walk.setBob(false); walk.reset(free)
  const flat = []
  for (let i = 0; i < 120; i++) { walk.advance(1 / 60, { forward: 1 }); flat.push(camera.position.y) }
  const offRange = Math.max(...flat) - Math.min(...flat)
  walk.setBob(true); walk.reset()
  return { walkSpeed, runSpeed, strafe, diagonalSpeed, backwards, d30, d60, d144, d17, stillY, stop, restSpeed, bob, idleRange, offRange, fov: camera.fov }
}
// ------------------------------------------------------------------------------------------------

let failed = false, stage
try {
  stage = await openStreet({ gl: opt.gl, quality: 'fast', width: 960, height: 540, touch: true, quiet: true, limit: opt.limit, query: opt.query })
  const { page } = stage
  console.log('loaded in', stage.seconds.toFixed(1) + 's |', opt.gl, '|', stage.renderer)

  const api = await page.evaluate(() => ({ walk: !!street.walk, methods: street.walk ? Object.keys(street.walk) : [] }))
  const needed = ['reset', 'advance', 'look', 'state', 'setBob']
  check('歩行の入口 street.walk がある', api.walk && needed.every(m => api.methods.includes(m)), api.methods.join(', '))
  if (!api.walk) throw Error('street.walk is missing: nothing else can be tested')

  stage.phase('building the occupancy grid')
  const grid = await page.evaluate(buildGrid)
  note(`実描画ジオメトリの占有格子 ${grid.cells}（4 cm）: メッシュ ${grid.meshes}（うちインスタンス ${grid.instanced}）, 三角形 ${grid.triangles} 中 ${grid.used} を使用, 固体セル ${grid.solid}, 葉などのセル ${grid.soft}`)
  if (grid.ghosts.length) note('障害物として数えなかった描画物: ' + grid.ghosts.join(', '))
  if (grid.plants.length) note('葉として扱った描画物（触れても失敗にしない）: ' + grid.plants.join(', '))

  stage.phase('measuring speed and head bob')
  const g = await page.evaluate(gait)
  const f = (v, d = 2) => v.toFixed(d)
  check('目の高さ 1.5〜1.6 m', g.stillY >= 1.5 && g.stillY <= 1.6, f(g.stillY, 3) + ' m')
  check('歩く速さ 1.3〜1.4 m/s', g.walkSpeed >= 1.3 && g.walkSpeed <= 1.4, f(g.walkSpeed) + ' m/s')
  check('小走り 2.5〜3 m/s', g.runSpeed >= 2.5 && g.runSpeed <= 3, f(g.runSpeed) + ' m/s')
  check('斜め・横・後ろ歩きが前進より速くならない', g.diagonalSpeed <= g.walkSpeed * 1.02 && g.strafe <= g.walkSpeed * 1.02 && g.backwards <= g.walkSpeed * 1.02,
    `斜め ${f(g.diagonalSpeed)}, 横 ${f(g.strafe)}, 後ろ ${f(g.backwards)} m/s`)
  const spread = Math.max(g.d17, g.d30, g.d60, g.d144) - Math.min(g.d17, g.d30, g.d60, g.d144)
  check('フレームレートに依存しない（3 秒の歩行距離）', spread < .03, `17 Hz ${f(g.d17, 3)}, 30 Hz ${f(g.d30, 3)}, 60 Hz ${f(g.d60, 3)}, 144 Hz ${f(g.d144, 3)} m`)
  check('加減速が滑らか（止まるまでに少し進み、完全に止まる）', g.stop > .03 && g.stop < .6 && g.restSpeed < .02, `停止距離 ${f(g.stop)} m, 1.5 秒後の速さ ${f(g.restSpeed, 3)} m/s`)
  check('ヘッドボブ：上下 0.5〜3 cm', g.bob.vertical >= .005 && g.bob.vertical <= .03, `±${f(g.bob.vertical * 100, 1)} cm, 左右 ${f(g.bob.sway * 100, 1)} cm, 傾き ${f(g.bob.roll * 57.3, 2)}°`)
  check('ヘッドボブ：歩調 1.5〜2.2 歩/秒', g.bob.stepsPerSecond >= 1.5 && g.bob.stepsPerSecond <= 2.2, f(g.bob.stepsPerSecond) + ' 歩/秒')
  check('立ち止まっても呼吸程度に揺れる（0.5〜8 mm）', g.idleRange >= .0005 && g.idleRange <= .008, f(g.idleRange * 1000, 1) + ' mm')
  check('揺れを切ると高さが一定', g.offRange < 1e-6, f(g.offRange * 1000, 3) + ' mm')

  stage.phase('walking the whole street')
  const trip = await page.evaluate(longWalk, { shots: opt.shots })
  check('開始位置から車の横を抜けて奥の端まで歩ける', trip.out, `奥 s=${f(trip.farthest, 1)} まで ${f(trip.outTime, 0)} 秒, 車の横は中心から ${f(trip.pass, 1)} m の筋（余裕 ${f(trip.room)} m）`)
  check('振り返って手前の端まで戻れる', trip.back, `手前 s=${f(trip.nearest, 1)} まで ${f(trip.backTime, 0)} 秒`)
  const ideal = (trip.limits.far - .3 - 0 + (trip.limits.far - trip.limits.near - .6)) / 1.36
  check('往復で引っかからない（所要時間が理想の 1.2 倍以内）', trip.out && trip.back && trip.outTime + trip.backTime < ideal * 1.2, `${f(trip.outTime + trip.backTime, 0)} 秒 / 理想 ${f(ideal, 0)} 秒`)
  check('往復中、体が物に 10 cm 以内まで近づかない', trip.minBody >= .1, `最小 ${f(trip.minBody * 100, 0)} cm（${trip.where?.[0]} @ s=${trip.where?.[1]}）`)

  stage.phase('pushing into the surroundings')
  const push = await page.evaluate(probe)
  note(`押し当て試験: ${push.samples} 点（道のり ${push.limits.near}〜${push.limits.far} m を 1.3 m ごと × 3 列、開始 ${push.starts} か所（物の中になる ${push.skipped} か所は除外）× 8 方向 × 小走り 3 秒）`)
  check('目の高さの物に 10 cm 以内まで近づかない（ニアクリップで壁の中が見えない）', push.worst.eye[0] >= .1,
    `最小 ${f(push.worst.eye[0] * 100, 0)} cm（${push.worst.eye[1]} @ 中心から ${f(push.worst.eye[2] ?? 0)} m, s=${f(push.worst.eye[3] ?? 0, 1)}）`)
  check('体が固い物に 10 cm 以内まで近づかない（通り抜けない）', push.worst.body[0] >= .1,
    `最小 ${f(push.worst.body[0] * 100, 0)} cm（${push.worst.body[1]} @ 中心から ${f(push.worst.body[2] ?? 0)} m, s=${f(push.worst.body[3] ?? 0, 1)}）`)
  for (const [what, d, x, s] of push.offenders) note(`近すぎ ${Math.round(d * 100)} cm: ${what}（中心から ${x} m, s=${s}）`)
  note(`葉・植え込みへの最小距離 ${f(push.worst.soft[0] * 100, 0)} cm（${push.worst.soft[1]} @ s=${f(push.worst.soft[3] ?? 0, 1)}）※葉は通り抜けても失敗にしない`)
  check('歩ける範囲の外へ出ない', push.outside === 0 && push.maxOff < 2.46, `中心線から最大 ${f(push.maxOff)} m（塀の面は 2.46 m）, 範囲外 ${push.outside} 点`)
  check('壁に斜めに当たっても沿って滑る（止まり込みが 12% 未満）', push.stuck / push.diagonal < .12, `${push.stuck} / ${push.diagonal} 回で 0.9 m 未満しか進めず`)
  if (push.stuckAt.length) note('止まり込みの例 [s, 列, 向き°, 進んだ m]: ' + JSON.stringify(push.stuckAt))

  // ---- real input ----
  stage.phase('testing real input')
  const state = () => page.evaluate(() => street.walk.state())
  const step = (seconds, hz = 60) => page.evaluate(({ seconds, hz }) => { const go = street.walk.step ?? street.walk.advance; let st; for (let i = 0; i < Math.round(seconds * hz); i++) st = go(1 / hz); return st }, { seconds, hz })
  await page.evaluate(() => { street.walk.setBob(false); street.walk.reset() })
  await page.locator('#view').focus()
  const a = await state()
  await page.keyboard.down('KeyW'); await step(2); await page.keyboard.up('KeyW')
  const b = await state()
  const forward = Math.hypot(b.x - a.x, b.z - a.z)
  check('W キーで前へ歩く', forward > 2 && b.s > a.s, `2 秒で ${f(forward)} m`)
  await step(1)
  await page.keyboard.down('ArrowDown'); await step(1); await page.keyboard.up('ArrowDown')
  const c = await state()
  check('↓ キーで後ろへ下がる', c.s < b.s - .5, `1 秒で ${f(b.s - c.s)} m`)
  await step(1)
  const d0 = await state()
  await page.keyboard.down('KeyD'); await step(1); await page.keyboard.up('KeyD'); await step(1)
  const d1 = await state()
  check('D キーで右へ動く', d1.x - d0.x > .5, `1 秒で x ${f(d1.x - d0.x)} m`)
  await page.evaluate(() => street.walk.reset())
  await page.keyboard.down('ShiftLeft'); await page.keyboard.down('KeyW'); await step(2); await page.keyboard.up('KeyW'); await page.keyboard.up('ShiftLeft')
  const r = await state()
  check('Shift で小走りになる', r.s - a.s > forward * 1.5, `2 秒で ${f(r.s - a.s)} m`)
  await step(1)
  // a long pause between frames must not turn into a jump
  await page.evaluate(() => street.walk.reset())
  await page.keyboard.down('KeyW')
  const j0 = await state()
  const j1 = await page.evaluate(() => (street.walk.step ?? street.walk.advance)(5))
  await page.keyboard.up('KeyW')
  const hasStep = await page.evaluate(() => !!street.walk.step)
  check('5 秒止まったフレームのあとに位置が飛ばない', hasStep && Math.hypot(j1.x - j0.x, j1.z - j0.z) < .4, hasStep ? `${f(Math.hypot(j1.x - j0.x, j1.z - j0.z))} m` : 'street.walk.step が無い（実ループと同じ入口で試せない）')
  // losing focus releases the keys
  await page.evaluate(() => street.walk.reset())
  await page.keyboard.down('KeyW'); await step(.5)
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  const k0 = await state(); await step(1.5); const k1 = await state()
  await page.keyboard.up('KeyW')
  check('フォーカスを失うと歩きが止まる', Math.hypot(k1.x - k0.x, k1.z - k0.z) < .05, `${f(Math.hypot(k1.x - k0.x, k1.z - k0.z))} m`)
  // H toggles the help
  const help0 = await page.evaluate(() => document.querySelector('#help').hidden)
  await page.keyboard.press('KeyH')
  const help1 = await page.evaluate(() => document.querySelector('#help').hidden)
  await page.keyboard.press('KeyH')
  check('H キーで操作案内が出る', help0 !== help1, `hidden: ${help0} → ${help1}`)
  // mouse drag looks around
  await page.evaluate(() => street.walk.reset())
  const m0 = await state()
  await page.mouse.move(480, 270); await page.mouse.down(); await page.mouse.move(600, 230, { steps: 6 }); await page.mouse.up()
  const m1 = await state()
  check('ドラッグで見回せる（右へ引くと右を向き、上へ引くと上を向く）', m1.yaw < m0.yaw - .05 && m1.pitch > m0.pitch + .02, `yaw ${f(m0.yaw)} → ${f(m1.yaw)}, pitch ${f(m0.pitch)} → ${f(m1.pitch)}`)
  // touch: left half is the stick, right half looks
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points })
  await page.evaluate(() => street.walk.reset())
  const t0 = await state()
  await touch('touchStart', [{ x: 200, y: 400, id: 1 }])
  await touch('touchMove', [{ x: 200, y: 330, id: 1 }])
  await page.evaluate(() => new Promise(done => setTimeout(done, 120)))
  const stickShown = await page.evaluate(() => !document.querySelector('#stick').hidden)
  await step(2)
  const t1 = await state()
  // Touch events reach the page a moment after the call returns.
  const settle = () => page.evaluate(() => new Promise(done => setTimeout(done, 120)))
  await touch('touchStart', [{ x: 200, y: 330, id: 1 }, { x: 700, y: 300, id: 2 }]); await settle()
  await touch('touchMove', [{ x: 200, y: 330, id: 1 }, { x: 780, y: 300, id: 2 }]); await settle()
  const t2 = await state()
  await touch('touchEnd', []); await settle()
  await step(1)
  const t3 = await state(); await step(1); const t4 = await state()
  check('タッチ：左側のスティックで歩く', stickShown && t1.s - t0.s > 1.5, `スティック表示 ${stickShown}, 2 秒で ${f(t1.s - t0.s)} m`)
  check('タッチ：右側で見回す（右へ引くと右を向く）', t2.yaw < t1.yaw - .05, `yaw ${f(t1.yaw)} → ${f(t2.yaw)}`)
  check('タッチ：指を離すと止まる', Math.hypot(t4.x - t3.x, t4.z - t3.z) < .02, `${f(Math.hypot(t4.x - t3.x, t4.z - t3.z), 3)} m`)

  // ---- pictures along the walk ----
  if (opt.out) {
    await mkdir(dirname(opt.out), { recursive: true })
    const span = trip.limits.far - .5
    for (let i = 0; i < opt.shots; i++) {
      stage.phase('rendering walk frame ' + i)
      const data = await page.evaluate(({ i, shots, span, pass }) => {
        const walk = street.walk, center = street.ctx.center
        walk.setBob(true)
        const s0 = span * i / shots
        const lane = s => (s > 16 && s < 36 ? pass * Math.min(1, (s - 16) / 4, (36 - s) / 4) : 0)
        walk.reset({ x: center(s0) + lane(s0), s: s0, yaw: 0, pitch: 0 })
        for (let k = 0; k < 9; k++) {
          const st = walk.state(), ahead = st.s + 2.2
          walk.look(Math.atan2(-(center(ahead) + lane(ahead) - st.x), ahead - st.s), .02)
          walk.advance(1 / 12, { forward: 1 })
          street.frame(k ? 1 / 12 : 4)
        }
        return document.querySelector('canvas').toDataURL('image/png')
      }, { i, shots: opt.shots, span, pass: trip.pass })
      const file = `${opt.out}-${String(i).padStart(2, '0')}.png`
      await writeFile(file, Buffer.from(data.split(',')[1], 'base64'))
      console.log('captured', file)
    }
  }
  if (stage.errors.length) check('ページでエラーが出ない', false, stage.errors.slice(0, 3).join(' | '))
  if (opt.json) await writeFile(opt.json, JSON.stringify({ results, grid, gait: g, trip, push }, null, 1))
  failed = results.some(r => !r.pass)
  console.log(`\n${results.filter(r => r.pass).length} / ${results.length} 項目が合格`)
} catch (error) {
  failed = true
  console.error(String(error.stack || error).slice(0, 3000))
} finally {
  await stage?.close()
}
process.exit(failed ? 1 : 0)
