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
// 绝不在应用窗口内原地跳转顶掉界面；站内锚点/相对路径不动
const defaultLink = md.renderer.rules.link_open
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  const href = String(token.attrGet('href') ?? '')
  if (/^https?:/i.test(href)) {
    token.attrSet('target', '_blank')
    token.attrSet('rel', 'noopener noreferrer')
  }
  return defaultLink ? defaultLink(tokens, idx, options, env, self) : self.renderToken(tokens, idx, options)
}

// 工作区图片路径（智能体生成的图片等）在气泡内经 /api/fs/content 展示；http 外链保持原样
const defaultImage = md.renderer.rules.image
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const token = tokens[idx]
  let src = String(token.attrGet('src') ?? '')
  if (src && !/^(https?:|data:)/i.test(src) && isImagePath(src)) {
    // markdown-it 解析时已把目标里的反斜杠等字符百分号编码（C:\Users → C:%5CUsers），
    // 直接透传会给后端造成双重编码，先还原成原始本地路径
    try {
      src = decodeURIComponent(src)
    } catch {
      // 含裸 % 的非编码路径，保持原样
    }
    token.attrSet('src', fsContentUrl(src))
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

// —— 正文里的本地文件路径转可点链接 ——
// Windows 绝对路径（盘符 + 至少一段）与 POSIX 绝对路径（至少两段）；段内不含空白，
// 收尾的标点/引号/分隔符裁掉。代码块、既有链接内部不处理。命中后点击经
// openLocalPath 用系统默认方式打开（与工具折叠条里的路径一致）。
const WIN_PATH_RE = /[A-Za-z]:[\\/](?:[^\s\\\/:"'<>|*?]+[\\/])*[^\s\\\/:"'<>|*?]*/
const POSIX_PATH_RE = /\/(?:[\w.\-]+\/)+[\w.\-]+/
const PATH_COMBINED_RE = new RegExp(`${WIN_PATH_RE.source}|${POSIX_PATH_RE.source}`, 'g')
/** 文本节点可能含路径的快速预筛，避免对每个文本节点都跑完整正则 */
const PATH_QUICK_RE = /[A-Za-z]:[\\/]|\/[\w.\-]+\//;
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

function replacePathsInTextNode(node: Text, doc: Document): void {
  const text = node.nodeValue ?? ''
  PATH_COMBINED_RE.lastIndex = 0
  const frag = doc.createDocumentFragment()
  let last = 0
  let changed = false
  let m: RegExpExecArray | null
  while ((m = PATH_COMBINED_RE.exec(text))) {
    const path = trimPathMatch(m[0])
    // 至少要有 内层分隔符 才算路径（盘符根目录/单段无意义）
    if (!path || !/[\\/]/.test(path.replace(/^[A-Za-z]:[\\/]/, ''))) {
      continue
    }
    changed = true
    if (m.index > last) {
      frag.appendChild(doc.createTextNode(text.slice(last, m.index)))
    }
    const span = doc.createElement('span')
    span.className = 'file-link'
    span.dataset.path = path
    span.textContent = path
    span.setAttribute('title', `${path}（${t('chat.toolOpenHint')}）`)
    frag.appendChild(span)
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
  return linkifyFilePaths(md.render(text))
}
