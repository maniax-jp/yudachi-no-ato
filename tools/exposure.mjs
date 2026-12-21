// Auto exposure test: stands in the street, turns from a dark view to a bright window and back,
// and prints the picture brightness (average luma, 0-100) for every frame.
//
//   node tools/exposure.mjs [--gl mesa|swiftshader|native] [--query "lighting=full"] [--limit 420]
//
// The camera is the walking camera with head bob off; nothing moves except the turn, so every
// change of brightness after the turn is the exposure adapting.
import { chooseBackend, underDisplay, openStreet } from './stage.mjs'

const args = process.argv.slice(2)
const opt = { gl: null, query: 'lighting=full', limit: 420 }
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i]
  if (a === '--gl') opt.gl = v()
  else if (a === '--query') opt.query = v()
  else if (a === '--limit') opt.limit = +v()
  else throw Error('Unknown option ' + a)
}
Object.assign(opt, chooseBackend(opt.gl, 'full'))
underDisplay(opt.gl)

let failed = false, stage
try {
  stage = await openStreet({ gl: opt.gl, quality: 'full', width: 480, height: 270, quiet: true, limit: opt.limit, query: opt.query })
  const out = await stage.page.evaluate(() => {
    const walk = street.walk, center = street.ctx.center, c = street.renderer.getContext()
    walk.setBob(false)
    const buffer = new Uint8Array(480 * 270 * 4)
    const luma = () => {
      c.bindFramebuffer(c.FRAMEBUFFER, null)
      c.readPixels(0, 0, 480, 270, c.RGBA, c.UNSIGNED_BYTE, buffer)
      let sum = 0
      for (let i = 0; i < buffer.length; i += 16) sum += .2126 * buffer[i] + .7152 * buffer[i + 1] + .0722 * buffer[i + 2]
      return +(sum / (buffer.length / 16) / 2.55).toFixed(1)
    }
    const run = (frames, dt = 1 / 30) => {
      const list = []
      for (let i = 0; i < frames; i++) { walk.advance(dt, { forward: 0, side: 0 }); street.frame(dt); list.push(luma()) }
      return list
    }
    const settle = () => { street.frame(8); return run(3).at(-1) }
    // s = 7 m, half a metre right of the centre line: the right side is a dark fence, the left a lit window.
    walk.reset({ x: center(7) + .5, s: 7, yaw: -1.45, pitch: -.35 })
    street.frame(8); run(20)
    const dark = run(4).at(-1)
    walk.look(1.35, .05)
    const toBright = run(60), bright = settle()
    walk.look(-1.45, -.35)
    const toDark = run(60), darkAgain = settle()
    return { dark, toBright, bright, toDark, darkAgain }
  })
  const percent = (from, to) => ((to / from - 1) * 100).toFixed(0) + '%'
  console.log('暗い向き（落ち着いた状態）:', out.dark)
  console.log('明るい窓へ振り向いた後、1/30 秒ごと:', out.toBright.join(' '))
  console.log('明るい向き（落ち着いた状態）:', out.bright)
  console.log('暗い向きへ戻した後、1/30 秒ごと:', out.toDark.join(' '))
  console.log('暗い向き（落ち着いた状態）:', out.darkAgain)
  console.log(`補正幅: 明るい向きで ${percent(out.toBright[0], out.bright)}、暗い向きで ${percent(out.toDark[0], out.darkAgain)}（振り向いた直後 → 落ち着いた後）`)
  const half = (list, end) => { const start = list[0], at = list.findIndex(v => Math.abs(v - start) >= Math.abs(end - start) / 2); return at < 0 ? '—' : ((at + 1) / 30).toFixed(2) + ' 秒' }
  console.log(`半分まで順応する時間: 明るい向き ${half(out.toBright, out.bright)}、暗い向き ${half(out.toDark, out.darkAgain)}`)
  if (stage.errors.length) failed = true
} catch (error) {
  failed = true
  console.error(String(error.stack || error).slice(0, 3000))
} finally {
  await stage?.close()
}
process.exit(failed ? 1 : 0)
