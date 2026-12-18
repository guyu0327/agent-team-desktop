import { locale } from '@/i18n'
import { ENTRIES_ZH } from './changelog.zh'
import { ENTRIES_EN } from './changelog.en'

export interface ChangelogItem {
  /** 中文条目（主题：详情） */
  zh: string
  /** English entry (Topic: detail) */
  en: string
}

export interface ChangelogEntry {
  /** yyyy-MM-dd，小版本（开发迭代日） */
  date: string
  items: ChangelogItem[]
}

export interface ChangelogGroup {
  /** 大版本号显示串（v 开头；含「及更早」历史合组）；空串 = 开发中（未发布桶，发版时整体命名） */
  version: string
  /** 发布日期 yyyy-MM-dd；未发布组与历史合组为空 */
  date: string
  /** 组内按日小版本（最新在前） */
  entries: ChangelogEntry[]
}

export function changelogText(item: ChangelogItem): string {
  return locale.value === 'en' ? item.en : item.zh
}

/**
 * 双语按组→日→条目三级索引对齐合并；英文侧缺组/缺日期/缺条目（两侧未同步）时回退中文，
 * 保证渲染永不越界。新增条目：在 changelog.zh.ts 与 changelog.en.ts 顶部「开发中」组的 entries 前各加一条；
 * 发版时把「开发中」组整体命名（version+date）再空出新的「开发中」组。
 */
export const CHANGELOG: ChangelogGroup[] = ENTRIES_ZH.map((zg, gi) => {
  const g = ENTRIES_EN[gi]
  // version 是本地化显示串（中英不同文案），不能拿来做对齐键——对齐只看组内条目数与日期
  const gOk = !!g && g.entries.length === zg.entries.length
  return {
    version: zg.version,
    date: zg.date,
    entries: zg.entries.map((z, zi) => {
      const e = gOk ? g.entries[zi] : undefined
      const en = e && e.date === z.date ? e.items : []
      return {
        date: z.date,
        items: z.items.map((zh, i) => ({ zh, en: en[i] ?? zh })),
      }
    }),
  }
})
