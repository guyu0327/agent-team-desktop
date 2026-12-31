import { request } from './http'

export interface DocumentInspect {
  name: string
  format: string
  size: number
  pages: number
  scanned: boolean
  charCount: number
  outline: string[]
  preview: string
  /** 扫描版 PDF 预渲染的前几页 PNG 缓存路径（走 fsContentUrl 展示） */
  imagePaths: string[]
}

/** 解析文档附件并返回元数据 / 大纲 / 预览文本（结果按文件内容哈希缓存） */
export function inspectDocument(path: string): Promise<DocumentInspect> {
  return request('/documents/inspect', { method: 'POST', body: { path } })
}
