// Shared browser bring-up for the capture and test tools (tools/shot.mjs, tools/walk.mjs).
//
// Only one browser runs at a time: a software rasteriser needs all four cores
// and most of the free memory of this machine. Other callers wait for the lock.
import { open, unlink, readFile } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { chromium } from 'playwright'
import { resource } from './server.mjs'

// mesa: llvmpipe in a headed Chrome under a virtual display. swiftshader: Chrome's own
// software GL, headless. native: whatever GPU the machine has.
export function chooseBackend(requested, quality) {
  const hasXvfb = spawnSync('which', ['xvfb-run']).status === 0
  const gl = requested || process.env.SHOT_GL || (hasXvfb || process.env.DISPLAY ? 'mesa' : 'swiftshader')
  if (!['mesa', 'swiftshader', 'native'].includes(gl)) throw Error('Unknown --gl ' + gl)
  return { gl, quality: quality || 'full' }
}

// llvmpipe needs an X display: run the calling script again under a virtual framebuffer when there is none.
export function underDisplay(gl) {
  if (gl !== 'mesa' || process.env.DISPLAY) return
  const run = spawnSync('xvfb-run', ['-a', '-s', '-screen 0 2000x1300x24', process.execPath, ...process.argv.slice(1)],
    { stdio: 'inherit', env: { ...process.env, SHOT_GL: 'mesa' } })
  process.exit(run.status ?? 1)
}

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH
  const candidates = []
  const tools = homedir() + '/.hermes/tools'
  if (existsSync(tools)) {
    for (const name of readdirSync(tools).filter(n => n.startsWith('chromium-')).sort().reverse()) {
      candidates.push(`${tools}/${name}/chrome-linux64/chrome`)
    }
  }
  candidates.push('/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
  return candidates.find(existsSync)   // undefined lets Playwright use its own download
}

const lockPath = process.env.SHOT_LOCK || tmpdir() + '/yudachi-shot.lock'
async function acquire() {
  const started = Date.now()
  for (;;) {
    try {
      const handle = await open(lockPath, 'wx')
      await handle.writeFile(String(process.pid))
      await handle.close()
      return
    } catch (error) {
      if (error.code !== 'EEXIST') throw error
      const owner = +(await readFile(lockPath, 'utf8').catch(() => '0'))
      let alive = false
      try { if (owner) { process.kill(owner, 0); alive = true } } catch {}
      if (!alive) { await unlink(lockPath).catch(() => {}); continue }
      if (Date.now() - started > 25 * 60e3) throw Error('Timed out waiting for the browser lock held by ' + owner)
      await new Promise(r => setTimeout(r, 1500))
    }
  }
}

const flags = {
  mesa: ['--use-gl=angle', '--use-angle=gl', '--ignore-gpu-blocklist', '--disable-gpu-watchdog',
    '--window-position=0,0', '--window-size=1990,1290'],
  swiftshader: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
  native: ['--ignore-gpu-blocklist', '--enable-gpu']
}

// Opens the street in test mode and waits until it has loaded.
// Returns { page, renderer, seconds, errors, close, phase }. `errors` collects uncaught page errors,
// `phase(text)` names what is running now for the timeout message (`limit` seconds for the whole run).
// quality 'full' loads the page as a visitor gets it, 'fast' adds ?fast (the lighter preset).
// Multisampling (?msaa=2 or 4 in `query`) never finishes on llvmpipe: use swiftshader for that path.
// test: false loads the page exactly as a visitor does (no ?test): its own animation loop runs and
// nothing is exposed to scripts, so only the document and screenshots can be inspected.
export async function openStreet({ gl, quality = 'full', width = 1280, height = 720, query = '', touch = false, quiet = false, limit = 420, test = true } = {}) {
  if (gl === 'mesa' && /(^|&)msaa=[1-9]/.test(query)) {
    throw Error('Multisampling never finishes on llvmpipe. Use --gl swiftshader for the MSAA path.')
  }
  await acquire()
  const release = () => unlink(lockPath).catch(() => {})
  const onSignal = async () => { await release(); process.exit(1) }
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, onSignal)
  let browser, phase = 'starting the browser'
  const errors = []
  // A software rasteriser can sit on one shader for many minutes. Give up after `limit` seconds
  // instead of keeping the lock: kill the browser, say where it stopped, exit with an error.
  const watchdog = setTimeout(async () => {
    console.error(`TIMEOUT after ${limit}s while ${phase}. On llvmpipe this usually means a shader that is too heavy to compile or run in software.`)
    await release()
    process.exit(3)   // Playwright kills the browser it started when this process exits
  }, limit * 1000)
  const close = async () => { clearTimeout(watchdog); await browser?.close().catch(() => {}); await release() }
  try {
    browser = await chromium.launch({ executablePath: findChrome(), headless: gl !== 'mesa',
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--mute-audio', ...flags[gl]] })
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch })
    const page = await context.newPage()
    page.on('pageerror', error => {
      errors.push(error.message)
      console.error('PAGE ERROR', error.message, '\n', error.stack?.split('\n').slice(0, 6).join('\n'))
    })
    page.on('console', m => {
      const text = m.text()
      if (m.type() === 'error' || m.type() === 'warning') console.log(m.type().toUpperCase(), text.slice(0, 3000))
      else if (!quiet) console.log(text.slice(0, 600))
    })
    await page.route('**/*', async route => {
      const pathname = new URL(route.request().url()).pathname
      try { await route.fulfill(await resource(pathname)) }
      catch { console.log('MISSING', pathname); await route.abort() }
    })
    page.setDefaultTimeout(limit * 1000)
    // llvmpipe only: anisotropic filtering takes about a second for every sliver-thin triangle whose
    // texture derivatives degenerate (leaf cards seen edge-on, mostly in the road's mirror pass), so
    // some views need minutes per frame. Real GPUs do not have this problem. The extension is hidden
    // from the page here and nowhere else; textures at grazing angles are a little softer in these captures.
    if (gl === 'mesa') {
      await page.addInitScript(() => {
        const original = WebGL2RenderingContext.prototype.getExtension
        WebGL2RenderingContext.prototype.getExtension = function (name) {
          return /texture_filter_anisotropic/i.test(name) ? null : original.call(this, name)
        }
      })
    }
    const started = Date.now()
    phase = 'loading the scene'
    await page.goto('http://street.test/?' + [test ? 'test' : '', quality === 'fast' ? 'fast' : '', query].filter(Boolean).join('&'))
    if (!test) {
      // The loading notice fades when the first frame of the real loop has been drawn.
      await page.waitForFunction(() => {
        const notice = document.querySelector('#loading')
        return window.failed || !notice || notice.style.opacity === '0'
      }, null, { timeout: limit * 1000 })
      const failure = await page.evaluate(() => window.failed ? String(window.failed) : '')
      if (failure) throw Error('The scene failed to load: ' + failure)
      phase = 'running'
      return { page, renderer: 'not exposed without ?test', seconds: (Date.now() - started) / 1000, errors, close, phase(text) { phase = text } }
    }
    await page.waitForFunction(() => window.ready || window.failed, null, { timeout: limit * 1000 })
    if (!await page.evaluate(() => window.ready)) {
      throw Error('The scene failed to load: ' + await page.evaluate(() => String(window.failed)))
    }
    const renderer = await page.evaluate(() => {
      const context = street.renderer.getContext(), info = context.getExtension('WEBGL_debug_renderer_info')
      return info ? context.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
    })
    phase = 'running'
    return { page, renderer, seconds: (Date.now() - started) / 1000, errors, close, phase(text) { phase = text } }
  } catch (error) {
    await close()
    throw error
  }
}
