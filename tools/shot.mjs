// Headless capture of the street for look development and review.
//
//   node tools/shot.mjs --out /path/prefix [options]
//
//   --pose  "[label=]x,y,s,yaw,pitch[,fov]"   camera relative to the street centre line (repeatable)
//   --world "[label=]x,y,z,yaw,pitch[,fov]"   camera in raw world coordinates (repeatable)
//   --gl mesa|swiftshader|native   software GL through Mesa llvmpipe (default when xvfb-run exists),
//                                  Chrome's SwiftShader, or whatever the machine's own GPU gives
//   --quality full|fast            full = the page as a visitor gets it (default), fast = with ?fast
//   --width 1280  --aspect 1.7778  --wait 0 (seconds of animation before the capture)
//   --frames 9                     frames rendered per view: the first settles the exposure, the rest
//                                  let the temporal anti-aliasing converge (use 1 for a raw single frame)
//   --query "key=value&flag"       extra query string for the page
//   --limit 420                    give up after this many seconds (the browser is killed, exit code 3)
//   --eval "js"                    run in the page once after loading, the result is printed
//
// A --pose is x metres to the right of the centre line, y eye height, s metres
// along the street (the walk starts near s=0, the car is parked near s=26, the
// street runs from s=-22 to s=64). Yaw and pitch are radians: yaw 0 looks down
// the street towards larger s, positive yaw turns left, positive pitch looks up.
// With one pose the file is <out>.png, otherwise <out>-<label or index>.png.
//
// Only one capture runs at a time (see tools/stage.mjs).
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { chooseBackend, underDisplay, openStreet } from './stage.mjs'

const args = process.argv.slice(2)
const opt = { out: null, width: 1280, aspect: 16 / 9, quality: null, gl: null,
  query: '', wait: 0, frames: 9, limit: 420, poses: [], evals: [] }
function pose(kind, text) {
  const cut = text.indexOf('=')
  const label = cut > 0 ? text.slice(0, cut) : null
  return { kind, label, v: (cut > 0 ? text.slice(cut + 1) : text).split(',').map(Number) }
}
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i]
  if (a === '--out') opt.out = v()
  else if (a === '--width') opt.width = +v()
  else if (a === '--aspect') opt.aspect = +v()
  else if (a === '--quality') opt.quality = v()
  else if (a === '--gl') opt.gl = v()
  else if (a === '--query') opt.query = v()
  else if (a === '--wait') opt.wait = +v()
  else if (a === '--frames') opt.frames = +v()
  else if (a === '--limit') opt.limit = +v()
  else if (a === '--pose') opt.poses.push(pose('street', v()))
  else if (a === '--world') opt.poses.push(pose('world', v()))
  else if (a === '--eval') opt.evals.push(v())
  else throw Error('Unknown option ' + a)
}
if (!opt.out) throw Error('--out /path/prefix is required')
Object.assign(opt, chooseBackend(opt.gl, opt.quality))
underDisplay(opt.gl)
await mkdir(dirname(opt.out), { recursive: true })

let failed = false, stage
try {
  stage = await openStreet({ gl: opt.gl, quality: opt.quality, width: opt.width, height: Math.round(opt.width / opt.aspect), query: opt.query, limit: opt.limit })
  const { page } = stage
  console.log('loaded in', stage.seconds.toFixed(1) + 's', '|', opt.gl, opt.quality, '|', stage.renderer)
  console.log(JSON.stringify(await page.evaluate(() => street.stats())))
  for (const code of opt.evals) console.log('eval →', JSON.stringify(await page.evaluate(code)))
  const poses = opt.poses.length ? opt.poses : [{ kind: 'default', label: null, v: [] }]
  for (const [i, p] of poses.entries()) {
    const t = Date.now()
    stage.phase('rendering view ' + (p.label ?? i))
    const data = await page.evaluate(({ p, frames, wait }) => {
      street.pose(p.kind, p.v)
      // The first frame takes a long time step so that the exposure settles on the new view.
      for (let k = 0; k < frames; k++) street.frame(k ? 1 / 30 : 6)
      for (let t = 0; t < wait; t += 1 / 30) street.frame(1 / 30)
      return document.querySelector('canvas').toDataURL('image/png')
    }, { p, frames: opt.frames, wait: opt.wait })
    const file = opt.out + (poses.length > 1 ? '-' + (p.label ?? i) : '') + '.png'
    await writeFile(file, Buffer.from(data.split(',')[1], 'base64'))
    console.log('captured', file, ((Date.now() - t) / 1000).toFixed(1) + 's')
  }
  if (stage.errors.length) failed = true
} catch (error) {
  failed = true
  console.error(String(error.stack || error).slice(0, 3000))
} finally {
  await stage?.close()
}
process.exit(failed ? 1 : 0)
