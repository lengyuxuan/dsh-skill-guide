import test from 'node:test'
import assert from 'node:assert/strict'
import { extractAgentReply } from '../src/session-turn.js'

function replyEvent(text) {
  return {
    type: 'assistant/message',
    data: {
      message: {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'private thinking' },
          { type: 'tool-call', name: 'should-not-be-used', arguments: '{}' },
          { type: 'text', text },
        ],
      },
    },
  }
}

test('12: session reply reads only final text blocks and ignores reasoning and tool-call blocks', () => {
  const text = extractAgentReply([
    { type: 'user/message', data: { content: [{ type: 'text', text: 'prompt' }] } },
    replyEvent('{"titleZh":"第一版"}'),
    { type: 'tool/result', data: {} },
    replyEvent('{"titleZh":"最终版"}'),
    { type: 'turn/end', data: { reason: { kind: 'completed' } } },
  ])
  assert.equal(text, '{"titleZh":"最终版"}')
  assert.equal(text.includes('private thinking'), false)
  assert.equal(text.includes('should-not-be-used'), false)
})

test('12: session terminal failures surface as model errors instead of fabricated success', () => {
  assert.throws(
    () => extractAgentReply([{ type: 'turn/end', data: { reason: { kind: 'max-tokens' } } }]),
    /长度上限/,
  )
  assert.throws(
    () => extractAgentReply([{ type: 'turn/end', data: { reason: { kind: 'error', error: { message: 'upstream broke' } } } }]),
    /upstream broke/,
  )
  assert.throws(
    () => extractAgentReply([{ type: 'turn/end', data: { reason: { kind: 'interrupted' } } }]),
    /已中止/,
  )
  assert.throws(
    () => extractAgentReply([{ type: 'turn/end', data: { reason: { kind: 'completed' } } }]),
    /没有返回可用的文本/,
  )
})
