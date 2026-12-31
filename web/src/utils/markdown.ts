import MarkdownIt from 'markdown-it'
import hljs from 'highlight.js/lib/core'
import { t } from '@/i18n'
import { copyText } from '@/utils/clipboard'
import { openLocalPath } from '@/api/desktop'
import { showToast } from '@/composables/toast'
import { fsContentUrl, isImagePath } from '@/utils/image'

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: true,
})

// 外部 http(s) 链接统一新窗口打开（主进程 setWindowOpenHandler 转系统浏览器），
// 绝不在应用窗口内原地跳转顶掉界面；本地路径目标（渲染前已换成占位令牌）转成可点
// .file-link span（与正文路径链接一致，点击走 openLocalPath）；其它协议/相对目标保留
// 原标签但由点击委托与主进程 will-navigate 兜底拦截，不顶掉应用窗口。
const defaultLink = md.renderer.rules.link_open
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const href = String(token.attrGet('href') ?? '')
  const localPath = resolveDestToken(href, env)
  if (localPath) {
    // 开关标签都改成 span：markdown-it 的 link_close 默认规则按 token.tag 输出闭合标签
    token.tag = 'span'
    let depth = 0
    for (let i = idx; i < tokens.length; i++) {
      const t = tokens[i]
      if (t.type === 'link_open') depth++
      else if (t.type === 'link_close') {
        depth--
        if (depth === 0) {
          t.tag = 'span'
          break
        }
      }
    }
    token.attrs = (token.attrs ?? []).filter((attr) => attr[0] !== 'href')
    token.attrSet('class', 'file-link')
    token.attrSet('data-path', localPath)
    token.attrSet('title', `${localPath}（${t('chat.toolOpenHint')}）`)
    return self.renderToken(tokens, idx, options)
  }
  if (/^https?:/i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return defaultLink ? defaultLink(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
}

// 工作区图片路径（智能体生成的图片等）在气泡内经 /api/fs/content 展示；http 外链保持原样。
// 本地图片目标在渲染前已被换成 ASCII 占位令牌（含空格/括号/反斜杠/file:// 的写法都走这里），
// 从 env 还原出原始本地路径再编码成服务端地址，避免 markdown-it 对路径做转义/百分号编码。
const defaultImage = md.renderer.rules.image
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  let src = String(token.attrGet('src') ?? '')
  const tokenPath = resolveDestToken(src, env)
  if (tokenPath !== null) {
    if (!isImagePath(tokenPath)) {
      // 图片语法指向本地非图片文件（pdf/文档等）：降级为可点文件链接，展示 alt 或路径
      const label = (token.content || tokenPath).trim() || tokenPath
      return `<span class="file-link" data-path="${escapeAttr(tokenPath)}" title="${escapeAttr(`${tokenPath}（${t('chat.toolOpenHint')}）`)}">${escapeHtmlText(label)}</span>`
    }
    token.attrSet('src', fsContentUrl(tokenPath))
    return defaultImage ? defaultImage(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
  }
  if (src && !/^(https?:|data:)/i.test(src)) {
    // 相对图片路径（未转令牌）与遗漏的 file://：markdown-it 已把非 ASCII 百分号编码，
    // 先还原成原始路径再交给 /api/fs/content
    if (/^file:\/\//i.test(src)) {
      const p = fileUrlToLocalPath(src)
      if (p && isImagePath(p)) token.attrSet('src', fsContentUrl(p))
    } else {
      try {
        src = decodeURIComponent(src)
      } catch {
        // 含裸 % 的非编码路径，保持原样
      }
      if (isImagePath(src)) token.attrSet('src', fsContentUrl(src))
    }
  }
  return defaultImage ? defaultImage(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
}

// —— 代码块：语法高亮 + 顶栏（语言标签 + 复制按钮）——
// fence 与缩进 code_block 两种来源统一包进 .code-block 结构；高亮按语言标签走
// highlight.js（未标注/未注册语言/超长代码按纯文本渲染，流式期间重算成本可控）；
// 复制与文件路径的点击由模块加载时安装一次的 document 事件委托处理
// （气泡/技能页等所有渲染点免各自挂监听，流式回复重渲染重建 DOM 也不受影响）。
// 样式见 global.scss 的 .code-block / .hljs-* / .file-link 段。

// 常用语言按需注册（全量包约 1MB，按需组合 ~200KB）；各语言模块自带的常用别名
// （js/ts/py/sh/yml/html/md/cs/golang 等）在 registerLanguage 时一并生效
import javascript from 'highlight.js/lib/languages/javascript'
import typescript from 'highlight.js/lib/languages/typescript'
import python from 'highlight.js/lib/languages/python'
import java from 'highlight.js/lib/languages/java'
import json from 'highlight.js/lib/languages/json'
import xml from 'highlight.js/lib/languages/xml'
import css from 'highlight.js/lib/languages/css'
import scss from 'highlight.js/lib/languages/scss'
import less from 'highlight.js/lib/languages/less'
import bash from 'highlight.js/lib/languages/bash'
import powershell from 'highlight.js/lib/languages/powershell'
import sql from 'highlight.js/lib/languages/sql'
import yaml from 'highlight.js/lib/languages/yaml'
import ini from 'highlight.js/lib/languages/ini'
import markdown from 'highlight.js/lib/languages/markdown'
import diff from 'highlight.js/lib/languages/diff'
import go from 'highlight.js/lib/languages/go'
import rust from 'highlight.js/lib/languages/rust'
import php from 'highlight.js/lib/languages/php'
import ruby from 'highlight.js/lib/languages/ruby'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import kotlin from 'highlight.js/lib/languages/kotlin'
import swift from 'highlight.js/lib/languages/swift'
import dockerfile from 'highlight.js/lib/languages/dockerfile'

hljs.registerLanguage('javascript', javascript)
hljs.registerLanguage('typescript', typescript)
hljs.registerLanguage('python', python)
hljs.registerLanguage('java', java)
hljs.registerLanguage('json', json)
hljs.registerLanguage('xml', xml)
hljs.registerLanguage('css', css)
hljs.registerLanguage('scss', scss)
hljs.registerLanguage('less', less)
hljs.registerLanguage('bash', bash)
hljs.registerLanguage('powershell', powershell)
hljs.registerLanguage('sql', sql)
hljs.registerLanguage('yaml', yaml)
hljs.registerLanguage('ini', ini)
hljs.registerLanguage('markdown', markdown)
hljs.registerLanguage('diff', diff)
hljs.registerLanguage('go', go)
hljs.registerLanguage('rust', rust)
hljs.registerLanguage('php', php)
hljs.registerLanguage('ruby', ruby)
hljs.registerLanguage('c', c)
hljs.registerLanguage('cpp', cpp)
hljs.registerLanguage('csharp', csharp)
hljs.registerLanguage('kotlin', kotlin)
hljs.registerLanguage('swift', swift)
hljs.registerLanguage('dockerfile', dockerfile)

// 框架语言没有、实战里常见的手动别名
const EXTRA_ALIASES: Record<string, string> = {
  cmd: 'ini',
  bat: 'ini',
  batch: 'ini',
  toml: 'ini',
  vue: 'xml',
  jsx: 'javascript',
  kts: 'kotlin',
  postgres: 'sql',
  postgresql: 'sql',
  sqlite: 'sql',
  mysql: 'sql',
}

/** 超过此字符数的高亮请求按纯文本渲染：流式期间每个 delta 都会重算，防大代码块卡顿 */
const HIGHLIGHT_MAX_CHARS = 30000

function resolveLang(lang: string): string {
  if (!lang) return ''
  if (hljs.getLanguage(lang)) return lang
  const mapped = EXTRA_ALIASES[lang]
  return mapped && hljs.getLanguage(mapped) ? mapped : ''
}

const defaultFence = md.renderer.rules.fence
md.renderer.rules.fence = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const lang = (token.info || '').trim().split(/\s+/)[0].toLowerCase()
  const inner = renderCodeInner(tokens, idx, options, env, self)
  return wrapCodeBlock(inner, lang)
}

const defaultCodeBlock = md.renderer.rules.code_block
md.renderer.rules.code_block = (tokens, idx, options, env, self) => {
  const inner = defaultCodeBlock
    ? defaultCodeBlock(tokens, idx, options, env, self)
    : self.renderToken(tokens, idx, options)
  return wrapCodeBlock(inner, '')
}

// @types/markdown-it 为 export = 赋值式模块，默认导入拿不到 Token/Options 命名空间，
// 借规则函数参数元组推导出签名供辅助函数复用
type RenderRuleParams = Parameters<NonNullable<typeof md.renderer.rules.fence>>

/** 有语言标注且已注册且不超长 → highlight.js 高亮输出；否则按原样纯文本 */
function renderCodeInner(...[tokens, idx, options, env, self]: RenderRuleParams): string {
  const token = tokens[idx]
  const lang = (token.info || '').trim().split(/\s+/)[0].toLowerCase()
  const resolved = resolveLang(lang)
  const code = token.content ?? ''
  if (!resolved || code.length > HIGHLIGHT_MAX_CHARS) {
    return defaultFence ? defaultFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
  }
  try {
    const html = hljs.highlight(code, { language: resolved, ignoreIllegals: true }).value
    return `<pre><code class="hljs language-${escapeAttr(resolved)}">${html}</code></pre>`
  } catch {
    return defaultFence ? defaultFence(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
  }
}

function escapeAttr(value: string): string {
  return value.replace(/[&<>"']/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')
}

const COPY_ICON_SVG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
  + 'stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/>'
  + '<path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>'

function wrapCodeBlock(inner: string, lang: string): string {
  const title = escapeAttr(t('chat.copy'))
  const langHtml = lang ? `<span class="code-lang">${escapeAttr(lang)}</span>` : ''
  return (
    `<div class="code-block"><div class="code-head">${langHtml}`
    + `<button type="button" class="code-copy-btn" title="${title}" aria-label="${title}">`
    + `${COPY_ICON_SVG}<span class="copy-tip"></span></button></div>${inner}</div>`
  )
}

// —— 本地路径与文件链接 ——
// 识别范围对齐成熟客户端做法（本地 file:// 与 :行号/#L行后缀；路径需完整、宁可不链也不误链；
// 代码块/行内代码与 Markdown 目标内不参与正文识别）：
// 1) 正文裸路径：Windows 绝对路径（盘符 + 至少一段）、双引号包裹的带空格 Windows 路径、
//    UNC 网络路径（\\server\share\file 至少三段）与 POSIX 绝对路径（至少两段）；
// 2) 正文裸 file:// URL 转可点本地链接（展示原文，点击打开解码后的本地路径）；
// 3) Markdown 图片/链接目标里的本地路径（支持带空格、括号、反斜杠、file://、行号后缀）
//    在渲染前替换成 ASCII 占位令牌，由图片/链接渲染规则还原——避免 markdown-it 把
//    `\.` 当转义吃掉、把路径百分号编码或拒绝 file: 协议。
// 段内排除 Markdown 语法字符（[]）、反引号与中文句读/括号，防止路径吞进后面的中文正文或
// 拆散 Markdown 链接语法；URL 区间（含 query 里的 /a/b/c）与 Markdown 目标区间内的命中跳过。
const WIN_PATH_RE = /[A-Za-z]:[\\/](?:[^\s\\\/:"'<>|*?`\[\]，。；：！？、（）【】「」『』]+[\\/])*[^\s\\\/:"'<>|*?`\[\]，。；：！？、（）【】「」『』]*/
const POSIX_PATH_RE = /\/(?:[\w.\-]+\/)+[\w.\-]+/
const QUOTED_WIN_PATH_RE = /"[A-Za-z]:[\\/][^"\n]+"/
const UNC_PATH_RE = /\\\\[\w.\-]+(?:[\\/][^\s\\\/:"'<>|*?`\[\]，。；：！？、（）【】「」『』]+){2,}/
const FILE_URL_RE = /file:\/\/[^\s<>"'`，。；：！？、（）【】「」『』]+/gi
// 顺序：file:// 最前（整条吃掉，避免内部盘符/路径片段被截走）；引号路径其次（先吃整段含空格）
const PATH_COMBINED_RE = new RegExp(
  `${FILE_URL_RE.source}|${QUOTED_WIN_PATH_RE.source}|${WIN_PATH_RE.source}|${UNC_PATH_RE.source}|${POSIX_PATH_RE.source}`, 'gi')
/** 文本节点可能含路径的快速预筛，避免对每个文本节点都跑完整正则 */
const PATH_QUICK_RE = /file:\/\/|[A-Za-z]:[\\/]|\/[\w.\-]+\/|\\\\[\w.\-]+|"[A-Za-z]:[\\/]/i

// —— URL 区间 ——
// 网址内部的「路径样」片段一律不算本地路径：query 参数值（?redirect=/a/b/c）、ftp 直链的
// 路径段都形似本地路径，不整体排除就会把链接截成两半。区间只用于抑制路径匹配，按
// linkify 的收尾口径裁掉末尾标点与不成对的闭括号（中文句读/全角括号不进 URL 字符类，
// URL 后的中文正文与路径不会被整段吞掉）。file:// 单独走本地文件链接，不算普通 URL。
const URL_SCAN_RE = /\b(?:https?|ftp):\/\/[^\s<>"'`，。；：！？、（）【】「」『』]+|\bwww\.[^\s<>"'`，。；：！？、（）【】「」『』]+/gi

function trimUrlTail(raw: string): string {
  let s = raw
  const pairs: Record<string, string> = { ')': '(', ']': '[', '}': '{' }
  while (s) {
    const last = s[s.length - 1]
    if (/[.,;:!?]/.test(last)) {
      s = s.slice(0, -1)
      continue
    }
    const open = pairs[last]
    if (open) {
      let closeCount = 0
      let openCount = 0
      for (const ch of s) {
        if (ch === last) closeCount++
        else if (ch === open) openCount++
      }
      if (closeCount > openCount) {
        s = s.slice(0, -1)
        continue
      }
    }
    break
  }
  return s
}

function collectUrlRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  if (!/(?:https?|ftp):\/\/|\bwww\./i.test(text)) {
    return ranges
  }
  URL_SCAN_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = URL_SCAN_RE.exec(text))) {
    const trimmed = trimUrlTail(m[0])
    if (trimmed) {
      ranges.push([m.index, m.index + trimmed.length])
    }
  }
  return ranges
}

function inRanges(ranges: Array<[number, number]>, pos: number): boolean {
  for (const r of ranges) {
    if (pos >= r[0] && pos < r[1]) {
      return true
    }
  }
  return false
}

function overlapsRanges(ranges: Array<[number, number]>, start: number, end: number): boolean {
  for (const r of ranges) {
    if (start < r[1] && end > r[0]) {
      return true
    }
  }
  return false
}

/** 匹配结果收尾要裁掉的标点与分隔符 */
const PATH_TAIL_TRIM_RE = /[.,;:!？?。，；）)】」』"'›>]+$|[\\/]+$/;

function trimPathMatch(raw: string): string {
  let p = raw
  // 剥掉成对包裹的引号（"C:\a b\c.txt"）：首尾同为引号时各剥一层
  if (p.length > 2 && /^["']/.test(p) && p[0] === p[p.length - 1]) {
    p = p.slice(1, -1)
  }
  return p.replace(PATH_TAIL_TRIM_RE, '')
}

/** 成对括号：开括号 → 对应闭括号（全角/ASCII） */
const BRACKET_PAIRS: Record<string, string> = { '（': '）', '(': ')', '【': '】', '「': '」', '『': '』' }

/**
 * 路径被括号包裹时（（D:\a\b）下…），终段字符类不排中文/全角标点，匹配会吞进
 * 闭括号后的正文（全角括号已排除后一般不会进入此分支，ASCII 括号仍需要）。文本在命中点前
 * 紧邻开括号且命中内含对应闭括号时，在最后一个闭括号处截断——括号已闭合即路径完整
 * （截断后的中文是正文不是路径延续，调用方据此跳过「尾部贴中文」拒判）。
 */
function cutWrappedBracket(match: string, text: string, start: number): { path: string; complete: boolean } {
  const close = start > 0 ? BRACKET_PAIRS[text[start - 1]] : undefined
  if (!close) {
    return { path: match, complete: false }
  }
  const last = match.lastIndexOf(close)
  if (last <= 0 || last === match.length - 1) {
    return { path: match, complete: false }
  }
  return { path: match.slice(0, last), complete: true }
}

/** 正文裸路径命中后的拆分结果：path 为可点路径，prefix/suffix 为命中里原样还给正文的字符 */
interface ProsePathMatch {
  path: string
  prefix: string
  suffix: string
}

/**
 * 正文裸路径命中判定（protectRawPaths 与 replacePathsInTextNode 共用同一口径，避免占位与
 * 链接识别分叉）：前邻 \w 或 / 跳过（日期/比例斜杠序列、URL 路径段）；括号包裹先截断；
 * 尾部紧贴 CJK 的截断片段跳过；扩展名后紧贴 CJK（D:\a.txt中即可）判为路径吞进正文跳过。
 */
function extractProsePath(match: string, text: string, start: number): ProsePathMatch | null {
  if (start > 0 && /[\w/]/.test(text[start - 1])) {
    return null
  }
  const cut = cutWrappedBracket(match, text, start)
  if (!cut.complete) {
    // POSIX 段类不含中文，中文目录路径会在 CJK 处截断成错误片段（./files/AI新闻/… → /files/AI、
    // /home/user/报告 → /home/user）：命中尾部紧贴中文或「分隔符+中文」即视为截断误报整段跳过，
    // 宁可不出链接也不给点开报错的假路径
    const rest = text.slice(start + match.length)
    if (/^[一-鿿]/.test(rest) || /^[\\/][一-鿿]/.test(rest)) {
      return null
    }
  }
  const rawPath = cut.path
  // Windows 路径允许中文，但「扩展名 + 中文正文」紧贴（D:\work\a.txt中即可）是路径吞进正文；
  // 中文目录路径本身（无 ASCII 扩展名）不受影响
  if (/\.[A-Za-z0-9]{1,10}[一-鿿]+$/.test(rawPath)) {
    return null
  }
  // 通配符（D:/work/*a*/b.txt）不是真实路径：命中后紧跟 * / ? 视为 glob，不链半截目录
  const nextChar = text[start + match.length]
  if (nextChar === '*' || nextChar === '?') {
    return null
  }
  // 命中后紧跟空白 + 形似路径延续的 token（含分隔符或带扩展名的文件名）：无引号带空格的
  // 路径被空格截成了半截（/home/user/My Docs/a.txt → /home/user/My、D:\a\My Folder\x），
  // 宁可不链也不给点开报错的半截路径
  const cont = text.slice(start + match.length).match(/^\s+([^\s，。；：！？、（）【】「」『』]+)/)
  if (cont && (/[\\/]/.test(cont[1]) || /^[^\\/]+\.(?:[A-Za-z0-9]{1,10})$/.test(cont[1]))) {
    return null
  }
  const path = trimPathMatch(rawPath)
  if (!path || !isUsableProsePath(path)) {
    return null
  }
  const idx = rawPath.indexOf(path)
  if (idx < 0) {
    return null
  }
  return {
    path,
    prefix: match.slice(0, idx),
    suffix: match.slice(idx + path.length),
  }
}

// —— 本地目标归一 ——

function safeDecodePercent(value: string): string {
  if (!/%[0-9A-Fa-f]{2}/.test(value)) {
    return value
  }
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** file:// URL → 本地路径（支持 file:///D:/…、file:///home/…、file://localhost/…、file://D:/…；带远程主机名的拒绝） */
function fileUrlToLocalPath(raw: string): string | null {
  const trimmed = raw.trim()
  if (!/^file:\/\//i.test(trimmed)) {
    return null
  }
  let s = trimmed.replace(/^file:\/\//i, '')
  // 查询串/锚点不属于路径（#L42 行号也一并去掉，打开路径不依赖行号）
  s = s.replace(/[?#].*$/, '')
  if (/^localhost[\\/]/i.test(s)) {
    s = s.slice('localhost'.length)
  } else if (s.startsWith('/') || /^[A-Za-z]:[\\/]/.test(s) || /^\\\\/.test(s)) {
    // 无主机名，继续
  } else {
    return null
  }
  // file:///D:/… 的 URL pathname 以 / 开头，Windows 盘符前的前导斜杠去掉
  if (/^\/[A-Za-z]:[\\/]/.test(s)) {
    s = s.slice(1)
  }
  s = safeDecodePercent(s)
  const cleaned = stripLocationSuffix(s).trim()
  return cleaned || null
}

/** 正文/目标路径是否带可点内容：盘符路径至少一段（D:/a.png 合法，D:/ 根拒绝）、
 *  POSIX/UNC 至少含内层分隔符；D:a 这种盘符相对路径不认 */
function isUsableProsePath(path: string): boolean {
  if (/^[A-Za-z]:[\\/]/.test(path)) {
    return /^[A-Za-z]:[\\/].+/.test(path)
  }
  return /[\\/]/.test(path)
}

/** 去掉成熟客户端同口径的行号/锚点后缀：path:12、path:12:3、path:12-20、path#L12C3-L14、path#section */
function stripLocationSuffix(path: string): string {
  let s = path.replace(/#.*$/, '')
  s = s.replace(/:\d+(?::\d+)?(?:[-–]\d+(?::\d+)?)?$/, '')
  return s
}

/** 是否为 Markdown 目标里的本地路径（绝对路径：盘符 / POSIX 多段 / UNC 至少 server+share） */
function isLocalDestPath(path: string): boolean {
  if (!path || path.startsWith('~')) {
    return false
  }
  if (/^[A-Za-z]:[\\/]/.test(path)) {
    return true
  }
  if (/^\\\\[^\\/\s]+[\\/][^\\/\s]+/.test(path)) {
    return true
  }
  // POSIX 绝对路径：至少两段（/tmp/ 这类文件夹也算；排除 //host 网络路径）
  if (/^\/(?!\/)[^/\n]+\/(?:[^/\n]+)?/.test(path)) {
    return true
  }
  return false
}

/** Markdown 目标原文 → 本地路径（file:// 解析、百分号解码、剥行号后缀）；非本地返回 null */
function parseLocalDest(raw: string): string | null {
  let s = raw.trim()
  if (!s) {
    return null
  }
  if (/^file:\/\//i.test(s)) {
    const p = fileUrlToLocalPath(s)
    return p && isLocalDestPath(p) ? p : null
  }
  s = stripLocationSuffix(safeDecodePercent(s)).trim()
  return isLocalDestPath(s) ? s : null
}

// —— Markdown 源码里的代码区间（围栏代码块 + 行内代码），目标改写与目标区间扫描都要跳过 ——

function findFencedCodeRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  let pos = 0
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos)
    const lineEnd = nl === -1 ? text.length : nl
    const line = text.slice(pos, lineEnd)
    const open = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (open && !(open[1][0] === '`' && line.slice(open[0].length).includes('`'))) {
      const char = open[1][0]
      const len = open[1].length
      let p = nl === -1 ? text.length : nl + 1
      let end = text.length
      while (p < text.length) {
        const e = text.indexOf('\n', p)
        const ln = e === -1 ? text.slice(p) : text.slice(p, e)
        const close = ln.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/)
        if (close && close[1][0] === char && close[1].length >= len) {
          end = e === -1 ? text.length : e + 1
          break
        }
        if (e === -1) {
          end = text.length
          break
        }
        p = e + 1
      }
      ranges.push([pos, end])
      pos = end
      continue
    }
    if (nl === -1) {
      break
    }
    pos = nl + 1
  }
  return ranges
}

function collectInlineCodeRanges(text: string, from: number, to: number, out: Array<[number, number]>): void {
  let i = from
  while (i < to) {
    if (text[i] !== '`') {
      i++
      continue
    }
    let runEnd = i
    while (runEnd < to && text[runEnd] === '`') {
      runEnd++
    }
    const len = runEnd - i
    // 行内代码不跨空行（段落边界），未闭合的反引号按普通字符处理
    let limit = to
    const blank = text.slice(runEnd, to).search(/\n[ \t]*\n/)
    if (blank >= 0) {
      limit = runEnd + blank
    }
    let j = runEnd
    let found = -1
    while (j < limit) {
      if (text[j] === '`') {
        let k = j
        while (k < limit && text[k] === '`') {
          k++
        }
        if (k - j === len) {
          found = k
          break
        }
        j = k
      } else {
        j++
      }
    }
    if (found !== -1) {
      out.push([i, found])
      i = found
    } else {
      i = runEnd
    }
  }
}

function findCodeRanges(text: string): Array<[number, number]> {
  const ranges = findFencedCodeRanges(text)
  const sorted = [...ranges].sort((a, b) => a[0] - b[0])
  let pos = 0
  for (const r of sorted) {
    if (r[0] > pos) {
      collectInlineCodeRanges(text, pos, r[0], ranges)
    }
    pos = Math.max(pos, r[1])
  }
  if (pos < text.length) {
    collectInlineCodeRanges(text, pos, text.length, ranges)
  }
  return ranges.sort((a, b) => a[0] - b[0])
}

// —— Markdown 图片/链接目标预处理 ——

interface MarkdownRenderEnv {
  [key: string]: unknown
  /** ASCII 占位令牌 → 归一后的本地路径 */
  localPaths: Map<string, string>
  tokenPrefix: string
  tokenCounter: number
  /** 正文路径占位用的私有区字符（选一个原文里没出现过的，防原文自带占位符冲突） */
  sentinel: string
}

function resolveDestToken(src: string, env: unknown): string | null {
  const e = env as MarkdownRenderEnv | undefined
  if (!e || !e.localPaths || !e.localPaths.has(src)) {
    return null
  }
  return e.localPaths.get(src) ?? null
}

function allocDestToken(env: MarkdownRenderEnv, path: string): string {
  const token = `${env.tokenPrefix}${env.tokenCounter++}`
  env.localPaths.set(token, path)
  return token
}

interface InlineDestination {
  destStart: number
  raw: string
  title: string
  closeParen: number
}

/**
 * 从 `(` 后解析 Markdown 内联目标。比标准语法宽容：裸目标允许空格（本地图片/路径常见，
 * 无引号标题时整段当路径），括号按层级配平，<...> 尖括号目标按原文取出，结尾可带
 * "title" / 'title' / (title)。
 */
function parseInlineDestination(text: string, openParenIdx: number): InlineDestination | null {
  let i = openParenIdx + 1
  while (i < text.length && (text[i] === ' ' || text[i] === '\t')) {
    i++
  }
  const destStart = i
  if (i >= text.length || text[i] === '\n' || text[i] === '\r') {
    return null
  }
  if (text[i] === '<') {
    let j = text.indexOf('>', i + 1)
    const nl = text.indexOf('\n', i + 1)
    if (j === -1 || (nl !== -1 && nl < j)) {
      return null
    }
    const raw = text.slice(i + 1, j)
    let k = j + 1
    let depth = 0
    let quote = ''
    let closeParen = -1
    while (k < text.length && text[k] !== '\n' && text[k] !== '\r') {
      const ch = text[k]
      if (quote) {
        if (ch === '\\') {
          k += 2
          continue
        }
        if (ch === quote) {
          quote = ''
        }
      } else if (ch === '"' || ch === "'") {
        quote = ch
      } else if (ch === '(') {
        depth++
      } else if (ch === ')') {
        if (depth === 0) {
          closeParen = k
          break
        }
        depth--
      }
      k++
    }
    if (closeParen === -1) {
      return null
    }
    return { destStart, raw, title: text.slice(j + 1, closeParen).trim(), closeParen }
  }
  let depth = 0
  let k = i
  let closeParen = -1
  while (k < text.length) {
    const ch = text[k]
    if (ch === '\n' || ch === '\r') {
      return null
    }
    if (ch === '\\' && k + 1 < text.length) {
      k += 2
      continue
    }
    if (ch === '(') {
      depth++
    } else if (ch === ')') {
      if (depth === 0) {
        closeParen = k
        break
      }
      depth--
    }
    k++
  }
  if (closeParen === -1) {
    return null
  }
  const inside = text.slice(destStart, closeParen)
  const titleMatch = inside.match(/^(.*?)\s+("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\((?:[^()\\]|\\.)*\))\s*$/)
  if (titleMatch && titleMatch[1].trim()) {
    return { destStart, raw: titleMatch[1].trim(), title: titleMatch[2], closeParen }
  }
  return { destStart, raw: inside.trim(), title: '', closeParen }
}

/** 兜底：URL 区间 / Markdown 目标区间判定（目标已换成令牌或保留外链/相对目标，均不参与正文路径识别） */
const MD_REF_DEF_RE = /^ {0,3}\[([^\]\n]+)\]:[ \t]*(<[^>\n]*>|\S+)([ \t]+(?:"[^"\n]*"|'[^'\n]*'|\([^)\n]*\)))?[ \t]*$/gm

function collectMdDestRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = []
  let idx = text.indexOf('](')
  while (idx !== -1) {
    const parsed = parseInlineDestination(text, idx + 1)
    if (parsed && parsed.closeParen > parsed.destStart) {
      ranges.push([parsed.destStart, parsed.closeParen])
      idx = text.indexOf('](', parsed.closeParen)
    } else {
      idx = text.indexOf('](', idx + 2)
    }
  }
  MD_REF_DEF_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = MD_REF_DEF_RE.exec(text))) {
    const colon = m[0].indexOf(']:') + 2
    const after = m[0].slice(colon)
    const ws = /^[ \t]*/.exec(after)?.[0] ?? ''
    const destStart = m.index + colon + ws.length
    ranges.push([destStart, destStart + m[2].length])
  }
  return ranges
}

function rewriteReferenceDefinitions(text: string, env: MarkdownRenderEnv): string {
  const codeRanges = findCodeRanges(text)
  const re = new RegExp(MD_REF_DEF_RE.source, 'gm')
  let out = ''
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (overlapsRanges(codeRanges, m.index, m.index + m[0].length)) {
      continue
    }
    const rawDest = m[2].startsWith('<') && m[2].endsWith('>') ? m[2].slice(1, -1) : m[2]
    const local = parseLocalDest(rawDest)
    if (!local) {
      continue
    }
    const colon = m[0].indexOf(']:') + 2
    const ws = /^[ \t]*/.exec(m[0].slice(colon))?.[0] ?? ''
    const token = allocDestToken(env, local)
    const newLine = m[0].slice(0, colon) + ws + token + (m[3] ?? '')
    out += text.slice(last, m.index) + newLine
    last = m.index + m[0].length
  }
  out += text.slice(last)
  return out
}

function isEscapedAt(text: string, pos: number): boolean {
  let backslashes = 0
  for (let i = pos - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++
  }
  return backslashes % 2 === 1
}

function codeRangeEndAt(ranges: Array<[number, number]>, pos: number): number {
  for (const r of ranges) {
    if (pos >= r[0] && pos < r[1]) {
      return r[1]
    }
    if (r[0] > pos) {
      break
    }
  }
  return -1
}

/** 扫描 `[...](dest)` 与嵌套写法（本地链接里嵌本地图片等）：逐字符找标签开括号，
 *  配平嵌套方括号找到闭括号，紧跟 `(` 才按目标解析；标签内的嵌套图片也会被扫到。 */
function rewriteInlineDestinations(text: string, env: MarkdownRenderEnv): string {
  const codeRanges = findCodeRanges(text)
  const replacements: Array<{ start: number; end: number; text: string }> = []
  let i = 0
  while (i < text.length) {
    const skipTo = codeRangeEndAt(codeRanges, i)
    if (skipTo !== -1) {
      i = skipTo
      continue
    }
    if (text[i] !== '[' || isEscapedAt(text, i)) {
      i++
      continue
    }
    let depth = 1
    let j = i + 1
    let close = -1
    while (j < text.length) {
      const skip = codeRangeEndAt(codeRanges, j)
      if (skip !== -1) {
        j = skip
        continue
      }
      const ch = text[j]
      if (ch === '\\') {
        j += 2
        continue
      }
      if (ch === '[') {
        depth++
      } else if (ch === ']') {
        depth--
        if (depth === 0) {
          close = j
          break
        }
      }
      j++
    }
    if (close === -1 || text[close + 1] !== '(') {
      i++
      continue
    }
    const parsed = parseInlineDestination(text, close + 1)
    if (!parsed || overlapsRanges(codeRanges, close + 1, parsed.closeParen)) {
      i++
      continue
    }
    const local = parseLocalDest(parsed.raw)
    if (!local) {
      i++
      continue
    }
    const token = allocDestToken(env, local)
    replacements.push({
      start: parsed.destStart,
      end: parsed.closeParen,
      text: token + (parsed.title ? ` ${parsed.title}` : ''),
    })
    i++
  }
  replacements.sort((a, b) => a.start - b.start)
  let out = ''
  let last = 0
  for (const r of replacements) {
    if (r.start < last) {
      continue
    }
    out += text.slice(last, r.start) + r.text
    last = r.end
  }
  out += text.slice(last)
  return out
}

function rewriteMarkdownDestinations(text: string, env: MarkdownRenderEnv): string {
  return rewriteInlineDestinations(rewriteReferenceDefinitions(text, env), env)
}

// —— 正文裸路径 / file:// ——

interface LocalMatch extends ProsePathMatch {
  /** 展示文本：普通路径即 path，file:// URL 为原文（点击用 path） */
  display: string
}

function resolveLocalMatch(match: string, text: string, start: number): LocalMatch | null {
  if (/^file:\/\//i.test(match)) {
    if (start > 0 && /\w/.test(text[start - 1])) {
      return null
    }
    const display = trimPathMatch(match)
    if (!display) {
      return null
    }
    // 扩展名后紧贴中文正文（file:///D:/a.png和…）同样判为吞进正文，宁可不链
    if (/\.[A-Za-z0-9]{1,10}[一-鿿]/.test(display)) {
      return null
    }
    const path = fileUrlToLocalPath(display)
    if (!path) {
      return null
    }
    return { path, display, prefix: '', suffix: match.slice(display.length) }
  }
  const extracted = extractProsePath(match, text, start)
  if (!extracted) {
    return null
  }
  return { path: extracted.path, display: extracted.path, prefix: extracted.prefix, suffix: extracted.suffix }
}

function replacePathsInTextNode(node: Text, doc: Document): void {
  const text = node.nodeValue ?? ''
  const urlRanges = collectUrlRanges(text)
  PATH_COMBINED_RE.lastIndex = 0
  const frag = doc.createDocumentFragment()
  let last = 0
  let changed = false
  let m: RegExpExecArray | null
  while ((m = PATH_COMBINED_RE.exec(text))) {
    // URL 区间内的「路径样」命中（query 参数值、ftp 直链的路径段）与 URL 里的 file:// 不算本地路径
    if (inRanges(urlRanges, m.index)) {
      continue
    }
    const resolved = resolveLocalMatch(m[0], text, m.index)
    if (!resolved) {
      continue
    }
    changed = true
    // 命中里未被链接吃掉的部分原样还给正文：括号截断的「）下…」与引号包裹的
    // 引号、尾部裁剪的标点都不能丢（命中按整段消费，只把 span 用到的子串变成链接）
    const prefix = text.slice(last, m.index) + resolved.prefix
    if (prefix) {
      frag.appendChild(doc.createTextNode(prefix))
    }
    const span = doc.createElement('span')
    span.className = 'file-link'
    span.dataset.path = resolved.path
    span.textContent = resolved.display
    span.setAttribute('title', `${resolved.path}（${t('chat.toolOpenHint')}）`)
    frag.appendChild(span)
    if (resolved.suffix) {
      frag.appendChild(doc.createTextNode(resolved.suffix))
    }
    last = m.index + m[0].length
  }
  if (!changed) {
    return
  }
  if (last < text.length) {
    frag.appendChild(doc.createTextNode(text.slice(last)))
  }
  node.parentNode?.replaceChild(frag, node)
}

function escapeHtmlText(value: string): string {
  return value.replace(/[&<>"]/g, (ch) =>
    ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : '&quot;')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** 选一个原文里没出现过的私有区字符作占位符包裹符，避免与原文/模型输出自带的 \uE000\uE001 冲突 */
function chooseSentinel(text: string): string {
  for (let cp = 0xe000; cp <= 0xf8ff; cp++) {
    const ch = String.fromCharCode(cp)
    if (!text.includes(ch)) {
      return ch
    }
  }
  return '\uE000'
}

/**
 * markdown-it 的反斜杠转义只认标点：路径里的 \. 等会被吃掉
 * （D:\ws\.agents\skills 渲染成 D:\ws.agents\skills，路径链接随之指错）。
 * 渲染前把原始路径整体摘成占位符，渲染后原样还原——路径文本不再被任何
 * markdown 规则改写（\. 转义、_file_ 强调、[段名] 引用等一并免疫）。
 * Markdown 目标已在更早一步换成占位令牌；这里的 destRanges 兜底跳过外链/相对目标，
 * 避免相对目标里的 /a/b 片段被占位拆坏。还原后的正文再走 linkifyFilePaths，与
 * 截断/拒判逻辑共用 extractProsePath 同一口径。
 */
function protectRawPaths(text: string, sentinel: string): { text: string; paths: string[] } {
  if (!PATH_QUICK_RE.test(text)) {
    return { text, paths: [] }
  }
  const urlRanges = collectUrlRanges(text)
  const destRanges = collectMdDestRanges(text)
  const paths: string[] = []
  const out = text.replace(PATH_COMBINED_RE, (match, ...args) => {
    const offset = args[args.length - 2] as number
    if (inRanges(urlRanges, offset)) {
      return match
    }
    if (overlapsRanges(destRanges, offset, offset + match.length)) {
      return match
    }
    const resolved = resolveLocalMatch(match, text, offset)
    if (!resolved) {
      return match
    }
    paths.push(resolved.display)
    return `${resolved.prefix}${sentinel}${paths.length - 1}${sentinel}${resolved.suffix}`
  })
  return { text: out, paths }
}

function restoreRawPaths(html: string, paths: string[], sentinel: string): string {
  if (!paths.length) {
    return html
  }
  const re = new RegExp(`${escapeRegExp(sentinel)}(\\d+)${escapeRegExp(sentinel)}`, 'g')
  return html.replace(re, (_, idx: string) => {
    const path = paths[Number(idx)]
    return path ? escapeHtmlText(path) : ''
  })
}

/** 渲染结果整体过一遍 DOM：文本节点里的本地路径转可点链接（流式重渲染整段重算，量级可承受） */
function linkifyFilePaths(html: string): string {
  if (typeof window === 'undefined' || !html || !PATH_QUICK_RE.test(html)) {
    return html
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, {
      acceptNode(n: Node): number {
        const parent = n.parentElement
        if (!parent || parent.closest('pre, code, a, .file-link')) {
          return NodeFilter.FILTER_REJECT
        }
        const s = n.nodeValue ?? ''
        return PATH_QUICK_RE.test(s) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT
      },
    })
    const hits: Text[] = []
    while (walker.nextNode()) {
      hits.push(walker.currentNode as Text)
    }
    for (const node of hits) {
      replacePathsInTextNode(node, doc)
    }
    return doc.body.innerHTML
  } catch {
    return html
  }
}

// —— 裸长链接紧凑显示 ——
// linkify 转出的裸 URL（链接文本就是地址本身）超过阈值时压缩为「域名/…/尾段」，
// 完整地址放悬浮 title，点击打开行为不变（href 原样）；[文字](url) 这类自拟
// 标签的链接不动。尾段取路径最后一段（去 query/锚点），超长再截——
// 图片直链不做内联等特殊处理：图片该用 markdown 图片语法，链接就是链接。
const COMPACT_URL_THRESHOLD = 64
const COMPACT_TAIL_MAX = 48

function compactBareLongLinks(html: string): string {
  if (typeof window === 'undefined' || !html) {
    return html
  }
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    for (const a of Array.from(doc.body.querySelectorAll('a'))) {
      const href = a.getAttribute('href') ?? ''
      if (!/^https?:/i.test(href) || href.length <= COMPACT_URL_THRESHOLD) {
        continue
      }
      // www. 开头的网址 linkify 生成的 href 带 http:// 前缀而文本没有，两种对齐都认
      const text = (a.textContent ?? '').trim()
      if (text !== href.trim() && text !== href.replace(/^https?:\/\//i, '')) {
        continue
      }
      let host = ''
      let tail = ''
      try {
        const u = new URL(href)
        host = u.host
        tail = u.pathname.split('/').filter(Boolean).pop() ?? ''
      } catch {
        continue
      }
      if (!host) {
        continue
      }
      if (tail.length > COMPACT_TAIL_MAX) {
        tail = tail.slice(0, COMPACT_TAIL_MAX) + '…'
      }
      a.textContent = tail ? `${host}/…/${tail}` : `${host}/…`
      a.title = href
      a.classList.add('link-compact')
    }
    return doc.body.innerHTML
  } catch {
    return html
  }
}

// —— 点击委托：复制按钮 / 文件路径 ——
function installClickDelegates() {
  document.addEventListener('click', (e) => {
    const target = e.target as Element | null
    const fileLink = target?.closest?.('.file-link') as HTMLElement | null
    if (fileLink) {
      e.preventDefault()
      e.stopPropagation()
      const p = fileLink.dataset.path
      if (p) {
        openLocalPath(p).then((err) => {
          if (err) showToast(err)
        })
      }
      return
    }
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null
    if (anchor) {
      const href = anchor.getAttribute('href') ?? ''
      // http(s)/mailto/tel 由主进程 will-navigate / 窗口打开守卫转系统处理；站内锚点放行；
      // 相对路径等其它目标留在应用内点击会被拦截（应用是单文件，无工作区基准可解析），
      // 在这里直接阻止，避免顶掉应用窗口
      if (!/^(https?:|mailto:|tel:|#)/i.test(href)) {
        e.preventDefault()
        e.stopPropagation()
      }
      return
    }
    const btn = target?.closest?.('.code-copy-btn') as HTMLElement | null
    if (!btn) return
    e.preventDefault()
    e.stopPropagation()
    const code = btn.closest('.code-block')?.querySelector('pre')?.textContent ?? ''
    copyText(code)
      .then(() => markCopyState(btn, 'copied', t('chat.copied')))
      .catch(() => markCopyState(btn, 'copy-fail', t('chat.copyFailed')))
  })
}
installClickDelegates()

/** 复制后按钮短暂点亮并显示结果文案，1.5 秒后复原（连点重置计时器） */
function markCopyState(btn: HTMLElement, cls: string, tip: string) {
  btn.classList.add(cls)
  const tipEl = btn.querySelector('.copy-tip')
  if (tipEl) tipEl.textContent = tip
  const prev = Number(btn.dataset.timer || 0)
  if (prev) window.clearTimeout(prev)
  btn.dataset.timer = String(window.setTimeout(() => {
    btn.classList.remove('copied', 'copy-fail')
    if (tipEl) tipEl.textContent = ''
    delete btn.dataset.timer
  }, 1500))
}

export function renderMarkdown(text: string): string {
  let sentinel = '\uE000'
  let tokenPrefix = 'atlocalpath'
  if (typeof text === 'string' && text) {
    sentinel = chooseSentinel(text)
    while (text.includes(tokenPrefix)) {
      tokenPrefix += 'x'
    }
  }
  const env: MarkdownRenderEnv = {
    localPaths: new Map(),
    tokenPrefix,
    tokenCounter: 0,
    sentinel,
  }
  const withDestTokens = rewriteMarkdownDestinations(text, env)
  const { text: protectedText, paths } = protectRawPaths(withDestTokens, env.sentinel)
  const html = md.render(protectedText, env as unknown as Parameters<typeof md.render>[1])
  return linkifyFilePaths(compactBareLongLinks(restoreRawPaths(html, paths, env.sentinel)))
}
