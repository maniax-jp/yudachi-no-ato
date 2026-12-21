// Exposure and colour statistics of captures, to spot blown highlights,
// crushed shadows and oversaturation without relying on the eye alone.
//
//   node tools/stats.mjs <image or directory>... [--json]
//
// Columns (all measured on the 8-bit output, 0-100 scale unless noted):
//   mean      average luma
//   p1 p50 p99  luma percentiles
//   white%    pixels with every channel >= 250 (burnt out)
//   black%    pixels with every channel <= 5 (crushed)
//   sat       average saturation of pixels brighter than 12% ((max-min)/max)
//   vivid%    pixels with saturation above 0.75 and luma above 12%
//   warm% / cool% / magenta%  share of clearly coloured pixels (saturation > 0.2) by hue
import { readFile, readdir, stat } from 'node:fs/promises'
import { extname, join, basename } from 'node:path'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'

const args = process.argv.slice(2)
const asJson = args.includes('--json')
const inputs = args.filter(a => !a.startsWith('--'))
if (!inputs.length) {
  console.error('usage: node tools/stats.mjs <image or directory>... [--json]')
  process.exit(2)
}

const files = []
for (const input of inputs) {
  const info = await stat(input)
  if (info.isDirectory()) {
    for (const name of (await readdir(input)).sort()) if (/\.(png|jpe?g)$/i.test(name)) files.push(join(input, name))
  } else files.push(input)
}

const decode = async file => {
  const bytes = await readFile(file)
  if (extname(file).toLowerCase() === '.png') {
    const image = PNG.sync.read(bytes)
    return { width: image.width, height: image.height, data: image.data }
  }
  return jpeg.decode(bytes, { useTArray: true, maxMemoryUsageInMB: 512 })
}

const measure = ({ width, height, data }) => {
  const count = width * height
  const histogram = new Uint32Array(256)
  let lumaSum = 0, white = 0, black = 0, satSum = 0, satCount = 0, vivid = 0, warm = 0, cool = 0, magenta = 0, coloured = 0
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2]
    const luma = .2126 * r + .7152 * g + .0722 * b
    histogram[Math.min(255, Math.round(luma))]++
    lumaSum += luma
    const max = Math.max(r, g, b), min = Math.min(r, g, b)
    if (min >= 250) white++
    if (max <= 5) black++
    if (luma > 30) {
      const sat = max ? (max - min) / max : 0
      satSum += sat; satCount++
      if (sat > .75) vivid++
      if (sat > .2) {
        coloured++
        const d = max - min
        let hue = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
        hue = (hue * 60 + 360) % 360
        if (hue < 70 || hue >= 345) warm++
        else if (hue >= 170 && hue < 265) cool++
        else if (hue >= 265 && hue < 345) magenta++
      }
    }
  }
  const percentile = p => {
    let seen = 0
    for (let v = 0; v < 256; v++) { seen += histogram[v]; if (seen >= count * p) return v / 2.55 }
    return 100
  }
  const share = n => 100 * n / count
  return {
    size: width + 'x' + height,
    mean: lumaSum / count / 2.55, p1: percentile(.01), p50: percentile(.5), p99: percentile(.99),
    white: share(white), black: share(black),
    sat: satCount ? satSum / satCount : 0, vivid: share(vivid),
    warm: coloured ? 100 * warm / coloured : 0, cool: coloured ? 100 * cool / coloured : 0, magenta: coloured ? 100 * magenta / coloured : 0
  }
}

const rows = []
for (const file of files) rows.push({ file: basename(file), ...measure(await decode(file)) })

if (asJson) console.log(JSON.stringify(rows, null, 1))
else {
  const columns = ['mean', 'p1', 'p50', 'p99', 'white', 'black', 'sat', 'vivid', 'warm', 'cool', 'magenta']
  const pad = Math.max(8, ...rows.map(r => r.file.length))
  console.log('file'.padEnd(pad), ...columns.map(c => (c + (['white', 'black', 'vivid', 'warm', 'cool', 'magenta'].includes(c) ? '%' : '')).padStart(8)))
  const line = r => console.log(r.file.padEnd(pad), ...columns.map(c => r[c].toFixed(c === 'sat' ? 2 : 1).padStart(8)))
  rows.forEach(line)
  if (rows.length > 1) {
    const average = { file: '(average)' }
    for (const c of columns) average[c] = rows.reduce((sum, r) => sum + r[c], 0) / rows.length
    line(average)
  }
}
