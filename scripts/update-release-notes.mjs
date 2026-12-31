// 发版辅助：build/release-notes.md 是 GitHub Release 正文与更新弹窗说明的唯一来源。
// 发版时先更新该文件，再运行本脚本校验格式并同步 latest.yml 的 releaseNotes 字段。
// 发版打包前执行：node scripts/update-release-notes.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const releaseNotesPath = 'build/release-notes.md'

// Release 正文是更新弹窗的唯一来源。发版时先用 GitHub Release 正文写入
// build/release-notes.md，再运行本脚本同步 latest.yml；脚本不再从按日期排列的
// changelog 推导更新说明，避免两处文案漂移。
if (!existsSync(releaseNotesPath)) {
  console.error(`未找到 ${releaseNotesPath}；请先写入本次 GitHub Release 正文`)
  process.exit(1)
}
const notes = readFileSync(releaseNotesPath, 'utf8').replace(/^\uFEFF/, '').trim()
if (!notes) {
  console.error(`${releaseNotesPath} 为空`)
  process.exit(1)
}
if (/^\*\*\d{4}-\d{2}-\d{2}\*\*\s*$/m.test(notes)) {
  console.error(`${releaseNotesPath} 仍是按日期堆叠的更新日志；请改为按功能分节的 Release 正文`)
  process.exit(1)
}
writeFileSync(releaseNotesPath, notes + '\n', 'utf8')
console.log(`已校验 build/release-notes.md（${notes.split('\n').filter((l) => l.startsWith('## ')).length} 个功能章节，直接作为 latest.yml 的 releaseNotes）`)
