/** 模型能力目录（models.dev 快照）管理接口：状态 / 立即刷新 / 重置为内置 */
import { request } from './http'

export interface ModelCatalogStatus {
  count: number
  generated: string
  /** true=来自运行时自动刷新（用户目录快照）；false=随版本内置 */
  overrideActive: boolean
}

/** 目录单条条目：id=小写规范名；efforts=官方档位集（低→高有序）；budget=官方预算区间 [min,max]（null=无）；
 * context/output=官方上下文与最大输出 token 上限（null=未知）；inputMods=除文本外的输入模态；
 * toolCall=是否支持函数调用、temperature=是否接受温度参数（null=官方未标注）；releaseDate=官方发布日期（null=未知）；
 * priceIn/priceOut=每百万 tokens 输入/输出价格（美元，null=官方未标价） */
export interface ModelCatalogEntry {
  id: string
  reasoning: boolean
  efforts: string[]
  budget: number[] | null
  context: number | null
  output: number | null
  inputMods: string[] | null
  toolCall: boolean | null
  temperature: boolean | null
  releaseDate: string | null
  priceIn: number | null
  priceOut: number | null
}

export function getModelCatalogStatus(): Promise<ModelCatalogStatus> {
  return request('/model-catalog/status')
}

/** 全量条目（按 id 字典序）：规格库页列表展示 */
export function getModelCatalogEntries(): Promise<ModelCatalogEntry[]> {
  return request('/model-catalog/entries')
}

/** 立即刷新：后端拉取并瘦身写盘；失败抛 ApiError（消息短） */
export function refreshModelCatalog(): Promise<ModelCatalogStatus> {
  return request('/model-catalog/refresh', { method: 'POST' })
}

/** 重置：删除运行时快照，回落随版本内置目录 */
export function resetModelCatalog(): Promise<ModelCatalogStatus> {
  return request('/model-catalog/reset', { method: 'POST' })
}
