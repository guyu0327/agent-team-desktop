import type { WorkspaceSettings } from '@/types'
import { request } from './http'

export function getWorkspaceSettings(): Promise<WorkspaceSettings> {
  return request('/settings/workspace')
}

export function updateWorkspaceSettings(
  root: string,
  extraDirs: string[],
  migrate = false,
): Promise<WorkspaceSettings> {
  return request('/settings/workspace', { method: 'PUT', body: { root, extraDirs, migrate } })
}

/** 主工作区迁移进度（迁移走后台线程，前端轮询直到 done/failed） */
export interface WorkspaceMigrateProgress {
  running: boolean
  done: boolean
  failed: boolean
  totalBytes: number
  copiedBytes: number
  error?: string | null
}

export function getWorkspaceMigrateProgress(): Promise<WorkspaceMigrateProgress> {
  return request('/settings/workspace/migrate')
}

export interface CoordinationLimits {
  overallMinutes: number
  memberMinutes: number
  idleMinutes: number
}

export function getCoordinationLimits(): Promise<CoordinationLimits> {
  return request('/settings/coordination')
}

export function updateCoordinationLimits(overallMinutes: number, memberMinutes: number, idleMinutes: number): Promise<CoordinationLimits> {
  return request('/settings/coordination', { method: 'PUT', body: { overallMinutes, memberMinutes, idleMinutes } })
}

/** 网络代理：直接连接(direct)/跟随系统(system)/手动配置(manual)，修改即时生效 */
export interface OutboundProxy {
  mode: 'direct' | 'system' | 'manual'
  address: string
}

export function getOutboundProxy(): Promise<OutboundProxy> {
  return request('/settings/outbound-proxy')
}

export function updateOutboundProxy(mode: OutboundProxy['mode'], address = ''): Promise<OutboundProxy> {
  return request('/settings/outbound-proxy', { method: 'PUT', body: { mode, address } })
}

export interface ContextCompression {
  enabled: boolean
  budgetChars: number
}

export function getContextCompression(): Promise<ContextCompression> {
  return request('/settings/context-compression')
}

export function updateContextCompression(enabled: boolean, budgetChars: number): Promise<ContextCompression> {
  return request('/settings/context-compression', { method: 'PUT', body: { enabled, budgetChars } })
}

/** 界面语言（zh/en）：同步给后端，智能体的回复语言跟随此设置 */
export function setSystemLanguage(language: 'zh' | 'en'): Promise<{ language: string }> {
  return request('/settings/language', { method: 'PUT', body: { language } })
}

/** 浏览器自动化设置：headless=false 时弹出真实浏览器窗口供用户围观 AI 操作；persistLogin 保持网站登录态；whitelist 域名免审批 */
export interface BrowserSettings {
  headless: boolean
  persistLogin: boolean
  whitelist: string[]
}

export function getBrowserSettings(): Promise<BrowserSettings> {
  return request('/settings/browser')
}

export function updateBrowserSettings(
  headless: boolean,
  persistLogin: boolean,
  whitelist: string[],
): Promise<BrowserSettings> {
  return request('/settings/browser', { method: 'PUT', body: { headless, persistLogin, whitelist } })
}

/** 工作区存储占用单项（全部类别均可清理） */
export interface StorageUsageItem {
  key: string
  cleanable: boolean
  bytes: number
  count: number
  oldest?: number | null
  newest?: number | null
  /** 「打开」按钮的目标目录（可清理类为其目录，登录态为其所在文件夹） */
  path: string
}

export interface StorageUsage {
  totalBytes: number
  items: StorageUsageItem[]
}

export function getStorageUsage(): Promise<StorageUsage> {
  return request('/storage/usage')
}

/** 单类占用：文件管理按类别并行拉取，先扫完的先上屏 */
export function getStorageUsageItem(category: string): Promise<StorageUsageItem> {
  return request(`/storage/usage?category=${encodeURIComponent(category)}`)
}

export interface StorageCleanupResult {
  deleted: number
  freedBytes: number
  categories: string[]
}

export function runStorageCleanup(categories: string[], olderThanDays?: number | null): Promise<StorageCleanupResult> {
  return request('/storage/cleanup', { method: 'POST', body: { categories, olderThanDays: olderThanDays ?? null } })
}

/** 清理量预估：同口径只扫不删 */
export function estimateStorageCleanup(categories: string[], olderThanDays?: number | null): Promise<StorageCleanupResult> {
  return request('/storage/estimate', { method: 'POST', body: { categories, olderThanDays: olderThanDays ?? null } })
}

/** 类别内单个文件明细（文件选择清理用），mtime 毫秒 */
export interface StorageFileEntry {
  name: string
  path: string
  bytes: number
  mtime: number
}

/** 类别内文件明细，按修改时间从旧到新 */
export function getStorageFiles(category: string): Promise<StorageFileEntry[]> {
  return request(`/storage/files?category=${encodeURIComponent(category)}`)
}

/** 按明确文件路径清理：仅白名单类别目录内的文件生效，其余被服务端静默跳过 */
export function cleanupStorageFiles(paths: string[]): Promise<StorageCleanupResult> {
  return request('/storage/cleanup-files', { method: 'POST', body: { paths } })
}

/** 自动清理设置：开关默认关（删除会弄坏引用被删文件的历史消息），retentionDays 保留天数 */
export interface StorageAutoSettings {
  enabled: boolean
  retentionDays: number
  lastRunDate?: string | null
  lastDeleted: number
  lastFreedBytes: number
}

export function getStorageSettings(): Promise<StorageAutoSettings> {
  return request('/storage/settings')
}

export function updateStorageSettings(enabled: boolean, retentionDays: number): Promise<StorageAutoSettings> {
  return request('/storage/settings', { method: 'PUT', body: { enabled, retentionDays } })
}

/** 本机键鼠操控：工具常驻（后台轮除外），每次操作弹审批卡；可在会话「工具授权」按会话开自动放行 */
