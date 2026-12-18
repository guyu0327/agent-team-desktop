import type { ModelPresetProtocol } from '@/types'

/**
 * 内置供应商注册表（第三方模型供应商页签）：
 * 选中即自动填 API 地址、自动定协议；modelsUrl 为该供应商的模型列表接口（缺省时后端按协议从 baseUrl 推导）。
 * 文生图类协议的 baseUrl 是完整接口地址（与现有预设语义一致），因此这类必须显式给 modelsUrl。
 */
export interface BuiltinProvider {
  key: string
  labelKey: string
  protocol: ModelPresetProtocol
  baseUrl: string
  modelsUrl?: string
  /** 文生图类供应商（分组展示） */
  image?: boolean
}

export const BUILTIN_PROVIDERS: BuiltinProvider[] = [
  // ---- 对话 ----
  { key: 'openai', labelKey: 'models.providers.openai', protocol: 'openai-chat', baseUrl: 'https://api.openai.com/v1' },
  { key: 'anthropic', labelKey: 'models.providers.anthropic', protocol: 'anthropic-chat', baseUrl: 'https://api.anthropic.com' },
  { key: 'gemini', labelKey: 'models.providers.gemini', protocol: 'gemini-chat', baseUrl: 'https://generativelanguage.googleapis.com' },
  { key: 'deepseek', labelKey: 'models.providers.deepseek', protocol: 'openai-chat', baseUrl: 'https://api.deepseek.com/v1', modelsUrl: 'https://api.deepseek.com/models' },
  { key: 'moonshot', labelKey: 'models.providers.moonshot', protocol: 'openai-chat', baseUrl: 'https://api.moonshot.cn/v1' },
  { key: 'zhipu', labelKey: 'models.providers.zhipu', protocol: 'openai-chat', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  { key: 'dashscope', labelKey: 'models.providers.dashscope', protocol: 'openai-chat', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { key: 'volcengine', labelKey: 'models.providers.volcengine', protocol: 'openai-chat', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
  { key: 'minimax', labelKey: 'models.providers.minimax', protocol: 'openai-chat', baseUrl: 'https://api.minimaxi.com/v1' },
  { key: 'siliconflow', labelKey: 'models.providers.siliconflow', protocol: 'openai-chat', baseUrl: 'https://api.siliconflow.cn/v1' },
  { key: 'openrouter', labelKey: 'models.providers.openrouter', protocol: 'openai-chat', baseUrl: 'https://openrouter.ai/api/v1' },
  { key: 'ollama', labelKey: 'models.providers.ollama', protocol: 'openai-chat', baseUrl: 'http://localhost:11434/v1' },
  // ---- 文生图 ----
  { key: 'dashscope-image', labelKey: 'models.providers.dashscopeImage', protocol: 'dashscope-image', baseUrl: 'https://dashscope.aliyuncs.com/api/v1/services/aigc/multimodal-generation/generation', modelsUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1/models', image: true },
  { key: 'openai-image', labelKey: 'models.providers.openaiImage', protocol: 'openai-image', baseUrl: 'https://api.openai.com/v1/images/generations', modelsUrl: 'https://api.openai.com/v1/models', image: true },
  { key: 'siliconflow-image', labelKey: 'models.providers.siliconflowImage', protocol: 'siliconflow-image', baseUrl: 'https://api.siliconflow.cn/v1/images/generations', modelsUrl: 'https://api.siliconflow.cn/v1/models', image: true },
]

function normalize(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '')
}

/** 按 API 地址 + 协议匹配内置供应商（编辑旧预设时自动落对应页签用） */
export function matchProvider(baseUrl: string, protocol: string): BuiltinProvider | undefined {
  const b = normalize(baseUrl)
  if (!b) return undefined
  return BUILTIN_PROVIDERS.find((p) => p.protocol === protocol && normalize(p.baseUrl) === b)
}
