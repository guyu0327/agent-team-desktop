import type { ModelPresetProtocol } from '@/types'

/**
 * 模型地址统一推导：与后端 ModelEndpointResolver 同源规则，
 * 覆盖域名直达、带版本前缀、任意业务前缀与直接粘贴完整端点等写法。
 */
export interface UrlParts {
  origin: string
  path: string
  query: string
}

function parseUrl(raw: string): UrlParts {
  let s = (raw ?? '').trim()
  let query = ''
  const qi = s.indexOf('?')
  if (qi >= 0) {
    query = s.slice(qi + 1)
    s = s.slice(0, qi)
  }
  const hi = s.indexOf('#')
  if (hi >= 0) {
    s = s.slice(0, hi)
  }
  let origin: string
  let path: string
  const schemeIdx = s.indexOf('://')
  if (schemeIdx >= 0) {
    const authStart = schemeIdx + 3
    const slash = s.indexOf('/', authStart)
    if (slash < 0) {
      origin = s
      path = ''
    } else {
      origin = s.slice(0, slash)
      path = s.slice(slash)
    }
  } else {
    const slash = s.indexOf('/')
    if (slash < 0) {
      origin = s
      path = ''
    } else {
      origin = s.slice(0, slash)
      path = s.slice(slash)
    }
  }
  return { origin, path: normalizePath(path), query }
}

function querySuffix(query: string): string {
  return query ? `?${query}` : ''
}

function stripTrailingSlashes(input: string): string {
  let p = input
  while (p.length > 1 && p.endsWith('/')) {
    p = p.slice(0, -1)
  }
  return p
}

function normalizePath(path: string): string {
  if (!path) return ''
  let p = path
  if (!p.startsWith('/')) p = `/${p}`
  p = stripTrailingSlashes(p)
  return p === '/' ? '' : p
}

export function isHttpUrl(value: string): boolean {
  const v = (value ?? '').trim().toLowerCase()
  return v.startsWith('http://') || v.startsWith('https://')
}

export function resolveAnthropicBase(baseUrl: string): string {
  const u = parseUrl(baseUrl)
  let path = normalizePath(u.path)
  if (path.endsWith('/v1/messages')) {
    path = stripTrailingSlashes(path.slice(0, -'/v1/messages'.length))
  } else if (path.endsWith('/messages')) {
    path = stripTrailingSlashes(path.slice(0, -'/messages'.length))
    if (path.endsWith('/v1')) path = stripTrailingSlashes(path.slice(0, -'/v1'.length))
  } else if (path.endsWith('/v1')) {
    path = stripTrailingSlashes(path.slice(0, -'/v1'.length))
  }
  return u.origin + path + querySuffix(u.query)
}

export function resolveGeminiBase(baseUrl: string): string {
  const u = parseUrl(baseUrl)
  let path = normalizePath(u.path)
  const fullModels = path.indexOf('/v1beta/models')
  if (fullModels >= 0) {
    path = stripTrailingSlashes(path.slice(0, fullModels))
  } else if (path.endsWith('/v1beta')) {
    path = stripTrailingSlashes(path.slice(0, -'/v1beta'.length))
  }
  return u.origin + path + querySuffix(u.query)
}

/** 模型列表地址推导（与后端 ModelEndpointResolver.resolveModelsUrl 保持一致；空地址或非 http(s) 返回空串） */
export function resolveModelsUrlPreview(
  protocol: ModelPresetProtocol | string,
  baseUrl: string,
  explicitModelsUrl = '',
): string {
  const explicit = (explicitModelsUrl ?? '').trim()
  if (explicit) return explicit
  const raw = (baseUrl ?? '').trim()
  if (!raw || !isHttpUrl(raw)) return ''
  if (protocol === 'gemini-chat') return `${resolveGeminiBase(raw)}/v1beta/models`
  if (protocol === 'anthropic-chat') return `${resolveAnthropicBase(raw)}/v1/models`
  const u = parseUrl(raw)
  if (protocol === 'openai-chat') {
    let path = normalizePath(u.path)
    if (path.endsWith('/chat/completions')) {
      path = stripTrailingSlashes(path.slice(0, -'/chat/completions'.length))
    }
    const root = path === '' || path === '/'
    return u.origin + path + (root ? '/v1/models' : '/models') + querySuffix(u.query)
  }
  // 文生图等非对话协议：与后端一致，从路径中最后一个版本段截断后拼 /models，无版本段补 /v1/models
  const base = u.origin + normalizePath(u.path)
  const re = /\/v\d+/g
  let end = -1
  let m: RegExpExecArray | null
  while ((m = re.exec(base))) end = m.index + m[0].length
  if (end > 0) return base.slice(0, end) + '/models' + querySuffix(u.query)
  return base + '/v1/models' + querySuffix(u.query)
}
