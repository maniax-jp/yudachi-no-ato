import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = new URL('../', import.meta.url)
const mime = {'.html':'text/html', '.css':'text/css', '.js':'text/javascript', '.jpg':'image/jpeg', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml'}
export async function resource(pathname) {
  const key=decodeURIComponent(pathname).slice(1) || 'index.html'
  const file=new URL(key,root)
  if (!file.href.startsWith(root.href) || !mime[extname(key)] ||
      !/^(index\.html|src\/|public\/|node_modules\/three\/(build|examples\/jsm)\/)/.test(key)) {
    throw Error('Invalid path')
  }
  return { body:await readFile(file), contentType:mime[extname(key)] }
}

if (fileURLToPath(import.meta.url)===process.argv[1]) {
  const port=Number(process.env.PORT || 5173)
  const host=process.env.HOST || '127.0.0.1'
  createServer(async(req,res)=>{
    try{
      const {body,contentType}=await resource(new URL(req.url,'http://localhost').pathname)
      res.writeHead(200, {'Content-Type':contentType, 'Cache-Control':'no-cache'}).end(body)
    } catch { res.writeHead(404).end() }
  }).listen(port, host,()=>console.log(`夕立のあと   http://${host}:${port}/`))
}
