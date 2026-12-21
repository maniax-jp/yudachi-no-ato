// Visitor check: opens the page exactly as a visitor gets it (no ?test) and checks that the real
// animation loop starts, the on-screen guide works (shown at first, hidden once the visitor walks,
// toggled by H and the "?" button), and holding W moves the view, also right after using the button.
//
//   node tools/visit.mjs [--gl mesa|swiftshader|native] [--out docs/shots/visit/v] [--walk 20]
//                        [--query "quality=low"] [--limit 600]
//
// Nothing is exposed to scripts on this path, so movement is judged from screenshots, reduced to
// 96x54 so that grain, temporal jitter and resolution changes do not count: the picture has to
// change several times more while W is held than while standing still.
// With a software renderer the loop runs at about one frame a second and each frame advances the
// walk by at most 0.1 s, so `--walk` seconds of holding W cover only a metre or two here.
import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { PNG } from 'pngjs'
import { chooseBackend, underDisplay, openStreet } from './stage.mjs'

const args = process.argv.slice(2)
const opt = { gl: null, out: null, walk: 20, query: '', limit: 600 }
for (let i = 0; i < args.length; i++) {
  const a = args[i], v = () => args[++i]
  if (a === '--gl') opt.gl = v()
  else if (a === '--out') opt.out = v()
  else if (a === '--walk') opt.walk = +v()
  else if (a === '--query') opt.query = v()
  else if (a === '--limit') opt.limit = +v()
  else throw Error('Unknown option ' + a)
}
Object.assign(opt, chooseBackend(opt.gl, 'full'))
underDisplay(opt.gl)

const results = []
const check = (name, pass, detail = '') => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  —  ' + detail : ''}`) }

// Screenshot reduced to a 96x54 grid of luma values (0-255).
const W = 96, H = 54
async function look(page, name) {
  const buffer = await page.screenshot()
  if (opt.out) { await mkdir(dirname(opt.out), { recursive: true }); await writeFile(`${opt.out}-${name}.png`, buffer) }
  const png = PNG.sync.read(buffer), grid = new Float32Array(W * H), count = new Uint32Array(W * H)
  for (let y = 0; y < png.height; y++) {
    const gy = Math.min(H - 1, Math.floor(y * H / png.height))
    for (let x = 0; x < png.width; x++) {
      const i = (y * png.width + x) * 4, g = gy * W + Math.min(W - 1, Math.floor(x * W / png.width))
      grid[g] += .2126 * png.data[i] + .7152 * png.data[i + 1] + .0722 * png.data[i + 2]
      count[g]++
    }
  }
  let mean = 0
  for (let g = 0; g < grid.length; g++) { grid[g] /= count[g]; mean += grid[g] / grid.length }
  let spread = 0
  for (const v of grid) spread += (v - mean) ** 2 / grid.length
  return { grid, mean, spread: Math.sqrt(spread) }
}
const change = (a, b) => { let sum = 0; for (let i = 0; i < a.grid.length; i++) sum += Math.abs(a.grid[i] - b.grid[i]); return sum / a.grid.length }
const pause = seconds => new Promise(r => setTimeout(r, seconds * 1000))

let failed = false, stage
try {
  const problems = []
  stage = await openStreet({ gl: opt.gl, quality: 'full', width: 960, height: 540, quiet: true, limit: opt.limit, query: opt.query, test: false })
  const { page } = stage
  page.on('console', m => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)) })
  console.log(`visitor page loaded in ${stage.seconds.toFixed(1)}s | ${opt.gl}`)
  // Is the guide (#help) really on screen? Covers the hidden attribute, display, visibility and a fade.
  const guideShown = () => page.evaluate(() => {
    const help = document.querySelector('#help'), style = getComputedStyle(help), box = help.getBoundingClientRect()
    return !help.hidden && style.display !== 'none' && style.visibility !== 'hidden' && +style.opacity > .5 && box.height > 4
  })
  const word = shown => shown ? '表示' : '非表示'
  await pause(1.5)   // the guide appears a moment after the loading notice starts to fade
  const shownAtFirst = await guideShown()
  await look(page, 'first')

  stage.phase('measuring the frame rate of the real loop')
  const rate = await page.evaluate(() => new Promise(resolve => {
    let frames = 0
    const started = performance.now()
    const tick = now => { frames++; if (now - started < 6000) requestAnimationFrame(tick); else resolve(frames / ((now - started) / 1000)) }
    requestAnimationFrame(tick)
  }))
  check('実ループが回っている', rate > .2, `${rate.toFixed(1)} フレーム/秒（ソフトウェア描画では 1 前後、実機では画面の更新頻度になる）`)

  const state = await page.evaluate(() => {
    const view = document.querySelector('#view'), notice = document.querySelector('#loading')
    return { width: view.width, height: view.height, notice: notice ? getComputedStyle(notice).opacity : 'removed', exposed: typeof window.street }
  })
  check('読み込み表示が消える', state.notice === 'removed' || +state.notice < .05, `不透明度 ${state.notice}`)
  check('描画バッファがある', state.width >= 320 && state.height >= 180, `${state.width}x${state.height}（表示は 960x540）`)
  check('テスト用の入口は公開されていない', state.exposed === 'undefined', `window.street は ${state.exposed}`)

  // Holds W for opt.walk seconds and returns how much the picture changed.
  async function walkFor(before, name) {
    await page.keyboard.down('w')
    await pause(opt.walk)
    await page.keyboard.up('w')
    await pause(2)
    const after = await look(page, name)
    return { after, moved: change(before, after) }
  }

  stage.phase('comparing standing still with walking')
  await pause(8)
  const a = await look(page, 'still-1')
  await pause(opt.walk)
  const b = await look(page, 'still-2')
  check('画面が黒や単色でない', b.mean > 6 && b.spread > 8, `平均の明るさ ${b.mean.toFixed(0)}/255、ばらつき ${b.spread.toFixed(0)}`)
  const still = change(a, b)
  const first = await walkFor(b, 'walked-1')
  check('読み込み直後に W を押すと視点が進む（クリック不要）', first.moved > 2.5 && first.moved > 3 * still,
    `画面の変化 ${first.moved.toFixed(1)}/255（立ち止まり中の ${opt.walk} 秒では ${still.toFixed(1)}）`)

  stage.phase('checking the guide')
  const shownAfterWalk = await guideShown()
  check('操作案内が最初に見えていて、歩き出すと消える', shownAtFirst && !shownAfterWalk,
    `読み込み直後 ${word(shownAtFirst)} → 歩いた後 ${word(shownAfterWalk)}`)
  const toggle = async press => { await press(); await pause(.7); return guideShown() }
  const before = await guideShown()
  const afterKey = await toggle(() => page.keyboard.press('h'))
  const afterKeyAgain = await toggle(() => page.keyboard.press('h'))
  check('H キーで操作案内が切り替わる', afterKey !== before && afterKeyAgain === before,
    `${word(before)} → H ${word(afterKey)} → H ${word(afterKeyAgain)}`)
  const afterButton = await toggle(() => page.click('#guide'))
  await pause(1)
  await look(page, 'guide')
  const afterButtonAgain = await toggle(() => page.click('#guide'))
  check('「?」ボタンで操作案内が切り替わる', afterButton !== before && afterButtonAgain === before,
    `? ${word(afterButton)} → ? ${word(afterButtonAgain)}`)

  // The visitor has just used the button and has not clicked the picture since.
  stage.phase('walking after using the guide button')
  await pause(3)
  const c = await look(page, 'after-guide')
  const second = await walkFor(c, 'walked-2')
  const focus = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName)
  check('「?」ボタンを使った直後も W で歩ける', second.moved > 2.5 && second.moved > 3 * still,
    `画面の変化 ${second.moved.toFixed(1)}/255、キー入力の宛先 ${focus}`)

  stage.phase('releasing the keys')
  await pause(3)
  const d = await look(page, 'stopped-1')
  await pause(6)
  const e = await look(page, 'stopped-2')
  const after = change(d, e)
  check('キーを離すと止まる', after < Math.max(1.5, 2 * still), `離した後の 6 秒の変化 ${after.toFixed(1)}/255`)

  check('ページのエラーが無い', !stage.errors.length && !problems.length, [...stage.errors, ...problems].join(' | ').slice(0, 400) || 'なし')
  const passed = results.filter(Boolean).length
  console.log(`${passed} / ${results.length} 項目が合格`)
  if (passed !== results.length) failed = true
} catch (error) {
  failed = true
  console.error(String(error.stack || error).slice(0, 3000))
} finally {
  await stage?.close()
}
process.exit(failed ? 1 : 0)
