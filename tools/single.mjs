// Builds one self-contained HTML file: the page, its styles, the bundled code (three.js included)
// and every texture, so it runs by opening the file, with no server and no network.
//
//   node tools/single.mjs [--light] [--out dist/yudachi-no-ato.html]
//
// --light halves every texture and stores it as WebP (needs ffmpeg): about 3 MB instead of 30,
// for viewers with a size limit. Surfaces are a little softer close up.
//
// Needs esbuild (fetched by npx on first use).
import { readFile, writeFile, mkdir, readdir, rm, cp, symlink } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const at = process.argv.indexOf('--out')
const light = process.argv.includes('--light')
const out = at > 0 ? process.argv[at + 1] : root + `dist/yudachi-no-ato${light ? '-light' : ''}.html`

// Textures are decoded from bytes embedded in the page, never requested by URL: sandboxed viewers
// (Google Drive's HTML preview, Google Sites) block blob: and data: image requests.
const work = root + 'dist/.single-src/'
await rm(work, { recursive: true, force: true })
await cp(root + 'src', work + 'src', { recursive: true })
await symlink(root + 'node_modules', work + 'node_modules')
const patch = async (file, pattern, text) => {
  const source = await readFile(work + file, 'utf8')
  if (source.split(pattern).length !== 2) { console.error(`${file}: expected exactly one "${pattern}"`); process.exit(1) }
  await writeFile(work + file, `import { loadEmbedded } from './embedded.js'\n` + source.replace(pattern, text))
}
await patch('src/sky.js', "new THREE.TextureLoader().loadAsync('./public/scattering.png')", "loadEmbedded('./public/scattering.png')")
await patch('src/surfaces.js', "loader.loadAsync('./public/textures/' + file)", "loadEmbedded('./public/textures/' + file)")
await writeFile(work + 'src/embedded.js', `import { Texture } from 'three'
const table = JSON.parse(document.getElementById('assets').textContent)
// Same result as TextureLoader: rows flipped, no colour conversion, alpha left alone.
export async function loadEmbedded(key) {
  const entry = table[key]
  if (!entry) throw Error('Missing embedded file ' + key)
  const text = atob(entry[1]), bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  const image = await createImageBitmap(new Blob([bytes], { type: entry[0] }),
    { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
  const texture = new Texture(image)
  texture.flipY = false
  texture.needsUpdate = true
  return texture
}
`)
const build = spawnSync('npx', ['--yes', 'esbuild@0.25.0', 'src/main.js', '--bundle', '--format=esm', '--minify', '--target=es2022', '--log-level=warning'],
  { cwd: work, encoding: 'utf8', maxBuffer: 1 << 28 })
await rm(work, { recursive: true, force: true })
if (build.status !== 0) { console.error(build.stderr); process.exit(1) }
const code = build.stdout
if (/["'`]\.\/public\//.test(code.replace(/loadEmbedded|"\.\/public\/(scattering\.png|textures\/)"/g, ''))) {
  console.error('The bundle still refers to a file under ./public/. Check src for new texture paths.'); process.exit(1)
}

const mime = { '.png': 'image/png', '.jpg': 'image/jpeg' }
const assets = {}
for (const dir of ['public', 'public/textures']) {
  for (const name of await readdir(root + dir)) {
    if (!mime[extname(name)]) continue
    const file = `${root}${dir}/${name}`
    if (light) {
      // Colour and data maps alike: half size, WebP. Alpha (a data channel in wetness.png) stays lossless.
      // Written to a file: through a pipe ffmpeg cannot go back to fill in the RIFF size, and browsers reject the result.
      const temporary = `${root}dist/.texture.webp`
      await mkdir(root + 'dist', { recursive: true })
      const small = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', 'scale=iw/2:ih/2:flags=lanczos', '-c:v', 'libwebp',
        '-quality', name === 'scattering.png' ? '96' : '82', '-compression_level', '6', '-frames:v', '1', temporary])
      if (small.status !== 0) { console.error(String(small.stderr)); process.exit(1) }
      assets[`./${dir}/${name}`] = ['image/webp', (await readFile(temporary)).toString('base64')]
      await rm(temporary)
    } else assets[`./${dir}/${name}`] = [mime[extname(name)], (await readFile(file)).toString('base64')]
  }
}

let html = await readFile(root + 'index.html', 'utf8')
const css = await readFile(root + 'src/style.css', 'utf8')
const safe = text => text.replace(/<\/script/gi, '<\\/script')
const swap = (pattern, text) => { if (!pattern.test(html)) throw Error('index.html no longer contains ' + pattern); html = html.replace(pattern, () => text) }
swap(/<link rel="stylesheet"[^>]*>/, `<style>${css}</style>`)
swap(/<script type="importmap">[\s\S]*?<\/script>/, '')
swap(/<script type="module" src="\.\/src\/main\.js"><\/script>/,
  `<script id="assets" type="application/json">${safe(JSON.stringify(assets))}</script>\n  <script type="module">${safe(code)}</script>`)
await mkdir(dirname(out), { recursive: true })
await writeFile(out, html)
console.log(`${out}  ${(Buffer.byteLength(html) / 1048576).toFixed(1)} MB (code ${(code.length / 1048576).toFixed(2)} MB, ${Object.keys(assets).length} textures)`)
