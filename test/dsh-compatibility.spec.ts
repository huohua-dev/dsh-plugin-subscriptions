import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import semver from 'semver'

// Resolve the repository manifest through its package self-reference, including
// when this test runs from lib-test/test after TypeScript compilation.
const require = createRequire(import.meta.url)
const manifest = require('dsh-plugin-subscriptions/package.json') as {
  devDependencies: Record<string, string>
  peerDependencies: Record<string, string>
  engines?: { dsh?: string }
}
const peers = Object.entries(manifest.peerDependencies).filter(([name]) =>
  name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))

// DSH checks `engines.dsh` alone when it is declared, with prereleases taking
// part in matching (includePrerelease). The peers repeat the same window with
// one prerelease anchor per release line so npm/pnpm, which skip unanchored
// prereleases, resolve the same hosts without warnings.
const engineRange = '>=0.2.2-rc.3 <0.5.0-0'
const peerRange = '>=0.2.2-rc.3 <0.5.0-0 || >=0.2.3-0 <0.5.0-0 || >=0.3.0-0 <0.5.0-0 || >=0.4.0-0 <0.5.0-0'

const ADMITTED = [
  '0.2.2-rc.3', '0.2.2-rc.4', '0.2.2-rc.5', '0.2.2', '0.2.9',
  '0.2.3-alpha.1', '0.2.3-alpha.2', '0.2.3-alpha.4', '0.2.3-rc.1', '0.2.3',
  '0.3.0-alpha.1', '0.3.0-rc.1', '0.3.0-rc.9', '0.3.0', '0.3.7',
  '0.4.0-0', '0.4.0-alpha.1', '0.4.0-alpha.2', '0.4.0-alpha.3', '0.4.0-rc.1', '0.4.0', '0.4.7',
]
const REJECTED = [
  '0.1.7', '0.2.0-rc.2', '0.2.1', '0.2.2-alpha.2', '0.2.2-rc.2',
  '0.5.0-0', '0.5.0-alpha.1', '0.5.0', '1.0.0',
]

test('engines.dsh declares the tested window and the DSH peers repeat it', () => {
  assert.equal(manifest.engines?.dsh, engineRange)
  assert.deepEqual(peers.map(([name]) => name).sort(), [
    '@deepseek-ai/dsh-attachment',
    '@deepseek-ai/dsh-home-paths',
    '@deepseek-ai/dsh-llm',
    '@deepseek-ai/dsh-tools',
    '@deepseek-ai/dsh-web',
  ])
  for (const [name, range] of peers) assert.equal(range, peerRange, name)
})

test('npm accepts the development host and its framework versions as peers', () => {
  for (const [name, range] of Object.entries(manifest.peerDependencies)) {
    const version = manifest.devDependencies[name]!
    assert.ok(semver.satisfies(version, range), `${name}: ${version} does not satisfy ${range}`)
  }
})

test('DSH (includePrerelease): engines.dsh admits 0.2.2-rc.3 through 0.4.x and nothing else', () => {
  for (const version of ADMITTED) {
    assert.equal(semver.satisfies(version, engineRange, { includePrerelease: true }), true, version)
  }
  for (const version of REJECTED) {
    assert.equal(semver.satisfies(version, engineRange, { includePrerelease: true }), false, version)
  }
})

for (const includePrerelease of [false, true]) {
  const mode = includePrerelease ? 'DSH' : 'npm'
  test(`${mode}: DSH peers admit the same window as engines.dsh`, () => {
    for (const [name, range] of peers) {
      for (const version of ADMITTED) {
        assert.equal(semver.satisfies(version, range, { includePrerelease }), true, `${name}: ${version}`)
      }
      for (const version of REJECTED) {
        assert.equal(semver.satisfies(version, range, { includePrerelease }), false, `${name}: ${version}`)
      }
    }
  })
}

test('the development baseline is inside the declared window', () => {
  const baseline = manifest.devDependencies['@deepseek-ai/dsh-llm']!
  assert.equal(semver.satisfies(baseline, engineRange, { includePrerelease: true }), true, baseline)
})

test('peer ranges admit the Cordis and Schemastery builds of DSH 0.2.2 through 0.4.0', () => {
  for (const version of ['4.1.0', '4.1.2', '4.2.0-alpha.1', '4.2.0', '4.3.0']) {
    assert.ok(semver.satisfies(version, manifest.peerDependencies['@deepseek-ai/cordis']!), `cordis ${version}`)
  }
  for (const version of ['3.19.0', '3.20.0-alpha.1', '3.20.0', '3.21.0']) {
    assert.ok(semver.satisfies(version, manifest.peerDependencies['@deepseek-ai/schemastery']!), `schemastery ${version}`)
  }
})
