// Optional offline UI regression: PLAYWRIGHT_PATH=/path/to/playwright node test/codex-api-key-browser.mjs
// Add PLAYWRIGHT_CHROMIUM_EXECUTABLE to use an installed Chrome.
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { browserBundle } from './browser-bundle.mjs'

const { chromium } = await import(pathToFileURL(`${process.env.PLAYWRIGHT_PATH}/index.mjs`))
const result = await browserBundle('test/codex-api-key-browser.fixture.tsx')
const code = result.output.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) })
// Synthetic, assembled from parts so secret scanners do not take it for a real key.
const KEY = ['sk', 'proj', 'synthetic_test_key_not_a_secret_0123456789_abcdefghijklmnop_Wxyz'].join('-')
try {
  const errors = []
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => route.abort())
  await page.route('https://subscriptions.example.test/', route => route.fulfill({
    contentType: 'text/html',
    body: '<html lang="en"><meta charset="utf-8"><style>body{margin:0;font:14px system-ui}</style><div id="root"></div></html>',
  }))
  await page.goto('https://subscriptions.example.test/')
  await page.addScriptTag({ content: code })
  await page.getByRole('tablist').waitFor()

  const codex = page.locator('[role="tabpanel"][data-subscription-provider="codex"]')
  const claude = page.locator('[role="tabpanel"][data-subscription-provider="claude"]')
  await page.getByRole('tab').filter({ hasText: 'Codex' }).click()
  await codex.getByRole('button', { name: 'Log in' }).waitFor()
  const open = codex.getByRole('button', { name: 'Import API key' })
  assert.equal(await open.getAttribute('aria-expanded'), 'false')

  // Opening the Codex form does not open Claude's.
  await open.click()
  assert.equal(await open.getAttribute('aria-expanded'), 'true')
  const input = codex.getByLabel('Import API key')
  assert.equal(await input.getAttribute('type'), 'password', 'the key never shows on screen')
  assert.equal(await input.getAttribute('placeholder'), 'sk-proj-… / sk-svcacct-…')
  assert.match(await codex.locator('form').innerText(), /sk-svcacct-/)
  await page.getByRole('tab').filter({ hasText: 'Claude' }).click()
  assert.equal(await claude.getByRole('button', { name: 'Import token' }).getAttribute('aria-expanded'), 'false')
  assert.equal(await claude.locator('form').count(), 0)
  await page.getByRole('tab').filter({ hasText: 'Codex' }).click()

  // A refusal keeps the form open with the reason.
  await input.fill(['sk', 'admin', 'synthetic_test_key_not_a_secret_0123456789'].join('-'))
  await codex.getByRole('button', { name: 'Import', exact: true }).click()
  await codex.getByRole('alert').filter({ hasText: 'admin key' }).waitFor()
  assert.equal(await codex.locator('form').count(), 1)

  // A key is imported: the form closes, the row shows the masked handle and the API-key badge, no expiry.
  await input.fill(`export OPENAI_API_KEY="${KEY}"`)
  await codex.getByRole('button', { name: 'Import', exact: true }).click()
  await codex.getByText(`sk-proj-…${KEY.slice(-4)}`).waitFor()
  assert.equal(await codex.locator('form').count(), 0)
  await codex.getByText('API key', { exact: true }).waitFor()
  assert.equal(await codex.getByText(/^Expires/).count(), 0)
  await codex.getByText('This account is an OpenAI API key billed per token; it has no subscription quota to show.').waitFor()
  assert.equal((await codex.innerText()).includes(KEY.slice(8, 40)), false, 'the page never shows the secret')

  const calls = await page.evaluate(() => window.calls)
  assert.deepEqual(calls.filter(call => call.endpoint === 'importToken').map(call => call.payload.provider), ['codex', 'codex'])
  assert.deepEqual(errors, [])
  console.log('Codex API key import browser checks passed')
} finally {
  await browser.close()
}
