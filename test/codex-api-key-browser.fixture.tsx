import { createRoot } from 'react-dom/client'
import { SubscriptionsSection } from '../src/client/SubscriptionsSection.js'

// Synthetic RPC only: a Codex card with no account, an import door that
// refuses what the server would refuse, and a Claude card beside it whose own
// token form must stay apart from the Codex one.
const state = window as any
state.providers = {
  codex: { busy: false, accounts: [] },
  claude: { busy: false, accounts: [] },
  grok: { busy: false, accounts: [] },
  copilot: { busy: false, accounts: [] },
  'google-ai-ultra': { busy: false, accounts: [], oauthConfigured: true, oauthSource: 'default', oauthClientSecretSet: false },
  kimi: { busy: false, accounts: [] },
  glm: { busy: false, accounts: [] },
  qwen: { busy: false, accounts: [] },
  muse: { busy: false, accounts: [] },
}
state.calls = []
window.open = () => null

/** What the node half answers for a pasted text; the page only relays it. */
function importKey(text: string) {
  if (text.includes('sk-admin-')) {
    return { ok: false, error: { code: 'bad-request', message: 'That is an OpenAI admin key (sk-admin-…), which manages an organization and cannot call models.', details: {} } }
  }
  const key = /sk-(?:proj|svcacct)-[A-Za-z0-9_-]+/.exec(text)?.[0]
  if (key === undefined) {
    return { ok: false, error: { code: 'bad-request', message: 'no OpenAI API key found in the pasted text', details: {} } }
  }
  state.providers.codex.accounts = [{
    key: 'api-key-0123456789abcdef',
    account: `${key.startsWith('sk-proj-') ? 'sk-proj-' : 'sk-svcacct-'}…${key.slice(-4)}`,
    apiKey: true,
    isDefault: true,
  }]
  return { ok: true, value: { account: 'api-key-0123456789abcdef' } }
}

const rpc = { call: async (_channel: string, method: string, payload: any) => {
  const endpoint = method.split('.').at(-1)
  if (endpoint !== 'status' && endpoint !== 'usage' && endpoint !== 'proxyGet') state.calls.push({ endpoint, payload })
  if (endpoint === 'status') return { ok: true, value: { providers: structuredClone(state.providers) } }
  if (endpoint === 'importToken') return payload.provider === 'codex'
    ? importKey(payload.token)
    : { ok: false, error: { code: 'bad-request', message: 'no Claude token found in the pasted text', details: {} } }
  if (endpoint === 'usage') return { ok: true, value: { supported: false } }
  if (endpoint === 'proxyGet') return { ok: true, value: { enabled: false, url: '', bypass: [], passwordSet: false } }
  return { ok: true, value: {} }
} } as any
createRoot(document.getElementById('root')!).render(<SubscriptionsSection rpc={rpc} />)
