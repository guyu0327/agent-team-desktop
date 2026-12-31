import type { Agent, AgentAutoFillDraft, AgentDraft, AgentMemory, AgentUsage } from '@/types'
import { request } from './http'

export function listAgents(): Promise<Agent[]> {
  return request('/agents')
}

export function createAgent(draft: AgentDraft): Promise<Agent> {
  return request('/agents', { method: 'POST', body: draft })
}

/** 一句话自动生成智能体基础配置：presetId 指定用于生成的运营商，modelName 可选具体模型 */
export function autoFillAgent(prompt: string, presetId: string, modelName?: string): Promise<AgentAutoFillDraft> {
  return request('/agents/auto-fill', { method: 'POST', body: { prompt, presetId, modelName: modelName ?? '' } })
}

export function updateAgent(id: string, draft: AgentDraft): Promise<Agent> {
  return request(`/agents/${id}`, { method: 'PUT', body: draft })
}

/** 删除智能体；返回因成员不足被一并解散的群聊名，供 toast 提示 */
export function deleteAgent(id: string): Promise<{ dissolved?: string[] }> {
  return request(`/agents/${id}`, { method: 'DELETE' })
}

/** 删除前影响面：仍在场的单聊/群聊数量 + 将随删除解散的群聊名单 */
export function agentUsage(id: string): Promise<AgentUsage> {
  return request(`/agents/${id}/usage`)
}

export function listMemories(id: string): Promise<AgentMemory[]> {
  return request(`/agents/${id}/memories`)
}

export function createMemory(id: string, content: string): Promise<AgentMemory> {
  return request(`/agents/${id}/memories`, { method: 'POST', body: { content } })
}

/** 修改记忆：只传需要变更的字段（content / pinned / importance / expiresAt；expiresAt=0 表示清空过期时间） */
export function updateMemory(
  agentId: string,
  memoryId: string,
  patch: { content?: string; pinned?: boolean; importance?: number; expiresAt?: number },
): Promise<AgentMemory> {
  return request(`/agents/${agentId}/memories/${memoryId}`, { method: 'PUT', body: patch })
}

export function deleteMemory(agentId: string, memoryId: string): Promise<void> {
  return request(`/agents/${agentId}/memories/${memoryId}`, { method: 'DELETE' })
}

export function clearMemories(agentId: string): Promise<void> {
  return request(`/agents/${agentId}/memories`, { method: 'DELETE' })
}
