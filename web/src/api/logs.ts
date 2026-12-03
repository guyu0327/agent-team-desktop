import { request } from './http'

export interface AppLogItem {
  id: string
  type: string
  conversationId: string | null
  agentId: string | null
  content: string
  createdAt: number
}

export interface AppLogPage {
  list: AppLogItem[]
  hasMore: boolean
}

export function listLogs(params: {
  type?: string
  from?: number
  to?: number
  page?: number
  pageSize?: number
}): Promise<AppLogPage> {
  const query = new URLSearchParams()
  if (params.type) query.set('type', params.type)
  if (params.from != null) query.set('from', String(params.from))
  if (params.to != null) query.set('to', String(params.to))
  query.set('page', String(params.page ?? 1))
  query.set('pageSize', String(params.pageSize ?? 50))
  return request(`/logs?${query.toString()}`)
}

// ---------- 采集设置：开关 + 类型白名单（空数组＝采集全部） ----------

export interface LogCollectSettings {
  enabled: boolean
  types: string[]
}

export function getLogCollectSettings(): Promise<LogCollectSettings> {
  return request('/logs/settings')
}

export function updateLogCollectSettings(enabled: boolean, types: string[]): Promise<LogCollectSettings> {
  return request('/logs/settings', { method: 'PUT', body: { enabled, types } })
}

// ---------- 手动清理：types 空＝全部类型，olderThanDays 空＝不限时间 ----------

export function cleanupLogs(types: string[], olderThanDays: number | null): Promise<{ removed: number }> {
  return request('/logs/cleanup', { method: 'POST', body: { types, olderThanDays } })
}

/** 清理量预估：与清理同口径，只数不删 */
export function estimateCleanup(types: string[], olderThanDays: number | null): Promise<{ count: number }> {
  return request('/logs/cleanup-estimate', { method: 'POST', body: { types, olderThanDays } })
}
