// 发版辅助：把中文更新日志第一个大版本组（发版打包前「开发中」组已命名，即本次发布组）
// 的全部日条目聚合成 build/release-notes.md——更新弹窗据此展示该版本累计的全部小版本改动。
// electron-builder 打包时按约定文件名自动把它写入 latest.yml 的 releaseNotes 字段。
// 发版打包前执行：node scripts/update-release-notes.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const source = readFileSync('web/src/views/profile/changelog.zh.ts', 'utf8')

// 发布组的边界：第一个「非空」version 的组（排在前面的空 version 是「开发中」组，跳过），
// 到该组第一处组级收尾「\n    ],\n  },」为止——从 entries 起切区域，组级 date 不会混进日条目
const versionMatch = [...source.matchAll(/version:\s*'([^']*)'/g)].find((m) => m[1])
if (!versionMatch) {
  console.error('未找到已命名的版本组（version 字段非空）')
  process.exit(1)
}
const entriesStart = source.indexOf('entries: [', versionMatch.index)
const groupEnd = source.indexOf('\n    ],\n  },', entriesStart)
if (entriesStart < 0 || groupEnd < 0) {
  console.error('未找到第一个版本组的 entries 块')
  process.exit(1)
}
const groupRegion = source.slice(entriesStart, groupEnd)
const versionLabel = versionMatch[1] || '开发中（未命名）'

// 组内按日拆条目：date: '...' 定位每一条，items 块取到下一个 date（或组尾）为止
const dateMatches = [...groupRegion.matchAll(/date:\s*'(\d{4}-\d{2}-\d{2})'/g)]
if (!dateMatches.length) {
  console.error('第一个版本组内没有日条目')
  process.exit(1)
}

const sections = dateMatches.map((m, i) => {
  const date = m[1]
  const start = groupRegion.indexOf('items: [', m.index + m[0].length)
  const end = i + 1 < dateMatches.length ? dateMatches[i + 1].index : groupRegion.length
  const itemsBlock = groupRegion.slice(start, end)
  // 单引号 TS 字符串逐条提取并反转义（与 TS 字面量规则一致：\n 换行、\' \\ 还原）
  const items = [...itemsBlock.matchAll(/'((?:[^'\\]|\\.)*)'/gs)].map((x) =>
    x[1].replace(/\\n/g, '\n').replace(/\\(['\\])/g, '$1'),
  )
  return { date, items }
})

const total = sections.reduce((n, s) => n + s.items.length, 0)
const md = sections
  .map((s) => {
    const bullets = s.items.map((t) => '- ' + t.replace(/\n/g, '\n  ')).join('\n')
    // 单日条目不写日标题（与旧格式一致）；多日聚合时用加粗日期分节
    return sections.length === 1 ? bullets : `**${s.date}**\n\n${bullets}`
  })
  .join('\n\n')
writeFileSync('build/release-notes.md', md + '\n', 'utf8')
console.log(`已生成 build/release-notes.md（${versionLabel}，${sections.length} 个小版本共 ${total} 条）`)
