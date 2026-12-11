// Optional offline UI regression: PLAYWRIGHT_PATH=/path/to/playwright node test/claude-token-browser.mjs
// Add PLAYWRIGHT_CHROMIUM_EXECUTABLE to use an installed Chrome.
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const dependencies = await readdir('node_modules/.pnpm')
const packagePath = name => resolve('node_modules/.pnpm', dependencies.find(entry => entry.startsWith(`${name}@`)), 'node_modules', name)
const { build } = await import(pathToFileURL(`${packagePath('rolldown')}/dist/index.mjs`))
const { chromium } = await import(pathToFileURL(`${process.env.PLAYWRIGHT_PATH}/index.mjs`))
const result = await build({
  input: 'test/claude-token-browser.fixture.tsx',
  resolve: { alias: { 'react-dom/client': `${packagePath('react-dom')}/client.js` } },
  transform: { define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' } },
  plugins: [{ name: 'test-css', load(id) { return id.endsWith('.css') ? 'export default {}' : null } }],
  output: { format: 'iife' }, write: false,
})
const code = result.output.find(file => file.type === 'chunk').code
const browser = await chromium.launch({ headless: true, ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE } : {}) })
try {
  const errors = []
  const TOKEN = 'sk-ant-oat01-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-AbCdEfGhIjKlMnOpQrSt'
  const MASKED = `sk-ant-oat01-…${TOKEN.slice(-4)}`
  async function setup() {
    const page = await browser.newPage({ viewport: { width: 900, height: 900 }, reducedMotion: 'reduce' })
    page.setDefaultTimeout(5000)
    page.on('pageerror', error => errors.push(error.message))
    await page.setContent('<meta charset="utf-8"><style>body{margin:0;font:14px system-ui;--dsw-alias-label-primary:#111;--dsw-alias-bg-layer-3:#ddd;--dsw-alias-state-business-primary:#2455aa;--dsw-focus-ring-color:#2455aa}</style><div id="root"></div>')
    await page.addScriptTag({ content: code })
    await page.getByRole('tablist').waitFor()
    await page.getByRole('tab').filter({ hasText: 'Claude' }).click()
    return page
  }
  const claude = page => page.locator('[role="tabpanel"]').filter({ visible: true })

  // The token door of a card with no account: open, refused with its reason, then accepted.
  let page = await setup()
  let panel = claude(page)
  const open = panel.getByRole('button', { name: 'Import token', exact: true })
  assert.equal(await open.getAttribute('aria-expanded'), 'false')
  assert.equal(await panel.getByRole('button', { name: 'Log in', exact: true }).isVisible(), true, 'the regular login stays')
  await open.click()
  assert.equal(await open.getAttribute('aria-expanded'), 'true')
  const field = panel.getByLabel('Import token', { exact: true })
  const submit = panel.getByRole('button', { name: 'Import', exact: true })
  assert.equal(await field.getAttribute('type'), 'password', 'the secret is not shown while it is pasted')
  assert.equal(await field.getAttribute('placeholder'), 'sk-ant-oat01-…')
  assert.equal(await submit.isDisabled(), true, 'nothing to import yet')
  assert.match(await panel.innerText(), /claude setup-token/)

  await field.fill('sk-ant-api03-notasubscription')
  await submit.click()
  const refusal = panel.getByRole('alert')
  await refusal.waitFor()
  assert.match(await refusal.innerText(), /API key/)
  assert.equal(await field.inputValue(), 'sk-ant-api03-notasubscription', 'the paste is kept for correcting')
  assert.equal(await panel.getByText(MASKED).count(), 0, 'nothing was stored')

  // Closing the form and opening it again starts clean: a stale refusal over an empty field would mislead.
  await open.click()
  await open.click()
  assert.equal(await panel.getByRole('alert').count(), 0, 'a reopened form shows no old refusal')
  assert.equal(await panel.getByLabel('Import token', { exact: true }).inputValue(), '')
  await field.fill('sk-ant-api03-notasubscription')
  await submit.click()
  await refusal.waitFor()
  assert.equal(await refusal.count(), 1)

  await field.fill(`  ${TOKEN}\n`)
  assert.equal(await refusal.count(), 1, 'the old refusal stays until the next attempt')
  await submit.click()
  await panel.getByText(MASKED).waitFor()
  assert.equal(await field.count(), 0, 'the form closes once the token is in')
  assert.deepEqual(await page.evaluate(() => window.calls.filter(call => call.endpoint === 'importToken').at(-1)), {
    endpoint: 'importToken', payload: { provider: 'claude', token: TOKEN },
  }, 'the trimmed paste goes to the importToken endpoint')

  // What the account looks like: a masked handle, a token badge, no invented expiry, and a reason for no quota.
  assert.equal(await panel.getByText('Token', { exact: true }).isVisible(), true)
  assert.equal(await panel.getByText(/^expires /).count(), 0)
  await panel.getByText(/can send requests but is not allowed to read quota/).waitFor()
  assert.equal(await panel.getByText('Quota queries are not supported for this provider.').count(), 0, 'the specific reason replaces the generic one')
  assert.equal(await panel.getByRole('button', { name: 'Refresh', exact: true }).count(), 0, 'nothing to refresh')

  // With an account in place the door sits beside the other two ways in, and cancel puts everything back.
  assert.equal(await panel.getByRole('button', { name: 'Browser authorization', exact: true }).isVisible(), true)
  assert.equal(await panel.getByRole('button', { name: 'Import Claude Code', exact: true }).isVisible(), true)
  await open.click()
  await panel.getByLabel('Import token', { exact: true }).fill('half-typed')
  await panel.getByRole('button', { name: 'Cancel', exact: true }).click()
  assert.equal(await panel.getByLabel('Import token', { exact: true }).count(), 0)
  await open.click()
  assert.equal(await panel.getByLabel('Import token', { exact: true }).inputValue(), '', 'a cancelled paste is not kept')
  await page.close()

  // A request in flight cannot be sent twice.
  page = await setup()
  panel = claude(page)
  await page.evaluate(() => { window.slowImport = true })
  await panel.getByRole('button', { name: 'Import token', exact: true }).click()
  await panel.getByLabel('Import token', { exact: true }).fill(TOKEN)
  await panel.getByRole('button', { name: 'Import', exact: true }).click()
  const importing = panel.getByRole('button', { name: 'Importing…', exact: true })
  await importing.waitFor()
  assert.equal(await importing.isDisabled(), true)
  assert.equal(await panel.getByRole('button', { name: 'Cancel', exact: true }).isDisabled(), true)
  assert.equal(await panel.getByRole('button', { name: 'Import token', exact: true }).isDisabled(), true, 'the form cannot be closed on an outcome that is still coming')
  await panel.getByText(MASKED).waitFor()
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.endpoint === 'importToken').length), 1)
  await page.close()

  // The paste box of a browser login takes the token too, and shows why when it refuses.
  page = await setup()
  panel = claude(page)
  await panel.getByRole('button', { name: 'Log in', exact: true }).click()
  const summary = panel.getByText('Browser flow not working? Paste the callback URL, code, or an sk-ant-oat01-… token')
  await summary.click()
  const paste = panel.getByPlaceholder('Paste the callback URL, code, or token')
  await paste.fill('sk-ant-api03-notasubscription')
  await panel.getByRole('button', { name: 'Submit', exact: true }).click()
  const manualRefusal = panel.getByText(/which is not a Claude subscription/)
  await manualRefusal.waitFor()
  // The page polls every two seconds for as long as the attempt is pending, and each poll wipes the
  // error lines it knows of: the refusal has to outlive several of them to be read.
  await page.waitForTimeout(4500)
  assert.equal(await manualRefusal.isVisible(), true, 'a refusal is not wiped by the status polls that follow it')
  assert.equal(await panel.getByRole('button', { name: 'Cancel', exact: true }).count(), 1, 'the attempt is still pending')

  // A second click while the first paste is still being checked sends nothing.
  await page.evaluate(() => { window.slowManual = true; window.calls.length = 0 })
  await paste.fill(TOKEN)
  const submitManual = panel.getByRole('button', { name: 'Submit', exact: true })
  await submitManual.dblclick()
  await panel.getByText(MASKED).waitFor()
  assert.equal(await page.evaluate(() => window.calls.filter(call => call.endpoint === 'manual').length), 1, 'a double click is one paste')
  assert.equal(await panel.getByRole('button', { name: 'Cancel', exact: true }).count(), 0, 'the browser attempt is over')
  assert.equal(await panel.getByText(/which is not a Claude subscription/).count(), 0, 'and the refusal is gone')
  await page.close()

  // Other providers do not get a token door or the Claude wording.
  page = await setup()
  await page.getByRole('tab').filter({ hasText: 'Grok (X Premium)' }).click()
  assert.equal(await claude(page).getByRole('button', { name: 'Import token', exact: true }).count(), 0)
  await claude(page).getByRole('button', { name: 'Log in', exact: true }).click()
  await claude(page).getByText('Browser flow not working? Paste the callback URL or code', { exact: true }).waitFor()
  await page.close()

  assert.deepEqual(errors, [])
  console.log('Claude token browser checks passed')
} finally {
  await browser.close()
}
