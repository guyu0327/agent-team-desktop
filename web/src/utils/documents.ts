/** 文档解析支持的扩展名（与后端 DocumentService 保持一致） */
const DOC_EXTENSIONS = ['pdf', 'docx', 'xlsx', 'pptx', 'csv', 'txt', 'md', 'markdown']

export function documentExt(path: string): string {
  const name = path.replace(/\\/g, '/').split('/').pop() ?? ''
  const dot = name.lastIndexOf('.')
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase()
}

export function isDocumentPath(path: string): boolean {
  return DOC_EXTENSIONS.includes(documentExt(path))
}

export function documentTypeLabel(path: string): string {
  const ext = documentExt(path)
  if (ext === 'md' || ext === 'markdown') return 'MD'
  return ext.toUpperCase()
}
