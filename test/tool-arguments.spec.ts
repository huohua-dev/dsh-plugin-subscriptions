/**
 * A tool call's arguments as JSON text, on every wire. The harness runs a call
 * whose arguments are blank as `{}`, but a history is sent back whole, and Meta
 * refuses a request in which any call's arguments are not JSON (HTTP 400
 * "`arguments` must be valid JSON"). So a call the model made without arguments
 * is stored as `{}`, and a stored call, older sessions included, is always sent
 * with a JSON object. No network.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BlockAssembler } from '@deepseek-ai/dsh-llm'
import type { StreamChunk } from '@deepseek-ai/dsh-llm'
import { ToolCallId } from '../src/compat.js'
import { AnthropicStreamTranslator, responseContentDigest, toAnthropicMessages } from '../src/translate/anthropic.js'
import { ChatCompletionsStreamTranslator, toChatMessages } from '../src/translate/chat-completions.js'
import { ResponsesStreamTranslator, toResponsesInput } from '../src/translate/responses.js'
import type { TranslatableMessage } from '../src/translate/resolved.js'

const NAME = 'skill_catalog'

/** Assemble a stream the way the harness stores it, and return the one call's arguments. */
function storedArguments(chunks: readonly StreamChunk[]): string {
  const assembler = new BlockAssembler()
  for (const chunk of chunks) assembler.push(chunk)
  const calls = assembler.blocks().filter(block => block.type === 'tool-call')
  assert.equal(calls.length, 1)
  return calls[0]!.arguments
}

/** One response calling {@link NAME} with its argument text in `parts`; no parts streams none at all. */
const STREAMS: Record<string, (parts: readonly string[]) => StreamChunk[]> = {
  'Anthropic Messages': (parts) => {
    const translator = new AnthropicStreamTranslator()
    return [
      { type: 'message_start', message: { usage: { input_tokens: 1 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'tool_use', id: 'toolu_1', name: NAME } },
      ...parts.map(partial_json => ({ type: 'content_block_delta', index: 0, delta: { type: 'input_json_delta', partial_json } })),
      { type: 'content_block_stop', index: 0 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 1 } },
      { type: 'message_stop' },
    ].flatMap(event => translator.push(event))
  },
  Responses: (parts) => {
    const translator = new ResponsesStreamTranslator()
    const item = { type: 'function_call', id: 'fc_1', call_id: 'call_1', name: NAME }
    return [
      { type: 'response.output_item.added', item },
      ...parts.map(delta => ({ type: 'response.function_call_arguments.delta', item_id: 'fc_1', delta })),
      { type: 'response.output_item.done', item: { ...item, arguments: parts.join('') } },
      { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } },
    ].flatMap(event => translator.push(event))
  },
  'Chat Completions': (parts) => {
    const translator = new ChatCompletionsStreamTranslator()
    return [
      ...[
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: NAME } }] } }] },
        ...parts.map(text => ({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: text } }] } }] })),
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
      ].flatMap(event => translator.push(event)),
      ...translator.flush(),
    ]
  },
}

for (const [wire, stream] of Object.entries(STREAMS)) {
  test(`${wire}: a call streamed without arguments is stored as {}`, () => {
    for (const parts of [[], [''], ['', ''], [' \n']]) {
      assert.equal(storedArguments(stream(parts)), '{}', JSON.stringify(parts))
    }
  })

  test(`${wire}: any other arguments are stored as the model wrote them`, () => {
    // Broken JSON included: the harness reports it to the model, and must not
    // run the tool without arguments instead.
    for (const parts of [['{}'], ['{"cmd"', ': "ls" }'], ['{"cmd": "l'], ['null'], ['[1]']]) {
      assert.equal(storedArguments(stream(parts)), parts.join(''), JSON.stringify(parts))
    }
  })
}

const history = (args: string): TranslatableMessage[] => [
  { role: 'user', content: [{ type: 'text', text: 'go' }], source: { kind: 'user' } },
  {
    role: 'assistant',
    content: [{ type: 'tool-call', id: ToolCallId('call_1'), name: NAME, arguments: args }],
    source: { kind: 'model', provider: 'claude', model: 'claude-opus-5-6' },
  },
  { role: 'tool', toolCallId: 'call_1', content: [{ type: 'text', text: 'ok' }], source: { kind: 'tool', callId: ToolCallId('call_1') } },
]

/** The arguments text each request translator sends for the one stored call. */
const REQUESTS: Record<string, (messages: readonly TranslatableMessage[]) => unknown> = {
  Responses: messages => toResponsesInput(messages).input.find(item => item.type === 'function_call')?.arguments,
  'Chat Completions': messages =>
    (toChatMessages(messages).find(item => item.role === 'assistant')?.tool_calls as { function: { arguments: unknown } }[])[0]!.function.arguments,
}

for (const [wire, sentArguments] of Object.entries(REQUESTS)) {
  test(`${wire}: a stored JSON object is sent byte for byte`, () => {
    for (const args of ['{}', '{ }', '{"b":1,"a":[2, 3]}', ' {"path": "工具🙂\\n"}\n']) {
      assert.equal(sentArguments(history(args)), args)
    }
  })

  test(`${wire}: a stored call whose arguments are not a JSON object is sent with {}`, () => {
    for (const args of ['', ' ', '\n', '{"cmd": "l', '{cmd: 1}', 'ls -la', 'null', '[]', '"ls"', '7', 'NaN']) {
      const messages = history(args)
      const before = structuredClone(messages)
      assert.equal(sentArguments(messages), '{}', JSON.stringify(args))
      assert.deepEqual(messages, before, 'the stored history is not modified')
    }
  })
}

test('Anthropic: storing {} instead of nothing changes neither the request nor what signed thinking is bound to', () => {
  assert.deepEqual(toAnthropicMessages(history('{}')), toAnthropicMessages(history('')))
  assert.equal(responseContentDigest(history('{}')[1]!.content), responseContentDigest(history('')[1]!.content))
})
