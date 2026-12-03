import type { ModelPresetProtocol } from '@/types'

/** 是否对话类协议（OpenAI 兼容 / Anthropic / Gemini），其余为文生图协议 */
export function isChatProtocol(protocol: ModelPresetProtocol | string): boolean {
  return protocol === 'openai-chat' || protocol === 'anthropic-chat' || protocol === 'gemini-chat'
}
