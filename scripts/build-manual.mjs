#!/usr/bin/env node
/**
 * build-manual.mjs —— 把 docs/manual.md 预渲染成零依赖的单文件静态手册页 docs/index.html
 *
 * 设计要点：
 * - 单 HTML 文件内联全部 CSS/JS，无 CDN、无构建框架，GitHub Pages（含 .nojekyll）与本地 file:// 均可直接打开
 * - 主题沿用应用的 CSS 自定义属性架构（global.scss 的 :root 深色默认 + data-theme='light' 浅色覆盖），
 *   默认跟随系统 prefers-color-scheme，可通过顶栏按钮切换并记忆（localStorage）
 * - 左侧分组导航（组标题 + 章节 + 小节），滚动时 scroll-spy 高亮当前章节；窄屏（≤960px）收起为抽屉
 * - markdown-it 取自 web/node_modules（web 已依赖），仅构建期使用，产物不带任何运行时依赖
 * - 手册自身的「## 目录」章节不渲染（由侧栏承担导航职责）
 * - manual.md 更新后重跑 `npm run build:manual` 即可再生成
 */
import { createRequire } from 'node:module'
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const rootDir = dirname(dirname(fileURLToPath(import.meta.url)))
const require = createRequire(join(rootDir, 'web', 'package.json'))
const MarkdownIt = require('markdown-it')

const srcPath = join(rootDir, 'docs', 'manual.md')
const outPath = join(rootDir, 'docs', 'index.html')
const source = readFileSync(srcPath, 'utf8')

// ---------- 预处理：摘掉手册自带的「## 目录」章节（到下一个 --- 分隔线为止） ----------
const lines = source.split('\n')
const tocHead = lines.findIndex((l) => /^## 目录\s*$/.test(l))
if (tocHead >= 0) {
  const sep = lines.findIndex((l, i) => i > tocHead && /^---\s*$/.test(l))
  if (sep > tocHead) lines.splice(tocHead, sep - tocHead + 1)
}
const bodySrc = lines.join('\n')

// ---------- 扫描 h2/h3 生成目录与锚点 id（中文标题不做 slug，用顺序号 sec-N / sec-N-M） ----------
const toc = []
let h2n = 0
let h3n = 0
for (const line of bodySrc.split('\n')) {
  const m = line.match(/^(#{2,3})\s+(.+?)\s*$/)
  if (!m) continue
  if (m[1] === '##') {
    h2n += 1
    h3n = 0
    const chapNum = Number((m[2].match(/^(\d+)\./) || [])[1] || h2n)
    toc.push({ level: 2, text: m[2], label: m[2], id: `sec-${chapNum}`, chapNum })
  } else {
    h3n += 1
    const chapNum = h2n
    toc.push({ level: 3, text: m[2], label: m[2].replace(/^\d+\.\d+\s*/, ''), id: `sec-${chapNum}-${h3n}`, chapNum })
  }
}

// ---------- markdown-it 渲染 ----------
const md = new MarkdownIt({ html: false, linkify: true, breaks: false })

// 图片独立成块：span 包裹（避免 p>figure 非法嵌套），带图注、懒加载
md.renderer.rules.image = (tokens, idx, _opts, _env, self) => {
  const t = tokens[idx]
  const src = md.utils.escapeHtml(t.attrGet('src') || '')
  const alt = md.utils.escapeHtml(t.content || '')
  if (!src) return self.renderToken(tokens, idx, _opts)
  return (
    `<span class="shot"><img src="${src}" alt="${alt}" loading="lazy" decoding="async">` +
    `<span class="shot-cap">${alt}</span></span>`
  )
}

let html = md.render(bodySrc)

// 按文档顺序给 h2/h3 补锚点 id（markdown-it 默认不输出 id）
let hi = 0
html = html.replace(/<h([23])>/g, (_mm, lvl) => `<h${lvl} id="${toc[hi++].id}">`)
if (hi !== toc.length) throw new Error(`标题锚点数不匹配：渲染出 ${hi} 个 h2/h3，扫描到 ${toc.length} 个`)

// FAQ 的「Q：」段落加标记，样式上做成主色问题行
html = html.replace(/<p><strong>Q：/g, '<p class="faq-q"><strong>Q：')

// ---------- 版本号 / 更新日期（从手册开头元信息解析，页面自动跟随） ----------
const ver = (source.match(/适用版本：v?([0-9.]+)/) || [])[1] || ''
const date = (source.match(/更新日期：([0-9-]+)/) || [])[1] || ''

// ---------- 左侧分组导航 ----------
const GROUPS = [
  ['开始使用', [1, 2, 3, 4, 5]],
  ['智能体与能力', [6, 7, 8, 9]],
  ['通道接入', [10]],
  ['应用与数据', [11, 12, 13, 14]],
]
const esc = (s) => md.utils.escapeHtml(s)
const chapters = toc.filter((x) => x.level === 2)
let navHtml = ''
for (const [gname, chaps] of GROUPS) {
  navHtml += `<div class="nav-group"><div class="group-title">${esc(gname)}</div>\n`
  for (const chapNum of chaps) {
    const ch = chapters.find((x) => x.chapNum === chapNum)
    if (!ch) continue
    navHtml += `<a class="chap" href="#${ch.id}">${esc(ch.label)}</a>\n`
    const subs = toc.filter((x) => x.level === 3 && x.chapNum === chapNum)
    if (subs.length) {
      navHtml += '<div class="subs">'
      for (const s of subs) navHtml += `<a class="sec" href="#${s.id}">${esc(s.label)}</a>`
      navHtml += '</div>\n'
    }
  }
  navHtml += '</div>\n'
}

const GITHUB_URL = 'https://github.com/guyu0327/agent-team-desktop'

// 应用系统图标：从 build/icon.png 同步到 docs/（Pages 根内），页头品牌位与 favicon 共用
const iconSrc = join(rootDir, 'build', 'icon.png')
if (!existsSync(iconSrc)) throw new Error('找不到应用图标 build/icon.png')
copyFileSync(iconSrc, join(rootDir, 'docs', 'icon.png'))

const page = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>智群 AgentTeam 操作手册</title>
<meta name="description" content="智群 AgentTeam 桌面应用操作手册：单聊、群聊协作、定时任务、历史会话、智能体管理、技能、MCP、微信与 QQ 接入、设置与数据备份。">
<link rel="icon" href="icon.png">
<script>
// 首帧前定主题，避免闪烁：记忆值 > 系统偏好 > 深色（与应用默认一致）
(function () {
  var t = null
  try { t = localStorage.getItem('at-manual-theme') } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  document.documentElement.setAttribute('data-theme', t)
})()
</script>
<style>
/* ===== 主题色板：与应用 web/src/styles/global.scss 同一套自定义属性 ===== */
:root {
  --c-primary: #07c160;
  --c-primary-hover: #06ad56;
  --c-primary-light: rgba(7, 193, 96, 0.12);
  --text-1: #e6e6e6;
  --text-2: #999999;
  --text-3: #666666;
  --bg-base: #1e1e1e;
  --bg-sidebar: #1f1f1f;
  --bg-sidebar-hover: #2c2c2c;
  --bg-panel: #2b2b2b;
  --bg-panel-hover: #383838;
  --bg-input: #3a3a3a;
  --bg-hover: #3d3d3d;
  --border: rgba(255, 255, 255, 0.08);
  --border-light: rgba(255, 255, 255, 0.05);
  --shadow-md: 0 2px 8px rgba(0, 0, 0, 0.4);
  color-scheme: dark;
}
html[data-theme='light'] {
  --c-primary-light: rgba(7, 193, 96, 0.1);
  --text-1: #1a1a1a;
  --text-2: #666666;
  --text-3: #999999;
  --bg-base: #f2f3f5;
  --bg-sidebar: #e8e9eb;
  --bg-sidebar-hover: #dcdddf;
  --bg-panel: #ffffff;
  --bg-panel-hover: #f0f1f3;
  --bg-input: #eff0f2;
  --bg-hover: #e3e4e6;
  --border: rgba(0, 0, 0, 0.1);
  --border-light: rgba(0, 0, 0, 0.05);
  --shadow-md: 0 2px 8px rgba(0, 0, 0, 0.12);
  color-scheme: light;
}
* { margin: 0; padding: 0; box-sizing: border-box; }
html { scroll-behavior: smooth; scroll-padding-top: 76px; }
body {
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
  font-size: 15px;
  color: var(--text-1);
  background: var(--bg-base);
}
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-thumb { background: var(--bg-input); border-radius: 3px; }
::-webkit-scrollbar-thumb:hover { background: var(--bg-hover); }
a { color: var(--c-primary); text-decoration: none; }
a:hover { text-decoration: underline; }

/* ===== 顶栏 ===== */
.top {
  position: sticky; top: 0; z-index: 50;
  display: flex; align-items: center; gap: 10px;
  height: 56px; padding: 0 20px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-light);
}
.brand { display: flex; align-items: center; gap: 9px; color: var(--text-1); font-size: 15px; font-weight: 700; }
.brand-icon { display: block; }
.brand:hover { text-decoration: none; }
.brand-tag {
  font-size: 11px; font-weight: 600; color: var(--c-primary);
  background: var(--c-primary-light); border-radius: 4px; padding: 2px 8px;
}
.spacer { flex: 1; }
.ver-chip {
  font-size: 12px; font-weight: 600; color: var(--text-2);
  border: 1px solid var(--border); border-radius: 999px; padding: 2px 10px;
}
.icon-btn {
  display: flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border: none; border-radius: 6px;
  background: transparent; color: var(--text-2); cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.icon-btn:hover { background: var(--bg-hover); color: var(--text-1); }
.icon-btn svg { width: 17px; height: 17px; }
#menuBtn { display: none; }
html[data-theme='light'] .icon-sun { display: none; }
html:not([data-theme='light']) .icon-moon { display: none; }

/* ===== 布局 ===== */
.layout { display: flex; align-items: flex-start; }
nav#side {
  width: 268px; flex: 0 0 268px;
  position: sticky; top: 56px;
  height: calc(100vh - 56px); overflow-y: auto;
  padding: 14px 12px 40px;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border-light);
}
.group-title {
  font-size: 11px; font-weight: 700; letter-spacing: 0.08em;
  color: var(--text-3); margin: 20px 8px 6px;
}
.nav-group:first-child .group-title { margin-top: 4px; }
a.chap {
  display: block; padding: 6px 9px; border-radius: 6px;
  font-size: 13.5px; font-weight: 500; color: var(--text-1);
}
a.sec {
  display: block; padding: 4px 9px 4px 22px; border-radius: 6px;
  font-size: 12.5px; color: var(--text-2);
}
a.chap:hover, a.sec:hover { background: var(--bg-sidebar-hover); text-decoration: none; }
a.chap.active { background: var(--c-primary-light); color: var(--c-primary); font-weight: 600; }
a.sec.active { color: var(--c-primary); }
.subs { margin-bottom: 4px; }

/* ===== 正文 ===== */
main { flex: 1; min-width: 0; }
article { max-width: 880px; margin: 0 auto; padding: 36px 44px 90px; }
article h1 { font-size: 26px; font-weight: 700; letter-spacing: -0.01em; margin-bottom: 14px; }
article h2 {
  font-size: 21px; font-weight: 700; margin: 46px 0 18px; padding-bottom: 10px;
  border-bottom: 1px solid var(--border-light);
}
article h3 { font-size: 16.5px; font-weight: 600; margin: 32px 0 12px; }
article p { margin: 10px 0; line-height: 1.85; }
article ul, article ol { margin: 10px 0; padding-left: 22px; }
article li { margin: 6px 0; line-height: 1.8; }
article blockquote {
  background: var(--bg-panel); border-left: 3px solid var(--c-primary);
  border-radius: 0 8px 8px 0; padding: 14px 18px; margin: 18px 0;
  color: var(--text-2); line-height: 1.8;
}
article blockquote p { margin: 4px 0; }
article code {
  font-family: ui-monospace, SFMono-Regular, Consolas, 'Courier New', monospace;
  font-size: 13px; background: var(--bg-input); border: 1px solid var(--border-light);
  border-radius: 4px; padding: 1px 6px;
}
article hr { border: none; border-top: 1px solid var(--border-light); margin: 38px 0; }
article table { border-collapse: collapse; width: 100%; margin: 14px 0; font-size: 13.5px; }
article th {
  background: var(--bg-panel); font-weight: 600; text-align: left;
  white-space: nowrap;
}
article th, article td { border: 1px solid var(--border-light); padding: 8px 12px; line-height: 1.65; vertical-align: top; }
article .faq-q { margin-top: 22px; }
article .faq-q > strong { color: var(--c-primary); }

/* 截图块：居中 + 图注 */
.shot { display: block; margin: 20px 0; text-align: center; }
.shot img {
  max-width: 100%; border: 1px solid var(--border);
  border-radius: 8px; box-shadow: var(--shadow-md);
  cursor: zoom-in;
}
.shot-cap { display: block; margin-top: 8px; font-size: 12.5px; color: var(--text-3); }

/* ===== 返回顶部 / 灯箱 / 抽屉遮罩 ===== */
#toTop {
  position: fixed; right: 26px; bottom: 26px; z-index: 60;
  display: flex; align-items: center; justify-content: center;
  width: 38px; height: 38px; border-radius: 50%;
  border: 1px solid var(--border); background: var(--bg-panel);
  color: var(--text-2); cursor: pointer; box-shadow: var(--shadow-md);
  opacity: 0; visibility: hidden; transform: translateY(6px);
  transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s;
}
#toTop.show { opacity: 1; visibility: visible; transform: none; }
#toTop:hover { color: var(--c-primary); border-color: var(--c-primary); }
#toTop svg { width: 16px; height: 16px; }
#lightbox {
  position: fixed; inset: 0; z-index: 100;
  display: none; flex-direction: column; align-items: center; justify-content: center;
  gap: 14px; padding: 24px; background: rgba(0, 0, 0, 0.84); cursor: zoom-out;
}
#lightbox.show { display: flex; }
#lightbox img { max-width: 94vw; max-height: 84vh; border-radius: 8px; }
#lightbox .cap { color: #dddddd; font-size: 13px; }
#backdrop { position: fixed; inset: 0; z-index: 80; display: none; background: rgba(0, 0, 0, 0.5); }

/* ===== 页脚 ===== */
footer {
  border-top: 1px solid var(--border-light); color: var(--text-3);
  font-size: 12.5px; text-align: center; padding: 22px 16px 30px; line-height: 2;
}

/* ===== 窄屏：侧栏收起为抽屉 ===== */
@media (max-width: 960px) {
  .top { padding: 0 14px; }
  #menuBtn { display: flex; }
  .ver-chip { display: none; }
  nav#side {
    position: fixed; left: 0; top: 0; bottom: 0; height: 100vh; z-index: 90;
    transform: translateX(-105%); transition: transform 0.22s ease;
    box-shadow: var(--shadow-md); padding-top: 18px;
  }
  body.menu-open nav#side { transform: none; }
  body.menu-open #backdrop { display: block; }
  body.menu-open { overflow: hidden; }
  article { padding: 26px 18px 70px; }
}
</style>
</head>
<body id="top">

<header class="top">
  <button id="menuBtn" class="icon-btn" title="打开目录" aria-label="打开目录">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
  </button>
  <a class="brand" href="#top">
    <img class="brand-icon" src="icon.png" alt="" width="22" height="22">
    <span>智群 AgentTeam</span>
    <span class="brand-tag">操作手册</span>
  </a>
  <span class="spacer"></span>
  <span class="ver-chip">v${ver}</span>
  <a class="icon-btn" href="${GITHUB_URL}" target="_blank" rel="noopener" title="GitHub 仓库" aria-label="GitHub 仓库">
    <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>
  </a>
  <button id="themeBtn" class="icon-btn" title="切换深浅主题" aria-label="切换深浅主题">
    <svg class="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
    <svg class="icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>
  </button>
</header>

<div class="layout">
<nav id="side" aria-label="手册目录">
${navHtml}
</nav>
<main>
<article>
${html}
</article>
<footer>
  智群 AgentTeam v${ver} 操作手册 · 更新日期 ${date}<br>
  <a href="${GITHUB_URL}" target="_blank" rel="noopener">GitHub 仓库</a> · 本页由 <code>docs/manual.md</code> 经 <code>npm run build:manual</code> 生成
</footer>
</main>
</div>

<div id="backdrop"></div>
<button id="toTop" title="返回顶部" aria-label="返回顶部">
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
</button>
<div id="lightbox"><img alt=""><span class="cap"></span></div>

<script>
(function () {
  var doc = document, body = doc.body, rootEl = doc.documentElement

  // 主题切换
  doc.getElementById('themeBtn').addEventListener('click', function () {
    var next = rootEl.getAttribute('data-theme') === 'light' ? 'dark' : 'light'
    rootEl.setAttribute('data-theme', next)
    try { localStorage.setItem('at-manual-theme', next) } catch (e) {}
  })

  // 窄屏抽屉
  var closeMenu = function () { body.classList.remove('menu-open') }
  doc.getElementById('menuBtn').addEventListener('click', function () { body.classList.toggle('menu-open') })
  doc.getElementById('backdrop').addEventListener('click', closeMenu)
  doc.getElementById('side').addEventListener('click', function (e) {
    if (e.target.closest('a')) closeMenu()
  })

  // 图片灯箱
  var box = doc.getElementById('lightbox')
  var boxImg = box.querySelector('img')
  var boxCap = box.querySelector('.cap')
  doc.querySelector('article').addEventListener('click', function (e) {
    var img = e.target.closest('.shot img')
    if (!img) return
    boxImg.src = img.getAttribute('src')
    boxImg.alt = img.alt || ''
    boxCap.textContent = img.alt || ''
    box.classList.add('show')
  })
  var closeBox = function () { box.classList.remove('show'); boxImg.src = '' }
  box.addEventListener('click', closeBox)
  doc.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return
    if (box.classList.contains('show')) closeBox()
    closeMenu()
  })

  // 返回顶部
  var toTop = doc.getElementById('toTop')
  toTop.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }) })

  // 滚动侦测：高亮当前章节
  var heads = Array.prototype.slice.call(doc.querySelectorAll('article h2[id], article h3[id]'))
  var chapLinks = {}
  var secLinks = {}
  Array.prototype.forEach.call(doc.querySelectorAll('a.chap, a.sec'), function (a) {
    var id = (a.getAttribute('href') || '').slice(1)
    if (a.classList.contains('chap')) chapLinks[id] = a
    else secLinks[id] = a
  })
  var lastActive = ''
  function spy() {
    var cur = heads[0] ? heads[0].id : ''
    for (var i = 0; i < heads.length; i++) {
      if (heads[i].getBoundingClientRect().top <= 96) cur = heads[i].id
      else break
    }
    if (cur === lastActive) return
    lastActive = cur
    var chapId = /^sec-\\d+-\\d+$/.test(cur) ? cur.replace(/-\\d+$/, '') : cur
    var k
    for (k in chapLinks) chapLinks[k].classList.toggle('active', k === chapId)
    for (k in secLinks) secLinks[k].classList.toggle('active', k === cur)
  }
  var ticking = false
  window.addEventListener('scroll', function () {
    if (ticking) return
    ticking = true
    requestAnimationFrame(function () {
      ticking = false
      spy()
      toTop.classList.toggle('show', window.scrollY > 600)
    })
  }, { passive: true })
  window.addEventListener('hashchange', spy)
  spy()
  toTop.classList.toggle('show', window.scrollY > 600)
})()
</script>
</body>
</html>
`

writeFileSync(outPath, page, 'utf8')
console.log(`[build-manual] docs/index.html 已生成：${toc.filter((x) => x.level === 2).length} 章 / ${toc.filter((x) => x.level === 3).length} 小节，版本 v${ver}，日期 ${date}`)
