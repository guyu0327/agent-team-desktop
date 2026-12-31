import type { ModelPreset, ModelPresetDraft, ModelPresetTestResult } from '@/types'
import { request } from './http'

export function listModelPresets(): Promise<ModelPreset[]> {
  return request('/model-presets')
}

export function createModelPreset(draft: ModelPresetDraft): Promise<ModelPreset> {
  return request('/model-presets', { method: 'POST', body: draft })
}

export function updateModelPreset(id: string, draft: ModelPresetDraft): Promise<ModelPreset> {
  return request(`/model-presets/${id}`, { method: 'PUT', body: draft })
}

export function deleteModelPreset(id: string): Promise<void> {
  return request(`/model-presets/${id}`, { method: 'DELETE' })
}

/** 用表单当前值（可未保存）测试连通性；编辑态 apiKey 留空时后端回落库内已存密钥；model 为要测试的模型 ID（前端传点选的默认模型） */
export function testModelPreset(data: {
  presetId?: string
  name: string
  protocol: string
  baseUrl: string
  apiKey: string
  reasoningEffort: string
  model: string
  endpointPath?: string
}): Promise<ModelPresetTestResult> {
  return request('/model-presets/test', { method: 'POST', body: data })
}

/** 拉取供应商模型列表；编辑态 apiKey 留空时后端回落库内已存密钥；modelsUrl 为显式列表接口（内置供应商或自定义覆盖），空则后端按协议推导 */
export function fetchProviderModels(data: {
  presetId?: string
  protocol: string
  baseUrl: string
  apiKey: string
  modelsUrl?: string
}): Promise<{ models: string[] }> {
  return request('/model-presets/fetch-models', { method: 'POST', body: data })
}

/** 批量应用到智能体：对话预设写 presetId，文生图预设写 imagePresetId */
export function applyModelPresetToAgents(id: string, agentIds: string[]): Promise<{ applied: number }> {
  return request(`/model-presets/${id}/apply-agents`, { method: 'POST', body: { agentIds } })
}

/** 模型推理能力查询结果：recognized=模型是否可识别；reasoning=是否推理模型；levels=原生支持的统一档位子集 */
export interface EffortCapability {
  recognized: boolean
  reasoning: boolean
  levels: string[]
}

/** 模型推理能力查询（目录优先、正则兜底）：供会话切换器灰显与悬浮提示，查询失败由调用方静默回落 */
export function fetchEffortCapability(presetId: string, model: string): Promise<EffortCapability> {
  return request(`/model-presets/${presetId}/effort-capability?model=${encodeURIComponent(model)}`)
}
