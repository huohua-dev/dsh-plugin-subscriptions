import { createRoot } from 'react-dom/client'
import { SubscriptionsSection } from '../src/client/SubscriptionsSection.js'

// Synthetic RPC only: a Claude card with no account, a token door that refuses
// what the server would refuse, and the paste box of a browser login.
const state = window as any
state.providers = {
  codex: { busy: false, accounts: [] },
  claude: { busy: false, accounts: [] },
  grok: { busy: false, accounts: [] },
  copilot: { busy: false, accounts: [] },
  antigravity: { busy: false, enabled: false, accounts: [] },
  muse: { busy: false, accounts: [] },
}
state.calls = []
state.slowImport = false
state.slowManual = false
window.open = () => null

const pasted = (token: string) => ({
  key: 'token-0123456789abcdef',
  account: `${token.slice(0, 13)}…${token.slice(-4)}`,
  staticToken: true,
  isDefault: true,
})

/** What the node half answers for a pasted text; the page only relays it. */
function importPaste(text: string) {
  if (text.includes('sk-ant-api03-')) {
    return { ok: false, error: { code: 'bad-request', message: 'That is an Anthropic API key (sk-ant-api03…), which is not a Claude subscription.', details: {} } }
  }
  if (!text.includes('sk-ant-oat01-')) {
    return { ok: false, error: { code: 'bad-request', message: 'no Claude token found in the pasted text', details: {} } }
  }
  state.providers.claude.accounts = [pasted(text.trim())]
  state.providers.claude.busy = false
  return { ok: true, value: { account: 'token-0123456789abcdef' } }
}

const rpc = { call: async (_channel: string, method: string, payload: any) => {
  const endpoint = method.split('.').at(-1)
  if (endpoint !== 'status' && endpoint !== 'usage' && endpoint !== 'proxyGet') state.calls.push({ endpoint, payload })
  if (endpoint === 'status') return { ok: true, value: { providers: structuredClone(state.providers) } }
  if (endpoint === 'importToken') {
    if (state.slowImport) await new Promise(resolve => setTimeout(resolve, 300))
    return importPaste(payload.token)
  }
  if (endpoint === 'login') {
    state.providers[payload.provider].busy = true
    return { ok: true, value: { authorizeUrl: 'https://example.test/authorize' } }
  }
  if (endpoint === 'manual') {
    if (state.slowManual) await new Promise(resolve => setTimeout(resolve, 300))
    // A browser attempt is waiting: a token ends it, anything else is a code that does not parse.
    if (payload.input.includes('sk-ant-')) return importPaste(payload.input)
    return { ok: false, error: { code: 'internal', message: 'no authorization code found in the pasted input', details: {} } }
  }
  if (endpoint === 'cancel') {
    state.providers[payload.provider].busy = false
    return { ok: true, value: { ok: true } }
  }
  if (endpoint === 'logout') {
    state.providers[payload.provider].accounts = []
    return { ok: true, value: { ok: true } }
  }
  if (endpoint === 'usage') return { ok: true, value: { supported: false } }
  if (endpoint === 'proxyGet') return { ok: true, value: { enabled: false, url: '', bypass: [], passwordSet: false } }
  return { ok: true, value: {} }
} } as any
createRoot(document.getElementById('root')!).render(<SubscriptionsSection rpc={rpc} />)
