// Packs dist/ into gio-for-chrome-<version>.zip for the Chrome Web Store.
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'

if (!existsSync('dist/manifest.json')) {
  console.error('Run `npm run build` first.')
  process.exit(1)
}
const { version } = JSON.parse(readFileSync('dist/manifest.json', 'utf8'))
const out = `gio-for-chrome-${version}.zip`
execFileSync('zip', ['-r', '-q', `../${out}`, '.'], { cwd: 'dist', stdio: 'inherit' })
console.log(`Wrote ${out}`)
