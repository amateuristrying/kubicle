import { readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

// Local source and contract invariants. TypeScript also checks dead code and control flow.
for (const dir of [
  'api',
  'tests',
  'scripts',
  'contracts',
  'design',
  'db/migrations',
  'db/tests',
]) {
  for (const name of readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)) {
    const path = dir + '/' + name
    const source = readFileSync(path, 'utf8')
    assert.doesNotMatch(source, /[ \t]+$/m, path + ': trailing whitespace')
    assert.doesNotMatch(
      source,
      /^(<<<<<<<|=======|>>>>>>>)/m,
      path + ': merge markers',
    )
    if (name.endsWith('.mjs')) execFileSync(process.execPath, ['--check', path])
    if (name.endsWith('.json')) JSON.parse(source)
    if (dir === 'api')
      assert.doesNotMatch(
        source,
        /@ts-ignore|@ts-nocheck|console\.log\(|service_role/i,
      )
  }
}
const doc = readFileSync('docs/Kubicle-Blueprint.html', 'utf8')
const chapters = [...doc.matchAll(/<section id="(s\d+)"/g)].map(
  (match) => match[1],
)
assert.equal(new Set(chapters).size, 17)
for (const id of chapters) assert.ok(doc.includes('href="#' + id + '"'))
for (const table of doc.matchAll(/<table>(.*?)<\/table>/gs)) {
  const cols = table[1].match(/<th /g).length
  for (const row of table[1].matchAll(/<tr>(<td.*?)<\/tr>/gs)) {
    assert.equal(row[1].match(/<td[ >]/g).length, cols)
  }
}
const tokens = JSON.parse(readFileSync('design/tokens.json', 'utf8'))
function luminance(hex) {
  const rgb = hex
    .slice(1)
    .match(/../g)
    .map((x) => parseInt(x, 16) / 255)
  return rgb
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4))
    .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0)
}
for (const name of ['ink', 'muted', 'accent']) {
  const color = tokens.color[name]
  assert.ok(doc.toLowerCase().includes(color.toLowerCase()))
  assert.ok(
    (luminance(tokens.color.paper) + 0.05) / (luminance(color) + 0.05) >= 4.5,
  )
}
console.info(
  'Syntax, project conventions, document links, tables and palette checks passed.',
)
