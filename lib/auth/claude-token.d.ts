/**
 * Recognising a Claude credential someone pasted by hand.
 *
 * Anthropic's OAuth server issues opaque bearer tokens whose prefix names the
 * kind:
 *
 * - `sk-ant-oat01-…` access token. `claude setup-token` mints one that lasts
 *   about a year and carries `user:inference` only; the access token of a
 *   normal login has the same shape but expires within hours.
 * - `sk-ant-ort01-…` refresh token.
 * - `sk-ant-api03-…` Console API key (pay-as-you-go, not a subscription).
 * - `sk-ant-sid01-…` claude.ai web session key.
 *
 * Only the access token can be served by this route. The others are named in
 * the answer so the person pasting learns what to paste instead; they used to
 * fall into the OAuth code exchange and come back as an opaque `invalid_grant`.
 *
 * Pure parsing, no I/O: the controller decides what to do with the result.
 */
/** What a paste turned out to hold. `undefined` from {@link parseClaudeKeyInput} means "not an Anthropic key at all". */
export type ClaudeKeyInput = {
    kind: 'access-token';
    token: string;
} | {
    kind: 'unsupported';
    message: string;
};
/**
 * Classify pasted text that may hold an Anthropic key.
 * @param input - whatever the user pasted: the bare token, a quoted one,
 *   `export CLAUDE_CODE_OAUTH_TOKEN=…`, or the whole `setup-token` output.
 * @returns the access token to import, why the paste cannot be used, or
 *   `undefined` when it holds no `sk-ant-` key (a callback URL, an
 *   authorization code, or noise).
 */
export declare function parseClaudeKeyInput(input: string): ClaudeKeyInput | undefined;
/**
 * A short, non-secret handle for a token: its prefix and last four characters.
 * Shown where an account without an e-mail needs a name in the Settings page.
 * @param token - the access token.
 * @returns for example `sk-ant-oat01-…Ab9Z`.
 */
export declare function claudeTokenLabel(token: string): string;
