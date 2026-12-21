// Side-by-side sheets of two capture sets (left: before, right: after), two views per sheet.
//
//   node tools/compare.mjs --before docs/shots/baseline --after docs/shots/R-002 --out docs/shots/R-002/compare
//       [--labels start,back,car]   only these views (default: every label found in both sets)
//       [--width 800]               width of one picture in the sheet
//
// A set is a directory of pictures named <label>.png|jpg or <anything>-<label>.png|jpg,
// which is what tools/shot.mjs writes for --out <dir>/<anything>. Needs ffmpeg.
import { readdirSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'

const option = (name, fallback) => {
  const at = process.argv.indexOf('--' + name)
  return at < 0 ? fallback : process.argv[at + 1]
}
const before = option('before'), after = option('after'), out = option('out')
const width = +option('width', 800)
if (!before || !after || !out) {
  console.error('usage: node tools/compare.mjs --before <dir> --after <dir> --out <prefix> [--labels a,b] [--width 800]')
  process.exit(2)
}

const index = dir => {
  const found = new Map()
  for (const name of readdirSync(dir).sort()) {
    const match = name.match(/^(?:.*-)?([A-Za-z0-9_]+)\.(png|jpe?g)$/i)
    if (match && !/^compare/.test(name)) found.set(match[1], join(dir, name))
  }
  return found
}
const a = index(before), b = index(after)
const wanted = option('labels')
const labels = (wanted ? wanted.split(',') : [...a.keys()]).filter(label => a.has(label) && b.has(label))
if (!labels.length) { console.error('No view exists in both sets.'); process.exit(1) }

mkdirSync(dirname(out), { recursive: true })
const height = Math.round(width * 9 / 16 / 2) * 2
for (let sheet = 0; sheet * 2 < labels.length; sheet++) {
  const pair = labels.slice(sheet * 2, sheet * 2 + 2)
  const inputs = pair.flatMap(label => ['-i', a.get(label), '-i', b.get(label)])
  const scaled = pair.flatMap((_, row) => [0, 1].map(col => `[${row * 2 + col}:v]scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2[s${row}${col}]`))
  const rows = pair.map((_, row) => `[s${row}0][s${row}1]hstack[r${row}]`)
  const graph = [...scaled, ...rows, pair.length === 2 ? '[r0][r1]vstack[o]' : '[r0]null[o]'].join(';')
  const file = `${out}-${String(sheet + 1).padStart(2, '0')}.jpg`
  const run = spawnSync('ffmpeg', ['-v', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', '[o]', '-frames:v', '1', '-q:v', '3', file], { stdio: 'inherit' })
  if (run.status !== 0) process.exit(run.status ?? 1)
  console.log(file, '| rows:', pair.join(', '), '| left before, right after')
}
