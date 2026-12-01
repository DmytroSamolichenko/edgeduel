import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

const pkgPath = 'node_modules/rpc-websockets/package.json'
if (!existsSync(pkgPath)) process.exit(0)

copyFileSync('src/shims/rpc-websocket-browser.js', 'node_modules/rpc-websockets/dist/shim-websocket-browser.mjs')
copyFileSync('src/shims/rpc-websocket-client.js', 'node_modules/rpc-websockets/dist/shim-client.mjs')

const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const current = pkg.exports ?? {}
const dot = current['.'] ?? {}
pkg.exports = {
  '.': {
    browser: dot.browser ?? current.browser,
    node: dot.node ?? current.node,
    default: './dist/index.browser.mjs',
  },
  './dist/lib/client': './dist/shim-client.mjs',
  './dist/lib/client/websocket.browser': './dist/shim-websocket-browser.mjs',
}
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2))
