// Builds one self-contained HTML file: the page, its styles, the bundled code (three.js included)
// and every texture, so it runs by opening the file, with no server and no network.
//
//   node tools/single.mjs [--out dist/yudachi-no-ato.html]
//
// Needs esbuild (fetched by npx on first use).
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import { dirname, extname } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const at = process.argv.indexOf('--out')
const out = at > 0 ? process.argv[at + 1] : root + 'dist/yudachi-no-ato.html'

const build = spawnSync('npx', ['--yes', 'esbuild@0.25.0', 'src/main.js', '--bundle', '--format=esm', '--minify', '--target=es2022', '--log-level=warning'],
  { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
if (build.status !== 0) { console.error(build.stderr); process.exit(1) }
let code = build.stdout

// Textures are looked up in the page instead of being fetched.
const before = code
code = code.replace(/"\.\/public\/scattering\.png"/g, '__asset("./public/scattering.png")')
  .replace(/"\.\/public\/textures\/"\s*\+\s*([A-Za-z_$][\w$]*)/g, '__asset("./public/textures/"+$1)')
if (code === before || /["'`]\.\/public\//.test(code.replace(/__asset\("\.\/public\/[^"]*"/g, ''))) {
  console.error('A texture path in the bundle was not rewritten. Check src for new ./public/ references.'); process.exit(1)
}

const mime = { '.png': 'image/png', '.jpg': 'image/jpeg' }
const assets = {}
for (const dir of ['public', 'public/textures']) {
  for (const name of await readdir(root + dir)) {
    if (!mime[extname(name)]) continue
    assets[`./${dir}/${name}`] = [mime[extname(name)], (await readFile(`${root}${dir}/${name}`)).toString('base64')]
  }
}

let html = await readFile(root + 'index.html', 'utf8')
const css = await readFile(root + 'src/style.css', 'utf8')
const safe = text => text.replace(/<\/script/gi, '<\\/script')
const lookup = `const __table=JSON.parse(document.getElementById('assets').textContent),__made={}
globalThis.__asset=key=>{
  if(__made[key])return __made[key]
  const entry=__table[key]; if(!entry)throw Error('Missing embedded file '+key)
  const text=atob(entry[1]),bytes=new Uint8Array(text.length)
  for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i)
  return __made[key]=URL.createObjectURL(new Blob([bytes],{type:entry[0]}))
}`
const swap = (pattern, text) => { if (!pattern.test(html)) throw Error('index.html no longer contains ' + pattern); html = html.replace(pattern, () => text) }
swap(/<link rel="stylesheet"[^>]*>/, `<style>${css}</style>`)
swap(/<script type="importmap">[\s\S]*?<\/script>/, '')
swap(/<script type="module" src="\.\/src\/main\.js"><\/script>/,
  `<script id="assets" type="application/json">${safe(JSON.stringify(assets))}</script>\n  <script>${lookup}</script>\n  <script type="module">${safe(code)}</script>`)
await mkdir(dirname(out), { recursive: true })
await writeFile(out, html)
console.log(`${out}  ${(Buffer.byteLength(html) / 1048576).toFixed(1)} MB (code ${(code.length / 1048576).toFixed(2)} MB, ${Object.keys(assets).length} textures)`)
