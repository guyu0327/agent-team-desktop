import type { BuiltinAgent } from '@/types'
import { request } from './http'

export function listBuiltinAgents(): Promise<BuiltinAgent[]> {
  return request('/builtin-agents')
}

/** 指定/清除内置智能体的模型；presetId 空串 = 清除（回落自动选择逻辑），modelName 可选具体模型 */
export function saveBuiltinAgentPreset(roleId: string, presetId: string, modelName?: string): Promise<{ ok: boolean }> {
  return request(`/builtin-agents/${roleId}/preset`, { method: 'PUT', body: { presetId, modelName: modelName ?? '' } })
}

/** 新会话默认开启智能审批的全局开关（仅工具审批器持有） */
export function saveBuiltinDefaultReview(roleId: string, enabled: boolean): Promise<{ ok: boolean }> {
  return request(`/builtin-agents/${roleId}/default-review`, { method: 'PUT', body: { enabled } })
}
