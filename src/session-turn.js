import { SkillGuideError } from './domain.js'

function messageText(message) {
  if (!message || !Array.isArray(message.content)) return ''
  return message.content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n')
    .trim()
}

/**
 * Read the final text of a completed DSH Agent turn from its durable events.
 * Reasoning blocks and tool-call arguments are deliberately ignored.
 */
export function extractAgentReply(events) {
  let text = ''
  let finish = null
  for (const event of events || []) {
    if (!event || typeof event !== 'object') continue
    if (event.type === 'turn/end') finish = event.data?.reason || null
    if (event.type === 'assistant/message') {
      const candidate = messageText(event.data?.message)
      if (candidate) text = candidate
    }
  }
  if (finish) {
    if (finish.kind === 'max-tokens') {
      throw new SkillGuideError('MODEL_FAILED', '模型输出达到长度上限，内容被截断，已拒绝。')
    }
    if (finish.kind === 'error') {
      throw new SkillGuideError('MODEL_FAILED', `模型调用失败：${finish.error?.message || '模型回合以错误结束。'}`)
    }
    if (finish.kind === 'aborted' || finish.kind === 'interrupted') {
      throw new SkillGuideError('MODEL_FAILED', '模型调用已中止，没有返回可用的导读。')
    }
    if (finish.kind === 'blocked') {
      throw new SkillGuideError('MODEL_FAILED', '模型回合被策略阻止，没有返回可用的导读。')
    }
  }
  if (!text) throw new SkillGuideError('MODEL_OUTPUT_INVALID', '会话没有返回可用的文本，已拒绝。')
  return text
}
