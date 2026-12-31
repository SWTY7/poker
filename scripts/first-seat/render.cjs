// node scripts/first-seat/render.cjs <three-build-folder> <out-folder> <page> '<json>'. Needs Playwright with Chromium.
const { chromium } = require('playwright')
const http = require('http')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '../..')
const [three, out, page, json] = process.argv.slice(2)
const TYPE = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' }
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0])
  const file = url.startsWith('/three/') ? path.join(three, url.slice(7)) : path.join(root, url)
  fs.readFile(file, (err, data) => {
    res.writeHead(err ? 404 : 200, { 'content-type': TYPE[path.extname(file)] || 'application/octet-stream' })
    res.end(err ? '' : data)
  })
})
server.listen(0, async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const tab = await browser.newPage()
  tab.on('pageerror', (e) => console.log('ERR', e.message))
  const t = Date.now()
  await tab.goto(`http://localhost:${server.address().port}/scripts/first-seat/${page}?j=${encodeURIComponent(json)}`)
  await tab.waitForFunction('document.title === "done"', null, { timeout: 1700000 })
  for (const c of await tab.$$('canvas[data-name]')) {
    const [name, data] = await c.evaluate((e) => [e.dataset.name, e.toDataURL('image/png')])
    fs.writeFileSync(path.join(out, name), Buffer.from(data.split(',')[1], 'base64'))
  }
  console.log(json.slice(0, 80), `${((Date.now() - t) / 1000).toFixed(1)}s`)
  await browser.close()
  server.close()
})
